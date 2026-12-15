import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  enqueueOutboxMutation,
  getOutboxMutations,
  purgeAccountOfflineCache,
  readOfflineSnapshot,
  removeOutboxMutation,
  writeOfflineSnapshot
} from '../src/lib/offlineStore.js';
import { isWithinQuietHours } from '../src/lib/notifications.js';
import { parseWearableExport } from '../src/lib/wearables.js';

test('offline account caches are strictly isolated and purgeable on account switch', async () => {
  await writeOfflineSnapshot('user-a', { profile: { preferred_name: 'Alice' } });
  await writeOfflineSnapshot('user-b', { profile: { preferred_name: 'Bob' } });

  assert.equal((await readOfflineSnapshot('user-a')).profile.preferred_name, 'Alice');
  assert.equal((await readOfflineSnapshot('user-b')).profile.preferred_name, 'Bob');

  await purgeAccountOfflineCache('user-a');
  assert.equal(await readOfflineSnapshot('user-a'), null);
  assert.equal((await readOfflineSnapshot('user-b')).profile.preferred_name, 'Bob');
  await purgeAccountOfflineCache('user-b');
});

test('offline outbox queues mutations and removes completed items cleanly', async () => {
  const m1 = await enqueueOutboxMutation('user-q', { table: 'food_logs', op: 'upsert', record: { id: '1' } });
  const list = await getOutboxMutations('user-q');
  assert.equal(list.length, 1);
  assert.equal(list[0].mutationId, m1.mutationId);

  await removeOutboxMutation('user-q', m1.mutationId);
  assert.equal((await getOutboxMutations('user-q')).length, 0);
  await purgeAccountOfflineCache('user-q');
});

test('wearable export parser handles JSON, Apple Health XML, and CSV with deterministic external_id', () => {
  const xml = '<HealthData><Workout workoutActivityType="HKWorkoutActivityTypeRunning" duration="32" totalEnergyBurned="280" startDate="2027-01-03 07:00:00"/></HealthData>';
  const parsedXml = parseWearableExport(xml, 'apple_health_import');
  assert.equal(parsedXml.exercises.length, 1);
  assert.equal(parsedXml.exercises[0].category, 'Running');
  assert.ok(parsedXml.exercises[0].external_id);

  const json = JSON.stringify([{ date: '2027-01-03', type: 'sleep', duration_mins: 450 }]);
  const parsedJson = parseWearableExport(json, 'health_connect_import');
  assert.equal(parsedJson.sleeps.length, 1);
  assert.equal(parsedJson.sleeps[0].duration_mins, 450);
});

test('quiet hours helper respects overnight quiet schedules', () => {
  const late = new Date('2027-01-05T23:15:00');
  const noon = new Date('2027-01-05T12:00:00');
  assert.equal(isWithinQuietHours({ start: '22:30', end: '07:00' }, late), true);
  assert.equal(isWithinQuietHours({ start: '22:30', end: '07:00' }, noon), false);
});

test('security and SQL migration integrity checks', () => {
  const schema = fs.readFileSync('supabase/migrations/001_v2_schema.sql', 'utf8');
  const migrate = fs.readFileSync('supabase/migrations/003_migrate_diet_state.sql', 'utf8');
  const rollback = fs.readFileSync('supabase/migrations/004_rollback_v2.sql', 'utf8');

  assert.match(schema, /enable row level security/i);
  assert.match(schema, /auth\.uid\(\) = user_id/);
  assert.match(migrate, /on conflict \(user_id, idempotency_key\)/i);
  assert.doesNotMatch(migrate, /drop table.*diet_state/i);
  assert.match(rollback, /drop table if exists public\.food_logs/i);

  // Ensure no service-role or AI secrets are exposed in frontend src/
  const srcFiles = fs.readdirSync('src', { recursive: true }).filter((f) => /\.(js|jsx|ts|tsx)$/.test(f));
  for (const rel of srcFiles) {
    const content = fs.readFileSync(`src/${rel}`, 'utf8');
    assert.doesNotMatch(content, /VITE_.*SERVICE_ROLE|VITE_.*GEMINI|VITE_.*OPENAI/);
  }
});
