import { NUTRIENT_KEYS } from '../data/foodCatalogue.js';

export const CORE_MACROS = ['kcal', 'protein_g', 'carbs_g', 'fat_g', 'fibre_g'];

export const PORTION_UNITS = [
  { id: 'g', label: 'Grams (g)' },
  { id: 'ml', label: 'Millilitres (ml)' },
  { id: 'bowl', label: 'Bowl' },
  { id: 'cup', label: 'Cup' },
  { id: 'tbsp', label: 'Tablespoon (tbsp)' },
  { id: 'tsp', label: 'Teaspoon (tsp)' },
  { id: 'piece', label: 'Piece' },
  { id: 'slice', label: 'Slice' },
  { id: 'packet', label: 'Packet' },
  { id: 'small', label: 'Small portion' },
  { id: 'medium', label: 'Medium portion' },
  { id: 'large', label: 'Large portion' },
  { id: 'custom', label: 'Custom serving' }
];

export const DEFAULT_HOUSEHOLD_SERVINGS = {
  bowl_g: 180,
  cup_g: 180,
  tbsp_g: 15,
  tsp_g: 5
};

/**
 * Resolve quantity + unit into grams equivalent.
 * Strictly checks food-specific household_servings first so a bowl of brown rice
 * and a bowl of peanuts are never assumed to weigh the same.
 */
export function resolveGrams(food, quantity, unit, userHouseholdDefaults = {}, customGramsPerUnit = null) {
  const qty = Number(quantity);
  if (!Number.isFinite(qty) || qty <= 0) {
    return { grams: null, isApproximate: false, needsWeightPrompt: true, explanation: 'Enter a positive quantity.' };
  }
  if (unit === 'g') {
    return { grams: round2(qty), isApproximate: false, needsWeightPrompt: false, explanation: 'Exact gram weight' };
  }
  if (unit === 'custom') {
    const cg = Number(customGramsPerUnit);
    if (Number.isFinite(cg) && cg > 0) {
      return { grams: round2(qty * cg), isApproximate: true, needsWeightPrompt: false, explanation: `${cg} g per custom serving` };
    }
    return { grams: null, isApproximate: false, needsWeightPrompt: true, explanation: 'Specify grams per custom serving.' };
  }

  const foodServings = Array.isArray(food?.household_servings) ? food.household_servings : [];
  const match = foodServings.find((s) => s.unit === unit);
  if (match && Number(match.grams) > 0) {
    return {
      grams: round2(qty * Number(match.grams)),
      isApproximate: true,
      needsWeightPrompt: false,
      explanation: match.label || `${match.grams} g per ${unit}`
    };
  }

  // Only allow generic ml -> g fallback for beverages/liquid foods
  if (unit === 'ml' && (food?.category === 'Beverages' || /milk|water|rasam|buttermilk|coffee|chai|juice|soup/i.test(food?.name || ''))) {
    return { grams: round2(qty), isApproximate: true, needsWeightPrompt: false, explanation: 'Approximate 1 ml ≈ 1 g for liquid' };
  }

  // Fallback to user's configured household defaults only for tablespoon/teaspoon
  // (bowls/cups/pieces vary too widely across foods unless food defines them or user enters approx weight)
  if ((unit === 'tbsp' || unit === 'tsp') && Number(userHouseholdDefaults?.[`${unit}_g`]) > 0) {
    const g = Number(userHouseholdDefaults[`${unit}_g`]);
    return { grams: round2(qty * g), isApproximate: true, needsWeightPrompt: false, explanation: `Your household ${unit} (${g} g)` };
  }

  // If customGramsPerUnit was explicitly provided by user as an approximate weight
  if (Number(customGramsPerUnit) > 0) {
    return {
      grams: round2(qty * Number(customGramsPerUnit)),
      isApproximate: true,
      needsWeightPrompt: false,
      explanation: `Approximate ${customGramsPerUnit} g per ${unit}`
    };
  }

  return {
    grams: null,
    isApproximate: false,
    needsWeightPrompt: true,
    explanation: `No ${unit} weight conversion for ${food?.name || 'this food'}. Enter approximate grams or save with unknown nutrition.`
  };
}

/**
 * Scale nutrient values proportionally from reference weight (default 100g).
 * Preserves null as null (unknown), never fabricates 0.
 */
