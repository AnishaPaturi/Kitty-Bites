import { formatDateKey } from '../lib/dateUtils.js';
import { round2, scaleNutrition, summarizeLogsNutrition } from '../lib/nutrition.js';
import { MEAL_SLOTS, inferDayMode } from '../lib/plannerEngine.js';

export const WIDGET_SCHEMA_VERSION = 1;
export const WIDGET_IDS = ['W01', 'W02', 'W03', 'W04', 'W05', 'W06', 'W07', 'W08'];

const SHORT_WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/**
 * Deterministic non-PII hash for account ownership verification inside widget snapshots.
 * Never exposes email, Supabase user UUID, or auth tokens.
 */
export function hashAccountIdentifier(accountKey) {
  const str = String(accountKey || 'signed_out');
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `kb_${(h >>> 0).toString(16).padStart(8, '0')}`;
}

function addDaysToDateStr(dateStr, deltaDays) {
  const d = new Date(`${dateStr}T12:00:00`);
  d.setDate(d.getDate() + deltaDays);
  return formatDateKey(d);
}

function parsePositiveGoal(val) {
  if (val === null || val === undefined || val === '') return null;
  const num = Number(val);
  return Number.isFinite(num) && num > 0 ? round2(num) : null;
}

function summarizeSlotStatus(slot, slotLogs, slotPlan, allTodayLogs) {
  const planItems = Array.isArray(slotPlan?.items) ? slotPlan.items : [];
  const consumedByPlan = Boolean(
    slotPlan &&
      (slotPlan.status === 'consumed' ||
        allTodayLogs.some((l) => l.planned_meal_id && l.planned_meal_id === slotPlan.id))
  );
  const hasLogs = slotLogs.length > 0;
  const hasPlan = planItems.length > 0;

  let status = 'none';
  if (consumedByPlan) {
    status = 'eaten';
  } else if (hasLogs) {
    status = 'logged';
  } else if (hasPlan) {
    status = 'planned';
  }

  const slotSummary = summarizeLogsNutrition(slotLogs);
  const isNutritionallyComplete = hasLogs && slotSummary.overallCoverage === 'complete';

  return {
    slot,
    status,
    dayMode: slotPlan?.day_mode || 'home',
    planId: slotPlan?.id || null,
    planVersion: slotPlan?.version ?? null,
    plannedCount: planItems.length,
    loggedCount: slotLogs.length,
    isNutritionallyComplete,
    plannedItems: planItems.map((it) => ({
      name: String(it.name || ''),
      quantity: Number(it.quantity ?? it.grams ?? 1),
      unit: String(it.unit || 'g'),
      grams: it.grams != null ? Number(it.grams) : null
    })),
    loggedItems: slotLogs.map((l) => ({
      name: String(l.food_name || ''),
      quantity: Number(l.quantity || 0),
      unit: String(l.unit || 'g'),
      grams: l.grams_equivalent != null ? Number(l.grams_equivalent) : null,
      coverageStatus: l.coverage_status || 'unknown'
    })),
    deepLink: `kittybites://diary?meal=${slot.toLowerCase()}`
  };
}

function estimatePlanNutrition(plan, catalogue = [], customFoods = []) {
  const items = Array.isArray(plan?.items) ? plan.items : [];
  if (!items.length) {
    return { kcal: null, proteinG: null, coverageStatus: 'none' };
  }
  const pool = [...(customFoods || []), ...(catalogue || [])];
  let kcalSum = 0;
  let proteinSum = 0;
  let anyKcal = false;
  let anyProtein = false;
  let unknownCount = 0;

  for (const it of items) {
    const matched = pool.find((f) => f.name?.toLowerCase() === (it.name || '').toLowerCase());
    if (!matched) {
      unknownCount += 1;
      continue;
    }
    const grams = Number(it.grams || 100);
    const { snapshot, coverageStatus } = scaleNutrition(matched, grams);
    if (coverageStatus === 'unknown') unknownCount += 1;
    if (snapshot.kcal != null) {
      kcalSum += snapshot.kcal;
      anyKcal = true;
    }
    if (snapshot.protein_g != null) {
      proteinSum += snapshot.protein_g;
      anyProtein = true;
    }
  }

  let coverageStatus = 'unknown';
  if (anyKcal || anyProtein) {
    coverageStatus = unknownCount > 0 ? 'partial' : 'estimated';
  }
  return {
    kcal: anyKcal ? round2(kcalSum) : null,
    proteinG: anyProtein ? round2(proteinSum) : null,
    coverageStatus
  };
}

