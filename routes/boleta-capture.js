import crypto from 'node:crypto';
import {getClients,requireRoles} from '../lib/_admin.js';
const fail=(message,status=400)=>Object.assign(new Error(message),{status});
const hash=value=>crypto.createHash('sha256').update(String(value)).digest('hex');
const clean=(value,max=180)=>String(value??'').trim().replace(/[\u0000-\u001f]/g,' ').slice(0,max);
const norm=value=>String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]/g,'');
const sameName=(a,b)=>{const x=norm(a),y=norm(b);if(!x||!y)return false;if(x===y||x.includes(y)||y.includes(x))return true;const xs=new Set(String(a??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().split(/[^A-Z0-9]+/).filter(t=>t.length>1));const ys=String(b??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().split(/[^A-Z0-9]+/).filter(t=>t.length>1);const matched=ys.filter(t=>xs.has(t)).length;return ys.length>0&&matched/ys.length>=0.8;};
async function auth(req,roles=['docente']){
 const result=await requireRoles(req,roles);
 if(!result?.user?.id||!result?.profile?.activo||!result?.adminClient)throw fail('Sesión no autorizada.',403);
 return result;
}
function validPayload(raw){
 const p=raw&&typeof raw==='object'?raw:{};
 const out={
  boleta_folio:clean(p.boleta_folio,100),boleta_matricula:clean(p.boleta_matricula,40),boleta_nombre:clean(p.boleta_nombre,180),
  credencial_matricula:clean(p.credencial_matricula,40),credencial_nombre:clean(p.credencial_nombre,180),
  credencial_codigo_matricula:clean(p.credencial_codigo_matricula,40),credencial_folio:clean(p.credencial_folio,100),
  acompanante_nombre:clean(p.acompanante_nombre,180),acompanante_parentesco:clean(p.acompanante_parentesco,80),acompanante_documento_tipo:clean(p.acompanante_documento_tipo,80),
  acompanante_presente:p.acompanante_presente===true,photoState:{
   boleta:p.photoState?.boleta===true,credfront:p.photoState?.credfront===true,credback:p.photoState?.credback===true,guardian:p.photoState?.guardian===true
  },
  documentAnalysis:p.documentAnalysis&&typeof p.documentAnalysis==='object'?Object.fromEntries(['boleta','credfront','credback','guardian'].map(k=>{const d=p.documentAnalysis[k];if(!d||typeof d!=='object')return [k,null];return [k,{quality:d.quality&&typeof d.quality==='object'?{quality_score:Math.max(0,Math.min(100,Number(d.quality.quality_score)||0)),warnings:Array.isArray(d.quality.warnings)?d.quality.warnings.slice(0,8).map(x=>clean(x,140)):[]}:null,ocr_confidence:Math.max(0,Math.min(100,Number(d.ocr_confidence)||0)),field_confidence:d.field_confidence&&typeof d.field_confidence==='object'?Object.fromEntries(Object.entries(d.field_confidence).slice(0,12).map(([key,value])=>[clean(key,40),Math.max(0,Math.min(100,Number(value)||0))])):{},review_required:d.review_required===true,warnings:Array.isArray(d.warnings)?d.warnings.slice(0,8).map(x=>clean(x,140)):[]}];})): {},
  confirmations:{
   boleta:p.confirmations?.boleta===true,credfront:p.confirmations?.credfront===true,credback:p.confirmations?.credback===true,period:p.confirmations?.period===true,retired:p.confirmations?.retired===true,guardian:p.confirmations?.guardian===true
  }
 };
 return out;
}
export default async function handler(req,res){
 try{
  if(req.method==='GET'&&req.query?.token){
   const token=String(req.query.token||''),clientId=String(req.query.clientId||''),hasClientId=/^[a-f0-9]{64}$/i.test(clientId);
   if(!/^[a-f0-9]{64}$/i.test(token)||(clientId&&!hasClientId))throw fail('Enlace de captura inválido. Abre nuevamente el QR desde el mismo teléfono.',403);
   const db=getClients({headers:{}}).adminClient;
   const {data,error}=await db.from('jaguar_entrega_boletas_sessions').select('id,estado,expires_at,config_id,alumno_id,grupo_id,mobile_opened_at,capture_payload,alumnos(nombre_completo,matricula),grupos(clave),jaguar_entrega_boletas_config(ciclo,periodo_id,requiere_boleta_previa,requiere_credencial_frente,requiere_credencial_reverso,requiere_identificacion_acompanante)').eq('token_hash',hash(token)).maybeSingle();
   if(error)throw fail('No se pudo validar el enlace de captura.',503);
   if(!data||data.estado!=='active'||new Date(data.expires_at).getTime()<=Date.now())throw fail('El enlace venció o ya fue utilizado. Solicita al asesor que genere un nuevo QR.',410);
   const mobileConfig=data.jaguar_entrega_boletas_config||{requiere_boleta_previa:true,requiere_credencial_frente:true,requiere_credencial_reverso:true};
   const {data:antecedent,error:antecedentError}=await db.from('jaguar_antecedentes_academicos').select('tipo_antecedente').eq('alumno_id',data.alumno_id).eq('ciclo',mobileConfig.ciclo).eq('periodo_id',mobileConfig.periodo_id).maybeSingle();
   if(antecedentError)throw fail('No se pudo consultar el antecedente académico del alumno.',503);
   if(antecedent?.tipo_antecedente==='pendiente_revision')throw fail('Control Escolar aún debe definir el antecedente académico del alumno.',409);
   if(['equivalencia','sin_antecedente'].includes(antecedent?.tipo_antecedente))mobileConfig.requiere_boleta_previa=false;else if(antecedent?.tipo_antecedente==='boleta_jaguar')mobileConfig.requiere_boleta_previa=true;
   mobileConfig.tipo_antecedente=antecedent?.tipo_antecedente||'sin_clasificar';
   const clientHash=hasClientId?hash(clientId):'legacy';
   if(data.mobile_opened_at){
    if(!hasClientId||data.capture_payload?._mobile_client_hash!==clientHash)throw fail('Este enlace ya está abierto en otro dispositivo o pestaña. Por seguridad, solo se permite un teléfono por sesión. Solicita al asesor que genere un enlace nuevo.',409);
   }else{
    const openedAt=new Date().toISOString();
    const {data:claimed,error:openError}=await db.from('jaguar_entrega_boletas_sessions').update({mobile_opened_at:openedAt,capture_payload:{_mobile_client_hash:clientHash}}).eq('id',data.id).eq('estado','active').is('mobile_opened_at',null).gt('expires_at',openedAt).select('id').maybeSingle();
    if(openError)throw fail('No se pudo registrar la conexión del teléfono.',503);
    if(!claimed){
     const {data:latest,error:latestError}=await db.from('jaguar_entrega_boletas_sessions').select('mobile_opened_at,capture_payload,estado,expires_at').eq('id',data.id).maybeSingle();
     if(latestError)throw fail('No se pudo confirmar la conexión del teléfono.',503);
     if(!latest||latest.estado!=='active'||new Date(latest.expires_at).getTime()<=Date.now()||latest.capture_payload?._mobile_client_hash!==clientHash)throw fail('Este enlace ya está abierto en otro dispositivo o pestaña. Solicita al asesor que genere un enlace nuevo.',409);
    }
    data.mobile_opened_at=openedAt;
   }
   res.setHeader('Cache-Control','no-store');
   return res.status(200).json({ok:true,data:{expiresAt:data.expires_at,student:{name:data.alumnos?.nombre_completo||'',matricula:data.alumnos?.matricula||'',group:data.grupos?.clave||''},config:mobileConfig}});
  }
  if(req.method==='GET'&&req.query?.sessionId){
   const {user,adminClient:db}=await auth(req);
   const id=String(req.query.sessionId||'');
   const {data,error}=await db.from('jaguar_entrega_boletas_sessions').select('id,estado,capture_payload,expires_at,submitted_at,mobile_opened_at,alumno_id,grupo_id').eq('id',id).eq('asesor_user_id',user.id).maybeSingle();
   if(error)throw fail('No se pudo consultar la sesión de captura.',503);
   if(!data)throw fail('Sesión no encontrada.',404);
   if(['active','submitted'].includes(data.estado)&&new Date(data.expires_at).getTime()<=Date.now()){
    await db.from('jaguar_entrega_boletas_sessions').update({estado:'expired',capture_payload:null}).eq('id',id).in('estado',['active','submitted']);
    data.estado='expired';data.capture_payload=null;
   }
   res.setHeader('Cache-Control','no-store');
   return res.status(200).json({ok:true,data});
  }
  if(req.method==='POST'&&req.body?.action==='create'){
   const {user,profile,adminClient:db}=await auth(req);
   if(profile.rol!=='docente')throw fail('Solo el asesor asignado puede iniciar una captura móvil.',403);
   const configId=Number(req.body.config_id||0),groupId=Number(req.body.grupo_id||0),studentId=Number(req.body.alumno_id||0);
   if(!configId||!groupId||!studentId)throw fail('Selecciona grupo y alumno.',400);
   const {data:teacher,error:te}=await db.from('docentes').select('id,activo,estado_profesional').eq('auth_user_id',user.id).maybeSingle();
   if(te)throw fail('No se pudo verificar el perfil docente.',503);
   if(!teacher||teacher.activo===false||teacher.estado_profesional==='inactivo')throw fail('Perfil docente inactivo.',403);
   const {data:config,error:ce}=await db.from('jaguar_entrega_boletas_config').select('id,ciclo,estado').eq('id',configId).eq('estado','abierta').maybeSingle();
   if(ce)throw fail('No se pudo validar la jornada.',503);
   if(!config)throw fail('La jornada de entrega no está abierta.',409);
   const [{data:groupLink,error:ge},{data:student,error:se},{data:advisor,error:ae}]=await Promise.all([
    db.from('jaguar_entrega_boletas_grupos').select('grupo_id').eq('config_id',configId).eq('grupo_id',groupId).maybeSingle(),
    db.from('alumnos').select('id,grupo_id').eq('id',studentId).eq('grupo_id',groupId).maybeSingle(),
    db.from('jaguar_tutoria_asesores').select('docente_id').eq('ciclo',config.ciclo).eq('grupo_id',groupId).maybeSingle()
   ]);
   if(ge||se||ae)throw fail('No se pudo validar la asignación de entrega.',503);
   if(!groupLink||!student)throw fail('El alumno no pertenece a un grupo habilitado en esta jornada.',403);
   if(Number(advisor?.docente_id)!==Number(teacher.id))throw fail('No eres el asesor asignado a este grupo.',403);
   await db.from('jaguar_entrega_boletas_sessions').update({estado:'expired',capture_payload:null}).eq('asesor_user_id',user.id).eq('alumno_id',studentId).in('estado',['active','submitted']).lt('expires_at',new Date().toISOString());
   const {error:cancelError}=await db.from('jaguar_entrega_boletas_sessions').update({estado:'cancelled',capture_payload:null}).eq('asesor_user_id',user.id).eq('alumno_id',studentId).in('estado',['active','submitted']);
   if(cancelError)throw fail('No se pudo cerrar una sesión móvil anterior.',503);
   const token=crypto.randomBytes(32).toString('hex');
   const {data:session,error}=await db.from('jaguar_entrega_boletas_sessions').insert({token_hash:hash(token),config_id:configId,alumno_id:studentId,grupo_id:groupId,asesor_user_id:user.id,asesor_docente_id:teacher.id,expires_at:new Date(Date.now()+30*60*1000).toISOString()}).select('id,expires_at').single();
   if(error||!session)throw fail('No se pudo crear la sesión móvil.',503);
   const origin=String(process.env.PUBLIC_APP_URL||'https://plataforma-jaguar.vercel.app').replace(/\/$/,'');
   res.setHeader('Cache-Control','no-store');
   return res.status(201).json({ok:true,data:{sessionId:session.id,expiresAt:session.expires_at,mobileUrl:origin+'/boleta-capture.html?token='+token}});
  }
  if(req.method==='POST'&&req.body?.action==='cancel'){
   const {user,adminClient:db}=await auth(req);
   const id=String(req.body.sessionId||'');
   if(!/^[0-9a-f-]{36}$/i.test(id))throw fail('Sesión de captura inválida.',400);
   const {data,error}=await db.from('jaguar_entrega_boletas_sessions').update({estado:'cancelled',capture_payload:null}).eq('id',id).eq('asesor_user_id',user.id).in('estado',['active','submitted']).select('id').maybeSingle();
   if(error)throw fail('No se pudo cancelar la sesión de captura.',503);
   return res.status(200).json({ok:true,data:{cancelled:!!data}});
  }
  if(req.method==='POST'&&req.body?.action==='consume'){
   const {user,adminClient:db}=await auth(req);
   const id=String(req.body.sessionId||'');
   if(!/^[0-9a-f-]{36}$/i.test(id))throw fail('Sesión de captura inválida.',400);
   const {data,error}=await db.from('jaguar_entrega_boletas_sessions').update({estado:'consumed',capture_payload:null,consumed_at:new Date().toISOString()}).eq('id',id).eq('asesor_user_id',user.id).eq('estado','submitted').select('id').maybeSingle();
   if(error)throw fail('No se pudo cerrar la sesión de captura.',503);
   if(!data)throw fail('La sesión ya no está disponible.',409);
   res.setHeader('Cache-Control','no-store');
   return res.status(200).json({ok:true,data:{consumed:true}});
  }
  if(req.method==='POST'&&req.body?.action==='submit'){
   const token=String(req.body.token||''),clientId=String(req.body.clientId||''),hasClientId=/^[a-f0-9]{64}$/i.test(clientId);
   if(!/^[a-f0-9]{64}$/i.test(token)||(clientId&&!hasClientId))throw fail('Enlace de captura inválido.',403);
   const payload=validPayload(req.body.payload);
   const db=getClients({headers:{}}).adminClient;
   const {data:session,error}=await db.from('jaguar_entrega_boletas_sessions').select('id,estado,expires_at,config_id,alumno_id,grupo_id,asesor_docente_id,mobile_opened_at,capture_payload').eq('token_hash',hash(token)).maybeSingle();
   if(error)throw fail('No se pudo validar el enlace de captura.',503);
   if(!session||session.estado!=='active'||new Date(session.expires_at).getTime()<=Date.now())throw fail('El enlace venció o ya fue utilizado. Solicita un nuevo QR al asesor.',410);
   if(!session.mobile_opened_at||session.capture_payload?._mobile_client_hash!==(hasClientId?hash(clientId):'legacy'))throw fail('Esta sesión móvil pertenece a otro dispositivo o pestaña. Solicita al asesor un enlace nuevo.',409);
   const {data:config,error:ce}=await db.from('jaguar_entrega_boletas_config').select('ciclo,periodo_id,requiere_boleta_previa,requiere_credencial_frente,requiere_credencial_reverso,requiere_identificacion_acompanante').eq('id',session.config_id).maybeSingle();
   if(ce||!config)throw fail('No se pudo consultar la configuración de documentos.',503);
   const {data:antecedent,error:antecedentError}=await db.from('jaguar_antecedentes_academicos').select('tipo_antecedente').eq('alumno_id',session.alumno_id).eq('ciclo',config.ciclo).eq('periodo_id',config.periodo_id).maybeSingle();
   if(antecedentError)throw fail('No se pudo consultar el antecedente académico del alumno.',503);
   if(antecedent?.tipo_antecedente==='pendiente_revision')throw fail('Control Escolar aún debe definir el antecedente académico del alumno.',409);
   const requirePrevious=antecedent?.tipo_antecedente==='sin_antecedente'?false:['boleta_jaguar','equivalencia'].includes(antecedent?.tipo_antecedente)?true:config.requiere_boleta_previa;
   if(requirePrevious&&(!payload.photoState.boleta||!payload.boleta_nombre||!payload.confirmations.boleta||!payload.confirmations.retired))throw fail('Falta revisar la boleta anterior.',422);
   if(config.requiere_credencial_frente&&(!payload.photoState.credfront||!payload.credencial_nombre||!payload.confirmations.credfront))throw fail('Falta revisar el frente de la credencial.',422);
   if(config.requiere_credencial_reverso&&(!payload.photoState.credback||!payload.confirmations.credback))throw fail('Falta revisar el reverso de la credencial.',422);
   const {data:student,error:studentError}=await db.from('alumnos').select('id,nombre_completo,matricula,grupo_id,activo').eq('id',session.alumno_id).eq('grupo_id',session.grupo_id).maybeSingle();
   if(studentError)throw fail('No se pudo comprobar el expediente del alumno.',503);
   if(!student||student.activo===false)throw fail('El alumno ya no pertenece al grupo de esta sesión.',409);
   const [advisorResult,groupResult]=await Promise.all([
    db.from('jaguar_tutoria_asesores').select('docente_id').eq('ciclo',config.ciclo).eq('grupo_id',session.grupo_id).maybeSingle(),
    db.from('jaguar_entrega_boletas_grupos').select('grupo_id').eq('config_id',session.config_id).eq('grupo_id',session.grupo_id).maybeSingle()
   ]);
   if(advisorResult.error||groupResult.error)throw fail('No se pudo revalidar la asignación del asesor.',503);
   if(Number(advisorResult.data?.docente_id)!==Number(session.asesor_docente_id)||!groupResult.data)throw fail('La asignación de asesor o grupo cambió. Solicita un nuevo enlace.',409);
   if(requirePrevious&&!payload.boleta_matricula)throw fail('Captura la matrícula impresa en la boleta anterior.',422);
   if(config.requiere_credencial_frente&&!payload.credencial_matricula)throw fail('Captura la matrícula impresa al frente de la credencial.',422);
   if(config.requiere_credencial_reverso&&!payload.credencial_codigo_matricula)throw fail('Captura el código de matrícula del reverso de la credencial.',422);
   if(config.requiere_identificacion_acompanante&&(!payload.acompanante_presente||!payload.photoState.guardian||!payload.acompanante_nombre||!payload.acompanante_parentesco||!payload.acompanante_documento_tipo||!payload.confirmations.guardian))throw fail('Esta jornada requiere la identificación y los datos del padre, madre o tutor.',422);
   if(payload.acompanante_presente&&(!payload.photoState.guardian||!payload.acompanante_nombre||!payload.acompanante_parentesco||!payload.acompanante_documento_tipo||!payload.confirmations.guardian))throw fail('Completa la identificación del acompañante y confirma su revisión.',422);
   const expectedMatricula=norm(student.matricula);
   const matriculas=[['boleta',payload.boleta_matricula],['credencial frente',payload.credencial_matricula],['credencial reverso',payload.credencial_codigo_matricula]].filter(([,v])=>v).map(([source,value])=>({source,value:norm(value)}));
   const nameChecks=[['boleta',payload.boleta_nombre],['credencial',payload.credencial_nombre]].filter(([,v])=>v).map(([source,value])=>({source,match:sameName(value,student.nombre_completo)}));
   const crossMatriculaMismatch=matriculas.some(x=>x.value!==expectedMatricula);
   const nameMismatch=nameChecks.some(x=>!x.match);
   const analyses=Object.entries(payload.documentAnalysis||{}).filter(([,v])=>v);
   const qualityWarnings=analyses.flatMap(([kind,v])=>(v.warnings||[]).map(w=>kind+': '+w));
   const lowConfidence=analyses.some(([,v])=>v.review_required||Number(v.ocr_confidence)<65||Object.values(v.field_confidence||{}).some(n=>Number(n)<70));
   const serverValidation={status:crossMatriculaMismatch||nameMismatch||lowConfidence||qualityWarnings.length?'review':'review_required_visual',studentMatched:!crossMatriculaMismatch&&!nameMismatch,matricula:{expected:student.matricula,observed:matriculas.map(x=>({source:x.source,match:x.value===expectedMatricula}))},names:nameChecks,qualityWarnings,lowConfidence,photoEvidence:'client_side_only',messages:[...(crossMatriculaMismatch?['Una o más matrículas no coinciden con el expediente oficial.']:[]),...(nameMismatch?['Uno o más nombres no coinciden con el expediente oficial.']:[]),...(lowConfidence?['Hay campos OCR con confianza baja o revisión manual requerida.']:[]),...qualityWarnings,'La fotografía y el OCR se procesaron en el teléfono; el servidor no conserva la imagen. La autenticidad requiere revisión visual del asesor.']};
   payload.validation=serverValidation;
   const {data:updated,error:ue}=await db.from('jaguar_entrega_boletas_sessions').update({estado:'submitted',capture_payload:payload,submitted_at:new Date().toISOString()}).eq('id',session.id).eq('estado','active').gt('expires_at',new Date().toISOString()).select('id').maybeSingle();
   if(ue||!updated)throw fail('La sesión ya expiró o fue utilizada. Solicita otro QR.',410);
   return res.status(200).json({ok:true,data:{submitted:true}});
  }
  return res.status(405).json({ok:false,error:'Método no disponible.'});
 }catch(e){
  const status=e.status||500;
  if(status>=500)console.error('Jaguar mobile boleta capture:',e.message);
  return res.status(status).json({ok:false,error:status===500?'No se pudo completar la captura móvil.':e.message});
 }
}
