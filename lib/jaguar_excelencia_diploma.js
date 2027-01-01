import {PDFDocument,StandardFonts,rgb,degrees} from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import {readFile} from 'node:fs/promises';
import {studentRosterName} from './institutional_names.js';

const NAVY=rgb(20/255,43/255,76/255);
const NAVY2=rgb(31/255,61/255,98/255);
const TEAL=rgb(0,105/255,105/255);
const GOLD=rgb(190/255,145/255,42/255);
const GOLD_LIGHT=rgb(226/255,193/255,112/255);
const GOLD_DARK=rgb(116/255,82/255,25/255);
const INK=rgb(39/255,43/255,49/255);
const MUTED=rgb(89/255,86/255,77/255);
const PAPER=rgb(253/255,247/255,232/255);
const PAPER_DARK=rgb(242/255,231/255,207/255);
const WHITE=rgb(1,1,1);

const clean=v=>String(v??'').normalize('NFC')
 .replace(/[✦✧★☆◆◇●○▪︎]/gu,'*')
 .replace(/[^\x20-\xFF]/g,'*')
 .replace(/[“”]/g,'"').replace(/[‘’]/g,"'")
 .replace(/[–—]/g,'-').replace(/\s+/g,' ').trim();

function fit(text,font,maxWidth,base,min=7){
 const value=clean(text);let size=base;
 while(size>min&&font.widthOfTextAtSize(value,size)>maxWidth)size-=.25;
 return {value,size};
}
function centered(page,text,font,size,y,color,{x=0,width=792,min=7}={}){
 const f=fit(text,font,width-16,size,min),w=font.widthOfTextAtSize(f.value,f.size);
 page.drawText(f.value,{x:x+(width-w)/2,y,size:f.size,font,color});
}
function rule(page,x1,y1,x2,y2,color=GOLD,width=1,opacity=1){
 page.drawLine({start:{x:x1,y:y1},end:{x:x2,y:y2},color,thickness:width,opacity});
}
function corner(page,x,y,sx,sy){
 rule(page,x,y,x+sx*34,y,GOLD,1.45);rule(page,x,y,x,y+sy*34,GOLD,1.45);
 rule(page,x+sx*5,y+sy*5,x+sx*22,y+sy*5,GOLD_DARK,.65);
 rule(page,x+sx*5,y+sy*5,x+sx*5,y+sy*22,GOLD_DARK,.65);
 page.drawCircle({x:x+sx*5,y:y+sy*5,size:1.8,color:GOLD});
}
function placeLabel(rank){
 const n=Number(rank)||0;
 return n===1?'PRIMER LUGAR':n===2?'SEGUNDO LUGAR':n===3?'TERCER LUGAR':n>3?String(n)+'° LUGAR':'MÉRITO ACADÉMICO';
}
function drawRosette(page,cx,cy,r,color){
 for(let i=0;i<16;i++){
  const a=i*Math.PI/8,dx=Math.cos(a),dy=Math.sin(a);
  page.drawLine({start:{x:cx+dx*(r*.72),y:cy+dy*(r*.72)},end:{x:cx+dx*r,y:cy+dy*r},color,thickness:.7,opacity:.8});
 }
}
function drawMedal(page,cx,cy,rank,accent,boldFont){
 // Cintas en V, con doblez y sombra para dar volumen de insignia física.
 page.drawRectangle({x:cx-15,y:cy-35,width:12,height:25,color:NAVY,rotate:degrees(9)});
 page.drawRectangle({x:cx+3,y:cy-35,width:12,height:25,color:accent,rotate:degrees(-9)});
 page.drawLine({start:{x:cx-13,y:cy-34},end:{x:cx-8,y:cy-10},color:GOLD_LIGHT,thickness:1.1,opacity:.9});
 page.drawLine({start:{x:cx+13,y:cy-34},end:{x:cx+8,y:cy-10},color:WHITE,thickness:.8,opacity:.65});
 drawRosette(page,cx,cy,25,GOLD_DARK);
 page.drawCircle({x:cx+1.1,y:cy-1.2,size:23,color:GOLD_DARK,opacity:.28});
 page.drawCircle({x:cx,y:cy,size:23,color:GOLD_DARK,borderColor:GOLD_DARK,borderWidth:1.1});
 page.drawCircle({x:cx,y:cy,size:20,color:GOLD,borderColor:GOLD_LIGHT,borderWidth:1.5});
 page.drawCircle({x:cx,y:cy,size:16,color:rgb(224/255,185/255,89/255),borderColor:GOLD_DARK,borderWidth:.8});
 page.drawCircle({x:cx,y:cy,size:12.5,color:accent,borderColor:GOLD_LIGHT,borderWidth:.8});
 // Laureles grabados: hojas simétricas alrededor del centro.
 for(let i=0;i<5;i++){
  const yy=cy-8+i*4;
  page.drawEllipse({x:cx-9-i*.15,y:yy,width:3.2,height:6.3,color:GOLD_LIGHT,borderColor:GOLD_DARK,borderWidth:.35,rotate:degrees(-28+i*5)});
  page.drawEllipse({x:cx+9+i*.15,y:yy,width:3.2,height:6.3,color:GOLD_LIGHT,borderColor:GOLD_DARK,borderWidth:.35,rotate:degrees(28-i*5)});
 }
 centered(page,rank===1?'I':rank===2?'II':rank===3?'III':'*',boldFont,11,cy-4,WHITE,{x:cx-12,width:24,min:8});
 page.drawCircle({x:cx,y:cy,size:2.1,color:GOLD_LIGHT});
}

