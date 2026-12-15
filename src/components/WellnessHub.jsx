import React, { useMemo, useState } from 'react';
import { calculateAdultBmi, summarizeLogsNutrition } from '../lib/nutrition.js';
import { WEARABLE_PROVIDERS, parseWearableExport } from '../lib/wearables.js';

const EXERCISE_CATEGORIES = ['Walking', 'Running', 'Cycling', 'Yoga', 'Strength training', 'Stretching', 'Custom'];
const MET_ESTIMATES = { Walking: 3.5, Running: 8.0, Cycling: 6.0, Yoga: 2.8, 'Strength training': 4.5, Stretching: 2.3, Custom: 4.0 };

export default function WellnessHub({
  date,
  workspace,
  onSaveRecord,
  onDeleteRecord,
  onUpdateProfile,
  onNotify
}) {
  const [tab, setTab] = useState('water'); // water | exercise | sleep | habits | weight | coaching | devices
  const profile = workspace.profile;
  const weightEnabled = profile?.wellness_settings?.enable_weight !== false;

  // Water state
  const [waterBev, setWaterBev] = useState('Water');
  const [waterMl, setWaterMl] = useState('250');

  // Exercise state
  const [exCat, setExCat] = useState('Walking');
  const [exTitle, setExTitle] = useState('');
  const [exMins, setExMins] = useState('30');
  const [exIntensity, setExIntensity] = useState('moderate');
  const [exNotes, setExNotes] = useState('');

  // Sleep state
  const [bedtime, setBedtime] = useState('23:00');
  const [wakeTime, setWakeTime] = useState('07:00');
  const [isNap, setIsNap] = useState(false);
  const [sleepNotes, setSleepNotes] = useState('');

  // Habit state
  const [habitName, setHabitName] = useState('');
  const [habitSchedule, setHabitSchedule] = useState('daily');

  // Weight state
  const [weightKg, setWeightKg] = useState('');
  const [weightNotes, setWeightNotes] = useState('');

  // Coaching state
  const [coachSlot, setCoachSlot] = useState('');
  const [coachNote, setCoachNote] = useState('');
  const [coachConsent, setCoachConsent] = useState(false);

  // Wearable import state
  const [importProvider, setImportProvider] = useState('apple_health_import');

  const todayWater = useMemo(
    () => workspace.waterLogs.filter((w) => w.log_date === date),
    [workspace.waterLogs, date]
  );
  const waterTotalMl = todayWater.reduce((s, w) => s + Number(w.amount_ml || 0), 0);
  const waterGoalMl = Number(profile?.goals?.water_ml || 0);

  const todayExercises = useMemo(
    () => workspace.exerciseLogs.filter((e) => e.log_date === date),
    [workspace.exerciseLogs, date]
  );
  const weeklyExerciseMins = useMemo(() => {
    const cutoff = new Date(`${date}T12:00:00`);
    cutoff.setDate(cutoff.getDate() - 6);
    const cutoffStr = `${cutoff.getFullYear()}-${String(cutoff.getMonth() + 1).padStart(2, '0')}-${String(cutoff.getDate()).padStart(2, '0')}`;
    return workspace.exerciseLogs
      .filter((e) => e.log_date >= cutoffStr && e.log_date <= date)
      .reduce((s, e) => s + Number(e.duration_mins || 0), 0);
  }, [workspace.exerciseLogs, date]);

  const weeklySleepAvgHours = useMemo(() => {
    const cutoff = new Date(`${date}T12:00:00`);
    cutoff.setDate(cutoff.getDate() - 6);
    const cutoffStr = `${cutoff.getFullYear()}-${String(cutoff.getMonth() + 1).padStart(2, '0')}-${String(cutoff.getDate()).padStart(2, '0')}`;
    const list = workspace.sleepLogs.filter((s) => s.sleep_date >= cutoffStr && s.sleep_date <= date && !s.is_nap);
    if (!list.length) return null;
    const avgMins = list.reduce((s, x) => s + Number(x.duration_mins || 0), 0) / list.length;
    return (avgMins / 60).toFixed(1);
  }, [workspace.sleepLogs, date]);

  const latestWeight = workspace.weightLogs[0] || null;
  const bmiInfo = useMemo(
    () => (latestWeight ? calculateAdultBmi(latestWeight.weight_kg, profile?.wellness_settings?.height_cm) : null),
    [latestWeight, profile?.wellness_settings?.height_cm]
  );

  function logWater(ml, label = null, bev = 'Water') {
    const amount = Number(ml);
    if (!(amount > 0)) return;
    onSaveRecord('water_logs', 'waterLogs', {
      id: crypto.randomUUID(),
      log_date: date,
      logged_at: new Date().toISOString(),
      beverage: bev,
      amount_ml: amount,
      serving_label: label || `${amount} ml`,
      version: 1
    });
  }

  function logExercise(e) {
    e.preventDefault();
    const mins = Number(exMins);
    if (!(mins > 0)) return;
    const met = (MET_ESTIMATES[exCat] || 4) * (exIntensity === 'vigorous' ? 1.25 : exIntensity === 'light' ? 0.75 : 1);
    const refKg = Number(latestWeight?.weight_kg || 60);
    const estKcal = Math.round((met * 3.5 * refKg / 200) * mins);
    onSaveRecord('exercise_logs', 'exerciseLogs', {
      id: crypto.randomUUID(),
      log_date: date,
      logged_at: new Date().toISOString(),
      category: exCat,
      title: exTitle.trim() || exCat,
      duration_mins: mins,
      intensity: exIntensity,
      estimated_kcal: estKcal,
      source: 'manual',
      notes: exNotes.trim() || null,
      version: 1
    });
    setExTitle('');
    setExNotes('');
  }

  function logSleep(e) {
    e.preventDefault();
    const [bh, bm] = bedtime.split(':').map(Number);
    const [wh, wm] = wakeTime.split(':').map(Number);
    let mins = (wh * 60 + wm) - (bh * 60 + bm);
    if (mins <= 0) mins += 24 * 60;
    onSaveRecord('sleep_logs', 'sleepLogs', {
      id: crypto.randomUUID(),
      sleep_date: date,
      duration_mins: mins,
      is_nap: isNap,
      quality_notes: sleepNotes.trim() || `${bedtime} → ${wakeTime}`,
      source: 'manual',
      version: 1
    });
    setSleepNotes('');
  }

  async function handleWearableFile(file) {
    if (!file) return;
    const text = await file.text();
    const parsed = parseWearableExport(text, importProvider);
    if (parsed.errors.length) {
      onNotify?.(parsed.errors[0]);
      return;
    }
    const existingExIds = new Set(workspace.exerciseLogs.map((x) => x.external_id).filter(Boolean));
    const existingSlIds = new Set(workspace.sleepLogs.map((x) => x.external_id).filter(Boolean));

    let added = 0;
    for (const ex of parsed.exercises) {
      if (existingExIds.has(ex.external_id)) continue;
      await onSaveRecord('exercise_logs', 'exerciseLogs', { ...ex, version: 1 });
      added += 1;
    }
    for (const sl of parsed.sleeps) {
      if (existingSlIds.has(sl.external_id)) continue;
      await onSaveRecord('sleep_logs', 'sleepLogs', { ...sl, version: 1 });
      added += 1;
    }
    await onSaveRecord(
      'connected_devices',
      'connectedDevices',
      {
        id: workspace.connectedDevices.find((d) => d.provider === importProvider)?.id || crypto.randomUUID(),
        provider: importProvider,
        status: 'import_only',
        consent_scopes: ['workouts', 'sleep'],
        last_synced_at: new Date().toISOString(),
        metadata: { lastFileName: file.name }
      },
      'user_id,provider'
    );
    onNotify?.(`Imported ${added} new record(s) from ${file.name} (duplicates skipped automatically).`);
  }

  return (
    <div>
      <div className="tabs">
        {[
          ['water', '💧 Water'],
          ['exercise', '🏃 Exercise'],
          ['sleep', '🌙 Sleep'],
          ['habits', '✨ Habits'],
          ...(weightEnabled ? [['weight', '⚖ Weight & BMI']] : []),
          ['coaching', '🩺 Coaching'],
          ['devices', '⌚ Devices']
        ].map(([id, label]) => (
          <button key={id} className={`tab-btn ${tab === id ? 'active' : ''}`} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'water' && (
        <>
          <article className="hero">
            <small>HYDRATION ON {date}</small>
            <h2>{waterTotalMl} ml logged ♡</h2>
            {waterGoalMl > 0 && (
              <>
                <progress max={waterGoalMl} value={waterTotalMl} />
                <small>Optional goal: {waterGoalMl} ml (you can edit or clear this anytime)</small>
              </>
            )}
            <div className="actions" style={{ marginTop: 12 }}>
              <button className="compact" onClick={() => logWater(250, '1 glass (250 ml)')}>＋ 250 ml glass</button>
              <button className="compact secondary" onClick={() => logWater(500, '1 bottle (500 ml)')}>＋ 500 ml bottle</button>
              <button className="compact lavender" onClick={() => logWater(200, '1 cup herbal tea / water', 'Herbal tea')}>＋ 200 ml tea</button>
            </div>
          </article>

          <article>
            <h3>Custom beverage & amount</h3>
            <div className="grid-2">
              <label>Beverage<input value={waterBev} onChange={(e) => setWaterBev(e.target.value)} /></label>
              <label>Quantity (ml)<input type="number" min="10" value={waterMl} onChange={(e) => setWaterMl(e.target.value)} /></label>
            </div>
            <button onClick={() => logWater(waterMl, `${waterMl} ml`, waterBev)}>Add hydration entry</button>
            <div style={{ marginTop: 14 }}>
              {todayWater.map((w) => (
                <div key={w.id} className="actions" style={{ justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid #f7e6ec' }}>
                  <span>{w.beverage} · {w.amount_ml} ml</span>
                  <button className="plain compact" onClick={() => onDeleteRecord('water_logs', 'waterLogs', w)}>Delete</button>
                </div>
              ))}
            </div>
          </article>
        </>
      )}

      {tab === 'exercise' && (
        <>
          <article className="pink-card">
            <small>WEEKLY MOVEMENT SUMMARY</small>
            <h2>{weeklyExerciseMins} active mins in last 7 days ♡</h2>
            <p><small>Energy expenditure estimates are approximate and never subtracted from your food allowances or used to prescribe compensatory exercise.</small></p>
          </article>
          <article>
            <h3>Log Workout or Movement</h3>
            <form onSubmit={logExercise}>
              <div className="grid-2">
                <label>
                  Category
                  <select value={exCat} onChange={(e) => setExCat(e.target.value)}>
                    {EXERCISE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </label>
                <label>
                  Activity title (optional)
                  <input value={exTitle} onChange={(e) => setExTitle(e.target.value)} placeholder="e.g. Evening park walk" />
                </label>
                <label>
                  Duration (minutes)
                  <input type="number" min="1" required value={exMins} onChange={(e) => setExMins(e.target.value)} />
                </label>
                <label>
                  Intensity
                  <select value={exIntensity} onChange={(e) => setExIntensity(e.target.value)}>
                    <option value="light">Light</option>
                    <option value="moderate">Moderate</option>
                    <option value="vigorous">Vigorous</option>
                  </select>
                </label>
              </div>
              <label>Notes (optional)<input value={exNotes} onChange={(e) => setExNotes(e.target.value)} /></label>
              <div className="actions">
                <button type="submit">Log activity ♡</button>
                <button
                  type="button"
                  className="secondary"
                  onClick={() =>
                    onSaveRecord('workout_templates', 'workoutTemplates', {
                      id: crypto.randomUUID(),
                      name: exTitle.trim() || `${exCat} (${exMins}m)`,
                      category: exCat,
                      duration_mins: Number(exMins) || 30,
                      intensity: exIntensity
                    })
                  }
                >
                  Save as workout template
                </button>
              </div>
            </form>

            {workspace.workoutTemplates.length > 0 && (
              <div style={{ marginTop: 12 }}>
                <small>Saved templates (1-tap log):</small>
                <div className="chips" style={{ marginTop: 6 }}>
                  {workspace.workoutTemplates.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      className="chip"
                      onClick={() =>
                        onSaveRecord('exercise_logs', 'exerciseLogs', {
                          id: crypto.randomUUID(),
                          log_date: date,
                          logged_at: new Date().toISOString(),
                          category: t.category,
                          title: t.name,
                          duration_mins: t.duration_mins,
                          intensity: t.intensity,
                          estimated_kcal: null,
                          source: 'template',
                          version: 1
                        })
                      }
                    >
                      ＋ {t.name} ({t.duration_mins}m)
                    </button>
                  ))}
                </div>
              </div>
            )}
          </article>

          {todayExercises.map((ex) => (
            <article key={ex.id}>
              <div className="actions" style={{ justifyContent: 'space-between' }}>
                <div>
                  <strong>{ex.title}</strong> ({ex.category})
                  <br />
                  <small>
                    {ex.duration_mins} mins · {ex.intensity}
                    {ex.estimated_kcal ? ` · ~${ex.estimated_kcal} kcal (estimated expenditure)` : ''}
                    {ex.source !== 'manual' ? ` · ${ex.source}` : ''}
                  </small>
                </div>
                <button className="plain compact" onClick={() => onDeleteRecord('exercise_logs', 'exerciseLogs', ex)}>Delete</button>
              </div>
            </article>
          ))}
        </>
      )}

      {tab === 'sleep' && (
        <>
          <article className="lavender card">
            <small>SLEEP SUMMARY</small>
            <h2>{weeklySleepAvgHours ? `${weeklySleepAvgHours} hrs avg (last 7 nights)` : 'No sleep logged this week'}</h2>
            <p><small>Manual sleep tracking supports personal reflection and cannot diagnose sleep disorders.</small></p>
          </article>
          <article>
            <form onSubmit={logSleep}>
              <div className="grid-2">
                <label>Bedtime<input type="time" value={bedtime} onChange={(e) => setBedtime(e.target.value)} /></label>
                <label>Wake time<input type="time" value={wakeTime} onChange={(e) => setWakeTime(e.target.value)} /></label>
              </div>
              <label className="inline-check">
                <input type="checkbox" checked={isNap} onChange={(e) => setIsNap(e.target.checked)} />
                This is a daytime nap
              </label>
              <label>Sleep quality notes<input value={sleepNotes} onChange={(e) => setSleepNotes(e.target.value)} placeholder="e.g. rested well" /></label>
              <button type="submit">Log sleep ♡</button>
            </form>
          </article>
          {workspace.sleepLogs.slice(0, 14).map((s) => (
            <article key={s.id}>
              <div className="actions" style={{ justifyContent: 'space-between' }}>
                <div>
                  <strong>{s.sleep_date} · {(s.duration_mins / 60).toFixed(1)} hrs</strong> {s.is_nap && <span className="badge">Nap</span>}
                  <br />
                  <small>{s.quality_notes || 'Logged'}</small>
                </div>
                <button className="plain compact" onClick={() => onDeleteRecord('sleep_logs', 'sleepLogs', s)}>Delete</button>
              </div>
            </article>
          ))}
        </>
      )}

      {tab === 'habits' && (
        <>
          <article>
            <h2>Create Gentle Habit ♡</h2>
            <div className="grid-2">
              <label>Habit name<input value={habitName} onChange={(e) => setHabitName(e.target.value)} placeholder="e.g. Eat a handful of sprouts" /></label>
              <label>
                Schedule
                <select value={habitSchedule} onChange={(e) => setHabitSchedule(e.target.value)}>
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                </select>
              </label>
            </div>
            <button
              disabled={!habitName.trim()}
              onClick={() => {
                onSaveRecord('habits', 'habits', {
                  id: crypto.randomUUID(),
                  name: habitName.trim(),
                  schedule_type: habitSchedule,
                  target_days: [0, 1, 2, 3, 4, 5, 6],
                  status: 'active',
                  version: 1
                });
                setHabitName('');
              }}
            >
              Add habit
            </button>
          </article>

          {workspace.habits.filter((h) => h.status !== 'archived').map((h) => {
            const completions = workspace.habitCompletions.filter((c) => c.habit_id === h.id);
            const doneToday = completions.some((c) => c.completed_date === date);
            return (
              <article key={h.id}>
                <div className="actions" style={{ justifyContent: 'space-between' }}>
                  <div>
                    <strong>{h.name}</strong> <span className="badge">{h.schedule_type}</span> {h.status === 'paused' && <span className="badge warn">Paused</span>}
                    <br />
                    <small>{completions.length} gentle check-in(s) recorded · missed days are never penalized</small>
                  </div>
                  <div className="actions">
                    <button
                      className={`compact ${doneToday ? 'sage' : ''}`}
                      onClick={() => {
                        if (doneToday) {
                          const existing = completions.find((c) => c.completed_date === date);
                          if (existing) onDeleteRecord('habit_completions', 'habitCompletions', existing, true);
                        } else {
                          onSaveRecord('habit_completions', 'habitCompletions', {
                            id: crypto.randomUUID(),
                            habit_id: h.id,
                            completed_date: date
                          }, 'user_id,habit_id,completed_date');
                        }
                      }}
                    >
                      {doneToday ? '✓ Done' : 'Check off'}
                    </button>
                    <button
                      className="secondary compact"
                      onClick={() =>
                        onSaveRecord('habits', 'habits', { ...h, status: h.status === 'paused' ? 'active' : 'paused' })
                      }
                    >
                      {h.status === 'paused' ? 'Resume' : 'Pause'}
                    </button>
                    <button
                      className="plain compact"
                      onClick={() => onSaveRecord('habits', 'habits', { ...h, status: 'archived' })}
                    >
                      Archive
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </>
      )}

      {tab === 'weight' && weightEnabled && (
        <>
          <article className="pink-card">
            <div className="actions" style={{ justifyContent: 'space-between' }}>
              <div>
                <small>OPTIONAL WEIGHT & BMI</small>
                <h2>{latestWeight ? `${latestWeight.weight_kg} kg` : 'No weight entries yet'}</h2>
              </div>
              <button className="plain compact" onClick={() => onUpdateProfile({ ...profile, wellness_settings: { ...(profile.wellness_settings || {}), enable_weight: false } })}>
                Hide weight tracking
              </button>
            </div>
            {bmiInfo && (
              <div className="sage-card card" style={{ padding: 12 }}>
                <strong>Adult BMI reference: {bmiInfo.bmi} ({bmiInfo.referenceBand})</strong>
                <p style={{ margin: '4px 0 0', fontSize: 13 }}>{bmiInfo.disclaimer}</p>
              </div>
            )}
          </article>
          <article>
            <div className="grid-2">
              <label>
                Height (cm, optional for BMI)
                <input
                  type="number"
                  min="90"
                  max="250"
                  defaultValue={profile?.wellness_settings?.height_cm || ''}
                  onBlur={(e) =>
                    onUpdateProfile({
                      ...profile,
                      wellness_settings: {
                        ...(profile.wellness_settings || {}),
                        height_cm: e.target.value ? Number(e.target.value) : null
                      }
                    })
                  }
                />
              </label>
              <label>
                Weight on {date} (kg)
                <input type="number" step="0.1" min="20" max="400" value={weightKg} onChange={(e) => setWeightKg(e.target.value)} />
              </label>
            </div>
            <label>Notes (optional)<input value={weightNotes} onChange={(e) => setWeightNotes(e.target.value)} /></label>
            <button
              disabled={!(Number(weightKg) > 0)}
              onClick={() => {
                onSaveRecord('weight_logs', 'weightLogs', {
                  id: crypto.randomUUID(),
                  log_date: date,
                  weight_kg: Number(weightKg),
                  notes: weightNotes.trim() || null,
                  version: 1
                });
                setWeightKg('');
                setWeightNotes('');
              }}
            >
              Save weight log
            </button>
            <div style={{ marginTop: 14 }}>
              {workspace.weightLogs.slice(0, 10).map((w) => (
                <div key={w.id} className="actions" style={{ justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid #f7e6ec' }}>
                  <span>{w.log_date} · {w.weight_kg} kg {w.notes ? `(${w.notes})` : ''}</span>
                  <button className="plain compact" onClick={() => onDeleteRecord('weight_logs', 'weightLogs', w)}>Delete</button>
                </div>
              ))}
            </div>
          </article>
        </>
      )}

      {tab === 'coaching' && (
        <>
          <article>
            <h2>Human Nutrition Coaching ♡</h2>
            {workspace.coachingProfiles.length === 0 ? (
              <div className="pink-card card" style={{ padding: 14 }}>
                <strong>No verified nutritionists are currently connected</strong>
                <p style={{ margin: '4px 0 0' }}>
                  Kitty Bites never fabricates coach profiles, credentials, or appointments. You can submit an appointment request below to
                  queue interest when a verified coach joins.
                </p>
              </div>
            ) : (
              workspace.coachingProfiles.map((c) => (
                <div key={c.id} className="sage-card card" style={{ padding: 14 }}>
                  <strong>{c.display_name}</strong> <span className="badge sage">Verified</span>
                  <p>{c.credentials_summary}</p>
                </div>
              ))
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const summary = coachConsent ? summarizeLogsNutrition(workspace.foodLogs.slice(0, 30)) : null;
                onSaveRecord('coaching_requests', 'coachingRequests', {
                  id: crypto.randomUUID(),
                  preferred_slot: coachSlot,
                  goals_note: coachNote,
                  shared_summary_consent: coachConsent,
                  shared_summary_snapshot: summary,
                  status: 'requested',
                  messages: []
                });
                setCoachNote('');
                onNotify?.('Consultation request saved.');
              }}
            >
              <label>Preferred appointment window<input value={coachSlot} onChange={(e) => setCoachSlot(e.target.value)} placeholder="e.g. Saturday morning IST" /></label>
              <label>Nutrition questions / goals<textarea required value={coachNote} onChange={(e) => setCoachNote(e.target.value)} /></label>
              <label className="inline-check">
                <input type="checkbox" checked={coachConsent} onChange={(e) => setCoachConsent(e.target.checked)} />
                Share a compact summary of my recent food logs with my coach upon review
              </label>
              <button type="submit">Submit consultation request</button>
            </form>
          </article>

          {workspace.coachingRequests.map((cr) => (
            <article key={cr.id}>
              <small>{cr.status} · {cr.preferred_slot || 'Flexible'}</small>
              <p>{cr.goals_note}</p>
            </article>
          ))}
        </>
      )}

      {tab === 'devices' && (
        <>
          <article>
            <h2>Wearable & Health Platform Integrations ♡</h2>
            <p><small>
              Browser PWAs cannot access native Apple HealthKit or Android Health Connect directly. Import authorized XML/JSON/CSV exports safely
              with automatic duplicate prevention, or use manual logging anytime.
            </small></p>
            <div className="grid-2">
              {WEARABLE_PROVIDERS.map((wp) => {
                const state = workspace.connectedDevices.find((d) => d.provider === wp.id);
                return (
                  <div key={wp.id} className="card" style={{ margin: 0 }}>
                    <div className="actions" style={{ justifyContent: 'space-between' }}>
                      <strong>{wp.name}</strong>
                      <span className={`badge ${state?.status === 'import_only' || state?.status === 'connected' ? 'sage' : ''}`}>
                        {state?.status || (wp.supportsDirectBrowser ? 'Ready for import' : 'Needs server OAuth')}
                      </span>
                    </div>
                    <p style={{ fontSize: 13 }}>{wp.description}</p>
                    {state && (
                      <button
                        className="plain compact"
                        onClick={() => onDeleteRecord('connected_devices', 'connectedDevices', state, true)}
                      >
                        Disconnect
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </article>

          <article>
            <h3>Import Authorized Health Export (Apple Health XML / Health Connect JSON / CSV)</h3>
            <label>
              Source platform
              <select value={importProvider} onChange={(e) => setImportProvider(e.target.value)}>
                <option value="apple_health_import">Apple Health (XML / CSV)</option>
                <option value="health_connect_import">Android Health Connect (JSON / CSV)</option>
                <option value="samsung_health">Samsung Health (CSV / JSON)</option>
              </select>
            </label>
            <input type="file" accept=".xml,.json,.csv,.txt" onChange={(e) => handleWearableFile(e.target.files?.[0])} />
          </article>
        </>
      )}
    </div>
  );
}
