-- Kitty Bites V2.0 Relational Schema
-- Safe, additive migration on Supabase-managed PostgreSQL.
-- Preserves existing public.diet_state table for safe migration and rollback.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Helper trigger: auto-update updated_at and bump version on row updates
-- ---------------------------------------------------------------------------
create or replace function public.kb_touch_row()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  if tg_op = 'UPDATE' then
    new.version := coalesce(old.version, 1) + 1;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 1. Shared Food Catalogue (single shared table, zero per-user duplication)
-- ---------------------------------------------------------------------------
create table if not exists public.food_catalogue (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name text not null,
  regional_names text[] not null default '{}',
  alt_names text[] not null default '{}',
  category text not null,
  food_state text not null default 'cooked' check (food_state in ('raw', 'cooked', 'prepared')),
  prep_method text,
  ref_weight_g numeric(8,2) not null default 100 check (ref_weight_g > 0),
  household_servings jsonb not null default '[]'::jsonb,
  kcal numeric(8,2),
  protein_g numeric(8,2),
  carbs_g numeric(8,2),
  fat_g numeric(8,2),
  fibre_g numeric(8,2),
  sugar_g numeric(8,2),
  added_sugar_g numeric(8,2),
  sat_fat_g numeric(8,2),
  sodium_mg numeric(9,2),
  calcium_mg numeric(9,2),
  iron_mg numeric(8,2),
  magnesium_mg numeric(9,2),
  potassium_mg numeric(9,2),
  zinc_mg numeric(8,2),
  vit_a_mcg numeric(9,2),
  vit_b12_mcg numeric(8,2),
  vit_c_mg numeric(8,2),
  vit_d_mcg numeric(8,2),
  folate_mcg numeric(9,2),
  ingredients text[] not null default '{}',
  allergens text[] not null default '{}',
  source text not null,
  verification_status text not null default 'reference'
    check (verification_status in ('verified', 'reference', 'estimated', 'incomplete')),
  created_at timestamptz not null default now()
);

create index if not exists idx_food_catalogue_category on public.food_catalogue(category);
create index if not exists idx_food_catalogue_name_lower on public.food_catalogue(lower(name));

alter table public.food_catalogue enable row level security;
drop policy if exists "food_catalogue_read" on public.food_catalogue;
create policy "food_catalogue_read"
  on public.food_catalogue for select
  to authenticated, anon
  using (true);

-- ---------------------------------------------------------------------------
-- 2. User Profiles & Preferences
-- ---------------------------------------------------------------------------
create table if not exists public.user_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  preferred_name text not null default '',
  onboarded boolean not null default false,
  dietary_type text not null default 'vegetarian',
  cuisines text[] not null default '{"South Indian"}',
  liked_foods text[] not null default '{}',
  disliked_foods text[] not null default '{}',
  avoid_foods text[] not null default '{}',
  allergies text[] not null default '{}',
  goals jsonb not null default '{}'::jsonb,
  meal_schedule jsonb not null default '{"Breakfast":"08:30","Lunch":"13:00","Snack":"17:00","Dinner":"20:00"}'::jsonb,
  cooking_time_mins integer not null default 30,
  household_servings jsonb not null default '{"bowl_g":200,"cup_g":180,"tbsp_g":15,"tsp_g":5}'::jsonb,
  office_config jsonb not null default '{"working_days":["Mon","Tue","Wed","Thu","Fri"],"prep_time_mins":25,"lunchbox":true,"fridge_available":true,"reheat_available":true,"office_snacks":["Sprouts","Peanuts"],"advance_prep":false,"lunch_prefs":"Rice-based vegetarian lunch"}'::jsonb,
  kitchen_ingredients text[] not null default '{}',
  wellness_settings jsonb not null default '{"enable_weight":true,"enable_meal_scoring":true,"height_cm":null,"timezone":"Asia/Kolkata","quiet_hours":{"start":"22:30","end":"07:00"},"reminders":{"meals":false,"water":false,"sleep":false,"habits":false},"ai_consent":false}'::jsonb,
  version integer not null default 1,
  updated_at timestamptz not null default now()
);

alter table public.user_profiles enable row level security;
drop policy if exists "user_profiles_owner" on public.user_profiles;
create policy "user_profiles_owner"
  on public.user_profiles for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop trigger if exists trg_user_profiles_touch on public.user_profiles;
create trigger trg_user_profiles_touch
  before update on public.user_profiles
  for each row execute function public.kb_touch_row();

