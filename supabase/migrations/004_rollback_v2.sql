-- Kitty Bites V2.0 Rollback Script
-- Removes V2 tables while leaving public.diet_state completely intact.
-- Run ONLY if rolling back V2 before cutover.

drop table if exists public.push_subscriptions cascade;
drop table if exists public.connected_devices cascade;
drop table if exists public.coaching_requests cascade;
drop table if exists public.coaching_profiles cascade;
drop table if exists public.habit_completions cascade;
drop table if exists public.habits cascade;
drop table if exists public.sleep_logs cascade;
drop table if exists public.water_logs cascade;
drop table if exists public.exercise_logs cascade;
drop table if exists public.workout_templates cascade;
drop table if exists public.weight_logs cascade;
drop table if exists public.assistant_messages cascade;
drop table if exists public.food_logs cascade;
drop table if exists public.meal_plans cascade;
drop table if exists public.saved_meals cascade;
drop table if exists public.user_recipes cascade;
drop table if exists public.user_custom_foods cascade;
drop table if exists public.user_profiles cascade;
drop table if exists public.food_catalogue cascade;

drop function if exists public.get_user_storage_stats();
drop function if exists public.kb_trim_assistant_messages();
drop function if exists public.kb_touch_row();
