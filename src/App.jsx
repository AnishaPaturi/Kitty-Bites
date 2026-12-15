import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { NUTRIENT_META } from './data/foodCatalogue.js';
import {
  completeAuthFromCallback,
  formatAuthError,
  getAuthRedirectUrl,
  isSupabaseConfigured,
  supabase,
  supabaseUrl
} from './lib/supabase.js';
import { purgeAccountOfflineCache, removeOutboxMutation } from './lib/offlineStore.js';
import {
  DEFAULT_PROFILE,
  INITIAL_WORKSPACE,
  TABLE_TO_STATE_KEY,
  flushOfflineOutbox,
  hydrateWorkspace,
  mutateRecord,
  subscribeWorkspaceRealtime
} from './lib/syncEngine.js';
import { scaleNutrition, summarizeLogsNutrition } from './lib/nutrition.js';
import { buildInAppReminders } from './lib/notifications.js';
import { buildAdaptiveRemainingPlan } from './lib/plannerEngine.js';
import { formatDateKey } from './lib/dateUtils.js';
import { parseDeepLink } from './widgets/deepLinks.js';
import { buildWidgetSnapshot } from './widgets/widgetDataEngine.js';
import {
  clearWidgetSnapshot,
  initializeNativeAppShell,
  publishWidgetSnapshot
} from './widgets/widgetBridge.js';

const FoodLogModal = lazy(() => import('./components/FoodLogModal.jsx'));
const DiaryAndReports = lazy(() => import('./components/DiaryAndReports.jsx'));
const PlannerView = lazy(() => import('./components/PlannerView.jsx'));
const KittyAssistantView = lazy(() => import('./components/KittyAssistantView.jsx'));
const WellnessHub = lazy(() => import('./components/WellnessHub.jsx'));
const OnboardingAndPrefs = lazy(() => import('./components/OnboardingAndPrefs.jsx'));

const todayStr = () => formatDateKey(new Date());