-- ---------------------------------------------------------------------------
-- 3. User Custom Foods
-- ---------------------------------------------------------------------------
create table if not exists public.user_custom_foods (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  regional_names text[] not null default '{}',
  alt_names text[] not null default '{}',
  category text not null default 'Custom',
  food_state text not null default 'prepared' check (food_state in ('raw', 'cooked', 'prepared')),
  prep_method text,
  ref_weight_g numeric(8,2) not null default 100 check (ref_weight_g > 0),
  household_servings jsonb not null default '[]'::jsonb,
  kcal numeric(8,2),
  protein_g numeric(8,2),
  carbs_g numeric(8,2),
  fat_g numeric(8,2),
  fibre_g numeric(8,2),
  sugar_g numeric(8,2),
  added_sugar_g numeric(8,2),
  sat_fat_g numeric(8,2),
  sodium_mg numeric(9,2),
  calcium_mg numeric(9,2),
  iron_mg numeric(8,2),
  magnesium_mg numeric(9,2),
  potassium_mg numeric(9,2),
  zinc_mg numeric(8,2),
  vit_a_mcg numeric(9,2),
  vit_b12_mcg numeric(8,2),
  vit_c_mg numeric(8,2),
  vit_d_mcg numeric(8,2),
  folate_mcg numeric(9,2),
  ingredients text[] not null default '{}',
  allergens text[] not null default '{}',
  brand_or_recipe text,
  version integer not null default 1,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists idx_user_custom_foods_owner on public.user_custom_foods(user_id) where deleted_at is null;

alter table public.user_custom_foods enable row level security;
drop policy if exists "user_custom_foods_owner" on public.user_custom_foods;
create policy "user_custom_foods_owner"
  on public.user_custom_foods for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop trigger if exists trg_user_custom_foods_touch on public.user_custom_foods;
create trigger trg_user_custom_foods_touch
  before update on public.user_custom_foods
  for each row execute function public.kb_touch_row();

-- ---------------------------------------------------------------------------
-- 4. User Recipes & Saved Meals
-- ---------------------------------------------------------------------------
create table if not exists public.user_recipes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  servings numeric(6,2) not null default 1 check (servings > 0),
  cooking_time_mins integer,
  cooked_yield_g numeric(10,2),
  yield_retention_factor numeric(5,3) default 1.0,
  instructions text not null default '',
  ingredients jsonb not null default '[]'::jsonb,
  nutrition_per_serving jsonb not null default '{}'::jsonb,
  coverage_status text not null default 'estimated'
    check (coverage_status in ('complete', 'partial', 'estimated', 'unknown')),
  version integer not null default 1,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists idx_user_recipes_owner on public.user_recipes(user_id) where deleted_at is null;

alter table public.user_recipes enable row level security;
drop policy if exists "user_recipes_owner" on public.user_recipes;
create policy "user_recipes_owner"
  on public.user_recipes for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop trigger if exists trg_user_recipes_touch on public.user_recipes;
create trigger trg_user_recipes_touch
  before update on public.user_recipes
  for each row execute function public.kb_touch_row();

create table if not exists public.saved_meals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  default_slot text not null default 'Lunch',
  notes text,
  items jsonb not null default '[]'::jsonb,
  version integer not null default 1,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists idx_saved_meals_owner on public.saved_meals(user_id) where deleted_at is null;

alter table public.saved_meals enable row level security;
drop policy if exists "saved_meals_owner" on public.saved_meals;
create policy "saved_meals_owner"
  on public.saved_meals for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop trigger if exists trg_saved_meals_touch on public.saved_meals;
create trigger trg_saved_meals_touch
  before update on public.saved_meals
  for each row execute function public.kb_touch_row();

-- ---------------------------------------------------------------------------
-- 5. Meal Plans
-- ---------------------------------------------------------------------------
create table if not exists public.meal_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  plan_date date not null,
  meal_slot text not null,
  day_mode text not null default 'home' check (day_mode in ('home', 'office')),
  items jsonb not null default '[]'::jsonb,
  notes text,
  status text not null default 'planned' check (status in ('planned', 'consumed', 'skipped')),
  consumed_at timestamptz,
  version integer not null default 1,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create unique index if not exists uq_meal_plans_slot
  on public.meal_plans(user_id, plan_date, meal_slot)
  where deleted_at is null;
create index if not exists idx_meal_plans_owner_date
  on public.meal_plans(user_id, plan_date)
  where deleted_at is null;

alter table public.meal_plans enable row level security;
drop policy if exists "meal_plans_owner" on public.meal_plans;
create policy "meal_plans_owner"
  on public.meal_plans for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop trigger if exists trg_meal_plans_touch on public.meal_plans;
create trigger trg_meal_plans_touch
  before update on public.meal_plans
  for each row execute function public.kb_touch_row();

-- ---------------------------------------------------------------------------
-- 6. Food Logs (Actual consumption with historical nutrition snapshot)
-- ---------------------------------------------------------------------------
create table if not exists public.food_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  log_date date not null,
  meal_slot text not null,
  logged_at timestamptz not null default now(),
  food_source text not null default 'catalogue'
    check (food_source in ('catalogue', 'custom', 'recipe', 'manual', 'ai_estimate')),
  catalogue_food_id uuid references public.food_catalogue(id) on delete set null,
  custom_food_id uuid references public.user_custom_foods(id) on delete set null,
  recipe_id uuid references public.user_recipes(id) on delete set null,
  saved_meal_id uuid references public.saved_meals(id) on delete set null,
  planned_meal_id uuid references public.meal_plans(id) on delete set null,
  idempotency_key text,
  food_name text not null,
  quantity numeric(10,3) not null check (quantity > 0),
  unit text not null default 'g',
  grams_equivalent numeric(10,2),
  raw_or_cooked text not null default 'cooked' check (raw_or_cooked in ('raw', 'cooked', 'prepared')),
  notes text,
  brand_or_recipe_note text,
  nutrition_snapshot jsonb not null default '{}'::jsonb,
  coverage_status text not null default 'unknown'
    check (coverage_status in ('complete', 'partial', 'estimated', 'unknown')),
  source_type text not null default 'manual'
    check (source_type in ('manual', 'nl', 'photo', 'voice', 'planner', 'saved_meal')),
  version integer not null default 1,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists idx_food_logs_owner_date on public.food_logs(user_id, log_date) where deleted_at is null;
create unique index if not exists uq_food_logs_idempotency
  on public.food_logs(user_id, idempotency_key)
  where idempotency_key is not null;
create unique index if not exists uq_food_logs_planned_item
  on public.food_logs(user_id, planned_meal_id, food_name)
  where planned_meal_id is not null and deleted_at is null;

alter table public.food_logs enable row level security;
drop policy if exists "food_logs_owner" on public.food_logs;
create policy "food_logs_owner"
  on public.food_logs for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop trigger if exists trg_food_logs_touch on public.food_logs;
create trigger trg_food_logs_touch
  before update on public.food_logs
  for each row execute function public.kb_touch_row();

-- ---------------------------------------------------------------------------
-- 7. Bounded Assistant Conversation History (max 60 messages per user)
-- ---------------------------------------------------------------------------
create table if not exists public.assistant_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('user', 'assistant', 'system')),
  content text not null,
  structured_action jsonb,
  provider text not null default 'offline',
  created_at timestamptz not null default now()
);

