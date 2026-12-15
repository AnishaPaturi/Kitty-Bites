import { FOOD_CATALOGUE } from '../data/foodCatalogue.js';
import {
  enqueueOutboxMutation,
  getOutboxMutations,
  readOfflineSnapshot,
  removeOutboxMutation,
  writeOfflineSnapshot
} from './offlineStore.js';
import { supabase } from './supabase.js';

export const DEFAULT_PROFILE = {
  preferred_name: '',
  onboarded: false,
  dietary_type: 'vegetarian',
  cuisines: ['South Indian vegetarian'],
  liked_foods: ['Red bobbarlu', 'Peanuts', 'Rajma', 'Pesarattu', 'Brown rice', 'Sprouts', 'Nalla senagalu', 'Green gram'],
  disliked_foods: [],
  avoid_foods: ['White rice', 'Maida', 'Wheat', 'Milk'],
  allergies: [],
  goals: { kcal: '', protein: '', carbs: '', fat: '', fibre: '', water_ml: 2000, sleep_hours: 7.5, weight_kg: '' },
  meal_schedule: { Breakfast: '08:30', Lunch: '13:00', Snack: '17:00', Dinner: '20:00' },
  cooking_time_mins: 30,
  household_servings: { bowl_g: 180, cup_g: 180, tbsp_g: 15, tsp_g: 5 },
  office_config: {
    working_days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
    prep_time_mins: 25,
    lunchbox: true,
    fridge_available: true,
    reheat_available: true,
    office_snacks: ['Sprouts', 'Peanuts'],
    advance_prep: false,
    lunch_prefs: 'Rice-based vegetarian lunch'
  },
  kitchen_ingredients: ['Brown rice', 'Red bobbarlu', 'Rajma', 'Green gram', 'Nalla senagalu', 'Peanuts'],
  wellness_settings: {
    enable_weight: true,
    enable_meal_scoring: true,
    height_cm: null,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata',
    quiet_hours: { start: '22:30', end: '07:00' },
    reminders: { meals: false, water: false, sleep: false, habits: false },
    ai_consent: false
  },
  version: 1
};

export const INITIAL_WORKSPACE = {
  profile: DEFAULT_PROFILE,
  catalogue: FOOD_CATALOGUE,
  customFoods: [],
  recipes: [],
  savedMeals: [],
  foodLogs: [],
  mealPlans: [],
  assistantMessages: [],
  weightLogs: [],
  exerciseLogs: [],
  workoutTemplates: [],
  waterLogs: [],
  sleepLogs: [],
  habits: [],
  habitCompletions: [],
  coachingProfiles: [],
  coachingRequests: [],
  connectedDevices: []
};

