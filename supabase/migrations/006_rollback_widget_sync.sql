-- Rollback for 005_widget_sync_and_concurrency.sql
-- Removes only the kb_mark_plan_consumed RPC without affecting tables or user data.

drop function if exists public.kb_mark_plan_consumed(uuid, integer, jsonb);