create index if not exists idx_assistant_messages_owner_created
  on public.assistant_messages(user_id, created_at desc);

alter table public.assistant_messages enable row level security;
drop policy if exists "assistant_messages_owner" on public.assistant_messages;
create policy "assistant_messages_owner"
  on public.assistant_messages for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create or replace function public.kb_trim_assistant_messages()
returns trigger
language plpgsql
as $$
begin
  delete from public.assistant_messages
  where id in (
    select id from public.assistant_messages
    where user_id = new.user_id
    order by created_at desc
    offset 60
  );
  return new;
end;
$$;

drop trigger if exists trg_trim_assistant_messages on public.assistant_messages;
create trigger trg_trim_assistant_messages
  after insert on public.assistant_messages
  for each row execute function public.kb_trim_assistant_messages();

-- ---------------------------------------------------------------------------
-- 8. Wellness Modules (Weight, Exercise, Water, Sleep, Habits, Coaching, Devices, Push)
-- ---------------------------------------------------------------------------
create table if not exists public.weight_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  log_date date not null,
  weight_kg numeric(6,2) not null check (weight_kg > 0 and weight_kg < 500),
  notes text,
  version integer not null default 1,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists idx_weight_logs_owner_date on public.weight_logs(user_id, log_date desc) where deleted_at is null;
alter table public.weight_logs enable row level security;
drop policy if exists "weight_logs_owner" on public.weight_logs;
create policy "weight_logs_owner" on public.weight_logs for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop trigger if exists trg_weight_logs_touch on public.weight_logs;
create trigger trg_weight_logs_touch before update on public.weight_logs for each row execute function public.kb_touch_row();

