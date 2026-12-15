import React, { useMemo, useState } from 'react';
import {
  MEAL_SLOTS,
  buildAdaptiveRemainingPlan,
  buildGroceryList,
  generateMealPlanForDay,
  inferDayMode,
  isFoodSafeAndAllowed
} from '../lib/plannerEngine.js';
import { formatDateKey } from '../lib/dateUtils.js';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const COMMON_KITCHEN = [
  'Brown rice',
  'Red bobbarlu',
  'Rajma',
  'Green gram',
  'Nalla senagalu',
  'Peanuts',
  'Sprouts',
  'Toor dal',
  'Okra',
  'Spinach',
  'Tomato',
  'Onion',
  'Coconut',
  'Tofu',
  'Oats',
  'Ragi flour'
];

export default function PlannerView({
  date,
  workspace,
  onSavePlans,
  onDeletePlan,
  onMarkPlanConsumed,
  onOpenLogModal,
  onUpdateProfile
}) {
  const [tab, setTab] = useState('schedule'); // schedule | ingredients | grocery | restaurant
  const [dayModeOverride, setDayModeOverride] = useState(null);
  const [customIng, setCustomIng] = useState('');
  const [proposedAdaptive, setProposedAdaptive] = useState(null);
  const [restaurantQuery, setRestaurantQuery] = useState('');

  const profile = workspace.profile;
  const activeDayMode = dayModeOverride || inferDayMode(date, profile);
  const dayPlans = useMemo(
    () => workspace.mealPlans.filter((p) => (p.plan_date || p.date) === date),
    [workspace.mealPlans, date]
  );
  const todayLogs = useMemo(
    () => workspace.foodLogs.filter((l) => (l.log_date || l.date) === date),
    [workspace.foodLogs, date]
  );

  // Check if adaptive suggestion is helpful (e.g. user logged something off-plan or partial day)
  const adaptivePreview = useMemo(
    () =>
      buildAdaptiveRemainingPlan({
        dateStr: date,
        todayLogs,
        existingPlans: dayPlans,
        profile,
        catalogue: workspace.catalogue,
        customFoods: workspace.customFoods,
        dayMode: activeDayMode
      }),
    [date, todayLogs, dayPlans, profile, workspace.catalogue, workspace.customFoods, activeDayMode]
  );

  const upcoming7DaysPlans = useMemo(() => {
    const start = new Date(`${date}T12:00:00`);
    const end = new Date(start);
    end.setDate(end.getDate() + 6);
    const endStr = formatDateKey(end);
    return workspace.mealPlans.filter((p) => p.plan_date >= date && p.plan_date <= endStr);
  }, [workspace.mealPlans, date]);

  const groceryList = useMemo(
    () => buildGroceryList(upcoming7DaysPlans.length ? upcoming7DaysPlans : dayPlans, profile.kitchen_ingredients, workspace.catalogue),
    [upcoming7DaysPlans, dayPlans, profile.kitchen_ingredients, workspace.catalogue]
  );

  const safeRestaurantFoods = useMemo(() => {
    const q = restaurantQuery.trim().toLowerCase();
    return workspace.catalogue
      .filter((f) => isFoodSafeAndAllowed(f, profile).allowed)
      .filter((f) => ['South Indian breakfast', 'Legumes and pulses', 'Restaurant and packaged', 'Vegetable curries'].includes(f.category))
      .filter((f) => !q || f.name.toLowerCase().includes(q) || (f.regional_names || []).some((r) => r.toLowerCase().includes(q)))
      .slice(0, 12);
  }, [workspace.catalogue, profile, restaurantQuery]);

  function handleGenerateDay() {
    const generated = generateMealPlanForDay({
      dateStr: date,
      profile,
      catalogue: workspace.catalogue,
      customFoods: workspace.customFoods,
      dayMode: activeDayMode
    });
    if (generated.length) onSavePlans(generated);
  }

  function handleGenerate7Days() {
    const recent = new Set();
    const all = [];
    for (let i = 0; i < 7; i += 1) {
      const d = new Date(`${date}T12:00:00`);
      d.setDate(d.getDate() + i);
      const ds = formatDateKey(d);
      const dayPlan = generateMealPlanForDay({
        dateStr: ds,
        profile,
        catalogue: workspace.catalogue,
        customFoods: workspace.customFoods,
        recentFoodNames: recent
      });
      dayPlan.forEach((p) => (p.items || []).forEach((it) => recent.add(it.name.toLowerCase())));
      all.push(...dayPlan);
    }
    if (all.length) onSavePlans(all);
  }

  function toggleWorkingDay(day) {
    const current = profile?.office_config?.working_days || [];
    const next = current.includes(day) ? current.filter((d) => d !== day) : [...current, day];
    onUpdateProfile({
      ...profile,
      office_config: { ...(profile.office_config || {}), working_days: next }
    });
  }

  function toggleIngredient(name) {
    const current = profile.kitchen_ingredients || [];
    const exists = current.some((x) => x.toLowerCase() === name.toLowerCase());
    const next = exists ? current.filter((x) => x.toLowerCase() !== name.toLowerCase()) : [...current, name];
    onUpdateProfile({ ...profile, kitchen_ingredients: next });
  }

  return (
    <div>
      <div className="tabs">
        {[
          ['schedule', 'Meal Schedule & Office Mode'],
          ['ingredients', `Ingredients at Home (${(profile.kitchen_ingredients || []).length})`],
          ['grocery', `Grocery List (${groceryList.length})`],
          ['restaurant', 'Restaurant Discovery']
        ].map(([id, label]) => (
          <button key={id} className={`tab-btn ${tab === id ? 'active' : ''}`} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'schedule' && (
        <>
          <article className="pink-card">
            <div className="actions" style={{ justifyContent: 'space-between' }}>
              <div>
                <small>DAY PLANNING MODE</small>
                <h2 style={{ margin: '2px 0' }}>
                  {activeDayMode === 'office' ? 'Office Day Mode 💼' : 'Home Day Mode 🏡'}
                </h2>
                <small>
                  {activeDayMode === 'office'
                    ? `Lunchbox mode · ${profile.office_config?.fridge_available ? 'Fridge' : 'No fridge'} · ${profile.office_config?.reheat_available ? 'Reheat' : 'No reheat'}`
                    : 'Fresh home-cooked meals'}
                </small>
              </div>
              <div className="actions">
                <button
                  type="button"
                  className={`compact ${activeDayMode === 'home' ? '' : 'secondary'}`}
                  onClick={() => setDayModeOverride('home')}
                >
                  🏡 Home Day
                </button>
                <button
                  type="button"
                  className={`compact ${activeDayMode === 'office' ? '' : 'secondary'}`}
                  onClick={() => setDayModeOverride('office')}
                >
                  💼 Office Day
                </button>
              </div>
            </div>

            <div className="actions" style={{ marginTop: 12 }}>
              <button onClick={handleGenerateDay}>✦ Generate day</button>
              <button className="secondary" onClick={handleGenerate7Days}>Plan 7 days</button>
              {todayLogs.length > 0 && adaptivePreview.proposedPlans.length > 0 && (
                <button className="lavender" onClick={() => setProposedAdaptive(adaptivePreview)}>
                  ♡ Adapt remaining meals to today's logs
                </button>
              )}
            </div>
          </article>

          {proposedAdaptive && (
            <article className="kitty">
              <h3>Adaptive Plan Proposal ♡</h3>
              <p>{proposedAdaptive.message}</p>
              {proposedAdaptive.proposedPlans.map((p) => (
                <div key={p.meal_slot} className="card" style={{ padding: 12, margin: '8px 0' }}>
                  <small>{p.meal_slot} ({p.day_mode})</small>
                  <div><strong>{p.items.map((i) => `${i.quantity} ${i.unit} ${i.name}`).join(' + ')}</strong></div>
                  {p.notes && <small>{p.notes}</small>}
                </div>
              ))}
              <div className="actions">
                <button
                  onClick={() => {
                    onSavePlans(proposedAdaptive.proposedPlans);
                    setProposedAdaptive(null);
                  }}
                >
                  ✓ Confirm & update remaining meals
                </button>
                <button className="plain" onClick={() => setProposedAdaptive(null)}>Keep existing plan</button>
              </div>
            </article>
          )}

          {MEAL_SLOTS.map((slot) => {
            const p = dayPlans.find((x) => x.meal_slot === slot);
            const alreadyLoggedForPlan = p && workspace.foodLogs.some((l) => l.planned_meal_id === p.id);
            return (
              <section key={slot}>
                {p ? (
                  <article>
                    <div className="actions" style={{ justifyContent: 'space-between' }}>
                      <small>{p.meal_slot} · {p.day_mode === 'office' ? 'Office lunchbox' : 'Home'}</small>
                      {p.status === 'consumed' || alreadyLoggedForPlan ? (
                        <span className="badge sage">✓ Logged as eaten</span>
                      ) : (
                        <span className="badge">Planned (not counted yet)</span>
                      )}
                    </div>
                    <h3>{(p.items || []).map((i) => i.name).join(' + ')}</h3>
                    <p>{(p.items || []).map((i) => `${i.quantity ?? i.grams} ${i.unit || 'g'} ${i.name}`).join(' · ')}</p>
                    {p.notes && <small>{p.notes}</small>}
                    <div className="actions" style={{ marginTop: 10 }}>
                      <button
                        className="compact"
                        disabled={alreadyLoggedForPlan || p.status === 'consumed'}
                        onClick={() => onMarkPlanConsumed(p)}
                      >
                        ✓ Ate this
                      </button>
                      <button
                        className="secondary compact"
                        onClick={() => onOpenLogModal(slot)}
                      >
                        Ate something else
                      </button>
                      <button
                        className="lavender compact"
                        onClick={() => {
                          const swapped = generateMealPlanForDay({
                            dateStr: date,
                            profile,
                            catalogue: workspace.catalogue,
                            customFoods: workspace.customFoods,
                            onlySlot: slot,
                            dayMode: activeDayMode,
                            recentFoodNames: new Set((p.items || []).map((i) => i.name.toLowerCase()))
                          });
                          if (swapped.length) onSavePlans(swapped);
                        }}
                      >
                        Swap
                      </button>
                      <button className="plain compact" onClick={() => onDeletePlan(p)}>Remove</button>
                    </div>
                  </article>
                ) : (
                  <article>
                    <div className="actions" style={{ justifyContent: 'space-between' }}>
                      <h3 style={{ margin: 0 }}>{slot}</h3>
                      <div className="actions">
                        <button
                          className="compact"
                          onClick={() => {
                            const res = generateMealPlanForDay({
                              dateStr: date,
                              profile,
                              catalogue: workspace.catalogue,
                              customFoods: workspace.customFoods,
                              onlySlot: slot,
                              dayMode: activeDayMode
                            });
                            if (res.length) onSavePlans(res);
                          }}
                        >
                          Suggest {slot.toLowerCase()}
                        </button>
                        <button className="secondary compact" onClick={() => onOpenLogModal(slot, null, true)}>
                          ＋ Choose manually
                        </button>
                      </div>
                    </div>
                  </article>
                )}
              </section>
            );
          })}

          <article>
            <h3>Office Schedule & Lunchbox Preferences</h3>
            <small>Working days (choose any days — Monday–Friday is optional)</small>
            <div className="chips" style={{ margin: '8px 0' }}>
              {WEEKDAYS.map((d) => {
                const active = (profile.office_config?.working_days || []).includes(d);
                return (
                  <button key={d} type="button" className={`chip ${active ? 'selected' : ''}`} onClick={() => toggleWorkingDay(d)}>
                    {d}
                  </button>
                );
              })}
            </div>
            <div className="grid-2">
              <label className="inline-check">
                <input
                  type="checkbox"
                  checked={profile.office_config?.fridge_available !== false}
                  onChange={(e) =>
                    onUpdateProfile({
                      ...profile,
                      office_config: { ...(profile.office_config || {}), fridge_available: e.target.checked }
                    })
                  }
                />
                Office refrigerator available
              </label>
              <label className="inline-check">
                <input
                  type="checkbox"
                  checked={profile.office_config?.reheat_available !== false}
                  onChange={(e) =>
                    onUpdateProfile({
                      ...profile,
                      office_config: { ...(profile.office_config || {}), reheat_available: e.target.checked }
                    })
                  }
                />
                Microwave / reheating available
              </label>
              <label className="inline-check">
                <input
                  type="checkbox"
                  checked={Boolean(profile.office_config?.advance_prep)}
                  onChange={(e) =>
                    onUpdateProfile({
                      ...profile,
                      office_config: { ...(profile.office_config || {}), advance_prep: e.target.checked }
                    })
                  }
                />
                Prefer evening-before batch prep
              </label>
            </div>
          </article>
        </>
      )}

      {tab === 'ingredients' && (
        <article>
          <h2>Ingredients at Home ♡</h2>
          <p>Tap ingredients currently in your kitchen. Kitty prioritizes matching meals and respects your allergies strictly.</p>
          <div className="chips">
            {COMMON_KITCHEN.map((ing) => {
              const selected = (profile.kitchen_ingredients || []).some((x) => x.toLowerCase() === ing.toLowerCase());
              return (
                <button key={ing} type="button" className={`chip ${selected ? 'selected' : ''}`} onClick={() => toggleIngredient(ing)}>
                  {selected ? '✓ ' : '＋ '}
                  {ing}
                </button>
              );
            })}
          </div>
          <div className="actions" style={{ marginTop: 12 }}>
            <input
              style={{ flex: 1 }}
              value={customIng}
              onChange={(e) => setCustomIng(e.target.value)}
              placeholder="Add custom ingredient (e.g. drumstick, sesame)…"
            />
            <button
              type="button"
              onClick={() => {
                if (!customIng.trim()) return;
                toggleIngredient(customIng.trim());
                setCustomIng('');
              }}
            >
              Add
            </button>
          </div>
          {(profile.kitchen_ingredients || []).length > 0 && (
            <div style={{ marginTop: 12 }}>
              <small>Currently selected:</small>
              <div className="chips" style={{ marginTop: 6 }}>
                {profile.kitchen_ingredients.map((ing) => (
                  <button key={ing} type="button" className="chip selected" onClick={() => toggleIngredient(ing)}>
                    {ing} ×
                  </button>
                ))}
              </div>
            </div>
          )}
        </article>
      )}

      {tab === 'grocery' && (
        <article>
          <h2>Lightweight Nutrition Grocery List ♡</h2>
          <p>Missing ingredients from your upcoming meal plans compared to your kitchen list.</p>
          {groceryList.length ? (
            <ul>
              {groceryList.map((g) => (
                <li key={g} style={{ padding: '4px 0' }}>{g}</li>
              ))}
            </ul>
          ) : (
            <p>Everything in your planned meals is already marked in your kitchen, or no meals are planned yet.</p>
          )}
        </article>
      )}

      {tab === 'restaurant' && (
        <article>
          <h2>Restaurant & Ordering Discovery ♡</h2>
          <p>
            Allergy-safe dish ideas matching your dietary preferences. External links open Swiggy or Zomato search — live restaurant
            availability and prices are not fabricated and must be verified before ordering.
          </p>
          <label>
            Filter dishes
            <input value={restaurantQuery} onChange={(e) => setRestaurantQuery(e.target.value)} placeholder="e.g. Pesarattu, Rajma, Idli…" />
          </label>
          <div className="grid-2">
            {safeRestaurantFoods.map((f) => (
              <div key={f.slug || f.name} className="pink-card card" style={{ padding: 14, margin: 0 }}>
                <strong>{f.name}</strong>
                <br />
                <small>{f.kcal != null ? `~${Math.round(f.kcal)} kcal/100g` : 'Nutrition varies by restaurant'}</small>
                <div className="actions" style={{ marginTop: 8 }}>
                  <a
                    href={`https://www.swiggy.com/search?query=${encodeURIComponent(f.name)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="pill"
                  >
                    Search Swiggy ↗
                  </a>
                  <a
                    href={`https://www.zomato.com/search?q=${encodeURIComponent(f.name)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="pill"
                  >
                    Search Zomato ↗
                  </a>
                </div>
              </div>
            ))}
          </div>
        </article>
      )}
    </div>
  );
}
