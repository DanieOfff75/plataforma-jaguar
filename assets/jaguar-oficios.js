(() => {
  const API='/api/oficios';
  const state={catalog:[],rows:[],people:[],selectedPerson:null};
  const $=id=>document.getElementById(id);
  const escHtml=v=>typeof esc==='function'?esc(String(v??'')):String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  async function request(url,body){
    const {data:{session}}=await supabaseClient.auth.getSession();
    if(!session)throw Error('Sesión inválida.');
    const response=await fetch(url,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token},...(body?{body:JSON.stringify(body)}:{})});
    let data={};try{data=await response.json();}catch{}
    if(!response.ok||!data.ok)throw Error(data.error||'No se pudo completar la operación.');
    return data.data;
  }
  function notify(message,error=false){
    if(typeof toast==='function')toast(message,error?'error':'success');
    else alert(message);
  }
  function downloadPdf(base64,name){
    const raw=atob(base64),bytes=new Uint8Array(raw.length);
    for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
    const url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));
    const a=document.createElement('a');a.href=url;a.download=name||'oficio-ithla.pdf';a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);
  }
  window.jaguarOfficialSearchPeople=async function(){
    const q=String($('jof_person_q')?.value||'').trim(),box=$('jof_people');
    if(!box)return;
    if(q.length<2){box.innerHTML='<p class="text-xs text-slate-400">Escribe al menos dos caracteres.</p>';return;}
    box.innerHTML='<p class="text-xs text-slate-400">Buscando en el directorio…</p>';
    try{
      const {data:{session}}=await supabaseClient.auth.getSession();
      const response=await fetch(API+'?view=people&q='+encodeURIComponent(q),{headers:{Authorization:'Bearer '+session.access_token}});
      const result=await response.json();if(!response.ok||!result.ok)throw Error(result.error||'Error de búsqueda.');
      state.people=result.data||[];
      box.innerHTML=state.people.map(p=>'<button type="button" class="w-full text-left rounded-xl border border-slate-200/15 p-3 hover:border-teal-400/60" onclick="jaguarOfficialChoosePerson(\''+p.tipo+'\','+p.id+')"><b>'+escHtml(p.nombre_completo)+'</b><span class="block text-xs opacity-70">'+escHtml(p.tipo==='alumno'?'Alumno · '+(p.referencia||'Sin matrícula'):p.tipo==='docente'?'Docente · '+(p.referencia||'Sin número'):'Administrativo · '+(p.referencia||'personal'))+'</span></button>').join('')||'<p class="text-xs text-slate-400">No hay coincidencias activas.</p>';
    }catch(e){box.innerHTML='<p class="text-xs text-rose-400">'+escHtml(e.message)+'</p>';}
  };
  window.jaguarOfficialChoosePerson=function(type,id){
    const p=state.people.find(x=>x.tipo===type&&Number(x.id)===Number(id));if(!p)return;
    state.selectedPerson=p;$('jof_person_selected').textContent=p.nombre_completo+' · '+(p.referencia||type);
    $('jof_person_type').value=type;$('jof_person_id').value=String(id);
  };
  window.jaguarOfficialUpdateAudience=function(){
    const audience=$('jof_audience')?.value||'institucional';
    const wrap=$('jof_person_wrap');if(wrap)wrap.classList.toggle('hidden',!['alumno','docente','administrativo'].includes(audience));
    if(!['alumno','docente'].includes(audience)){state.selectedPerson=null;if($('jof_person_id'))$('jof_person_id').value='';if($('jof_person_selected'))$('jof_person_selected').textContent='Ninguna persona vinculada';}
  };
  window.jaguarOfficialCreate=async function(){
    const type=$('jof_type')?.value,audience=$('jof_audience')?.value;
    const body={action:'create',tipo_codigo:type,audiencia:audience,persona_tipo:['alumno','docente','administrativo'].includes(audience)?audience:null,persona_id:$('jof_person_id')?.value||null,destinatario:$('jof_recipient')?.value,asunto:$('jof_subject')?.value,cuerpo:$('jof_body')?.value,fecha_documento:$('jof_date')?.value,departamento_emisor:$('jof_department')?.value,firmantes:[{nombre:$('jof_signer1')?.value,cargo:$('jof_role1')?.value},{nombre:$('jof_signer2')?.value,cargo:$('jof_role2')?.value}].filter(x=>x.nombre||x.cargo)};
    try{const result=await request(API,body);notify('Borrador creado: '+result.folio);await window.jaguarOfficialRefresh();const pdf=await request(API,{action:'preview',id:result.id});downloadPdf(pdf.pdf_base64,pdf.filename);}catch(e){notify(e.message,true);}
  };
  window.jaguarOfficialRefresh=async function(){
    try{state.rows=await request(API+'?view=list');const el=$('jof_rows');if(!el)return;
      el.innerHTML=state.rows.map(r=>'<tr><td><b>'+escHtml(r.folio)+'</b></td><td>'+escHtml(r.catalogo_documentos_oficiales?.nombre||r.tipo_codigo)+'</td><td>'+escHtml(r.destinatario||'—')+'</td><td>'+escHtml(r.solicitante_nombre||'—')+'</td><td><span class="chip">'+escHtml(({borrador:'Borrador',pendiente_autorizacion:'Pendiente de autorización',autorizado:'Autorizado',emitido:'Emitido',cancelado:'Cancelado'})[r.estado]||r.estado)+'</span></td><td class="flex flex-wrap gap-1">'+(r.estado==='borrador'?'<button class="btn" onclick="jaguarOfficialEdit('+r.id+')">Editar</button><button class="btn" onclick="jaguarOfficialAction('+r.id+',\'preview\')">Vista previa</button><button class="btn" onclick="jaguarOfficialAction('+r.id+',\'submit\')">Enviar</button>':'')+(r.estado==='pendiente_autorizacion'?'<button class="btn primary" onclick="jaguarOfficialAction('+r.id+',\'approve\')">Autorizar</button><button class="btn danger" onclick="jaguarOfficialAction('+r.id+',\'reject\')">Devolver</button>':'')+(r.estado==='autorizado'||r.estado==='borrador'?' <button class="btn primary" onclick="jaguarOfficialAction('+r.id+',\'issue\')">Emitir PDF</button>':'')+(r.estado==='emitido'?'<button class="btn" onclick="jaguarOfficialAction('+r.id+',\'reprint\')">Reimprimir</button>':'')+(r.estado!=='cancelado'&&r.estado!=='emitido'?'<button class="btn danger" onclick="jaguarOfficialAction('+r.id+',\'cancel\')">Cancelar</button>':'')+'</td></tr>').join('')||'<tr><td colspan="6">Todavía no hay oficios registrados.</td></tr>';
    }catch(e){const el=$('jof_rows');if(el)el.innerHTML='<tr><td colspan="6" class="text-rose-400">'+escHtml(e.message)+'</td></tr>';}
  };
  window.jaguarOfficialEdit=async function(id){const row=state.rows.find(x=>Number(x.id)===Number(id));if(!row)return;const asunto=prompt('Asunto del oficio:',row.asunto||'');if(asunto===null)return;const destinatario=prompt('Destinatario:',row.destinatario||'');if(destinatario===null)return;const cuerpo=prompt('Redacción completa del oficio:',row.cuerpo||'');if(cuerpo===null)return;try{await request(API,{action:'edit',id,asunto,destinatario,cuerpo,fecha_documento:row.fecha_documento});notify('Borrador actualizado.');await window.jaguarOfficialRefresh();}catch(e){notify(e.message,true);}};\n  window.jaguarOfficialAction=async function(id,action){
    let body={action,id};
    if(action==='reject'||action==='cancel'){const motivo=prompt(action==='cancel'?'Motivo de cancelación (mínimo 15 caracteres):':'Motivo de devolución (mínimo 15 caracteres):');if(motivo===null)return;body.motivo=motivo;}
    if(action==='approve'&&!confirm('¿Confirmas que revisaste el contenido y autorizas este oficio?'))return;
    if(action==='issue'&&!confirm('¿Emitir el documento definitivo? El folio quedará registrado y no podrá reutilizarse.'))return;
    try{const result=await request(API,body);if(result?.pdf_base64)downloadPdf(result.pdf_base64,result.filename||'oficio-ithla.pdf');else if(action==='preview')downloadPdf(result.pdf_base64,result.filename);notify(action==='issue'?'Documento emitido.': 'Operación completada.');await window.jaguarOfficialRefresh();}catch(e){notify(e.message,true);}
  };
  window.jaguarOfficialDocumentsModule=async function(){
    try{
      const [catalog]=await Promise.all([request(API+'?view=catalog')]);state.catalog=catalog||[];
      const today=new Date().toISOString().slice(0,10);
      return '<div class="space-y-5"><div class="card"><div class="flex flex-col md:flex-row md:items-center md:justify-between gap-3"><div><span class="chip">CONTROL ESCOLAR · ITHLA</span><h2 class="text-2xl font-extrabold mt-3">Oficios y documentos oficiales</h2><p class="text-sm text-[#8FA3B5] mt-2">Generación administrativa para alumnado, docentes, personal administrativo y comunicaciones institucionales. No genera boletas, certificados ni constancias académicas.</p></div><span class="chip">Folio consecutivo por tipo y ciclo</span></div></div>'+
      '<div class="card space-y-4"><div><h3 class="text-lg font-bold">Nuevo documento</h3><p class="text-xs text-slate-400">Los datos vinculados se consultan desde los expedientes de Jaguar. El contenido y los datos especiales se capturan antes de emitir.</p></div>'+
      '<div class="grid md:grid-cols-2 gap-3"><label class="text-sm">Tipo de documento<select id="jof_type" class="select mt-1 w-full">'+state.catalog.map(x=>'<option value="'+escHtml(x.codigo)+'">'+escHtml(x.nombre)+'</option>').join('')+'</select></label><label class="text-sm">Dirigido a / tipo de persona<select id="jof_audience" class="select mt-1 w-full" onchange="jaguarOfficialUpdateAudience()"><option value="alumno">Alumno(a)</option><option value="docente">Docente</option><option value="administrativo">Personal administrativo</option><option value="institucional">Institución / destinatario externo</option></select></label>'+
      '<div id="jof_person_wrap" class="md:col-span-2 space-y-2"><label class="text-sm">Buscar persona en Supabase</label><div class="flex gap-2"><input id="jof_person_q" class="input flex-1" placeholder="Nombre de alumno, docente o personal administrativo"><button class="btn" onclick="jaguarOfficialSearchPeople()">Buscar</button></div><div id="jof_people" class="grid md:grid-cols-2 gap-2"></div><p id="jof_person_selected" class="text-xs text-teal-400">Ninguna persona vinculada</p><input type="hidden" id="jof_person_type"><input type="hidden" id="jof_person_id"></div>'+
      '<label class="text-sm">Destinatario<input id="jof_recipient" class="input mt-1 w-full" placeholder="Nombre, cargo o dependencia"></label><label class="text-sm">Fecha del documento<input id="jof_date" type="date" class="input mt-1 w-full" value="'+today+'"></label><label class="text-sm md:col-span-2">Asunto<input id="jof_subject" class="input mt-1 w-full" placeholder="Asunto del oficio"></label><label class="text-sm">Departamento emisor<input id="jof_department" class="input mt-1 w-full" placeholder="Se toma del catálogo si se deja vacío"></label></div>'+
      '<label class="block text-sm">Redacción del oficio<textarea id="jof_body" rows="7" class="input mt-1 w-full" placeholder="Redacta el contenido completo. Incluye fechas, motivos, periodo solicitado y cualquier dato especial necesario."></textarea></label>'+
      '<div class="grid md:grid-cols-2 gap-3"><label class="text-sm">Firmante 1<input id="jof_signer1" class="input mt-1 w-full" placeholder="Nombre y apellidos"></label><label class="text-sm">Cargo del firmante 1<input id="jof_role1" class="input mt-1 w-full" placeholder="Cargo institucional"></label><label class="text-sm">Firmante 2 (opcional)<input id="jof_signer2" class="input mt-1 w-full" placeholder="Nombre y apellidos"></label><label class="text-sm">Cargo del firmante 2<input id="jof_role2" class="input mt-1 w-full" placeholder="Cargo institucional"></label></div>'+
      '<div class="flex flex-wrap justify-end gap-2"><button class="btn primary" onclick="jaguarOfficialCreate()">Crear borrador y revisar PDF</button></div></div>'+
      '<div class="card"><div class="flex items-center justify-between gap-3 mb-3"><div><h3 class="text-lg font-bold">Historial y autorizaciones</h3><p class="text-xs text-slate-400">Los folios cancelados se conservan y nunca se reutilizan.</p></div><button class="btn" onclick="jaguarOfficialRefresh()">Actualizar</button></div><div class="scroll"><table class="table"><thead><tr><th>Folio</th><th>Documento</th><th>Destinatario</th><th>Elaboró</th><th>Estado</th><th>Acciones</th></tr></thead><tbody id="jof_rows"><tr><td colspan="6">Cargando…</td></tr></tbody></table></div></div></div>';
    }catch(e){return '<div class="card"><b>No se pudo abrir el generador de oficios.</b><p class="text-sm text-rose-400 mt-2">'+escHtml(e.message)+'</p></div>';}
  };
  if(typeof controlNav!=='undefined'&&!controlNav.some(x=>x[0]==='documentos_oficiales'))controlNav.splice(2,0,['documentos_oficiales','📄 Oficios oficiales']);
  if(typeof roleNav!=='undefined'){
    for(const role of ['direccion_escolar']){roleNav[role]=roleNav[role]||[];if(!roleNav[role].some(x=>x[0]==='documentos_oficiales'))roleNav[role].splice(2,0,['documentos_oficiales','📄 Oficios oficiales']);}
  }
  if(typeof titles!=='undefined')titles.documentos_oficiales='Oficios y documentos oficiales';
})();
