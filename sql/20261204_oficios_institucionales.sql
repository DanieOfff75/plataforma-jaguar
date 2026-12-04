-- Jaguar · Oficios institucionales v1
-- Esta migración amplía el expediente de documentos existente; no crea un segundo sistema.

alter table public.catalogo_documentos_oficiales
  add column if not exists requiere_autorizacion boolean not null default true,
  add column if not exists roles_autorizan text[] not null default array['direccion_escolar']::text[],
  add column if not exists audiencia text[] not null default array['alumno','docente','administrativo','institucional']::text[],
  add column if not exists plantilla_clave text,
  add column if not exists plantilla_config jsonb not null default '{}'::jsonb;

alter table public.documentos_oficiales_emitidos
  alter column expediente_id drop not null,
  add column if not exists ciclo_escolar text,
  add column if not exists fecha_documento date not null default current_date,
  add column if not exists solicitante_id uuid references auth.users(id),
  add column if not exists solicitante_rol text,
  add column if not exists solicitante_nombre text,
  add column if not exists persona_tipo text,
  add column if not exists persona_id bigint,
  add column if not exists persona_auth_id uuid references auth.users(id),
  add column if not exists autorizado_por uuid references auth.users(id),
  add column if not exists autorizado_at timestamptz,
  add column if not exists cancelado_por uuid references auth.users(id),
  add column if not exists cancelado_at timestamptz,
  add column if not exists motivo_cancelacion text,
  add column if not exists version integer not null default 1,
  add column if not exists firmantes jsonb not null default '[]'::jsonb,
  add column if not exists plantilla_snapshot jsonb not null default '{}'::jsonb,
  add column if not exists contenido_html text;

alter table public.documentos_oficiales_emitidos
  drop constraint if exists documentos_oficiales_emitidos_estado_check;
alter table public.documentos_oficiales_emitidos
  add constraint documentos_oficiales_emitidos_estado_check
  check (estado = any (array['borrador','pendiente_autorizacion','autorizado','emitido','cancelado']));

create table if not exists public.jaguar_oficios_folios (
  tipo_codigo text not null,
  ciclo_escolar text not null,
  ultimo_consecutivo bigint not null default 0 check (ultimo_consecutivo >= 0),
  actualizado_at timestamptz not null default now(),
  primary key (tipo_codigo,ciclo_escolar)
);
alter table public.jaguar_oficios_folios enable row level security;

create table if not exists public.jaguar_oficios_eventos (
  id bigint generated always as identity primary key,
  documento_id bigint not null references public.documentos_oficiales_emitidos(id) on delete restrict,
  actor_id uuid references auth.users(id),
  actor_rol text,
  evento text not null check (evento = any (array['creado','editado','enviado_autorizacion','autorizado','rechazado','emitido','cancelado','reimpreso'])),
  detalle jsonb not null default '{}'::jsonb,
  creado_at timestamptz not null default now()
);
create index if not exists jaguar_oficios_eventos_documento_idx
  on public.jaguar_oficios_eventos(documento_id,creado_at desc);
alter table public.jaguar_oficios_eventos enable row level security;

-- SECURITY INVOKER: solo el backend con service_role ejecuta esta función.
create or replace function public.jaguar_next_oficio_folio(p_tipo text,p_ciclo text)
returns bigint
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
declare v_next bigint;
begin
  if p_tipo is null or p_tipo !~ '^[A-Z0-9_-]{2,30}$'
     or p_ciclo is null or p_ciclo !~ '^[0-9]{4}-[0-9]{4}$' then
    raise exception 'Serie o ciclo escolar inválido.';
  end if;
  insert into public.jaguar_oficios_folios(tipo_codigo,ciclo_escolar,ultimo_consecutivo)
  values (p_tipo,p_ciclo,1)
  on conflict (tipo_codigo,ciclo_escolar)
  do update set ultimo_consecutivo=public.jaguar_oficios_folios.ultimo_consecutivo+1,
                actualizado_at=now()
  returning ultimo_consecutivo into v_next;
  return v_next;
