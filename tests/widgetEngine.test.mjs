import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildWidgetSnapshot, sanitizeWidgetSnapshot } from '../src/widgets/widgetDataEngine.js';
import { parseDeepLink } from '../src/widgets/deepLinks.js';
import { INITIAL_WORKSPACE } from '../src/lib/syncEngine.js';

test('widget snapshot returns neutral signed-out state without leaking data', () => {
  const snap = buildWidgetSnapshot({
    accountKey: 'user-secret-uuid',
    isAuthenticated: false,
    isLocalPreview: false,
    workspace: INITIAL_WORKSPACE,
    now: new Date('2026-12-15T10:30:00')
  });

  assert.equal(snap.authState, 'signed_out');
  assert.equal(snap.accountIdHash, 'signed_out');
  assert.equal(snap.todayNutrition.hasLogs, false);
  assert.equal(snap.todayNutrition.kcal, null);
  assert.equal(snap.nextPlannedMeal.available, false);
  assert.match(snap.kittyCompanion.message, /Sign in/i);
});

test('widget snapshot distinguishes unknown nutrition vs zero and never invents unconfigured goals', () => {
  const ws = {
    ...INITIAL_WORKSPACE,
    profile: {
      ...INITIAL_WORKSPACE.profile,
      onboarded: true,
      preferred_name: 'Anisha Paturi',
      goals: { kcal: '', protein: 60 }
    },
    foodLogs: [
      {
        id: 'l1',
        log_date: '2026-12-15',
        meal_slot: 'Breakfast',
        food_name: 'Chocolate brownie with sprinkles',
        quantity: 1,
        unit: 'piece',
        coverage_status: 'unknown',
        nutrition_snapshot: { kcal: null, protein_g: null, carbs_g: null, fat_g: null, fibre_g: null }
      },
      {
        id: 'l2',
        log_date: '2026-12-15',
        meal_slot: 'Lunch',
        food_name: 'Pesarattu',
        quantity: 2,
        unit: 'piece',
        coverage_status: 'complete',
        nutrition_snapshot: { kcal: 320, protein_g: 75, carbs_g: 42, fat_g: 6, fibre_g: 8 }
      }
    ],
    mealPlans: []
  };

  const snap = buildWidgetSnapshot({
    accountKey: 'acct-1',
    isAuthenticated: true,
    workspace: ws,
    now: new Date('2026-12-15T13:00:00')
  });

  assert.equal(snap.authState, 'ready');
  assert.equal(snap.preferredName, 'Anisha');
  assert.equal(snap.todayNutrition.hasLogs, true);
  assert.equal(snap.todayNutrition.hasIncompleteNutrition, true);
  assert.equal(snap.todayNutrition.kcal, 320);
  // Unconfigured kcal goal -> null percentage & null remaining
  assert.equal(snap.todayNutrition.goals.kcal, null);
  assert.equal(snap.todayNutrition.progress.kcalPct, null);
  assert.equal(snap.todayNutrition.remaining.kcal, null);
  // Protein exceeded (75g vs 60g goal) -> remaining clamped to 0, exceededBy = 15
  assert.equal(snap.todayNutrition.proteinG, 75);
  assert.equal(snap.todayNutrition.remaining.proteinG, 0);
  assert.equal(snap.todayNutrition.remaining.proteinExceededBy, 15);

  // Breakfast has 1 entry with unknown nutrition -> NOT marked nutritionally complete!
  const breakfast = snap.todayMeals.find((m) => m.slot === 'Breakfast');
  assert.equal(breakfast.status, 'logged');
  assert.equal(breakfast.isNutritionallyComplete, false);
});

