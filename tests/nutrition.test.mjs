import test from 'node:test';
import assert from 'node:assert/strict';
import { FOOD_CATALOGUE, searchFoods } from '../src/data/foodCatalogue.js';
import {
  assessMealBalance,
  calculateAdultBmi,
  computeRecipeNutrition,
  resolveGrams,
  scaleNutrition,
  summarizeLogsNutrition
} from '../src/lib/nutrition.js';

test('food catalogue supports Telugu regional aliases and raw vs cooked variants', () => {
  const bobbarlu = searchFoods('alasandalu', FOOD_CATALOGUE);
  assert.ok(bobbarlu.some((f) => f.slug === 'red-bobbarlu-cooked'));

  const riceCooked = FOOD_CATALOGUE.find((f) => f.slug === 'brown-rice-cooked');
  const riceRaw = FOOD_CATALOGUE.find((f) => f.slug === 'brown-rice-raw');
  assert.ok(riceCooked && riceRaw);
  assert.ok(riceRaw.kcal > riceCooked.kcal * 2);
});

test('portion conversion uses food-specific weights and prompts when unavailable', () => {
  const rice = FOOD_CATALOGUE.find((f) => f.slug === 'brown-rice-cooked');
  const peanuts = FOOD_CATALOGUE.find((f) => f.slug === 'peanuts-roasted');
  const riceBowl = resolveGrams(rice, 1, 'bowl');
  const peanutTbsp = resolveGrams(peanuts, 2, 'tbsp');
  assert.equal(riceBowl.grams, 180);
  assert.equal(peanutTbsp.grams, 18);

  const missingUnit = resolveGrams(peanuts, 1, 'slice');
  assert.equal(missingUnit.grams, null);
  assert.equal(missingUnit.needsWeightPrompt, true);
});

test('unknown nutrients remain null rather than zero', () => {
  const scaledUnknown = scaleNutrition({ name: 'Mystery dish', ref_weight_g: 100 }, 150);
  assert.equal(scaledUnknown.coverageStatus, 'unknown');
  assert.equal(scaledUnknown.snapshot.kcal, null);
  assert.equal(scaledUnknown.snapshot.protein_g, null);

  const summary = summarizeLogsNutrition([
    { food_name: 'Mystery dish', nutrition_snapshot: scaledUnknown.snapshot, coverage_status: 'unknown' }
  ]);
  assert.equal(summary.totals.kcal, null);
  assert.equal(summary.overallCoverage, 'unknown');
});

test('recipe calculation scales ingredients by servings and flags raw ingredients without yield', () => {
  const greenGram = FOOD_CATALOGUE.find((f) => f.slug === 'green-gram-raw');
  const calc = computeRecipeNutrition({
    servings: 2,
    yield_retention_factor: 0.9,
    ingredients: [{ name: greenGram.name, weightG: 200, nutritionPer100g: greenGram }]
  });
  assert.equal(calc.rawIngredientsWithoutYield, true);
  assert.equal(calc.coverageStatus, 'partial');
  assert.ok(calc.perServing.protein_g > 20);
});

test('meal balance assessment omits numeric score when nutrition data is incomplete', () => {
  const res = assessMealBalance(
    [{ food_name: 'Homemade sambar', nutrition_snapshot: {}, coverage_status: 'unknown' }],
    {},
    true
  );
  assert.equal(res.score, null);
  assert.equal(res.status, 'incomplete');
});

test('adult BMI calculator includes explicit limitations disclaimer', () => {
  const bmi = calculateAdultBmi(60, 165);
  assert.ok(bmi && bmi.bmi > 20 && bmi.bmi < 24);
  assert.match(bmi.disclaimer, /does not measure muscle mass/i);
});
