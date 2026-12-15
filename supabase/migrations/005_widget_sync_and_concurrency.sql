-- Kitty Bites V2.1 Additive Concurrency & Widget Sync Hardening
-- Backward-compatible: preserves all existing tables, RLS policies, and public.diet_state.
-- Adds an idempotent, conflict-safe RPC for marking a planned meal as consumed
-- so multi-device / widget-initiated actions never create duplicate food_logs.

create or replace function public.kb_mark_plan_consumed(
  p_plan_id uuid,
  p_expected_version integer default null,
  p_food_logs jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_plan public.meal_plans%rowtype;
  v_item jsonb;
  v_inserted integer := 0;
  v_idemp text;
  v_qty numeric;
  v_grams numeric;
begin
  if v_uid is null then
    return jsonb_build_object('status', 'unauthenticated');
  end if;

  select * into v_plan
  from public.meal_plans
  where id = p_plan_id
    and user_id = v_uid
    and deleted_at is null
  for update;

  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;

  if p_expected_version is not null and v_plan.version <> p_expected_version then
    return jsonb_build_object(
      'status', 'conflict',
      'serverVersion', v_plan.version,
      'planStatus', v_plan.status
    );
  end if;

  if v_plan.status = 'consumed' or exists (
    select 1 from public.food_logs
    where user_id = v_uid
      and planned_meal_id = p_plan_id
      and deleted_at is null
  ) then
    return jsonb_build_object(
      'status', 'already_consumed',
      'serverVersion', v_plan.version,
      'insertedLogs', 0
    );
  end if;

  for v_item in select * from jsonb_array_elements(coalesce(p_food_logs, '[]'::jsonb)) loop
    v_idemp := coalesce(
      nullif(v_item->>'idempotency_key', ''),
      'plan:' || p_plan_id::text || ':' || coalesce(v_item->>'food_name', 'item')
    );
    v_qty := greatest(coalesce(nullif(v_item->>'quantity', '')::numeric, 1), 0.001);
    v_grams := nullif(v_item->>'grams_equivalent', '')::numeric;

    insert into public.food_logs (
      id,
      user_id,
      log_date,
      meal_slot,
      logged_at,
      food_source,
      catalogue_food_id,
      custom_food_id,
      recipe_id,
      planned_meal_id,
      idempotency_key,
      food_name,
      quantity,
      unit,
      grams_equivalent,
      raw_or_cooked,
      nutrition_snapshot,
      coverage_status,
      source_type,
      version
    )
    values (
      coalesce(nullif(v_item->>'id', '')::uuid, gen_random_uuid()),
      v_uid,
      coalesce(nullif(v_item->>'log_date', '')::date, v_plan.plan_date),
      coalesce(nullif(v_item->>'meal_slot', ''), v_plan.meal_slot),
      coalesce(nullif(v_item->>'logged_at', '')::timestamptz, now()),
      coalesce(nullif(v_item->>'food_source', ''), 'manual'),
      nullif(v_item->>'catalogue_food_id', '')::uuid,
      nullif(v_item->>'custom_food_id', '')::uuid,
      nullif(v_item->>'recipe_id', '')::uuid,
      p_plan_id,
      v_idemp,
      coalesce(nullif(v_item->>'food_name', ''), 'Planned item'),
      v_qty,
      coalesce(nullif(v_item->>'unit', ''), 'g'),
      v_grams,
      coalesce(nullif(v_item->>'raw_or_cooked', ''), 'cooked'),
      coalesce(v_item->'nutrition_snapshot', '{}'::jsonb),
      coalesce(nullif(v_item->>'coverage_status', ''), 'unknown'),
      'planner',
      1
    )
    on conflict (user_id, idempotency_key) where idempotency_key is not null do nothing;

    if found then
      v_inserted := v_inserted + 1;
    end if;
  end loop;

  update public.meal_plans
  set status = 'consumed',
      consumed_at = now()
  where id = p_plan_id
    and user_id = v_uid
  returning * into v_plan;

  return jsonb_build_object(
    'status', 'consumed',
    'serverVersion', v_plan.version,
    'consumedAt', v_plan.consumed_at,
    'insertedLogs', v_inserted
  );
end;
$$;

grant execute on function public.kb_mark_plan_consumed(uuid, integer, jsonb) to authenticated;