export default function App() {
  const [session, setSession] = useState(null);
  const [authReady, setAuthReady] = useState(!isSupabaseConfigured);
  const [previewMode, setPreviewMode] = useState(false);
  const [authScreen, setAuthScreen] = useState('Login'); // Login | Sign-up | Forgot password | Reset password
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authBusy, setAuthBusy] = useState(false);

  const [workspace, setWorkspace] = useState(INITIAL_WORKSPACE);
  const [hydrated, setHydrated] = useState(false);
  const [page, setPage] = useState('Home');
  const [date, setDate] = useState(todayStr);
  const [notice, setNotice] = useState('');
  const [syncStatus, setSyncStatus] = useState('synced'); // synced | pending | offline | conflict | local
  const [pendingCount, setPendingCount] = useState(0);
  const [conflicts, setConflicts] = useState([]);
  const [online, setOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const [modal, setModal] = useState(null);
  const [showMicros, setShowMicros] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState(null);
  const [pendingRoute, setPendingRoute] = useState(null);
  const [requestedDiarySubtab, setRequestedDiarySubtab] = useState(null);
  const [pendingConsumePlan, setPendingConsumePlan] = useState(null);
  const dateRef = useRef(date);
  dateRef.current = date;

  const accountKey = session?.user?.id || 'preview';

  // Auth lifecycle
  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session || null);
      setAuthReady(true);
    });
    const { data } = supabase.auth.onAuthStateChange((event, nextSession) => {
      setSession((prev) => {
        // Strict account isolation: reset workspace and clear widget cache when switching accounts
        if (prev?.user?.id && nextSession?.user?.id !== prev.user.id) {
          setWorkspace(INITIAL_WORKSPACE);
          setHydrated(false);
          clearWidgetSnapshot(buildWidgetSnapshot({ isAuthenticated: false, online }));
        }
        return nextSession || null;
      });
      if (event === 'PASSWORD_RECOVERY') setAuthScreen('Reset password');
    });
    return () => data.subscription.unsubscribe();
  }, []);

  // Native shell lifecycle, deep-link routing, and midnight rollover
  useEffect(() => {
    const handleIncomingUrl = async (rawUrl) => {
      const route = parseDeepLink(rawUrl, todayStr());
      if (!route) return;
      if (route.type === 'auth_callback') {
        const { error } = await completeAuthFromCallback(route);
        if (error) setNotice(formatAuthError(error));
        if (route.authType === 'recovery') setAuthScreen('Reset password');
        return;
      }
      setPendingRoute(route);
    };

    const cleanup = initializeNativeAppShell({
      onDeepLink: handleIncomingUrl,
      onNetworkChange: (isConnected) => {
        setOnline(isConnected);
        if (!isConnected) setSyncStatus('offline');
      },
      onDateRollover: (newDateStr) => {
        setDate(newDateStr);
      },
      onAppResume: async () => {
        if (session?.user?.id) {
          const out = await flushOfflineOutbox(accountKey, session.user.id);
          setPendingCount(out.pendingCount);
          setConflicts(out.conflicts);
          const fresh = await hydrateWorkspace(accountKey, session.user.id);
          setWorkspace(fresh.workspace);
          setLastSyncedAt(new Date().toISOString());
        }
      }
    });
    return cleanup;
  }, [accountKey, session?.user?.id]);

  // Execute pending deep-link navigation once authenticated, hydrated, and onboarded
  useEffect(() => {
    if (!pendingRoute) return;
    if (isSupabaseConfigured && (!session || !hydrated)) return;
    if (!isSupabaseConfigured && !previewMode) return;
    if (!workspace.profile.onboarded) return;

    const route = pendingRoute;
    setPendingRoute(null);

    if (route.date) setDate(route.date);
    if (route.page) setPage(route.page);
    if (route.page === 'Diary') {
      setRequestedDiarySubtab(route.subtab || 'diary');
    }
    if (route.type === 'open_log_modal') {
      setModal({ slot: route.mealSlot || 'Breakfast' });
    } else if (route.type === 'consume_plan' && route.consumePlanId) {
      const targetPlan = workspace.mealPlans.find((p) => p.id === route.consumePlanId);
      if (targetPlan) {
        setPendingConsumePlan(targetPlan);
      } else {
        setNotice('Planned meal was not found or already removed.');
      }
    }
  }, [pendingRoute, session, hydrated, previewMode, workspace.profile.onboarded, workspace.mealPlans]);

  // Hydrate workspace & flush pending offline mutations
  useEffect(() => {
    if (isSupabaseConfigured && !session) {
      setWorkspace(INITIAL_WORKSPACE);
      setHydrated(false);
      clearWidgetSnapshot(buildWidgetSnapshot({ isAuthenticated: false, online }));
      return;
    }
    if (!isSupabaseConfigured && !previewMode) {
      clearWidgetSnapshot(buildWidgetSnapshot({ isAuthenticated: false, online }));
      return;
    }

    let active = true;
    setHydrated(false);
    hydrateWorkspace(accountKey, session?.user?.id).then(async ({ workspace: ws, fromCache }) => {
      if (!active) return;
      setWorkspace(ws);
      setHydrated(true);
      if (session?.user?.id) {
        const res = await flushOfflineOutbox(accountKey, session.user.id);
        if (!active) return;
        setPendingCount(res.pendingCount);
        setConflicts(res.conflicts);
        if (res.conflicts.length) setSyncStatus('conflict');
        else if (res.pendingCount > 0) setSyncStatus(navigator.onLine ? 'pending' : 'offline');
        else {
          setSyncStatus(fromCache && !navigator.onLine ? 'offline' : 'synced');
          if (!fromCache) setLastSyncedAt(new Date().toISOString());
        }
      } else {
        setSyncStatus('local');
      }
    });

    const unsubRealtime = session?.user?.id
      ? subscribeWorkspaceRealtime(session.user.id, async () => {
          const fresh = await hydrateWorkspace(accountKey, session.user.id);
          if (active) {
            setWorkspace(fresh.workspace);
            setLastSyncedAt(new Date().toISOString());
          }
        })
      : () => {};

    return () => {
      active = false;
      unsubRealtime();
    };
  }, [accountKey, session?.user?.id, previewMode]);

  // Publish sanitized snapshot to native home-screen widgets after every meaningful state change
  useEffect(() => {
    if (isSupabaseConfigured && (!session || !hydrated)) return;
    if (!isSupabaseConfigured && !previewMode) return;

    const snap = buildWidgetSnapshot({
      accountKey,
      isAuthenticated: Boolean(session?.user?.id),
      isLocalPreview: Boolean(!isSupabaseConfigured && previewMode),
      workspace,
      syncStatus,
      online,
      lastSyncedAt,
      now: new Date()
    });
    publishWidgetSnapshot(snap);
  }, [accountKey, session?.user?.id, previewMode, hydrated, workspace, syncStatus, online, lastSyncedAt, date]);

  // Online / offline reconnection & cross-device focus refresh
  useEffect(() => {
    const onOnline = async () => {
      setOnline(true);
      if (session?.user?.id) {
        const res = await flushOfflineOutbox(accountKey, session.user.id);
        setPendingCount(res.pendingCount);
        setConflicts(res.conflicts);
        if (res.conflicts.length) setSyncStatus('conflict');
        else if (res.pendingCount === 0) {
          setSyncStatus('synced');
          const fresh = await hydrateWorkspace(accountKey, session.user.id);
          setWorkspace(fresh.workspace);
          setNotice('Back online — synced pending records ♡');
        }
      }
    };
    const onOffline = () => {
      setOnline(false);
      setSyncStatus('offline');
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [accountKey, session?.user?.id]);

  function applySyncOutcome(res) {
    setPendingCount(res.pendingCount || 0);
    if (res.syncedRecords?.length) {
      setWorkspace((prev) => {
        let next = { ...prev };
        for (const { table, record } of res.syncedRecords) {
          if (!record) continue;
          if (table === 'user_profiles') {
            next.profile = { ...next.profile, ...record };
          } else {
            const key = TABLE_TO_STATE_KEY[table];
            if (key && Array.isArray(next[key])) {
              next[key] = next[key].map((item) => (item.id === record.id ? record : item));
            }
          }
        }
        return next;
      });
    }
    if (res.conflicts?.length) {
      setConflicts(res.conflicts);
      setSyncStatus('conflict');
    } else if (res.status === 'pending' || (res.pendingCount || 0) > 0) {
      setSyncStatus(online ? 'pending' : 'offline');
    } else {
      setSyncStatus(res.status === 'local' ? 'local' : 'synced');
      if (res.status === 'synced') setLastSyncedAt(new Date().toISOString());
    }
  }

  async function saveProfile(nextProfile) {
    const updated = { ...workspace, profile: nextProfile };
    setWorkspace(updated);
    const res = await mutateRecord({
      accountKey,
      userId: session?.user?.id,
      table: 'user_profiles',
      op: nextProfile.version != null && session?.user?.id ? 'update' : 'upsert',
      expectedVersion: nextProfile.version ?? null,
      onConflict: 'user_id',
      record: { ...nextProfile, user_id: session?.user?.id },
      updatedWorkspace: updated
    });
    applySyncOutcome(res);
    setNotice('Preferences saved ♡');
  }

  async function saveRecord(table, stateKey, record, onConflict = null) {
    const list = workspace[stateKey] || [];
    const exists = list.some((x) => x.id === record.id);
    const nextList = exists ? list.map((x) => (x.id === record.id ? record : x)) : [record, ...list];
    const updated = { ...workspace, [stateKey]: nextList };
    setWorkspace(updated);

    const res = await mutateRecord({
      accountKey,
      userId: session?.user?.id,
      table,
      op: exists && record.version != null ? 'update' : 'upsert',
      expectedVersion: exists ? record.version : null,
      onConflict,
      record,
      updatedWorkspace: updated
    });
    applySyncOutcome(res);
  }

  async function deleteRecord(table, stateKey, record, hardDelete = false) {
    const nextList = (workspace[stateKey] || []).filter((x) => x.id !== record.id);
    const updated = { ...workspace, [stateKey]: nextList };
    setWorkspace(updated);

    const res = await mutateRecord({
      accountKey,
      userId: session?.user?.id,
      table,
      op: hardDelete ? 'hard_delete' : 'delete',
      record: { id: record.id },
      updatedWorkspace: updated
    });
    applySyncOutcome(res);
  }

  async function saveFoodLogs(newLogs) {
    let nextLogs = [...workspace.foodLogs];
    const toSync = [];
    for (const log of newLogs) {
      const idx = nextLogs.findIndex((x) => x.id === log.id);
      const enriched = {
        ...log,
        idempotency_key: log.idempotency_key || `log:${log.id}`
      };
      if (idx >= 0) nextLogs[idx] = enriched;
      else nextLogs = [enriched, ...nextLogs];
      toSync.push({ entry: enriched, isEdit: idx >= 0 });
    }
    const updated = { ...workspace, foodLogs: nextLogs };
    setWorkspace(updated);

    for (const { entry, isEdit } of toSync) {
      const res = await mutateRecord({
        accountKey,
        userId: session?.user?.id,
        table: 'food_logs',
        op: isEdit ? 'update' : 'upsert',
        expectedVersion: isEdit ? entry.version : null,
        idempotencyKey: entry.idempotency_key,
        record: entry,
        updatedWorkspace: updated
      });
      applySyncOutcome(res);
    }
    setNotice(`Saved ${newLogs.length} food entry${newLogs.length > 1 ? 's' : ''} ♡`);
  }

  async function savePlans(plansToSave) {
    let nextPlans = [...workspace.mealPlans];
    const cleanRecords = [];
    for (const p of plansToSave) {
      const existing = nextPlans.find((x) => x.plan_date === p.plan_date && x.meal_slot === p.meal_slot);
      const rec = {
        id: existing?.id || p.id || crypto.randomUUID(),
        plan_date: p.plan_date,
        meal_slot: p.meal_slot,
        day_mode: p.day_mode || 'home',
        items: p.items || [],
        notes: p.notes || null,
        status: p.status || 'planned',
        version: existing?.version || 1
      };
      nextPlans = [rec, ...nextPlans.filter((x) => !(x.plan_date === rec.plan_date && x.meal_slot === rec.meal_slot))];
      cleanRecords.push(rec);
    }
    const updated = { ...workspace, mealPlans: nextPlans };
    setWorkspace(updated);
    for (const rec of cleanRecords) {
      const res = await mutateRecord({
        accountKey,
        userId: session?.user?.id,
        table: 'meal_plans',
        op: 'upsert',
        onConflict: 'user_id,plan_date,meal_slot',
        record: rec,
        updatedWorkspace: updated
      });
      applySyncOutcome(res);
    }
    setNotice('Meal plan updated ♡');
  }

  async function markPlanConsumed(plan) {
    // Duplicate-log prevention
    if (plan.status === 'consumed' || workspace.foodLogs.some((l) => l.planned_meal_id === plan.id)) {
      setNotice('Already logged from this planned meal.');
      return;
    }
    const logs = (plan.items || []).map((it) => {
      const matched = [...workspace.customFoods, ...workspace.catalogue].find(
        (f) => f.name.toLowerCase() === (it.name || '').toLowerCase()
      );
      const grams = Number(it.grams || 100);
      const { snapshot, coverageStatus } = matched ? scaleNutrition(matched, grams) : { snapshot: {}, coverageStatus: 'unknown' };
      return {
        id: crypto.randomUUID(),
        log_date: plan.plan_date,
        meal_slot: plan.meal_slot,
        logged_at: new Date().toISOString(),
        food_source: matched ? (matched._source || 'catalogue') : 'manual',
        catalogue_food_id: matched?._source !== 'custom' ? matched?.id || null : null,
        planned_meal_id: plan.id,
        idempotency_key: `plan:${plan.id}:${it.name}`,
        food_name: it.name,
        quantity: Number(it.quantity || grams),
        unit: it.unit || 'g',
        grams_equivalent: grams,
        raw_or_cooked: 'cooked',
        nutrition_snapshot: snapshot,
        coverage_status: coverageStatus,
        source_type: 'planner',
        version: 1
      };
    });

    const consumedPlan = { ...plan, status: 'consumed', consumed_at: new Date().toISOString() };
    const updated = {
      ...workspace,
      foodLogs: [...logs, ...workspace.foodLogs],
      mealPlans: workspace.mealPlans.map((p) => (p.id === plan.id ? consumedPlan : p))
    };
    setWorkspace(updated);

    const res = await mutateRecord({
      accountKey,
      userId: session?.user?.id,
      table: 'meal_plans',
      op: session?.user?.id ? 'consume_plan' : 'upsert',
      expectedVersion: plan.version ?? null,
      record: session?.user?.id
        ? { planId: plan.id, expectedVersion: plan.version ?? null, foodLogs: logs }
        : consumedPlan,
      updatedWorkspace: updated
    });
    applySyncOutcome(res);
    setNotice(`Logged ${plan.meal_slot} from your meal plan ♡`);
  }

  async function logSavedMeal(sm, targetDate) {
    const logs = (sm.items || []).map((it) => {
      const grams = Number(it.gramsEquivalent || 100);
      const { snapshot, coverageStatus } = it.nutritionPer100g
        ? scaleNutrition(it.nutritionPer100g, grams)
        : { snapshot: {}, coverageStatus: 'unknown' };
      return {
        id: crypto.randomUUID(),
        log_date: targetDate,
        meal_slot: sm.default_slot || 'Lunch',
        logged_at: new Date().toISOString(),
        food_source: 'catalogue',
        saved_meal_id: sm.id,
        food_name: it.foodName,
        quantity: Number(it.quantity || grams),
        unit: it.unit || 'g',
        grams_equivalent: grams,
        raw_or_cooked: 'cooked',
        nutrition_snapshot: snapshot,
        coverage_status: coverageStatus,
        source_type: 'saved_meal',
        version: 1
      };
    });
    await saveFoodLogs(logs);
  }

  async function appendAssistantMessage(msg) {
    const nextMsgs = [...workspace.assistantMessages, msg].slice(-60);
    const updated = { ...workspace, assistantMessages: nextMsgs };
    setWorkspace(updated);
    if (session?.user?.id) {
      await mutateRecord({
        accountKey,
        userId: session.user.id,
        table: 'assistant_messages',
        op: 'upsert',
        record: {
          id: msg.id,
          role: msg.role,
          content: msg.content,
          structured_action: msg.structured_action || null,
          provider: msg.provider || 'offline'
        },
        updatedWorkspace: updated
      });
    }
  }

  async function handleAuthSubmit(e) {
    e.preventDefault();
    if (!supabase) {
      setNotice('Supabase is not configured. Use Local Preview to explore.');
      return;
    }
    setAuthBusy(true);
    try {
      let res;
      if (authScreen === 'Sign-up') {
        res = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: getAuthRedirectUrl() } });
      } else if (authScreen === 'Forgot password') {
        res = await supabase.auth.resetPasswordForEmail(email, { redirectTo: getAuthRedirectUrl() });
      } else if (authScreen === 'Reset password') {
        res = await supabase.auth.updateUser({ password });
      } else {
        res = await supabase.auth.signInWithPassword({ email, password });
      }
      if (res.error) throw res.error;
      setNotice(
        authScreen === 'Sign-up'
          ? 'Check your email to verify your account before signing in.'
          : authScreen === 'Forgot password'
          ? 'Password reset link sent to your email.'
          : 'Welcome back ♡'
      );
      if (authScreen === 'Reset password') setAuthScreen('Login');
    } catch (err) {
      setNotice(formatAuthError(err));
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleSignOut() {
    await clearWidgetSnapshot(buildWidgetSnapshot({ isAuthenticated: false, online }));
    await purgeAccountOfflineCache(accountKey);
    if (supabase) await supabase.auth.signOut();
    else setPreviewMode(false);
    setWorkspace(INITIAL_WORKSPACE);
    setPendingConsumePlan(null);
    setAuthScreen('Login');
  }

  async function handleWipeAllData() {
    const uid = session?.user?.id;
    await clearWidgetSnapshot(buildWidgetSnapshot({ isAuthenticated: false, online }));
    await purgeAccountOfflineCache(accountKey);
    if (supabase && uid) {
      const tables = [
        'food_logs', 'meal_plans', 'saved_meals', 'user_recipes', 'user_custom_foods',
        'assistant_messages', 'weight_logs', 'exercise_logs', 'workout_templates',
        'water_logs', 'sleep_logs', 'habits', 'coaching_requests', 'connected_devices'
      ];
      await Promise.all(tables.map((t) => supabase.from(t).delete().eq('user_id', uid)));
      await supabase.from('user_profiles').delete().eq('user_id', uid);
    }
    setWorkspace(INITIAL_WORKSPACE);
    setNotice('All personal diary and wellness records cleared.');
  }

  const todayLogs = useMemo(
    () => workspace.foodLogs.filter((l) => (l.log_date || l.date) === date),
    [workspace.foodLogs, date]
  );
  const todayPlans = useMemo(
    () => workspace.mealPlans.filter((p) => (p.plan_date || p.date) === date),
    [workspace.mealPlans, date]
  );
  const todayWater = useMemo(
    () => workspace.waterLogs.filter((w) => w.log_date === date),
    [workspace.waterLogs, date]
  );
  const todaySleep = useMemo(
    () => workspace.sleepLogs.filter((s) => s.sleep_date === date),
    [workspace.sleepLogs, date]
  );

  const daySummary = useMemo(() => summarizeLogsNutrition(todayLogs), [todayLogs]);
  const reminders = useMemo(
    () =>
      buildInAppReminders({
        profile: workspace.profile,
        todayLogs,
        todayWater,
        todaySleep,
        habits: workspace.habits,
        habitCompletions: workspace.habitCompletions,
        todayStr: date
      }),
    [workspace.profile, todayLogs, todayWater, todaySleep, workspace.habits, workspace.habitCompletions, date]
  );

  if (!authReady) return <main className="auth">Loading your kitchen… ♡</main>;

  if ((!isSupabaseConfigured && !previewMode) || (isSupabaseConfigured && (!session || authScreen === 'Reset password'))) {
    return (
      <main className="auth">
        <img src="/kitty.svg" alt="Kitty Bites" />
        <h1>Kitty Bites</h1>
        <p>Your pastel nutrition & wellness journal ♡</p>
        <form onSubmit={handleAuthSubmit}>
          <h2>{authScreen}</h2>
          {authScreen !== 'Reset password' && (
            <input type="email" required placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
          )}
          {authScreen !== 'Forgot password' && (
            <input type="password" minLength={6} required placeholder="Password (min 6 chars)" value={password} onChange={(e) => setPassword(e.target.value)} />
          )}
          <button disabled={authBusy}>{authBusy ? 'Please wait…' : authScreen}</button>
        </form>
        <div className="actions" style={{ justifyContent: 'center', marginTop: 10 }}>
          <button className="plain" onClick={() => setAuthScreen(authScreen === 'Login' ? 'Sign-up' : 'Login')}>
            {authScreen === 'Login' ? 'Create account' : 'Back to login'}
          </button>
          <button className="plain" onClick={() => setAuthScreen('Forgot password')}>Forgot password?</button>
        </div>
        {!isSupabaseConfigured && (
          <div style={{ marginTop: 12 }}>
            <p><small>Local offline preview mode · connect Supabase in `.env` for cloud sync.</small></p>
            <button className="secondary" onClick={() => { setPreviewMode(true); setNotice(''); }}>
              Explore local preview
            </button>
          </div>
        )}
        {notice && <p role="status" className="notice">{notice}</p>}
      </main>
    );
  }

  if (isSupabaseConfigured && !hydrated) {
    return (
      <main className="auth">
        <img src="/kitty.svg" alt="Kitty Bites" />
        <p>Loading your food diary & wellness hub… ♡</p>
        <button className="secondary" onClick={handleSignOut}>Sign out</button>
      </main>
    );
  }

  if (!workspace.profile.onboarded) {
    return (
      <Suspense fallback={<main className="auth">Loading setup… ♡</main>}>
        <OnboardingAndPrefs
          isOnboarding
          workspace={workspace}
          isCloud={Boolean(session)}
          onSaveProfile={(prof) => {
            saveProfile(prof);
            setPage('Home');
          }}
          onSignOut={handleSignOut}
          onNotify={setNotice}
        />
      </Suspense>
    );
  }

  const navItems = [
    ['Home', '⌂', 'Home'],
    ['Diary', '▤', 'Diary'],
    ['Planner', '▦', 'Planner'],
    ['Wellness', '✿', 'Wellness'],
    ['Kitty', '♡', 'Kitty'],
    ['Preferences', '⚙', 'Prefs']
  ];

  const adaptiveHome = todayLogs.length > 0
    ? buildAdaptiveRemainingPlan({
        dateStr: date,
        todayLogs,
        existingPlans: todayPlans,
        profile: workspace.profile,
        catalogue: workspace.catalogue,
        customFoods: workspace.customFoods
      })
    : null;

  return (
    <div className="layout">
      <aside>
        <img src="/kitty.svg" alt="Kitty Bites" />
        <h2>Kitty Bites</h2>
        <small>NUTRITION & WELLNESS JOURNAL</small>
        <nav aria-label="Primary navigation">
          {navItems.map(([id, icon, label]) => (
            <button key={id} className={page === id ? 'active' : ''} onClick={() => setPage(id)}>
              <span aria-hidden="true">{icon}</span>
              <span>{label}</span>
            </button>
          ))}
        </nav>
        <p className="mode">{session ? `Cloud: ${session.user.email}` : 'Local browser preview'}</p>
      </aside>

      <main>
        <header>
          <div>
            <small>♡ KITTY BITES V2.0</small>
            <h1>
              {page === 'Home'
                ? `Hello${workspace.profile.preferred_name ? ', ' + workspace.profile.preferred_name : ''}!`
                : page === 'Kitty'
                ? 'Ask Kitty'
                : page === 'Wellness'
                ? 'Wellness Hub'
                : page}
            </h1>
            <p>{page === 'Home' ? "Nourish your day with little bites of joy." : 'Gentle, flexible tracking built around real life.'}</p>
          </div>
          <img src="/kitty.svg" alt="Kitty Bites mascot" />
        </header>

        <div className="sync-bar">
          {['Home', 'Diary', 'Planner', 'Wellness'].includes(page) && (
            <div className="date">
              <label style={{ margin: 0 }}>
                Date
                <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
              </label>
              <button className="secondary compact" onClick={() => setDate(todayStr())}>Today</button>
            </div>
          )}
          <span className={`badge ${syncStatus === 'synced' ? 'sage' : syncStatus === 'conflict' ? 'warn' : ''}`}>
            {syncStatus === 'synced' && 'Cloud synced ✓'}
            {syncStatus === 'pending' && `Syncing (${pendingCount})…`}
            {syncStatus === 'offline' && `Offline · saved locally (${pendingCount} queued)`}
            {syncStatus === 'conflict' && `Sync conflict (${conflicts.length})`}
            {syncStatus === 'local' && 'Local preview'}
          </span>
        </div>

        {notice && (
          <div role="status" className="notice" onClick={() => setNotice('')}>
            <span>{notice}</span>
            <strong>×</strong>
          </div>
        )}

        {conflicts.length > 0 && (
          <article className="pink-card">
            <h3>Sync Conflict Detected</h3>
            <p>Another device edited this record. Choose which version to keep without silent data loss:</p>
            {conflicts.map((c, idx) => (
              <div key={idx} className="actions">
                <button
                  className="compact"
                  onClick={async () => {
                    await removeOutboxMutation(accountKey, c.mutation.mutationId);
                    const stateKey = TABLE_TO_STATE_KEY[c.mutation.table];
                    if (c.mutation.table === 'user_profiles') {
                      const patched = { ...c.mutation.record, version: c.serverRecord?.version || 1 };
                      await saveProfile(patched);
                    } else if (stateKey) {
                      const patched = { ...c.mutation.record, version: c.serverRecord?.version || 1 };
                      await saveRecord(c.mutation.table, stateKey, patched);
                    }
                    setConflicts((list) => list.filter((_, i) => i !== idx));
                  }}
                >
                  Keep this device's edit
                </button>
                <button
                  className="secondary compact"
                  onClick={async () => {
                    await removeOutboxMutation(accountKey, c.mutation.mutationId);
                    const fresh = await hydrateWorkspace(accountKey, session?.user?.id);
                    setWorkspace(fresh.workspace);
                    setConflicts((list) => list.filter((_, i) => i !== idx));
                    setSyncStatus('synced');
                  }}
                >
                  Use server version
                </button>
              </div>
            ))}
          </article>
        )}

        {page === 'Home' && (
          <>
            {reminders.length > 0 && (
              <article className="sage-card">
                <small>GENTLE REMINDERS</small>
                {reminders.map((r) => <p key={r.id} style={{ margin: '4px 0' }}>{r.text}</p>)}
              </article>
            )}

            <section className="hero">
              <div className="actions" style={{ justifyContent: 'space-between' }}>
                <small>DAILY NUTRITION · {date}</small>
                <span className="pill">{daySummary.overallCoverage === 'none' ? 'No logs yet' : `Coverage: ${daySummary.overallCoverage}`}</span>
              </div>
              <h2>Little bites, big nourishment ♡</h2>
              <div className="metrics">
                {[
                  ['kcal', 'Calories', 'kcal', workspace.profile.goals?.kcal],
                  ['protein_g', 'Protein', 'g', workspace.profile.goals?.protein],
                  ['carbs_g', 'Carbs', 'g', workspace.profile.goals?.carbs],
                  ['fat_g', 'Fat', 'g', workspace.profile.goals?.fat],
                  ['fibre_g', 'Fibre', 'g', workspace.profile.goals?.fibre]
                ].map(([key, label, unit, goal]) => (
                  <div key={key}>
                    <small>{label}</small>
                    <strong>
                      {todayLogs.length && daySummary.totals[key] != null ? Math.round(daySummary.totals[key] * 10) / 10 : '—'}{' '}
                      <em>{unit}</em>
                    </strong>
                    {Number(goal) > 0 && <progress max={Number(goal)} value={daySummary.totals[key] || 0} />}
                  </div>
                ))}
              </div>
              <div className="actions" style={{ marginTop: 10 }}>
                <button className="plain compact" onClick={() => setShowMicros((s) => !s)}>
                  {showMicros ? 'Hide micronutrients ▲' : 'Show sugar, sat fat & micronutrients ▼'}
                </button>
              </div>
              {showMicros && (
                <div className="grid-3" style={{ marginTop: 10 }}>
                  {Object.entries(NUTRIENT_META)
                    .filter(([k]) => !['kcal', 'protein_g', 'carbs_g', 'fat_g', 'fibre_g'].includes(k))
                    .map(([k, meta]) => (
                      <div key={k} className="card" style={{ padding: 8, margin: 0 }}>
                        <small>{meta.label}</small>
                        <div><strong>{daySummary.totals[k] != null ? `${daySummary.totals[k]} ${meta.unit}` : 'Unknown'}</strong></div>
                      </div>
                    ))}
                </div>
              )}
              {(daySummary.unknownCount > 0 || daySummary.partialCount > 0) && (
                <p style={{ marginBottom: 0 }}>
                  <small>Some entries have unknown or partial nutrition data; missing values are never fabricated as zero.</small>
                </p>
              )}
            </section>

            <div className="actions">
              <button onClick={() => setModal({ slot: 'Breakfast' })}>＋ Log food / Snap / Voice</button>
              <button className="secondary" onClick={() => setPage('Planner')}>Plan meals</button>
              <button className="lavender" onClick={() => setPage('Wellness')}>Wellness Hub ✿</button>
            </div>

            {workspace.savedMeals.length > 0 && (
              <article>
                <small>SAVED USUAL MEALS (1-TAP LOG)</small>
                <div className="chips" style={{ marginTop: 8 }}>
                  {workspace.savedMeals.map((sm) => (
                    <button key={sm.id} className="chip" onClick={() => logSavedMeal(sm, date)}>
                      ＋ {sm.name}
                    </button>
                  ))}
                </div>
              </article>
            )}

            {adaptiveHome && adaptiveHome.proposedPlans.length > 0 && (
              <article className="kitty">
                <small>ADAPTIVE REMAINING MEALS</small>
                <p>{adaptiveHome.message}</p>
                <button className="compact" onClick={() => setPage('Planner')}>Review adaptive suggestions in Planner →</button>
              </article>
            )}

            <div className="grid-2">
              <article>
                <small>HYDRATION TODAY</small>
                <h3>{todayWater.reduce((s, w) => s + Number(w.amount_ml || 0), 0)} ml</h3>
                <div className="actions">
                  <button
                    className="secondary compact"
                    onClick={() =>
                      saveRecord('water_logs', 'waterLogs', {
                        id: crypto.randomUUID(),
                        log_date: date,
                        logged_at: new Date().toISOString(),
                        beverage: 'Water',
                        amount_ml: 250,
                        serving_label: '1 glass',
                        version: 1
                      })
                    }
                  >
                    ＋ 250 ml water
                  </button>
                  <button className="plain compact" onClick={() => setPage('Wellness')}>Open Wellness Hub →</button>
                </div>
              </article>

              <article>
                <small>HABITS TODAY</small>
                <h3>
                  {workspace.habitCompletions.filter((c) => c.completed_date === date).length} /{' '}
                  {workspace.habits.filter((h) => h.status === 'active').length} active checked
                </h3>
                <button className="secondary compact" onClick={() => setPage('Wellness')}>Check in habits →</button>
              </article>
            </div>

            <h2>{date === todayStr() ? "Today's menu" : `Menu for ${date}`}</h2>
            {todayPlans.length ? (
              todayPlans.map((p) => (
                <article key={p.id}>
                  <div className="actions" style={{ justifyContent: 'space-between' }}>
                    <div>
                      <small>{p.meal_slot} · {p.day_mode}</small>
                      <h3 style={{ margin: '2px 0' }}>{(p.items || []).map((i) => i.name).join(' + ')}</h3>
                    </div>
                    <button
                      className="compact"
                      disabled={p.status === 'consumed' || workspace.foodLogs.some((l) => l.planned_meal_id === p.id)}
                      onClick={() => markPlanConsumed(p)}
                    >
                      ✓ Ate this
                    </button>
                  </div>
                </article>
              ))
            ) : (
              <article>
                No meals planned for this date yet.{' '}
                <button className="secondary compact" onClick={() => setPage('Planner')}>Open Planner →</button>
              </article>
            )}

            <h2>Last 7 days · protein</h2>
            <article className="bars">
              {Array.from({ length: 7 }, (_, i) => {
                const d = new Date(`${date}T12:00:00`);
                d.setDate(d.getDate() - 6 + i);
                const ds = formatDateKey(d);
                const ls = workspace.foodLogs.filter((l) => (l.log_date || l.date) === ds);
                const v = ls.reduce((s, l) => s + Number(l.nutrition_snapshot?.protein_g || 0), 0);
                return (
                  <div key={ds}>
                    <small>{ls.length ? `${Math.round(v)}g` : '—'}</small>
                    <div className="bar" style={{ height: `${Math.min(115, Math.max(4, v * 1.8))}px` }} />
                    <small>{ds.slice(5)}</small>
                  </div>
                );
              })}
            </article>
          </>
        )}

        {pendingConsumePlan && (
          <article className="pink-card">
            <small>WIDGET ACTION CONFIRMATION ♡</small>
            <h3>Mark {pendingConsumePlan.meal_slot} as eaten?</h3>
            <p>{(pendingConsumePlan.items || []).map((i) => `${i.quantity ?? i.grams} ${i.unit || 'g'} ${i.name}`).join(' · ')}</p>
            <div className="actions">
              <button
                onClick={async () => {
                  const target = pendingConsumePlan;
                  setPendingConsumePlan(null);
                  await markPlanConsumed(target);
                }}
              >
                ✓ Confirm & log to Diary
              </button>
              <button className="secondary" onClick={() => setPendingConsumePlan(null)}>Cancel</button>
            </div>
          </article>
        )}

        <Suspense fallback={<article>Loading view… ♡</article>}>
        {page === 'Diary' && (
          <DiaryAndReports
            date={date}
            todayStr={todayStr()}
            onChangeDate={setDate}
            workspace={workspace}
            requestedSubtab={requestedDiarySubtab}
            onOpenLogModal={(slot, log = null) => setModal(log || { slot })}
            onDeleteLog={(log) => deleteRecord('food_logs', 'foodLogs', log)}
            onSaveSavedMeal={(sm) => {
              saveRecord('saved_meals', 'savedMeals', sm);
              setNotice('Saved meal updated ♡');
            }}
            onDeleteSavedMeal={(sm) => deleteRecord('saved_meals', 'savedMeals', sm)}
            onLogSavedMeal={logSavedMeal}
            onAddSavedMealToPlan={(sm, d) =>
              savePlans([
                {
                  plan_date: d,
                  meal_slot: sm.default_slot || 'Lunch',
                  day_mode: 'home',
                  items: (sm.items || []).map((i) => ({ name: i.foodName, quantity: i.quantity, unit: i.unit, grams: i.gramsEquivalent }))
                }
              ])
            }
            onSaveRecipe={(r) => {
              saveRecord('user_recipes', 'recipes', r);
              setNotice('Recipe saved ♡');
            }}
            onDeleteRecipe={(r) => deleteRecord('user_recipes', 'recipes', r)}
            onSaveCustomFood={(cf) => {
              saveRecord('user_custom_foods', 'customFoods', cf);
              setNotice('Custom food saved ♡');
            }}
            onDeleteCustomFood={(cf) => deleteRecord('user_custom_foods', 'customFoods', cf)}
          />
        )}

        {page === 'Planner' && (
          <PlannerView
            date={date}
            workspace={workspace}
            onSavePlans={savePlans}
            onDeletePlan={(p) => deleteRecord('meal_plans', 'mealPlans', p)}
            onMarkPlanConsumed={markPlanConsumed}
            onOpenLogModal={(slot, log = null, plan = false) => setModal(plan ? { slot, plan: true } : log || { slot })}
            onUpdateProfile={saveProfile}
          />
        )}

        {page === 'Wellness' && (
          <WellnessHub
            date={date}
            workspace={workspace}
            onSaveRecord={saveRecord}
            onDeleteRecord={deleteRecord}
            onUpdateProfile={saveProfile}
            onNotify={setNotice}
          />
        )}

        {page === 'Kitty' && (
          <KittyAssistantView
            date={date}
            workspace={workspace}
            accessToken={session?.access_token}
            supabaseUrl={supabaseUrl}
            onSaveLogs={saveFoodLogs}
            onSavePlans={savePlans}
            onSaveRecipe={(r) => saveRecord('user_recipes', 'recipes', r)}
            onAppendAssistantMessage={appendAssistantMessage}
            onUpdateProfile={saveProfile}
            onOpenLogModal={(slot) => setModal({ slot })}
          />
        )}

        {page === 'Preferences' && (
          <OnboardingAndPrefs
            workspace={workspace}
            isCloud={Boolean(session)}
            onSaveProfile={saveProfile}
            onExportData={() => {
              const blob = new Blob([JSON.stringify(workspace, null, 2)], { type: 'application/json' });
              const a = document.createElement('a');
              a.href = URL.createObjectURL(blob);
              a.download = `kitty-bites-export-${todayStr()}.json`;
              a.click();
              URL.revokeObjectURL(a.href);
            }}
            onSignOut={handleSignOut}
            onResetPassword={async () => {
              if (!supabase || !session?.user?.email) return;
              const { error } = await supabase.auth.resetPasswordForEmail(session.user.email, {
                redirectTo: getAuthRedirectUrl()
              });
              setNotice(error ? error.message : 'Password reset email sent.');
            }}
            onWipeAllData={handleWipeAllData}
            onNotify={setNotice}
          />
        )}
        </Suspense>
      </main>

      {modal && (
        <Suspense fallback={<div className="overlay"><div className="dialog">Loading logger… ♡</div></div>}>
          <FoodLogModal
            modal={modal}
            date={date}
            profile={workspace.profile}
            catalogue={workspace.catalogue}
            customFoods={workspace.customFoods}
            recipes={workspace.recipes}
            accessToken={session?.access_token}
            supabaseUrl={supabaseUrl}
            onClose={() => setModal(null)}
            onSaveLogs={saveFoodLogs}
            onSavePlanItem={({ slot, item }) => {
              const existing = todayPlans.find((p) => p.meal_slot === slot);
              return savePlans([
                {
                  plan_date: date,
                  meal_slot: slot,
                  day_mode: 'home',
                  items: [...(existing?.items || []), item]
                }
              ]);
            }}
            onNotify={setNotice}
          />
        </Suspense>
      )}
    </div>
  );
}