function drawBackground(page,W,H){
 page.drawRectangle({x:0,y:0,width:W,height:H,color:PAPER_DARK});
 page.drawRectangle({x:7,y:7,width:W-14,height:H-14,color:PAPER,borderColor:GOLD_DARK,borderWidth:1.2});
 page.drawRectangle({x:14,y:14,width:W-28,height:H-28,borderColor:NAVY,borderWidth:1.15});
 page.drawRectangle({x:20,y:20,width:W-40,height:H-40,borderColor:GOLD,borderWidth:.55});
 // Microtextura geométrica muy tenue: aporta cuerpo al papel sin ensuciar la lectura.
 for(let x=34;x<W-30;x+=18){
  rule(page,x,34,x,H-34,GOLD_LIGHT,.22,.25);
 }
 for(let y=36;y<H-32;y+=18){
  rule(page,34,y,W-34,y,GOLD_LIGHT,.18,.22);
 }
 // Panel central de lectura, con contraste cálido y filetes ornamentales.
 page.drawRectangle({x:38,y:58,width:W-76,height:H-116,color:PAPER,opacity:.94});
 corner(page,28,28,1,1);corner(page,W-28,28,-1,1);
 corner(page,28,H-28,1,-1);corner(page,W-28,H-28,-1,-1);
 // Filetes laterales dobles.
 rule(page,31,76,31,H-76,GOLD,1.1);rule(page,W-31,76,W-31,H-76,GOLD,1.1);
}
export async function buildExcellenceDiploma({student,period,institution,folio,verificationUrl,qrBytes,issuedAt=new Date()}){
 const pdf=await PDFDocument.create();
 const displayName=studentRosterName(student).toLocaleUpperCase('es-MX');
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
 pdf.registerFontkit(fontkit);
 let calligraphy=fonts.boldItalic;
 try{
  const scriptBytes=await readFile(new URL('../assets/fonts/Parisienne-Regular.ttf',import.meta.url));
  calligraphy=await pdf.embedFont(scriptBytes,{subset:true});
 }catch{}
 fonts.script=calligraphy;
 const rank=Number(student.puesto)||0;
 const accent=rank===1?GOLD:rank===2?rgb(.48,.58,.68):rank===3?rgb(.62,.39,.23):TEAL;
 const school=clean(institution?.nombre_institucion||'Instituto Tecnológico e Histórico Latinoamericano');
 const cycle=clean(period?.ciclo_escolar||'');
 const periodName=clean(period?.nombre||'periodo académico');
 const group=[student.grado?student.grado+'°':'',student.grupo||''].filter(Boolean).join(' · ')||'—';
 const average=Number(student.promedio);
 drawBackground(page,W,H);

 let crestDrawn=false;
 try{
  const bytes=await readFile(new URL('../assets/ithla-192.png',import.meta.url));
  const crest=await pdf.embedPng(bytes);
  page.drawImage(crest,{x:53,y:514,width:56,height:56});
  crestDrawn=true;
 }catch{}
 if(!crestDrawn){
  page.drawCircle({x:81,y:542,size:27,color:NAVY,borderColor:GOLD,borderWidth:1.6});
  centered(page,'ITHLA',fonts.sansBold,8,539,WHITE,{x:53,width:56});
 }
 centered(page,school.toLocaleUpperCase('es-MX'),fonts.sansBold,10.5,562,NAVY,{x:126,width:540,min:7});
 centered(page,'SCIENTIA, HUMANITAS ET PROGRESSUM',fonts.italic,10,543,GOLD_DARK,{x:126,width:540});
 centered(page,'INSTITUCIÓN DE FORMACIÓN Y EXCELENCIA',fonts.sansBold,6.4,530,TEAL,{x:126,width:540});
 rule(page,151,520,641,520,GOLD,1.05);
 rule(page,190,516,602,516,GOLD_LIGHT,.45);

 centered(page,'DIPLOMA DE HONOR',fonts.bold,30,475,NAVY,{width:W});
 centered(page,'Distinción a la excelencia académica',fonts.italic,17,449,GOLD_DARK,{width:W});
 // Ornamento central inspirado en grabados de certificados históricos.
 rule(page,276,433,516,433,GOLD,.85);
 page.drawRectangle({x:393.5,y:430.5,width:6.5,height:6.5,color:GOLD,borderColor:GOLD_DARK,borderWidth:.4,rotate:degrees(45)});
 centered(page,'SE OTORGA EL PRESENTE RECONOCIMIENTO A',fonts.sansBold,8.2,412,TEAL,{width:W});

 // Cartela del nombre: marfil profundo, marco doble y detalles en las esquinas.
 page.drawRectangle({x:76,y:333,width:W-152,height:65,color:PAPER_DARK,borderColor:GOLD_DARK,borderWidth:1.05});
 page.drawRectangle({x:82,y:339,width:W-164,height:53,color:PAPER,borderColor:GOLD,borderWidth:.65});
 rule(page,96,345,110,345,GOLD,1);rule(page,W-110,345,W-96,345,GOLD,1);
 // La cursiva clásica se mantiene como fallback integrado para no depender de fuentes remotas.
 centered(page,displayName,fonts.script,34,354,NAVY,{x:100,width:W-200,min:15});
 centered(page,'Por alcanzar un desempeño académico sobresaliente, fruto de tu constancia,',fonts.italic,11.5,307,INK,{width:W});
 centered(page,'disciplina y compromiso con el conocimiento.',fonts.italic,11.5,290,INK,{width:W});

 const label=placeLabel(rank),labelWidth=Math.max(236,fonts.bold.widthOfTextAtSize(label,13)+88),labelX=(W-labelWidth)/2;
 page.drawRectangle({x:labelX,y:238,width:labelWidth,height:39,color:NAVY,borderColor:GOLD_DARK,borderWidth:1.1});
 page.drawRectangle({x:labelX+3,y:241,width:labelWidth-6,height:33,borderColor:GOLD,borderWidth:.55});
 drawMedal(page,labelX+23,258.5,rank,accent,fonts.bold);
 centered(page,label,fonts.bold,13,254,WHITE,{x:labelX+49,width:labelWidth-58,min:8});

 const details='Durante '+periodName.toLocaleLowerCase('es-MX')+(cycle?' · ciclo escolar '+cycle:'')+' · '+group;
 centered(page,details,fonts.regular,11,215,INK,{width:W});
 const avgText=Number.isFinite(average)?average.toLocaleString('es-MX',{maximumFractionDigits:6}):'—';
 centered(page,'PROMEDIO '+avgText,fonts.sansBold,8.7,193,TEAL,{width:W});

 const signatures=[
  {x:72,w:185,label:'DIRECCIÓN GENERAL',sub:'Firma autógrafa'},
  {x:304,w:185,label:'DIRECCIÓN ESCOLAR',sub:'Firma autógrafa'},
  {x:536,w:185,label:'COORDINACIÓN ACADÉMICA',sub:'Firma autógrafa'}
 ];
 for(const s of signatures){
  rule(page,s.x,111,s.x+s.w,111,NAVY,.9);
  centered(page,s.label,fonts.sansBold,7.1,95,NAVY,{x:s.x,width:s.w,min:6});
  centered(page,s.sub,fonts.italic,8,81,MUTED,{x:s.x,width:s.w});
 }
 const issued=issuedAt instanceof Date?issuedAt:new Date(issuedAt);
 page.drawText(clean('FOLIO  '+folio),{x:49,y:44,size:7,font:fonts.sansBold,color:NAVY});
 page.drawText(clean('EMISIÓN  '+(Number.isNaN(issued.getTime())?'—':issued.toLocaleDateString('es-MX'))),{x:49,y:31,size:6.7,font:fonts.sans,color:MUTED});
 const verify=clean(verificationUrl);
 if(verify)centered(page,'DOCUMENTO VERIFICABLE · '+verify,fonts.sans,5.8,45,MUTED,{x:255,width:390,min:5});
 if(qrBytes){
  try{
   const qr=await pdf.embedPng(qrBytes);
   page.drawImage(qr,{x:W-91,y:25,width:48,height:48});
   centered(page,'VALIDAR',fonts.sansBold,5.5,18,TEAL,{x:W-98,width:62,min:5});
  }catch{}
 }
 return Buffer.from(await pdf.save()).toString('base64');
}