create table if not exists public.workout_templates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  category text not null,
  duration_mins numeric(6,1) not null check (duration_mins > 0),
  intensity text not null default 'moderate' check (intensity in ('light', 'moderate', 'vigorous')),
  notes text,
  version integer not null default 1,
  updated_at timestamptz not null default now()
);
alter table public.workout_templates enable row level security;
drop policy if exists "workout_templates_owner" on public.workout_templates;
create policy "workout_templates_owner" on public.workout_templates for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop trigger if exists trg_workout_templates_touch on public.workout_templates;
create trigger trg_workout_templates_touch before update on public.workout_templates for each row execute function public.kb_touch_row();

create table if not exists public.exercise_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  log_date date not null,
  logged_at timestamptz not null default now(),
  category text not null,
  title text not null,
  duration_mins numeric(6,1) not null check (duration_mins > 0),
  intensity text not null default 'moderate' check (intensity in ('light', 'moderate', 'vigorous')),
  estimated_kcal numeric(7,1),
  source text not null default 'manual' check (source in ('manual', 'template', 'wearable')),
  external_id text,
  notes text,
  version integer not null default 1,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists idx_exercise_logs_owner_date on public.exercise_logs(user_id, log_date desc) where deleted_at is null;
create unique index if not exists uq_exercise_logs_external on public.exercise_logs(user_id, source, external_id) where external_id is not null and deleted_at is null;
alter table public.exercise_logs enable row level security;
drop policy if exists "exercise_logs_owner" on public.exercise_logs;
create policy "exercise_logs_owner" on public.exercise_logs for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop trigger if exists trg_exercise_logs_touch on public.exercise_logs;
create trigger trg_exercise_logs_touch before update on public.exercise_logs for each row execute function public.kb_touch_row();

create table if not exists public.water_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  log_date date not null,
  logged_at timestamptz not null default now(),
  beverage text not null default 'Water',
  amount_ml numeric(7,1) not null check (amount_ml > 0),
  serving_label text,
  version integer not null default 1,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists idx_water_logs_owner_date on public.water_logs(user_id, log_date desc) where deleted_at is null;
alter table public.water_logs enable row level security;
drop policy if exists "water_logs_owner" on public.water_logs;
create policy "water_logs_owner" on public.water_logs for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop trigger if exists trg_water_logs_touch on public.water_logs;
create trigger trg_water_logs_touch before update on public.water_logs for each row execute function public.kb_touch_row();

create table if not exists public.sleep_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  sleep_date date not null,
  bedtime timestamptz,
  wake_time timestamptz,
  duration_mins integer not null check (duration_mins > 0 and duration_mins <= 1440),
  is_nap boolean not null default false,
  quality_notes text,
  source text not null default 'manual' check (source in ('manual', 'wearable')),
  external_id text,
  version integer not null default 1,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists idx_sleep_logs_owner_date on public.sleep_logs(user_id, sleep_date desc) where deleted_at is null;
create unique index if not exists uq_sleep_logs_external on public.sleep_logs(user_id, source, external_id) where external_id is not null and deleted_at is null;
alter table public.sleep_logs enable row level security;
drop policy if exists "sleep_logs_owner" on public.sleep_logs;
create policy "sleep_logs_owner" on public.sleep_logs for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop trigger if exists trg_sleep_logs_touch on public.sleep_logs;
create trigger trg_sleep_logs_touch before update on public.sleep_logs for each row execute function public.kb_touch_row();

create table if not exists public.habits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  schedule_type text not null default 'daily' check (schedule_type in ('daily', 'weekly')),
  target_days integer[] not null default '{0,1,2,3,4,5,6}',
  status text not null default 'active' check (status in ('active', 'paused', 'archived')),
  reminder_time text,
  created_at timestamptz not null default now(),
  version integer not null default 1,
  updated_at timestamptz not null default now()
);
alter table public.habits enable row level security;
drop policy if exists "habits_owner" on public.habits;
create policy "habits_owner" on public.habits for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop trigger if exists trg_habits_touch on public.habits;
create trigger trg_habits_touch before update on public.habits for each row execute function public.kb_touch_row();

