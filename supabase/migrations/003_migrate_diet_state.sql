-- Kitty Bites V2.0 Safe Idempotent Migration from legacy public.diet_state
-- Preserves all accounts, food history, preferences, meal plans, custom foods, dates, and quantities.
-- Repeatable without creating duplicates (via idempotency_key and ON CONFLICT DO NOTHING).
-- Retains public.diet_state intact until verification succeeds.

do $$
declare
  rec record;
  item jsonb;
  plan_item jsonb;
  v_liked text[];
  v_avoid text[];
  v_allergies text[];
  v_ingredients text[];
  v_src_logs int := 0;
  v_dst_logs int := 0;
  v_src_plans int := 0;
  v_dst_plans int := 0;
begin
  if to_regclass('public.diet_state') is null then
    raise notice 'No legacy public.diet_state table found; skipping legacy import.';
    return;
  end if;

  for rec in select user_id, data, updated_at from public.diet_state loop
    v_liked := array(
      select trim(x) from unnest(string_to_array(coalesce(rec.data->>'liked', ''), ',')) as x where trim(x) <> ''
    );
    v_avoid := array(
      select trim(x) from unnest(string_to_array(coalesce(rec.data->>'avoid', ''), ',')) as x where trim(x) <> ''
    );
    v_allergies := array(
      select trim(x) from unnest(string_to_array(coalesce(rec.data->>'allergies', ''), ',')) as x where trim(x) <> ''
    );
    v_ingredients := array(
      select trim(x) from unnest(string_to_array(coalesce(rec.data->>'ingredients', ''), ',')) as x where trim(x) <> ''
    );

    -- 1. Migrate user profile & preferences
    insert into public.user_profiles (
      user_id, preferred_name, onboarded, cuisines, liked_foods, avoid_foods, allergies,
      goals, kitchen_ingredients, office_config, updated_at
    )
    values (
      rec.user_id,
      coalesce(rec.data->>'name', ''),
      coalesce((rec.data->>'onboarded')::boolean, false),
      case when coalesce(rec.data->>'cuisine', '') <> '' then array[rec.data->>'cuisine'] else '{"South Indian vegetarian"}' end,
      v_liked,
      v_avoid,
      v_allergies,
      coalesce(rec.data->'goals', '{}'::jsonb),
      v_ingredients,
      jsonb_build_object(
        'working_days', '["Mon","Tue","Wed","Thu","Fri"]'::jsonb,
        'lunch_prefs', coalesce(rec.data->>'work', ''),
        'prep_time_mins', 25,
        'lunchbox', true,
        'fridge_available', true,
        'reheat_available', true
      ),
      coalesce(rec.updated_at, now())
    )
    on conflict (user_id) do nothing;

    -- 2. Migrate custom foods
    for item in select * from jsonb_array_elements(coalesce(rec.data->'custom', '[]'::jsonb)) loop
      insert into public.user_custom_foods (
        user_id, name, kcal, protein_g, carbs_g, fat_g, fibre_g
      )
      select
        rec.user_id,
        coalesce(item->>'name', 'Custom food'),
        nullif(item->>'kcal', '')::numeric,
        nullif(item->>'protein', '')::numeric,
        nullif(item->>'carbs', '')::numeric,
        nullif(item->>'fat', '')::numeric,
        nullif(item->>'fibre', '')::numeric
      where not exists (
        select 1 from public.user_custom_foods c
        where c.user_id = rec.user_id and lower(c.name) = lower(coalesce(item->>'name', '')) and c.deleted_at is null
      );
    end loop;

    -- 3. Migrate meal plans first so food_logs can reference them if needed
    for plan_item in select * from jsonb_array_elements(coalesce(rec.data->'plans', '[]'::jsonb)) loop
      v_src_plans := v_src_plans + 1;
      insert into public.meal_plans (
        user_id, plan_date, meal_slot, day_mode, items, status
      )
      values (
        rec.user_id,
        (plan_item->>'date')::date,
        coalesce(plan_item->>'slot', 'Lunch'),
        'home',
        coalesce(plan_item->'items', '[]'::jsonb),
        'planned'
      )
      on conflict (user_id, plan_date, meal_slot) where deleted_at is null do nothing;
    end loop;

    -- 4. Migrate historical food logs with idempotency_key
    for item in select * from jsonb_array_elements(coalesce(rec.data->'logs', '[]'::jsonb)) loop
      v_src_logs := v_src_logs + 1;
      insert into public.food_logs (
        user_id, log_date, meal_slot, food_source, idempotency_key,
        food_name, quantity, unit, grams_equivalent, raw_or_cooked,
        nutrition_snapshot, coverage_status, source_type
      )
      values (
        rec.user_id,
        (item->>'date')::date,
        coalesce(item->>'slot', 'Breakfast'),
        'manual',
        'legacy:' || rec.user_id::text || ':' || coalesce(item->>'id', v_src_logs::text),
        coalesce(item->>'name', 'Food entry'),
        greatest(coalesce(nullif(item->>'grams', '')::numeric, 100), 0.1),
        'g',
        greatest(coalesce(nullif(item->>'grams', '')::numeric, 100), 0.1),
        'cooked',
        coalesce(item->'nutrition', '{}'::jsonb),
        case
          when (item->'nutrition'->>'kcal') is not null and (item->'nutrition'->>'protein') is not null then 'partial'
          else 'unknown'
        end,
        'manual'
      )
      on conflict (user_id, idempotency_key) where idempotency_key is not null do nothing;
    end loop;
  end loop;

  select count(*) into v_dst_logs from public.food_logs where idempotency_key like 'legacy:%';
  select count(*) into v_dst_plans from public.meal_plans;
  raise notice 'Legacy migration summary: source_logs=%, migrated_logs_total=%, source_plans=%, total_plans=%',
    v_src_logs, v_dst_logs, v_src_plans, v_dst_plans;
end;
$$;