function buildNextPlannedMeal({ dateStr, todayPlans, todayLogs, catalogue, customFoods }) {
  const consumedPlanIds = new Set(todayLogs.map((l) => l.planned_meal_id).filter(Boolean));
  const loggedSlots = new Set(todayLogs.map((l) => l.meal_slot));

  let chosen = null;
  for (const slot of MEAL_SLOTS) {
    const plan = todayPlans.find((p) => p.meal_slot === slot);
    if (!plan || !Array.isArray(plan.items) || plan.items.length === 0) continue;
    if (plan.status === 'consumed' || plan.status === 'skipped' || consumedPlanIds.has(plan.id)) continue;
    if (!loggedSlots.has(slot)) {
      chosen = plan;
      break;
    }
  }

  // Fallback: if every slot with logs still has another unconsumed plan
  if (!chosen) {
    for (const slot of MEAL_SLOTS) {
      const plan = todayPlans.find((p) => p.meal_slot === slot);
      if (!plan || !Array.isArray(plan.items) || plan.items.length === 0) continue;
      if (plan.status === 'consumed' || plan.status === 'skipped' || consumedPlanIds.has(plan.id)) continue;
      chosen = plan;
      break;
    }
  }

  if (!chosen) {
    const anyPlanned = todayPlans.some((p) => (p.items || []).length > 0);
    return {
      available: false,
      allCompleted: anyPlanned,
      planId: null,
      planVersion: null,
      slot: null,
      dayMode: null,
      items: [],
      summaryText: '',
      estimatedNutrition: { kcal: null, proteinG: null, coverageStatus: 'none' },
      openDeepLink: `kittybites://planner?date=${dateStr}`,
      consumeDeepLink: null,
      emptyMessage: anyPlanned
        ? 'All planned meals for today are logged ♡'
        : 'No meals planned for today yet.'
    };
  }

  const items = (chosen.items || []).map((it) => ({
    name: String(it.name || ''),
    quantity: Number(it.quantity ?? it.grams ?? 1),
    unit: String(it.unit || 'g'),
    grams: it.grams != null ? Number(it.grams) : null
  }));
  const est = estimatePlanNutrition(chosen, catalogue, customFoods);
  const slotLower = chosen.meal_slot.toLowerCase();

  return {
    available: true,
    allCompleted: false,
    planId: chosen.id || null,
    planVersion: chosen.version ?? 1,
    slot: chosen.meal_slot,
    dayMode: chosen.day_mode || 'home',
    items,
    summaryText: items.map((i) => i.name).join(' + '),
    estimatedNutrition: est,
    openDeepLink: `kittybites://planner?date=${dateStr}&slot=${slotLower}`,
    consumeDeepLink: chosen.id
      ? `kittybites://planner?date=${dateStr}&slot=${slotLower}&consumePlanId=${encodeURIComponent(chosen.id)}`
      : `kittybites://planner?date=${dateStr}&slot=${slotLower}`,
    emptyMessage: null
  };
}

/**
 * Deterministic, gentle, non-shaming companion message selector for W07.
 * Never uses guilt-based language or invents nutritional claims.
 */
