import {PDFDocument,StandardFonts,rgb} from 'pdf-lib';
import {readFile} from 'node:fs/promises';
import {studentRosterName} from './institutional_names.js';

const NAVY=rgb(27/255,54/255,93/255);
const TEAL=rgb(0,128/255,128/255);
const GOLD=rgb(212/255,175/255,55/255);
const GOLD_DARK=rgb(151/255,117/255,35/255);
const INK=rgb(31/255,42/255,55/255);
const MUTED=rgb(105/255,116/255,128/255);
const PAPER=rgb(1,1,1);
const PALE=rgb(250/255,249/255,245/255);
// Helvetica/Times StandardFonts usan WinAnsi. Sustituir símbolos decorativos fuera
// de WinAnsi antes de escribir texto para evitar que un solo glifo cancele el PDF.
const clean=v=>String(v??'').normalize('NFC')
 .replace(/[✦✧★☆◆◇●○▪︎]/gu,'*')
 .replace(/[^\x20-\xFF]/g,'*')
 .replace(/[“”]/g,'"').replace(/[‘’]/g,"'")
 .replace(/[–—]/g,'-')
 .replace(/\s+/g,' ').trim();
function fit(text,font,maxWidth,base,min=7){
 const value=clean(text);let size=base;
 while(size>min&&font.widthOfTextAtSize(value,size)>maxWidth)size-=.25;
 return {value,size};
}
function centered(page,text,font,size,y,color,{x=0,width=792,min=7}={}){
 const f=fit(text,font,width-16,size,min),w=font.widthOfTextAtSize(f.value,f.size);
 page.drawText(f.value,{x:x+(width-w)/2,y,size:f.size,font,color});
}
function rule(page,x1,y1,x2,y2,color=GOLD,width=1){
 page.drawLine({start:{x:x1,y:y1},end:{x:x2,y:y2},color,thickness:width});
}
function corner(page,x,y,sx,sy){
 rule(page,x,y,x+sx*28,y,GOLD,1.3);rule(page,x,y,x,y+sy*28,GOLD,1.3);
 rule(page,x+sx*5,y+sy*5,x+sx*17,y+sy*5,GOLD_DARK,.55);
 rule(page,x+sx*5,y+sy*5,x+sx*5,y+sy*17,GOLD_DARK,.55);
}
function placeLabel(rank){
 const n=Number(rank)||0;
 return n===1?'PRIMER LUGAR':n===2?'SEGUNDO LUGAR':n===3?'TERCER LUGAR':n>3?String(n)+'° LUGAR':'MÉRITO ACADÉMICO';
}
function drawSeal(page,cx,cy,fonts,accent){
 page.drawCircle({x:cx,y:cy,size:25,color:PALE,borderColor:GOLD,borderWidth:1.4});
 page.drawCircle({x:cx,y:cy,size:19,color:NAVY,borderColor:accent,borderWidth:1});
 page.drawCircle({x:cx,y:cy,size:14,color:NAVY,borderColor:GOLD,borderWidth:.5});
 centered(page,'I',fonts.bold,13,cy-4, GOLD,{x:cx-12,width:24});
}
export async function buildExcellenceDiploma({student,period,institution,folio,verificationUrl,qrBytes,issuedAt=new Date()}){
 const pdf=await PDFDocument.create();
 const displayName=studentRosterName(student);
 pdf.setTitle('Distinción de Excelencia Académica · '+displayName);
 pdf.setSubject('Reconocimiento institucional verificable · ITHLA');
 pdf.setAuthor('Instituto Tecnológico e Histórico Latinoamericano');
 pdf.setCreator('Plataforma Jaguar · Archivo Escolar');
 const page=pdf.addPage([792,612]),W=792,H=612;
 const fonts={
  regular:await pdf.embedFont(StandardFonts.TimesRoman),
  bold:await pdf.embedFont(StandardFonts.TimesRomanBold),
  italic:await pdf.embedFont(StandardFonts.TimesRomanItalic),
  boldItalic:await pdf.embedFont(StandardFonts.TimesRomanBoldItalic),
  sans:await pdf.embedFont(StandardFonts.Helvetica),
  sansBold:await pdf.embedFont(StandardFonts.HelveticaBold)
 };
 const rank=Number(student.puesto)||0;
 const accent=rank===1?GOLD:rank===2?rgb(.55,.63,.70):rank===3?rgb(.64,.42,.25):TEAL;
 const school=clean(institution?.nombre_institucion||'Instituto Tecnológico e Histórico Latinoamericano');
 const cycle=clean(period?.ciclo_escolar||'');
 const periodName=clean(period?.nombre||'periodo académico');
 const group=[student.grado?student.grado+'°':'',student.grupo||''].filter(Boolean).join(' · ')||'—';
 const average=Number(student.promedio);
 page.drawRectangle({x:0,y:0,width:W,height:H,color:PALE});
 page.drawRectangle({x:9,y:9,width:W-18,height:H-18,color:PAPER,borderColor:NAVY,borderWidth:1.4});
 page.drawRectangle({x:16,y:16,width:W-32,height:H-32,borderColor:GOLD,borderWidth:.65});
 corner(page,28,28,1,1);corner(page,W-28,28,-1,1);corner(page,28,H-28,1,-1);corner(page,W-28,H-28,-1,-1);
 // Encabezado institucional discreto: el premio, no el membrete, es el protagonista.
 let crestDrawn=false;
 try{
  const bytes=await readFile(new URL('../assets/ithla-192.png',import.meta.url));
  const crest=await pdf.embedPng(bytes);
  page.drawImage(crest,{x:48,y:510,width:58,height:58});crestDrawn=true;
 }catch{}
 if(!crestDrawn){
  page.drawCircle({x:77,y:539,size:27,color:NAVY,borderColor:GOLD,borderWidth:1.4});
  centered(page,'ITHLA',fonts.sansBold,8,536,PAPER,{x:49,width:56});
 }
 centered(page,school.toLocaleUpperCase('es-MX'),fonts.sansBold,10,558,NAVY,{x:125,width:542,min:7});
 centered(page,'SCIENTIA, HUMANITAS ET PROGRESSUM',fonts.italic,10,540,GOLD_DARK,{x:125,width:542});
 rule(page,145,526,647,526,GOLD,.8);
 centered(page,'DIPLOMA DE HONOR',fonts.bold,29,478,NAVY,{width:W});
 centered(page,'Celebramos tu excelencia',fonts.italic,21,449,GOLD_DARK,{width:W});
 centered(page,'SE OTORGA EL PRESENTE RECONOCIMIENTO A',fonts.sansBold,8.3,410,TEAL,{width:W});
 // Nombre destacado con doble filete y aire suficiente.
 page.drawRectangle({x:82,y:335,width:W-164,height:57,color:PALE,borderColor:GOLD,borderWidth:.9});
 page.drawRectangle({x:88,y:341,width:W-176,height:45,borderColor:rgb(.87,.84,.76),borderWidth:.45});
 centered(page,displayName,fonts.boldItalic,27,354,NAVY,{x:102,width:W-204,min:12});
 centered(page,'Por alcanzar un desempeño académico sobresaliente, fruto de tu constancia,',fonts.italic,12,309,MUTED,{width:W});
 centered(page,'disciplina y compromiso con el conocimiento.',fonts.italic,12,291,MUTED,{width:W});
 // La distinción ocupa una banda propia, sin competir con el nombre.
 const label=placeLabel(rank),labelWidth=Math.max(205,fonts.bold.widthOfTextAtSize(label,13)+64),labelX=(W-labelWidth)/2;
 page.drawRectangle({x:labelX,y:245,width:labelWidth,height:31,color:NAVY,borderColor:accent,borderWidth:1});
 drawSeal(page,labelX+19,260.5,fonts,accent);
 centered(page,label,fonts.bold,13,256,PAPER,{x:labelX+37,width:labelWidth-45,min:8});
 const details='Durante '+periodName.toLocaleLowerCase('es-MX')+(cycle?' · ciclo escolar '+cycle:'')+' · '+group;
 centered(page,details,fonts.regular,11,220,INK,{width:W});
 const avgText=Number.isFinite(average)?average.toLocaleString('es-MX',{maximumFractionDigits:6}):'—';
 centered(page,'PROMEDIO '+avgText,fonts.sansBold,8.5,197,TEAL,{width:W});
 // Área de firmas autógrafas: tres bloques amplios y despejados.
 const signatures=[
  {x:72,w:185,label:'DIRECCIÓN GENERAL',sub:'Firma autógrafa'},
  {x:304,w:185,label:'DIRECCIÓN ESCOLAR',sub:'Firma autógrafa'},
  {x:536,w:185,label:'COORDINACIÓN ACADÉMICA',sub:'Firma autógrafa'}
 ];
 for(const s of signatures){
  rule(page,s.x,112,s.x+s.w,112,NAVY,.85);
  centered(page,s.label,fonts.sansBold,7.1,96,NAVY,{x:s.x,width:s.w,min:6});
  centered(page,s.sub,fonts.italic,8,82,MUTED,{x:s.x,width:s.w});
 }
 // Folio y verificación se mantienen fuera del espacio de autógrafos.
 const issued=issuedAt instanceof Date?issuedAt:new Date(issuedAt);
 page.drawText(clean('FOLIO  '+folio),{x:49,y:43,size:7,font:fonts.sansBold,color:TEAL});
 page.drawText(clean('EMISIÓN  '+(Number.isNaN(issued.getTime())?'—':issued.toLocaleDateString('es-MX'))),{x:49,y:30,size:6.7,font:fonts.sans,color:MUTED});
 const verify=clean(verificationUrl);
 if(verify)centered(page,'DOCUMENTO VERIFICABLE · '+verify,fonts.sans,5.8,44,MUTED,{x:255,width:390,min:5});
 if(qrBytes){
  try{
   const qr=await pdf.embedPng(qrBytes);
   page.drawImage(qr,{x:W-91,y:25,width:48,height:48});
   centered(page,'VALIDAR',fonts.sansBold,5.5,18,TEAL,{x:W-98,width:62,min:5});
  }catch{}
 }
 return Buffer.from(await pdf.save()).toString('base64');
}