export function scaleNutrition(food, gramsEquivalent) {
  const snapshot = {};
  const grams = Number(gramsEquivalent);
  const ref = Number(food?.ref_weight_g || 100);
  if (!food || !Number.isFinite(grams) || grams <= 0 || !Number.isFinite(ref) || ref <= 0) {
    for (const k of NUTRIENT_KEYS) snapshot[k] = null;
    return { snapshot, coverageStatus: 'unknown' };
  }

  const ratio = grams / ref;
  let knownCore = 0;
  for (const k of NUTRIENT_KEYS) {
    const val = food[k];
    if (val === null || val === undefined || val === '') {
      snapshot[k] = null;
    } else {
      const num = Number(val);
      snapshot[k] = Number.isFinite(num) ? round2(num * ratio) : null;
      if (CORE_MACROS.includes(k) && snapshot[k] !== null) knownCore += 1;
    }
  }

  let coverageStatus = 'unknown';
  if (knownCore === 0) {
    coverageStatus = 'unknown';
  } else if (food.verification_status === 'estimated' || food._isAiEstimate) {
    coverageStatus = 'estimated';
  } else if (knownCore === CORE_MACROS.length && snapshot.sodium_mg != null) {
    coverageStatus = 'complete';
  } else {
    coverageStatus = 'partial';
  }

  return { snapshot, coverageStatus };
}

/**
 * Summarize nutrition across an array of food logs.
 * Unknown values remain excluded from sums and tracked via coverage counters.
 */
export function summarizeLogsNutrition(logs = []) {
  const totals = {};
  const knownCounts = {};
  for (const k of NUTRIENT_KEYS) {
    totals[k] = null;
    knownCounts[k] = 0;
  }

  let unknownCount = 0;
  let estimatedCount = 0;
  let partialCount = 0;

  for (const log of logs) {
    const snap = log.nutrition_snapshot || {};
    const status = log.coverage_status || 'unknown';
    if (status === 'unknown') unknownCount += 1;
    else if (status === 'estimated') estimatedCount += 1;
    else if (status === 'partial') partialCount += 1;

    for (const k of NUTRIENT_KEYS) {
      const v = snap[k];
      if (v !== null && v !== undefined && Number.isFinite(Number(v))) {
        totals[k] = round2((totals[k] ?? 0) + Number(v));
        knownCounts[k] += 1;
      }
    }
  }

  let overallCoverage = 'complete';
  if (!logs.length) {
    overallCoverage = 'none';
  } else if (unknownCount === logs.length) {
    overallCoverage = 'unknown';
  } else if (unknownCount > 0 || partialCount > 0) {
    overallCoverage = 'partial';
  } else if (estimatedCount > 0) {
    overallCoverage = 'estimated';
  }

  return {
    totals,
    knownCounts,
    logCount: logs.length,
    unknownCount,
    estimatedCount,
    partialCount,
    overallCoverage
  };
}

/**
 * Compute per-serving nutrition for a custom homemade recipe.
 * Accounts for servings and optional cooked yield / retention factor.
 */
export function computeRecipeNutrition(recipe, catalogueAndCustomFoods = []) {
  const servings = Math.max(0.1, Number(recipe?.servings || 1));
  const retention = Number(recipe?.yield_retention_factor || 1) > 0 ? Number(recipe.yield_retention_factor || 1) : 1;
  const ingredients = Array.isArray(recipe?.ingredients) ? recipe.ingredients : [];

  const total = {};
  const known = {};
  for (const k of NUTRIENT_KEYS) {
    total[k] = 0;
    known[k] = 0;
  }

  let missingIngredients = 0;
  let rawIngredients = 0;

  for (const ing of ingredients) {
    const weightG = Number(ing.weightG || ing.grams || 0);
    if (weightG <= 0) {
      missingIngredients += 1;
      continue;
    }
    const matched =
      ing.nutritionPer100g ||
      catalogueAndCustomFoods.find(
        (f) => (ing.foodId && f.id === ing.foodId) || f.name.toLowerCase() === (ing.name || '').toLowerCase()
      );

    if (!matched) {
      missingIngredients += 1;
      continue;
    }
    if (matched.food_state === 'raw') rawIngredients += 1;

    const { snapshot } = scaleNutrition(matched, weightG);
    for (const k of NUTRIENT_KEYS) {
      if (snapshot[k] != null) {
        total[k] += snapshot[k];
        known[k] += 1;
      }
    }
  }

  const perServing = {};
  for (const k of NUTRIENT_KEYS) {
    if (known[k] === 0) {
      perServing[k] = null;
    } else {
      // Retention factor applies conservatively to heat-sensitive vitamins if cooking occurred
      const heatFactor = ['vit_c_mg', 'folate_mcg'].includes(k) ? retention : 1;
      perServing[k] = round2((total[k] * heatFactor) / servings);
    }
  }

  const hasCookedYield = Number(recipe?.cooked_yield_g) > 0;
  let coverageStatus = 'estimated';
  if (ingredients.length === 0 || known.kcal === 0) {
    coverageStatus = 'unknown';
  } else if (missingIngredients > 0 || (rawIngredients > 0 && !hasCookedYield)) {
    coverageStatus = 'partial';
  }

  return {
    perServing,
    coverageStatus,
    missingIngredients,
    rawIngredientsWithoutYield: rawIngredients > 0 && !hasCookedYield
  };
}

