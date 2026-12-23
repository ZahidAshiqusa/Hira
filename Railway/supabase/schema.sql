-- Run this once in your Supabase SQL Editor to store persistent WhatsApp bot sessions.
-- RLS is enabled with NO public policies so only your server-side SUPABASE_SERVICE_ROLE_KEY can access it.

create table if not exists public.whatsapp_auth_sessions (
  session_id text not null,
  key_id text not null,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (session_id, key_id)
);

alter table public.whatsapp_auth_sessions enable row level security;

create index if not exists idx_whatsapp_auth_sessions_session_id
  on public.whatsapp_auth_sessions (session_id);
