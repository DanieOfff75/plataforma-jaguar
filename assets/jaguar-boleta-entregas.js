(()=>{'use strict';
let ocrWorker=null,activeData=null,mobileCaptureTimer=null,mobileCaptureSessionId=null,photoState={boleta:false,credfront:false,credback:false,guardian:false};
const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const $=id=>document.getElementById(id);
function notify(message){if(typeof window.toast==='function')window.toast(message);else console.info(message);}
async function api(params={},body=null){
  const auth=await window.ithlaNexoAuth?.();
  if(!auth?.token||!auth?.sid)throw Error('Tu sesión terminó. Inicia sesión nuevamente.');
  const url='/api/tutoria?'+new URLSearchParams(params);
  const response=await fetch(url,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+auth.token,'X-ITHLA-Session':auth.sid,...(body?{'Content-Type':'application/json'}:{})},cache:'no-store',...(body?{body:JSON.stringify(body)}:{})});
  let data={};try{data=await response.json();}catch{}
  if(!response.ok||!data.ok)throw Error(data.error||'No se pudo completar la operación.');
  return data.data;
}
function shell(){return '<div id="jaguarBoletaDeliveryRoot"><div class="card"><p>Preparando el módulo de entrega documental…</p></div></div>';}
function page(){setTimeout(()=>load().catch(e=>notify(e.message)),0);return shell();}
async function load(){
  const root=$('jaguarBoletaDeliveryRoot');if(!root)return;
  root.innerHTML='<div class="card"><p>Consultando configuración y asignaciones…</p></div>';
  try{
    const manager=await api({view:'deliveryConfig'}).catch(()=>null);
    if(manager){const home=await api({view:'deliveryHome'}).catch(()=>null);activeData=home;renderManager(root,manager,home);return;}
    const home=await api({view:'deliveryHome'});activeData=home;renderAdvisor(root,home);
  }catch(e){root.innerHTML='<div class="card"><h3>No se pudo abrir Entrega de boletas</h3><p class="text-sm mt-2">'+esc(e.message)+'</p><button class="btn mt-3" onclick="jaguarBoletaDeliveryReload()">Reintentar</button></div>';}
}
function periodOptions(periods,selected,emptyLabel='Selecciona un periodo'){
  return '<option value="">'+esc(emptyLabel)+'</option>'+(periods||[]).map(p=>'<option value="'+esc(p.id)+'" '+(Number(p.id)===Number(selected)?'selected':'')+'>'+esc(p.nombre)+' · '+esc(p.ciclo_escolar)+'</option>').join('');
}
function renderManager(root,data,home){
  const existing=data.configs?.[0]||null;
  const activePeriod=(data.periods||[]).find(p=>p.es_periodo_actual);
  const previousPeriod=(data.periods||[]).filter(p=>activePeriod&&Number(p.id)<Number(activePeriod.id)).sort((a,b)=>Number(b.id)-Number(a.id))[0];
  const selectedPeriod=existing?.periodo_id||activePeriod?.id||'';
  const selectedPrevious=existing?.boleta_previa_periodo_id||previousPeriod?.id||'';
  const selectedGroups=new Set((existing?.grupos||[]).map(g=>Number(g.id)));
  const groups=(data.groups||[]).map(g=>'<label class="flex items-center gap-2 p-2 rounded-lg border border-slate-500/20"><input type="checkbox" name="grupo_ids" value="'+esc(g.id)+'" '+(selectedGroups.has(Number(g.id))?'checked':'')+'><span>'+esc(g.clave)+' · '+esc(g.grado)+'° · '+esc(g.turno||'')+'</span></label>').join('');
  const configs=(data.configs||[]).map(c=>'<div class="flex flex-wrap justify-between gap-2 border-b border-slate-500/20 py-2"><span><b>'+esc(c.periodo?.nombre||'Periodo')+'</b> · '+esc(c.ciclo)+' · '+esc(c.estado)+'<small class="block opacity-70">'+esc(c.fecha_inicio||'Sin fecha inicial')+' a '+esc(c.fecha_fin||'Sin fecha final')+' · '+esc((c.hora_inicio||'00:00').slice(0,5))+'–'+esc((c.hora_fin||'23:59').slice(0,5))+'</small></span><span class="text-sm">'+(c.grupos||[]).length+' grupos</span></div>').join('')||'<p class="text-sm opacity-70">Todavía no hay jornadas configuradas.</p>';
  const activeStudents=home?.students||[],activeDeliveries=home?.deliveries||[];
  const deliveredIds=new Set(activeDeliveries.filter(x=>x.estado==='entregada').map(x=>Number(x.alumno_id)));
  const progress=home?.config?'<div class="grid grid-cols-3 gap-2 mt-3"><div class="card"><b class="text-2xl">'+activeStudents.length+'</b><small class="block">Alumnos asignados</small></div><div class="card"><b class="text-2xl">'+deliveredIds.size+'</b><small class="block">Entregas confirmadas</small></div><div class="card"><b class="text-2xl">'+Math.max(0,activeStudents.length-deliveredIds.size)+'</b><small class="block">Pendientes</small></div></div><div class="scroll mt-3"><table class="table"><thead><tr><th>Grupo</th><th>Alumnos</th><th>Entregados</th><th>Pendientes</th></tr></thead><tbody>'+(home.groups||[]).map(g=>{const students=activeStudents.filter(s=>Number(s.grupo_id)===Number(g.id));const done=students.filter(s=>deliveredIds.has(Number(s.id))).length;return '<tr><td>'+esc(g.clave)+'</td><td>'+students.length+'</td><td>'+done+'</td><td>'+Math.max(0,students.length-done)+'</td></tr>';}).join('')+'</tbody></table></div>':'<p class="text-sm opacity-70 mt-2">No hay una jornada abierta actualmente.</p>';
  root.innerHTML='<div class="space-y-4">'+
   '<div class="card"><span class="chip">CONTROL ESCOLAR</span><h2 class="text-2xl font-bold mt-2">Entrega de boletas</h2><p class="text-sm mt-2 opacity-75">Configura periodos, grupos, requisitos documentales y fechas. Las fotografías se procesan en el dispositivo y no se guardan.</p></div>'+
   '<div class="card"><h3 class="text-lg font-bold">Nueva configuración / edición</h3><form id="jbConfigForm" class="space-y-3 mt-3">'+
   '<div class="grid md:grid-cols-2 gap-3"><label>Periodo cuya boleta se entregará<select class="input mt-1" name="periodo_id" required>'+periodOptions(data.periods,selectedPeriod)+'</select></label><label>Boleta anterior que se solicitará<select class="input mt-1" name="boleta_previa_periodo_id">'+periodOptions(data.periods,selectedPrevious,'Sin periodo específico')+'</select></label>'+
   '<label>Fecha de apertura<input class="input mt-1" type="date" name="fecha_inicio" value="'+esc(existing?.fecha_inicio||'')+'"></label><label>Fecha de cierre<input class="input mt-1" type="date" name="fecha_fin" value="'+esc(existing?.fecha_fin||'')+'"></label>'+
   '<label>Hora de apertura<input class="input mt-1" type="time" name="hora_inicio" value="'+esc((existing?.hora_inicio||'').slice(0,5))+'"></label><label>Hora de cierre<input class="input mt-1" type="time" name="hora_fin" value="'+esc((existing?.hora_fin||'').slice(0,5))+'"></label>'+
   '<label>Estado<select class="input mt-1" name="estado"><option value="borrador" '+(existing?.estado==='borrador'?'selected':'')+'>Borrador</option><option value="abierta" '+(existing?.estado==='abierta'?'selected':'')+'>Abierta</option><option value="cerrada" '+(existing?.estado==='cerrada'?'selected':'')+'>Cerrada</option></select></label></div>'+
   '<div class="grid md:grid-cols-2 gap-2"><label class="flex gap-2 items-center"><input type="checkbox" name="requiere_boleta_previa" '+(existing?.requiere_boleta_previa!==false?'checked':'')+'> Revisar boleta anterior</label><label class="flex gap-2 items-center"><input type="checkbox" name="requiere_credencial_frente" '+(existing?.requiere_credencial_frente!==false?'checked':'')+'> Validar frente de credencial</label><label class="flex gap-2 items-center"><input type="checkbox" name="requiere_credencial_reverso" '+(existing?.requiere_credencial_reverso!==false?'checked':'')+'> Validar reverso de credencial</label><label class="flex gap-2 items-center"><input type="checkbox" name="requiere_identificacion_acompanante" '+(existing?.requiere_identificacion_acompanante!==false?'checked':'')+'> Exigir identificación de padre, madre o tutor</label></div><p class="text-xs opacity-70">Zona horaria: Ciudad de México. Si dejas las horas vacías, la jornada estará disponible durante todo el día de las fechas configuradas.</p>'+
   '<div><b>Grupos participantes</b><div class="grid sm:grid-cols-2 lg:grid-cols-3 gap-2 mt-2">'+groups+'</div></div>'+
   '<button class="btn primary" type="submit">Guardar configuración</button></form></div>'+
   '<div class="card"><h3 class="font-bold">Configuraciones del ciclo '+esc(data.cycle)+'</h3>'+configs+'</div>'+
   '<div class="card"><h3 class="font-bold">Dar de baja un documento</h3><p class="text-sm opacity-70 mt-1">Úsalo para pérdida, extravío, deterioro o sustitución. Los folios históricos no se eliminan.</p><form id="jbCancelForm" class="grid md:grid-cols-3 gap-2 mt-3"><input class="input" name="folio" placeholder="Folio de boleta o credencial" required><input class="input" name="motivo" placeholder="Motivo de baja" required><input class="input" name="sustituido_por" placeholder="Folio nuevo (opcional)"><button class="btn danger md:col-span-3" type="submit">Dar de baja folio</button></form></div>'+
   '<div class="card"><h3 class="font-bold">Seguimiento de la jornada</h3><p class="text-sm opacity-70 mt-1">'+(home?.config?esc(home.config.periodo?.nombre||'Periodo')+' · '+esc(home.cycle)+' · '+esc(home.window?.message||''):'')+'</p>'+progress+'</div>'+
   '<div class="card"><h3 class="font-bold">Entregas registradas y acuses</h3><div class="scroll mt-3"><table class="table"><thead><tr><th>Alumno</th><th>Grupo</th><th>Fecha</th><th>Folio entregado</th><th>Estado</th><th>Acuse</th><th></th></tr></thead><tbody>'+(activeDeliveries.map(d=>{const student=Array.isArray(d.alumnos)?d.alumnos[0]:d.alumnos;const group=Array.isArray(d.grupos)?d.grupos[0]:d.grupos;return '<tr><td><b>'+esc(student?.nombre_completo||('Alumno #'+d.alumno_id))+'</b><small class="block opacity-70">'+esc(student?.matricula||'')+'</small></td><td>'+esc(group?.clave||d.grupo_id)+'</td><td>'+esc(new Date(d.entregada_at).toLocaleString('es-MX',{timeZone:'America/Mexico_City'}))+'</td><td>'+esc(d.boleta_entregada_folio||'—')+'</td><td>ITHLA-EB-'+String(d.id).padStart(8,'0')+'</td><td><div class="flex gap-1 flex-wrap"><button class="btn" type="button" onclick="jaguarBoletaDeliveryPrintStored('+Number(d.id)+')">Acuse</button><button class="btn danger" type="button" onclick="jaguarBoletaDeliveryReopen('+Number(d.id)+')">Reabrir</button></div></td></tr>';}).join(''))+'</tbody></table></div><p class="text-xs opacity-70 mt-2">El acuse puede volver a imprimirse sin repetir la entrega.</p></div></div>';
  $('jbConfigForm')?.addEventListener('submit',saveConfig);
  $('jbCancelForm')?.addEventListener('submit',cancelDocument);
}
async function saveConfig(event){
  event.preventDefault();const form=event.currentTarget,fd=new FormData(form);
  const body={action:'deliveryConfig',periodo_id:fd.get('periodo_id'),boleta_previa_periodo_id:fd.get('boleta_previa_periodo_id'),fecha_inicio:fd.get('fecha_inicio'),fecha_fin:fd.get('fecha_fin'),hora_inicio:fd.get('hora_inicio'),hora_fin:fd.get('hora_fin'),zona_horaria:'America/Mexico_City',estado:fd.get('estado'),grupo_ids:fd.getAll('grupo_ids'),requiere_boleta_previa:fd.has('requiere_boleta_previa'),requiere_credencial_frente:fd.has('requiere_credencial_frente'),requiere_credencial_reverso:fd.has('requiere_credencial_reverso'),requiere_identificacion_acompanante:fd.has('requiere_identificacion_acompanante')};
  const button=form.querySelector('button[type="submit"]');button.disabled=true;
  try{await api({},body);notify('Configuración de entrega guardada.');await load();}catch(e){notify(e.message);}finally{button.disabled=false;}
}
async function cancelDocument(event){
  event.preventDefault();const form=event.currentTarget,fd=new FormData(form);
  if(!confirm('El documento quedará cancelado y ya no se reconocerá como vigente. ¿Continuar?'))return;
  try{await api({}, {action:'documentCancel',folio:fd.get('folio'),motivo:fd.get('motivo'),sustituido_por:fd.get('sustituido_por')});notify('Documento dado de baja.');form.reset();}catch(e){notify(e.message);}
}
function renderAdvisor(root,data){
  if(!data.config){root.innerHTML='<div class="card"><span class="chip">ASESORÍA ESCOLAR</span><h2 class="text-2xl font-bold mt-2">Entrega de boletas</h2><p class="mt-3">Control Escolar todavía no ha abierto una jornada de entrega para este ciclo.</p></div>';return;}
  const windowState=data.window||{allowed:true,message:'Jornada disponible.'};
  const delivered=new Map((data.deliveries||[]).filter(x=>x.estado==='entregada').map(x=>[Number(x.alumno_id),x]));
  const reopened=new Map((data.deliveries||[]).filter(x=>x.estado==='reabierta').map(x=>[Number(x.alumno_id),x]));
  const currentBoletas=new Map((data.currentBoletas||[]).map(x=>[Number(x.alumno_id),x]));
  const groupOptions=(data.groups||[]).map(g=>'<option value="'+esc(g.id)+'">'+esc(g.clave)+' · '+esc(g.turno||'')+'</option>').join('');
  const students=jaguarOrdenarPersonas(data.students||[]).map(s=>{const d=delivered.get(Number(s.id)),reopenedDelivery=reopened.get(Number(s.id)),current=currentBoletas.get(Number(s.id)),antecedent=(data.antecedents||[]).find(a=>Number(a.alumno_id)===Number(s.id)),studentName=jaguarNombreInstitucional(s);return '<tr data-student-row data-group="'+esc(s.grupo_id)+'" data-search="'+esc((studentName+' '+s.matricula).toLowerCase())+'"><td><b>'+esc(studentName)+'</b><div class="text-xs opacity-70">'+esc(s.matricula)+'</div></td><td>'+esc(s.grupos?.clave||'—')+'</td><td>'+(d?'<span class="chip">Entregada</span>':reopenedDelivery?'<span class="chip">Reabierta</span>':antecedent?.tipo_antecedente==='equivalencia'?'<span class="chip">Equivalencia registrada</span>':antecedent?.tipo_antecedente==='sin_antecedente'?'<span class="chip">Sin antecedente requerido</span>':antecedent?.tipo_antecedente==='pendiente_revision'?'<span class="chip">Antecedente por revisar</span>':'<span class="chip">Pendiente</span>')+'</td><td><span class="text-xs">'+esc(d?.boleta_entregada_folio||reopenedDelivery?.boleta_entregada_folio||current?.folio||'No emitida')+'</span></td><td>'+(d?'<div class="flex flex-wrap items-center gap-2"><span class="text-xs opacity-70">Acuse disponible</span><button class="btn primary" type="button" onclick="jaguarBoletaDeliveryPrintStored('+Number(d.id)+')">Descargar acuse</button></div>':current?'<button class="btn primary" type="button" onclick="jaguarBoletaDeliveryOpen('+Number(s.id)+','+Number(s.grupo_id)+')">'+(reopenedDelivery?'Completar corrección':'Registrar entrega')+'</button>':'<span class="text-xs opacity-70">Generar boleta primero</span>')+'</td></tr>';}).join('');
  root.innerHTML='<div class="space-y-4"><div class="card"><span class="chip">ASESOR · '+esc(data.teacher?.nombre_completo||'')+'</span><h2 class="text-2xl font-bold mt-2">Entrega de boletas</h2><p class="text-sm mt-1 opacity-75">'+esc(data.config.periodo?.nombre||'Periodo')+' · '+esc(data.cycle)+'</p><div class="grid grid-cols-3 gap-2 mt-4"><div class="card"><b class="text-2xl">'+(data.students||[]).length+'</b><small class="block">Alumnos</small></div><div class="card"><b class="text-2xl">'+delivered.size+'</b><small class="block">Entregadas</small></div><div class="card"><b class="text-2xl">'+Math.max(0,(data.students||[]).length-delivered.size)+'</b><small class="block">Pendientes</small></div></div></div>'+
  '<div class="card"><div class="flex flex-wrap justify-between gap-2 items-center"><b>Control de entrega</b><span class="chip">'+esc(windowState.state||'')+'</span></div><p class="text-sm mt-2 '+(windowState.allowed?'text-emerald-400':'text-amber-400')+'">'+esc(windowState.message||'')+'</p><div class="grid md:grid-cols-2 gap-3 mt-3"><label>Grupo<select class="input mt-1" id="jbGroup">'+groupOptions+'</select></label><label>Buscar alumno<input class="input mt-1" id="jbSearch" placeholder="Nombre o matrícula"></label></div><div class="grid md:grid-cols-2 gap-3 mt-3"><label>Escanear credencial (lector USB)<input class="input mt-1" id="jbCredentialScan" autocomplete="off" placeholder="Escanea la matrícula y presiona Enter"></label><label>O escanear con cámara<input class="input mt-1" type="file" accept="image/*" capture="environment" data-ocr="studentScan"></label></div><p class="text-xs opacity-70 mt-2">La lista solo muestra los grupos asignados al asesor y participantes en la jornada. El escaneo solo localiza al alumno; la entrega exige validación documental.</p><div class="scroll mt-3"><table class="table"><thead><tr><th>Alumno</th><th>Grupo</th><th>Estado</th><th>Folio de boleta actual</th><th>Acción</th></tr></thead><tbody id="jbStudentsBody">'+students+'</tbody></table></div></div>'+
  '<div class="card"><h3 class="font-bold">Protección de documentos</h3><p class="text-sm opacity-70 mt-1">Las fotos se reconocen localmente en este dispositivo. Jaguar recibe únicamente folios y datos corregidos; no recibe ni almacena las imágenes.</p></div></div>';
  $('jbGroup')?.addEventListener('change',filterStudents);$('jbSearch')?.addEventListener('input',filterStudents);$('jbCredentialScan')?.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();$('jbSearch').value=e.currentTarget.value.trim();filterStudents();}});document.querySelectorAll('#jaguarBoletaDeliveryRoot [data-ocr="studentScan"]').forEach(input=>input.addEventListener('change',()=>processPhoto(input,null)));
  filterStudents();
}
function filterStudents(){
  const group=$('jbGroup')?.value||'',search=String($('jbSearch')?.value||'').toLowerCase();
  document.querySelectorAll('[data-student-row]').forEach(row=>{row.hidden=(group&&row.dataset.group!==group)||!row.dataset.search.includes(search);});
}
function openDelivery(studentId,groupId){
  const data=activeData,student=data?.students?.find(x=>Number(x.id)===Number(studentId));if(!student)return;if(data?.window&&!data.window.allowed){notify(data.window.message||'La jornada no está disponible en este horario.');return;}const currentBoleta=data?.currentBoletas?.find(x=>Number(x.alumno_id)===Number(studentId));if(!currentBoleta){notify('No hay una boleta vigente emitida para este periodo. Solicita a Control Escolar generarla antes de entregar.');return;}const antecedent=(data?.antecedents||[]).find(a=>Number(a.alumno_id)===Number(studentId));const antecedentDoc=antecedent?.tipo_antecedente==='equivalencia'?(data?.equivalencias||[]).find(d=>Number(d.id)===Number(antecedent.documento_verificable_id)):null;if(antecedent?.tipo_antecedente==='pendiente_revision'){notify('Control Escolar aún debe definir el antecedente académico de este alumno.');return;}if(antecedent?.tipo_antecedente==='equivalencia'&&!antecedentDoc){notify('La equivalencia asignada no está vigente. Solicita a Control Escolar revisar el expediente.');return;}photoState={boleta:antecedent?.tipo_antecedente==='equivalencia'||antecedent?.tipo_antecedente==='sin_antecedente',credfront:false,credback:false,guardian:false};
  const period=data.config.periodo_previo;
  const modal='<div id="jbDeliveryModal" class="fixed inset-0 z-[9999] bg-black/70 p-3 overflow-y-auto"><div class="max-w-2xl mx-auto my-5 card space-y-4"><div class="flex justify-between items-center gap-2"><div><span class="chip">VALIDACIÓN DOCUMENTAL</span><h2 class="text-xl font-bold mt-1">'+esc(student.nombre_completo)+'</h2><p class="text-xs opacity-70">'+esc(student.matricula)+' · '+esc(student.grupos?.clave||'')+'</p></div><div class="flex gap-2"><button class="btn" type="button" onclick="window.NEXO?.open?.()" title="Abrir el asistente NEXO">Ayuda NEXO</button><button class="btn" type="button" onclick="jaguarBoletaDeliveryClose()">Cerrar</button></div></div><div class="card text-center"><b>Boleta que se entregará</b><p class="text-sm mt-1">'+esc(currentBoleta.folio)+'</p></div><div class="card" id="jbMobileCaptureCard"><div class="text-center"><b>Vincular teléfono para captura documental</b><p class="text-xs opacity-70 mt-1">Escanea el código con la cámara del teléfono. El enlace vence en 30 minutos y admite un solo dispositivo.</p></div><div id="jbMobileCaptureResult" class="mt-4 text-center"><p class="text-sm opacity-70">Generando enlace seguro…</p></div><div class="flex flex-wrap justify-center gap-2 mt-4"><button class="btn danger" id="jbMobileCancel" type="button">Cerrar sesión y eliminar enlace</button><button class="btn primary" id="jbMobileReset" type="button">Generar / restablecer sesión</button></div></div><div class="card space-y-3" id="jbDeliveryReview" hidden><div><span class="chip">CAPTURA RECIBIDA</span><h3 class="font-bold text-lg mt-2">Revisión del asesor</h3><p class="text-xs opacity-70">Verifica los datos extraídos y compáralos con los documentos físicos. La recepción de datos no certifica autenticidad.</p></div><div class="grid md:grid-cols-2 gap-2"><label>Folio de boleta<input class="input mt-1" id="jbBoletaFolio"></label><label>Matrícula en boleta<input class="input mt-1" id="jbBoletaMatricula"></label><label class="md:col-span-2">Nombre en boleta<input class="input mt-1" id="jbBoletaNombre"></label><label>Matrícula en credencial<input class="input mt-1" id="jbCredMatricula"></label><label>Nombre en credencial<input class="input mt-1" id="jbCredNombre"></label><label>Código del reverso<input class="input mt-1" id="jbCredBackMatricula"></label><label>Folio de credencial<input class="input mt-1" id="jbCredFolio"></label></div><div class="border-t border-slate-500/20 pt-3"><b>Padre, madre o tutor</b><label class="flex gap-2 mt-2"><input type="checkbox" id="jbGuardianPresent"> Acudió acompañante</label><div class="grid md:grid-cols-2 gap-2 mt-2"><label>Nombre<input class="input mt-1" id="jbGuardianName"></label><label>Parentesco<select class="input mt-1" id="jbGuardianRelation"><option value="">Selecciona</option><option>Padre</option><option>Madre</option><option>Tutor legal</option><option>Abuelo/a autorizado</option><option>Otro autorizado</option></select></label><label class="md:col-span-2">Tipo de identificación<select class="input mt-1" id="jbGuardianDocumentType"><option value="">Selecciona</option><option>INE/IFE</option><option>Pasaporte</option><option>Licencia de conducir</option><option>Cédula profesional</option><option>Otra identificación oficial</option></select></label></div></div>'+(period?'<p class="text-xs">Periodo requerido: <b>'+esc(period.nombre)+' · '+esc(period.ciclo_escolar)+'</b></p><input type="hidden" id="jbBoletaPeriodId" value="'+esc(period.id)+'"><label class="flex items-start gap-2 text-sm"><input type="checkbox" id="jbPeriodManual"> Confirmo visualmente que esta boleta corresponde al periodo solicitado.</label>':'')+'<div class="space-y-2 text-sm"><label class="flex gap-2"><input type="checkbox" id="jbBoletaConfirmed"> Revisé la boleta y corresponde al alumno.</label><label class="flex gap-2"><input type="checkbox" id="jbBoletaRetirada"> Recibí físicamente la boleta anterior.</label><label class="flex gap-2"><input type="checkbox" id="jbCredFrontConfirmed"> Revisé el frente de la credencial.</label><label class="flex gap-2"><input type="checkbox" id="jbCredBackConfirmed"> Revisé el reverso de la credencial.</label><label class="flex gap-2"><input type="checkbox" id="jbGuardianChecked"> Verifiqué visualmente la identificación del acompañante.</label></div><label class="block">Observaciones (opcional)<textarea class="input mt-1" id="jbDeliveryNotes" rows="2" maxlength="500"></textarea></label><div id="jbMobileValidationSummary" class="text-sm" aria-live="polite"></div><div class="flex justify-end"><button class="btn primary" type="button" id="jbConfirmDelivery">Confirmar entrega</button></div></div></div></div>';
document.body.insertAdjacentHTML('beforeend',modal);
  const root=$('jbDeliveryModal');
  if(antecedentDoc){$('jbBoletaFolio').value=antecedentDoc.folio;$('jbBoletaMatricula').value=student.matricula||'';$('jbBoletaNombre').value=student.nombre_completo||'';$('jbBoletaConfirmed').checked=true;const receiptCheck=$('jbBoletaRetirada');if(receiptCheck?.closest('label'))receiptCheck.closest('label').hidden=true;const periodLabel=$('jbBoletaPeriodId')?.closest('label');if(periodLabel)periodLabel.hidden=true;const camera=root.querySelector('[data-ocr="boleta"]');if(camera?.closest('label'))camera.closest('label').hidden=true;}
  if(antecedent?.tipo_antecedente==='sin_antecedente'){const receiptCheck=$('jbBoletaRetirada');if(receiptCheck?.closest('label'))receiptCheck.closest('label').hidden=true;const camera=root.querySelector('[data-ocr="boleta"]');if(camera?.closest('label'))camera.closest('label').hidden=true;}
  root.querySelectorAll('[data-ocr]').forEach(input=>input.addEventListener('change',()=>processPhoto(input,student)));
  $('jbConfirmDelivery').addEventListener('click',()=>submitDelivery(student,groupId));
  $('jbMobileCancel')?.addEventListener('click',async()=>{
    const button=$('jbMobileCancel');if(button?.disabled)return;
    if(!confirm('Se invalidará el enlace actual y el teléfono ya no podrá continuar. ¿Deseas cerrar la sesión?'))return;
    if(button)button.disabled=true;
    try{await cancelMobileCapture();notify('Sesión cerrada y enlace invalidado.');}
    catch(e){notify(e.message);}
    finally{if(button)button.disabled=false;}
  });
  $('jbMobileReset')?.addEventListener('click',async()=>{
    const button=$('jbMobileReset');if(button?.disabled)return;
    if(button)button.disabled=true;
    try{await resetMobileCapture(student,groupId);notify('Se generó un nuevo enlace temporal.');}
    catch(e){notify(e.message);}
    finally{if(button)button.disabled=false;}
  });
  startMobileCapture(student,groupId);
}

