-- Plataforma Jaguar: configuración y acuses de entrega de boletas.
-- Migración aditiva: no modifica ni elimina registros existentes.

create table if not exists public.jaguar_entrega_boletas_config (
  id bigserial primary key,
  ciclo text not null,
  periodo_id bigint not null references public.periodos_escolares(id) on delete restrict,
  boleta_previa_periodo_id bigint references public.periodos_escolares(id) on delete restrict,
  fecha_inicio date,
  fecha_fin date,
  estado text not null default 'borrador'
    check (estado in ('borrador','abierta','cerrada')),
  requiere_boleta_previa boolean not null default true,
  requiere_credencial_frente boolean not null default true,
  requiere_credencial_reverso boolean not null default true,
  identificacion_acompanante_opcional boolean not null default true,
  creado_por uuid references auth.users(id) on delete set null,
  actualizado_por uuid references auth.users(id) on delete set null,
  creado_at timestamptz not null default now(),
  actualizado_at timestamptz not null default now(),
  unique (ciclo, periodo_id),
  check (fecha_fin is null or fecha_inicio is null or fecha_fin >= fecha_inicio)
);

create table if not exists public.jaguar_entrega_boletas_grupos (
  config_id bigint not null references public.jaguar_entrega_boletas_config(id) on delete cascade,
  grupo_id bigint not null references public.grupos(id) on delete restrict,
  creado_at timestamptz not null default now(),
  primary key (config_id, grupo_id)
);

create table if not exists public.jaguar_entrega_boletas (
  id bigserial primary key,
  config_id bigint not null references public.jaguar_entrega_boletas_config(id) on delete restrict,
  ciclo text not null,
  periodo_id bigint not null references public.periodos_escolares(id) on delete restrict,
  alumno_id bigint not null references public.alumnos(id) on delete restrict,
  grupo_id bigint not null references public.grupos(id) on delete restrict,
  asesor_docente_id bigint not null references public.docentes(id) on delete restrict,
  boleta_folio text,
  boleta_matricula text,
  boleta_periodo_id bigint references public.periodos_escolares(id) on delete restrict,
  boleta_periodo_confirmado boolean not null default false,
  boleta_documento_id bigint references public.documentos_verificables(id) on delete set null,
  credencial_folio text,
  credencial_matricula text,
  credencial_nombre text,
  credencial_frente_validada boolean not null default false,
  credencial_reverso_validada boolean not null default false,
  acompanante_presente boolean not null default false,
  acompanante_verificado boolean not null default false,
  observaciones text,
  estado text not null default 'entregada'
    check (estado in ('entregada','reabierta','cancelada')),
  entregada_at timestamptz not null default now(),
  creado_por uuid references auth.users(id) on delete set null,
  actualizado_por uuid references auth.users(id) on delete set null,
  actualizado_at timestamptz not null default now(),
  unique (config_id, alumno_id)
);

create table if not exists public.jaguar_entrega_boletas_eventos (
  id bigserial primary key,
  entrega_id bigint references public.jaguar_entrega_boletas(id) on delete set null,
  config_id bigint references public.jaguar_entrega_boletas_config(id) on delete set null,
  alumno_id bigint references public.alumnos(id) on delete set null,
  actor_id uuid references auth.users(id) on delete set null,
  evento text not null,
  motivo text,
  detalles jsonb not null default '{}'::jsonb,
  creado_at timestamptz not null default now()
);

create index if not exists idx_jaguar_entrega_config_estado
  on public.jaguar_entrega_boletas_config(ciclo, estado, periodo_id);
create index if not exists idx_jaguar_entrega_grupo
  on public.jaguar_entrega_boletas(config_id, grupo_id, estado);
create index if not exists idx_jaguar_entrega_asesor
  on public.jaguar_entrega_boletas(config_id, asesor_docente_id, entregada_at desc);
create index if not exists idx_jaguar_entrega_alumno
  on public.jaguar_entrega_boletas(alumno_id, entregada_at desc);
create index if not exists idx_jaguar_entrega_eventos
  on public.jaguar_entrega_boletas_eventos(entrega_id, creado_at desc);

alter table public.jaguar_entrega_boletas_config enable row level security;
alter table public.jaguar_entrega_boletas_grupos enable row level security;
alter table public.jaguar_entrega_boletas enable row level security;
alter table public.jaguar_entrega_boletas_eventos enable row level security;

revoke all on public.jaguar_entrega_boletas_config from anon, authenticated;
revoke all on public.jaguar_entrega_boletas_grupos from anon, authenticated;
revoke all on public.jaguar_entrega_boletas from anon, authenticated;
revoke all on public.jaguar_entrega_boletas_eventos from anon, authenticated;

grant all on public.jaguar_entrega_boletas_config to service_role;
grant all on public.jaguar_entrega_boletas_grupos to service_role;
grant all on public.jaguar_entrega_boletas to service_role;
grant all on public.jaguar_entrega_boletas_eventos to service_role;
grant usage, select on all sequences in schema public to service_role;

-- Compatibilidad si la migración se aplica sobre una instalación parcial anterior.
alter table public.jaguar_entrega_boletas add column if not exists boleta_matricula text;
alter table public.jaguar_entrega_boletas add column if not exists boleta_periodo_id bigint references public.periodos_escolares(id) on delete restrict;
alter table public.jaguar_entrega_boletas add column if not exists boleta_periodo_confirmado boolean not null default false;
alter table public.jaguar_entrega_boletas add column if not exists credencial_folio text;
