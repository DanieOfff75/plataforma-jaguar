import {PDFDocument,StandardFonts,rgb} from 'pdf-lib';
import {readFile} from 'node:fs/promises';

const NAVY=rgb(27/255,54/255,93/255);
const TEAL=rgb(0,128/255,128/255);
const GOLD=rgb(212/255,175/255,55/255);
const INK=rgb(24/255,39/255,54/255);
const MUTED=rgb(91/255,107/255,120/255);
const PALE=rgb(246/255,248/255,250/255);
const WHITE=rgb(1,1,1);
const clean=v=>String(v??'').normalize('NFC').replace(/\s+/g,' ').trim();
const center=(page,text,font,size,y,color,{x=0,width=792}={})=>{
 const value=clean(text),w=font.widthOfTextAtSize(value,size);
 page.drawText(value,{x:x+(width-w)/2,y,size,font,color});
};
const fitted=(text,font,base,max,min=8)=>{
 let size=base;
 while(size>min&&font.widthOfTextAtSize(clean(text),size)>max)size-=.5;
 return size;
};
const line=(page,x1,y1,x2,y2,color=GOLD,thickness=1)=>{
 page.drawLine({start:{x:x1,y:y1},end:{x:x2,y:y2},color,thickness});
};
const medalColor=rank=>rank===1?GOLD:rank===2?rgb(.66,.71,.77):rank===3?rgb(.70,.43,.27):TEAL;
function drawShield(page,x,y,size,fonts,accent){
 const path='M 0 0 L 48 0 L 44 38 L 24 56 L 4 38 Z';
 page.drawSvgPath(path,{x,y,size:1,borderColor:accent,borderWidth:1.8,color:NAVY,opacity:1,borderOpacity:1});
 page.drawSvgPath('M 5 5 L 43 5 L 40 35 L 24 50 L 8 35 Z',{x:x+0,y:y+0,color:NAVY,borderColor:GOLD,borderWidth:.65});
 page.drawText('I',{x:x+15,y:y+23,size:19,font:fonts.serif,color:WHITE});
 page.drawText('T',{x:x+26,y:y+23,size:19,font:fonts.serif,color:WHITE});
 line(page,x+12,y+18,x+36,y+18,accent,.8);
 page.drawText('HLA',{x:x+12,y:y+8,size:7,font:fonts.bold,color:WHITE});
}
function drawLaurel(page,cx,cy,scale,color){
 for(let i=0;i<7;i++){
  const y=cy+i*7*scale;
  const x=cx-(i<3?1:Math.abs(i-3)*1.6)*scale;
  page.drawEllipse({x:x-4*scale,y,width:8*scale,height:3.3*scale,color,opacity:.78,rotate:{type:'degrees',angle:i<3?38:-38}});
 }
 page.drawLine({start:{x:cx-1,y:cy-2},end:{x:cx+1,y:cy+45*scale},color,thickness:1});
}
function drawMedallion(page,cx,cy,rank,accent,fonts){
 page.drawCircle({x:cx,y:cy,size:43,color:accent,opacity:.13,borderColor:accent,borderWidth:1.2});
 page.drawCircle({x:cx,y:cy,size:34,color:WHITE,borderColor:accent,borderWidth:2});
 page.drawCircle({x:cx,y:cy,size:28,color:NAVY,borderColor:GOLD,borderWidth:.7});
 center(page,rank>0?String(rank):'M',fonts.serif,25,cy-9,WHITE,{x:cx-25,width:50});
 page.drawSvgPath('M 0 0 L 13 0 L 10 -25 L 3 -19 Z',{x:cx-19,y:cy-32,color:accent});
 page.drawSvgPath('M 0 0 L 13 0 L 10 -25 L 3 -19 Z',{x:cx+6,y:cy-32,color:accent});
}
export async function buildExcellenceDiploma({student,period,institution,folio,verificationUrl,qrBytes,issuedAt=new Date()}){
 const pdf=await PDFDocument.create();
 pdf.setTitle('Distinción de Excelencia Académica · '+clean(student.nombre));
 pdf.setSubject('Reconocimiento institucional verificable · ITHLA');
 pdf.setAuthor('Instituto Tecnológico e Histórico Latinoamericano');
 pdf.setCreator('Plataforma Jaguar · Archivo Escolar');
 const page=pdf.addPage([792,612]),W=792,H=612;
 const fonts={
  reg:await pdf.embedFont(StandardFonts.Helvetica),
  bold:await pdf.embedFont(StandardFonts.HelveticaBold),
  italic:await pdf.embedFont(StandardFonts.HelveticaOblique),
  serif:await pdf.embedFont(StandardFonts.TimesRomanBold),
  serifItalic:await pdf.embedFont(StandardFonts.TimesRomanItalic)
 };
 const rank=Number(student.puesto)||0,accent=medalColor(rank);
 const school=clean(institution?.nombre_institucion||'Instituto Tecnológico e Histórico Latinoamericano');
 const studentName=clean(student.nombre||student.nombre_completo||'ALUMNO');
 const cycle=clean(period?.ciclo_escolar||'');
 const periodName=clean(period?.nombre||'periodo académico');
 const group=[student.grado?student.grado+'°':'',student.grupo||''].filter(Boolean).join(' · ')||'—';
 const avg=Number(student.promedio);
 page.drawRectangle({x:0,y:0,width:W,height:H,color:PALE});
 page.drawRectangle({x:0,y:H-112,width:W,height:112,color:NAVY});
 page.drawRectangle({x:0,y:H-118,width:W,height:6,color:GOLD});
 page.drawRectangle({x:13,y:13,width:W-26,height:H-26,borderColor:NAVY,borderWidth:1.6});
 page.drawRectangle({x:20,y:20,width:W-40,height:H-40,borderColor:accent,borderWidth:1});
 page.drawRectangle({x:27,y:27,width:W-54,height:H-54,borderColor:GOLD,borderWidth:.45});
 // Header and institutional identity.
 let crestDrawn=false;
 try{
  const crestBytes=await readFile(new URL('../assets/ithla-192.png',import.meta.url));
  const crest=await pdf.embedPng(crestBytes);
  page.drawImage(crest,{x:29,y:H-105,width:91,height:91});
  crestDrawn=true;
 }catch{}
 if(!crestDrawn)drawShield(page,42,H-94,1,fonts,GOLD);
 page.drawText(school.toLocaleUpperCase('es-MX'),{x:130,y:H-48,size:fitted(school,fonts.bold,13,590,9),font:fonts.bold,color:WHITE});
 page.drawText('SCIENTIA, HUMANITAS ET PROGRESSUM',{x:131,y:H-67,size:8,font:fonts.reg,color:rgb(.82,.88,.92),characterSpacing:.75});
 line(page,130,H-79,742,H-79,GOLD,.75);
 // Main editorial hierarchy.
 center(page,'DISTINCIÓN INSTITUCIONAL',fonts.bold,8.5,H-151,TEAL);
 center(page,'EXCELENCIA',fonts.serif,35,H-194,NAVY);
 center(page,'ACADÉMICA',fonts.serif,26,H-226,NAVY);
 center(page,rank===1?'PRIMER LUGAR':rank===2?'SEGUNDO LUGAR':rank===3?'TERCER LUGAR':'MÉRITO ACADÉMICO',fonts.bold,11,H-250,accent);
 line(page,174,H-265,618,H-265,GOLD,1.1);
 center(page,'El Instituto Tecnológico e Histórico Latinoamericano',fonts.italic,10,H-292,MUTED);
 center(page,'otorga la presente distinción a',fonts.italic,10,H-308,MUTED);
 // Student name plate.
 page.drawRectangle({x:91,y:H-385,width:W-182,height:57,color:WHITE,borderColor:accent,borderWidth:1});
 page.drawRectangle({x:96,y:H-380,width:W-192,height:47,borderColor:GOLD,borderWidth:.45});
 const nameSize=fitted(studentName.toLocaleUpperCase('es-MX'),fonts.serif,24,W-230,12);
 center(page,studentName.toLocaleUpperCase('es-MX'),fonts.serif,nameSize,H-362,INK);
 // Award seal and ornamental laurels.
 drawLaurel(page,112,H-468,.72,accent);
 drawLaurel(page,680,H-468,.72,accent);
 drawMedallion(page,396,H-430,rank,accent,fonts);
 center(page,'Por su constancia, disciplina y destacado desempeño',fonts.reg,10,H-474,INK);
 center(page,'durante el '+periodName.toLocaleLowerCase('es-MX')+(cycle?' del ciclo escolar '+cycle:''),fonts.reg,9.5,H-491,INK);
 // Structured academic record.
 const cards=[
  {x:78,w:130,label:'PROMEDIO',value:Number.isFinite(avg)?avg.toLocaleString('es-MX',{maximumFractionDigits:6}):'—'},
  {x:216,w:130,label:'GRADO Y GRUPO',value:group},
  {x:354,w:130,label:'TURNO',value:clean(student.turno||'—')},
  {x:492,w:130,label:'MATRÍCULA',value:clean(student.matricula||'—')}
 ];
 for(const item of cards){
  page.drawRectangle({x:item.x,y:78,width:item.w,height:39,color:WHITE,borderColor:rgb(.82,.86,.89),borderWidth:.65});
  center(page,item.label,fonts.bold,6.5,102,MUTED,{x:item.x,width:item.w});
  center(page,item.value,fonts.bold,fitted(item.value,fonts.bold,10,item.w-12,7),86,NAVY,{x:item.x,width:item.w});
 }
 // Authorization, verification and issue date.
 line(page,83,66,280,66,NAVY,.8);
 center(page,'DIRECCIÓN ESCOLAR',fonts.bold,7,53,NAVY,{x:83,width:197});
 center(page,'AUTORIZACIÓN INSTITUCIONAL',fonts.reg,6.5,42,MUTED,{x:83,width:197});
 center(page,'ARCHIVO ESCOLAR',fonts.bold,7,53,NAVY,{x:292,width:190});
 center(page,'EMISIÓN Y RESGUARDO',fonts.reg,6.5,42,MUTED,{x:292,width:190});
 if(qrBytes){
  try{
   const qr=await pdf.embedPng(qrBytes);
   page.drawRectangle({x:W-125,y:35,width:75,height:75,color:WHITE,borderColor:accent,borderWidth:.9});
   page.drawImage(qr,{x:W-119,y:41,width:63,height:63});
   center(page,'VERIFICAR',fonts.bold,5.8,27,TEAL,{x:W-132,width:89});
  }catch{}
 }
 page.drawText('FOLIO  '+clean(folio),{x:500,y:65,size:7,font:fonts.bold,color:TEAL});
 page.drawText('EMITIDO  '+issuedAt.toLocaleDateString('es-MX'),{x:500,y:52,size:7,font:fonts.reg,color:MUTED});
 const verify=clean(verificationUrl);
 if(verify)page.drawText('VALIDACIÓN DIGITAL · '+verify.slice(0,42),{x:500,y:39,size:5.2,font:fonts.reg,color:MUTED});
 // Small corner ornaments keep the sheet balanced without overwhelming the recipient.
 for(const [x,flip] of [[34,1],[W-34,-1]]){
  line(page,x,36,x+flip*25,36,accent,1.1);
  line(page,x,36,x,61,accent,1.1);
  page.drawCircle({x:x+flip*25,y:36,size:1.8,color:GOLD});
 }
 return Buffer.from(await pdf.save()).toString('base64');
}
