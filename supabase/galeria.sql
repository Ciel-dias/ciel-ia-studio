-- CIEL IA Studio — Galeria (Meus projetos)
-- Cole tudo no Supabase: SQL Editor > New query > Run. Pode rodar de novo sem duplicar.

create table if not exists public.creations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  type text not null check (type in ('prompt','image','video')),
  title text,
  prompt text,
  content text,
  storage_path text,
  external_url text,
  source_tool text,
  status text not null default 'ready' check (status in ('processing','ready','failed')),
  provider_task_id text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists creations_user_created_idx
  on public.creations (user_id, created_at desc);
create unique index if not exists creations_user_task_idx
  on public.creations (user_id, provider_task_id)
  where provider_task_id is not null;

alter table public.creations enable row level security;

drop policy if exists "creations_select_own" on public.creations;
create policy "creations_select_own" on public.creations
  for select using (auth.uid() = user_id);
drop policy if exists "creations_insert_own" on public.creations;
create policy "creations_insert_own" on public.creations
  for insert with check (auth.uid() = user_id);
drop policy if exists "creations_update_own" on public.creations;
create policy "creations_update_own" on public.creations
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "creations_delete_own" on public.creations;
create policy "creations_delete_own" on public.creations
  for delete using (auth.uid() = user_id);

-- Bucket privado para imagens e vídeos (links da Kling expiram)
insert into storage.buckets (id, name, public)
values ('creations', 'creations', false)
on conflict (id) do nothing;

-- Cada usuário só acessa a própria pasta: creations/<user_id>/arquivo
drop policy if exists "creations_storage_select_own" on storage.objects;
create policy "creations_storage_select_own" on storage.objects
  for select using (
    bucket_id = 'creations'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
drop policy if exists "creations_storage_insert_own" on storage.objects;
create policy "creations_storage_insert_own" on storage.objects
  for insert with check (
    bucket_id = 'creations'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
drop policy if exists "creations_storage_update_own" on storage.objects;
create policy "creations_storage_update_own" on storage.objects
  for update using (
    bucket_id = 'creations'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
drop policy if exists "creations_storage_delete_own" on storage.objects;
create policy "creations_storage_delete_own" on storage.objects
  for delete using (
    bucket_id = 'creations'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
