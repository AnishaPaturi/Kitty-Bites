import { FOOD_CATALOGUE } from '../data/foodCatalogue.js';
import { summarizeLogsNutrition } from './nutrition.js';

export const MEAL_SLOTS = ['Breakfast', 'Lunch', 'Snack', 'Dinner'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/**
 * Normalize list or comma-separated string into lowercase tokens.
 */
export function normalizeTerms(val) {
  if (!val) return [];
  const arr = Array.isArray(val) ? val : String(val).split(',');
  return arr.map((x) => String(x).trim().toLowerCase()).filter(Boolean);
}

/**
 * Check if a food violates allergies (highest priority), dietary type, dislikes, or exclusions.
 * Checks food name, regional names, ingredients, and declared allergens.
 */
export function isFoodSafeAndAllowed(food, profile = {}, temporaryExclusions = []) {
  const haystack = [
    food.name,
    ...(food.regional_names || []),
    ...(food.alt_names || []),
    ...(food.ingredients || []),
    ...(food.allergens || [])
  ]
    .join(' ')
    .toLowerCase();

  const allergies = normalizeTerms(profile.allergies);
  for (const a of allergies) {
    if (haystack.includes(a)) return { allowed: false, reason: `Contains allergen: ${a}` };
  }

  const diet = (profile.dietary_type || 'vegetarian').toLowerCase();
  const dairyTerms = ['milk', 'paneer', 'curd', 'dahi', 'perugu', 'ghee', 'butter', 'khoya', 'buttermilk', 'majjiga'];
  if (diet === 'vegan') {
    if ((food.allergens || []).some((x) => x.toLowerCase() === 'milk') || dairyTerms.some((t) => haystack.includes(t))) {
      return { allowed: false, reason: 'Excluded by vegan preference' };
    }
  }

  const blocked = [
    ...normalizeTerms(profile.avoid_foods || profile.avoid),
    ...normalizeTerms(profile.disliked_foods),
    ...normalizeTerms(temporaryExclusions)
  ];
  for (const b of blocked) {
    if (haystack.includes(b)) return { allowed: false, reason: `Matches exclusion: ${b}` };
  }

  return { allowed: true, reason: null };
}

/**
 * Determine whether a date string (YYYY-MM-DD) is an Office Day from user's working_days.
 */
export function inferDayMode(dateStr, profile = {}) {
  const workingDays = profile?.office_config?.working_days;
  if (!Array.isArray(workingDays) || !workingDays.length) return 'home';
  const d = new Date(`${dateStr}T12:00:00`);
  const dayName = WEEKDAYS[d.getDay()];
  return workingDays.includes(dayName) ? 'office' : 'home';
}

/**
 * Score candidate foods for a slot considering favorites, available kitchen ingredients,
 * office logistics (lunchbox/fridge/reheat), cooking time, and adaptive nutrient needs.
 */
function scoreFoodForSlot(food, slot, profile, options = {}) {
  const {
    dayMode = 'home',
    recentFoodNames = new Set(),
    prioritizeProtein = false,
    prioritizeFibre = false
  } = options;

  let score = 10;
  const liked = normalizeTerms(profile.liked_foods || profile.liked);
  const kitchen = normalizeTerms(profile.kitchen_ingredients || profile.ingredients);
  const nameLower = food.name.toLowerCase();
  const ingLower = (food.ingredients || []).join(' ').toLowerCase();

  if (liked.some((l) => nameLower.includes(l) || l.includes(nameLower.split('(')[0].trim()))) {
    score += 25;
  }

  // Kitchen ingredient availability bonus
  let matchedIngredients = 0;
  for (const k of kitchen) {
    if (nameLower.includes(k) || ingLower.includes(k)) matchedIngredients += 1;
  }
  score += Math.min(20, matchedIngredients * 8);

  // Variety penalty if recently consumed/planned
  if (recentFoodNames.has(nameLower)) score -= 12;

  // Adaptive nutritional priority (gentle protein & fibre support)
  if (prioritizeProtein && (food.protein_g ?? 0) >= 6) score += 18;
  if (prioritizeFibre && (food.fibre_g ?? 0) >= 4) score += 12;

  // Slot appropriateness
  if (slot === 'Breakfast') {
    if (food.category === 'South Indian breakfast' || /oats|poha|pesarattu|idli|dosa|sprouts/i.test(nameLower)) score += 30;
    if (food.category === 'Desserts') score -= 40;
  } else if (slot === 'Snack') {
    if (['Snacks', 'Fruits', 'Vegetarian protein sources', 'Beverages'].includes(food.category)) score += 28;
    if (dayMode === 'office') {
      const officeSnacks = normalizeTerms(profile?.office_config?.office_snacks);
      if (officeSnacks.some((s) => nameLower.includes(s))) score += 20;
      if (/sprouts|peanuts|makhana|putnalu|apple|guava|almonds/i.test(nameLower)) score += 10;
    }
  } else if (slot === 'Lunch' || slot === 'Dinner') {
    if (['Legumes and pulses', 'Vegetable curries', 'Vegetarian protein sources'].includes(food.category)) score += 26;
    if (food.category === 'Desserts' || food.category === 'Beverages') score -= 45;
    if (slot === 'Lunch' && dayMode === 'office') {
      const fridge = profile?.office_config?.fridge_available !== false;
      const reheat = profile?.office_config?.reheat_available !== false;
      // Lunchbox-friendly pulses/curries that pack cleanly without spoiling quickly
      if (/rajma|bobbarlu|senagalu|green gram|bendakaya|toor dal|soy|tofu/i.test(nameLower)) score += 14;
      if (!fridge && /coconut chutney|perugu|curd|buttermilk/i.test(nameLower)) score -= 20;
      if (!reheat && /dosa|parotta/i.test(nameLower)) score -= 10;
    }
  }

  // Raw dry items should not be suggested directly as cooked meals
  if (food.food_state === 'raw' && ['Rice and grains', 'Legumes and pulses'].includes(food.category)) {
    score -= 100;
  }

  return score;
}

/**
 * Compute missing ingredients against user's kitchen_ingredients.
 */
export function findMissingIngredients(items = [], kitchenIngredients = [], catalogue = FOOD_CATALOGUE) {
  const have = normalizeTerms(kitchenIngredients);
  const missing = new Set();
  const available = new Set();

  for (const it of items) {
    const food = catalogue.find((f) => f.name.toLowerCase() === (it.name || '').toLowerCase());
    const ingList = food?.ingredients?.length ? food.ingredients : [it.name];
    for (const ing of ingList) {
      const lower = ing.toLowerCase();
      if (lower === 'water' || lower === 'salt') continue;
      if (have.some((h) => lower.includes(h) || h.includes(lower))) {
        available.add(ing);
      } else {
        missing.add(ing);
      }
    }
  }
  return { available: [...available], missing: [...missing] };
}

/**
 * Generate a daily or single-slot meal plan respecting allergies, preferences,
 * kitchen ingredients, office logistics, and variety.
 */
export function generateMealPlanForDay({
  dateStr,
  profile = {},
  catalogue = FOOD_CATALOGUE,
  customFoods = [],
  onlySlot = null,
  dayMode = null,
  temporaryExclusions = [],
  recentFoodNames = new Set(),
  adaptiveContext = null
}) {
  const mode = dayMode || inferDayMode(dateStr, profile);
  const pool = [...customFoods, ...catalogue].filter(
    (f) => isFoodSafeAndAllowed(f, profile, temporaryExclusions).allowed
  );
  if (!pool.length) return [];

  const targetSlots = onlySlot ? [onlySlot] : MEAL_SLOTS;
  const usedInDay = new Set(recentFoodNames);

  const safeGrains = pool.filter((f) => f.category === 'Rice and grains' && f.food_state !== 'raw');
  const preferredGrain =
    safeGrains.find((f) => /brown rice/i.test(f.name)) ||
    safeGrains.find((f) => /red rice|millet|quinoa/i.test(f.name)) ||
    safeGrains[0];

  const safeVeggies = pool.filter((f) => f.category === 'Vegetable curries');

  return targetSlots.map((slot) => {
    const scored = [...pool]
      .map((f) => ({
        food: f,
        score: scoreFoodForSlot(f, slot, profile, {
          dayMode: mode,
          recentFoodNames: usedInDay,
          prioritizeProtein: adaptiveContext?.prioritizeProtein,
          prioritizeFibre: adaptiveContext?.prioritizeFibre
        })
      }))
      .sort((a, b) => b.score - a.score);

    const primary = scored[0]?.food || pool[0];
    usedInDay.add(primary.name.toLowerCase());

    const items = [];
    if (slot === 'Breakfast') {
      const qty = /pesarattu|idli|dosa|chapati/i.test(primary.name) ? 2 : 1;
      const unit = primary.household_servings?.[0]?.unit || 'g';
      const grams = unit === 'g' ? 150 : qty * (primary.household_servings?.[0]?.grams || 95);
      items.push({ name: primary.name, quantity: unit === 'g' ? grams : qty, unit, grams });
      // Pair breakfast with chutney if safe & available
      const chutney = pool.find((f) => f.category === 'Chutneys and podis');
      if (chutney && /pesarattu|idli|dosa/i.test(primary.name)) {
        items.push({ name: chutney.name, quantity: 2, unit: 'tbsp', grams: 36 });
      }
    } else if (slot === 'Snack') {
      const grams = primary.household_servings?.[0]?.grams || 40;
      const unit = primary.household_servings?.[0]?.unit || 'g';
      items.push({ name: primary.name, quantity: unit === 'g' ? grams : 1, unit, grams });
    } else {
      // Lunch or Dinner: grain staple + protein legume/curry + vegetable side
      if (preferredGrain && primary.name !== preferredGrain.name) {
        items.push({ name: preferredGrain.name, quantity: 1, unit: 'bowl', grams: 180 });
      }
      items.push({
        name: primary.name,
        quantity: 1,
        unit: primary.household_servings?.[0]?.unit || 'bowl',
        grams: primary.household_servings?.[0]?.grams || 160
      });
      const veg = safeVeggies.find((v) => v.name !== primary.name && !usedInDay.has(v.name.toLowerCase())) || safeVeggies[0];
      if (veg && veg.name !== primary.name) {
        usedInDay.add(veg.name.toLowerCase());
        items.push({ name: veg.name, quantity: 1, unit: 'bowl', grams: 130 });
      }
    }

    const missingInfo = findMissingIngredients(items, profile.kitchen_ingredients || [], [...customFoods, ...catalogue]);
    const notesParts = [];
    if (mode === 'office' && (slot === 'Lunch' || slot === 'Snack')) {
      const lunchboxFlags = [];
      if (profile?.office_config?.lunchbox !== false) lunchboxFlags.push('Lunchbox-friendly');
      if (profile?.office_config?.fridge_available === false) lunchboxFlags.push('No fridge needed for short window');
      if (profile?.office_config?.reheat_available) lunchboxFlags.push('Reheatable at office');
      if (lunchboxFlags.length) notesParts.push(lunchboxFlags.join(' · '));
    }
    if (missingInfo.missing.length) {
      notesParts.push(`Check kitchen: ${missingInfo.missing.slice(0, 4).join(', ')}`);
    }

    return {
      plan_date: dateStr,
      meal_slot: slot,
      day_mode: mode,
      items,
      notes: notesParts.join(' | '),
      status: 'planned',
      missingIngredients: missingInfo.missing
    };
  });
}

/**
 * Adaptive Daily Meal Planning (Section 18):
 * Reviews today's actual logged consumption + remaining unconsumed slots,
 * and proposes balanced remaining meals without ever modifying logged meals,
 * shaming desserts, or imposing compensatory fasting/calorie restriction.
 */
export function buildAdaptiveRemainingPlan({
  dateStr,
  todayLogs = [],
  existingPlans = [],
  profile = {},
  catalogue = FOOD_CATALOGUE,
  customFoods = [],
  dayMode = null
}) {
  const summary = summarizeLogsNutrition(todayLogs);
  const loggedSlots = new Set(todayLogs.map((l) => l.meal_slot));
  const consumedPlanIds = new Set(todayLogs.map((l) => l.planned_meal_id).filter(Boolean));

  // Only propose for future/unlogged slots (never overwrite slots already logged today)
  const remainingSlots = MEAL_SLOTS.filter((slot) => {
    if (loggedSlots.has(slot)) return false;
    const plan = existingPlans.find((p) => p.meal_slot === slot);
    if (plan && (plan.status === 'consumed' || consumedPlanIds.has(plan.id))) return false;
    return true;
  });

  if (!remainingSlots.length) {
    return {
      remainingSlots: [],
      proposedPlans: [],
      message: 'All main meal slots for today already have logged entries.'
    };
  }

  const proteinGoal = Number(profile?.goals?.protein || 50);
  const proteinSoFar = summary.totals.protein_g ?? 0;
  const fibreSoFar = summary.totals.fibre_g ?? 0;
  const hasDessertOrTreat = todayLogs.some(
    (l) => /brownie|cake|sweet|gulab|laddu|chocolate|sprinkles|dessert/i.test(l.food_name || '')
  );
  const hasUnknownNutrition = summary.overallCoverage === 'unknown' || summary.overallCoverage === 'partial';

  const recentFoodNames = new Set(todayLogs.map((l) => (l.food_name || '').toLowerCase()));
  const proposedPlans = remainingSlots.map((slot) =>
    generateMealPlanForDay({
      dateStr,
      profile,
      catalogue,
      customFoods,
      onlySlot: slot,
      dayMode,
      recentFoodNames,
      adaptiveContext: {
        prioritizeProtein: proteinSoFar < proteinGoal * 0.7,
        prioritizeFibre: fibreSoFar < 18
      }
    })[0]
  ).filter(Boolean);

  const messageParts = [];
  if (hasDessertOrTreat) {
    messageParts.push(
      'You enjoyed a treat today — no need to skip or restrict any meal!'
    );
  }
  if (hasUnknownNutrition) {
    messageParts.push(
      'Some logged foods have partial or unknown nutrition details, so here is a gentle qualitative balance for your remaining meals:'
    );
  } else {
    messageParts.push(
      `So far you have ${Math.round(summary.totals.kcal ?? 0)} kcal and ${Math.round(proteinSoFar)} g protein logged.`
    );
  }
  messageParts.push(
    'Focusing on satisfying protein and fibre from your favorite foods for the rest of the day.'
  );

  return {
    remainingSlots,
    proposedPlans,
    message: messageParts.join(' ')
  };
}

/**
 * Generate a lightweight diet-only grocery list from a set of meal plans
 * minus items already marked in kitchen_ingredients.
 */
export function buildGroceryList(plans = [], kitchenIngredients = [], catalogue = FOOD_CATALOGUE) {
  const allItems = plans.flatMap((p) => p.items || []);
  const { missing } = findMissingIngredients(allItems, kitchenIngredients, catalogue);
  return missing.sort((a, b) => a.localeCompare(b));
}
