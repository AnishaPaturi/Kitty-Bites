import React, { useMemo, useState } from 'react';
import { NUTRIENT_KEYS, NUTRIENT_META, searchFoods } from '../data/foodCatalogue.js';
import { assessMealBalance, computeRecipeNutrition, scaleNutrition, summarizeLogsNutrition } from '../lib/nutrition.js';
import { MEAL_SLOTS } from '../lib/plannerEngine.js';

import { formatDateKey } from '../lib/dateUtils.js';
export { formatDateKey };

export default function DiaryAndReports({
  date,
  todayStr,
  onChangeDate,
  workspace,
  requestedSubtab = null,
  onOpenLogModal,
  onDeleteLog,
  onSaveSavedMeal,
  onDeleteSavedMeal,
  onLogSavedMeal,
  onAddSavedMealToPlan,
  onSaveRecipe,
  onDeleteRecipe,
  onSaveCustomFood,
  onDeleteCustomFood
}) {
  const [subtab, setSubtab] = useState(requestedSubtab || 'diary'); // diary | saved | recipes | custom | reports
  React.useEffect(() => {
    if (requestedSubtab) setSubtab(requestedSubtab);
  }, [requestedSubtab]);
  const [calYear, setCalYear] = useState(() => Number(date.slice(0, 4)));
  const [calMonth, setCalMonth] = useState(() => Number(date.slice(5, 7)) - 1);
  const [reportPeriod, setReportPeriod] = useState('weekly'); // daily | weekly | monthly | yearly

  // Saved meal builder state
  const [smName, setSmName] = useState('');
  const [smSlot, setSmSlot] = useState('Lunch');
  const [smItems, setSmItems] = useState([]);
  const [smFoodQuery, setSmFoodQuery] = useState('');
  const [smGrams, setSmGrams] = useState('150');

  // Recipe builder state
  const [recName, setRecName] = useState('');
  const [recServings, setRecServings] = useState('2');
  const [recCookTime, setRecCookTime] = useState('25');
  const [recYieldG, setRecYieldG] = useState('');
  const [recRetention, setRecRetention] = useState('0.9');
  const [recInstructions, setRecInstructions] = useState('');
  const [recIngs, setRecIngs] = useState([]);
  const [recIngQuery, setRecIngQuery] = useState('');
  const [recIngWeight, setRecIngWeight] = useState('100');

  // Custom food builder state
  const [cf, setCf] = useState({
    name: '',
    regional_names: '',
    kcal: '',
    protein_g: '',
    carbs_g: '',
    fat_g: '',
    fibre_g: '',
    allergens: ''
  });

  const logsByDate = useMemo(() => {
    const map = new Map();
    for (const l of workspace.foodLogs) {
      const k = l.log_date || l.date;
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(l);
    }
    return map;
  }, [workspace.foodLogs]);

  const dayLogs = logsByDate.get(date) || [];
  const daySummary = useMemo(() => summarizeLogsNutrition(dayLogs), [dayLogs]);
  const balance = useMemo(
    () => assessMealBalance(dayLogs, workspace.profile, workspace.profile?.wellness_settings?.enable_meal_scoring !== false),
    [dayLogs, workspace.profile]
  );

  // Monthly calendar days
  const calendarDays = useMemo(() => {
    const first = new Date(calYear, calMonth, 1);
    const startDow = first.getDay();
    const totalDays = new Date(calYear, calMonth + 1, 0).getDate();
    const cells = [];
    for (let i = 0; i < startDow; i += 1) cells.push(null);
    for (let d = 1; d <= totalDays; d += 1) {
      const ds = `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ day: d, dateStr: ds, count: (logsByDate.get(ds) || []).length });
    }
    return cells;
  }, [calYear, calMonth, logsByDate]);

  function stepMonth(delta) {
    const d = new Date(calYear, calMonth + delta, 1);
    setCalYear(d.getFullYear());
    setCalMonth(d.getMonth());
  }

  function stepDay(delta) {
    const d = new Date(`${date}T12:00:00`);
    d.setDate(d.getDate() + delta);
    onChangeDate(formatDateKey(d));
  }

  const allSlots = useMemo(() => {
    const extra = [...new Set(dayLogs.map((l) => l.meal_slot))].filter((s) => !MEAL_SLOTS.includes(s));
    return [...MEAL_SLOTS, ...extra];
  }, [dayLogs]);

  // Nutrition Reports aggregation
  const reportData = useMemo(() => {
    const ref = new Date(`${date}T12:00:00`);
    const daysBack = reportPeriod === 'daily' ? 0 : reportPeriod === 'weekly' ? 6 : reportPeriod === 'monthly' ? 29 : 364;
    const start = new Date(ref);
    start.setDate(start.getDate() - daysBack);
    const startStr = formatDateKey(start);

    const prevEnd = new Date(start);
    prevEnd.setDate(prevEnd.getDate() - 1);
    const prevStart = new Date(prevEnd);
    prevStart.setDate(prevStart.getDate() - daysBack);
    const prevStartStr = formatDateKey(prevStart);
    const prevEndStr = formatDateKey(prevEnd);

    const inWindow = workspace.foodLogs.filter((l) => (l.log_date || l.date) >= startStr && (l.log_date || l.date) <= date);
    const prevWindow = workspace.foodLogs.filter((l) => (l.log_date || l.date) >= prevStartStr && (l.log_date || l.date) <= prevEndStr);

    const activeDays = new Set(inWindow.map((l) => l.log_date || l.date));
    const summary = summarizeLogsNutrition(inWindow);
    const prevSummary = summarizeLogsNutrition(prevWindow);

    const freq = {};
    const mealContrib = {};
    let savedMealUses = 0;
    for (const l of inWindow) {
      freq[l.food_name] = (freq[l.food_name] || 0) + 1;
      mealContrib[l.meal_slot] = (mealContrib[l.meal_slot] || 0) + Number(l.nutrition_snapshot?.kcal || 0);
      if (l.source_type === 'saved_meal' || l.saved_meal_id) savedMealUses += 1;
    }

    const topFoods = Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, 6);
    const avgKcal = activeDays.size && summary.totals.kcal != null ? Math.round(summary.totals.kcal / activeDays.size) : null;
    const avgProtein = activeDays.size && summary.totals.protein_g != null ? (summary.totals.protein_g / activeDays.size).toFixed(1) : null;

    // Office vs Home days pattern in window
    let officeMeals = 0;
    let homeMeals = 0;
    const workDays = workspace.profile?.office_config?.working_days || [];
    const dowNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    for (const l of inWindow) {
      const dow = dowNames[new Date(`${l.log_date || l.date}T12:00:00`).getDay()];
      if (workDays.includes(dow)) officeMeals += 1;
      else homeMeals += 1;
    }

    return {
      startStr,
      activeDaysCount: activeDays.size,
      totalDaysCount: daysBack + 1,
      summary,
      prevSummary,
      topFoods,
      mealContrib,
      uniqueFoodsCount: Object.keys(freq).length,
      avgKcal,
      avgProtein,
      savedMealUses,
      officeMeals,
      homeMeals
    };
  }, [workspace.foodLogs, workspace.profile, date, reportPeriod]);

  const combinedCatalogue = useMemo(
    () => [...workspace.customFoods, ...workspace.catalogue],
    [workspace.customFoods, workspace.catalogue]
  );

  const smMatches = useMemo(() => searchFoods(smFoodQuery, workspace.catalogue, workspace.customFoods, 'All', 6), [smFoodQuery, workspace]);
  const recMatches = useMemo(() => searchFoods(recIngQuery, workspace.catalogue, workspace.customFoods, 'All', 6), [recIngQuery, workspace]);

  function saveCurrentDayAsSavedMeal(slot) {
    const slotItems = dayLogs.filter((l) => l.meal_slot === slot);
    if (!slotItems.length) return;
    onSaveSavedMeal({
      id: crypto.randomUUID(),
      name: `${slot} combo (${date})`,
      default_slot: slot,
      items: slotItems.map((l) => ({
        foodName: l.food_name,
        quantity: l.quantity,
        unit: l.unit,
        gramsEquivalent: l.grams_equivalent || 100,
        nutritionPer100g: l.nutrition_snapshot && l.grams_equivalent
          ? Object.fromEntries(
              Object.entries(l.nutrition_snapshot).map(([k, v]) => [k, v == null ? null : (v * 100) / l.grams_equivalent])
            )
          : {}
      }))
    });
  }

  return (
    <div>
      <div className="tabs">
        {[
          ['diary', 'Daily Diary & Calendar'],
          ['saved', `Saved Meals (${workspace.savedMeals.length})`],
          ['recipes', `Recipes (${workspace.recipes.length})`],
          ['custom', `Custom Foods (${workspace.customFoods.length})`],
          ['reports', 'Nutrition Reports']
        ].map(([id, label]) => (
          <button key={id} className={`tab-btn ${subtab === id ? 'active' : ''}`} onClick={() => setSubtab(id)}>
            {label}
          </button>
        ))}
      </div>

      {subtab === 'diary' && (
        <>
          <article>
            <div className="cal-header">
              <button className="secondary compact" onClick={() => stepMonth(-1)}>←</button>
              <strong>
                {new Date(calYear, calMonth, 1).toLocaleString('en-US', { month: 'long', year: 'numeric' })}
              </strong>
              <div className="actions">
                <select
                  aria-label="Select year"
                  style={{ width: 'auto', margin: 0, padding: '6px 10px' }}
                  value={calYear}
                  onChange={(e) => setCalYear(Number(e.target.value))}
                >
                  {[2025, 2026, 2027, 2028].map((y) => (
                    <option key={y} value={y}>{y}</option>
                  ))}
                </select>
                <button className="secondary compact" onClick={() => stepMonth(1)}>→</button>
              </div>
            </div>
            <div className="cal-grid">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                <div key={d} className="cal-dow">{d}</div>
              ))}
              {calendarDays.map((c, idx) =>
                c ? (
                  <button
                    key={c.dateStr}
                    type="button"
                    className={`cal-day ${c.dateStr === date ? 'selected' : ''} ${c.dateStr === todayStr ? 'today' : ''}`}
                    onClick={() => onChangeDate(c.dateStr)}
                    title={`${c.dateStr}${c.count ? ` · ${c.count} logged` : ''}`}
                  >
                    <span>{c.day}</span>
                    {c.count > 0 && <span className="cal-heart" aria-label="has logs">♥</span>}
                  </button>
                ) : (
                  <div key={`empty-${idx}`} />
                )
              )}
            </div>
            <div className="actions" style={{ marginTop: 12, justifyContent: 'space-between' }}>
              <div className="actions">
                <button className="secondary compact" onClick={() => stepDay(-1)}>← Previous day</button>
                <button className="secondary compact" onClick={() => stepDay(1)}>Next day →</button>
              </div>
              <small>♥ indicates dates with food logs · unlogged days are never penalized</small>
            </div>
          </article>

          <article className="pink-card">
            <div className="actions" style={{ justifyContent: 'space-between' }}>
              <div>
                <h2 style={{ margin: 0 }}>{date} · {dayLogs.length} foods logged</h2>
                <p style={{ margin: '4px 0 0' }}>
                  {dayLogs.length
                    ? `Known totals: ${daySummary.totals.kcal != null ? Math.round(daySummary.totals.kcal) : '—'} kcal · ${daySummary.totals.protein_g ?? '—'} g protein · ${daySummary.totals.fibre_g ?? '—'} g fibre (${daySummary.overallCoverage})`
                    : 'Nothing recorded for this date yet — add actual meals anytime.'}
                </p>
              </div>
              <button onClick={() => onOpenLogModal('Breakfast')}>＋ Log food</button>
            </div>
            {balance && dayLogs.length > 0 && (
              <div className="sage-card card" style={{ padding: 12, marginTop: 10 }}>
                <strong>{balance.headline} {balance.score != null ? `· ${balance.score}/100` : ''}</strong>
                {balance.explanations.map((ex, i) => (
                  <p key={i} style={{ margin: '4px 0 0', fontSize: 13 }}>{ex}</p>
                ))}
              </div>
            )}
          </article>

          {allSlots.map((slot) => {
            const slotLogs = dayLogs.filter((l) => l.meal_slot === slot);
            return (
              <section key={slot}>
                <div className="actions" style={{ justifyContent: 'space-between' }}>
                  <h2>{slot}</h2>
                  <div className="actions">
                    {slotLogs.length > 0 && (
                      <button className="lavender compact" onClick={() => saveCurrentDayAsSavedMeal(slot)}>
                        ♡ Save {slot} as usual meal
                      </button>
                    )}
                    <button className="secondary compact" onClick={() => onOpenLogModal(slot)}>
                      ＋ Add {slot.toLowerCase()}
                    </button>
                  </div>
                </div>
                {slotLogs.map((l) => (
                  <article key={l.id}>
                    <div className="actions" style={{ justifyContent: 'space-between' }}>
                      <div>
                        <h3 style={{ margin: 0 }}>{l.food_name}</h3>
                        <small>
                          {l.quantity} {l.unit}
                          {l.grams_equivalent ? ` (${l.grams_equivalent} g, ${l.raw_or_cooked || 'cooked'})` : ''}
                          {' · '}
                          {l.coverage_status === 'unknown'
                            ? 'Nutrition unknown'
                            : `${l.nutrition_snapshot?.kcal != null ? Math.round(l.nutrition_snapshot.kcal) + ' kcal' : 'kcal ?'} · ${l.nutrition_snapshot?.protein_g != null ? l.nutrition_snapshot.protein_g + ' g protein' : 'protein ?'} (${l.coverage_status})`}
                        </small>
                        {(l.notes || l.brand_or_recipe_note) && (
                          <p style={{ margin: '4px 0 0', fontSize: 13 }}>
                            {[l.brand_or_recipe_note, l.notes].filter(Boolean).join(' · ')}
                          </p>
                        )}
                      </div>
                      <div className="actions">
                        <button className="secondary compact" onClick={() => onOpenLogModal(slot, l)}>Edit</button>
                        <button className="plain compact" onClick={() => onDeleteLog(l)}>Delete</button>
                      </div>
                    </div>
                  </article>
                ))}
              </section>
            );
          })}
        </>
      )}

      {subtab === 'saved' && (
        <>
          <article>
            <h2>Create a Saved Usual Meal ♡</h2>
            <div className="grid-2">
              <label>
                Meal name
                <input value={smName} onChange={(e) => setSmName(e.target.value)} placeholder="e.g. My usual lunch" />
              </label>
              <label>
                Default slot
                <select value={smSlot} onChange={(e) => setSmSlot(e.target.value)}>
                  {MEAL_SLOTS.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </label>
            </div>
            <div className="grid-2">
              <label>
                Search food to add
                <input value={smFoodQuery} onChange={(e) => setSmFoodQuery(e.target.value)} placeholder="Brown rice, Rajma…" />
              </label>
              <label>
                Grams for item
                <input type="number" min="1" value={smGrams} onChange={(e) => setSmGrams(e.target.value)} />
              </label>
            </div>
            <div className="chips">
              {smMatches.map((f) => (
                <button
                  key={f.slug || f.id || f.name}
                  type="button"
                  className="chip"
                  onClick={() =>
                    setSmItems((prev) => [
                      ...prev,
                      {
                        foodName: f.name,
                        quantity: Number(smGrams) || 100,
                        unit: 'g',
                        gramsEquivalent: Number(smGrams) || 100,
                        nutritionPer100g: f
                      }
                    ])
                  }
                >
                  ＋ {f.name}
                </button>
              ))}
            </div>
            {smItems.length > 0 && (
              <div className="pink-card card" style={{ padding: 12 }}>
                {smItems.map((it, idx) => (
                  <div key={idx} className="actions" style={{ justifyContent: 'space-between' }}>
                    <span>{it.foodName} · {it.gramsEquivalent} g</span>
                    <button type="button" className="plain compact" onClick={() => setSmItems((l) => l.filter((_, i) => i !== idx))}>Remove</button>
                  </div>
                ))}
              </div>
            )}
            <button
              type="button"
              disabled={!smName.trim() || !smItems.length}
              onClick={() => {
                onSaveSavedMeal({ id: crypto.randomUUID(), name: smName.trim(), default_slot: smSlot, items: smItems });
                setSmName('');
                setSmItems([]);
              }}
            >
              Save meal combo
            </button>
          </article>

          {workspace.savedMeals.map((sm) => {
            const estKcal = (sm.items || []).reduce((s, it) => s + ((it.nutritionPer100g?.kcal || 0) * (it.gramsEquivalent || 100)) / 100, 0);
            const estProt = (sm.items || []).reduce((s, it) => s + ((it.nutritionPer100g?.protein_g || 0) * (it.gramsEquivalent || 100)) / 100, 0);
            return (
              <article key={sm.id}>
                <small>{sm.default_slot}</small>
                <h3>{sm.name}</h3>
                <p>{(sm.items || []).map((i) => `${i.foodName} (${i.gramsEquivalent || i.quantity} g)`).join(' + ')}</p>
                <small>Estimated total: ~{Math.round(estKcal)} kcal · ~{estProt.toFixed(1)} g protein</small>
                <div className="actions" style={{ marginTop: 10 }}>
                  <button className="compact" onClick={() => onLogSavedMeal(sm, date)}>✓ Log to {date}</button>
                  <button className="secondary compact" onClick={() => onAddSavedMealToPlan(sm, date)}>Add to planner</button>
                  <button
                    className="lavender compact"
                    onClick={() => onSaveSavedMeal({ ...sm, id: crypto.randomUUID(), name: `${sm.name} (copy)` })}
                  >
                    Duplicate
                  </button>
                  <button className="plain compact" onClick={() => onDeleteSavedMeal(sm)}>Delete</button>
                </div>
              </article>
            );
          })}
        </>
      )}

      {subtab === 'recipes' && (
        <>
          <article>
            <h2>Create Homemade Recipe ♡</h2>
            <div className="grid-2">
              <label>
                Recipe name
                <input value={recName} onChange={(e) => setRecName(e.target.value)} placeholder="e.g. Green gram vegetable curry" />
              </label>
              <label>
                Servings
                <input type="number" min="1" step="0.5" value={recServings} onChange={(e) => setRecServings(e.target.value)} />
              </label>
            </div>
            <div className="grid-3">
              <label>
                Cooking time (mins)
                <input type="number" min="1" value={recCookTime} onChange={(e) => setRecCookTime(e.target.value)} />
              </label>
              <label>
                Total cooked yield (g, optional)
                <input type="number" min="1" value={recYieldG} onChange={(e) => setRecYieldG(e.target.value)} placeholder="e.g. 520" />
              </label>
              <label>
                Heat retention factor
                <input type="number" min="0.5" max="1" step="0.05" value={recRetention} onChange={(e) => setRecRetention(e.target.value)} />
              </label>
            </div>
            <div className="grid-2">
              <label>
                Add ingredient from catalogue
                <input value={recIngQuery} onChange={(e) => setRecIngQuery(e.target.value)} placeholder="Search ingredient…" />
              </label>
              <label>
                Ingredient weight (g)
                <input type="number" min="1" value={recIngWeight} onChange={(e) => setRecIngWeight(e.target.value)} />
              </label>
            </div>
            <div className="chips">
              {recMatches.map((f) => (
                <button
                  key={f.slug || f.id || f.name}
                  type="button"
                  className="chip"
                  onClick={() =>
                    setRecIngs((prev) => [
                      ...prev,
                      { name: f.name, foodId: f.id, weightG: Number(recIngWeight) || 100, nutritionPer100g: f }
                    ])
                  }
                >
                  ＋ {f.name}
                </button>
              ))}
            </div>
            {recIngs.length > 0 && (
              <div className="pink-card card" style={{ padding: 12 }}>
                {recIngs.map((ing, i) => (
                  <div key={i} className="actions" style={{ justifyContent: 'space-between' }}>
                    <span>{ing.name} · {ing.weightG} g</span>
                    <button type="button" className="plain compact" onClick={() => setRecIngs((l) => l.filter((_, idx) => idx !== i))}>Remove</button>
                  </div>
                ))}
              </div>
            )}
            <label>
              Preparation instructions
              <textarea value={recInstructions} onChange={(e) => setRecInstructions(e.target.value)} placeholder="Step-by-step cooking notes…" />
            </label>
            <button
              type="button"
              disabled={!recName.trim() || !recIngs.length}
              onClick={() => {
                const draft = {
                  id: crypto.randomUUID(),
                  name: recName.trim(),
                  servings: Number(recServings) || 1,
                  cooking_time_mins: Number(recCookTime) || 25,
                  cooked_yield_g: recYieldG ? Number(recYieldG) : null,
                  yield_retention_factor: Number(recRetention) || 1,
                  instructions: recInstructions.trim(),
                  ingredients: recIngs
                };
                const calc = computeRecipeNutrition(draft, combinedCatalogue);
                onSaveRecipe({
                  ...draft,
                  nutrition_per_serving: calc.perServing,
                  coverage_status: calc.coverageStatus
                });
                setRecName('');
                setRecIngs([]);
                setRecInstructions('');
              }}
            >
              Save recipe
            </button>
          </article>

          {workspace.recipes.map((r) => (
            <article key={r.id}>
              <h3>{r.name}</h3>
              <small>
                {r.servings} servings · {r.cooking_time_mins || 25} mins · Per serving (estimate, {r.coverage_status}):{' '}
                {r.nutrition_per_serving?.kcal != null ? `${Math.round(r.nutrition_per_serving.kcal)} kcal` : 'kcal ?'} ·{' '}
                {r.nutrition_per_serving?.protein_g != null ? `${r.nutrition_per_serving.protein_g} g protein` : 'protein ?'}
              </small>
              <p>{(r.ingredients || []).map((i) => `${i.name} (${i.weightG} g)`).join(', ')}</p>
              {r.instructions && <p style={{ whiteSpace: 'pre-wrap', fontSize: 13 }}>{r.instructions}</p>}
              <div className="actions">
                <button
                  className="compact"
                  onClick={() =>
                    onSaveSavedMeal({
                      id: crypto.randomUUID(),
                      name: r.name,
                      default_slot: 'Lunch',
                      items: [{ foodName: `${r.name} (Recipe)`, quantity: 1, unit: 'serving', gramsEquivalent: 100, nutritionPer100g: r.nutrition_per_serving }]
                    })
                  }
                >
                  ♡ Add to Saved Meals
                </button>
                <button
                  className="lavender compact"
                  onClick={() => onSaveRecipe({ ...r, id: crypto.randomUUID(), name: `${r.name} (copy)` })}
                >
                  Duplicate
                </button>
                <button className="plain compact" onClick={() => onDeleteRecipe(r)}>Delete</button>
              </div>
            </article>
          ))}
        </>
      )}

      {subtab === 'custom' && (
        <>
          <article>
            <h2>Create Custom Food (per 100 g) ♡</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!cf.name.trim()) return;
                onSaveCustomFood({
                  id: crypto.randomUUID(),
                  name: cf.name.trim(),
                  regional_names: cf.regional_names ? cf.regional_names.split(',').map((s) => s.trim()) : [],
                  category: 'Custom',
                  food_state: 'prepared',
                  ref_weight_g: 100,
                  kcal: cf.kcal === '' ? null : Number(cf.kcal),
                  protein_g: cf.protein_g === '' ? null : Number(cf.protein_g),
                  carbs_g: cf.carbs_g === '' ? null : Number(cf.carbs_g),
                  fat_g: cf.fat_g === '' ? null : Number(cf.fat_g),
                  fibre_g: cf.fibre_g === '' ? null : Number(cf.fibre_g),
                  allergens: cf.allergens ? cf.allergens.split(',').map((s) => s.trim()) : [],
                  source: 'User custom food',
                  verification_status: cf.kcal === '' ? 'incomplete' : 'estimated'
                });
                setCf({ name: '', regional_names: '', kcal: '', protein_g: '', carbs_g: '', fat_g: '', fibre_g: '', allergens: '' });
              }}
            >
              <div className="grid-2">
                <label>Food name<input required value={cf.name} onChange={(e) => setCf({ ...cf, name: e.target.value })} /></label>
                <label>Regional / alt names<input value={cf.regional_names} onChange={(e) => setCf({ ...cf, regional_names: e.target.value })} placeholder="comma separated" /></label>
              </div>
              <div className="grid-3">
                <label>Calories (kcal)<input type="number" step="any" min="0" value={cf.kcal} onChange={(e) => setCf({ ...cf, kcal: e.target.value })} placeholder="blank = unknown" /></label>
                <label>Protein (g)<input type="number" step="any" min="0" value={cf.protein_g} onChange={(e) => setCf({ ...cf, protein_g: e.target.value })} /></label>
                <label>Carbs (g)<input type="number" step="any" min="0" value={cf.carbs_g} onChange={(e) => setCf({ ...cf, carbs_g: e.target.value })} /></label>
                <label>Fat (g)<input type="number" step="any" min="0" value={cf.fat_g} onChange={(e) => setCf({ ...cf, fat_g: e.target.value })} /></label>
                <label>Fibre (g)<input type="number" step="any" min="0" value={cf.fibre_g} onChange={(e) => setCf({ ...cf, fibre_g: e.target.value })} /></label>
                <label>Allergens<input value={cf.allergens} onChange={(e) => setCf({ ...cf, allergens: e.target.value })} placeholder="e.g. peanuts, milk" /></label>
              </div>
              <button type="submit">Save custom food</button>
            </form>
          </article>
          {workspace.customFoods.map((f) => (
            <article key={f.id}>
              <div className="actions" style={{ justifyContent: 'space-between' }}>
                <div>
                  <strong>{f.name}</strong>
                  <br />
                  <small>
                    {f.kcal != null ? `${f.kcal} kcal` : 'kcal unknown'} · {f.protein_g != null ? `${f.protein_g} g protein` : 'protein unknown'} per 100 g
                  </small>
                </div>
                <button className="plain compact" onClick={() => onDeleteCustomFood(f)}>Delete</button>
              </div>
            </article>
          ))}
        </>
      )}

      {subtab === 'reports' && (
        <>
          <div className="tabs">
            {[
              ['daily', 'Daily'],
              ['weekly', '7 Days'],
              ['monthly', '30 Days'],
              ['yearly', '365 Days']
            ].map(([id, label]) => (
              <button key={id} className={`tab-btn ${reportPeriod === id ? 'active' : ''}`} onClick={() => setReportPeriod(id)}>
                {label}
              </button>
            ))}
          </div>

          <article className="hero">
            <small>{reportData.startStr} to {date} · {reportData.activeDaysCount} of {reportData.totalDaysCount} day(s) logged</small>
            <h2>Nutrition Summary & Trends ♡</h2>
            <p><small>Only days with logged entries are averaged — unlogged days are never counted as zero consumption.</small></p>
            <div className="metrics">
              <div><small>Avg kcal / logged day</small><strong>{reportData.avgKcal ?? '—'}</strong></div>
              <div><small>Avg protein / logged day</small><strong>{reportData.avgProtein ?? '—'} <em>g</em></strong></div>
              <div><small>Unique foods</small><strong>{reportData.uniqueFoodsCount}</strong></div>
              <div><small>Saved meal logs</small><strong>{reportData.savedMealUses}</strong></div>
            </div>
            {reportData.prevSummary.logCount > 0 && reportData.summary.totals.protein_g != null && reportData.prevSummary.totals.protein_g != null && (
              <p style={{ marginTop: 10 }}>
                <small>
                  Period comparison: total known protein is {reportData.summary.totals.protein_g} g vs{' '}
                  {reportData.prevSummary.totals.protein_g} g in the previous {reportData.totalDaysCount}-day window.
                </small>
              </p>
            )}
          </article>

          <article>
            <h3>Macros & Micronutrients (known recorded totals)</h3>
            <div className="grid-3">
              {NUTRIENT_KEYS.map((k) => {
                const meta = NUTRIENT_META[k];
                const val = reportData.summary.totals[k];
                const count = reportData.summary.knownCounts[k];
                return (
                  <div key={k} className="pink-card card" style={{ padding: 10, margin: 0 }}>
                    <small>{meta.label}</small>
                    <div style={{ fontWeight: 700, fontSize: 17 }}>
                      {val != null ? `${val} ${meta.unit}` : 'Unknown'}
                    </div>
                    <small>{count}/{reportData.summary.logCount} logs have data</small>
                  </div>
                );
              })}
            </div>
          </article>

          <div className="grid-2">
            <article>
              <h3>Frequently Consumed Foods</h3>
              {reportData.topFoods.length ? (
                reportData.topFoods.map(([name, count]) => (
                  <div key={name} className="actions" style={{ justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid #f7e6ec' }}>
                    <span>{name}</span>
                    <span className="badge">{count}×</span>
                  </div>
                ))
              ) : (
                <p>No foods logged in this window yet.</p>
              )}
            </article>
            <article>
              <h3>Meal-wise Calories & Routine Pattern</h3>
              {Object.entries(reportData.mealContrib).map(([slot, kcal]) => (
                <div key={slot} className="actions" style={{ justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid #f7e6ec' }}>
                  <span>{slot}</span>
                  <span>{Math.round(kcal)} kcal</span>
                </div>
              ))}
              <p style={{ marginTop: 12 }}>
                <small>Office days logs: {reportData.officeMeals} · Home days logs: {reportData.homeMeals}</small>
              </p>
            </article>
          </div>
        </>
      )}
    </div>
  );
}