export function selectKittyCompanionMessage({
  authState = 'ready',
  preferredName = '',
  todayLogs = [],
  todayPlans = [],
  nextPlannedMeal = null,
  isStale = false,
  hour = 12
}) {
  if (authState === 'signed_out') {
    return {
      message: 'Sign in to view your food journal & plans ♡',
      subtitle: 'Your pastel diary is waiting',
      mood: 'gentle',
      targetDeepLink: 'kittybites://home'
    };
  }
  if (authState === 'onboarding_incomplete') {
    return {
      message: 'Finish your kitchen setup to personalize meals ♡',
      subtitle: 'Takes less than a minute',
      mood: 'welcome',
      targetDeepLink: 'kittybites://home'
    };
  }

  const namePart = preferredName ? `, ${preferredName}` : '';
  const loggedSlots = new Set(todayLogs.map((l) => l.meal_slot));

  if (nextPlannedMeal?.available) {
    return {
      message: `Your next planned ${nextPlannedMeal.slot.toLowerCase()} is ready to view ♡`,
      subtitle: nextPlannedMeal.summaryText,
      mood: 'planner',
      targetDeepLink: nextPlannedMeal.openDeepLink || 'kittybites://planner'
    };
  }

  if (!todayLogs.length && !todayPlans.length) {
    return {
      message: `Your food journal is ready whenever you are${namePart}!`,
      subtitle: isStale ? 'Offline cache ready · tap to log' : 'Little bites, gentle nourishment ♡',
      mood: 'ready',
      targetDeepLink: 'kittybites://diary'
    };
  }

  if (hour >= 12 && hour < 16 && !loggedSlots.has('Lunch')) {
    return {
      message: 'Have you logged your lunch yet? ♡',
      subtitle: 'Tap to add a quick entry or snap',
      mood: 'reminder',
      targetDeepLink: 'kittybites://diary?meal=lunch'
    };
  }

  if (hour >= 16 && hour < 20 && !loggedSlots.has('Snack')) {
    return {
      message: 'A little sweetness in every meal ♡',
      subtitle: 'Log an afternoon snack or tea anytime',
      mood: 'gentle',
      targetDeepLink: 'kittybites://diary?meal=snack'
    };
  }

  if (!todayPlans.length) {
    return {
      message: "Let's plan something delicious ♡",
      subtitle: 'Open Planner for South Indian & kitchen-matched ideas',
      mood: 'planner',
      targetDeepLink: 'kittybites://planner'
    };
  }

  return {
    message: `Nourishing rhythm today${namePart} ♡`,
    subtitle: 'Tap to chat with Kitty or check today’s balance',
    mood: 'happy',
    targetDeepLink: 'kittybites://kitty'
  };
}

/**
 * Build the canonical, schema-versioned widget snapshot from active Kitty Bites state.
 * Reuses summarizeLogsNutrition, scaleNutrition, and inferDayMode directly so
 * widget figures can never diverge from the main app.
 */