async function mobileCaptureApi(body=null,sessionId=''){
 const auth=await window.ithlaNexoAuth?.();if(!auth?.token||!auth?.sid)throw Error('Tu sesión terminó. Inicia sesión nuevamente.');
 const url='/api/boleta-capture'+(sessionId?'?sessionId='+encodeURIComponent(sessionId):'');
 const response=await fetch(url,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+auth.token,'X-ITHLA-Session':auth.sid,...(body?{'Content-Type':'application/json'}:{})},cache:'no-store',...(body?{body:JSON.stringify(body)}:{})});
 const data=await response.json().catch(()=>({}));if(!response.ok||!data.ok)throw Object.assign(Error(data.error||'No se pudo completar la captura móvil.'),{status:response.status});return data.data;
}
async function startMobileCapture(student,groupId){
 const box=$('jbMobileCaptureResult');if(!box)return;
 box.innerHTML='<p class="text-sm opacity-70">Generando enlace seguro…</p>';
 try{
  const session=await mobileCaptureApi({action:'create',config_id:activeData.config.id,grupo_id:groupId,alumno_id:student.id});
  mobileCaptureSessionId=session.sessionId;
  box.innerHTML='<div id="jbMobileQr" class="mx-auto inline-flex justify-center rounded-xl p-3 bg-white text-slate-900"></div><div id="jbMobileLinkWrap" class="max-w-md mx-auto mt-3"><input id="jbMobileUrl" class="input w-full text-center" readonly aria-label="Enlace temporal de captura"><button id="jbMobileCopy" type="button" class="btn">Copiar enlace seguro</button></div><div id="jbMobileStatus" class="mt-4 text-sm" aria-live="polite">Esperando conexión del teléfono…</div>';
  try{const qr=await import('https://cdn.jsdelivr.net/npm/qrcode@1.5.4/+esm');const img=document.createElement('img');img.alt='QR temporal para captura documental móvil';img.width=220;img.height=220;img.src=await qr.toDataURL(session.mobileUrl,{width:440,margin:2,errorCorrectionLevel:'M'});$('jbMobileQr').replaceChildren(img);}catch{$('jbMobileQr').textContent='No se pudo generar el QR';}
  $('jbMobileUrl').value=session.mobileUrl;
  $('jbMobileCopy').onclick=async()=>{try{await navigator.clipboard.writeText(session.mobileUrl);notify('Enlace temporal copiado.');}catch{notify('No se pudo copiar el enlace en este navegador.');}};
  pollMobileCapture(session.sessionId,student);
 }catch(e){box.innerHTML='<p class="text-sm text-rose-500">✕ '+esc(e.message)+'</p>';}
}
function showMobileWaiting(){
 const qr=$('jbMobileQr'),link=$('jbMobileLinkWrap'),status=$('jbMobileStatus');
 if(qr)qr.hidden=true;if(link)link.hidden=true;
 if(status)status.innerHTML='<div class="flex flex-col items-center gap-3 py-5"><span class="jb-secure-spinner" role="status" aria-label="Esperando respuesta del servidor"></span><b>Teléfono conectado</b><span class="text-xs opacity-70">Esperando que termine la captura y llegue la respuesta del servidor…</span></div>';
}
async function cancelMobileCapture(){
 if(mobileCaptureTimer)clearTimeout(mobileCaptureTimer);mobileCaptureTimer=null;
 const id=mobileCaptureSessionId;
 if(id)await mobileCaptureApi({action:'cancel',sessionId:id});
 mobileCaptureSessionId=null;
 const box=$('jbMobileCaptureResult');if(box)box.innerHTML='<p class="text-sm text-rose-500">Sesión cerrada. El enlace anterior quedó invalidado.</p>';
 const review=$('jbDeliveryReview');if(review)review.hidden=true;
}
async function resetMobileCapture(student,groupId){
 const button=$('jbMobileReset');if(button)button.disabled=true;
 try{await cancelMobileCapture();await startMobileCapture(student,groupId);}
 finally{if(button)button.disabled=false;}
}
function normalizeDeliveryText(value){return String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9 ]/g,' ').replace(/\s+/g,' ').trim();}
async function pollMobileCapture(sessionId,student){
 if(mobileCaptureTimer)clearTimeout(mobileCaptureTimer);
 try{
  const d=await mobileCaptureApi(null,sessionId);
  if(d.estado==='submitted'&&d.capture_payload){
   const p=d.capture_payload;
   const review=$('jbDeliveryReview');if(review)review.hidden=false;
   $('jbBoletaFolio').value=p.boleta_folio||$('jbBoletaFolio').value;
   $('jbBoletaMatricula').value=p.boleta_matricula||$('jbBoletaMatricula').value;
   $('jbBoletaNombre').value=p.boleta_nombre||$('jbBoletaNombre').value;
   $('jbCredMatricula').value=p.credencial_matricula||$('jbCredMatricula').value;
   $('jbCredNombre').value=p.credencial_nombre||$('jbCredNombre').value;
   $('jbCredBackMatricula').value=p.credencial_codigo_matricula||$('jbCredBackMatricula').value;
   $('jbCredFolio').value=p.credencial_folio||$('jbCredFolio').value;
   $('jbGuardianName').value=p.acompanante_nombre||$('jbGuardianName').value;
   $('jbGuardianRelation').value=p.acompanante_parentesco||$('jbGuardianRelation').value;
   $('jbGuardianDocumentType').value=p.acompanante_documento_tipo||$('jbGuardianDocumentType').value;
   $('jbGuardianPresent').checked=p.acompanante_presente===true;
   $('jbBoletaConfirmed').checked=p.confirmations?.boleta===true;
   $('jbBoletaRetirada').checked=p.confirmations?.retired===true;
   $('jbCredFrontConfirmed').checked=p.confirmations?.credfront===true;
   $('jbCredBackConfirmed').checked=p.confirmations?.credback===true;
   $('jbGuardianChecked').checked=p.confirmations?.guardian===true;
   photoState={...photoState,...p.photoState};
   const studentAntecedent=(activeData?.antecedents||[]).find(a=>Number(a.alumno_id)===Number(student.id));
   if(studentAntecedent?.tipo_antecedente==='equivalencia'){photoState.boleta=true;$('jbBoletaConfirmed').checked=true;}
   const expected=normalizeDeliveryText(student.matricula),observed=[p.boleta_matricula,p.credencial_matricula,p.credencial_codigo_matricula].map(normalizeDeliveryText).filter(Boolean);
   const mismatch=p.validation?.matricula?.observed?.some(x=>x.match===false)??observed.some(v=>v!==expected);
   const nameExpected=normalizeDeliveryText(student.nombre_completo),nameObserved=[p.boleta_nombre,p.credencial_nombre].map(normalizeDeliveryText).filter(Boolean);
   const nameMismatch=p.validation?.names?.some(x=>x.match===false)??(nameObserved.length===0||nameObserved.some(v=>!v.includes(nameExpected)&&!nameExpected.includes(v)));
   const analyses=Object.entries(p.documentAnalysis||{}).filter(([,v])=>v);
   const analysisWarnings=analyses.flatMap(([kind,v])=>(v.warnings||[]).map(w=>kind+': '+w));
   const lowConfidence=p.validation?.lowConfidence===true||analyses.some(([,v])=>v.review_required||Object.values(v.field_confidence||{}).some(n=>Number(n)<70));
   const serverMessages=Array.isArray(p.validation?.messages)?p.validation.messages:[];
   const needsReview=p.validation?.status==='review'||mismatch||nameMismatch||lowConfidence||analysisWarnings.length>0;
   const status=$('jbMobileStatus');
   if(needsReview){status.innerHTML='<div class="rounded-xl border border-amber-400/50 bg-amber-500/10 p-3"><b class="text-amber-600">! Captura recibida; requiere revisión del asesor</b><p class="text-xs mt-1">'+(mismatch?'La matrícula no coincide con el expediente oficial. ':'')+(nameMismatch?'El nombre requiere comparación. ':'')+(lowConfidence?'Hay campos con confianza OCR baja. ':'')+esc([...serverMessages,...analysisWarnings].slice(0,7).join(' · '))+' Corrige los datos si procede y compara los documentos físicos antes de confirmar.</p></div>';}
   else{status.innerHTML='<div class="rounded-xl border border-emerald-400/50 bg-emerald-500/10 p-3"><b class="text-emerald-600">✓ Datos consistentes; revisión visual pendiente</b><p class="text-xs mt-1">El servidor comparó matrícula y nombre con el expediente del alumno. Esto no acredita autenticidad: revisa los documentos físicos y confirma la entrega desde esta computadora.</p></div>';}
   const summary=$('jbMobileValidationSummary');if(summary)summary.innerHTML=needsReview?'<p class="text-amber-600 font-semibold">Revisión requerida</p><p class="text-xs opacity-75">'+esc([...serverMessages,...analysisWarnings].slice(0,8).join(' · '))+'</p>':'<p class="text-emerald-600 font-semibold">Datos recibidos. Revisión visual obligatoria.</p>';
   const card=$('jbMobileCaptureCard');if(card)card.dataset.state='submitted';const qr=$('jbMobileQr'),link=$('jbMobileLinkWrap');if(qr)qr.hidden=true;if(link)link.hidden=true;return;
  }
  if(['expired','cancelled','consumed'].includes(d.estado)){const status=$('jbMobileStatus');if(status)status.innerHTML='<b class="text-rose-500">✕ La sesión terminó. Genera un nuevo QR.</b>';return;}
  const status=$('jbMobileStatus');if(d.mobile_opened_at){showMobileWaiting();}else if(status)status.textContent='Esperando conexión del teléfono…';
  mobileCaptureTimer=setTimeout(()=>pollMobileCapture(sessionId,student),1800);
 }catch(e){const status=$('jbMobileStatus');if(status){const severe=e.status===410||e.status>=500;status.innerHTML='<b class="'+(severe?'text-rose-500':'text-amber-600')+'">'+(severe?'✕ ':'! ')+esc(e.message)+'</b>';}if(e.status===410)return;mobileCaptureTimer=setTimeout(()=>pollMobileCapture(sessionId,student),3500);}
}

