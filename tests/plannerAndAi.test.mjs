import test from 'node:test';
import assert from 'node:assert/strict';
import { FOOD_CATALOGUE } from '../src/data/foodCatalogue.js';
import { parseNaturalLanguageFoods, runOfflineKittyAssistant } from '../src/lib/kittyBrain.js';
import { buildAdaptiveRemainingPlan, generateMealPlanForDay, inferDayMode, isFoodSafeAndAllowed } from '../src/lib/plannerEngine.js';

const sampleProfile = {
  dietary_type: 'vegetarian',
  liked_foods: ['Red bobbarlu', 'Peanuts', 'Rajma', 'Pesarattu', 'Brown rice', 'Sprouts', 'Nalla senagalu', 'Green gram'],
  avoid_foods: ['White rice', 'Maida', 'Wheat', 'Milk'],
  allergies: ['Peanuts'],
  kitchen_ingredients: ['Brown rice', 'Red bobbarlu', 'Peanuts', 'Mixed vegetable curry (home-style)'],
  office_config: {
    working_days: ['Tue', 'Wed', 'Thu'],
    fridge_available: true,
    reheat_available: true
  },
  goals: { protein: 55 }
};

test('allergies strictly override liked foods and kitchen ingredients', () => {
  const peanuts = FOOD_CATALOGUE.find((f) => f.slug === 'peanuts-roasted');
  const peanutChutney = FOOD_CATALOGUE.find((f) => f.slug === 'peanut-chutney');
  assert.equal(isFoodSafeAndAllowed(peanuts, sampleProfile).allowed, false);
  assert.equal(isFoodSafeAndAllowed(peanutChutney, sampleProfile).allowed, false);

  const plan = generateMealPlanForDay({ dateStr: '2027-01-05', profile: sampleProfile });
  assert.ok(plan.length === 4);
  for (const meal of plan) {
    for (const it of meal.items) {
      assert.doesNotMatch(it.name, /peanut/i);
      assert.doesNotMatch(it.name, /white rice|parotta|milk/i);
    }
  }
});

test('office day mode honors non-Mon-Fri user working days', () => {
  // 2027-01-05 is Tuesday (working day in sampleProfile), 2027-01-04 is Monday (home day)
  assert.equal(inferDayMode('2027-01-05', sampleProfile), 'office');
  assert.equal(inferDayMode('2027-01-04', sampleProfile), 'home');
});

test('adaptive planning after chocolate brownie with sprinkles stays supportive and preserves logged meals', () => {
  const todayLogs = [
    { log_date: '2027-01-05', meal_slot: 'Breakfast', food_name: 'Pesarattu (green gram dosa)', nutrition_snapshot: { kcal: 300, protein_g: 14 }, coverage_status: 'estimated' },
    { log_date: '2027-01-05', meal_slot: 'Lunch', food_name: 'Brown rice (cooked)', nutrition_snapshot: { kcal: 221, protein_g: 4.9 }, coverage_status: 'complete' },
    { log_date: '2027-01-05', meal_slot: 'Snack', food_name: 'Chocolate brownie with chocolate sauce and colorful sprinkles', nutrition_snapshot: { kcal: 380, protein_g: 4 }, coverage_status: 'estimated' }
  ];
  const adaptive = buildAdaptiveRemainingPlan({
    dateStr: '2027-01-05',
    todayLogs,
    existingPlans: [],
    profile: sampleProfile
  });
  assert.deepEqual(adaptive.remainingSlots, ['Dinner']);
  assert.equal(adaptive.proposedPlans.length, 1);
  assert.match(adaptive.message, /no need to skip or restrict/i);
});

test('natural language food parser handles multi-meal descriptions and brownie with sprinkles', () => {
  const items = parseNaturalLanguageFoods(
    'For breakfast I ate two pesarattu, for lunch one bowl of brown rice and rajma, and in the evening I had a brownie with sprinkles.',
    { catalogue: FOOD_CATALOGUE }
  );
  assert.ok(items.length >= 4);
  assert.equal(items[0].meal_slot, 'Breakfast');
  assert.match(items[0].food_name, /pesarattu/i);
  assert.equal(items[0].quantity, 2);

  const lunchRice = items.find((i) => i.meal_slot === 'Lunch' && /brown rice/i.test(i.food_name));
  const lunchRajma = items.find((i) => i.meal_slot === 'Lunch' && /rajma/i.test(i.food_name));
  assert.ok(lunchRice && lunchRajma);

  const brownie = items.find((i) => /brownie/i.test(i.food_name));
  const sprinkles = items.find((i) => /sprinkles/i.test(i.food_name));
  assert.ok(brownie && sprinkles);
});

test('offline Kitty assistant transparently labels rule-based mode and answers historical/protein queries', () => {
  const logs = [
    { log_date: '2027-01-04', meal_slot: 'Lunch', food_name: 'Rajma / Red kidney beans (cooked)', quantity: 1, unit: 'bowl', nutrition_snapshot: { kcal: 228, protein_g: 15.6 } }
  ];
  const res = runOfflineKittyAssistant({
    prompt: 'Which meals contributed most to my protein intake this week?',
    dateStr: '2027-01-05',
    allLogs: logs,
    profile: sampleProfile
  });
  assert.equal(res.provider, 'offline_rule_based');
  assert.match(res.reply, /Rajma/);
});
