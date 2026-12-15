import React, { useEffect, useMemo, useState } from 'react';
import { FOOD_CATEGORIES, searchFoods } from '../data/foodCatalogue.js';
import { preparePhotoBatch } from '../lib/imageTools.js';
import { callKittyCloudAI, parseNaturalLanguageFoods } from '../lib/kittyBrain.js';
import { PORTION_UNITS, resolveGrams, scaleNutrition } from '../lib/nutrition.js';
import { MEAL_SLOTS } from '../lib/plannerEngine.js';
import { isWebSpeechSupported, startSpeechRecognition, startTemporaryAudioRecorder } from '../lib/voiceLogger.js';

export default function FoodLogModal({
  modal,
  date,
  profile,
  catalogue,
  customFoods,
  recipes,
  accessToken,
  supabaseUrl,
  onClose,
  onSaveLogs,
  onSavePlanItem,
  onNotify
}) {
  const isPlanMode = Boolean(modal?.plan);
  const editingLog = modal?.id ? modal : null;

  const [tab, setTab] = useState('manual'); // manual | nl | photo | voice
  const [slot, setSlot] = useState(modal?.slot || 'Breakfast');
  const [customSlot, setCustomSlot] = useState('');
  const [logDate, setLogDate] = useState(modal?.log_date || date);
  const [logTime, setLogTime] = useState(() => {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  });

  // Search & selection
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [category, setCategory] = useState('All');
  const [selectedFood, setSelectedFood] = useState(null);
  const [manualText, setManualText] = useState(editingLog?.food_name || '');
  const [isArbitrary, setIsArbitrary] = useState(Boolean(editingLog && editingLog.food_source === 'manual'));

  // Portion & details
  const [quantity, setQuantity] = useState(String(editingLog?.quantity || 1));
  const [unit, setUnit] = useState(editingLog?.unit || 'bowl');
  const [approxGrams, setApproxGrams] = useState(
    editingLog?.grams_equivalent ? String(editingLog.grams_equivalent) : ''
  );
  const [rawOrCooked, setRawOrCooked] = useState(editingLog?.raw_or_cooked || 'cooked');
  const [notes, setNotes] = useState(editingLog?.notes || '');
  const [brandNote, setBrandNote] = useState(editingLog?.brand_or_recipe_note || '');
  const [pendingBasket, setPendingBasket] = useState([]); // multiple foods in a single meal

  // NL / Photo / Voice
  const [nlInput, setNlInput] = useState('');
  const [nlProposals, setNlProposals] = useState([]);
  const [photoBatch, setPhotoBatch] = useState([]);
  const [photoNote, setPhotoNote] = useState('');
  const [photoStatus, setPhotoStatus] = useState('');
  const [voiceLang, setVoiceLang] = useState('en-IN');
  const [recording, setRecording] = useState(false);
  const [voiceTranscript, setVoiceTranscript] = useState('');
  const [voiceStopFn, setVoiceStopFn] = useState(null);
  const [audioRecorder, setAudioRecorder] = useState(null);
  const [busyAi, setBusyAi] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(searchTerm), 150);
    return () => clearTimeout(t);
  }, [searchTerm]);

  const recipeFoods = useMemo(
    () =>
      recipes.map((r) => ({
        id: r.id,
        name: `${r.name} (Recipe)`,
        category: 'Recipes',
        food_state: 'prepared',
        ref_weight_g: 100,
        household_servings: [{ unit: 'bowl', label: '1 recipe serving', grams: 100 }],
        ...(r.nutrition_per_serving || {}),
        _source: 'recipe'
      })),
    [recipes]
  );

  const searchResults = useMemo(
    () => searchFoods(debouncedQuery, [...recipeFoods, ...catalogue], customFoods, category, 24),
    [debouncedQuery, recipeFoods, catalogue, customFoods, category]
  );

  useEffect(() => {
    if (editingLog) {
      const match = [...recipeFoods, ...customFoods, ...catalogue].find(
        (f) => f.name.toLowerCase() === (editingLog.food_name || '').toLowerCase()
      );
      if (match) setSelectedFood(match);
    } else if (!selectedFood && searchResults.length) {
      setSelectedFood(searchResults[0]);
      const firstUnit = searchResults[0].household_servings?.[0]?.unit || 'g';
      setUnit(firstUnit);
      setQuantity(firstUnit === 'g' ? '100' : '1');
    }
  }, [editingLog, searchResults, selectedFood, recipeFoods, customFoods, catalogue]);

  const effectiveSlot = slot === '__custom' ? (customSlot.trim() || 'Snack') : slot;

  const portionEval = useMemo(() => {
    if (isArbitrary) {
      const g = Number(approxGrams);
      return {
        grams: g > 0 ? g : null,
        isApproximate: true,
        needsWeightPrompt: !(g > 0),
        explanation: g > 0 ? `${g} g entered` : 'Optional: enter approximate weight or save with unknown nutrition'
      };
    }
    return resolveGrams(selectedFood, quantity, unit, profile.household_servings, approxGrams);
  }, [isArbitrary, selectedFood, quantity, unit, profile.household_servings, approxGrams]);

  const previewNutrition = useMemo(() => {
    if (isArbitrary || !selectedFood) return { snapshot: {}, coverageStatus: 'unknown' };
    return scaleNutrition(selectedFood, portionEval.grams);
  }, [isArbitrary, selectedFood, portionEval.grams]);

  function selectCatalogueFood(f) {
    setIsArbitrary(false);
    setSelectedFood(f);
    setManualText('');
    const defUnit = f.household_servings?.[0]?.unit || 'g';
    setUnit(defUnit);
    setQuantity(defUnit === 'g' ? '100' : '1');
    setRawOrCooked(f.food_state || 'cooked');
    setApproxGrams('');
  }

  function buildCurrentLogObject() {
    const qtyNum = Number(quantity);
    if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
      onNotify?.('Enter a positive quantity.');
      return null;
    }
    const foodName = isArbitrary ? manualText.trim() : selectedFood?.name;
    if (!foodName) {
      onNotify?.('Choose a food or type what you ate.');
      return null;
    }

    // Check if arbitrary text actually has components we can propose via NL parser!
    if (isArbitrary && !editingLog && /\b(with|and)\b/i.test(foodName) && !pendingBasket.length) {
      // Still allow direct arbitrary save, or user can click "Interpret components"
    }

    return {
      id: editingLog?.id || crypto.randomUUID(),
      log_date: logDate,
      meal_slot: effectiveSlot,
      logged_at: new Date(`${logDate}T${logTime || '12:00'}:00`).toISOString(),
      food_source: isArbitrary ? 'manual' : selectedFood?._source || 'catalogue',
      catalogue_food_id: !isArbitrary && selectedFood?._source === 'catalogue' ? selectedFood.id || null : null,
      custom_food_id: !isArbitrary && selectedFood?._source === 'custom' ? selectedFood.id || null : null,
      recipe_id: !isArbitrary && selectedFood?._source === 'recipe' ? selectedFood.id || null : null,
      food_name: foodName,
      quantity: qtyNum,
      unit: isArbitrary && approxGrams ? unit : unit,
      grams_equivalent: portionEval.grams,
      raw_or_cooked: rawOrCooked,
      notes: notes.trim() || null,
      brand_or_recipe_note: brandNote.trim() || null,
      nutrition_snapshot: previewNutrition.snapshot,
      coverage_status: previewNutrition.coverageStatus,
      source_type: 'manual',
      version: editingLog?.version || 1
    };
  }

  function addCurrentToBasket() {
    const item = buildCurrentLogObject();
    if (!item) return;
    setPendingBasket((prev) => [...prev, { ...item, id: crypto.randomUUID() }]);
    setManualText('');
    setNotes('');
    onNotify?.(`Added ${item.food_name} to this meal.`);
  }

  async function handleSaveManual(e) {
    e.preventDefault();
    if (isPlanMode) {
      if (!selectedFood) return;
      await onSavePlanItem?.({
        slot: effectiveSlot,
        item: {
          name: selectedFood.name,
          quantity: Number(quantity) || 1,
          unit,
          grams: portionEval.grams || 100
        }
      });
      onClose();
      return;
    }

    const current = buildCurrentLogObject();
    if (!current && !pendingBasket.length) return;
    const toSave = pendingBasket.length ? (current ? [...pendingBasket, current] : pendingBasket) : [current];
    await onSaveLogs(toSave);
    onClose();
  }

  async function runInterpretNl(textToParse) {
    const txt = (textToParse ?? nlInput).trim();
    if (!txt) return;

    // Always compute instant deterministic parse; upgrade with Cloud AI if consented & online
    const localItems = parseNaturalLanguageFoods(txt, {
      catalogue,
      customFoods,
      defaultSlot: effectiveSlot,
      householdDefaults: profile.household_servings
    });
    setNlProposals(localItems);

    if (profile?.wellness_settings?.ai_consent && navigator.onLine && accessToken) {
      setBusyAi(true);
      try {
        const res = await callKittyCloudAI({
          mode: 'parse_food',
          payload: { text: txt, date: logDate, defaultSlot: effectiveSlot },
          accessToken,
          supabaseUrl
        });
        const aiItems = res?.result?.items;
        if (Array.isArray(aiItems) && aiItems.length) {
          const mapped = aiItems.map((it, idx) => {
            const match = searchFoods(it.name, catalogue, customFoods, 'All', 1)[0];
            const grams = Number(it.estimated_grams) || match?.household_servings?.[0]?.grams || 100;
            const scaled = match
              ? scaleNutrition(match, grams)
              : {
                  snapshot: {
                    kcal: it.estimated_kcal ?? null,
                    protein_g: it.estimated_protein_g ?? null
                  },
                  coverageStatus: it.estimated_kcal != null ? 'estimated' : 'unknown'
                };
            return {
              id: `ai-${idx}-${Date.now()}`,
              meal_slot: it.meal_slot || effectiveSlot,
              food_name: match ? match.name : it.name,
              food_source: match ? match._source || 'catalogue' : 'ai_estimate',
              matchedFood: match || null,
              quantity: Number(it.quantity) || 1,
              unit: it.unit || 'g',
              grams_equivalent: grams,
              needsClarification: Boolean(it.needs_clarification),
              clarificationReason: it.clarification_question || (match ? null : 'AI estimate — verify portion before saving'),
              nutrition_snapshot: scaled.snapshot,
              coverage_status: scaled.coverageStatus
            };
          });
          setNlProposals(mapped);
        }
      } catch {
        // Silent fallback to already-computed localItems
      } finally {
        setBusyAi(false);
      }
    }
  }

  async function handlePhotosSelected(files) {
    setPhotoStatus('Compressing selected image(s)…');
    const batch = await preparePhotoBatch(files);
    setPhotoBatch(batch);

    if (!profile?.wellness_settings?.ai_consent) {
      setPhotoStatus('AI image recognition consent is off (enable in Preferences to send compressed photos to AI, or add items manually below).');
      return;
    }
    if (!navigator.onLine || !accessToken) {
      setPhotoStatus('Photo recognition requires an internet connection and signed-in session. You can add detected foods manually.');
      return;
    }

    const firstValid = batch.find((b) => !b.error && b.base64 && !b.isDuplicate);
    if (!firstValid) {
      setPhotoStatus('No new valid images to analyze.');
      return;
    }

    setBusyAi(true);
    setPhotoStatus('Analyzing meal photograph (ephemeral — photo is discarded after recognition)…');
    try {
      const res = await callKittyCloudAI({
        mode: 'analyze_photo',
        payload: { imageBase64: firstValid.base64, mimeType: firstValid.mimeType, note: photoNote },
        accessToken,
        supabaseUrl
      });
      const detected = res?.result?.detected_items || [];
      const proposals = detected.map((d, idx) => {
        const match = searchFoods(d.name, catalogue, customFoods, 'All', 1)[0];
        const grams = Number(d.estimated_grams) || 100;
        const scaled = match
          ? scaleNutrition({ ...match, verification_status: 'estimated' }, grams)
          : {
              snapshot: { kcal: d.estimated_kcal ?? null, protein_g: d.estimated_protein_g ?? null },
              coverageStatus: 'estimated'
            };
        return {
          id: `photo-${idx}-${Date.now()}`,
          meal_slot: effectiveSlot,
          food_name: match ? match.name : d.name,
          food_source: match ? match._source || 'catalogue' : 'ai_estimate',
          quantity: Number(d.estimated_quantity) || 1,
          unit: d.unit || 'g',
          grams_equivalent: grams,
          needsClarification: true,
          clarificationReason: d.uncertainties || 'Photo estimate (hidden oil/exact weights vary)',
          nutrition_snapshot: scaled.snapshot,
          coverage_status: scaled.coverageStatus
        };
      });
      setNlProposals(proposals);
      setPhotoStatus(
        proposals.length
          ? `${res?.result?.confidence_note || 'Detected items below'} — review & edit before saving. Image was discarded.`
          : 'No clear food items detected. Add foods manually below.'
      );
    } catch (err) {
      setPhotoStatus(`Photo AI unavailable (${err.message}). Add foods manually below.`);
    } finally {
      setBusyAi(false);
    }
  }

  function toggleVoiceCapture() {
    if (recording) {
      voiceStopFn?.();
      if (audioRecorder) {
        audioRecorder.stop().then(async (audio) => {
          if (profile?.wellness_settings?.ai_consent && navigator.onLine && accessToken) {
            setBusyAi(true);
            try {
              const res = await callKittyCloudAI({
                mode: 'transcribe_audio',
                payload: { audioBase64: audio.base64, mimeType: audio.mimeType },
                accessToken,
                supabaseUrl
              });
              if (res?.result?.transcript) setVoiceTranscript(res.result.transcript);
            } catch (e) {
              onNotify?.(e.message);
            } finally {
              setBusyAi(false);
            }
          }
        }).catch((e) => onNotify?.(e.message));
        setAudioRecorder(null);
      }
      setRecording(false);
      return;
    }

    if (isWebSpeechSupported()) {
      setRecording(true);
      const stop = startSpeechRecognition({
        lang: voiceLang,
        onInterim: (t) => setVoiceTranscript(t),
        onFinal: (t) => setVoiceTranscript(t),
        onError: (msg) => {
          onNotify?.(msg);
          setRecording(false);
        },
        onEnd: () => setRecording(false)
      });
      setVoiceStopFn(() => stop);
    } else {
      startTemporaryAudioRecorder()
        .then((rec) => {
          setAudioRecorder(rec);
          setRecording(true);
        })
        .catch((err) => onNotify?.(err.message));
    }
  }

  async function confirmProposals() {
    if (!nlProposals.length) return;
    const logs = nlProposals.map((p) => ({
      id: crypto.randomUUID(),
      log_date: logDate,
      meal_slot: p.meal_slot || effectiveSlot,
      logged_at: new Date(`${logDate}T${logTime || '12:00'}:00`).toISOString(),
      food_source: p.food_source || 'manual',
      catalogue_food_id: p.matchedFood?._source === 'catalogue' ? p.matchedFood.id || null : null,
      food_name: p.food_name,
      quantity: Number(p.quantity) || 1,
      unit: p.unit || 'g',
      grams_equivalent: p.grams_equivalent ? Number(p.grams_equivalent) : null,
      raw_or_cooked: 'cooked',
      nutrition_snapshot: p.nutrition_snapshot || {},
      coverage_status: p.coverage_status || 'unknown',
      source_type: tab === 'photo' ? 'photo' : tab === 'voice' ? 'voice' : 'nl',
      version: 1
    }));
    await onSaveLogs(logs);
    onClose();
  }

  return (
    <div className="overlay" onClick={onClose}>
      <div className="dialog" role="dialog" aria-modal="true" aria-label="Log food" onClick={(e) => e.stopPropagation()}>
        <div className="sync-bar">
          <h2 style={{ margin: 0 }}>{isPlanMode ? 'Add to Meal Plan ♡' : editingLog ? 'Edit Food Entry ♡' : 'Log Food ♡'}</h2>
          <button type="button" className="plain compact" onClick={onClose}>✕</button>
        </div>

        {!isPlanMode && !editingLog && (
          <div className="tabs">
            {[
              ['manual', 'Manual / Search'],
              ['nl', 'Quick Text'],
              ['photo', 'Photo Snap'],
              ['voice', 'Voice']
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={`tab-btn ${tab === id ? 'active' : ''}`}
                onClick={() => setTab(id)}
              >
                {label}
              </button>
            ))}
          </div>
        )}

        <div className="grid-2">
          <label>
            Meal category
            <select value={slot} onChange={(e) => setSlot(e.target.value)}>
              {MEAL_SLOTS.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
              <option value="__custom">Custom meal slot…</option>
            </select>
          </label>
          {!isPlanMode && (
            <label>
              Date & time
              <div className="actions">
                <input type="date" value={logDate} onChange={(e) => setLogDate(e.target.value)} />
                <input type="time" value={logTime} onChange={(e) => setLogTime(e.target.value)} />
              </div>
            </label>
          )}
        </div>

        {slot === '__custom' && (
          <label>
            Custom meal category
            <input value={customSlot} onChange={(e) => setCustomSlot(e.target.value)} placeholder="e.g. Pre-workout, Midnight treat" />
          </label>
        )}

        {tab === 'manual' && (
          <form onSubmit={handleSaveManual}>
            <div className="actions" style={{ justifyContent: 'space-between' }}>
              <small>Search shared catalogue or enter ANY food you ate</small>
              <button
                type="button"
                className="secondary compact"
                onClick={() => {
                  setIsArbitrary((v) => !v);
                  if (!isArbitrary) setSelectedFood(null);
                }}
              >
                {isArbitrary ? 'Use food catalogue' : '＋ Enter unlisted / custom description'}
              </button>
            </div>

            {isArbitrary ? (
              <div className="pink-card card" style={{ padding: 14 }}>
                <label>
                  What did you eat?
                  <input
                    required={!pendingBasket.length}
                    value={manualText}
                    onChange={(e) => setManualText(e.target.value)}
                    placeholder="e.g. One medium chocolate brownie with chocolate sauce and colorful sprinkles"
                  />
                </label>
                <div className="actions">
                  <button
                    type="button"
                    className="lavender compact"
                    onClick={() => {
                      setNlInput(manualText);
                      setTab('nl');
                      runInterpretNl(manualText);
                    }}
                  >
                    ✦ Interpret food components & estimate nutrition
                  </button>
                </div>
                <small>All foods are welcome — desserts and restaurant meals save cleanly even if nutrition is unknown.</small>
              </div>
            ) : (
              <>
                <div className="grid-2">
                  <label>
                    Search foods (English or Telugu)
                    <input
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      placeholder="e.g. Pesarattu, Bobbarlu, Brownie…"
                    />
                  </label>
                  <label>
                    Category
                    <select value={category} onChange={(e) => setCategory(e.target.value)}>
                      <option value="All">All categories</option>
                      {FOOD_CATEGORIES.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </label>
                </div>

                <div style={{ display: 'grid', gap: 6, maxHeight: 170, overflowY: 'auto' }}>
                  {searchResults.map((f) => (
                    <button
                      key={f.slug || f.id || f.name}
                      type="button"
                      className={`food-result ${selectedFood?.name === f.name ? 'active' : ''}`}
                      onClick={() => selectCatalogueFood(f)}
                    >
                      <span style={{ textAlign: 'left' }}>
                        <strong>{f.name}</strong>
                        <br />
                        <small>
                          {f.category} · {f.food_state}
                          {f.regional_names?.length ? ` · ${f.regional_names[0]}` : ''}
                        </small>
                      </span>
                      <span className="badge">{f.kcal != null ? `${Math.round(f.kcal)} kcal/100g` : 'Unknown'}</span>
                    </button>
                  ))}
                  {!searchResults.length && (
                    <p>
                      No exact catalogue match.{' '}
                      <button
                        type="button"
                        className="plain compact"
                        onClick={() => {
                          setIsArbitrary(true);
                          setManualText(searchTerm);
                        }}
                      >
                        Log “{searchTerm}” as unlisted food →
                      </button>
                    </p>
                  )}
                </div>
              </>
            )}

            <div className="grid-3">
              <label>
                Quantity
                <input type="number" step="any" min="0.1" required value={quantity} onChange={(e) => setQuantity(e.target.value)} />
              </label>
              <label>
                Unit
                <select value={unit} onChange={(e) => setUnit(e.target.value)}>
                  {PORTION_UNITS.map((u) => (
                    <option key={u.id} value={u.id}>{u.label}</option>
                  ))}
                </select>
              </label>
              <label>
                State
                <select value={rawOrCooked} onChange={(e) => setRawOrCooked(e.target.value)}>
                  <option value="cooked">Cooked</option>
                  <option value="prepared">Prepared</option>
                  <option value="raw">Raw</option>
                </select>
              </label>
            </div>

            {portionEval.needsWeightPrompt && (
              <label>
                Approximate weight in grams (optional for unknown foods)
                <input
                  type="number"
                  min="1"
                  step="any"
                  value={approxGrams}
                  onChange={(e) => setApproxGrams(e.target.value)}
                  placeholder="e.g. 60"
                />
              </label>
            )}

            <div className="sage-card card" style={{ padding: 12 }}>
              <small>{portionEval.explanation}</small>
              <p style={{ margin: '4px 0 0' }}>
                {previewNutrition.coverageStatus === 'unknown'
                  ? 'Nutrition: Unknown (saved honestly without fabricating zeros)'
                  : `Preview (${portionEval.grams} g): ${Math.round(previewNutrition.snapshot.kcal ?? 0)} kcal · ${previewNutrition.snapshot.protein_g ?? '—'} g protein · ${previewNutrition.snapshot.fibre_g ?? '—'} g fibre (${previewNutrition.coverageStatus})`}
              </p>
            </div>

            {!isPlanMode && (
              <div className="grid-2">
                <label>
                  Notes (optional)
                  <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. less oil, homemade" />
                </label>
                <label>
                  Brand / recipe note (optional)
                  <input value={brandNote} onChange={(e) => setBrandNote(e.target.value)} placeholder="e.g. Cafe / Mom's recipe" />
                </label>
              </div>
            )}

            {pendingBasket.length > 0 && (
              <div className="pink-card card" style={{ padding: 12 }}>
                <small>Items queued for {effectiveSlot} ({pendingBasket.length}):</small>
                {pendingBasket.map((b) => (
                  <div key={b.id} className="actions" style={{ justifyContent: 'space-between' }}>
                    <span>{b.food_name} ({b.quantity} {b.unit})</span>
                    <button type="button" className="plain compact" onClick={() => setPendingBasket((p) => p.filter((x) => x.id !== b.id))}>Remove</button>
                  </div>
                ))}
              </div>
            )}

            <div className="actions">
              {!isPlanMode && !editingLog && (
                <button type="button" className="secondary" onClick={addCurrentToBasket}>
                  ＋ Add another food to this meal
                </button>
              )}
              <button type="submit">{isPlanMode ? 'Add to plan' : 'Save food log ♡'}</button>
            </div>
          </form>
        )}

        {tab === 'nl' && (
          <div>
            <label>
              Describe what you ate in plain English (supports multiple meals & Telugu dishes)
              <textarea
                value={nlInput}
                onChange={(e) => setNlInput(e.target.value)}
                placeholder="For breakfast I ate two pesarattu, for lunch one bowl of brown rice and rajma, and in the evening I had a brownie with sprinkles."
              />
            </label>
            <div className="actions">
              <button type="button" onClick={() => runInterpretNl()} disabled={busyAi}>
                {busyAi ? 'Interpreting…' : '✦ Parse foods'}
              </button>
            </div>
          </div>
        )}

        {tab === 'photo' && (
          <div>
            <p><small>Take a meal photo or select up to 8 photos. Compressed locally and discarded immediately after recognition.</small></p>
            <div className="actions">
              <label className="secondary" style={{ display: 'inline-block', padding: '10px 14px', borderRadius: 15, cursor: 'pointer' }}>
                📷 Camera / Upload photo(s)
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  multiple
                  style={{ display: 'none' }}
                  onChange={(e) => handlePhotosSelected(e.target.files)}
                />
              </label>
            </div>
            <label>
              Optional note (e.g. "brown rice with rajma and okra")
              <input value={photoNote} onChange={(e) => setPhotoNote(e.target.value)} />
            </label>
            {photoBatch.length > 0 && (
              <div className="actions">
                {photoBatch.map((p, idx) => (
                  <div key={idx} style={{ textAlign: 'center' }}>
                    {p.previewUrl && <img src={p.previewUrl} alt={p.name} className="photo-preview" />}
                    <br />
                    <small>{p.isDuplicate ? 'Duplicate skipped' : p.error ? p.error : `${Math.round((p.compressedBytes || 0) / 1024)} KB`}</small>
                  </div>
                ))}
              </div>
            )}
            {photoStatus && <p className="notice">{photoStatus}</p>}
          </div>
        )}

        {tab === 'voice' && (
          <div>
            <label>
              Speech language
              <select value={voiceLang} onChange={(e) => setVoiceLang(e.target.value)}>
                <option value="en-IN">English (India)</option>
                <option value="en-US">English (US)</option>
                <option value="te-IN">Telugu (తెలుగు)</option>
              </select>
            </label>
            <div className="actions">
              <button type="button" onClick={toggleVoiceCapture}>
                {recording ? '⏹ Stop recording' : '🎤 Start voice log'}
              </button>
              {recording && <span className="badge warn">Listening…</span>}
            </div>
            <label>
              Editable transcript (recordings are never permanently stored)
              <textarea
                value={voiceTranscript}
                onChange={(e) => setVoiceTranscript(e.target.value)}
                placeholder="I had two pesarattu for breakfast and one bowl of brown rice with bobbarlu for lunch."
              />
            </label>
            <button
              type="button"
              onClick={() => runInterpretNl(voiceTranscript)}
              disabled={!voiceTranscript.trim() || busyAi}
            >
              ✦ Interpret transcript
            </button>
          </div>
        )}

        {tab !== 'manual' && nlProposals.length > 0 && (
          <div style={{ marginTop: 14 }}>
            <h3>Confirm detected entries ({nlProposals.length})</h3>
            {nlProposals.map((p, idx) => (
              <div key={p.id} className="card" style={{ padding: 12 }}>
                <div className="grid-3">
                  <label>
                    Food
                    <input
                      value={p.food_name}
                      onChange={(e) =>
                        setNlProposals((list) => list.map((x, i) => (i === idx ? { ...x, food_name: e.target.value } : x)))
                      }
                    />
                  </label>
                  <label>
                    Qty & Unit
                    <div className="actions">
                      <input
                        type="number"
                        step="any"
                        min="0.1"
                        style={{ width: 70 }}
                        value={p.quantity}
                        onChange={(e) =>
                          setNlProposals((list) => list.map((x, i) => (i === idx ? { ...x, quantity: Number(e.target.value) } : x)))
                        }
                      />
                      <select
                        value={p.unit}
                        onChange={(e) =>
                          setNlProposals((list) => list.map((x, i) => (i === idx ? { ...x, unit: e.target.value } : x)))
                        }
                      >
                        {PORTION_UNITS.map((u) => (
                          <option key={u.id} value={u.id}>{u.id}</option>
                        ))}
                      </select>
                    </div>
                  </label>
                  <label>
                    Meal
                    <select
                      value={p.meal_slot}
                      onChange={(e) =>
                        setNlProposals((list) => list.map((x, i) => (i === idx ? { ...x, meal_slot: e.target.value } : x)))
                      }
                    >
                      {MEAL_SLOTS.map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="actions" style={{ justifyContent: 'space-between' }}>
                  <small>
                    {p.nutrition_snapshot?.kcal != null
                      ? `~${Math.round(p.nutrition_snapshot.kcal)} kcal · ${p.nutrition_snapshot.protein_g ?? '—'} g protein (${p.coverage_status})`
                      : 'Nutrition unknown'}
                    {p.clarificationReason ? ` · ${p.clarificationReason}` : ''}
                  </small>
                  <button
                    type="button"
                    className="plain compact"
                    onClick={() => setNlProposals((list) => list.filter((_, i) => i !== idx))}
                  >
                    Remove
                  </button>
                </div>
              </div>
            ))}
            <div className="actions">
              <button
                type="button"
                className="secondary"
                onClick={() =>
                  setNlProposals((list) => [
                    ...list,
                    {
                      id: `extra-${Date.now()}`,
                      meal_slot: effectiveSlot,
                      food_name: '',
                      food_source: 'manual',
                      quantity: 1,
                      unit: 'serving',
                      grams_equivalent: null,
                      nutrition_snapshot: {},
                      coverage_status: 'unknown'
                    }
                  ])
                }
              >
                ＋ Add missed food
              </button>
              <button type="button" onClick={confirmProposals}>
                ✓ Confirm & Save to Diary
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
