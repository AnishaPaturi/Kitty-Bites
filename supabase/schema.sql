create table if not exists public.diet_state (user_id uuid primary key references auth.users(id) on delete cascade, data jsonb not null default '{}'::jsonb, updated_at timestamptz not null default now());
alter table public.diet_state enable row level security;
create policy "owner read" on public.diet_state for select to authenticated using (auth.uid()=user_id);
create policy "owner insert" on public.diet_state for insert to authenticated with check (auth.uid()=user_id);
create policy "owner update" on public.diet_state for update to authenticated using (auth.uid()=user_id) with check (auth.uid()=user_id);
create policy "owner delete" on public.diet_state for delete to authenticated using (auth.uid()=user_id);
