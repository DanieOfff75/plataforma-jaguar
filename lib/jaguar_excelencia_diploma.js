import {PDFDocument,StandardFonts,rgb} from 'pdf-lib';
import {readFile} from 'node:fs/promises';

const NAVY=rgb(27/255,54/255,93/255);
const TEAL=rgb(0,128/255,128/255);
const GOLD=rgb(212/255,175/255,55/255);
const INK=rgb(24/255,39/255,54/255);
const MUTED=rgb(91/255,107/255,120/255);
const PALE=rgb(248/255,249/255,250/255);
const WHITE=rgb(1,1,1);
const clean=v=>String(v??'').normalize('NFC').replace(/\s+/g,' ').trim();
const line=(page,x1,y1,x2,y2,color=GOLD,thickness=1)=>page.drawLine({start:{x:x1,y:y1},end:{x:x2,y:y2},color,thickness});
function fitted(text,font,maxWidth,base,min=7){
 let size=base;const value=clean(text);
 while(size>min&&font.widthOfTextAtSize(value,size)>maxWidth)size-=.25;
 return size;
}
function center(page,text,font,size,y,color,{x=0,width=792}={}){
 const value=clean(text),actual=fitted(value,font,width-12,size,7),w=font.widthOfTextAtSize(value,actual);
 page.drawText(value,{x:x+(width-w)/2,y,size:actual,font,color});
}
function drawShield(page,x,y,fonts){
 page.drawSvgPath('M 0 0 L 48 0 L 44 38 L 24 56 L 4 38 Z',{x,y,color:NAVY,borderColor:GOLD,borderWidth:1.4});
 page.drawText('ITHLA',{x:x+7,y:y+22,size:9,font:fonts.bold,color:WHITE});
 line(page,x+10,y+17,x+38,y+17,GOLD,.8);
 page.drawText('SCIENTIA',{x:x+6,y:y+7,size:5.4,font:fonts.bold,color:WHITE});
}
function medal(page,cx,cy,accent,fonts,rank){
 page.drawCircle({x:cx,y:cy,size:19,color:WHITE,borderColor:accent,borderWidth:1.8});
 page.drawCircle({x:cx,y:cy,size:14,color:NAVY,borderColor:GOLD,borderWidth:.6});
 center(page,rank>0?String(rank):'M',fonts.serif,13,cy-4.5,WHITE,{x:cx-15,width:30});
}
function card(page,item,fonts){
 const {x,w,label,value}=item,y=137,h=52;
 page.drawRectangle({x,y,width:w,height:h,color:WHITE,borderColor:rgb(.82,.86,.89),borderWidth:.7});
 page.drawRectangle({x,y:y+h-3,width:w,height:3,color:GOLD});
 center(page,label,fonts.bold,7.2,y+31,MUTED,{x,width:w});
 center(page,value,fonts.bold,11,y+12,NAVY,{x,width:w});
}
export async function buildExcellenceDiploma({student,period,institution,folio,verificationUrl,qrBytes,issuedAt=new Date()}){
 const pdf=await PDFDocument.create();
 pdf.setTitle('Reconocimiento de Excelencia Académica · '+clean(student.nombre));
 pdf.setSubject('Reconocimiento institucional verificable · ITHLA');
 pdf.setAuthor('Instituto Tecnológico e Histórico Latinoamericano');
 pdf.setCreator('Plataforma Jaguar · Archivo Escolar');
 const page=pdf.addPage([792,612]),W=792,H=612;
 const fonts={
  reg:await pdf.embedFont(StandardFonts.Helvetica),
  bold:await pdf.embedFont(StandardFonts.HelveticaBold),
  italic:await pdf.embedFont(StandardFonts.HelveticaOblique),
  serif:await pdf.embedFont(StandardFonts.TimesRomanBold)
 };
 const rank=Number(student.puesto)||0;
 const accent=rank===1?GOLD:rank===2?rgb(.58,.66,.74):rank===3?rgb(.68,.40,.25):TEAL;
 const school=clean(institution?.nombre_institucion||'Instituto Tecnológico e Histórico Latinoamericano');
 const studentName=clean(student.nombre||student.nombre_completo||'ALUMNO');
 const cycle=clean(period?.ciclo_escolar||'');
 const periodName=clean(period?.nombre||'periodo académico');
 const group=[student.grado?student.grado+'°':'',student.grupo||''].filter(Boolean).join(' · ')||'—';
 const avg=Number(student.promedio);
 page.drawRectangle({x:0,y:0,width:W,height:H,color:PALE});
 page.drawRectangle({x:0,y:H-91,width:W,height:91,color:NAVY});
 page.drawRectangle({x:0,y:H-96,width:W,height:5,color:GOLD});
 page.drawRectangle({x:14,y:14,width:W-28,height:H-28,borderColor:NAVY,borderWidth:1.25});
 page.drawRectangle({x:21,y:21,width:W-42,height:H-42,borderColor:accent,borderWidth:.65});
 let crestDrawn=false;
 try{
  const bytes=await readFile(new URL('../assets/ithla-192.png',import.meta.url));
  const crest=await pdf.embedPng(bytes);
  page.drawImage(crest,{x:35,y:H-84,width:70,height:70});crestDrawn=true;
 }catch{}
 if(!crestDrawn)drawShield(page,47,H-78,fonts);
 page.drawText(school.toLocaleUpperCase('es-MX'),{x:126,y:H-43,size:fitted(school,fonts.bold,610,13,9),font:fonts.bold,color:WHITE});
 page.drawText('SCIENTIA, HUMANITAS ET PROGRESSUM',{x:127,y:H-62,size:8,font:fonts.reg,color:rgb(.82,.88,.92),characterSpacing:.8});
 line(page,127,H-72,744,H-72,GOLD,.75);
 center(page,'RECONOCIMIENTO INSTITUCIONAL',fonts.bold,8.5,438,TEAL);
 center(page,'EXCELENCIA ACADÉMICA',fonts.serif,30,397,NAVY);
 const rankText=rank===1?'PRIMER LUGAR':rank===2?'SEGUNDO LUGAR':rank===3?'TERCER LUGAR':'MÉRITO ACADÉMICO';
 const badgeW=rankText.length*7.2+58,badgeX=(W-badgeW)/2;
 page.drawRectangle({x:badgeX,y:352,width:badgeW,height:27,color:WHITE,borderColor:accent,borderWidth:.9});
 medal(page,badgeX+18,365.5,accent,fonts,rank);
 page.drawText(rankText,{x:badgeX+37,y:361,size:9.5,font:fonts.bold,color:accent});
 center(page,'El Instituto Tecnológico e Histórico Latinoamericano otorga esta distinción a',fonts.italic,10,322,MUTED);
 page.drawRectangle({x:83,y:253,width:W-166,height:55,color:WHITE,borderColor:accent,borderWidth:1.05});
 page.drawRectangle({x:89,y:259,width:W-178,height:43,borderColor:GOLD,borderWidth:.45});
 center(page,studentName.toLocaleUpperCase('es-MX'),fonts.serif,25,273,INK,{x:100,width:W-200});
 center(page,'Por su constancia, disciplina y destacado desempeño académico',fonts.reg,9.5,226,INK);
 center(page,'durante '+periodName.toLocaleLowerCase('es-MX')+(cycle?' · ciclo escolar '+cycle:''),fonts.reg,9,208,MUTED);
 const cards=[
  {x:51,w:162,label:'PROMEDIO',value:Number.isFinite(avg)?avg.toLocaleString('es-MX',{maximumFractionDigits:6}):'—'},
  {x:219,w:162,label:'GRADO Y GRUPO',value:group},
  {x:387,w:162,label:'TURNO',value:clean(student.turno||'—')},
  {x:555,w:162,label:'MATRÍCULA',value:clean(student.matricula||'—')}
 ];
 cards.forEach(item=>card(page,item,fonts));
 line(page,70,105,280,105,NAVY,.8);
 line(page,300,105,510,105,NAVY,.8);
 center(page,'DIRECCIÓN ESCOLAR',fonts.bold,7.2,89,NAVY,{x:70,width:210});
 center(page,'AUTORIZACIÓN INSTITUCIONAL',fonts.reg,6.2,77,MUTED,{x:70,width:210});
 center(page,'ARCHIVO ESCOLAR',fonts.bold,7.2,89,NAVY,{x:300,width:210});
 center(page,'EMISIÓN Y RESGUARDO',fonts.reg,6.2,77,MUTED,{x:300,width:210});
 page.drawText('FOLIO  '+clean(folio),{x:58,y:51,size:7.2,font:fonts.bold,color:TEAL});
 page.drawText('EMITIDO  '+issuedAt.toLocaleDateString('es-MX'),{x:58,y:37,size:7,font:fonts.reg,color:MUTED});
 const verify=clean(verificationUrl);
 if(verify)page.drawText('VALIDACIÓN DIGITAL · '+verify.slice(0,48),{x:292,y:48,size:5.8,font:fonts.reg,color:MUTED});
 if(qrBytes){
  try{
   const qr=await pdf.embedPng(qrBytes);
   page.drawRectangle({x:W-112,y:32,width:68,height:68,color:WHITE,borderColor:accent,borderWidth:.8});
   page.drawImage(qr,{x:W-107,y:37,width:58,height:58});
   center(page,'VERIFICAR',fonts.bold,5.8,24,TEAL,{x:W-118,width:80});
  }catch{}
 }
 return Buffer.from(await pdf.save()).toString('base64');
}