export function buildWidgetSnapshot({
  accountKey = 'signed_out',
  isAuthenticated = false,
  isLocalPreview = false,
  workspace = null,
  syncStatus = 'synced',
  online = true,
  lastSyncedAt = null,
  now = new Date()
} = {}) {
  const currentDate = formatDateKey(now);
  const profile = workspace?.profile || {};
  const timezone =
    profile?.wellness_settings?.timezone ||
    (typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : 'UTC') ||
    'UTC';

  const signedIn = Boolean(isAuthenticated || isLocalPreview);
  let authState = 'signed_out';
  if (signedIn) {
    authState = profile?.onboarded ? 'ready' : 'onboarding_incomplete';
  }

  const hideNutrition = Boolean(profile?.wellness_settings?.hide_widget_nutrition);

  if (authState === 'signed_out') {
    return sanitizeWidgetSnapshot({
      schemaVersion: WIDGET_SCHEMA_VERSION,
      generatedAt: now.toISOString(),
      currentDate,
      timezone,
      lastSyncedAt: null,
      accountIdHash: 'signed_out',
      authState: 'signed_out',
      preferredName: '',
      privacy: { hideNutrition: false },
      sync: { status: 'signed_out', online: Boolean(online), isStale: false },
      todayNutrition: {
        hasLogs: false,
        entryCount: 0,
        overallCoverage: 'none',
        hasIncompleteNutrition: false,
        kcal: null,
        proteinG: null,
        carbsG: null,
        fatG: null,
        fibreG: null,
        goals: { kcal: null, proteinG: null, carbsG: null, fatG: null, fibreG: null },
        progress: { kcalPct: null, proteinPct: null },
        remaining: { kcal: null, proteinG: null, kcalExceededBy: 0, proteinExceededBy: 0 }
      },
      todayMeals: MEAL_SLOTS.map((slot) => summarizeSlotStatus(slot, [], null, [])),
      nextPlannedMeal: {
        available: false,
        allCompleted: false,
        planId: null,
        planVersion: null,
        slot: null,
        dayMode: null,
        items: [],
        summaryText: '',
        estimatedNutrition: { kcal: null, proteinG: null, coverageStatus: 'none' },
        openDeepLink: 'kittybites://home',
        consumeDeepLink: null,
        emptyMessage: 'Sign in to see your planned meals ♡'
      },
      weeklyHistory: {
        days: Array.from({ length: 7 }, (_, i) => {
          const ds = addDaysToDateStr(currentDate, -6 + i);
          const d = new Date(`${ds}T12:00:00`);
          return {
            date: ds,
            dayShort: SHORT_WEEKDAYS[d.getDay()],
            dateLabel: ds.slice(5),
            isToday: ds === currentDate,
            hasLogs: false,
            entryCount: 0,
            kcal: null,
            proteinG: null,
            coverage: 'none'
          };
        }),
        averages: { daysWithKcal: 0, daysWithProtein: 0, avgKcal: null, avgProteinG: null }
      },
      weeklyPlanner: {
        days: Array.from({ length: 7 }, (_, i) => {
          const ds = addDaysToDateStr(currentDate, i);
          const d = new Date(`${ds}T12:00:00`);
          return {
            date: ds,
            dayShort: SHORT_WEEKDAYS[d.getDay()],
            dayNum: String(d.getDate()),
            isToday: ds === currentDate,
            dayMode: 'home',
            deepLink: 'kittybites://home',
            slots: Object.fromEntries(MEAL_SLOTS.map((s) => [s, { status: 'none', summary: '' }]))
          };
        })
      },
      kittyCompanion: selectKittyCompanionMessage({ authState: 'signed_out' })
    });
  }

  const allLogs = Array.isArray(workspace?.foodLogs) ? workspace.foodLogs : [];
  const allPlans = Array.isArray(workspace?.mealPlans) ? workspace.mealPlans : [];
  const catalogue = Array.isArray(workspace?.catalogue) ? workspace.catalogue : [];
  const customFoods = Array.isArray(workspace?.customFoods) ? workspace.customFoods : [];

  const todayLogs = allLogs.filter((l) => (l.log_date || l.date) === currentDate);
  const todayPlans = allPlans.filter((p) => (p.plan_date || p.date) === currentDate);
  const daySummary = summarizeLogsNutrition(todayLogs);

  const kcalGoal = parsePositiveGoal(profile?.goals?.kcal);
  const proteinGoal = parsePositiveGoal(profile?.goals?.protein);
  const carbsGoal = parsePositiveGoal(profile?.goals?.carbs);
  const fatGoal = parsePositiveGoal(profile?.goals?.fat);
  const fibreGoal = parsePositiveGoal(profile?.goals?.fibre);

  const kcalVal = todayLogs.length ? daySummary.totals.kcal : null;
  const proteinVal = todayLogs.length ? daySummary.totals.protein_g : null;
  const carbsVal = todayLogs.length ? daySummary.totals.carbs_g : null;
  const fatVal = todayLogs.length ? daySummary.totals.fat_g : null;
  const fibreVal = todayLogs.length ? daySummary.totals.fibre_g : null;

  const kcalPct = kcalGoal && kcalVal != null ? Math.round((kcalVal / kcalGoal) * 100) : null;
  const proteinPct = proteinGoal && proteinVal != null ? Math.round((proteinVal / proteinGoal) * 100) : null;

  const kcalRem = kcalGoal && kcalVal != null ? Math.max(0, round2(kcalGoal - kcalVal)) : null;
  const proteinRem = proteinGoal && proteinVal != null ? Math.max(0, round2(proteinGoal - proteinVal)) : null;

  const todayMeals = MEAL_SLOTS.map((slot) => {
    const slotLogs = todayLogs.filter((l) => l.meal_slot === slot);
    const slotPlan = todayPlans.find((p) => p.meal_slot === slot) || null;
    return summarizeSlotStatus(slot, slotLogs, slotPlan, todayLogs);
  });

  const nextPlannedMeal = buildNextPlannedMeal({
    dateStr: currentDate,
    todayPlans,
    todayLogs,
    catalogue,
    customFoods
  });

  // 7-day history (ending today)
  let sumKcalDays = 0;
  let countKcalDays = 0;
  let sumProteinDays = 0;
  let countProteinDays = 0;

  const historyDays = Array.from({ length: 7 }, (_, i) => {
    const ds = addDaysToDateStr(currentDate, -6 + i);
    const d = new Date(`${ds}T12:00:00`);
    const dayLogs = allLogs.filter((l) => (l.log_date || l.date) === ds);
    const sum = summarizeLogsNutrition(dayLogs);
    const dayKcal = dayLogs.length ? sum.totals.kcal : null;
    const dayProtein = dayLogs.length ? sum.totals.protein_g : null;

    if (dayKcal != null) {
      sumKcalDays += dayKcal;
      countKcalDays += 1;
    }
    if (dayProtein != null) {
      sumProteinDays += dayProtein;
      countProteinDays += 1;
    }

    return {
      date: ds,
      dayShort: SHORT_WEEKDAYS[d.getDay()],
      dateLabel: ds.slice(5),
      isToday: ds === currentDate,
      hasLogs: dayLogs.length > 0,
      entryCount: dayLogs.length,
      kcal: hideNutrition ? null : dayKcal,
      proteinG: hideNutrition ? null : dayProtein,
      coverage: sum.overallCoverage
    };
  });

  // 7-day planner overview (starting today)
  const plannerDays = Array.from({ length: 7 }, (_, i) => {
    const ds = addDaysToDateStr(currentDate, i);
    const d = new Date(`${ds}T12:00:00`);
    const dayLogs = allLogs.filter((l) => (l.log_date || l.date) === ds);
    const dayPlans = allPlans.filter((p) => (p.plan_date || p.date) === ds);
    const slotsObj = {};
    for (const slot of MEAL_SLOTS) {
      const slotLogs = dayLogs.filter((l) => l.meal_slot === slot);
      const slotPlan = dayPlans.find((p) => p.meal_slot === slot) || null;
      const st = summarizeSlotStatus(slot, slotLogs, slotPlan, dayLogs);
      const summaryName =
        st.status === 'planned' || st.status === 'eaten'
          ? st.plannedItems.map((it) => it.name).join(' + ')
          : st.loggedItems.map((it) => it.name).join(' + ');
      slotsObj[slot] = {
        status: st.status,
        summary: summaryName
      };
    }
    return {
      date: ds,
      dayShort: SHORT_WEEKDAYS[d.getDay()],
      dayNum: String(d.getDate()),
      isToday: ds === currentDate,
      dayMode: inferDayMode(ds, profile),
      deepLink: `kittybites://planner?date=${ds}`,
      slots: slotsObj
    };
  });

  const isStale = Boolean(!online || syncStatus === 'offline' || syncStatus === 'pending' || syncStatus === 'conflict');

  const snapshot = {
    schemaVersion: WIDGET_SCHEMA_VERSION,
    generatedAt: now.toISOString(),
    currentDate,
    timezone,
    lastSyncedAt: lastSyncedAt || (syncStatus === 'synced' ? now.toISOString() : null),
    accountIdHash: hashAccountIdentifier(accountKey),
    authState,
    preferredName: profile?.preferred_name ? String(profile.preferred_name).split(/\s+/)[0] : '',
    privacy: { hideNutrition },
    sync: {
      status: syncStatus,
      online: Boolean(online),
      isStale
    },
    todayNutrition: {
      hasLogs: todayLogs.length > 0,
      entryCount: todayLogs.length,
      overallCoverage: daySummary.overallCoverage,
      hasIncompleteNutrition: daySummary.unknownCount > 0 || daySummary.partialCount > 0,
      kcal: hideNutrition ? null : kcalVal,
      proteinG: hideNutrition ? null : proteinVal,
      carbsG: hideNutrition ? null : carbsVal,
      fatG: hideNutrition ? null : fatVal,
      fibreG: hideNutrition ? null : fibreVal,
      goals: {
        kcal: hideNutrition ? null : kcalGoal,
        proteinG: hideNutrition ? null : proteinGoal,
        carbsG: hideNutrition ? null : carbsGoal,
        fatG: hideNutrition ? null : fatGoal,
        fibreG: hideNutrition ? null : fibreGoal
      },
      progress: {
        kcalPct: hideNutrition ? null : kcalPct,
        proteinPct: hideNutrition ? null : proteinPct
      },
      remaining: {
        kcal: hideNutrition ? null : kcalRem,
        proteinG: hideNutrition ? null : proteinRem,
        kcalExceededBy: !hideNutrition && kcalGoal && kcalVal != null && kcalVal > kcalGoal ? round2(kcalVal - kcalGoal) : 0,
        proteinExceededBy:
          !hideNutrition && proteinGoal && proteinVal != null && proteinVal > proteinGoal ? round2(proteinVal - proteinGoal) : 0
      }
    },
    todayMeals,
    nextPlannedMeal: hideNutrition
      ? { ...nextPlannedMeal, estimatedNutrition: { kcal: null, proteinG: null, coverageStatus: 'hidden' } }
      : nextPlannedMeal,
    weeklyHistory: {
      days: historyDays,
      averages: {
        daysWithKcal: hideNutrition ? 0 : countKcalDays,
        daysWithProtein: hideNutrition ? 0 : countProteinDays,
        avgKcal: !hideNutrition && countKcalDays > 0 ? Math.round(sumKcalDays / countKcalDays) : null,
        avgProteinG: !hideNutrition && countProteinDays > 0 ? round2(sumProteinDays / countProteinDays) : null
      }
    },
    weeklyPlanner: {
      days: plannerDays
    },
    kittyCompanion: selectKittyCompanionMessage({
      authState,
      preferredName: profile?.preferred_name ? String(profile.preferred_name).split(/\s+/)[0] : '',
      todayLogs,
      todayPlans,
      nextPlannedMeal,
      isStale,
      hour: now.getHours()
    })
  };

  return sanitizeWidgetSnapshot(snapshot);
}

/**
 * Strip any accidental auth/secret keys before writing to shared platform storage.
 */
export function sanitizeWidgetSnapshot(snapshot) {
  const forbiddenKeys = new Set(['access_token', 'refresh_token', 'token', 'jwt', 'email', 'password', 'user_id', 'service_role']);
  const clone = JSON.parse(
    JSON.stringify(snapshot, (k, v) => (forbiddenKeys.has(String(k).toLowerCase()) ? undefined : v))
  );
  return clone;
}
