import fs from 'node:fs';
import path from 'node:path';
import { FOOD_CATALOGUE, NUTRIENT_KEYS } from '../src/data/foodCatalogue.js';

const esc = (v) => (v == null ? 'null' : `'${String(v).replace(/'/g, "''")}'`);
const arr = (list) =>
  !list || !list.length
    ? `'{}'::text[]`
    : `array[${list.map((x) => esc(x)).join(',')}]::text[]`;

const cols = [
  'slug',
  'name',
  'regional_names',
  'alt_names',
  'category',
  'food_state',
  'prep_method',
  'ref_weight_g',
  'household_servings',
  ...NUTRIENT_KEYS,
  'ingredients',
  'allergens',
  'source',
  'verification_status'
];

const rows = FOOD_CATALOGUE.map((f) => {
  const vals = [
    esc(f.slug),
    esc(f.name),
    arr(f.regional_names),
    arr(f.alt_names),
    esc(f.category),
    esc(f.food_state),
    esc(f.prep_method),
    Number(f.ref_weight_g || 100),
    `${esc(JSON.stringify(f.household_servings || []))}::jsonb`,
    ...NUTRIENT_KEYS.map((k) => (f[k] == null ? 'null' : Number(f[k]))),
    arr(f.ingredients),
    arr(f.allergens),
    esc(f.source),
    esc(f.verification_status)
  ];
  return `(${vals.join(', ')})`;
});

const updates = cols
  .filter((c) => c !== 'slug')
  .map((c) => `${c} = excluded.${c}`)
  .join(',\n  ');

const sql = `-- Generated from src/data/foodCatalogue.js
-- Idempotent upsert into shared public.food_catalogue

insert into public.food_catalogue (${cols.join(', ')})
values
${rows.join(',\n')}
on conflict (slug) do update set
  ${updates};
`;

const outPath = path.resolve('supabase/migrations/002_seed_food_catalogue.sql');
fs.writeFileSync(outPath, sql, 'utf8');
console.log(`Wrote ${FOOD_CATALOGUE.length} items to ${outPath}`);