end;
$$;
revoke all on function public.jaguar_next_oficio_folio(text,text) from public, anon, authenticated;
grant execute on function public.jaguar_next_oficio_folio(text,text) to service_role;

-- Catálogo inicial: oficios para alumnado, docentes, administrativos y comunicaciones generales.
insert into public.catalogo_documentos_oficiales
(codigo,nombre,categoria,expediente_tipo,departamento_emisor,requiere_alumno,requiere_docente,
 requiere_destinatario,requiere_asunto,permite_cuerpo_libre,requiere_firma_direccion,
 requiere_autorizacion,roles_autorizan,audiencia,plantilla_clave,descripcion,activo)
values
('JUSTIFICACION','Oficio de justificación','oficio','alumno','Control Escolar',true,false,true,true,true,true,true,array['control_escolar','direccion_escolar'],array['alumno'],'oficio_justificacion','Justificación de ausencia escolar.','true'),
('PERMISO_PERSONAL','Permiso de personal','oficio','institucional','Dirección Escolar',false,false,true,true,true,true,true,array['direccion_escolar'],array['docente','administrativo'],'oficio_personal','Solicitud o resolución de permiso para personal.','true'),
('SOLICITUD_INTERNA','Solicitud o comunicación interna','oficio','institucional','Control Escolar',false,false,true,true,true,true,true,array['direccion_escolar','control_escolar'],array['alumno','docente','administrativo','institucional'],'oficio_general','Solicitud administrativa o comunicación institucional.','true'),
('AVISO','Aviso institucional','aviso','institucional','Dirección Escolar',false,false,true,true,true,true,true,array['direccion_escolar'],array['alumno','docente','administrativo','institucional'],'aviso_institucional','Avisos administrativos y comunicados internos.','true'),
('INVITACION','Invitación institucional','oficio','institucional','Dirección Escolar',false,false,true,true,true,true,true,array['direccion_escolar'],array['alumno','docente','administrativo','institucional'],'oficio_general','Invitaciones a actividades o actos institucionales.','true'),
('DECLARACION','Declaración administrativa','oficio','institucional','Control Escolar',false,false,true,true,true,true,true,array['direccion_escolar','control_escolar'],array['alumno','docente','administrativo','institucional'],'oficio_general','Declaraciones administrativas emitidas por el ITHLA.','true'),
('CONVOCATORIA','Convocatoria institucional','oficio','institucional','Dirección Escolar',false,false,true,true,true,true,true,array['direccion_escolar'],array['alumno','docente','administrativo','institucional'],'oficio_general','Convocatorias institucionales.','true'),
('CITATORIO','Citatorio institucional','citatorio','institucional','Control Escolar',false,false,true,true,true,true,true,array['direccion_escolar','control_escolar'],array['alumno','docente','administrativo','institucional'],'oficio_general','Citatorios para alumnado o personal.','true'),
('INFORME_ADMIN','Informe administrativo','oficio','institucional','Control Escolar',false,false,true,true,true,true,true,array['direccion_escolar','control_escolar'],array['administrativo','institucional'],'oficio_general','Informes y reportes administrativos.','true'),
('OFICIO_LIBRE','Oficio personalizado','oficio','institucional','Control Escolar',false,false,true,true,true,true,true,array['direccion_escolar','control_escolar'],array['alumno','docente','administrativo','institucional'],'oficio_general','Oficio de redacción libre con plantilla institucional.','true')
on conflict (codigo) do update set
 nombre=excluded.nombre,categoria=excluded.categoria,expediente_tipo=excluded.expediente_tipo,
 departamento_emisor=excluded.departamento_emisor,requiere_alumno=excluded.requiere_alumno,
 requiere_docente=excluded.requiere_docente,requiere_destinatario=excluded.requiere_destinatario,
 requiere_asunto=excluded.requiere_asunto,permite_cuerpo_libre=excluded.permite_cuerpo_libre,
 requiere_firma_direccion=excluded.requiere_firma_direccion,requiere_autorizacion=excluded.requiere_autorizacion,
 roles_autorizan=excluded.roles_autorizan,audiencia=excluded.audiencia,
 plantilla_clave=excluded.plantilla_clave,descripcion=excluded.descripcion,activo=true;