test('widget snapshot handles nextPlannedMeal, 7-day history averages, and privacy masking', () => {
  const ws = {
    ...INITIAL_WORKSPACE,
    profile: {
      ...INITIAL_WORKSPACE.profile,
      onboarded: true,
      wellness_settings: { ...INITIAL_WORKSPACE.profile.wellness_settings, hide_widget_nutrition: true }
    },
    foodLogs: [
      {
        id: 'd1',
        log_date: '2026-12-14',
        meal_slot: 'Lunch',
        food_name: 'Brown rice (cooked)',
        quantity: 1,
        unit: 'bowl',
        coverage_status: 'complete',
        nutrition_snapshot: { kcal: 200, protein_g: 5 }
      }
    ],
    mealPlans: [
      {
        id: 'plan-b',
        plan_date: '2026-12-15',
        meal_slot: 'Breakfast',
        day_mode: 'home',
        status: 'consumed',
        items: [{ name: 'Pesarattu', quantity: 2, unit: 'piece', grams: 190 }]
      },
      {
        id: 'plan-l',
        plan_date: '2026-12-15',
        meal_slot: 'Lunch',
        day_mode: 'office',
        status: 'planned',
        items: [{ name: 'Brown rice (cooked)', quantity: 1, unit: 'bowl', grams: 180 }]
      }
    ]
  };

  const snap = buildWidgetSnapshot({
    accountKey: 'acct-2',
    isAuthenticated: true,
    workspace: ws,
    now: new Date('2026-12-15T11:00:00')
  });

  // Next planned meal skips consumed Breakfast and selects Lunch
  assert.equal(snap.nextPlannedMeal.available, true);
  assert.equal(snap.nextPlannedMeal.slot, 'Lunch');
  assert.match(snap.nextPlannedMeal.consumeDeepLink, /consumePlanId=plan-l/);
  // Privacy mode masks nutrition values in snapshot
  assert.equal(snap.privacy.hideNutrition, true);
  assert.equal(snap.todayNutrition.kcal, null);
  assert.equal(snap.nextPlannedMeal.estimatedNutrition.kcal, null);
  assert.equal(snap.weeklyHistory.days.length, 7);
  assert.equal(snap.weeklyPlanner.days.length, 7);
});

test('sanitizeWidgetSnapshot strips tokens, emails, and user_ids', () => {
  const dirty = {
    authState: 'ready',
    access_token: 'secret-jwt',
    email: 'user@example.com',
    user_id: 'uuid-123',
    nested: { refresh_token: 'secret', ok: true }
  };
  const clean = sanitizeWidgetSnapshot(dirty);
  assert.equal(clean.access_token, undefined);
  assert.equal(clean.email, undefined);
  assert.equal(clean.user_id, undefined);
  assert.equal(clean.nested.refresh_token, undefined);
  assert.equal(clean.nested.ok, true);
});

test('deep link parser validates routes, meal slots, calendar dates, and auth callbacks', () => {
  const r1 = parseDeepLink('kittybites://diary?meal=lunch&openModal=1', '2026-12-15');
  assert.equal(r1.type, 'open_log_modal');
  assert.equal(r1.page, 'Diary');
  assert.equal(r1.mealSlot, 'Lunch');

  const r2 = parseDeepLink('kittybites://planner?date=2026-12-20', '2026-12-15');
  assert.equal(r2.page, 'Planner');
  assert.equal(r2.date, '2026-12-20');

  const rBadDate = parseDeepLink('kittybites://planner?date=2026-02-31', '2026-12-15');
  assert.equal(rBadDate.date, '2026-12-15');

  const rConsume = parseDeepLink('kittybites://planner?date=2026-12-15&slot=dinner&consumePlanId=abc_1234', '2026-12-15');
  assert.equal(rConsume.type, 'consume_plan');
  assert.equal(rConsume.consumePlanId, 'abc_1234');

  const rAuth = parseDeepLink('kittybites://auth-callback#access_token=abc&refresh_token=def&type=recovery', '2026-12-15');
  assert.equal(rAuth.type, 'auth_callback');
  assert.equal(rAuth.authType, 'recovery');

  assert.equal(parseDeepLink('javascript:alert(1)', '2026-12-15'), null);
});

test('migration 005 preserves RLS and idempotency', () => {
  const sql = fs.readFileSync('supabase/migrations/005_widget_sync_and_concurrency.sql', 'utf8');
  assert.match(sql, /security invoker/i);
  assert.match(sql, /auth\.uid\(\)/);
  assert.match(sql, /on conflict \(user_id, idempotency_key\)/i);
  assert.doesNotMatch(sql, /drop table/i);
});
