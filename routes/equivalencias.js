import crypto from 'node:crypto';
import {requireRoles} from '../lib/_admin.js';
import {audit} from '../lib/audit.js';
import {sortInstitutionalPeople} from '../lib/institutional_names.js';

const ROLES=['control_escolar','direccion_escolar'];
const fail=(message,status=400)=>Object.assign(new Error(message),{status});
async function read(query){const {data,error}=await query;if(error){console.error('Equivalencias Jaguar:',error.code,error.message);throw fail('No se pudo consultar o guardar la equivalencia. Comprueba que la migración esté instalada.',503);}return data;}
function originOK(req){const origin=req.headers?.origin,host=req.headers?.['x-forwarded-host']||req.headers?.host;if(!origin||!host)return false;try{return new URL(origin).host===host;}catch{return false;}}
function trunc1(n){return Math.floor(Number(n)*10)/10;}
function normalizeRows(raw){
 if(!Array.isArray(raw)||!raw.length)throw fail('Agrega al menos una asignatura.');
 return raw.map((r,i)=>{
  const subject=String(r?.asignatura||'').trim().slice(0,160);
  const grades=Array.isArray(r?.calificaciones)?r.calificaciones.map(v=>{if(v===null||v===undefined||String(v).trim()==='')return null;const n=Number(v);if(!Number.isFinite(n)||n<0||n>10)throw fail('La calificación de '+(subject||'la asignatura '+(i+1))+' debe estar entre 0 y 10.');return n;}):[];
  const valid=grades.filter(v=>v!==null);
  if(!subject)throw fail('Escribe el nombre de la asignatura en la fila '+(i+1)+'.');
  if(!valid.length)throw fail('Captura al menos una calificación para '+subject+'.');
  const exact=valid.reduce((a,b)=>a+b,0)/valid.length;
  return {asignatura:subject,numero_periodos:valid.length,calificaciones:grades,promedio_exacto:exact,promedio:trunc1(exact)};
 });
}
async function currentContext(db){
 const current=await read(db.from('periodos_escolares').select('id,nombre,ciclo_escolar,numero_periodo,fecha_inicio,fecha_fin').eq('es_periodo_actual',true).order('id',{ascending:false}).limit(1));
 const cycle=current?.[0]?.ciclo_escolar||null;
 const periods=cycle?await read(db.from('periodos_escolares').select('id,nombre,ciclo_escolar,numero_periodo,fecha_inicio,fecha_fin,es_periodo_actual').eq('ciclo_escolar',cycle).order('numero_periodo').order('id')):[];
 const [students,institution]=await Promise.all([
  read(db.from('alumnos').select('id,nombre_completo,matricula,grupo_id,grado_ingreso,activo,grupos(id,clave,grado,turno)').eq('activo',true).order('nombre_completo').limit(5000)),
  read(db.from('institucion_config').select('nombre_institucion,siglas,cct,clave_rvoe,lema,entidad,direccion,color_primary,color_accent').eq('id',1).maybeSingle())
 ]);
 return {cycle,periods,students:sortInstitutionalPeople(students),institution:institution||{nombre_institucion:'Instituto Tecnológico e Histórico Latinoamericano',siglas:'ITHLA',cct:'15USU0128X',clave_rvoe:'RVOE SEP-2024-0482',lema:'Scientia, Humanitas et Progressum',entidad:'Estado de México'}};
}
async function bootstrap(db){
 const ctx=await currentContext(db);
 const [equivalencias,antecedentes]=await Promise.all([
  read(db.from('jaguar_equivalencias_calificaciones').select('id,folio,alumno_id,grupo_id,ciclo,periodo_destino_id,grado_destino,escuela_procedencia,tipo_antecedente,asignaturas,promedio_general,firmante_nombre,firmante_cargo,documento_verificable_id,estado,created_at,alumnos(nombre_completo,matricula),grupos(clave)').order('created_at',{ascending:false}).limit(500)),
  read(db.from('jaguar_antecedentes_academicos').select('id,alumno_id,ciclo,periodo_id,tipo_antecedente,documento_verificable_id,observaciones,updated_at').eq('ciclo',ctx.cycle||'').order('updated_at',{ascending:false}).limit(3000))
 ]);
 return {...ctx,equivalencias,antecedentes};
}
async function saveEquivalence(db,user,profile,b,req){
 const studentId=Number(b.alumno_id),periodId=Number(b.periodo_destino_id);
 if(!Number.isSafeInteger(studentId)||studentId<1||!Number.isSafeInteger(periodId)||periodId<1)throw fail('Selecciona al alumno y el periodo al que se incorporará.');
 const student=await read(db.from('alumnos').select('id,nombre_completo,matricula,grupo_id,activo,grupos(id,clave,grado,turno)').eq('id',studentId).maybeSingle());
 if(!student||student.activo===false)throw fail('El alumno seleccionado no está activo.',404);
 const period=await read(db.from('periodos_escolares').select('id,nombre,ciclo_escolar,numero_periodo').eq('id',periodId).maybeSingle());
 if(!period)throw fail('El periodo de destino no existe.',404);
 const rows=normalizeRows(b.asignaturas);
 const exactGeneral=rows.reduce((sum,r)=>sum+r.promedio_exacto,0)/rows.length;
 const source=String(b.escuela_procedencia||'').trim().slice(0,180);
 const signer=String(b.firmante_nombre||'').trim().slice(0,140);
 const signerTitle=String(b.firmante_cargo||'Secretaría Escolar').trim().slice(0,100);
 if(source.length<3)throw fail('Indica la institución de procedencia del alumno.');
 if(signer.length<5)throw fail('Captura el nombre de quien firma por Secretaría Escolar.');
 const cycle=period.ciclo_escolar;
 const folio='ITHLA-EQ-'+new Date().getFullYear()+'-'+crypto.randomBytes(5).toString('hex').toUpperCase();
 const token=crypto.randomBytes(32).toString('base64url');
 const institution=await read(db.from('institucion_config').select('*').eq('id',1).maybeSingle());
 const publicData={
  institucion:{nombre_institucion:institution?.nombre_institucion||'Instituto Tecnológico e Histórico Latinoamericano',siglas:institution?.siglas||'ITHLA',cct:institution?.cct||'15USU0128X',rvoe:institution?.clave_rvoe||'RVOE SEP-2024-0482',lema:institution?.lema||'Scientia, Humanitas et Progressum'},
  alumno:{nombre:student.nombre_completo,matricula:student.matricula,grado:student.grupos?.grado||student.grado_ingreso,grupo:student.grupos?.clave||'',ciclo:cycle},
  equivalencia:{folio,escuela_procedencia:source,periodo_destino:period.nombre,promedio_general:trunc1(exactGeneral),promedio_general_exacto:exactGeneral,firmante_nombre:signer,firmante_cargo:signerTitle},
  detalle:rows.slice(0,20).map(r=>({label:r.asignatura,value:'Promedio '+r.promedio.toFixed(1)+' · '+r.numero_periodos+' periodos'}))
 };
 const doc=await read(db.from('documentos_verificables').insert({folio,tipo:'equivalencia_calificaciones',titulo:'Equivalencia de calificaciones',alumno_id:student.id,token_hash:crypto.createHash('sha256').update(token).digest('hex'),datos_publicos:publicData,estado:'valido',created_by:user.id,updated_by:user.id}).select('id,folio,tipo,titulo,fecha_emision,estado').single());
 try{
  const saved=await read(db.from('jaguar_equivalencias_calificaciones').insert({folio,alumno_id:student.id,grupo_id:student.grupo_id,ciclo:cycle,periodo_destino_id:period.id,grado_destino:student.grupos?.grado||student.grado_ingreso||null,escuela_procedencia:source,tipo_antecedente:'externo',asignaturas:rows,promedio_general:exactGeneral,firmante_nombre:signer,firmante_cargo:signerTitle,documento_verificable_id:doc.id,creado_por:user.id}).select('id,folio,alumno_id,periodo_destino_id,documento_verificable_id,created_at').single());
  await read(db.from('jaguar_antecedentes_academicos').upsert({alumno_id:student.id,ciclo:cycle,periodo_id:period.id,tipo_antecedente:'equivalencia',documento_verificable_id:doc.id,observaciones:'Equivalencia emitida '+folio,actualizado_por:user.id,updated_at:new Date().toISOString()},{onConflict:'alumno_id,ciclo,periodo_id'}));
  await audit(db,{userId:user.id,role:profile.rol,action:'emitir_equivalencia_calificaciones',module:'control_escolar',entity:'jaguar_equivalencias_calificaciones',entityId:saved.id,description:'Equivalencia emitida para '+student.matricula+'.',after:{folio,alumno_id:student.id,periodo_destino_id:period.id,promedio_general:exactGeneral},req});
  return {record:saved,document:doc,student,period,rows,average:trunc1(exactGeneral),averageExact:exactGeneral,token,verifyUrl:'/verificar.html?token='+encodeURIComponent(token),institution:publicData.institucion,source,signer,signerTitle};
 }catch(e){
  await db.from('jaguar_antecedentes_academicos').delete().eq('documento_verificable_id',doc.id);
  await db.from('jaguar_equivalencias_calificaciones').delete().eq('folio',folio);
  await db.from('documentos_verificables').delete().eq('id',doc.id);
  throw e;
 }
}
async function setAntecedent(db,user,profile,b,req){
 const studentId=Number(b.alumno_id),periodId=Number(b.periodo_id),type=String(b.tipo_antecedente||'');
 if(!Number.isSafeInteger(studentId)||studentId<1||!Number.isSafeInteger(periodId)||periodId<1||!['boleta_jaguar','equivalencia','sin_antecedente','pendiente_revision'].includes(type))throw fail('Selecciona alumno, periodo y tipo de antecedente.');
 const student=await read(db.from('alumnos').select('id,activo').eq('id',studentId).maybeSingle());if(!student||student.activo===false)throw fail('Alumno no disponible.',404);
 const period=await read(db.from('periodos_escolares').select('id,ciclo_escolar').eq('id',periodId).maybeSingle());if(!period)throw fail('Periodo no disponible.',404);
 let docId=null;
 if(type==='equivalencia'){
  docId=Number(b.documento_verificable_id);
  const doc=await read(db.from('documentos_verificables').select('id,alumno_id,tipo,estado').eq('id',docId).maybeSingle());
  if(!doc||Number(doc.alumno_id)!==studentId||doc.tipo!=='equivalencia_calificaciones'||doc.estado!=='valido')throw fail('La equivalencia no corresponde al alumno o no está vigente.',409);
 }
 const saved=await read(db.from('jaguar_antecedentes_academicos').upsert({alumno_id:studentId,ciclo:period.ciclo_escolar,periodo_id:periodId,tipo_antecedente:type,documento_verificable_id:docId,observaciones:String(b.observaciones||'').trim().slice(0,500)||null,actualizado_por:user.id,updated_at:new Date().toISOString()},{onConflict:'alumno_id,ciclo,periodo_id'}).select('*').single());
 await audit(db,{userId:user.id,role:profile.rol,action:'configurar_antecedente_academico',module:'control_escolar',entity:'jaguar_antecedentes_academicos',entityId:saved.id,after:saved,req});
 return saved;
}
async function cancelEquivalence(db,user,profile,b,req){
 const id=Number(b.id);if(!Number.isSafeInteger(id)||id<1)throw fail('Equivalencia inválida.');
 const record=await read(db.from('jaguar_equivalencias_calificaciones').select('*').eq('id',id).maybeSingle());if(!record)throw fail('No se encontró la equivalencia.',404);
 if(record.estado!=='vigente')throw fail('La equivalencia ya está cancelada.',409);
 const reason=String(b.motivo||'').trim();if(reason.length<8)throw fail('Indica el motivo de cancelación.');
 const doc=await read(db.from('documentos_verificables').select('id,datos_publicos').eq('id',record.documento_verificable_id).single());
 await read(db.from('documentos_verificables').update({estado:'cancelado',updated_by:user.id,datos_publicos:{...(doc.datos_publicos||{}),cancelacion:{motivo:reason,fecha:new Date().toISOString()}}}).eq('id',doc.id));
 const saved=await read(db.from('jaguar_equivalencias_calificaciones').update({estado:'cancelada',updated_at:new Date().toISOString()}).eq('id',id).select('id,folio,estado').single());
 await read(db.from('jaguar_antecedentes_academicos').update({tipo_antecedente:'pendiente_revision',documento_verificable_id:null,observaciones:'La equivalencia '+record.folio+' fue cancelada; requiere nueva revisión.',actualizado_por:user.id,updated_at:new Date().toISOString()}).eq('documento_verificable_id',record.documento_verificable_id));
 await audit(db,{userId:user.id,role:profile.rol,action:'cancelar_equivalencia_calificaciones',module:'control_escolar',entity:'jaguar_equivalencias_calificaciones',entityId:id,description:reason,before:{estado:record.estado},after:saved,req});
 return saved;
}
async function reissueToken(db,user,profile,b,req){
 const id=Number(b.id);if(!Number.isSafeInteger(id)||id<1)throw fail('Equivalencia inválida.');
 const record=await read(db.from('jaguar_equivalencias_calificaciones').select('id,folio,alumno_id,asignaturas,promedio_general,escuela_procedencia,firmante_nombre,firmante_cargo,documento_verificable_id,estado,ciclo,periodo_destino_id').eq('id',id).maybeSingle());
 if(!record||record.estado!=='vigente')throw fail('La equivalencia no existe o está cancelada.',404);
 const document=await read(db.from('documentos_verificables').select('id,estado').eq('id',record.documento_verificable_id).maybeSingle());
 if(!document||document.estado!=='valido')throw fail('El documento verificable fue cancelado o expiró; no se puede reimprimir como vigente.',409);
 const token=crypto.randomBytes(32).toString('base64url');
 await read(db.from('documentos_verificables').update({token_hash:crypto.createHash('sha256').update(token).digest('hex'),updated_by:user.id,updated_at:new Date().toISOString()}).eq('id',record.documento_verificable_id));
 const student=await read(db.from('alumnos').select('id,nombre_completo,matricula,grupo_id,grupos(clave,grado,turno)').eq('id',record.alumno_id).single());
 const period=await read(db.from('periodos_escolares').select('id,nombre,ciclo_escolar').eq('id',record.periodo_destino_id).maybeSingle());
 const institution=await read(db.from('institucion_config').select('nombre_institucion,siglas,cct,clave_rvoe,lema').eq('id',1).maybeSingle());
 await audit(db,{userId:user.id,role:profile.rol,action:'renovar_enlace_equivalencia',module:'control_escolar',entity:'jaguar_equivalencias_calificaciones',entityId:id,description:'Se renovó el enlace QR de verificación del documento.',req});
 return {record,student,period,institution,rows:record.asignaturas||[],average:trunc1(record.promedio_general),averageExact:Number(record.promedio_general),source:record.escuela_procedencia,signer:record.firmante_nombre,signerTitle:record.firmante_cargo,token,verifyUrl:'/verificar.html?token='+encodeURIComponent(token)};
}
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store, private');
 try{
  const {user,profile,adminClient:db}=await requireRoles(req,ROLES);
  if(!profile?.activo)throw fail('Perfil institucional inactivo.',403);
  if(req.method==='GET'){
   if(req.query?.view!=='bootstrap')throw fail('Consulta no reconocida.',400);
   return res.status(200).json({ok:true,data:await bootstrap(db)});
  }
  if(req.method!=='POST')return res.status(405).json({ok:false,error:'Método no permitido.'});
  if(!originOK(req))throw fail('Origen no autorizado.',403);
  const b=req.body||{};
  if(b.action==='save')return res.status(201).json({ok:true,data:await saveEquivalence(db,user,profile,b,req)});
  if(b.action==='reissue')return res.status(200).json({ok:true,data:await reissueToken(db,user,profile,b,req)});
  if(b.action==='antecedent')return res.status(200).json({ok:true,data:await setAntecedent(db,user,profile,b,req)});
  if(b.action==='cancel')return res.status(200).json({ok:true,data:await cancelEquivalence(db,user,profile,b,req)});
  throw fail('Operación no reconocida.',400);
 }catch(e){console.error('Equivalencias:',e.message);return res.status(e.status||500).json({ok:false,error:e.status?e.message:'No se pudo completar la operación de equivalencias.'});}
}
