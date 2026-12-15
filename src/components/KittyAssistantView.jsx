import React, { useState } from 'react';
import { searchFoods } from '../data/foodCatalogue.js';
import { callKittyCloudAI, runOfflineKittyAssistant } from '../lib/kittyBrain.js';
import { scaleNutrition } from '../lib/nutrition.js';

const QUICK_PROMPTS = [
  'What should I eat today?',
  'I ate a brownie. What should I have for dinner?',
  'Suggest a high-protein South Indian vegetarian lunch.',
  'What should I carry to work tomorrow?',
  'Which meals contributed most to my protein intake this week?',
  'Give me a recipe using green gram.',
  'Add two pesarattu to my breakfast.'
];

export default function KittyAssistantView({
  date,
  workspace,
  accessToken,
  supabaseUrl,
  onSaveLogs,
  onSavePlans,
  onSaveRecipe,
  onAppendAssistantMessage,
  onUpdateProfile,
  onOpenLogModal
}) {
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [pendingAction, setPendingAction] = useState(null);

  const profile = workspace.profile;
  const aiConsent = Boolean(profile?.wellness_settings?.ai_consent);

  async function sendPrompt(promptText) {
    const text = (promptText ?? input).trim();
    if (!text) return;
    setInput('');

    await onAppendAssistantMessage({
      id: crypto.randomUUID(),
      role: 'user',
      content: text,
      provider: 'user'
    });

    // Always try Cloud AI ONLY when online, signed in, and explicitly consented
    if (aiConsent && navigator.onLine && accessToken) {
      setBusy(true);
      try {
        const todayLogs = workspace.foodLogs
          .filter((l) => (l.log_date || l.date) === date)
          .map((l) => ({ slot: l.meal_slot, food: l.food_name, qty: l.quantity, unit: l.unit, kcal: l.nutrition_snapshot?.kcal }));

        const res = await callKittyCloudAI({
          mode: 'chat',
          payload: {
            question: text,
            date,
            todayLogs,
            preferences: {
              dietary_type: profile.dietary_type,
              cuisines: profile.cuisines,
              liked_foods: profile.liked_foods,
              avoid_foods: profile.avoid_foods,
              allergies: profile.allergies,
              goals: profile.goals,
              kitchen_ingredients: profile.kitchen_ingredients,
              office_config: profile.office_config
            }
          },
          accessToken,
          supabaseUrl
        });

        const r = res?.result || {};
        const proposedActions = [];
        if (Array.isArray(r.proposed_logs) && r.proposed_logs.length) {
          proposedActions.push({
            type: 'log_foods',
            date,
            items: r.proposed_logs.map((pl, idx) => {
              const match = searchFoods(pl.name, workspace.catalogue, workspace.customFoods, 'All', 1)[0];
              const grams = match?.household_servings?.[0]?.grams ? match.household_servings[0].grams * (Number(pl.quantity) || 1) : 100;
              const scaled = match ? scaleNutrition(match, grams) : { snapshot: {}, coverageStatus: 'unknown' };
              return {
                id: `ai-log-${idx}-${Date.now()}`,
                meal_slot: pl.meal_slot || 'Snack',
                food_name: match ? match.name : pl.name,
                food_source: match ? match._source || 'catalogue' : 'ai_estimate',
                quantity: Number(pl.quantity) || 1,
                unit: pl.unit || 'serving',
                grams_equivalent: grams,
                nutrition_snapshot: scaled.snapshot,
                coverage_status: scaled.coverageStatus
              };
            })
          });
        }
        if (Array.isArray(r.proposed_meals) && r.proposed_meals.length) {
          proposedActions.push({
            type: 'save_plans',
            plans: r.proposed_meals.map((pm) => ({
              plan_date: date,
              meal_slot: pm.meal_slot || 'Dinner',
              day_mode: 'home',
              items: pm.items || [],
              status: 'planned'
            }))
          });
        }

        const msg = {
          id: crypto.randomUUID(),
          role: 'assistant',
          content: r.reply || 'Here is what I found for you ♡',
          provider: res.provider || 'cloud_gemini',
          structured_action: { proposedActions, recipeSuggestion: r.recipe || null }
        };
        await onAppendAssistantMessage(msg);
        if (proposedActions.length || r.recipe) {
          setPendingAction({ proposedActions, recipeSuggestion: r.recipe || null });
        }
        setBusy(false);
        return;
      } catch {
        // Fall back transparently to deterministic offline intelligence
      } finally {
        setBusy(false);
      }
    }

    const offline = runOfflineKittyAssistant({
      prompt: text,
      dateStr: date,
      allLogs: workspace.foodLogs,
      plans: workspace.mealPlans,
      profile,
      catalogue: workspace.catalogue,
      customFoods: workspace.customFoods,
      recipes: workspace.recipes
    });

    await onAppendAssistantMessage({
      id: crypto.randomUUID(),
      role: 'assistant',
      content: offline.reply,
      provider: offline.provider,
      structured_action: offline
    });

    if (offline.proposedActions?.length || offline.recipeSuggestion) {
      setPendingAction(offline);
    }
  }

  async function confirmPendingAction() {
    if (!pendingAction) return;
    for (const act of pendingAction.proposedActions || []) {
      if (act.type === 'log_foods' && act.items?.length) {
        await onSaveLogs(
          act.items.map((it) => ({
            id: crypto.randomUUID(),
            log_date: act.date || date,
            meal_slot: it.meal_slot || 'Breakfast',
            logged_at: new Date(`${act.date || date}T12:00:00`).toISOString(),
            food_source: it.food_source || 'catalogue',
            food_name: it.food_name,
            quantity: Number(it.quantity) || 1,
            unit: it.unit || 'g',
            grams_equivalent: it.grams_equivalent || null,
            raw_or_cooked: 'cooked',
            nutrition_snapshot: it.nutrition_snapshot || {},
            coverage_status: it.coverage_status || 'unknown',
            source_type: 'nl',
            version: 1
          }))
        );
      }
      if (act.type === 'save_plans' && act.plans?.length) {
        await onSavePlans(act.plans);
      }
    }
    if (pendingAction.recipeSuggestion) {
      const r = pendingAction.recipeSuggestion;
      await onSaveRecipe({
        id: crypto.randomUUID(),
        name: r.name,
        servings: r.servings || 2,
        cooking_time_mins: r.cooking_time_mins || 25,
        ingredients: r.ingredients || [],
        instructions: r.instructions || '',
        nutrition_per_serving: {},
        coverage_status: 'estimated'
      });
    }
    setPendingAction(null);
  }

  return (
    <div>
      <article className="kitty">
        <div className="actions" style={{ justifyContent: 'space-between' }}>
          <div>
            <small>INTELLIGENT NUTRITION COMPANION</small>
            <h2 style={{ margin: '2px 0' }}>Ask Kitty ♡</h2>
          </div>
          <span className={`badge ${aiConsent && navigator.onLine && accessToken ? 'sage' : 'lavender'}`}>
            {aiConsent && navigator.onLine && accessToken
              ? 'Cloud AI Enabled (with Offline Fallback)'
              : 'Offline Kitty Intelligence (Rule-Based)'}
          </span>
        </div>

        <label className="inline-check" style={{ marginTop: 8 }}>
          <input
            type="checkbox"
            checked={aiConsent}
            onChange={(e) =>
              onUpdateProfile({
                ...profile,
                wellness_settings: { ...(profile.wellness_settings || {}), ai_consent: e.target.checked }
              })
            }
          />
          <span>
            Allow sending meal descriptions/photos to server-side Cloud AI (never uses your data for training, photos are discarded immediately).
          </span>
        </label>

        <div className="chips" style={{ marginTop: 10 }}>
          {QUICK_PROMPTS.map((q) => (
            <button key={q} type="button" className="chip" onClick={() => sendPrompt(q)}>
              {q}
            </button>
          ))}
        </div>

        <div className="actions" style={{ marginTop: 10 }}>
          <button type="button" className="secondary compact" onClick={() => onOpenLogModal('Breakfast')}>
            📷 Photo Snap / Voice Log
          </button>
        </div>
      </article>

      <article>
        <div className="chat-thread">
          {workspace.assistantMessages.length === 0 && (
            <p><small>Ask anything about today's meals, South Indian protein options, recipes from your kitchen ingredients, or historical food logs!</small></p>
          )}
          {workspace.assistantMessages.map((m) => (
            <div key={m.id} className={`bubble ${m.role === 'user' ? 'bubble-user' : 'bubble-kitty'}`}>
              {m.role !== 'user' && (
                <div style={{ marginBottom: 4 }}>
                  <small className="badge lavender">
                    {m.provider === 'cloud_gemini' ? 'Cloud Gemini AI · Estimates' : 'Offline Rule-Based Intelligence'}
                  </small>
                </div>
              )}
              <div>{m.content}</div>
              {m.structured_action?.restaurantSuggestions?.length > 0 && (
                <div className="actions" style={{ marginTop: 8 }}>
                  {m.structured_action.restaurantSuggestions.map((rs) => (
                    <span key={rs.name} className="pill">
                      {rs.name}:{' '}
                      <a href={rs.swiggyUrl} target="_blank" rel="noreferrer">Swiggy</a> ·{' '}
                      <a href={rs.zomatoUrl} target="_blank" rel="noreferrer">Zomato</a>
                    </span>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>

        {pendingAction && (
          <div className="pink-card card" style={{ padding: 14 }}>
            <strong>Confirm Kitty's Proposed Update ♡</strong>
            {(pendingAction.proposedActions || []).map((a, idx) => (
              <div key={idx} style={{ marginTop: 6 }}>
                {a.type === 'log_foods' && (
                  <p style={{ margin: 0 }}>
                    Log to diary ({a.date}): {a.items.map((i) => `${i.quantity} ${i.unit} ${i.food_name} (${i.meal_slot})`).join(', ')}
                  </p>
                )}
                {a.type === 'save_plans' && (
                  <p style={{ margin: 0 }}>
                    Update meal plan for: {a.plans.map((p) => `${p.meal_slot}: ${p.items.map((i) => i.name).join(' + ')}`).join(' · ')}
                  </p>
                )}
              </div>
            ))}
            {pendingAction.recipeSuggestion && (
              <p style={{ margin: '6px 0 0' }}>Save recipe: {pendingAction.recipeSuggestion.name}</p>
            )}
            <div className="actions" style={{ marginTop: 10 }}>
              <button type="button" className="compact" onClick={confirmPendingAction}>✓ Confirm & Apply</button>
              <button type="button" className="plain compact" onClick={() => setPendingAction(null)}>Dismiss</button>
            </div>
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendPrompt();
          }}
        >
          <div className="actions">
            <input
              style={{ flex: 1 }}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask Kitty what to eat, log a meal, or request a recipe…"
            />
            <button type="submit" disabled={busy || !input.trim()}>
              {busy ? 'Thinking…' : 'Send ♡'}
            </button>
          </div>
        </form>
      </article>
    </div>
  );
}
