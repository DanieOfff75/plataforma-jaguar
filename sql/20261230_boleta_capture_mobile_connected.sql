-- Detect the first mobile-device visit to a temporary advisor capture link.
-- Safe additive migration; existing sessions remain valid.
alter table public.jaguar_entrega_boletas_sessions
  add column if not exists mobile_opened_at timestamptz;

create index if not exists jaguar_entrega_boletas_sessions_active_expiry_idx
  on public.jaguar_entrega_boletas_sessions (expires_at)
  where estado in ('active','submitted');
