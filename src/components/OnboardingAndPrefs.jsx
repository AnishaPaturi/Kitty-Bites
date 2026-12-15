import React, { useEffect, useState } from 'react';
import { getNotificationSupport, requestNotificationPermission } from '../lib/notifications.js';
import { DEFAULT_PROFILE, fetchStorageStats } from '../lib/syncEngine.js';

function listToCsv(arr) {
  return Array.isArray(arr) ? arr.join(', ') : String(arr || '');
}

function csvToList(str) {
  return String(str || '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);
}

export default function OnboardingAndPrefs({
  isOnboarding = false,
  workspace,
  isCloud,
  onSaveProfile,
  onExportData,
  onSignOut,
  onResetPassword,
  onWipeAllData,
  onNotify
}) {
  const p = workspace.profile;
  const [name, setName] = useState(p.preferred_name || '');
  const [dietaryType, setDietaryType] = useState(p.dietary_type || 'vegetarian');
  const [cuisines, setCuisines] = useState(listToCsv(p.cuisines));
  const [liked, setLiked] = useState(listToCsv(p.liked_foods));
  const [disliked, setDisliked] = useState(listToCsv(p.disliked_foods));
  const [avoid, setAvoid] = useState(listToCsv(p.avoid_foods));
  const [allergies, setAllergies] = useState(listToCsv(p.allergies));
  const [ingredients, setIngredients] = useState(listToCsv(p.kitchen_ingredients));
  const [cookingMins, setCookingMins] = useState(String(p.cooking_time_mins || 30));
  const [goals, setGoals] = useState({
    kcal: p.goals?.kcal || '',
    protein: p.goals?.protein || '',
    fibre: p.goals?.fibre || '',
    water_ml: p.goals?.water_ml ?? 2000
  });
  const [mealSchedule, setMealSchedule] = useState(
    p.meal_schedule || { Breakfast: '08:30', Lunch: '13:00', Snack: '17:00', Dinner: '20:00' }
  );
  const [household, setHousehold] = useState(
    p.household_servings || { bowl_g: 180, cup_g: 180, tbsp_g: 15, tsp_g: 5 }
  );
  const [officePrefs, setOfficePrefs] = useState(p.office_config || DEFAULT_PROFILE.office_config);
  const [wellness, setWellness] = useState(p.wellness_settings || DEFAULT_PROFILE.wellness_settings);
  const [storageStats, setStorageStats] = useState(null);
  const [notifInfo, setNotifInfo] = useState(() => getNotificationSupport());

  useEffect(() => {
    if (!isOnboarding) {
      fetchStorageStats(workspace).then(setStorageStats).catch(() => {});
    }
  }, [isOnboarding, workspace]);

  function applySouthIndianPreset() {
    setDietaryType('vegetarian');
    setCuisines('South Indian vegetarian');
    setLiked('Red bobbarlu, Peanuts, Rajma, Pesarattu, Brown rice, Sprouts, Nalla senagalu, Green gram');
    setAvoid('White rice, Maida, Wheat, Milk');
    setIngredients('Brown rice, Red bobbarlu, Rajma, Green gram, Nalla senagalu, Peanuts');
    onNotify?.('Loaded optional South Indian vegetarian preset — feel free to edit anything!');
  }

  function handleSubmit(e) {
    e.preventDefault();
    onSaveProfile({
      ...p,
      preferred_name: name.trim(),
      onboarded: true,
      dietary_type: dietaryType,
      cuisines: csvToList(cuisines),
      liked_foods: csvToList(liked),
      disliked_foods: csvToList(disliked),
      avoid_foods: csvToList(avoid),
      allergies: csvToList(allergies),
      kitchen_ingredients: csvToList(ingredients),
      cooking_time_mins: Number(cookingMins) || 30,
      goals: {
        ...p.goals,
        kcal: goals.kcal === '' ? '' : Number(goals.kcal),
        protein: goals.protein === '' ? '' : Number(goals.protein),
        fibre: goals.fibre === '' ? '' : Number(goals.fibre),
        water_ml: goals.water_ml === '' ? '' : Number(goals.water_ml)
      },
      meal_schedule: mealSchedule,
      household_servings: {
        bowl_g: Number(household.bowl_g) || 180,
        cup_g: Number(household.cup_g) || 180,
        tbsp_g: Number(household.tbsp_g) || 15,
        tsp_g: Number(household.tsp_g) || 5
      },
      office_config: officePrefs,
      wellness_settings: wellness
    });
  }

  const formBody = (
    <form onSubmit={handleSubmit}>
      <div className="actions" style={{ justifyContent: 'space-between' }}>
        <small>All preferences are editable anytime and never enforced as medical rules.</small>
        <button type="button" className="lavender compact" onClick={applySouthIndianPreset}>
          ✦ Load South Indian Vegetarian Preset
        </button>
      </div>

      <div className="grid-2">
        <label>Preferred name<input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Anisha" /></label>
        <label>
          Dietary type
          <select value={dietaryType} onChange={(e) => setDietaryType(e.target.value)}>
            <option value="vegetarian">Vegetarian</option>
            <option value="vegan">Vegan</option>
            <option value="eggetarian">Eggetarian</option>
            <option value="pescatarian">Pescatarian</option>
            <option value="flexible">Flexible / All foods</option>
          </select>
        </label>
      </div>

      <label>Preferred cuisines (comma separated)<input value={cuisines} onChange={(e) => setCuisines(e.target.value)} /></label>
      <label>Favorite foods (comma separated)<textarea value={liked} onChange={(e) => setLiked(e.target.value)} /></label>

      <div className="grid-2">
        <label>
          Food allergies — highest priority (comma separated)
          <textarea value={allergies} onChange={(e) => setAllergies(e.target.value)} placeholder="e.g. tree nuts, sesame" />
        </label>
        <label>
          Disliked foods (comma separated)
          <textarea value={disliked} onChange={(e) => setDisliked(e.target.value)} placeholder="Foods you prefer to skip" />
        </label>
      </div>

      <label>
        Foods to exclude/avoid in meal plans (editable)
        <textarea value={avoid} onChange={(e) => setAvoid(e.target.value)} />
      </label>

      <label>
        Available kitchen ingredients (comma separated)
        <textarea value={ingredients} onChange={(e) => setIngredients(e.target.value)} />
      </label>

      <h3>Optional Nutrition & Hydration Goals</h3>
      <div className="grid-3">
        <label>Calories (kcal, optional)<input type="number" min="0" value={goals.kcal} onChange={(e) => setGoals({ ...goals, kcal: e.target.value })} placeholder="No forced limit" /></label>
        <label>Protein (g, optional)<input type="number" min="0" value={goals.protein} onChange={(e) => setGoals({ ...goals, protein: e.target.value })} /></label>
        <label>Fibre (g, optional)<input type="number" min="0" value={goals.fibre} onChange={(e) => setGoals({ ...goals, fibre: e.target.value })} /></label>
        <label>Water (ml, optional)<input type="number" min="0" value={goals.water_ml} onChange={(e) => setGoals({ ...goals, water_ml: e.target.value })} /></label>
        <label>Cooking time (mins)<input type="number" min="5" value={cookingMins} onChange={(e) => setCookingMins(e.target.value)} /></label>
      </div>

      <h3>Meal Timings & Household Serving Defaults</h3>
      <div className="grid-3">
        {['Breakfast', 'Lunch', 'Snack', 'Dinner'].map((s) => (
          <label key={s}>
            {s} time
            <input type="time" value={mealSchedule[s] || '12:00'} onChange={(e) => setMealSchedule({ ...mealSchedule, [s]: e.target.value })} />
          </label>
        ))}
        <label>Default bowl (g)<input type="number" min="20" value={household.bowl_g} onChange={(e) => setHousehold({ ...household, bowl_g: e.target.value })} /></label>
        <label>Default cup (g)<input type="number" min="20" value={household.cup_g} onChange={(e) => setHousehold({ ...household, cup_g: e.target.value })} /></label>
        <label>Default tbsp (g)<input type="number" min="2" value={household.tbsp_g} onChange={(e) => setHousehold({ ...household, tbsp_g: e.target.value })} /></label>
      </div>

      <h3>Office & Lunchbox Setup</h3>
      <div className="grid-2">
        <label>
          Office lunch preference
          <input value={officePrefs.lunch_prefs || ''} onChange={(e) => setOfficePrefs({ ...officePrefs, lunch_prefs: e.target.value })} />
        </label>
        <label>
          Preferred office snacks
          <input
            value={listToCsv(officePrefs.office_snacks)}
            onChange={(e) => setOfficePrefs({ ...officePrefs, office_snacks: csvToList(e.target.value) })}
          />
        </label>
      </div>
      <div className="actions">
        <label className="inline-check">
          <input type="checkbox" checked={officePrefs.fridge_available !== false} onChange={(e) => setOfficePrefs({ ...officePrefs, fridge_available: e.target.checked })} />
          Fridge at office
        </label>
        <label className="inline-check">
          <input type="checkbox" checked={officePrefs.reheat_available !== false} onChange={(e) => setOfficePrefs({ ...officePrefs, reheat_available: e.target.checked })} />
          Reheating at office
        </label>
      </div>

      <button type="submit">{isOnboarding ? 'Save preferences & enter my kitchen ♡' : 'Save preferences ♡'}</button>
    </form>
  );

  if (isOnboarding) {
    return (
      <main className="auth onboarding">
        <img src="/kitty.svg" alt="Kitty Bites mascot" />
        <h1>Let's set up your kitchen ♡</h1>
        <p>Personalize your diet, favorites, allergies, and office routine.</p>
        <article>{formBody}</article>
        <button className="plain" onClick={onSignOut}>Back to login</button>
      </main>
    );
  }

  const usedMb = storageStats ? (storageStats.estimated_user_bytes / (1024 * 1024)).toFixed(3) : '0.000';
  const pctLimit = storageStats ? Math.min(100, (storageStats.estimated_user_bytes / storageStats.supabase_free_db_limit_bytes) * 100) : 0;

  return (
    <div>
      <article>{formBody}</article>

      <article>
        <h2>Wellness Modules & Reminders ♡</h2>
        <div className="grid-2">
          <label className="inline-check">
            <input
              type="checkbox"
              checked={wellness.enable_weight !== false}
              onChange={(e) => setWellness({ ...wellness, enable_weight: e.target.checked })}
            />
            Enable optional Weight & BMI tracking
          </label>
          <label className="inline-check">
            <input
              type="checkbox"
              checked={wellness.enable_meal_scoring !== false}
              onChange={(e) => setWellness({ ...wellness, enable_meal_scoring: e.target.checked })}
            />
            Enable gentle explainable meal balance check
          </label>
          <label className="inline-check">
            <input
              type="checkbox"
              checked={Boolean(wellness.ai_consent)}
              onChange={(e) => setWellness({ ...wellness, ai_consent: e.target.checked })}
            />
            Consent to send food descriptions / compressed photos to Cloud AI
          </label>
          <label className="inline-check">
            <input
              type="checkbox"
              checked={Boolean(wellness.hide_widget_nutrition)}
              onChange={(e) => setWellness({ ...wellness, hide_widget_nutrition: e.target.checked })}
            />
            Hide nutrition numbers on home-screen widgets (privacy mode)
          </label>
        </div>

        <div className="grid-3" style={{ marginTop: 8 }}>
          <label>Quiet hours start<input type="time" value={wellness.quiet_hours?.start || '22:30'} onChange={(e) => setWellness({ ...wellness, quiet_hours: { ...(wellness.quiet_hours || {}), start: e.target.value } })} /></label>
          <label>Quiet hours end<input type="time" value={wellness.quiet_hours?.end || '07:00'} onChange={(e) => setWellness({ ...wellness, quiet_hours: { ...(wellness.quiet_hours || {}), end: e.target.value } })} /></label>
          <label>Timezone<input value={wellness.timezone || 'Asia/Kolkata'} onChange={(e) => setWellness({ ...wellness, timezone: e.target.value })} /></label>
        </div>

        <div className="actions">
          {['meals', 'water', 'sleep', 'habits'].map((rk) => (
            <label key={rk} className="inline-check">
              <input
                type="checkbox"
                checked={Boolean(wellness.reminders?.[rk])}
                onChange={(e) =>
                  setWellness({ ...wellness, reminders: { ...(wellness.reminders || {}), [rk]: e.target.checked } })
                }
              />
              {rk} reminder
            </label>
          ))}
        </div>

        <div className="actions" style={{ marginTop: 8 }}>
          <button
            type="button"
            className="secondary compact"
            onClick={async () => {
              const perm = await requestNotificationPermission();
              setNotifInfo(getNotificationSupport());
              onNotify?.(`Notification permission: ${perm}`);
            }}
          >
            🔔 Enable browser notifications ({notifInfo.permission})
          </button>
          <button
            type="button"
            className="compact"
            onClick={() => onSaveProfile({ ...p, wellness_settings: wellness })}
          >
            Save wellness & reminder settings
          </button>
        </div>
      </article>

      <article>
        <h2>Storage Efficiency & Privacy Monitor ♡</h2>
        {storageStats ? (
          <>
            <p>
              Estimated account footprint: <strong>{usedMb} MB</strong> of 500 MB Supabase Free-tier database limit ({pctLimit.toFixed(4)}%).
            </p>
            <progress max={100} value={pctLimit} />
            <small>
              Food logs: {storageStats.food_logs_count} · Plans: {storageStats.meal_plans_count} · Recipes: {storageStats.recipes_count} ·
              Saved meals: {storageStats.saved_meals_count} · Wellness records: {storageStats.wellness_records_count} ·
              Assistant history (auto-capped at 60): {storageStats.assistant_messages_count}
            </small>
            {pctLimit > 70 && (
              <p className="notice">Warning: approaching database storage threshold — consider archiving old assistant logs or exporting unused recipes.</p>
            )}
          </>
        ) : (
          <p>Calculating storage stats…</p>
        )}
      </article>

      <article>
        <h2>Install Kitty Bites on Your Phone or Computer ♡</h2>
        <ul>
          <li><strong>iPhone / iPad (Safari):</strong> Tap the <strong>Share</strong> icon → <strong>Add to Home Screen</strong> → Open from your Home Screen.</li>
          <li><strong>Android (Chrome):</strong> Tap the <strong>⋮ menu</strong> → <strong>Install app</strong> / <strong>Add to Home Screen</strong>.</li>
          <li><strong>Desktop (Chrome / Edge):</strong> Click the <strong>Install</strong> icon in the address bar.</li>
        </ul>
      </article>

      <article>
        <h2>Account, Data Export & Deletion</h2>
        <p><small>Nutrition references use USDA FoodData Central, IFCT/NIN references, and clearly labeled estimates. Unknown nutrients stay unknown.</small></p>
        <div className="actions">
          <button className="secondary" onClick={onExportData}>Export all data (JSON)</button>
          {isCloud && <button className="lavender" onClick={onResetPassword}>Send password reset email</button>}
          <button onClick={onSignOut}>{isCloud ? 'Sign out' : 'Return to login preview'}</button>
          <button
            className="plain"
            onClick={() => {
              if (confirm('Delete all your personal food logs, wellness records, and preferences? This cannot be undone.')) {
                onWipeAllData();
              }
            }}
          >
            Delete my data
          </button>
        </div>
      </article>
    </div>
  );
}
