import {audit} from '../lib/audit.js';
import {findCurrentDeliveryBoleta} from '../lib/boleta_delivery_match.js';

const deliveryManagers=['control_escolar','direccion_escolar'];
const fail=(message,status=400)=>Object.assign(new Error(message),{status});
async function read(query){
  const {data,error}=await query;
  if(error){console.error('Entrega de boletas:',error.code,error.message);throw fail('No se pudo consultar el módulo de entrega. Verifica la migración y el esquema.',503);}
  return data;
}
async function all(make){
  const rows=[];
  for(let offset=0;offset<20000;offset+=500){
    const page=await read(make().range(offset,offset+499));
    rows.push(...(page||[]));
    if((page||[]).length<500)return rows;
  }
  throw fail('La consulta excede el límite de seguridad.',413);
}
const norm=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9 ]/g,' ').replace(/\s+/g,' ').trim();
function nameMatches(expected,observed){
  const a=norm(expected),b=norm(observed);
  if(!a||!b)return false;
  if(a===b)return true;
  const aa=a.split(' ').filter(Boolean),bb=b.split(' ').filter(Boolean);
  const common=aa.filter(token=>bb.includes(token)).length;
  return common/Math.max(aa.length,bb.length)>=0.8;
}
function same(a,b){return String(a??'').trim().toUpperCase()===String(b??'').trim().toUpperCase();}
const DELIVERY_TIME_ZONE='America/Mexico_City';
function localClock(timeZone=DELIVERY_TIME_ZONE,now=new Date()){
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(now);
  const value=type=>parts.find(p=>p.type===type)?.value||'';
  return {date:value('year')+'-'+value('month')+'-'+value('day'),time:value('hour')+':'+value('minute')};
}
export function deliveryWindow(config,now=new Date()){
  const clock=localClock(config?.zona_horaria||DELIVERY_TIME_ZONE,now);
  if(config?.fecha_inicio&&clock.date<config.fecha_inicio)return {allowed:false,state:'programada',message:'La jornada todavía no inicia. Apertura: '+config.fecha_inicio+(config.hora_inicio?' a las '+String(config.hora_inicio).slice(0,5):'')+'.',...clock};
  if(config?.fecha_fin&&clock.date>config.fecha_fin)return {allowed:false,state:'vencida',message:'El periodo autorizado de entrega ya concluyó.',...clock};
  if(config?.hora_inicio&&clock.time<String(config.hora_inicio).slice(0,5))return {allowed:false,state:'programada',message:'La jornada abrirá hoy a las '+String(config.hora_inicio).slice(0,5)+'.',...clock};
  if(config?.hora_fin&&clock.time>=String(config.hora_fin).slice(0,5))return {allowed:false,state:'fuera_horario',message:'El horario de recepción terminó hoy a las '+String(config.hora_fin).slice(0,5)+'.',...clock};
  return {allowed:config?.estado==='abierta',state:config?.estado==='abierta'?'abierta':'cerrada',message:config?.estado==='abierta'?'Jornada disponible para registrar entregas.':'La jornada está cerrada.',...clock};
}
async function currentCycle(db){
  const rows=await all(()=>db.from('periodos_escolares').select('id,ciclo_escolar,es_periodo_actual,activo').eq('es_periodo_actual',true).order('id',{ascending:false}));
  if(rows.length===1&&rows[0].ciclo_escolar)return rows[0].ciclo_escolar;
  const fallback=await read(db.from('periodos_escolares').select('ciclo_escolar').eq('activo',true).order('id',{ascending:false}).limit(1).maybeSingle());
  if(!fallback?.ciclo_escolar)throw fail('No existe un ciclo escolar activo inequívoco.',409);
  return fallback.ciclo_escolar;
}
async function teacherFor(db,user){
  const teacher=await read(db.from('docentes').select('id,nombre_completo,activo,estado_profesional').eq('auth_user_id',user.id).maybeSingle());
  if(!teacher||teacher.activo===false||teacher.estado_profesional==='inactivo')throw fail('No existe un perfil docente activo para esta cuenta.',403);
  return teacher;
}
async function configDetails(db,config){
  if(!config)return null;
  const [groups,period,previous]=await Promise.all([
    all(()=>db.from('jaguar_entrega_boletas_grupos').select('grupo_id,grupos(id,clave,grado,letra,turno,activo)').eq('config_id',config.id).order('grupo_id')),
    read(db.from('periodos_escolares').select('id,nombre,ciclo_escolar,numero_periodo').eq('id',config.periodo_id).maybeSingle()),
    config.boleta_previa_periodo_id?read(db.from('periodos_escolares').select('id,nombre,ciclo_escolar,numero_periodo').eq('id',config.boleta_previa_periodo_id).maybeSingle()):Promise.resolve(null)
  ]);
  return {...config,periodo:period,periodo_previo:previous,grupos:(groups||[]).map(x=>x.grupos).filter(Boolean)};
}
async function managerConfig(db,cycle){
  const configs=await all(()=>db.from('jaguar_entrega_boletas_config').select('*').eq('ciclo',cycle).order('periodo_id',{ascending:false}));
  const periods=await all(()=>db.from('periodos_escolares').select('id,nombre,ciclo_escolar,numero_periodo,fecha_inicio,fecha_fin,es_periodo_actual').order('id',{ascending:false}).limit(60));
  const groups=await all(()=>db.from('grupos').select('id,clave,grado,letra,turno,activo').eq('activo',true).order('id'));
  const detailed=[];
  for(const config of configs)detailed.push(await configDetails(db,config));
  return {cycle,periods,groups,configs:detailed};
}
async function deliveryHome(db,user,profile,cycle){
  const manager=deliveryManagers.includes(profile.rol);
  let teacher=null,assigned=[];
  if(!manager){
    if(profile.rol!=='docente')throw fail('Este módulo es exclusivo de Control Escolar, Dirección y asesores.',403);
    teacher=await teacherFor(db,user);
    assigned=await all(()=>db.from('jaguar_tutoria_asesores').select('grupo_id').eq('ciclo',cycle).eq('docente_id',teacher.id).order('grupo_id'));
  }
  const configs=await all(()=>{let q=db.from('jaguar_entrega_boletas_config').select('*').eq('ciclo',cycle).order('periodo_id',{ascending:false});return q;});
  const config=(manager?configs.find(x=>x.estado==='abierta')||configs[0]:configs.find(x=>x.estado==='abierta'))||null;
  if(!config)return {cycle,manager,teacher,config:null,groups:[],students:[],deliveries:[],window:null};
  const detail=await configDetails(db,config);
  const allowedIds=manager?detail.grupos.map(g=>Number(g.id)):assigned.map(g=>Number(g.grupo_id)).filter(id=>detail.grupos.some(g=>Number(g.id)===id));
  const groups=detail.grupos.filter(g=>allowedIds.includes(Number(g.id)));
  if(!groups.length)return {cycle,manager,teacher,config:detail,groups:[],students:[],deliveries:[]};
  const students=await all(()=>db.from('alumnos').select('id,nombre_completo,matricula,grupo_id,activo,grupos(id,clave,grado,letra,turno)').eq('activo',true).in('grupo_id',allowedIds).order('nombre_completo'));
  const deliveries=await all(()=>db.from('jaguar_entrega_boletas').select('id,alumno_id,grupo_id,asesor_docente_id,boleta_folio,boleta_entregada_folio,credencial_folio,estado,entregada_at,acompanante_presente,acompanante_verificado,acompanante_nombre,acompanante_parentesco,acompanante_documento_tipo,credencial_matricula,credencial_nombre,alumnos!jaguar_entrega_boletas_alumno_id_fkey(nombre_completo,matricula),grupos!jaguar_entrega_boletas_grupo_id_fkey(clave),docentes!jaguar_entrega_boletas_asesor_docente_id_fkey(nombre_completo)').eq('config_id',config.id).in('grupo_id',allowedIds).order('entregada_at',{ascending:false}));
  const studentIds=students.map(s=>Number(s.id));
  const cycleStartRow=await read(db.from('periodos_escolares').select('fecha_inicio').eq('ciclo_escolar',cycle).order('fecha_inicio',{ascending:true}).limit(1).maybeSingle());
  const cycleStart=cycleStartRow?.fecha_inicio?new Date(cycleStartRow.fecha_inicio).getTime():0;
  const documents=studentIds.length?await all(()=>db.from('documentos_verificables').select('id,folio,alumno_id,fecha_emision,datos_publicos').eq('tipo','boleta').eq('estado','valido').in('alumno_id',studentIds).order('fecha_emision',{ascending:false}).order('id',{ascending:false})): [];
  const [equivalencias,antecedents]=studentIds.length?await Promise.all([
    all(()=>db.from('documentos_verificables').select('id,folio,alumno_id,fecha_emision,datos_publicos').eq('tipo','equivalencia_calificaciones').eq('estado','valido').in('alumno_id',studentIds).order('fecha_emision',{ascending:false})),
    all(()=>db.from('jaguar_antecedentes_academicos').select('id,alumno_id,ciclo,periodo_id,tipo_antecedente,documento_verificable_id,observaciones').eq('ciclo',cycle).eq('periodo_id',config.periodo_id).in('alumno_id',studentIds))
  ]):[[],[]];
  const currentBoletas=students.map(student=>{
    const doc=findCurrentDeliveryBoleta(documents,student.id,cycle,config.periodo_id,cycleStart);
    return doc?{alumno_id:student.id,folio:doc.folio,documento_id:doc.id,fecha_emision:doc.fecha_emision}:null;
  }).filter(Boolean);
  return {cycle,manager,teacher,config:detail,groups,students,deliveries,currentBoletas,equivalencias,antecedents,window:deliveryWindow(config)};
}
async function saveConfig(db,user,profile,body,req,cycle){
  if(!deliveryManagers.includes(profile.rol))throw fail('Solo Control Escolar o Dirección puede configurar la entrega.',403);
  const periodId=Number(body.periodo_id||0),previousId=Number(body.boleta_previa_periodo_id||0)||null;
  if(!periodId)throw fail('Selecciona el periodo cuya boleta se entregará.');
  const period=await read(db.from('periodos_escolares').select('id,ciclo_escolar,fecha_inicio,fecha_fin').eq('id',periodId).maybeSingle());
  if(!period||period.ciclo_escolar!==cycle)throw fail('El periodo de entrega debe pertenecer al ciclo escolar activo.',409);
  if(previousId){
    const previous=await read(db.from('periodos_escolares').select('id,ciclo_escolar,fecha_inicio,fecha_fin').eq('id',previousId).maybeSingle());
    if(!previous)throw fail('El periodo de la boleta anterior no existe.',404);
    if(Number(previous.id)===Number(period.id))throw fail('La boleta anterior debe pertenecer a un periodo distinto.',409);
    if(period.fecha_inicio&&previous.fecha_fin&&new Date(previous.fecha_fin).getTime()>new Date(period.fecha_inicio).getTime())throw fail('El periodo de la boleta anterior no puede ser posterior al periodo de entrega.',409);
  }
  const groupIds=[...new Set((Array.isArray(body.grupo_ids)?body.grupo_ids:[]).map(Number).filter(x=>Number.isSafeInteger(x)&&x>0))];
  if(!groupIds.length)throw fail('Selecciona al menos un grupo.');
  const groups=await all(()=>db.from('grupos').select('id').eq('activo',true).in('id',groupIds));
  if(groups.length!==groupIds.length)throw fail('Uno o más grupos ya no están activos.',409);
  const state=['borrador','abierta','cerrada'].includes(body.estado)?body.estado:'borrador';
  const fechaInicio=body.fecha_inicio||null,fechaFin=body.fecha_fin||null;
  const horaInicio=String(body.hora_inicio||'').trim()||null,horaFin=String(body.hora_fin||'').trim()||null;
  if(fechaInicio&&fechaFin&&fechaFin<fechaInicio)throw fail('La fecha de cierre no puede ser anterior al inicio.');
  if((horaInicio&&!horaFin)||(!horaInicio&&horaFin))throw fail('Configura tanto la hora de apertura como la de cierre, o deja ambas vacías.');
  if(horaInicio&&(!/^([01]\\d|2[0-3]):[0-5]\\d$/.test(horaInicio)||!/^([01]\\d|2[0-3]):[0-5]\\d$/.test(horaFin)||horaFin<=horaInicio))throw fail('El horario debe ser válido y la hora de cierre posterior a la apertura.');
  const zonaHoraria=body.zona_horaria==='America/Mexico_City'?'America/Mexico_City':DELIVERY_TIME_ZONE;
  const existing=await read(db.from('jaguar_entrega_boletas_config').select('*').eq('ciclo',cycle).eq('periodo_id',periodId).maybeSingle());
  if(existing){
    const deliveries=await read(db.from('jaguar_entrega_boletas').select('id').eq('config_id',existing.id).limit(1));
    if((deliveries||[]).length>0){
      const currentGroups=await all(()=>db.from('jaguar_entrega_boletas_grupos').select('grupo_id').eq('config_id',existing.id).order('grupo_id'));
      const oldIds=currentGroups.map(x=>Number(x.grupo_id)).sort((a,b)=>a-b),newIds=[...groupIds].sort((a,b)=>a-b);
      const sameGroups=oldIds.length===newIds.length&&oldIds.every((x,i)=>x===newIds[i]);
      const sameRules=Number(existing.boleta_previa_periodo_id||0)===Number(previousId||0)&&existing.requiere_boleta_previa===(body.requiere_boleta_previa!==false)&&existing.requiere_credencial_frente===(body.requiere_credencial_frente!==false)&&existing.requiere_credencial_reverso===(body.requiere_credencial_reverso!==false)&&existing.requiere_identificacion_acompanante===(body.requiere_identificacion_acompanante!==false);
      if(!sameGroups||!sameRules)throw fail('La jornada ya tiene entregas. Solo puedes cambiar su estado o fechas; los grupos y requisitos quedan congelados para conservar la auditoría.',409);
      const updated=await read(db.from('jaguar_entrega_boletas_config').update({fecha_inicio:fechaInicio,fecha_fin:fechaFin,hora_inicio:horaInicio,hora_fin:horaFin,zona_horaria:zonaHoraria,estado:state,actualizado_por:user.id,actualizado_at:new Date().toISOString()}).eq('id',existing.id).select('*').single());
      await audit(db,{userId:user.id,role:profile.rol,action:'actualizar_estado_entrega_boletas',module:'control_escolar',entity:'jaguar_entrega_boletas_config',entityId:updated.id,description:'Se actualizó estado o fechas de una jornada con entregas registradas.',before:existing,after:updated,req});
      return {config:await configDetails(db,updated)};
    }
  }
  const saved=await read(db.from('jaguar_entrega_boletas_config').upsert({
    ciclo:cycle,periodo_id:periodId,boleta_previa_periodo_id:previousId,fecha_inicio:fechaInicio,fecha_fin:fechaFin,hora_inicio:horaInicio,hora_fin:horaFin,zona_horaria:zonaHoraria,estado:state,
    requiere_boleta_previa:body.requiere_boleta_previa!==false,
    requiere_credencial_frente:body.requiere_credencial_frente!==false,
    requiere_credencial_reverso:body.requiere_credencial_reverso!==false,
    requiere_identificacion_acompanante:body.requiere_identificacion_acompanante!==false,
    identificacion_acompanante_opcional:body.requiere_identificacion_acompanante===false,
    actualizado_por:user.id,actualizado_at:new Date().toISOString(),
    ...(existing?{}:{creado_por:user.id})
  },{onConflict:'ciclo,periodo_id'}).select('*').single());
  await read(db.from('jaguar_entrega_boletas_grupos').delete().eq('config_id',saved.id));
  await read(db.from('jaguar_entrega_boletas_grupos').insert(groupIds.map(grupo_id=>({config_id:saved.id,grupo_id}))));
  await audit(db,{userId:user.id,role:profile.rol,action:'configurar_entrega_boletas',module:'control_escolar',entity:'jaguar_entrega_boletas_config',entityId:saved.id,description:'Configuración de entrega de boletas actualizada.',after:{...saved,grupo_ids:groupIds},req});
  return {config:await configDetails(db,saved)};
}
async function verifyDocument(db,folio,type,student,{allowRenewed=false}={}){
  const clean=String(folio||'').trim();
  if(!clean)throw fail(type==='boleta'?'Captura el folio de la boleta anterior.':'Captura el folio del reverso de la credencial.');
  const doc=await read(db.from('documentos_verificables').select('id,folio,tipo,estado,alumno_id,fecha_emision,datos_publicos').eq('folio',clean).maybeSingle());
  const renewed=allowRenewed&&doc?.estado==='cancelado'&&doc?.datos_publicos?.baja?.motivo==='renovación';
  if(!doc||doc.tipo!==type||(doc.estado!=='valido'&&!renewed)||Number(doc.alumno_id)!==Number(student.id))throw fail('El folio no corresponde a un documento vigente de este alumno.',409);
  if(doc.fecha_expiracion&&new Date(doc.fecha_expiracion).getTime()<Date.now())throw fail('El documento está vencido y no puede utilizarse para validar la entrega.',409);
  const publicStudent=doc.datos_publicos?.alumno||{};
  if(publicStudent.matricula&&!same(publicStudent.matricula,student.matricula))throw fail('La matrícula del documento no coincide con el expediente.',409);
  if(publicStudent.nombre&&!nameMatches(student.nombre_completo,publicStudent.nombre))throw fail('El nombre del documento no coincide con el expediente.',409);
  return doc;
}
async function confirmDelivery(db,user,profile,body,req,cycle){
  if(profile.rol!=='docente')throw fail('La confirmación de entrega corresponde al asesor asignado.',403);
  const teacher=await teacherFor(db,user);
  const configId=Number(body.config_id||0),groupId=Number(body.grupo_id||0),studentId=Number(body.alumno_id||0);
  if(!configId||!groupId||!studentId)throw fail('Selecciona el grupo y el alumno.');
  const config=await read(db.from('jaguar_entrega_boletas_config').select('*').eq('id',configId).eq('ciclo',cycle).eq('estado','abierta').maybeSingle());
  if(!config)throw fail('La jornada de entrega no está abierta.',409);
  const windowState=deliveryWindow(config);
  if(!windowState.allowed)throw fail(windowState.message,409);
  const groupLink=await read(db.from('jaguar_entrega_boletas_grupos').select('grupo_id').eq('config_id',config.id).eq('grupo_id',groupId).maybeSingle());
  if(!groupLink)throw fail('Este grupo no participa en la jornada.',403);
  const advisor=await read(db.from('jaguar_tutoria_asesores').select('docente_id').eq('ciclo',cycle).eq('grupo_id',groupId).maybeSingle());
  if(Number(advisor?.docente_id)!==Number(teacher.id))throw fail('No eres el asesor vigente de este grupo.',403);
  const existing=await read(db.from('jaguar_entrega_boletas').select('id,estado,boleta_folio,boleta_documento_id,boleta_entregada_folio,boleta_entregada_documento_id').eq('config_id',config.id).eq('alumno_id',studentId).maybeSingle());
  if(existing?.estado==='entregada')throw fail('La entrega de este alumno ya está registrada. Solicita a Control Escolar una reapertura si se trata de una corrección.',409);
  const student=await read(db.from('alumnos').select('id,nombre_completo,matricula,grupo_id,activo').eq('id',studentId).eq('grupo_id',groupId).maybeSingle());
  if(!student||student.activo===false)throw fail('El alumno no pertenece al grupo o está inactivo.',404);
  const antecedent=await read(db.from('jaguar_antecedentes_academicos').select('tipo_antecedente,documento_verificable_id').eq('alumno_id',studentId).eq('ciclo',cycle).eq('periodo_id',config.periodo_id).maybeSingle());
  const antecedentType=antecedent?.tipo_antecedente||null;
  if(antecedentType==='pendiente_revision')throw fail('Control Escolar aún no define el antecedente académico de este alumno.',409);
  const requirePrevious=antecedentType==='sin_antecedente'?false:['boleta_jaguar','equivalencia'].includes(antecedentType)?true:config.requiere_boleta_previa;
  if(requirePrevious&&body.boleta_confirmada!==true)throw fail('Confirma que revisaste el antecedente académico presentado.',409);
  if(config.requiere_credencial_frente&&body.credencial_frente_confirmada!==true)throw fail('Confirma que revisaste el frente de la credencial.',409);
  if(config.requiere_credencial_reverso&&body.credencial_reverso_confirmada!==true)throw fail('Confirma que revisaste el reverso de la credencial.',409);
  const credentialMatricula=String(body.credencial_matricula||'').trim();
  const credentialName=String(body.credencial_nombre||'').trim();
  const credentialBackMatricula=String(body.credencial_codigo_matricula||'').trim();
  if(config.requiere_credencial_frente&&!credentialName)throw fail('Captura o corrige el nombre leído del frente de la credencial.',409);
  if(config.requiere_credencial_reverso&&!credentialBackMatricula)throw fail('Captura o corrige la matrícula/código leído del reverso de la credencial.',409);
  if(config.requiere_credencial_frente&&config.requiere_credencial_reverso&&!same(credentialMatricula,credentialBackMatricula))throw fail('La matrícula del frente no coincide con el código del reverso de la credencial.',409);
  if(config.requiere_credencial_frente&&(!credentialMatricula||!same(credentialMatricula,student.matricula)))throw fail('La matrícula de la credencial no coincide. Corrige el dato leído y vuelve a validar.',409);
  if(credentialName&&!nameMatches(student.nombre_completo,credentialName))throw fail('El nombre de la credencial no coincide. Revisa la fotografía y corrige el texto.',409);
  let credentialDoc=null;
  if(config.requiere_credencial_reverso)credentialDoc=await verifyDocument(db,body.credencial_folio,'credencial',student);
  const guardianName=String(body.acompanante_nombre||'').trim().slice(0,120);
  const guardianRelation=String(body.acompanante_parentesco||'').trim().slice(0,40);
  const guardianDocumentType=String(body.acompanante_documento_tipo||'').trim();
  const guardianTypes=['INE/IFE','Pasaporte','Licencia de conducir','Cédula profesional','Otra identificación oficial'];
  if(config.requiere_identificacion_acompanante&&body.acompanante_presente!==true)throw fail('La jornada requiere que se presente el padre, madre o tutor con identificación.',409);
  if(body.acompanante_presente===true){
    if(body.acompanante_verificado!==true||body.acompanante_identificacion_validada!==true)throw fail('Fotografía y confirma la revisión de la identificación del padre, madre o tutor.',409);
    if(guardianName.length<5||!guardianRelation||!guardianTypes.includes(guardianDocumentType))throw fail('Captura el nombre, parentesco y tipo de identificación del acompañante.',409);
  }
  let boletaDoc=null;
  const boletaName=String(body.boleta_nombre||'').trim();
  const previousType=antecedentType==='equivalencia'?'equivalencia_calificaciones':'boleta';
  if(requirePrevious&&previousType==='boleta'&&!boletaName)throw fail('Captura o corrige el nombre del alumno que aparece en la boleta anterior.',409);
  const allowRenewed=existing?.estado==='reabierta'&&!!existing.boleta_documento_id&&String(body.boleta_folio||'').trim()===String(existing.boleta_folio||'');
  if(requirePrevious){
    boletaDoc=await verifyDocument(db,body.boleta_folio,previousType,student,{allowRenewed:previousType==='boleta'&&allowRenewed});
    if(previousType==='boleta'){
      if(allowRenewed&&(Number(boletaDoc.id)!==Number(existing.boleta_documento_id)||boletaDoc.datos_publicos?.baja?.sustituido_por!==existing.boleta_entregada_folio))throw fail('La boleta anterior cancelada no corresponde a la renovación registrada. Solicita revisión de Control Escolar.',409);
      if(!same(boletaName,student.nombre_completo))throw fail('El nombre leído de la boleta no coincide con el alumno seleccionado.',409);
      const registeredName=String(boletaDoc.datos_publicos?.alumno?.nombre||'').trim();
      if(registeredName&&!same(boletaName,registeredName))throw fail('El nombre de la boleta no coincide con el registro documental original.',409);
      const boletaMatricula=String(body.boleta_matricula||'').trim();
      if(!boletaMatricula||!same(boletaMatricula,student.matricula))throw fail('La matrícula extraída de la boleta no coincide con el alumno.',409);
      if(config.boleta_previa_periodo_id){
        const period=await read(db.from('periodos_escolares').select('id,nombre,ciclo_escolar').eq('id',config.boleta_previa_periodo_id).maybeSingle());
        if(!period)throw fail('El periodo de referencia configurado ya no existe.',409);
        const periodIds=(boletaDoc.datos_publicos?.periodos||[]).map(p=>Number(p.id)).filter(Number.isFinite);
        if(periodIds.length&&!periodIds.includes(Number(period.id)))throw fail('El folio es auténtico, pero no corresponde al periodo anterior solicitado.',409);
        if(!periodIds.length&&(!body.boleta_periodo_confirmado||Number(body.boleta_periodo_id)!==Number(period.id)))throw fail('La boleta es auténtica, pero el periodo no está disponible en su registro histórico. Confirma visualmente el periodo impreso y selecciona el periodo configurado.',409);
      }
      if(body.boleta_retirada!==true)throw fail('Confirma que la boleta anterior fue recibida para renovación; al completar la entrega quedará cancelada.',409);
    }else if(Number(boletaDoc.id)!==Number(antecedent.documento_verificable_id))throw fail('La equivalencia no coincide con el antecedente autorizado por Control Escolar.',409);
  }
  const cycleStartRow=await read(db.from('periodos_escolares').select('fecha_inicio').eq('ciclo_escolar',cycle).order('fecha_inicio',{ascending:true}).limit(1).maybeSingle());
  const cycleStart=cycleStartRow?.fecha_inicio?new Date(cycleStartRow.fecha_inicio).getTime():0;
  const currentDocuments=await all(()=>db.from('documentos_verificables').select('id,folio,alumno_id,fecha_emision,datos_publicos').eq('alumno_id',student.id).eq('tipo','boleta').eq('estado','valido').order('fecha_emision',{ascending:false}).order('id',{ascending:false}).limit(100));
  const currentBoletaDoc=findCurrentDeliveryBoleta(currentDocuments,student.id,cycle,config.periodo_id,cycleStart);
  if(!currentBoletaDoc)throw fail('No se encontró una boleta vigente emitida para el periodo de entrega. Control Escolar debe generar primero la boleta actual.',409);
  const now=new Date().toISOString();
  const row={
    config_id:config.id,ciclo:cycle,periodo_id:config.periodo_id,alumno_id:student.id,grupo_id:groupId,asesor_docente_id:teacher.id,
    boleta_folio:boletaDoc?.folio||null,boleta_documento_id:boletaDoc?.id||null,boleta_matricula:body.boleta_matricula||null,
    boleta_periodo_id:previousType==='boleta'&&requirePrevious?(config.boleta_previa_periodo_id||null):null,boleta_periodo_confirmado:body.boleta_periodo_confirmado===true,
    boleta_entregada_folio:currentBoletaDoc.folio,boleta_entregada_documento_id:currentBoletaDoc.id,
    credencial_folio:credentialDoc?.folio||null,credencial_matricula:credentialMatricula||null,
    credencial_frente_validada:config.requiere_credencial_frente&&body.credencial_frente_confirmada===true,credencial_reverso_validada:config.requiere_credencial_reverso&&body.credencial_reverso_confirmada===true,
    acompanante_presente:body.acompanante_presente===true,acompanante_verificado:body.acompanante_presente===true&&body.acompanante_verificado===true,acompanante_nombre:body.acompanante_presente===true?guardianName:null,acompanante_parentesco:body.acompanante_presente===true?guardianRelation:null,acompanante_documento_tipo:body.acompanante_presente===true?guardianDocumentType:null,acompanante_identificacion_validada:body.acompanante_presente===true&&body.acompanante_identificacion_validada===true,
    observaciones:String(body.observaciones||'').trim().slice(0,500)||null,estado:'entregada',entregada_at:now,creado_por:user.id,actualizado_por:user.id,actualizado_at:now
  };
  const rpcResult=await read(db.rpc('jaguar_confirmar_entrega_boleta',{p_entrega:row,p_documento_anterior_id:null,p_documento_anterior_datos:null,p_evento_detalles:{boleta_anterior_folio:row.boleta_folio,boleta_entregada_folio:row.boleta_entregada_folio,boleta_anterior_recibida_fisicamente:!!boletaDoc,credencial_folio:row.credencial_folio,frente_validado:row.credencial_frente_validada,reverso_validado:row.credencial_reverso_validada,acompanante_presente:row.acompanante_presente,acompanante_identificacion_validada:row.acompanante_identificacion_validada,acompanante_parentesco:row.acompanante_parentesco}}));
  const saved=Array.isArray(rpcResult)?rpcResult[0]:rpcResult;
  await audit(db,{userId:user.id,role:profile.rol,action:'entrega_boleta_confirmada',module:'tutoria',entity:'jaguar_entrega_boletas',entityId:saved.id,description:`Entrega de boleta confirmada para ${student.matricula}.`,after:{estado:saved.estado,boleta_anterior_folio:row.boleta_folio,boleta_entregada_folio:row.boleta_entregada_folio,credencial_folio:row.credencial_folio},req});
  return saved;
}
async function reopenDelivery(db,user,profile,body,req){
  if(!deliveryManagers.includes(profile.rol))throw fail('Solo Control Escolar o Dirección puede reabrir una entrega.',403);
  const id=Number(body.entrega_id||0),reason=String(body.motivo||'').trim().slice(0,500);
  if(!id||reason.length<8)throw fail('Indica la entrega y un motivo detallado para reabrirla.');
  const existing=await read(db.from('jaguar_entrega_boletas').select('*').eq('id',id).maybeSingle());
  if(!existing)throw fail('Entrega no encontrada.',404);
  const updated=await read(db.from('jaguar_entrega_boletas').update({estado:'reabierta',actualizado_por:user.id,actualizado_at:new Date().toISOString()}).eq('id',id).select('*').single());
  await read(db.from('jaguar_entrega_boletas_eventos').insert({entrega_id:id,config_id:existing.config_id,alumno_id:existing.alumno_id,actor_id:user.id,evento:'entrega_reabierta',motivo:reason,detalles:{estado_anterior:existing.estado}}));
  await audit(db,{userId:user.id,role:profile.rol,action:'entrega_boleta_reabierta',module:'control_escolar',entity:'jaguar_entrega_boletas',entityId:id,description:reason,before:existing,after:updated,req});
  return updated;
}
async function cancelDocument(db,user,profile,body,req){
  if(!deliveryManagers.includes(profile.rol))throw fail('Solo Control Escolar o Dirección puede dar de baja un documento.',403);
  const folio=String(body.folio||'').trim(),reason=String(body.motivo||'').trim().slice(0,300);
  if(!folio||reason.length<4)throw fail('Captura el folio y el motivo de baja.');
  const doc=await read(db.from('documentos_verificables').select('*').eq('folio',folio).maybeSingle());
  if(!doc||!['boleta','credencial'].includes(doc.tipo))throw fail('No se encontró una boleta o credencial verificable con ese folio.',404);
  if(doc.estado!=='valido')throw fail('El documento ya no está vigente.',409);
  const payload={...(doc.datos_publicos||{}),baja:{motivo:reason,fecha:new Date().toISOString(),actor_rol:profile.rol,sustituido_por:String(body.sustituido_por||'').trim()||null}};
  const updated=await read(db.from('documentos_verificables').update({estado:'cancelado',datos_publicos:payload,updated_by:user.id}).eq('id',doc.id).eq('estado','valido').select('id,folio,tipo,estado,datos_publicos').single());
  await audit(db,{userId:user.id,role:profile.rol,action:'documento_verificable_baja',module:'archivo_escolar',entity:'documentos_verificables',entityId:doc.id,description:`Baja de ${doc.tipo} ${folio}: ${reason}`,before:{estado:doc.estado},after:{estado:updated.estado,baja:payload.baja},req});
  return updated;
}
export async function handleBoletaDelivery(req,res,{user,profile,adminClient:db}){
  const q=req.query||{},body=req.body||{};
  const view=String(q.view||'');
  const action=String(body.action||'');
  const isDeliveryView=['deliveryHome','deliveryConfig'].includes(view);
  const isDeliveryAction=['deliveryConfig','deliveryConfirm','deliveryReopen','documentCancel'].includes(action);
  if(!isDeliveryView&&!isDeliveryAction)return null;
  if(!profile?.activo||!['docente','control_escolar','direccion_escolar'].includes(profile.rol))throw fail('Permiso insuficiente.',403);
  const cycle=await currentCycle(db);
  if(req.method==='GET'&&view==='deliveryConfig'){
    if(!deliveryManagers.includes(profile.rol))throw fail('Solo Control Escolar o Dirección puede configurar la jornada.',403);
    return res.status(200).json({ok:true,data:await managerConfig(db,cycle)});
  }
  if(req.method==='GET'&&view==='deliveryHome')return res.status(200).json({ok:true,data:await deliveryHome(db,user,profile,cycle)});
  if(req.method==='POST'&&action==='deliveryConfig'){
    const result=await saveConfig(db,user,profile,body,req,cycle);
    return res.status(200).json({ok:true,data:result,message:'Configuración de entrega guardada.'});
  }
  if(req.method==='POST'&&action==='deliveryConfirm'){
    const result=await confirmDelivery(db,user,profile,body,req,cycle);
    return res.status(200).json({ok:true,data:result,message:'Entrega registrada correctamente.'});
  }
  if(req.method==='POST'&&action==='deliveryReopen'){
    const result=await reopenDelivery(db,user,profile,body,req);
    return res.status(200).json({ok:true,data:result,message:'Entrega reabierta.'});
  }
  if(req.method==='POST'&&action==='documentCancel'){
    const result=await cancelDocument(db,user,profile,body,req);
    return res.status(200).json({ok:true,data:result,message:'Documento dado de baja.'});
  }
  throw fail('Operación de entrega no reconocida.',400);
}
