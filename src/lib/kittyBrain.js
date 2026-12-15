import { FOOD_CATALOGUE, searchFoods } from '../data/foodCatalogue.js';
import { resolveGrams, scaleNutrition, summarizeLogsNutrition } from './nutrition.js';
import { buildAdaptiveRemainingPlan, generateMealPlanForDay, isFoodSafeAndAllowed } from './plannerEngine.js';

const WORD_NUMBERS = {
  half: 0.5,
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10
};

const UNIT_ALIASES = [
  { re: /\b(grams?|gms?|g)\b/i, unit: 'g' },
  { re: /\b(millilitres?|milliliters?|ml)\b/i, unit: 'ml' },
  { re: /\b(bowls?|katori|katoris)\b/i, unit: 'bowl' },
  { re: /\b(cups?)\b/i, unit: 'cup' },
  { re: /\b(tablespoons?|tbsp)\b/i, unit: 'tbsp' },
  { re: /\b(teaspoons?|tsp)\b/i, unit: 'tsp' },
  { re: /\b(slices?)\b/i, unit: 'slice' },
  { re: /\b(packets?|packs?)\b/i, unit: 'packet' },
  { re: /\b(pieces?|pcs?)\b/i, unit: 'piece' },
  { re: /\b(small)\b/i, unit: 'small' },
  { re: /\b(medium)\b/i, unit: 'medium' },
  { re: /\b(large)\b/i, unit: 'large' }
];

function detectSlotFromClause(text, fallbackSlot = 'Snack') {
  const lower = text.toLowerCase();
  if (/\bbreakfast\b|\bmorning\b/.test(lower)) return 'Breakfast';
  if (/\blunch\b|\bafternoon\b/.test(lower)) return 'Lunch';
  if (/\bdinner\b|\bnight\b|\bsupper\b/.test(lower)) return 'Dinner';
  if (/\bsnack\b|\bevening\b|\btea time\b/.test(lower)) return 'Snack';
  return fallbackSlot;
}

