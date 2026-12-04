import {requireRoles} from '../lib/_admin.js';
import {PDFDocument,StandardFonts,rgb} from 'pdf-lib';
import {readFile} from 'node:fs/promises';
import crypto from 'node:crypto';
import {registerVerifiableDocument,qrPng,deleteVerifiableDocument} from '../lib/documentos.js';

const STAFF=['control','control_escolar','direccion_escolar','servicios_docentes','servicios_estudiantiles','prefectura','coordinacion_academica','archivo_escolar'];
const APPROVERS=['direccion_escolar','control_escolar','control'];
const fail=(message,status=400)=>Object.assign(new Error(message),{status});
const clean=(v,max=5000)=>String(v??'').trim().slice(0,max);
const safe=(v)=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-zA-Z0-9_-]/g,'_').slice(0,60);
const dateNow=()=>new Date().toISOString().slice(0,10);
const cycleDefault=()=>{const d=new Date();const y=d.getFullYear();return d.getMonth()>=7?y+'-'+(y+1):String(y-1)+'-'+y;};
async function event(db,id,actor,role,name,detail={}){const {error}=await db.from('jaguar_oficios_eventos').insert({documento_id:id,actor_id:actor,actor_rol:role,evento:name,detalle:detail});if(error)throw error;}
async function institution(db){const {data,error}=await db.from('institucion_config').select('*').eq('id',1).maybeSingle();if(error)throw error;return data||{};}
async function defaultSigners(db,department){
 const name=clean(department,120);if(!name)return [];
 const {data,error}=await db.from('responsables_departamento')
  .select('nombre_responsable,cargo,es_director,perfiles(nombre_completo),departamentos!inner(nombre)')
  .eq('activo',true).eq('departamentos.nombre',name).order('es_director',{ascending:false}).limit(4);
 if(error)throw error;
 return (data||[]).map(x=>({nombre:clean(x.nombre_responsable||x.perfiles?.nombre_completo,120),cargo:clean(x.cargo,160)})).filter(x=>x.nombre||x.cargo);
}
async function getPerson(db,type,id){
 if(!id)return null;
 if(type==='alumno'){const {data,error}=await db.from('alumnos').select('id,nombre_completo,matricula,grupo_id,grupos(clave,grado,letra,turno)').eq('id',Number(id)).maybeSingle();if(error)throw error;if(!data)throw fail('Alumno no encontrado.',404);return {tipo:'alumno',id:data.id,nombre:data.nombre_completo,matricula:data.matricula||'',grupo:data.grupos?.clave||'',grado:data.grupos?.grado||'',turno:data.grupos?.turno||''};}
 if(type==='docente'){const {data,error}=await db.from('docentes').select('id,nombre_completo,numero_empleado,correo').eq('id',Number(id)).maybeSingle();if(error)throw error;if(!data)throw fail('Docente no encontrado.',404);return {tipo:'docente',id:data.id,nombre:data.nombre_completo,numero_empleado:data.numero_empleado||'',correo:data.correo||''};}
 if(type==='administrativo'){const {data,error}=await db.from('perfiles').select('id,nombre_completo,rol,correo').eq('id',String(id)).eq('activo',true).maybeSingle();if(error)throw error;if(!data||['alumno','docente'].includes(data.rol))throw fail('Personal administrativo no encontrado.',404);return {tipo:'administrativo',id:data.id,nombre:data.nombre_completo,rol:data.rol,correo:data.correo||''};}
 throw fail('Tipo de persona no admitido.');
}
async function getRecord(db,id){const {data,error}=await db.from('documentos_oficiales_emitidos').select('*,catalogo_documentos_oficiales(nombre,categoria,requiere_autorizacion,roles_autorizan,plantilla_clave)').eq('id',Number(id)).maybeSingle();if(error)throw error;if(!data)throw fail('Oficio no encontrado.',404);return data;}
function wrap(font,text,size,maxWidth){const words=String(text||'').split(/\s+/);const lines=[];let line='';for(const word of words){const next=line?line+' '+word:word;if(font.widthOfTextAtSize(next,size)>maxWidth&&line){lines.push(line);line=word;}else line=next;}if(line)lines.push(line);return lines;}
async function makePdf({record,inst,qrBytes=null}){
 const pdf=await PDFDocument.create();const page1=pdf.addPage([595.28,841.89]);const page2=pdf.addPage([595.28,841.89]);
 const regular=await pdf.embedFont(StandardFonts.Helvetica),bold=await pdf.embedFont(StandardFonts.HelveticaBold);
 const navy=rgb(27/255,54/255,93/255),teal=rgb(0,128/255,128),gold=rgb(212/255,175/255,55/255),ink=rgb(.10,.13,.18),muted=rgb(.34,.38,.44);
 let logo=null;try{const bytes=await readFile(new URL('../assets/ithla-logo.png',import.meta.url));try{logo=await pdf.embedPng(bytes);}catch{logo=await pdf.embedJpg(bytes);}}catch{}
 const drawHeader=(page)=>{page.drawRectangle({x:0,y:835,width:595.28,height:6,color:navy});page.drawRectangle({x:0,y:829,width:595.28,height:2,color:gold});if(logo)page.drawImage(logo,{x:25,y:760,width:48,height:60,opacity:.96});page.drawText(clean(inst.nombre_institucion||'Instituto Tecnológico e Histórico Latinoamericano',120),{x:84,y:802,size:10,font:bold,color:navy});page.drawText(clean(inst.direccion||'Instituto Tecnológico e Histórico Latinoamericano',130),{x:84,y:786,size:7.5,font:regular,color:muted});page.drawText(clean(inst.entidad||'Estado de México',60),{x:84,y:774,size:7.5,font:regular,color:muted});page.drawLine({start:{x:25,y:750},end:{x:570,y:750},thickness:.7,color:gold});};
 const drawFooter=(page)=>{page.drawRectangle({x:0,y:0,width:595.28,height:12,color:navy});page.drawRectangle({x:0,y:12,width:595.28,height:1.5,color:gold});const footer=[clean(inst.lema||'Scientia, Humanitas et Progressum',100),`Sector ${clean(inst.sector||'03',10)} · Zona Escolar ${clean(inst.zona_escolar||'012',10)}`,clean(inst.clave_rvoe||'RVOE SEP-2024-0482',80),`C.C.T. ${clean(inst.cct||'15USU0128X',40)}`];footer.forEach((v,i)=>page.drawText(v,{x:570-regular.widthOfTextAtSize(v,7),y:45-i*10,size:7,font:regular,color:muted}));};
 const body=clean(record.cuerpo,12000),title=clean(record.catalogo_documentos_oficiales?.nombre||record.tipo_codigo,120),folio=clean(record.folio,120),date=new Date((record.fecha_documento||dateNow())+'T12:00:00');
 drawHeader(page1);drawFooter(page1);drawHeader(page2);drawFooter(page2);
 if(logo)page1.drawImage(logo,{x:120,y:270,width:355,height:355,opacity:.07});
 const dateText=`Toluca de Lerdo, Estado de México a ${date.toLocaleDateString('es-MX',{day:'numeric',month:'long',year:'numeric'})}`;
 page1.drawText(dateText,{x:570-regular.widthOfTextAtSize(dateText,9),y:716,size:9,font:regular,color:ink});
 page1.drawText(title,{x:570-bold.widthOfTextAtSize(title,11),y:691,size:11,font:bold,color:ink});
 const folioText='folio '+folio;page1.drawText(folioText,{x:570-bold.widthOfTextAtSize(folioText,9),y:676,size:9,font:bold,color:ink});
 page1.drawText('P R E S E N T E',{x:25,y:628,size:10,font:bold,color:ink});
 let y=594;const paragraphs=body.split(/\n\s*\n/).filter(Boolean);
 const drawParagraph=(para)=>{for(const line of wrap(regular,para.replace(/\n/g,' ').trim(),10.5,540)){if(y<105)throw fail('El texto excede el espacio disponible en la primera página. Reduce la redacción para conservar la plantilla de dos páginas.');page1.drawText(line,{x:25,y,size:10.5,font:regular,color:ink});y-=16;}y-=9;};
 const drawStudentTable=(person)=>{const x=25,w=545,rowH=25,top=y-4;const cols=[150,125,70,75,125],heads=['NOMBRE','MATRÍCULA','GRADO','GRUPO','TURNO'],vals=[person?.nombre||'—',person?.matricula||'—',person?.grado||'—',person?.grupo||'—',person?.turno||'—'];let xx=x;for(let i=0;i<cols.length;i++){page1.drawRectangle({x:xx,y:top-rowH,width:cols[i],height:rowH,borderColor:muted,borderWidth:.55,color:rgb(.97,.98,.99)});const tw=bold.widthOfTextAtSize(heads[i],7);page1.drawText(heads[i],{x:xx+(cols[i]-tw)/2,y:top-10,size:7,font:bold,color:navy});page1.drawRectangle({x:xx,y:top-2*rowH,width:cols[i],height:rowH,borderColor:muted,borderWidth:.55,color:rgb(1,1,1)});const text=clean(vals[i],80);const size=7.5,fit=regular.widthOfTextAtSize(text,size)<=cols[i]-6?text:text.slice(0,Math.max(4,Math.floor((cols[i]-6)/(size*.5))))+'…';page1.drawText(fit,{x:xx+(cols[i]-regular.widthOfTextAtSize(fit,size))/2,y:top-2*rowH+8,size,font:regular,color:ink});xx+=cols[i];}y=top-2*rowH-18;};
 if(record.datos?.persona&&paragraphs.length)drawParagraph(paragraphs.shift());
 if(record.tipo_codigo==='JUSTIFICACION'&&record.datos?.persona){drawStudentTable(record.datos.persona);}
 else if(record.datos?.persona){const p=record.datos.persona;const label=record.persona_tipo==='docente'?'DOCENTE':'PERSONAL ADMINISTRATIVO';const detail=[p.nombre,p.numero_empleado?'No. empleado: '+p.numero_empleado:'',p.rol?'Cargo/perfil: '+p.rol:''].filter(Boolean).join(' · ');page1.drawRectangle({x:25,y:y-24,width:545,height:38,borderColor:muted,borderWidth:.6,color:rgb(.97,.98,.99)});page1.drawText(label,{x:34,y:y-1,size:7,font:bold,color:navy});page1.drawText(detail.slice(0,120),{x:34,y:y-16,size:8.5,font:regular,color:ink});y-=54;}
 for(const para of paragraphs)drawParagraph(para);
 if(qrBytes){try{const qr=await pdf.embedPng(qrBytes);page1.drawImage(qr,{x:28,y:34,width:58,height:58});}catch{}}
 page2.drawText('Atentamente',{x:25,y:700,size:11,font:bold,color:ink});
 const signers=Array.isArray(record.firmantes)?record.firmantes:[];
 const slots=signers.length?signers.slice(0,6):[{nombre:'Nombre y cargo de quien firma',cargo:'Firma autorizada'}];
 const cols=slots.length>1?2:1;const cellW=540/cols;const startY=555;
 slots.forEach((signer,i)=>{const col=i%cols,row=Math.floor(i/cols),x=25+col*cellW,sy=startY-row*175;page2.drawLine({start:{x:x+12,y:sy-38},end:{x:x+cellW-18,y:sy-38},thickness:.65,color:muted});const name=clean(signer.nombre||'Firma pendiente',120),cargo=clean(signer.cargo||'',140);wrap(bold,name,9,cellW-30).slice(0,2).forEach((ln,k)=>page2.drawText(ln,{x:x+12,y:sy-56-k*12,size:9,font:bold,color:ink}));wrap(regular,cargo,8.5,cellW-30).slice(0,3).forEach((ln,k)=>page2.drawText(ln,{x:x+12,y:sy-82-k*11,size:8.5,font:regular,color:muted}));});
 const bytes=Buffer.from(await pdf.save());return bytes;
}
function payloadOf(row){return {asunto:row.asunto,destinatario:row.destinatario,fecha_documento:row.fecha_documento,datos:row.datos,solicitante:row.solicitante_nombre};}
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 try{
  const auth=await requireRoles(req,['control','control_escolar','direccion_escolar','servicios_docentes','servicios_estudiantiles','prefectura','coordinacion_academica','archivo_escolar','docente','alumno']);
  const {user,profile,adminClient:db}=auth;const staff=STAFF.includes(profile.rol);const b=req.body||{};
  if(req.method==='GET'){
   if(req.query?.view==='catalog'){const {data,error}=await db.from('catalogo_documentos_oficiales').select('codigo,nombre,categoria,expediente_tipo,departamento_emisor,requiere_alumno,requiere_docente,requiere_destinatario,requiere_asunto,requiere_autorizacion,roles_autorizan,audiencia,plantilla_clave,descripcion').eq('activo',true).order('nombre');if(error)throw error;return res.status(200).json({ok:true,data:data||[]});}
   if(req.query?.view==='people'){if(!staff)throw fail('Solo personal autorizado puede consultar el directorio.',403);const q=clean(req.query.q,80);if(q.length<2)return res.status(200).json({ok:true,data:[]});const [a,d,p]=await Promise.all([db.from('alumnos').select('id,nombre_completo,matricula').eq('activo',true).ilike('nombre_completo','%'+q+'%').limit(15),db.from('docentes').select('id,nombre_completo,numero_empleado').eq('activo',true).ilike('nombre_completo','%'+q+'%').limit(15),db.from('perfiles').select('id,nombre_completo,rol,correo').eq('activo',true).not('rol','in','(alumno,docente)').ilike('nombre_completo','%'+q+'%').limit(15)]);if(a.error)throw a.error;if(d.error)throw d.error;if(p.error)throw p.error;return res.status(200).json({ok:true,data:[...(a.data||[]).map(x=>({...x,tipo:'alumno',referencia:x.matricula})),...(d.data||[]).map(x=>({...x,tipo:'docente',referencia:x.numero_empleado})),...(p.data||[]).map(x=>({...x,tipo:'administrativo',referencia:x.rol+' · '+(x.correo||'personal')}))]});}
   let query=db.from('documentos_oficiales_emitidos').select('id,folio,tipo_codigo,expediente_tipo,persona_tipo,persona_id,destinatario,asunto,cuerpo,fecha_documento,estado,solicitante_id,solicitante_nombre,departamento_emisor,creado_at,autorizado_at,catalogo_documentos_oficiales(nombre)').order('id',{ascending:false}).limit(200);
   if(!staff)query=query.eq('solicitante_id',user.id);
   const {data,error}=await query;if(error)throw error;return res.status(200).json({ok:true,data:data||[]});
  }
  if(req.method!=='POST')throw fail('Método no permitido.',405);
  if(b.action==='create'){
   if(!staff)throw fail('El borrador debe ser elaborado por personal autorizado. Puedes iniciar una solicitud desde el portal.',403);
   const code=clean(b.tipo_codigo,30).toUpperCase(),{data:kind,error:ke}=await db.from('catalogo_documentos_oficiales').select('*').eq('codigo',code).eq('activo',true).maybeSingle();if(ke)throw ke;if(!kind)throw fail('Tipo de documento no disponible.',404);
   const audience=clean(b.audiencia||'institucional',30);if(!kind.audiencia?.includes(audience))throw fail('Este formato no está habilitado para el tipo de destinatario seleccionado.');
   const personType=['alumno','docente','administrativo'].includes(b.persona_tipo)?b.persona_tipo:null,person=personType?await getPerson(db,personType,b.persona_id):null;
   if(audience==='alumno'&&personType!=='alumno')throw fail('Selecciona al alumno del expediente antes de crear el oficio.');
   if(audience==='docente'&&personType!=='docente')throw fail('Selecciona al docente del directorio antes de crear el oficio.');
   if(audience==='administrativo'&&personType!=='administrativo')throw fail('Selecciona a la persona administrativa cuando el documento sea personal.');
   const asunto=clean(b.asunto,220),destinatario=clean(b.destinatario,220),cuerpo=clean(b.cuerpo,12000);
   if(kind.requiere_asunto&&!asunto)throw fail('Escribe el asunto del oficio.');
   if(kind.requiere_destinatario&&!destinatario)throw fail('Indica a quién va dirigido.');
   if(!cuerpo||cuerpo.length<15)throw fail('El cuerpo debe contener al menos 15 caracteres.');
   const inst=await institution(db),cycle=clean(b.ciclo_escolar||cycleDefault(),9);if(!/^\d{4}-\d{4}$/.test(cycle))throw fail('Ciclo escolar inválido.');
   const {data:seq,error:se}=await db.rpc('jaguar_next_oficio_folio',{p_tipo:code,p_ciclo:cycle});if(se)throw se;
   const folio=`ITHLA-${code}-${cycle}-${String(seq).padStart(5,'0')}`;
   let firmantes=Array.isArray(b.firmantes)?b.firmantes.slice(0,6).map(x=>({nombre:clean(x.nombre,120),cargo:clean(x.cargo,160)})).filter(x=>x.nombre||x.cargo):[];if(!firmantes.length)firmantes=await defaultSigners(db,clean(b.departamento_emisor||kind.departamento_emisor,120));
   const row={folio,tipo_codigo:code,alumno_id:personType==='alumno'?person.id:null,docente_id:personType==='docente'?person.id:null,expediente_tipo:['alumno','docente'].includes(personType)?personType:'institucional',expediente_id:['alumno','docente'].includes(personType)?person.id:null,persona_tipo:personType||audience,persona_id:['alumno','docente'].includes(personType)?person.id:null,persona_auth_id:personType==='administrativo'?person.id:null,solicitante_id:user.id,solicitante_rol:profile.rol,solicitante_nombre:profile.nombre_completo,departamento_emisor:clean(b.departamento_emisor||kind.departamento_emisor,120),destinatario,asunto,cuerpo,datos:{...(b.datos&&typeof b.datos==='object'?b.datos:{}),persona,audiencia},fecha_documento:clean(b.fecha_documento||dateNow(),10),ciclo_escolar:cycle,firmantes,plantilla_snapshot:{nombre:kind.nombre,clave:kind.plantilla_clave,config:kind.plantilla_config||{},institucion:inst},estado:'borrador'};
   const {data,error}=await db.from('documentos_oficiales_emitidos').insert(row).select('id,folio,estado').single();if(error)throw error;await event(db,data.id,user.id,profile.rol,'creado',{folio});return res.status(201).json({ok:true,data});
  }
  const id=Number(b.id||0);if(!Number.isSafeInteger(id)||id<1)throw fail('Oficio inválido.');
  const row=await getRecord(db,id);
  const owner=row.solicitante_id===user.id;
  if(!staff&&!owner)throw fail('No tienes acceso a este oficio.',403);
  if(b.action==='preview'){const bytes=await makePdf({record:row,inst:await institution(db)});return res.status(200).json({ok:true,pdf_base64:bytes.toString('base64'),filename:`${safe(row.folio)}.pdf`});}
  if(b.action==='edit'){
   if(!staff||row.estado!=='borrador')throw fail('Solo se puede editar un borrador y con atribución de personal.',403);
   const patch={asunto:clean(b.asunto,220),destinatario:clean(b.destinatario,220),cuerpo:clean(b.cuerpo,12000),datos:b.datos&&typeof b.datos==='object'?b.datos:row.datos,fecha_documento:clean(b.fecha_documento||row.fecha_documento,10),firmantes:Array.isArray(b.firmantes)?b.firmantes.slice(0,6):row.firmantes,version:Number(row.version||1)+1,actualizado_at:new Date().toISOString()};
   if(!patch.asunto||!patch.destinatario||patch.cuerpo.length<15)throw fail('Asunto, destinatario y cuerpo son obligatorios.');
   const {error}=await db.from('documentos_oficiales_emitidos').update(patch).eq('id',id).eq('estado','borrador');if(error)throw error;await event(db,id,user.id,profile.rol,'editado',{version:patch.version});return res.status(200).json({ok:true,data:{id,version:patch.version}});
  }
  if(b.action==='submit'){
   if(!staff||row.estado!=='borrador')throw fail('Solo un borrador puede enviarse a autorización.');
   const needs=row.catalogo_documentos_oficiales?.requiere_autorizacion!==false;
   const next=needs?'pendiente_autorizacion':'autorizado';
   const {error}=await db.from('documentos_oficiales_emitidos').update({estado:next,...(!needs?{autorizado_por:user.id,autorizado_at:new Date().toISOString()}:{})}).eq('id',id).eq('estado','borrador');if(error)throw error;await event(db,id,user.id,profile.rol,'enviado_autorizacion',{estado:next});return res.status(200).json({ok:true,data:{id,estado:next}});
  }
  if(b.action==='approve'||b.action==='reject'){
   if(!APPROVERS.includes(profile.rol)||row.estado!=='pendiente_autorizacion')throw fail('No tienes atribución para resolver esta autorización.',403);
   const allowed=row.catalogo_documentos_oficiales?.roles_autorizan||['direccion_escolar'];if(!allowed.includes(profile.rol))throw fail('Este tipo de oficio requiere otra autoridad autorizante.',403);
   if(b.action==='reject'&&clean(b.motivo,20).length<15)throw fail('Escribe un motivo de rechazo de al menos 15 caracteres.');
   const next=b.action==='approve'?'autorizado':'borrador';const patch=next==='autorizado'?{estado:next,autorizado_por:user.id,autorizado_at:new Date().toISOString()}:{estado:next,datos:{...(row.datos||{}),motivo_rechazo:clean(b.motivo,1500)}};
   const {error}=await db.from('documentos_oficiales_emitidos').update(patch).eq('id',id).eq('estado','pendiente_autorizacion');if(error)throw error;await event(db,id,user.id,profile.rol,b.action==='approve'?'autorizado':'rechazado',{motivo:clean(b.motivo,1500)});return res.status(200).json({ok:true,data:{id,estado:next}});
  }
  if(b.action==='issue'){
   if(!staff||!['autorizado','borrador'].includes(row.estado))throw fail('El oficio debe estar autorizado antes de emitirse.',403);
   if(row.estado==='borrador'&&row.catalogo_documentos_oficiales?.requiere_autorizacion!==false)throw fail('Este tipo de oficio requiere autorización previa.',403);
   const inst=await institution(db),ver=await registerVerifiableDocument(db,{folio:row.folio,tipo:row.tipo_codigo,titulo:row.catalogo_documentos_oficiales?.nombre||row.tipo_codigo,alumno_id:row.alumno_id||null,payload:{folio:row.folio,tipo:row.tipo_codigo,titulo:row.catalogo_documentos_oficiales?.nombre||row.tipo_codigo},created_by:user.id,req});
   let bytes,path;
   try{
    const qr=await qrPng(ver.verificationUrl,{size:150});bytes=await makePdf({record:row,inst,qrBytes:qr});
    const sha=crypto.createHash('sha256').update(bytes).digest('hex');path=`oficios/${row.ciclo_escolar||cycleDefault()}/${safe(row.folio)}.pdf`;
    const {error:up}=await db.storage.from('archivo-escolar').upload(path,bytes,{contentType:'application/pdf',upsert:false});if(up)throw up;
    const {error:upRow}=await db.from('documentos_oficiales_emitidos').update({estado:'emitido',emitido_por:user.id,documento_verificable_id:ver.id,archivo_path:path,archivo_nombre:`${safe(row.folio)}.pdf`,archivo_sha256:sha,actualizado_at:new Date().toISOString()}).eq('id',id).in('estado',['autorizado','borrador']);if(upRow)throw upRow;
   }catch(e){await deleteVerifiableDocument(db,ver.id);throw e;}
   await event(db,id,user.id,profile.rol,'emitido',{archivo:path,sha256:crypto.createHash('sha256').update(bytes).digest('hex')});return res.status(200).json({ok:true,data:{id,folio:row.folio,archivo:path,verificacion:ver.verificationUrl,pdf_base64:bytes.toString('base64')}});
  }
  if(b.action==='cancel'){
   if(!staff||row.estado==='cancelado'||row.estado==='emitido'&&profile.rol!=='direccion_escolar')throw fail('No puedes cancelar este documento.',403);
   const motivo=clean(b.motivo,1500);if(motivo.length<15)throw fail('El motivo de cancelación debe tener al menos 15 caracteres.');
   const {error}=await db.from('documentos_oficiales_emitidos').update({estado:'cancelado',cancelado_por:user.id,cancelado_at:new Date().toISOString(),motivo_cancelacion:motivo,actualizado_at:new Date().toISOString()}).eq('id',id).neq('estado','cancelado');if(error)throw error;
   if(row.documento_verificable_id)await db.from('documentos_verificables').update({estado:'cancelado',updated_by:user.id,updated_at:new Date().toISOString()}).eq('id',row.documento_verificable_id);
   await event(db,id,user.id,profile.rol,'cancelado',{motivo});return res.status(200).json({ok:true,data:{id,estado:'cancelado'}});
  }
  if(b.action==='reprint'){
   if(!staff||row.estado!=='emitido'||!row.archivo_path)throw fail('No existe un PDF emitido para reimprimir.',409);
   const {data:blob,error}=await db.storage.from('archivo-escolar').download(row.archivo_path);if(error)throw error;const bytes=Buffer.from(await blob.arrayBuffer());await event(db,id,user.id,profile.rol,'reimpreso',{archivo:row.archivo_path});return res.status(200).json({ok:true,pdf_base64:bytes.toString('base64'),filename:row.archivo_nombre||safe(row.folio)+'.pdf'});
  }
  if(b.action==='history'){const {data,error}=await db.from('jaguar_oficios_eventos').select('evento,actor_rol,detalle,creado_at').eq('documento_id',id).order('creado_at');if(error)throw error;return res.status(200).json({ok:true,data:data||[]});}
  return res.status(400).json({ok:false,error:'Acción de oficio no reconocida.'});
 }catch(e){return res.status(e.status||500).json({ok:false,error:e.status?e.message:'No se pudo procesar el oficio.'});}
}
