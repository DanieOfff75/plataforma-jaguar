export function resolveAuroraBankOrigin(value){
 let origin=String(value||'https://banco-aurora.vercel.app').trim();
 while(origin.endsWith('/'))origin=origin.slice(0,-1);
 try{
  const parsed=new URL(origin);
  if(parsed.protocol!=='https:'||parsed.username||parsed.password||parsed.pathname!=='/'||parsed.search||parsed.hash)
   throw new Error('invalid origin');
  return parsed.origin;
 }catch{
  throw new Error('La dirección segura de Banco Aurora no está configurada correctamente.');
 }
}
