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

function diplomaStudentName(student){
 const structured=student?.apellido_paterno||student?.apellido_materno||student?.nombres||student?.nombre_s||student?.nombres_pila;
 if(structured)return studentRosterName(student).toLocaleUpperCase('es-MX');
 const raw=String(student?.nombre_completo??student?.name??student?.nombre??'').normalize('NFC').replace(/\\s+/g,' ').trim();
 const words=raw.split(' ').filter(Boolean);
 // En registros heredados de dos componentes, el campo suele venir como NOMBRE APELLIDO.
 if(words.length===2)return (words[1]+' '+words[0]).toLocaleUpperCase('es-MX');
 return studentRosterName(student).toLocaleUpperCase('es-MX');
}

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
 for(let i=0;i<24;i++){const a=i*Math.PI/12;page.drawLine({start:{x:cx+Math.cos(a)*r*.72,y:cy+Math.sin(a)*r*.72},end:{x:cx+Math.cos(a)*r,y:cy+Math.sin(a)*r},color,thickness:.65,opacity:.85});}
}
function drawLaurel(page,cx,cy,scale=1){
 for(let i=0;i<7;i++){const y=cy-22*scale+i*6.5*scale,dx=8*scale;page.drawEllipse({x:cx-dx,y,width:4*scale,height:7*scale,color:GOLD_LIGHT,borderColor:GOLD_DARK,borderWidth:.35,rotate:degrees(-28)});page.drawEllipse({x:cx+dx,y,width:4*scale,height:7*scale,color:GOLD_LIGHT,borderColor:GOLD_DARK,borderWidth:.35,rotate:degrees(28)});}
 page.drawLine({start:{x:cx,y:cy-27*scale},end:{x:cx,y:cy+23*scale},color:GOLD_DARK,thickness:.65});
}
function drawMedal(page,cx,cy,rank,accent,boldFont){
 page.drawRectangle({x:cx-22,y:cy+24,width:18,height:48,color:NAVY,rotate:degrees(7)});
 page.drawRectangle({x:cx+4,y:cy+24,width:18,height:48,color:NAVY2,rotate:degrees(-7)});
 page.drawSvgPath("M 0 0 L 18 0 L 9 12 Z",{x:cx-22,y:cy+24,color:GOLD,borderColor:GOLD_DARK,borderWidth:.5});
 page.drawSvgPath("M 0 0 L 18 0 L 9 12 Z",{x:cx+4,y:cy+24,color:GOLD,borderColor:GOLD_DARK,borderWidth:.5});
 page.drawCircle({x:cx+2,y:cy-2,size:32,color:GOLD_DARK,opacity:.28});
 page.drawCircle({x:cx,y:cy,size:32,color:GOLD_DARK,borderColor:GOLD_DARK,borderWidth:1.3});
 page.drawCircle({x:cx,y:cy,size:29,color:GOLD,borderColor:GOLD_LIGHT,borderWidth:1.7});
 page.drawCircle({x:cx,y:cy,size:24,color:rgb(239/255,207/255,128/255),borderColor:GOLD_DARK,borderWidth:.7});
 page.drawCircle({x:cx,y:cy,size:20,color:accent,borderColor:GOLD_LIGHT,borderWidth:1});
 page.drawCircle({x:cx,y:cy,size:16,color:NAVY,borderColor:GOLD_DARK,borderWidth:.6});
 drawLaurel(page,cx,cy,.58);
 centered(page,rank===1?'I':rank===2?'II':rank===3?'III':'✦',boldFont,12,cy-4,WHITE,{x:cx-13,width:26,min:8});
}
function drawBackground(page,W,H){
 page.drawRectangle({x:0,y:0,width:W,height:H,color:rgb(239/255,231/255,211/255)});
 page.drawRectangle({x:8,y:8,width:W-16,height:H-16,color:rgb(250/255,246/255,235/255),borderColor:GOLD_DARK,borderWidth:1.7});
 page.drawRectangle({x:15,y:15,width:W-30,height:H-30,borderColor:NAVY,borderWidth:1.2});
 page.drawRectangle({x:22,y:22,width:W-44,height:H-44,borderColor:GOLD,borderWidth:.7});
 for(let y=35;y<H-30;y+=25)for(let x=35+(Math.floor(y/25)%2)*12;x<W-30;x+=25)page.drawCircle({x,y,size:.3,color:GOLD_DARK,opacity:.12});
 // Esquinas de cinta azul marino con ribete dorado, estilo diploma ceremonial.
 page.drawSvgPath("M 0 0 L 105 0 L 0 105 Z",{x:15,y:H-120,color:NAVY});
 page.drawSvgPath("M 0 0 L 6 0 L 0 105 Z",{x:15,y:H-120,color:GOLD});
 page.drawSvgPath("M 0 0 L 105 0 L 0 105 Z",{x:W-120,y:15,rotate:degrees(180),color:NAVY});
 page.drawSvgPath("M 0 0 L 6 0 L 0 105 Z",{x:W-120,y:15,rotate:degrees(180),color:GOLD});
 page.drawSvgPath("M 0 0 L 78 0 L 0 78 Z",{x:15,y:15,rotate:degrees(270),color:NAVY});
 page.drawSvgPath("M 0 0 L 5 0 L 0 78 Z",{x:15,y:15,rotate:degrees(270),color:GOLD});
 page.drawSvgPath("M 0 0 L 78 0 L 0 78 Z",{x:W-93,y:H-93,rotate:degrees(90),color:NAVY});
 page.drawSvgPath("M 0 0 L 5 0 L 0 78 Z",{x:W-93,y:H-93,rotate:degrees(90),color:GOLD});
 for(const [x,y,sx,sy] of [[34,34,1,1],[W-34,34,-1,1],[34,H-34,1,-1],[W-34,H-34,-1,-1]]){rule(page,x,y,x+sx*24,y,GOLD_DARK,1.1);rule(page,x,y,x,y+sy*24,GOLD_DARK,1.1);page.drawCircle({x:x+sx*4,y:y+sy*4,size:2,color:GOLD});}
}
export async function buildExcellenceDiploma({student,period,institution,folio,verificationUrl,qrBytes,issuedAt=new Date()}){
 const pdf=await PDFDocument.create();
 const displayName=diplomaStudentName(student);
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
 const scriptBytes=await readFile(new URL('../assets/fonts/Parisienne-Regular.ttf',import.meta.url));
 fonts.script=await pdf.embedFont(scriptBytes,{subset:true});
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
  page.drawImage(crest,{x:48,y:505,width:70,height:70});
  crestDrawn=true;
 }catch{}
 if(!crestDrawn){
  page.drawCircle({x:81,y:542,size:27,color:NAVY,borderColor:GOLD,borderWidth:1.6});
  centered(page,'ITHLA',fonts.sansBold,8,539,WHITE,{x:53,width:56});
 }
 centered(page,school.toLocaleUpperCase('es-MX'),fonts.bold,12.5,562,NAVY,{x:126,width:520,min:7});
 centered(page,'CCT 15USU0128X  ·  RVOE SEP-2024-0482',fonts.sansBold,7.5,545,TEAL,{x:126,width:520});
 centered(page,'Scientia, Humanitas et Progressum',fonts.italic,12,528,GOLD_DARK,{x:126,width:520});
 drawMedal(page,690,535,Number(student.puesto)||0,GOLD,fonts.bold);
 centered(page,'INSTITUCIÓN DE FORMACIÓN Y EXCELENCIA',fonts.sansBold,6.4,514,TEAL,{x:126,width:520});
 rule(page,151,520,641,520,GOLD,1.05);
 rule(page,190,516,602,516,GOLD_LIGHT,.45);

 centered(page,'DIPLOMA DE HONOR',fonts.bold,33,466,GOLD_DARK,{width:W});
 centered(page,'Distinción a la excelencia académica',fonts.italic,15,443,NAVY,{width:W});
 // Ornamento central inspirado en grabados de certificados históricos.
 rule(page,276,433,516,433,GOLD,.85);
 page.drawRectangle({x:393.5,y:430.5,width:6.5,height:6.5,color:GOLD,borderColor:GOLD_DARK,borderWidth:.4,rotate:degrees(45)});
 centered(page,'SE OTORGA EL PRESENTE RECONOCIMIENTO A',fonts.sansBold,8.5,414,NAVY,{width:W});

 // Cartela del nombre: marfil profundo, marco doble y detalles en las esquinas.
 page.drawRectangle({x:67,y:332,width:W-134,height:73,color:rgb(246/255,239/255,222/255),borderColor:GOLD_DARK,borderWidth:1.2});
 page.drawRectangle({x:82,y:339,width:W-164,height:53,color:PAPER,borderColor:GOLD,borderWidth:.65});
 rule(page,96,345,110,345,GOLD,1);rule(page,W-110,345,W-96,345,GOLD,1);
 // Parisienne se integra localmente al PDF; no depende de servicios externos.
 centered(page,displayName,fonts.script,42,350,NAVY,{x:86,width:W-172,min:17});
 centered(page,'Por haber alcanzado un desempeño académico sobresaliente durante el',fonts.italic,11.5,302,INK,{width:W});
 centered(page,'ciclo escolar '+cycle+', demostrando esfuerzo, disciplina y compromiso',fonts.italic,11.5,285,INK,{width:W});
 centered(page,'con su formación integral.',fonts.italic,11.5,268,INK,{width:W});
 centered(page,'Tu talento y dedicación son un ejemplo de que',fonts.script,18,239,NAVY,{width:W});
 centered(page,'los grandes logros comienzan con una gran actitud.',fonts.script,18,219,NAVY,{width:W});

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
