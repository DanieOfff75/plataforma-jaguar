/* Banco Aurora · puente seguro en Recursos Monetarios.
 * Cada abono verificado se acredita una sola vez al cargo escolar.
 */
(async()=>{ /* Módulo cargado sin operaciones automáticas */ })();

async function jaguarAuroraFinanceAction(action,cargoId,intentId='',newLink=false){
 const {data:{session}}=await supabaseClient.auth.getSession();
 if(!session?.access_token)throw Error('Debes iniciar sesión nuevamente.');
 const r=await fetch('/api/aurora-banking',{
  method:'POST',
  headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token},
  body:JSON.stringify({action,cargoId,intentId,newLink})
 });
 const d=await r.json().catch(()=>({}));
 if(!r.ok||!d.ok)throw Error(d.error||'No se pudo consultar Banco Aurora.');
 return d;
}
window.jaguarAuroraBalanceForm=async function jaguarAuroraBalanceForm(){
 if(!['recursos_monetarios','direccion_escolar'].includes(S.role))return;
 modal('🏦 Conciliación bancaria · Banco Aurora',
  '<div class="space-y-4"><p class="text-sm">Consultando saldo en Aurora y en la cuenta unificada de Recursos Monetarios…</p><div id="ja_balance_view" class="card">Cargando conciliación…</div><p class="text-xs text-[#A9BAC8]">Caja en efectivo se contabiliza por separado. Los saldos bancarios virtuales se verifican sin crear ingresos.</p><button id="ja_balance_refresh" class="btn">Actualizar saldos</button></div>');
 const run=async()=>{
  const node=document.getElementById('ja_balance_view');if(!node)return;
  node.textContent='Consultando…';
  try{
   const d=await jaguarAuroraFinanceAction('bank_balance',0);
   if(!node.isConnected)return;
   const box=document.createElement('div');box.className='space-y-3';
   const rows=[
    ['Banco Aurora · cuenta empresarial ITHLA',d.bank.balance+' '+d.bank.currency],
    ['Recursos Monetarios · cuenta bancaria unificada',d.jaguar.balance+' '+d.jaguar.currency],
    ['Diferencia de conciliación',d.difference+' MXN'],
    ['Caja institucional (efectivo separado)',(d.cash?.balance||'0.00')+' MXN']
   ];
   for(const [label,value] of rows){
    const row=document.createElement('div');row.className='flex justify-between gap-4 border-b border-white/10 py-2';
    const a=document.createElement('span'),b=document.createElement('strong');
    a.textContent=label;b.textContent=value;row.append(a,b);box.append(row);
   }
   const summary=document.createElement('p');
   summary.className=d.matched?'text-emerald-300 font-semibold':'text-amber-300 font-semibold';
   summary.textContent=d.matched?'✓ Saldos conciliados':'⚠ Los saldos son diferentes. Revisa pagos y movimientos no verificados.';
   if(d.cash?.lastClose){
    const note=document.createElement('p');note.className='text-xs text-[#A9BAC8] mt-3';
    note.textContent='Último corte de caja: '+d.cash.lastClose.folio+' · diferencia registrada '+d.cash.lastClose.difference+' MXN';
    box.append(note);
   }
   box.append(summary);node.replaceChildren(box);
  }catch(e){node.textContent='No se pudo obtener la conciliación: '+e.message;}
 };
 document.getElementById('ja_balance_refresh')?.addEventListener('click',run);
 await run();
};
window.jaguarAuroraPaymentForm=function jaguarAuroraPaymentForm(){
 if(!['recursos_monetarios','direccion_escolar'].includes(S.role))return;
 const d=window._jaguarFinance||{};
 const pending=(d.charges||[]).filter(x=>Number(x.remaining||0)>0);
 modal('✨ Cobros con Banco Aurora',`
 <div class="space-y-4">
 <p class="text-sm text-[#A9BAC8]">Selecciona un cargo pendiente. El pagador podrá elegir tarjeta virtual Aurora o acceso a su cuenta con contraseña y código de autenticador. Jaguar nunca recibe los datos de la tarjeta.</p>
 <label class="block text-sm">Cargo pendiente
 <select id="ja_aurora_charge" class="select mt-2">
 ${pending.map(x=>`<option value="${Number(x.id)}">${esc(x.folio||'Cargo '+x.id)} · ${esc(x.alumnos?.nombre_completo||'')} · pendiente ${financeMoney(x.remaining)}</option>`).join('')}
 </select></label>
 <button id="ja_aurora_create" class="btn primary w-full" ${pending.length?'':'disabled'}>Generar enlace de pago</button>
 <div id="ja_aurora_link" class="card text-sm space-y-3" hidden aria-live="polite"></div>
 <label class="block text-sm">ID de solicitud Aurora
 <input id="ja_aurora_intent" class="input mt-2" placeholder="Identificador UUID" autocomplete="off"></label>
 <div class="flex flex-wrap gap-2">
 <button id="ja_aurora_status" class="btn" type="button">Consultar estado</button>
 <button id="ja_aurora_verify" class="btn primary" type="button">Verificar pago</button>
 </div>
 <div class="card space-y-2">
 <h4 class="font-semibold">Verificar depósito o transferencia recibida</h4>
 <p class="text-xs text-[#A9BAC8]">Cuando el pagador transfiera desde Aurora a la cuenta empresarial ITHLA o deposite en ventanilla, introduce aquí la referencia AU-... del comprobante.</p>
 <input id="ja_aurora_incoming" class="input" placeholder="AU-..." pattern="AU-[a-fA-F0-9]{32}" autocomplete="off">
 <button id="ja_aurora_verify_incoming" class="btn" type="button">Verificar abono bancario</button>
 </div>
 <div id="ja_aurora_result" class="text-sm text-[#A9BAC8]" role="status"></div>
 <p class="text-xs text-[#A9BAC8]">La verificación desde el servidor acredita el cargo escolar una sola vez en la cuenta bancaria unificada.</p>
 </div>`);
 const getCharge=()=>Number(document.getElementById('ja_aurora_charge')?.value||0);
 let createdLink=false;
 document.getElementById('ja_aurora_charge')?.addEventListener('change',()=>{createdLink=false;const b=document.getElementById('ja_aurora_create');if(b)b.textContent='Generar enlace de pago';const i=document.getElementById('ja_aurora_intent');if(i)i.value='';const box=document.getElementById('ja_aurora_link');if(box){box.hidden=true;box.replaceChildren();}});
 const show=m=>{const el=document.getElementById('ja_aurora_result');if(el)el.textContent=m;};
 const showPayment=(message,paymentId,receiptReady,ticketWindow=null)=>{
  show(message);
  const node=document.getElementById('ja_aurora_result');
  if(!node||!paymentId){try{ticketWindow?.close()}catch{}return;}
  const button=document.createElement('button');
  button.type='button';button.className='btn primary mt-2';
  button.textContent=receiptReady?'Volver a abrir / imprimir ticket':'Generar / recuperar ticket';
  button.addEventListener('click',()=>{
   if(typeof jaguarFinanceReceipt==='function')jaguarFinanceReceipt(paymentId);
   else show('El visor de tickets no está disponible en esta pantalla.');
  });
  node.appendChild(document.createElement('br'));node.appendChild(button);
  if(receiptReady&&ticketWindow&&typeof jaguarFinanceReceipt==='function'){
   button.textContent='Abriendo ticket archivado…';button.disabled=true;
   jaguarFinanceReceipt(paymentId,ticketWindow).finally(()=>{button.textContent='Volver a abrir / imprimir ticket';button.disabled=false;});
  }else if(ticketWindow){try{ticketWindow.close()}catch{}}
 };
 document.getElementById('ja_aurora_create')?.addEventListener('click',async()=>{
  const btn=document.getElementById('ja_aurora_create');btn.disabled=true;
  try{
   const previousIntent=document.getElementById('ja_aurora_intent')?.value.trim()||'';
   const r=await jaguarAuroraFinanceAction('create',getCharge(),previousIntent,createdLink);
   createdLink=true;btn.textContent='Generar un nuevo enlace';
   const u=new URL(r.checkoutUrl);
   const expectedOrigin=new URL(r.checkoutOrigin||'https://banco-aurora.vercel.app');
   const pathParts=u.pathname.split('/');
   const validIntent=typeof r.intentId==='string'&&/^[0-9a-f-]{36}$/i.test(r.intentId);
   const validCheckoutPath=pathParts.length===3&&pathParts[1]==='checkout'&&pathParts[2]===r.intentId&&!u.search&&!u.hash&&!u.username&&!u.password;
   const validExpectedOrigin=expectedOrigin.protocol==='https:'&&expectedOrigin.pathname==='/'&&!expectedOrigin.search&&!expectedOrigin.hash&&!expectedOrigin.username&&!expectedOrigin.password;
   if(!validIntent||!validExpectedOrigin||u.protocol!=='https:'||u.origin!==expectedOrigin.origin||!validCheckoutPath)
    throw Error('La dirección bancaria no es válida.');
   document.getElementById('ja_aurora_intent').value=r.intentId;
   const box=document.getElementById('ja_aurora_link');
   box.replaceChildren();
   const p=document.createElement('p');p.className='font-semibold';p.textContent='Importe: '+r.amount+' MXN · Enlace temporal de pago';
   const urlLabel=document.createElement('label');urlLabel.className='block text-xs font-semibold';urlLabel.textContent='Enlace completo para compartir';
   const urlField=document.createElement('input');urlField.type='url';urlField.readOnly=true;urlField.value=u.href;urlField.className='input mt-1 w-full';urlField.setAttribute('aria-label','Enlace completo de pago');urlLabel.append(urlField);
   const qrWrap=document.createElement('div');qrWrap.className='flex flex-col items-center gap-2 rounded-xl border p-3';qrWrap.style.background='#fff';qrWrap.style.color='#111827';qrWrap.style.borderColor='#dbe3ec';
   const qrTitle=document.createElement('strong');qrTitle.textContent='Código QR del enlace';qrTitle.style.color='#111827';
   const qrImage=document.createElement('img');qrImage.alt='Código QR para abrir el enlace de pago de Banco Aurora';qrImage.width=240;qrImage.height=240;qrImage.style.width='min(240px,100%)';qrImage.style.height='auto';qrImage.decoding='async';
   const qrHint=document.createElement('small');qrHint.textContent='Escanéalo con la cámara del teléfono para abrir el pago.';qrHint.style.color='#334155';
   qrWrap.append(qrTitle,qrImage,qrHint);
   const actions=document.createElement('div');actions.className='flex flex-wrap gap-2';
   const a=document.createElement('a');a.href=u.href;a.target='_blank';a.rel='noopener noreferrer';a.className='btn primary';a.textContent='Abrir pago en Banco Aurora';
   const copy=document.createElement('button');copy.type='button';copy.className='btn';copy.textContent='Copiar enlace';copy.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(u.href);show('Enlace copiado. Ya puedes enviarlo al pagador.');}catch{urlField.focus();urlField.select();show('Selecciona y copia el enlace completo.');}});
   const copyQr=document.createElement('button');copyQr.type='button';copyQr.className='btn';copyQr.textContent='Descargar QR';copyQr.addEventListener('click',()=>{const link=document.createElement('a');link.href=qrImage.src;link.download='aurora-pago-'+r.intentId+'.png';link.click();});
   actions.append(a,copy,copyQr);box.append(p,urlLabel,qrWrap,actions);box.hidden=false;
   try{const qrModule=await import('https://cdn.jsdelivr.net/npm/qrcode@1.5.4/+esm');qrImage.src=await qrModule.toDataURL(u.href,{width:480,margin:3,errorCorrectionLevel:'M'});}
   catch{qrWrap.replaceChildren(qrTitle);const error=document.createElement('small');error.textContent='No se pudo generar el QR en este navegador. El enlace completo sigue disponible arriba.';error.style.color='#334155';qrWrap.append(error);copyQr.disabled=true;}
   document.getElementById('ja_aurora_create').textContent='Generar un nuevo enlace';
   show('Enlace generado. Puedes compartirlo o escanear el QR desde un teléfono.');
  }catch(e){show(e.message)}finally{btn.disabled=false;}
 });
 document.getElementById('ja_aurora_status')?.addEventListener('click',async()=>{
  try{
   const id=document.getElementById('ja_aurora_intent').value.trim();
   const r=await jaguarAuroraFinanceAction('status',getCharge(),id);
   show('Estado: '+r.status+' · Importe: '+r.amount+' MXN'+(r.reference?' · Referencia: '+r.reference:''));
  }catch(e){show(e.message)}
 });
 document.getElementById('ja_aurora_verify_incoming')?.addEventListener('click',async()=>{
  const btn=document.getElementById('ja_aurora_verify_incoming');btn.disabled=true;
  const ticketWindow=window.open('about:blank','_blank');
  try{
   const reference=document.getElementById('ja_aurora_incoming').value.trim().toUpperCase();
   if(!/^AU-[a-f0-9]{32}$/i.test(reference))throw Error('Introduce la referencia completa AU-...');
   const {data:{session}}=await supabaseClient.auth.getSession();
   if(!session?.access_token)throw Error('Sesión vencida. Inicia sesión nuevamente.');
   const rsp=await fetch('/api/aurora-banking',{method:'POST',headers:{
    'Content-Type':'application/json',Authorization:'Bearer '+session.access_token},
    body:JSON.stringify({action:'verify_incoming',cargoId:getCharge(),reference})});
   const out=await rsp.json();
   if(!rsp.ok||!out.ok)throw Error(out.error||'No se pudo verificar el abono');
   showPayment('Abono confirmado: '+out.amount+' MXN. Referencia '+out.reference+'. Cargo escolar acreditado.'+(out.receiptReady?' Ticket archivado; se abrirá automáticamente.':' Ticket pendiente de generación.'),out.paymentId,out.receiptReady,ticketWindow);
  }catch(e){try{ticketWindow?.close()}catch{}show(e.message)}finally{btn.disabled=false;}
 });
 document.getElementById('ja_aurora_verify')?.addEventListener('click',async()=>{
  const btn=document.getElementById('ja_aurora_verify');btn.disabled=true;
  const ticketWindow=window.open('about:blank','_blank');
  try{
   const id=document.getElementById('ja_aurora_intent').value.trim();
   const r=await jaguarAuroraFinanceAction('verify',getCharge(),id);
   showPayment('Confirmado: '+r.reference+' · '+r.amount+' MXN. Cargo escolar acreditado.'+(r.receiptReady?' Ticket archivado; se abrirá automáticamente.':' Ticket pendiente de generación.'),r.paymentId,r.receiptReady,ticketWindow);
  }catch(e){try{ticketWindow?.close()}catch{}show(e.message)}finally{btn.disabled=false;}
 });
};