create table if not exists public.habit_completions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  habit_id uuid not null references public.habits(id) on delete cascade,
  completed_date date not null,
  notes text,
  created_at timestamptz not null default now()
);
create unique index if not exists uq_habit_completions_day on public.habit_completions(user_id, habit_id, completed_date);
alter table public.habit_completions enable row level security;
drop policy if exists "habit_completions_owner" on public.habit_completions;
create policy "habit_completions_owner" on public.habit_completions for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Coaching (only verified participating coaches are visible)
create table if not exists public.coaching_profiles (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid references auth.users(id) on delete set null,
  display_name text not null,
  credentials_summary text not null default '',
  specialties text[] not null default '{}',
  availability_slots jsonb not null default '[]'::jsonb,
  verified boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.coaching_profiles enable row level security;
drop policy if exists "coaching_profiles_read_verified" on public.coaching_profiles;
create policy "coaching_profiles_read_verified"
  on public.coaching_profiles for select to authenticated
  using (verified = true or auth.uid() = auth_user_id);

create table if not exists public.coaching_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  coach_id uuid references public.coaching_profiles(id) on delete set null,
  preferred_slot text,
  goals_note text not null,
  shared_summary_consent boolean not null default false,
  shared_summary_snapshot jsonb,
  status text not null default 'requested' check (status in ('requested', 'scheduled', 'completed', 'cancelled')),
  messages jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.coaching_requests enable row level security;
drop policy if exists "coaching_requests_owner" on public.coaching_requests;
create policy "coaching_requests_owner"
  on public.coaching_requests for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create table if not exists public.connected_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null check (provider in ('fitbit', 'garmin', 'samsung_health', 'apple_health_import', 'health_connect_import')),
  status text not null default 'disconnected' check (status in ('connected', 'disconnected', 'import_only')),
  consent_scopes text[] not null default '{}',
  last_synced_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
create unique index if not exists uq_connected_devices_provider on public.connected_devices(user_id, provider);
alter table public.connected_devices enable row level security;
drop policy if exists "connected_devices_owner" on public.connected_devices;
create policy "connected_devices_owner" on public.connected_devices for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null,
  subscription_json jsonb not null,
  updated_at timestamptz not null default now()
);
create unique index if not exists uq_push_subscriptions_endpoint on public.push_subscriptions(user_id, endpoint);
alter table public.push_subscriptions enable row level security;
drop policy if exists "push_subscriptions_owner" on public.push_subscriptions;
create policy "push_subscriptions_owner" on public.push_subscriptions for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- 9. Private Temporary Meal Media Bucket (4MB max, auto-cleaned, never permanent)
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('temp-meal-media', 'temp-meal-media', false, 4194304, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
set public = false,
    file_size_limit = 4194304,
    allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

drop policy if exists "temp_meal_media_owner_insert" on storage.objects;
create policy "temp_meal_media_owner_insert"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'temp-meal-media' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "temp_meal_media_owner_select" on storage.objects;
create policy "temp_meal_media_owner_select"
  on storage.objects for select to authenticated
  using (bucket_id = 'temp-meal-media' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "temp_meal_media_owner_delete" on storage.objects;
create policy "temp_meal_media_owner_delete"
  on storage.objects for delete to authenticated
  using (bucket_id = 'temp-meal-media' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------------------------------------------------------------------------
-- 10. Storage Usage Monitoring & Safe Cleanup RPCs
-- ---------------------------------------------------------------------------
create or replace function public.get_user_storage_stats()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  result jsonb;
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;

  select jsonb_build_object(
    'food_logs_count', (select count(*) from public.food_logs where user_id = uid and deleted_at is null),
    'meal_plans_count', (select count(*) from public.meal_plans where user_id = uid and deleted_at is null),
    'custom_foods_count', (select count(*) from public.user_custom_foods where user_id = uid and deleted_at is null),
    'recipes_count', (select count(*) from public.user_recipes where user_id = uid and deleted_at is null),
    'saved_meals_count', (select count(*) from public.saved_meals where user_id = uid and deleted_at is null),
    'assistant_messages_count', (select count(*) from public.assistant_messages where user_id = uid),
    'wellness_records_count', (
      (select count(*) from public.weight_logs where user_id = uid and deleted_at is null) +
      (select count(*) from public.exercise_logs where user_id = uid and deleted_at is null) +
      (select count(*) from public.water_logs where user_id = uid and deleted_at is null) +
      (select count(*) from public.sleep_logs where user_id = uid and deleted_at is null) +
      (select count(*) from public.habit_completions where user_id = uid)
    ),
    'estimated_user_bytes', (
      coalesce((select sum(pg_column_size(t)) from public.food_logs t where t.user_id = uid), 0) +
      coalesce((select sum(pg_column_size(t)) from public.meal_plans t where t.user_id = uid), 0) +
      coalesce((select sum(pg_column_size(t)) from public.user_profiles t where t.user_id = uid), 0) +
      coalesce((select sum(pg_column_size(t)) from public.assistant_messages t where t.user_id = uid), 0)
    ),
    'supabase_free_db_limit_bytes', 524288000
  ) into result;

  return result;
end;
$$;