/**
 * Optional, explainable, non-judgmental meal balance assessment (Section 47).
 * Never labels foods as good/bad, never penalizes desserts, and omits numeric
 * scores when nutrition data is incomplete.
 */
export function assessMealBalance(logs = [], profile = {}, enabled = true) {
  if (!enabled) return null;
  if (!logs.length) {
    return {
      status: 'empty',
      score: null,
      headline: 'Ready whenever you eat ♡',
      explanations: ['Log a meal to see gentle nutrition balance insights.']
    };
  }

  const summary = summarizeLogsNutrition(logs);
  const categories = new Set(logs.map((l) => l.category || '').filter(Boolean));
  const uniqueFoods = new Set(logs.map((l) => (l.food_name || '').toLowerCase()));
  const explanations = [];

  if (summary.overallCoverage === 'unknown' || summary.overallCoverage === 'partial') {
    explanations.push('Some logged foods have unknown or partial nutrition data, so no numeric score is assigned.');
    if ((summary.totals.protein_g ?? 0) >= 20) {
      explanations.push(`Known protein so far is ${summary.totals.protein_g} g.`);
    }
    if (uniqueFoods.size >= 3) {
      explanations.push(`Nice variety with ${uniqueFoods.size} distinct foods logged today.`);
    }
    return {
      status: 'incomplete',
      score: null,
      headline: 'Balanced snapshot (incomplete data)',
      explanations
    };
  }

  const proteinGoal = Number(profile?.goals?.protein || 50);
  const protein = summary.totals.protein_g ?? 0;
  const fibre = summary.totals.fibre_g ?? 0;

  let points = 40; // Supportive baseline
  if (protein >= proteinGoal * 0.8) {
    points += 25;
    explanations.push(`Protein (${protein} g) is on track for your daily rhythm.`);
  } else if (protein >= proteinGoal * 0.4) {
    points += 15;
    explanations.push(`Protein is ${protein} g so far — adding legumes, sprouts, tofu, or nuts later can round it out.`);
  } else {
    explanations.push(`Protein is ${protein} g so far; consider a pulse or legume-rich next meal if you're hungry.`);
  }

  if (fibre >= 20) {
    points += 20;
    explanations.push(`Great fibre intake (${fibre} g) supporting steady digestion.`);
  } else if (fibre >= 10) {
    points += 12;
    explanations.push(`Fibre is ${fibre} g so far — vegetables, fruits, or whole grains add gentle fibre.`);
  }

  if (uniqueFoods.size >= 4 || categories.size >= 3) {
    points += 15;
    explanations.push(`Enjoyable food variety (${uniqueFoods.size} distinct items).`);
  }

  const score = Math.min(100, Math.round(points));
  return {
    status: 'scored',
    score,
    headline: score >= 80 ? 'Nourishing & varied day ♡' : 'Gentle balance check ♡',
    explanations
  };
}

/**
 * Adult BMI helper with mandatory limitations note (Section 37).
 */
export function calculateAdultBmi(weightKg, heightCm) {
  const w = Number(weightKg);
  const h = Number(heightCm);
  if (!Number.isFinite(w) || w <= 0 || !Number.isFinite(h) || h < 80 || h > 260) {
    return null;
  }
  const m = h / 100;
  const bmi = round2(w / (m * m));
  let referenceBand = '18.5–24.9 reference range';
  if (bmi < 18.5) referenceBand = 'Below 18.5';
  else if (bmi >= 25 && bmi < 30) referenceBand = '25.0–29.9';
  else if (bmi >= 30) referenceBand = '30.0 or above';

  return {
    bmi,
    referenceBand,
    disclaimer:
      'BMI is a rough height-to-weight screening ratio only. It does not measure muscle mass, body composition, bone density, hydration, or individual health.'
  };
}

export function round2(n) {
  return Math.round(Number(n) * 100) / 100;
}