function parseCsvList(val) {
  if (Array.isArray(val)) return val;
  return String(val || '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);
}

/**
 * Safely migrate legacy public.diet_state JSON record into normalized V2 tables
 * if the user has a legacy row and has not yet been migrated.
 */
async function checkAndMigrateLegacyDietState(userId) {
  if (!supabase || !userId) return null;
  const { data: legacy, error } = await supabase
    .from('diet_state')
    .select('data, updated_at')
    .eq('user_id', userId)
    .maybeSingle();
  if (error || !legacy?.data) return null;

  const d = legacy.data;
  const profileRow = {
    user_id: userId,
    preferred_name: d.name || '',
    onboarded: Boolean(d.onboarded),
    dietary_type: /vegan/i.test(d.cuisine || '') ? 'vegan' : 'vegetarian',
    cuisines: d.cuisine ? [d.cuisine] : DEFAULT_PROFILE.cuisines,
    liked_foods: parseCsvList(d.liked),
    avoid_foods: parseCsvList(d.avoid),
    allergies: parseCsvList(d.allergies),
    goals: d.goals || {},
    kitchen_ingredients: parseCsvList(d.ingredients),
    office_config: { ...DEFAULT_PROFILE.office_config, lunch_prefs: d.work || '' }
  };

  await supabase.from('user_profiles').upsert(profileRow, { onConflict: 'user_id' });

  for (const c of d.custom || []) {
    await supabase.from('user_custom_foods').insert({
      user_id: userId,
      name: c.name,
      kcal: c.kcal ?? null,
      protein_g: c.protein ?? null,
      carbs_g: c.carbs ?? null,
      fat_g: c.fat ?? null,
      fibre_g: c.fibre ?? null
    });
  }

  for (const p of d.plans || []) {
    if (!p.date || !p.slot) continue;
    await supabase
      .from('meal_plans')
      .upsert(
        {
          user_id: userId,
          plan_date: p.date,
          meal_slot: p.slot,
          day_mode: 'home',
          items: p.items || [],
          status: 'planned'
        },
        { onConflict: 'user_id,plan_date,meal_slot', ignoreDuplicates: true }
      );
  }

  for (const l of d.logs || []) {
    if (!l.date || !l.name) continue;
    const idemp = `legacy:${userId}:${l.id || `${l.date}:${l.slot}:${l.name}`}`;
    const g = Number(l.grams || 100);
    await supabase.from('food_logs').upsert(
      {
        user_id: userId,
        log_date: l.date,
        meal_slot: l.slot || 'Breakfast',
        food_source: 'manual',
        idempotency_key: idemp,
        food_name: l.name,
        quantity: g,
        unit: 'g',
        grams_equivalent: g,
        raw_or_cooked: 'cooked',
        nutrition_snapshot: l.nutrition || {},
        coverage_status: l.nutrition?.kcal != null ? 'partial' : 'unknown',
        source_type: 'manual'
      },
      { onConflict: 'user_id,idempotency_key', ignoreDuplicates: true }
    );
  }

  return true;
}

/**
 * Hydrate full user workspace from Supabase (with offline IndexedDB fallback).
 */
export async function hydrateWorkspace(accountKey, userId) {
  const cached = await readOfflineSnapshot(accountKey);
  if (!supabase || !userId) {
    return {
      workspace: cached ? { ...INITIAL_WORKSPACE, ...cached, catalogue: FOOD_CATALOGUE } : { ...INITIAL_WORKSPACE },
      fromCache: Boolean(cached),
      v2SchemaAvailable: true
    };
  }

  try {
    // Check if user_profiles exists; if not, check legacy diet_state migration
    let { data: prof, error: profErr } = await supabase
      .from('user_profiles')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();

    if (profErr && /relation .* does not exist/i.test(profErr.message || '')) {
      // V2 SQL schema hasn't been executed on this Supabase instance yet; read legacy diet_state safely
      const { data: legacy } = await supabase.from('diet_state').select('data').eq('user_id', userId).maybeSingle();
      return {
        workspace: {
          ...INITIAL_WORKSPACE,
          ...(cached || {}),
          profile: {
            ...DEFAULT_PROFILE,
            preferred_name: legacy?.data?.name || cached?.profile?.preferred_name || '',
            onboarded: Boolean(legacy?.data?.onboarded || cached?.profile?.onboarded)
          }
        },
        fromCache: false,
        v2SchemaAvailable: false
      };
    }

    if (!prof) {
      await checkAndMigrateLegacyDietState(userId);
      const retry = await supabase.from('user_profiles').select('*').eq('user_id', userId).maybeSingle();
      prof = retry.data;
    }

    const [
      catRes,
      customRes,
      recRes,
      savedRes,
      logsRes,
      plansRes,
      msgRes,
      weightRes,
      exRes,
      tmplRes,
      waterRes,
      sleepRes,
      habRes,
      habCompRes,
      coachProfRes,
      coachReqRes,
      devRes
    ] = await Promise.all([
      supabase.from('food_catalogue').select('*').order('name'),
      supabase.from('user_custom_foods').select('*').eq('user_id', userId).is('deleted_at', null),
      supabase.from('user_recipes').select('*').eq('user_id', userId).is('deleted_at', null),
      supabase.from('saved_meals').select('*').eq('user_id', userId).is('deleted_at', null),
      supabase.from('food_logs').select('*').eq('user_id', userId).is('deleted_at', null).order('log_date', { ascending: false }).limit(800),
      supabase.from('meal_plans').select('*').eq('user_id', userId).is('deleted_at', null).order('plan_date', { ascending: false }).limit(200),
      supabase.from('assistant_messages').select('*').eq('user_id', userId).order('created_at', { ascending: true }).limit(60),
      supabase.from('weight_logs').select('*').eq('user_id', userId).is('deleted_at', null).order('log_date', { ascending: false }).limit(365),
      supabase.from('exercise_logs').select('*').eq('user_id', userId).is('deleted_at', null).order('log_date', { ascending: false }).limit(365),
      supabase.from('workout_templates').select('*').eq('user_id', userId),
      supabase.from('water_logs').select('*').eq('user_id', userId).is('deleted_at', null).order('log_date', { ascending: false }).limit(500),
      supabase.from('sleep_logs').select('*').eq('user_id', userId).is('deleted_at', null).order('sleep_date', { ascending: false }).limit(365),
      supabase.from('habits').select('*').eq('user_id', userId),
      supabase.from('habit_completions').select('*').eq('user_id', userId).order('completed_date', { ascending: false }).limit(1000),
      supabase.from('coaching_profiles').select('*').eq('verified', true),
      supabase.from('coaching_requests').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
      supabase.from('connected_devices').select('*').eq('user_id', userId)
    ]);

    const mergedCatalogue = catRes.data?.length ? catRes.data : FOOD_CATALOGUE;

    const workspace = {
      profile: prof ? { ...DEFAULT_PROFILE, ...prof } : { ...DEFAULT_PROFILE },
      catalogue: mergedCatalogue,
      customFoods: customRes.data || [],
      recipes: recRes.data || [],
      savedMeals: savedRes.data || [],
      foodLogs: logsRes.data || [],
      mealPlans: plansRes.data || [],
      assistantMessages: msgRes.data || [],
      weightLogs: weightRes.data || [],
      exerciseLogs: exRes.data || [],
      workoutTemplates: tmplRes.data || [],
      waterLogs: waterRes.data || [],
      sleepLogs: sleepRes.data || [],
      habits: habRes.data || [],
      habitCompletions: habCompRes.data || [],
      coachingProfiles: coachProfRes.data || [],
      coachingRequests: coachReqRes.data || [],
      connectedDevices: devRes.data || []
    };

    await writeOfflineSnapshot(accountKey, workspace);
    return { workspace, fromCache: false, v2SchemaAvailable: true };
  } catch {
    return {
      workspace: cached ? { ...INITIAL_WORKSPACE, ...cached } : { ...INITIAL_WORKSPACE },
      fromCache: true,
      v2SchemaAvailable: true
    };
  }
}

/**
 * Flush pending offline mutations to Supabase with conflict detection & idempotency.
 */
export async function flushOfflineOutbox(accountKey, userId) {
  if (!supabase || !userId || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    const pending = await getOutboxMutations(accountKey);
    return { synced: 0, conflicts: [], pendingCount: pending.length };
  }

  const queue = await getOutboxMutations(accountKey);
  let synced = 0;
  const conflicts = [];

  for (const m of queue) {
    try {
      const payload = { ...m.record, user_id: userId };

      if (m.op === 'delete') {
        const { error } = await supabase
          .from(m.table)
          .update({ deleted_at: new Date().toISOString() })
          .eq('id', payload.id)
          .eq('user_id', userId);
        if (error) throw error;
        await removeOutboxMutation(accountKey, m.mutationId);
        synced += 1;
        continue;
      }

      if (m.op === 'hard_delete') {
        const { error } = await supabase.from(m.table).delete().eq('id', payload.id).eq('user_id', userId);
        if (error) throw error;
        await removeOutboxMutation(accountKey, m.mutationId);
        synced += 1;
        continue;
      }

      if (m.op === 'update' && m.expectedVersion != null && m.table !== 'user_profiles') {
        // Optimistic concurrency check so concurrent edits on two devices are detected, not silently overwritten
        const { data: updated, error } = await supabase
          .from(m.table)
          .update(payload)
          .eq('id', payload.id)
          .eq('user_id', userId)
          .eq('version', m.expectedVersion)
          .select();
        if (error) throw error;
        if (!updated || updated.length === 0) {
          const { data: serverRow } = await supabase.from(m.table).select('*').eq('id', payload.id).maybeSingle();
          conflicts.push({ mutation: m, serverRecord: serverRow });
          continue;
        }
        await removeOutboxMutation(accountKey, m.mutationId);
        synced += 1;
        continue;
      }

      const conflictTarget =
        m.onConflict ||
        (m.table === 'user_profiles' ? 'user_id' : m.idempotencyKey ? 'user_id,idempotency_key' : 'id');

      const { error } = await supabase.from(m.table).upsert(payload, { onConflict: conflictTarget });
      if (error) throw error;
      await removeOutboxMutation(accountKey, m.mutationId);
      synced += 1;
    } catch (err) {
      // Keep failed/offline items in queue for safe retry
      if (typeof navigator !== 'undefined' && !navigator.onLine) break;
      await enqueueOutboxMutation(accountKey, {
        ...m,
        status: 'failed',
        retries: (m.retries || 0) + 1,
        errorMessage: err?.message || 'Sync error'
      });
    }
  }

  const remaining = await getOutboxMutations(accountKey);
  return { synced, conflicts, pendingCount: remaining.length };
}

/**
 * Queue a record mutation locally and immediately attempt sync if online.
 */
export async function mutateRecord({
  accountKey,
  userId,
  table,
  op = 'upsert',
  record,
  expectedVersion = null,
  onConflict = null,
  idempotencyKey = null,
  updatedWorkspace
}) {
  if (updatedWorkspace) {
    await writeOfflineSnapshot(accountKey, updatedWorkspace);
  }
  if (!supabase || !userId) {
    return { status: 'local', conflicts: [], pendingCount: 0 };
  }

  await enqueueOutboxMutation(accountKey, {
    table,
    op,
    record,
    expectedVersion,
    onConflict,
    idempotencyKey
  });

  const res = await flushOfflineOutbox(accountKey, userId);
  if (res.conflicts.length) return { status: 'conflict', ...res };
  if (res.pendingCount > 0) return { status: 'pending', ...res };
  return { status: 'synced', ...res };
}

export async function fetchStorageStats(workspace) {
  if (supabase) {
    const { data, error } = await supabase.rpc('get_user_storage_stats');
    if (!error && data) return data;
  }
  const bytes = new Blob([JSON.stringify(workspace)]).size;
  return {
    food_logs_count: workspace.foodLogs.length,
    meal_plans_count: workspace.mealPlans.length,
    custom_foods_count: workspace.customFoods.length,
    recipes_count: workspace.recipes.length,
    saved_meals_count: workspace.savedMeals.length,
    assistant_messages_count: workspace.assistantMessages.length,
    wellness_records_count:
      workspace.weightLogs.length +
      workspace.exerciseLogs.length +
      workspace.waterLogs.length +
      workspace.sleepLogs.length +
      workspace.habitCompletions.length,
    estimated_user_bytes: bytes,
    supabase_free_db_limit_bytes: 524288000
  };
}
