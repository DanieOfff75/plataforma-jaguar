-- Reemplaza el RPC para persistir datos mínimos de la persona que recibe la boleta.
-- Conserva la validez digital de las boletas anteriores: solo registra su recepción física.
-- No almacena fotos, CURP ni números de identificación.

-- Boleta entregada actual + baja transaccional de la boleta anterior por renovación.
alter table public.jaguar_entrega_boletas
  add column if not exists boleta_entregada_folio text;
alter table public.jaguar_entrega_boletas
  add column if not exists boleta_entregada_documento_id bigint references public.documentos_verificables(id) on delete set null;

create or replace function public.jaguar_confirmar_entrega_boleta(
  p_entrega jsonb,
  p_documento_anterior_id bigint,
  p_documento_anterior_datos jsonb,
  p_evento_detalles jsonb
)
returns public.jaguar_entrega_boletas
language plpgsql
security definer
set search_path = public
as $$
declare
  v_entrega public.jaguar_entrega_boletas;
  v_actor uuid;
begin
  v_actor := nullif(p_entrega->>'actualizado_por','')::uuid;
  if v_actor is null then
    raise exception 'Falta el responsable de la entrega.';
  end if;

  -- La boleta anterior se conserva como documento histórico verificable.
  -- Su recepción física se registra en el acuse, sin invalidar el documento digital.

  insert into public.jaguar_entrega_boletas (
    config_id,ciclo,periodo_id,alumno_id,grupo_id,asesor_docente_id,
    boleta_folio,boleta_documento_id,boleta_matricula,boleta_periodo_id,boleta_periodo_confirmado,
    boleta_entregada_folio,boleta_entregada_documento_id,
    credencial_folio,credencial_matricula,credencial_nombre,
    credencial_frente_validada,credencial_reverso_validada,
    acompanante_presente,acompanante_verificado,acompanante_nombre,acompanante_parentesco,acompanante_documento_tipo,acompanante_identificacion_validada,observaciones,
    estado,entregada_at,creado_por,actualizado_por,actualizado_at
  )
  values (
    (p_entrega->>'config_id')::bigint,
    p_entrega->>'ciclo',
    (p_entrega->>'periodo_id')::bigint,
    (p_entrega->>'alumno_id')::bigint,
    (p_entrega->>'grupo_id')::bigint,
    (p_entrega->>'asesor_docente_id')::bigint,
    nullif(p_entrega->>'boleta_folio',''),
    nullif(p_entrega->>'boleta_documento_id','')::bigint,
    nullif(p_entrega->>'boleta_matricula',''),
    nullif(p_entrega->>'boleta_periodo_id','')::bigint,
    coalesce((p_entrega->>'boleta_periodo_confirmado')::boolean,false),
    nullif(p_entrega->>'boleta_entregada_folio',''),
    nullif(p_entrega->>'boleta_entregada_documento_id','')::bigint,
    nullif(p_entrega->>'credencial_folio',''),
    nullif(p_entrega->>'credencial_matricula',''),
    nullif(p_entrega->>'credencial_nombre',''),
    coalesce((p_entrega->>'credencial_frente_validada')::boolean,false),
    coalesce((p_entrega->>'credencial_reverso_validada')::boolean,false),
    coalesce((p_entrega->>'acompanante_presente')::boolean,false),
    coalesce((p_entrega->>'acompanante_verificado')::boolean,false),
    nullif(p_entrega->>'acompanante_nombre',''),
    nullif(p_entrega->>'acompanante_parentesco',''),
    nullif(p_entrega->>'acompanante_documento_tipo',''),
    coalesce((p_entrega->>'acompanante_identificacion_validada')::boolean,false),
    nullif(p_entrega->>'observaciones',''),
    'entregada',
    coalesce(nullif(p_entrega->>'entregada_at','')::timestamptz,now()),
    nullif(p_entrega->>'creado_por','')::uuid,
    v_actor,
    now()
  )
  on conflict (config_id,alumno_id) do update set
    ciclo=excluded.ciclo,
    periodo_id=excluded.periodo_id,
    grupo_id=excluded.grupo_id,
    asesor_docente_id=excluded.asesor_docente_id,
    boleta_folio=excluded.boleta_folio,
    boleta_documento_id=excluded.boleta_documento_id,
    boleta_matricula=excluded.boleta_matricula,
    boleta_periodo_id=excluded.boleta_periodo_id,
    boleta_periodo_confirmado=excluded.boleta_periodo_confirmado,
    boleta_entregada_folio=excluded.boleta_entregada_folio,
    boleta_entregada_documento_id=excluded.boleta_entregada_documento_id,
    credencial_folio=excluded.credencial_folio,
    credencial_matricula=excluded.credencial_matricula,
    credencial_nombre=excluded.credencial_nombre,
    credencial_frente_validada=excluded.credencial_frente_validada,
    credencial_reverso_validada=excluded.credencial_reverso_validada,
    acompanante_presente=excluded.acompanante_presente,
    acompanante_verificado=excluded.acompanante_verificado,
    acompanante_nombre=excluded.acompanante_nombre,
    acompanante_parentesco=excluded.acompanante_parentesco,
    acompanante_documento_tipo=excluded.acompanante_documento_tipo,
    acompanante_identificacion_validada=excluded.acompanante_identificacion_validada,
    observaciones=excluded.observaciones,
    estado='entregada',
    entregada_at=excluded.entregada_at,
    actualizado_por=excluded.actualizado_por,
    actualizado_at=now()
  returning * into v_entrega;

  insert into public.jaguar_entrega_boletas_eventos (
    entrega_id,config_id,alumno_id,actor_id,evento,detalles
  ) values (
    v_entrega.id,v_entrega.config_id,v_entrega.alumno_id,v_actor,'entrega_confirmada',
    coalesce(p_evento_detalles,'{}'::jsonb)
  );

  return v_entrega;
end;
$$;

revoke all on function public.jaguar_confirmar_entrega_boleta(jsonb,bigint,jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.jaguar_confirmar_entrega_boleta(jsonb,bigint,jsonb,jsonb) to service_role;

