(()=>{'use strict';
let ocrWorker=null,activeData=null,photoState={boleta:false,credfront:false,credback:false,guardian:false};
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
    if(manager){const home=await api({view:'deliveryHome'}).catch(()=>null);renderManager(root,manager,home);return;}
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
  const configs=(data.configs||[]).map(c=>'<div class="flex flex-wrap justify-between gap-2 border-b border-slate-500/20 py-2"><span><b>'+esc(c.periodo?.nombre||'Periodo')+'</b> · '+esc(c.ciclo)+' · '+esc(c.estado)+'</span><span class="text-sm">'+(c.grupos||[]).length+' grupos</span></div>').join('')||'<p class="text-sm opacity-70">Todavía no hay jornadas configuradas.</p>';
  const activeStudents=home?.students||[],activeDeliveries=home?.deliveries||[];
  const deliveredIds=new Set(activeDeliveries.filter(x=>x.estado==='entregada').map(x=>Number(x.alumno_id)));
  const progress=home?.config?'<div class="grid grid-cols-3 gap-2 mt-3"><div class="card"><b class="text-2xl">'+activeStudents.length+'</b><small class="block">Alumnos asignados</small></div><div class="card"><b class="text-2xl">'+deliveredIds.size+'</b><small class="block">Entregas confirmadas</small></div><div class="card"><b class="text-2xl">'+Math.max(0,activeStudents.length-deliveredIds.size)+'</b><small class="block">Pendientes</small></div></div><div class="scroll mt-3"><table class="table"><thead><tr><th>Grupo</th><th>Alumnos</th><th>Entregados</th><th>Pendientes</th></tr></thead><tbody>'+(home.groups||[]).map(g=>{const students=activeStudents.filter(s=>Number(s.grupo_id)===Number(g.id));const done=students.filter(s=>deliveredIds.has(Number(s.id))).length;return '<tr><td>'+esc(g.clave)+'</td><td>'+students.length+'</td><td>'+done+'</td><td>'+Math.max(0,students.length-done)+'</td></tr>';}).join('')+'</tbody></table></div>':'<p class="text-sm opacity-70 mt-2">No hay una jornada abierta actualmente.</p>';
  root.innerHTML='<div class="space-y-4">'+
   '<div class="card"><span class="chip">CONTROL ESCOLAR</span><h2 class="text-2xl font-bold mt-2">Entrega de boletas</h2><p class="text-sm mt-2 opacity-75">Configura periodos, grupos, requisitos documentales y fechas. Las fotografías se procesan en el dispositivo y no se guardan.</p></div>'+
   '<div class="card"><h3 class="text-lg font-bold">Nueva configuración / edición</h3><form id="jbConfigForm" class="space-y-3 mt-3">'+
   '<div class="grid md:grid-cols-2 gap-3"><label>Periodo cuya boleta se entregará<select class="input mt-1" name="periodo_id" required>'+periodOptions(data.periods,selectedPeriod)+'</select></label><label>Boleta anterior que se solicitará<select class="input mt-1" name="boleta_previa_periodo_id">'+periodOptions(data.periods,selectedPrevious,'Sin periodo específico')+'</select></label>'+
   '<label>Inicio<input class="input mt-1" type="date" name="fecha_inicio" value="'+esc(existing?.fecha_inicio||'')+'"></label><label>Cierre<input class="input mt-1" type="date" name="fecha_fin" value="'+esc(existing?.fecha_fin||'')+'"></label>'+
   '<label>Estado<select class="input mt-1" name="estado"><option value="borrador" '+(existing?.estado==='borrador'?'selected':'')+'>Borrador</option><option value="abierta" '+(existing?.estado==='abierta'?'selected':'')+'>Abierta</option><option value="cerrada" '+(existing?.estado==='cerrada'?'selected':'')+'>Cerrada</option></select></label></div>'+
   '<div class="grid md:grid-cols-2 gap-2"><label class="flex gap-2 items-center"><input type="checkbox" name="requiere_boleta_previa" '+(existing?.requiere_boleta_previa!==false?'checked':'')+'> Revisar boleta anterior</label><label class="flex gap-2 items-center"><input type="checkbox" name="requiere_credencial_frente" '+(existing?.requiere_credencial_frente!==false?'checked':'')+'> Validar frente de credencial</label><label class="flex gap-2 items-center"><input type="checkbox" name="requiere_credencial_reverso" '+(existing?.requiere_credencial_reverso!==false?'checked':'')+'> Validar reverso de credencial</label><span class="text-sm opacity-70">Identificación del acompañante: opcional siempre.</span></div>'+
   '<div><b>Grupos participantes</b><div class="grid sm:grid-cols-2 lg:grid-cols-3 gap-2 mt-2">'+groups+'</div></div>'+
   '<button class="btn primary" type="submit">Guardar configuración</button></form></div>'+
   '<div class="card"><h3 class="font-bold">Configuraciones del ciclo '+esc(data.cycle)+'</h3>'+configs+'</div>'+
   '<div class="card"><h3 class="font-bold">Dar de baja un documento</h3><p class="text-sm opacity-70 mt-1">Úsalo para pérdida, extravío, deterioro o sustitución. Los folios históricos no se eliminan.</p><form id="jbCancelForm" class="grid md:grid-cols-3 gap-2 mt-3"><input class="input" name="folio" placeholder="Folio de boleta o credencial" required><input class="input" name="motivo" placeholder="Motivo de baja" required><input class="input" name="sustituido_por" placeholder="Folio nuevo (opcional)"><button class="btn danger md:col-span-3" type="submit">Dar de baja folio</button></form></div>'+
   '<div class="card"><h3 class="font-bold">Seguimiento de la jornada abierta</h3><p class="text-sm opacity-70 mt-1">'+(home?.config?esc(home.config.periodo?.nombre||'Periodo')+' · '+esc(home.cycle):'')+'</p>'+progress+'</div></div>';
  $('jbConfigForm')?.addEventListener('submit',saveConfig);
  $('jbCancelForm')?.addEventListener('submit',cancelDocument);
}
async function saveConfig(event){
  event.preventDefault();const form=event.currentTarget,fd=new FormData(form);
  const body={action:'deliveryConfig',periodo_id:fd.get('periodo_id'),boleta_previa_periodo_id:fd.get('boleta_previa_periodo_id'),fecha_inicio:fd.get('fecha_inicio'),fecha_fin:fd.get('fecha_fin'),estado:fd.get('estado'),grupo_ids:fd.getAll('grupo_ids'),requiere_boleta_previa:fd.has('requiere_boleta_previa'),requiere_credencial_frente:fd.has('requiere_credencial_frente'),requiere_credencial_reverso:fd.has('requiere_credencial_reverso')};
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
  const delivered=new Map((data.deliveries||[]).filter(x=>x.estado==='entregada').map(x=>[Number(x.alumno_id),x]));
  const reopened=new Map((data.deliveries||[]).filter(x=>x.estado==='reabierta').map(x=>[Number(x.alumno_id),x]));
  const currentBoletas=new Map((data.currentBoletas||[]).map(x=>[Number(x.alumno_id),x]));
  const groupOptions=(data.groups||[]).map(g=>'<option value="'+esc(g.id)+'">'+esc(g.clave)+' · '+esc(g.turno||'')+'</option>').join('');
  const students=(data.students||[]).map(s=>{const d=delivered.get(Number(s.id)),reopenedDelivery=reopened.get(Number(s.id)),current=currentBoletas.get(Number(s.id));return '<tr data-student-row data-group="'+esc(s.grupo_id)+'" data-search="'+esc((s.nombre_completo+' '+s.matricula).toLowerCase())+'"><td><b>'+esc(s.nombre_completo)+'</b><div class="text-xs opacity-70">'+esc(s.matricula)+'</div></td><td>'+esc(s.grupos?.clave||'—')+'</td><td>'+(d?'<span class="chip">Entregada</span>':reopenedDelivery?'<span class="chip">Reabierta</span>':'<span class="chip">Pendiente</span>')+'</td><td><span class="text-xs">'+esc(d?.boleta_entregada_folio||reopenedDelivery?.boleta_entregada_folio||current?.folio||'No emitida')+'</span></td><td>'+(d?'<span class="text-xs opacity-70">Acuse registrado</span>':current?'<button class="btn primary" type="button" onclick="jaguarBoletaDeliveryOpen('+Number(s.id)+','+Number(s.grupo_id)+')">'+(reopenedDelivery?'Completar corrección':'Registrar entrega')+'</button>':'<span class="text-xs opacity-70">Generar boleta primero</span>')+'</td></tr>';}).join('');
  root.innerHTML='<div class="space-y-4"><div class="card"><span class="chip">ASESOR · '+esc(data.teacher?.nombre_completo||'')+'</span><h2 class="text-2xl font-bold mt-2">Entrega de boletas</h2><p class="text-sm mt-1 opacity-75">'+esc(data.config.periodo?.nombre||'Periodo')+' · '+esc(data.cycle)+'</p><div class="grid grid-cols-3 gap-2 mt-4"><div class="card"><b class="text-2xl">'+(data.students||[]).length+'</b><small class="block">Alumnos</small></div><div class="card"><b class="text-2xl">'+delivered.size+'</b><small class="block">Entregadas</small></div><div class="card"><b class="text-2xl">'+Math.max(0,(data.students||[]).length-delivered.size)+'</b><small class="block">Pendientes</small></div></div></div>'+
  '<div class="card"><div class="grid md:grid-cols-2 gap-3"><label>Grupo<select class="input mt-1" id="jbGroup">'+groupOptions+'</select></label><label>Buscar alumno<input class="input mt-1" id="jbSearch" placeholder="Nombre o matrícula"></label></div><p class="text-xs opacity-70 mt-2">La lista solo muestra los grupos asignados al asesor y participantes en la jornada.</p><div class="scroll mt-3"><table class="table"><thead><tr><th>Alumno</th><th>Grupo</th><th>Estado</th><th>Folio de boleta actual</th><th>Acción</th></tr></thead><tbody id="jbStudentsBody">'+students+'</tbody></table></div></div>'+
  '<div class="card"><h3 class="font-bold">Protección de documentos</h3><p class="text-sm opacity-70 mt-1">Las fotos se reconocen localmente en este dispositivo. Jaguar recibe únicamente folios y datos corregidos; no recibe ni almacena las imágenes.</p></div></div>';
  $('jbGroup')?.addEventListener('change',filterStudents);$('jbSearch')?.addEventListener('input',filterStudents);
  filterStudents();
}
function filterStudents(){
  const group=$('jbGroup')?.value||'',search=String($('jbSearch')?.value||'').toLowerCase();
  document.querySelectorAll('[data-student-row]').forEach(row=>{row.hidden=(group&&row.dataset.group!==group)||!row.dataset.search.includes(search);});
}
function openDelivery(studentId,groupId){
  const data=activeData,student=data?.students?.find(x=>Number(x.id)===Number(studentId));if(!student)return;const currentBoleta=data?.currentBoletas?.find(x=>Number(x.alumno_id)===Number(studentId));if(!currentBoleta){notify('No hay una boleta vigente emitida para este periodo. Solicita a Control Escolar generarla antes de entregar.');return;}photoState={boleta:false,credfront:false,credback:false,guardian:false};
  const period=data.config.periodo_previo;
  const modal='<div id="jbDeliveryModal" class="fixed inset-0 z-[9999] bg-black/70 p-3 overflow-y-auto"><div class="max-w-3xl mx-auto my-5 card space-y-3"><div class="flex justify-between items-center gap-2"><div><span class="chip">VALIDACIÓN DOCUMENTAL</span><h2 class="text-xl font-bold mt-1">'+esc(student.nombre_completo)+'</h2><p class="text-xs opacity-70">'+esc(student.matricula)+' · '+esc(student.grupos?.clave||'')+'</p></div><button class="btn" type="button" onclick="jaguarBoletaDeliveryClose()">Cerrar</button></div>'+
  '<p class="text-sm opacity-75">Fotografía cada documento con la cámara trasera. El reconocimiento ocurre en el teléfono o tablet. Las fotografías se procesan temporalmente y no se guardan en Jaguar. Revisa y corrige los campos antes de confirmar.</p>'+'<div class="card"><b>Boleta que se entregará</b><p class="text-sm mt-1">'+esc(currentBoleta.folio)+'</p></div>'+
  '<div class="card"><b>1. Boleta anterior</b><input class="input mt-2" type="file" accept="image/*" capture="environment" data-ocr="boleta"><div class="text-xs opacity-70 mt-1" data-status="boleta">Foto no procesada</div><div class="grid md:grid-cols-2 gap-2 mt-2"><label>Folio de la boleta<input class="input mt-1" id="jbBoletaFolio" value="" placeholder="Folio impreso"></label><label>Matrícula leída<input class="input mt-1" id="jbBoletaMatricula" value="" placeholder="Matrícula impresa"></label><label class="md:col-span-2">Nombre del alumno<input class="input mt-1" id="jbBoletaNombre" value="" placeholder="Nombre que aparece en la boleta"></label></div><label class="flex gap-2 mt-2 text-sm"><input type="checkbox" id="jbBoletaConfirmed"> Confirmo que revisé la boleta física y corresponde al alumno</label><label class="flex gap-2 mt-2 text-sm"><input type="checkbox" id="jbBoletaRetirada"> Confirmo que recibí la boleta anterior para renovación. Al confirmar, Jaguar la marcará como sustituida por la boleta actual.</label>'+
  (period?'<p class="text-xs mt-2">Periodo requerido: <b>'+esc(period.nombre)+' · '+esc(period.ciclo_escolar)+'</b></p><input type="hidden" id="jbBoletaPeriodId" value="'+esc(period.id)+'"><label class="flex items-start gap-2 mt-2 text-sm"><input type="checkbox" id="jbPeriodManual"> Confirmo visualmente que esta boleta corresponde al periodo solicitado (solo si el folio es anterior al registro de periodos).</label>':'')+'</div>'+
  '<div class="card"><b>2. Credencial escolar · frente</b><input class="input mt-2" type="file" accept="image/*" capture="environment" data-ocr="credfront"><div class="text-xs opacity-70 mt-1" data-status="credfront">Foto no procesada</div><div class="grid md:grid-cols-2 gap-2 mt-2"><label>Matrícula<input class="input mt-1" id="jbCredMatricula" value="" placeholder="Matrícula impresa"></label><label>Nombre<input class="input mt-1" id="jbCredNombre" value="" placeholder="Nombre impreso"></label></div><label class="flex gap-2 mt-2 text-sm"><input type="checkbox" id="jbCredFrontConfirmed"> Confirmo que revisé el frente de la credencial</label></div>'+
  '<div class="card"><b>3. Credencial escolar · reverso (folio y código de barras)</b><input class="input mt-2" type="file" accept="image/*" capture="environment" data-ocr="credback"><div class="text-xs opacity-70 mt-1" data-status="credback">Foto no procesada</div><div class="grid md:grid-cols-2 gap-2 mt-2"><label>Matrícula/código del reverso<input class="input mt-1" id="jbCredBackMatricula" placeholder="Código bajo el barcode"></label><label>Folio de credencial<input class="input mt-1" id="jbCredFolio" placeholder="Folio impreso en el reverso"></label></div><label class="flex gap-2 mt-2 text-sm"><input type="checkbox" id="jbCredBackConfirmed"> Confirmo que revisé el reverso de la credencial</label></div>'+
  '<div class="card"><b>4. Identificación ficticia del acompañante (opcional)</b><p class="text-xs opacity-70 mt-1">Documento ficticio de uso interno; no es una INE oficial ni la sustituye. No se capturan CURP, número de identificación ni datos personales. Solo se registra si acudió un acompañante y si el asesor comprobó visualmente el documento.</p><input class="input mt-2" type="file" accept="image/*" capture="environment" data-ocr="guardian"><div class="text-xs opacity-70 mt-1" data-status="guardian">Sin acompañante</div><label class="flex gap-2 mt-2"><input type="checkbox" id="jbGuardianPresent"> Acudió padre, madre o tutor</label><label class="flex gap-2 mt-2"><input type="checkbox" id="jbGuardianChecked"> Comprobé visualmente su identificación</label></div>'+
  '<label class="block">Observaciones (opcional)<textarea class="input mt-1" id="jbDeliveryNotes" rows="2" maxlength="500"></textarea></label>'+
  '<div class="flex flex-wrap justify-end gap-2"><button class="btn" type="button" onclick="jaguarBoletaDeliveryClose()">Cancelar</button><button class="btn primary" type="button" id="jbConfirmDelivery">Confirmar entrega</button></div></div></div>';
  document.body.insertAdjacentHTML('beforeend',modal);
  const root=$('jbDeliveryModal');
  root.querySelectorAll('[data-ocr]').forEach(input=>input.addEventListener('change',()=>processPhoto(input,student)));
  $('jbConfirmDelivery').addEventListener('click',()=>submitDelivery(student,groupId));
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
      if(status)status.textContent='Imagen revisada localmente. No se extrajeron ni guardaron datos de identidad.';
    }
    if(kind!=='guardian'&&status)status.textContent='Lectura completada. Revisa y corrige los campos si hace falta.';
  }catch(e){if(status)status.textContent='No se pudo reconocer automáticamente. Captura los datos manualmente.';notify(e.message);}
  finally{if(kind in photoState)photoState[kind]=true;input.value='';}
}
async function submitDelivery(student,groupId){
  const button=$('jbConfirmDelivery');button.disabled=true;
  if(activeData.config.requiere_boleta_previa&&!photoState.boleta){notify('Fotografía primero la boleta anterior.');button.disabled=false;return;}
  if(activeData.config.requiere_boleta_previa&&!$('jbBoletaNombre')?.value.trim()){notify('Captura o corrige el nombre que aparece en la boleta anterior.');button.disabled=false;return;}
  if(activeData.config.requiere_boleta_previa&&!$('jbBoletaRetirada')?.checked){notify('Confirma que recibiste la boleta anterior para renovación.');button.disabled=false;return;}
  if(activeData.config.requiere_credencial_frente&&!photoState.credfront){notify('Fotografía el frente de la credencial.');button.disabled=false;return;}
  if(activeData.config.requiere_credencial_reverso&&!photoState.credback){notify('Fotografía el reverso de la credencial.');button.disabled=false;return;}
  if((activeData.config.requiere_boleta_previa&&!$('jbBoletaConfirmed')?.checked)||(activeData.config.requiere_credencial_frente&&!$('jbCredFrontConfirmed')?.checked)||(activeData.config.requiere_credencial_reverso&&!$('jbCredBackConfirmed')?.checked)){notify('Confirma la revisión visual de los documentos requeridos.');button.disabled=false;return;}
  if($('jbGuardianPresent')?.checked&&(!photoState.guardian||!$('jbGuardianChecked')?.checked)){notify('Si acude un acompañante, fotografía su identificación y confirma que la revisaste.');button.disabled=false;return;}
  const body={
    action:'deliveryConfirm',config_id:activeData.config.id,grupo_id:groupId,alumno_id:student.id,
    boleta_folio:$('jbBoletaFolio')?.value,boleta_matricula:$('jbBoletaMatricula')?.value,boleta_nombre:$('jbBoletaNombre')?.value,boleta_retirada:$('jbBoletaRetirada')?.checked===true,boleta_confirmada:$('jbBoletaConfirmed')?.checked===true,credencial_frente_confirmada:$('jbCredFrontConfirmed')?.checked===true,credencial_reverso_confirmada:$('jbCredBackConfirmed')?.checked===true,
    boleta_periodo_id:$('jbBoletaPeriodId')?.value||null,boleta_periodo_confirmado:$('jbPeriodManual')?.checked===true,
    credencial_matricula:$('jbCredMatricula')?.value,credencial_nombre:$('jbCredNombre')?.value,credencial_codigo_matricula:$('jbCredBackMatricula')?.value,credencial_folio:$('jbCredFolio')?.value,
    acompanante_presente:$('jbGuardianPresent')?.checked===true,acompanante_verificado:$('jbGuardianChecked')?.checked===true,
    observaciones:$('jbDeliveryNotes')?.value||''
  };
  try{await api({},body);notify('Entrega confirmada y registrada.');closeModal();await load();}
  catch(e){notify(e.message);}finally{button.disabled=false;}
}
function closeModal(){$('jbDeliveryModal')?.remove();}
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
})();