async function getWorker(){
  if(!window.Tesseract){
    await new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/tesseract.min.js';script.onload=resolve;script.onerror=()=>reject(Error('No se pudo cargar el motor OCR. Puedes corregir los campos manualmente.'));document.head.appendChild(script);});
  }
  if(!ocrWorker)ocrWorker=await window.Tesseract.createWorker('spa');
  return ocrWorker;
}
async function barcodeFromFile(file){
  if(!('BarcodeDetector' in window)||!window.createImageBitmap)return '';
  try{
    const bitmap=await createImageBitmap(file),detector=new BarcodeDetector({formats:['code_128','qr_code']});
    const codes=await detector.detect(bitmap);bitmap.close?.();
    return codes.find(x=>x.format==='code_128')?.rawValue||'';
  }catch{return '';}
}
function findMatricula(text){
  const labeled=String(text||'').match(/MATR[IÍ]CULA\s*[:#-]?\s*([A-Z0-9][A-Z0-9-]{2,30})/i);
  if(labeled)return labeled[1].replace(/[^A-Z0-9-]/gi,'').toUpperCase();
  return '';
}
function findFolio(text){
  const raw=String(text||'').toUpperCase().replace(/\s+/g,' ');
  const labeled=raw.match(/FOLIO\s*[:#-]?\s*([A-Z0-9][A-Z0-9-]{6,70})/);
  if(labeled)return labeled[1].replace(/[^A-Z0-9-]/g,'');
  const matches=raw.match(/\b(?:ITHLA|CRD|BOL|BOLETA)-[A-Z0-9-]{8,70}\b/g)||[];
  return matches[0]||'';
}
function findName(text){
  const lines=String(text||'').split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
  const index=lines.findIndex(x=>/NOMBRE(?: DEL ALUMNO)?/i.test(x));
  if(index>=0){const sameLine=lines[index].replace(/.*NOMBRE(?: DEL ALUMNO)?\s*[:#-]?/i,'').trim();return sameLine||lines[index+1]||'';}
  return '';
}
async function processPhoto(input,student){
  const kind=input.dataset.ocr,file=input.files?.[0];if(!file)return;
  const status=document.querySelector('[data-status="'+kind+'"]');if(status)status.textContent='Reconociendo texto en este dispositivo…';
  try{
    const [worker,barcode]=await Promise.all([getWorker(),barcodeFromFile(file)]);
    const result=await worker.recognize(file),text=result.data?.text||'';
    if(kind==='boleta'){
      $('jbBoletaFolio').value=findFolio(text)||$('jbBoletaFolio').value;
      $('jbBoletaMatricula').value=findMatricula(text)||$('jbBoletaMatricula').value;
      $('jbBoletaNombre').value=findName(text)||$('jbBoletaNombre').value;
    }else if(kind==='credfront'){
      $('jbCredMatricula').value=barcode||findMatricula(text)||$('jbCredMatricula').value;
      $('jbCredNombre').value=findName(text)||$('jbCredNombre').value;
    }else if(kind==='credback'){
      $('jbCredBackMatricula').value=barcode||findMatricula(text)||$('jbCredBackMatricula').value;
      $('jbCredFolio').value=findFolio(text)||$('jbCredFolio').value;
    }else if(kind==='guardian'){
      $('jbGuardianPresent').checked=true;
      $('jbGuardianName').value=findName(text)||$('jbGuardianName').value;
      if(status)status.textContent='Lectura local completada. Revisa el nombre y verifica visualmente el documento original; la imagen se descartará.';
    }else if(kind==='studentScan'){
      const scanned=barcode||findMatricula(text);
      if(scanned&&$('jbSearch')){$('jbSearch').value=scanned;filterStudents();if(status)status.textContent='Matrícula detectada: '+scanned;}
      else if(status)status.textContent='No se detectó una matrícula. Usa el lector USB o busca por nombre.';
    }
    if(!['guardian','studentScan'].includes(kind)&&status)status.textContent='Lectura completada. Revisa y corrige los campos si hace falta.';
  }catch(e){if(status)status.textContent='No se pudo reconocer automáticamente. Captura los datos manualmente.';notify(e.message);}
  finally{if(kind in photoState)photoState[kind]=true;input.value='';}
}
async function submitDelivery(student,groupId){
  const button=$('jbConfirmDelivery');button.disabled=true;
  const antecedent=(activeData.antecedents||[]).find(a=>Number(a.alumno_id)===Number(student.id));
  if(antecedent?.tipo_antecedente==='pendiente_revision'){notify('Control Escolar aún debe definir el antecedente académico de este alumno.');button.disabled=false;return;}
  const requirePrevious=antecedent?.tipo_antecedente==='sin_antecedente'?false:['boleta_jaguar','equivalencia'].includes(antecedent?.tipo_antecedente)?true:activeData.config.requiere_boleta_previa;
  const requiresPhysicalBoleta=requirePrevious&&antecedent?.tipo_antecedente!=='equivalencia';
  if(requiresPhysicalBoleta&&!photoState.boleta){notify('Fotografía primero la boleta anterior.');button.disabled=false;return;}
  if(requiresPhysicalBoleta&&!$('jbBoletaNombre')?.value.trim()){notify('Captura o corrige el nombre que aparece en la boleta anterior.');button.disabled=false;return;}
  if(requiresPhysicalBoleta&&!$('jbBoletaRetirada')?.checked){notify('Confirma que recibiste la boleta anterior para renovación.');button.disabled=false;return;}
  if(requirePrevious&&antecedent?.tipo_antecedente==='equivalencia'&&!$('jbBoletaFolio')?.value.trim()){notify('No se encontró el folio de equivalencia asignado.');button.disabled=false;return;}
  if(activeData.config.requiere_credencial_frente&&!photoState.credfront){notify('Fotografía el frente de la credencial.');button.disabled=false;return;}
  if(activeData.config.requiere_credencial_reverso&&!photoState.credback){notify('Fotografía el reverso de la credencial.');button.disabled=false;return;}
  if((requirePrevious&&!$('jbBoletaConfirmed')?.checked)||(activeData.config.requiere_credencial_frente&&!$('jbCredFrontConfirmed')?.checked)||(activeData.config.requiere_credencial_reverso&&!$('jbCredBackConfirmed')?.checked)){notify('Confirma la revisión visual de los documentos requeridos.');button.disabled=false;return;}
  const guardianPresent=$('jbGuardianPresent')?.checked===true;
  const guardianRequired=activeData.config.requiere_identificacion_acompanante!==false;
  if(guardianRequired&&!guardianPresent){notify('Esta jornada requiere la presencia del padre, madre o tutor con identificación.');button.disabled=false;return;}
  if(guardianPresent&&(!photoState.guardian||!$('jbGuardianChecked')?.checked)){notify('Fotografía la identificación del acompañante y confirma su revisión visual.');button.disabled=false;return;}
  if(guardianPresent&&(!$('jbGuardianName')?.value.trim()||!$('jbGuardianRelation')?.value||!$('jbGuardianDocumentType')?.value)){notify('Completa nombre, parentesco y tipo de identificación del acompañante.');button.disabled=false;return;}
  const body={
    action:'deliveryConfirm',config_id:activeData.config.id,grupo_id:groupId,alumno_id:student.id,
    boleta_folio:$('jbBoletaFolio')?.value,boleta_matricula:$('jbBoletaMatricula')?.value,boleta_nombre:$('jbBoletaNombre')?.value,boleta_retirada:$('jbBoletaRetirada')?.checked===true,boleta_confirmada:$('jbBoletaConfirmed')?.checked===true,credencial_frente_confirmada:$('jbCredFrontConfirmed')?.checked===true,credencial_reverso_confirmada:$('jbCredBackConfirmed')?.checked===true,
    boleta_periodo_id:$('jbBoletaPeriodId')?.value||null,boleta_periodo_confirmado:$('jbPeriodManual')?.checked===true,
    credencial_matricula:$('jbCredMatricula')?.value,credencial_nombre:$('jbCredNombre')?.value,credencial_codigo_matricula:$('jbCredBackMatricula')?.value,credencial_folio:$('jbCredFolio')?.value,
    acompanante_presente:guardianPresent,acompanante_verificado:$('jbGuardianChecked')?.checked===true,acompanante_identificacion_validada:guardianPresent&&photoState.guardian&&$('jbGuardianChecked')?.checked===true,acompanante_nombre:$('jbGuardianName')?.value||'',acompanante_parentesco:$('jbGuardianRelation')?.value||'',acompanante_documento_tipo:$('jbGuardianDocumentType')?.value||'',
    observaciones:$('jbDeliveryNotes')?.value||''
  };
  try{const saved=await api({},body);if(mobileCaptureSessionId){try{await mobileCaptureApi({action:'consume',sessionId:mobileCaptureSessionId});}catch(e){console.warn('No se pudo limpiar la sesión móvil:',e.message);}mobileCaptureSessionId=null;}lastReceipt={...saved,alumnos:student,grupos:student.grupos,docentes:activeData.teacher,periodo:activeData.config.periodo};notify('Entrega confirmada y registrada.');closeModal();showReceipt(lastReceipt);await load();}
  catch(e){notify(e.message);}finally{button.disabled=false;}
}
let lastReceipt=null;
function receiptHtml(d){
  const student=Array.isArray(d.alumnos)?d.alumnos[0]:d.alumnos||{};
  const group=Array.isArray(d.grupos)?d.grupos[0]:d.grupos||{};
  const teacher=Array.isArray(d.docentes)?d.docentes[0]:d.docentes||{};
  const folio='ITHLA-EB-'+String(d.id||0).padStart(8,'0');
  const sameConfig=Number(d.config_id||d.configuracion_id||0)===Number(activeData?.config?.id||-1);
  const deliveredPeriod=d.periodo||d.configuracion?.periodo||(sameConfig?activeData?.config?.periodo:null)||null;
  const requestedPeriod=d.periodo_solicitado||d.configuracion?.periodo_previo||(sameConfig?activeData?.config?.periodo_previo:null)||null;
  const date=d.entregada_at?new Date(d.entregada_at).toLocaleString('es-MX',{timeZone:'America/Mexico_City'}):'—';
  const rows=[
   ['Fecha y hora',date],['Estudiante',student.nombre_completo||'—'],['Matrícula',student.matricula||'—'],
   ['Grado y grupo',group.grado?group.grado+'° · '+(group.clave||'—'):(group.clave||'—')],
   ['Periodo de boleta solicitado',requestedPeriod?.nombre?(requestedPeriod.nombre+' · '+(requestedPeriod.ciclo_escolar||'')):'No disponible en el registro'],
   ['Periodo de boleta entregado',deliveredPeriod?.nombre?(deliveredPeriod.nombre+' · '+(deliveredPeriod.ciclo_escolar||'')):'No disponible en el registro'],
   ['Folio de boleta entregada',d.boleta_entregada_folio||'—'],
   ['Boleta anterior recibida',d.boleta_folio||'No aplica'],['Credencial escolar revisada',d.credencial_folio||'Revisión registrada'],
   ['Persona que recibe',d.acompanante_nombre||'No se registró acompañante'],
   ['Parentesco',d.acompanante_parentesco||'—'],['Identificación',d.acompanante_documento_tipo||'No aplica'],
   ['Responsable de entrega',teacher.nombre_completo||'Asesor asignado']
  ];
  const tableRows=rows.map(([label,value])=>'<tr><th scope="row">'+esc(label)+'</th><td>'+esc(value)+'</td></tr>').join('');
  const html='<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Acuse '+esc(folio)+'</title><style>'+
   '@page{size:A4;margin:15mm 16mm}*{box-sizing:border-box}body{font:10.5pt Segoe UI,Arial,sans-serif;color:#233449;margin:0;background:#fff;line-height:1.5}.sheet{max-width:178mm;margin:0 auto;position:relative;border:1px solid #e0e5eb;padding:0 9mm 8mm}header{text-align:center;padding:8mm 8mm 7mm;border-top:6px solid #1b365d;border-bottom:2px solid #d4af37;background:linear-gradient(180deg,#f8fafc 0%,#fff 100%);position:relative}.crest{width:21mm;height:21mm;margin:0 auto 3mm;display:flex;align-items:center;justify-content:center;background:#fff}.crest img{width:100%;height:100%;object-fit:contain}.institution{font:700 10pt Georgia,serif;letter-spacing:.075em;color:#1b365d}.department{font:700 7pt Arial,sans-serif;letter-spacing:.2em;color:#008080;margin-top:2mm}.document-title{font:700 19pt Georgia,serif;color:#1b365d;margin:6mm 0 1.5mm}.subtitle{font:700 7.5pt Arial,sans-serif;color:#788697;letter-spacing:.16em}.folio{display:inline-block;margin-top:4mm;padding:2.5mm 9mm;border:1px solid #d4af37;background:#fff;color:#1b365d;font:700 10pt Arial,sans-serif;letter-spacing:.1em}.section-title{margin:7mm 0 2.5mm;color:#008080;font:700 7.5pt Arial,sans-serif;letter-spacing:.15em;text-align:center}.data-table{width:100%;border-collapse:separate;border-spacing:0;table-layout:fixed;border:1px solid #cbd5df;border-radius:2mm;overflow:hidden}.data-table th,.data-table td{padding:2.8mm 3mm;border-right:1px solid #dce3e9;border-bottom:1px solid #dce3e9;vertical-align:middle;text-align:center!important;overflow-wrap:anywhere}.data-table tr:last-child th,.data-table tr:last-child td{border-bottom:0}.data-table th:last-child,.data-table td:last-child{border-right:0}.data-table th{width:35%;background:#edf2f6;color:#334b63;font:700 7.5pt Arial,sans-serif;letter-spacing:.045em;text-transform:uppercase}.data-table td{background:#fff;color:#1d2d3e;font:600 9.2pt Arial,sans-serif}.data-table tr:nth-child(even) td{background:#fbfcfd}.signatures{display:grid;grid-template-columns:1fr 1fr;gap:18mm;margin:18mm 7mm 0;text-align:center;break-inside:avoid}.signature{padding-top:2mm;border-top:1px solid #536477;color:#34465a;font:700 7.5pt Arial,sans-serif;min-height:12mm}.notice{margin:9mm 0 0;padding:3.5mm 4mm;border:1px solid #e5d7ad;border-left:3px solid #d4af37;background:#fbfaf6;color:#596575;font:7.5pt Arial,sans-serif;text-align:center}.footer{margin-top:6mm;padding-top:3mm;border-top:1px solid #d9e1e8;text-align:center;color:#758292;font:6.8pt Arial,sans-serif;letter-spacing:.025em}.footer strong{color:#1b365d;font:700 8pt Georgia,serif}@media print{body{print-color-adjust:exact;-webkit-print-color-adjust:exact}.sheet{border:0}.data-table tr,.signatures,.notice{break-inside:avoid;page-break-inside:avoid}}@media screen{body{background:#e9edf2;padding:10mm 0}.sheet{background:#fff;padding:0 9mm 8mm;box-shadow:0 8px 30px #1b365d18}}'+
   '</style></head><body><main class="sheet"><header><div class="crest"><img src="/assets/ithla-logo.png" alt="Escudo institucional del ITHLA"></div><div class="institution">INSTITUTO TECNOLÓGICO E HISTÓRICO LATINOAMERICANO</div><div class="department">PLATAFORMA JAGUAR · CONTROL ESCOLAR</div><h1 class="document-title">Acuse de entrega de boleta</h1><div class="subtitle">CONSTANCIA DE RECEPCIÓN DOCUMENTAL</div><div class="folio">'+esc(folio)+'</div></header><h2 class="section-title">IDENTIFICACIÓN Y DETALLE DE LA ENTREGA</h2><table class="data-table"><tbody>'+tableRows+'</tbody></table><div class="signatures"><div class="signature">Nombre y firma de quien recibe</div><div class="signature">Nombre y firma del responsable de entrega</div></div><p class="notice">Este acuse acredita el registro administrativo de entrega en Plataforma Jaguar. La fotografía de identificaciones se procesa localmente y no se conserva en la plataforma. Conserva este folio para cualquier aclaración.</p><div class="footer"><strong>ITHLA · Scientia, Humanitas et Progressum</strong><br>CCT 15USU0128X · Documento generado desde los registros institucionales</div></main></body></html>';
  return {folio,date,html};
}
function showReceipt(d){
  const r=receiptHtml(d);
  document.body.insertAdjacentHTML('beforeend','<div id="jbReceiptModal" class="fixed inset-0 z-[10000] bg-black/70 p-3 overflow-y-auto"><div class="max-w-xl mx-auto my-8 card space-y-3"><span class="chip">ENTREGA REGISTRADA</span><h2 class="text-xl font-bold">Acuse generado</h2><p class="text-sm">Folio: <b>'+esc(r.folio)+'</b></p><p class="text-sm opacity-75">La entrega quedó registrada. Puedes imprimir el acuse o guardarlo como PDF.</p><div class="flex flex-wrap justify-end gap-2"><button class="btn" type="button" onclick="jaguarBoletaDeliveryCloseReceipt()">Cerrar</button><button class="btn primary" type="button" onclick="jaguarBoletaDeliveryPrintLast()">Imprimir / Guardar PDF</button></div></div></div>');
}
function printReceipt(d){
  const r=receiptHtml(d),w=window.open('','_blank','width=900,height=720');
  if(!w){notify('El navegador bloqueó la ventana de impresión. Permite ventanas emergentes para imprimir el acuse.');return;}
  w.document.open();w.document.write(r.html);w.document.close();w.focus();setTimeout(()=>w.print(),350);
}
function closeModal(){if(mobileCaptureTimer)clearTimeout(mobileCaptureTimer);mobileCaptureTimer=null;if(mobileCaptureSessionId){mobileCaptureApi({action:'cancel',sessionId:mobileCaptureSessionId}).catch(()=>{});mobileCaptureSessionId=null;}$('jbDeliveryModal')?.remove();}
function printStoredReceipt(id){const d=activeData?.deliveries?.find(x=>Number(x.id)===Number(id));if(!d){notify('No se encontró el acuse solicitado.');return;}printReceipt(d);}
function closeReceipt(){lastReceipt=null;$('jbReceiptModal')?.remove();}
function printLastReceipt(){if(lastReceipt)printReceipt(lastReceipt);}
async function reopenDelivery(id){
  const reason=prompt('Motivo para solicitar la reapertura de esta entrega:');if(!reason||reason.trim().length<8)return;
  try{await api({}, {action:'deliveryReopen',entrega_id:id,motivo:reason});notify('Solicitud de reapertura registrada.');await load();}
  catch(e){notify(e.message);}
}
window.jaguarBoletaDeliveryPage=page;
window.jaguarBoletaDeliveryReload=()=>load();
window.jaguarBoletaDeliveryOpen=openDelivery;
window.jaguarBoletaDeliveryClose=closeModal;
window.jaguarBoletaDeliveryReopen=reopenDelivery;
window.jaguarBoletaDeliveryPrintStored=printStoredReceipt;
window.jaguarBoletaDeliveryCloseReceipt=closeReceipt;
window.jaguarBoletaDeliveryPrintLast=printLastReceipt;
const style=document.createElement('style');style.textContent='@keyframes jbSpin{to{transform:rotate(360deg)}}.jb-secure-spinner{display:inline-block;width:46px;height:46px;border:4px solid rgba(100,116,139,.25);border-top-color:#0d9488;border-radius:50%;animation:jbSpin .8s linear infinite}';document.head.appendChild(style);
})();