function parseQuantityAndUnit(fragment) {
  let text = fragment.trim();
  let quantity = 1;
  let unit = null;

  // Check compact weight like "150g" or "200 ml"
  const compact = text.match(/\b(\d+(?:\.\d+)?)\s*(g|gm|grams|ml)\b/i);
  if (compact) {
    quantity = Number(compact[1]);
    unit = /ml/i.test(compact[2]) ? 'ml' : 'g';
    text = text.replace(compact[0], ' ');
  } else {
    // Check numeric or word number near start
    const numMatch = text.match(/\b(\d+(?:\.\d+)?)\b/);
    if (numMatch) {
      quantity = Number(numMatch[1]);
      text = text.replace(numMatch[0], ' ');
    } else {
      for (const [word, val] of Object.entries(WORD_NUMBERS)) {
        const wRe = new RegExp(`\\b${word}\\b`, 'i');
        if (wRe.test(text)) {
          quantity = val;
          text = text.replace(wRe, ' ');
          break;
        }
      }
    }

    for (const u of UNIT_ALIASES) {
      if (u.re.test(text)) {
        unit = u.unit;
        text = text.replace(u.re, ' ');
        break;
      }
    }
  }

  // Clean filler words
  const cleaned = text
    .replace(/\b(for|in the|i had|i ate|ate|had|log|add|please|to my|of|some|a little)\b/gi, ' ')
    .replace(/\b(breakfast|lunch|dinner|snack|morning|evening|afternoon)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return { quantity, unit, foodText: cleaned };
}

/**
 * Deterministic Natural-Language Food Parser.
 * Parses multi-meal, multi-food English/Telugu sentences into editable confirmation items.
 */
export function parseNaturalLanguageFoods(input, { catalogue = FOOD_CATALOGUE, customFoods = [], defaultSlot = 'Breakfast', householdDefaults = {} } = {}) {
  const raw = String(input || '').trim();
  if (!raw) return [];

  // Split by meal transitions or commas while keeping track of active meal slot
  const mealChunks = raw
    .replace(/\b(and\s+)?(for|in the)\s+(breakfast|lunch|dinner|evening|morning|snack)\b/gi, ' | $3 ')
    .split(/[,;|.]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  let activeSlot = defaultSlot;
  const proposals = [];

  for (const chunk of mealChunks) {
    activeSlot = detectSlotFromClause(chunk, activeSlot);

    // Split "with" or "and" inside a meal chunk (e.g. "brown rice and rajma" or "brownie with chocolate sauce and sprinkles")
    const subParts = chunk
      .split(/\b(?:and|with|\+)\b/i)
      .map((s) => s.trim())
      .filter(Boolean);

    for (const part of subParts) {
      const { quantity, unit, foodText } = parseQuantityAndUnit(part);
      if (!foodText || foodText.length < 2) continue;

      const matches = searchFoods(foodText, catalogue, customFoods, 'All', 5);
      const matched = matches[0] || null;
      const resolvedUnit =
        unit ||
        (matched?.household_servings?.[0]?.unit) ||
        'g';
      const qtyToUse = unit === null && resolvedUnit === 'g' && quantity === 1 ? 100 : quantity;

      const portion = matched
        ? resolveGrams(matched, qtyToUse, resolvedUnit, householdDefaults)
        : { grams: resolvedUnit === 'g' ? qtyToUse : null, needsWeightPrompt: resolvedUnit !== 'g' };

      const { snapshot, coverageStatus } = matched && portion.grams
        ? scaleNutrition(matched, portion.grams)
        : { snapshot: {}, coverageStatus: 'unknown' };

      proposals.push({
        id: `nl-${proposals.length}-${Date.now()}`,
        meal_slot: activeSlot,
        rawText: part,
        food_name: matched ? matched.name : capitalize(foodText),
        food_source: matched ? (matched._source || 'catalogue') : 'manual',
        matchedFood: matched,
        quantity: qtyToUse,
        unit: resolvedUnit,
        grams_equivalent: portion.grams,
        needsClarification: !matched || portion.needsWeightPrompt,
        clarificationReason: !matched
          ? 'Not in shared catalogue — you can save with unknown nutrition or choose a match.'
          : portion.needsWeightPrompt
          ? `Approximate weight in grams needed for ${resolvedUnit}.`
          : null,
        nutrition_snapshot: snapshot,
        coverage_status: coverageStatus
      });
    }
  }

  return proposals;
}

function capitalize(str) {
  return str.charAt(0).toUpperCase() + str.slice(1);
}

function getPreviousWeekdayDate(weekdayName, referenceDateStr) {
  const days = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  const targetIdx = days.indexOf(weekdayName.toLowerCase());
  if (targetIdx === -1) return null;
  const ref = new Date(`${referenceDateStr}T12:00:00`);
  for (let i = 1; i <= 7; i += 1) {
    const d = new Date(ref);
    d.setDate(d.getDate() - i);
    if (d.getDay() === targetIdx) {
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }
  }
  return null;
}

/**
 * Offline Kitty Intelligence (Section 46 & fallback for Section 21).
 * Always clearly distinguished from cloud LLM responses.
 */
export function runOfflineKittyAssistant({
  prompt,
  dateStr,
  allLogs = [],
  plans = [],
  profile = {},
  catalogue = FOOD_CATALOGUE,
  customFoods = [],
  recipes = []
}) {
  const text = String(prompt || '').trim();
  const lower = text.toLowerCase();
  const todayLogs = allLogs.filter((l) => l.date === dateStr || l.log_date === dateStr);
  const todayPlans = plans.filter((p) => p.date === dateStr || p.plan_date === dateStr);

  // 1. Direct food logging request ("add two pesarattu to my breakfast", "i ate ...")
  if (/^(add|log|record)\b/i.test(lower) || /\b(i ate|i had)\b.*\b(breakfast|lunch|dinner|snack|pesarattu|rice|brownie|rajma|idli)\b/i.test(lower)) {
    const parsed = parseNaturalLanguageFoods(text, {
      catalogue,
      customFoods,
      householdDefaults: profile.household_servings
    });
    if (parsed.length && !/what should i have|what should i eat/i.test(lower)) {
      return {
        provider: 'offline_rule_based',
        reply: `I parsed ${parsed.length} item(s) from your message using Offline Kitty Intelligence. Review and confirm below before saving to your diary ♡`,
        proposedActions: [{ type: 'log_foods', date: dateStr, items: parsed }]
      };
    }
  }

  // 2. Historical query ("What did I eat last Monday?")
  const weekdayMatch = lower.match(/last\s+(sunday|monday|tuesday|wednesday|thursday|friday|saturday)/i);
  if (weekdayMatch || /yesterday/i.test(lower)) {
    let targetDate = weekdayMatch ? getPreviousWeekdayDate(weekdayMatch[1], dateStr) : null;
    if (!targetDate && /yesterday/i.test(lower)) {
      const d = new Date(`${dateStr}T12:00:00`);
      d.setDate(d.getDate() - 1);
      targetDate = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }
    const dayLogs = allLogs.filter((l) => (l.date || l.log_date) === targetDate);
    if (!dayLogs.length) {
      return {
        provider: 'offline_rule_based',
        reply: `You have no food logs recorded on ${targetDate}. Unlogged days aren't treated as zero intake — you can add forgotten meals anytime in the Diary.`
      };
    }
    const summary = summarizeLogsNutrition(dayLogs);
    const list = dayLogs.map((l) => `• ${l.meal_slot}: ${l.food_name} (${l.quantity} ${l.unit})`).join('\n');
    return {
      provider: 'offline_rule_based',
      reply: `On ${targetDate}, you logged ${dayLogs.length} item(s) (${Math.round(summary.totals.kcal ?? 0)} kcal, ${Math.round(summary.totals.protein_g ?? 0)} g protein known):\n${list}`
    };
  }

  // 3. Weekly protein contributors
  if (/protein/i.test(lower) && /(week|most|contribut|top)/i.test(lower)) {
    const cutoff = new Date(`${dateStr}T12:00:00`);
    cutoff.setDate(cutoff.getDate() - 6);
    const cutoffStr = `${cutoff.getFullYear()}-${String(cutoff.getMonth() + 1).padStart(2, '0')}-${String(cutoff.getDate()).padStart(2, '0')}`;
    const weekLogs = allLogs.filter((l) => (l.date || l.log_date) >= cutoffStr && (l.date || l.log_date) <= dateStr);
    const byFood = {};
    for (const l of weekLogs) {
      const p = Number(l.nutrition_snapshot?.protein_g);
      if (Number.isFinite(p) && p > 0) {
        byFood[l.food_name] = (byFood[l.food_name] || 0) + p;
      }
    }
    const ranked = Object.entries(byFood).sort((a, b) => b[1] - a[1]).slice(0, 5);
    if (!ranked.length) {
      return {
        provider: 'offline_rule_based',
        reply: 'No protein totals are recorded for the last 7 days yet. Log meals in your Diary to see top contributors!'
      };
    }
    return {
      provider: 'offline_rule_based',
      reply: `Your top protein contributors over the last 7 days:\n${ranked.map(([n, g], i) => `${i + 1}. ${n}: ${g.toFixed(1)} g`).join('\n')}`
    };
  }

  // 4. Recipe request ("recipe using green gram" / "recipe")
  if (/recipe/i.test(lower)) {
    const safePool = [...customFoods, ...catalogue].filter((f) => isFoodSafeAndAllowed(f, profile).allowed);
    const ingredientWord = lower.replace(/.*recipe\s*(?:using|with|for)?\s*/i, '').trim();
    const matched = safePool.find((f) => ingredientWord && f.name.toLowerCase().includes(ingredientWord)) ||
      safePool.find((f) => /green gram|bobbarlu|pesarattu|rajma/i.test(f.name)) ||
      safePool[0];
    const recipeSuggestion = {
      name: `Homestyle ${matched?.name || 'Green Gram'} & Vegetable Bowl`,
      cooking_time_mins: Math.min(30, Number(profile.cooking_time_mins || 25)),
      servings: 2,
      ingredients: [
        { name: matched?.name || 'Green gram', weightG: 180 },
        { name: 'Mixed vegetable curry (home-style)', weightG: 160 },
        { name: 'Brown rice (cooked)', weightG: 180 }
      ],
      instructions:
        '1. Temper mustard seeds, cumin, curry leaves, ginger, and turmeric in 1 tsp oil.\n2. Toss in cooked legumes and steamed/sauteed vegetables with a splash of water.\n3. Simmer 6–8 minutes and serve warm with cooked brown rice or enjoy on its own.'
    };
    return {
      provider: 'offline_rule_based',
      reply: `Here is a quick allergy-safe recipe idea (${recipeSuggestion.cooking_time_mins} mins) you can save to My Recipes ♡`,
      recipeSuggestion
    };
  }

  // 5. Office / tomorrow carry question
  if (/work|office|carry|tomorrow/i.test(lower)) {
    const tmr = new Date(`${dateStr}T12:00:00`);
    tmr.setDate(tmr.getDate() + 1);
    const tmrStr = `${tmr.getFullYear()}-${String(tmr.getMonth() + 1).padStart(2, '0')}-${String(tmr.getDate()).padStart(2, '0')}`;
    const plan = generateMealPlanForDay({
      dateStr: /tomorrow/i.test(lower) ? tmrStr : dateStr,
      profile,
      catalogue,
      customFoods,
      dayMode: 'office',
      onlySlot: /replace.*lunch|lunch/i.test(lower) ? 'Lunch' : null
    });
    const lunch = plan.find((p) => p.meal_slot === 'Lunch') || plan[0];
    return {
      provider: 'offline_rule_based',
      reply: `For an Office Day lunchbox (${profile?.office_config?.fridge_available ? 'fridge available' : 'pack fresh'}, ${profile?.office_config?.reheat_available ? 'reheatable' : 'tastes good at room temp'}): try **${lunch.items.map((i) => i.name).join(' + ')}**. ${lunch.notes}`,
      proposedActions: [{ type: 'save_plans', plans: plan }]
    };
  }

  // 6. Temporary exclusion or "only have X at home" or adaptive meal suggestion
  const tempExclusions = [];
  const noMatch = lower.match(/don'?t feel like eating\s+([a-z\s]+)|no\s+([a-z\s]+)/i);
  if (noMatch) tempExclusions.push((noMatch[1] || noMatch[2]).trim());

  const overrideProfile = { ...profile };
  if (/only have\s+(.+?)\s+at home/i.test(lower)) {
    const onlyRaw = lower.match(/only have\s+(.+?)\s+at home/i)[1];
    overrideProfile.kitchen_ingredients = onlyRaw.split(/\band\b|,/).map((s) => s.trim()).filter(Boolean);
  }

  // Check if user wants a restaurant / Swiggy / Zomato suggestion
  if (/restaurant|order|swiggy|zomato|eat out/i.test(lower)) {
    const safeMains = catalogue
      .filter((f) => isFoodSafeAndAllowed(f, profile).allowed && ['South Indian breakfast', 'Legumes and pulses', 'Restaurant and packaged'].includes(f.category))
      .slice(0, 4);
    return {
      provider: 'offline_rule_based',
      reply: `Allergy-safe ideas you can look for when dining out or ordering: ${safeMains.map((f) => f.name).join(', ')}. Remember restaurant dishes vary in oil/hidden ingredients (verify allergens directly with the kitchen).`,
      restaurantSuggestions: safeMains.map((f) => ({
        name: f.name,
        swiggyUrl: `https://www.swiggy.com/search?query=${encodeURIComponent(f.name)}`,
        zomatoUrl: `https://www.zomato.com/search?q=${encodeURIComponent(f.name)}`
      }))
    };
  }

  // Adaptive remaining plan or single-slot suggestion (e.g., "I ate a brownie. What should I have for dinner?")
  if (/brownie|dessert|dinner|what should i eat|suggest|high-protein/i.test(lower)) {
    const adaptive = buildAdaptiveRemainingPlan({
      dateStr,
      todayLogs: /brownie/i.test(lower) && !todayLogs.some((l) => /brownie/i.test(l.food_name))
        ? [...todayLogs, { food_name: 'Chocolate brownie', meal_slot: 'Snack', nutrition_snapshot: {}, coverage_status: 'estimated' }]
        : todayLogs,
      existingPlans: todayPlans,
      profile: overrideProfile,
      catalogue,
      customFoods
    });

    const filteredPlans = tempExclusions.length
      ? generateMealPlanForDay({
          dateStr,
          profile: overrideProfile,
          catalogue,
          customFoods,
          temporaryExclusions: tempExclusions
        })
      : adaptive.proposedPlans;

    const previewText = filteredPlans
      .map((p) => `• **${p.meal_slot}**: ${p.items.map((i) => `${i.quantity} ${i.unit} ${i.name}`).join(' + ')}`)
      .join('\n');

    return {
      provider: 'offline_rule_based',
      reply: `${adaptive.message}\n\n${previewText || 'Everything is already covered for today!'}`,
      proposedActions: filteredPlans.length ? [{ type: 'save_plans', plans: filteredPlans }] : []
    };
  }

  // Default helpful response
  const defaultPlans = generateMealPlanForDay({
    dateStr,
    profile: overrideProfile,
    catalogue,
    customFoods,
    temporaryExclusions: tempExclusions
  });
  return {
    provider: 'offline_rule_based',
    reply: `Here is a balanced meal idea matching your preferences and kitchen ingredients:\n${defaultPlans.map((p) => `• **${p.meal_slot}**: ${p.items.map((i) => i.name).join(' + ')}`).join('\n')}`,
    proposedActions: [{ type: 'save_plans', plans: defaultPlans }]
  };
}

/**
 * Call secure server-side AI endpoint (Supabase Edge Function or Vercel API route).
 * Never stores or accesses AI keys in the browser.
 */
export async function callKittyCloudAI({ mode, payload, accessToken, supabaseUrl }) {
  const endpoint = supabaseUrl
    ? `${supabaseUrl.replace(/\/$/, '')}/functions/v1/kitty-ai`
    : '/api/kitty-ai';

  const headers = { 'Content-Type': 'application/json' };
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

  const res = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({ mode, payload })
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => 'AI service unavailable');
    throw new Error(`AI request failed (${res.status}): ${errText}`);
  }
  const data = await res.json();
  if (!data || typeof data !== 'object') {
    throw new Error('Invalid AI response format');
  }
  return data;
}
