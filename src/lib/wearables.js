// Wearable & Health Platform Integration Helpers (Section 44).
// Clearly distinguishes official cloud API integrations (Fitbit, Garmin, Samsung Health)
// from native-only platform stores (Apple HealthKit, Android Health Connect) by providing
// authorized file import (Apple Health XML / Health Connect JSON / CSV) with duplicate prevention.

export const WEARABLE_PROVIDERS = [
  {
    id: 'fitbit',
    name: 'Fitbit Web API',
    mode: 'oauth_api',
    description: 'Official cloud OAuth2 API for steps, workouts, and sleep. Requires server-side Fitbit client credentials.',
    supportsDirectBrowser: false
  },
  {
    id: 'garmin',
    name: 'Garmin Health API',
    mode: 'oauth_api',
    description: 'Official Garmin developer partner API for activities and sleep summaries.',
    supportsDirectBrowser: false
  },
  {
    id: 'samsung_health',
    name: 'Samsung Health',
    mode: 'import_or_partner',
    description: 'Supports CSV export import from Samsung Health mobile app; partner SDK requires Android native approval.',
    supportsDirectBrowser: true
  },
  {
    id: 'apple_health_import',
    name: 'Apple Health (Authorized Export)',
    mode: 'file_import',
    description: 'Direct HealthKit access requires a native iOS app; export Health data (XML/CSV) in iPhone Health app and import here.',
    supportsDirectBrowser: true
  },
  {
    id: 'health_connect_import',
    name: 'Android Health Connect (Export / JSON)',
    mode: 'file_import',
    description: 'Direct Health Connect requires native Android; import exported JSON or CSV records safely with duplicate detection.',
    supportsDirectBrowser: true
  }
];

/**
 * Parse authorized JSON or CSV activity/sleep exports into normalized exercise_logs and sleep_logs
 * with deterministic external_id fingerprints to prevent duplicate imports.
 */
export function parseWearableExport(text, providerId) {
  const trimmed = String(text || '').trim();
  const exercises = [];
  const sleeps = [];
  if (!trimmed) return { exercises, sleeps, errors: ['Empty file.'] };

  // JSON format (e.g. Health Connect / structured export)
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      const list = Array.isArray(parsed) ? parsed : [...(parsed.exercises || []), ...(parsed.workouts || []), ...(parsed.sleep || [])];
      for (const row of list) {
        const dateStr = (row.date || row.startTime || row.log_date || '').slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) continue;
        if (row.type === 'sleep' || row.sleep_date || row.sleepMinutes || row.durationSleepMins) {
          const mins = Number(row.duration_mins || row.sleepMinutes || row.durationSleepMins || 0);
          if (mins > 0) {
            sleeps.push({
              id: crypto.randomUUID(),
              sleep_date: dateStr,
              duration_mins: Math.round(mins),
              is_nap: Boolean(row.is_nap),
              quality_notes: row.notes || `Imported from ${providerId}`,
              source: 'wearable',
              external_id: String(row.id || row.external_id || `${providerId}:sleep:${dateStr}:${mins}`)
            });
          }
        } else {
          const mins = Number(row.duration_mins || row.durationMinutes || row.minutes || 30);
          const title = row.title || row.activity || row.category || 'Wearable workout';
          exercises.push({
            id: crypto.randomUUID(),
            log_date: dateStr,
            category: normalizeExerciseCategory(row.category || title),
            title,
            duration_mins: Math.max(1, mins),
            intensity: row.intensity || 'moderate',
            estimated_kcal: row.estimated_kcal ?? row.calories ?? null,
            source: 'wearable',
            external_id: String(row.id || row.external_id || `${providerId}:ex:${dateStr}:${title}:${mins}`)
          });
        }
      }
      return { exercises, sleeps, errors: [] };
    } catch (e) {
      return { exercises, sleeps, errors: [`Invalid JSON export: ${e.message}`] };
    }
  }

  // XML snippet (Apple Health export.xml <Workout .../> or <Record HKCategoryTypeIdentifierSleepAnalysis .../>)
  if (trimmed.startsWith('<')) {
    const workoutMatches = trimmed.matchAll(/<Workout\b([^>]+)>/g);
    for (const m of workoutMatches) {
      const attrs = m[1];
      const act = attrs.match(/workoutActivityType="([^"]+)"/)?.[1] || 'Workout';
      const dur = Number(attrs.match(/duration="([^"]+)"/)?.[1] || 0);
      const start = (attrs.match(/startDate="([^"]+)"/)?.[1] || '').slice(0, 10);
      const kcal = Number(attrs.match(/totalEnergyBurned="([^"]+)"/)?.[1] || 0) || null;
      if (/^\d{4}-\d{2}-\d{2}$/.test(start) && dur > 0) {
        const cleanTitle = act.replace(/^HKWorkoutActivityType/, '');
        exercises.push({
          id: crypto.randomUUID(),
          log_date: start,
          category: normalizeExerciseCategory(cleanTitle),
          title: cleanTitle,
          duration_mins: Math.round(dur),
          intensity: 'moderate',
          estimated_kcal: kcal ? Math.round(kcal) : null,
          source: 'wearable',
          external_id: `${providerId}:hk:${start}:${cleanTitle}:${Math.round(dur)}`
        });
      }
    }
    return { exercises, sleeps, errors: exercises.length ? [] : ['No <Workout> elements found in XML.'] };
  }

  // Simple CSV: date,type,title,duration_mins,calories
  const lines = trimmed.split(/\r?\n/).filter(Boolean);
  for (let i = 0; i < lines.length; i += 1) {
    if (i === 0 && /date/i.test(lines[0])) continue;
    const cols = lines[i].split(',').map((c) => c.trim());
    const [dateStr, type, title, durRaw, kcalRaw] = cols;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr || '')) continue;
    const dur = Number(durRaw || 0);
    if (dur <= 0) continue;
    if (/sleep/i.test(type || '')) {
      sleeps.push({
        id: crypto.randomUUID(),
        sleep_date: dateStr,
        duration_mins: Math.round(dur),
        is_nap: false,
        quality_notes: `CSV import (${providerId})`,
        source: 'wearable',
        external_id: `${providerId}:csv:sleep:${dateStr}:${Math.round(dur)}`
      });
    } else {
      exercises.push({
        id: crypto.randomUUID(),
        log_date: dateStr,
        category: normalizeExerciseCategory(title || type),
        title: title || 'Imported activity',
        duration_mins: Math.round(dur),
        intensity: 'moderate',
        estimated_kcal: kcalRaw ? Number(kcalRaw) : null,
        source: 'wearable',
        external_id: `${providerId}:csv:ex:${dateStr}:${title}:${Math.round(dur)}`
      });
    }
  }
  return { exercises, sleeps, errors: [] };
}

function normalizeExerciseCategory(raw) {
  const l = String(raw || '').toLowerCase();
  if (l.includes('walk')) return 'Walking';
  if (l.includes('run') || l.includes('jog')) return 'Running';
  if (l.includes('cycl') || l.includes('bike')) return 'Cycling';
  if (l.includes('yoga')) return 'Yoga';
  if (l.includes('strength') || l.includes('weight')) return 'Strength training';
  if (l.includes('stretch')) return 'Stretching';
  return 'Custom';
}
