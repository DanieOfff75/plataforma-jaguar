import {PDFDocument,StandardFonts,rgb} from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import {readFile} from 'node:fs/promises';
import {studentRosterName} from './institutional_names.js';

// Plantilla oficial ITHLA. Las coordenadas están en píxeles del diseño (1536 x 1024).
const W=792,H=612,S=W/1536,OY=(H-1024*S)/2;
const X=px=>px*S, Y=py=>OY+(1024-py)*S;
const NAVY=rgb(11/255,33/255,70/255),PAPER=rgb(238/255,236/255,230/255);

const clean=v=>String(v??'').normalize('NFC').replace(/[^\x20-\xFF“”‘’–—]/g,'').replace(/\s+/g,' ').trim();
const titleCase=v=>clean(v).toLocaleLowerCase('es-MX').split(' ')
 .map((w,i)=>i&&/^(de|del|la|las|los|y)$/.test(w)?w:w.replace(/(^|-)(\p{L})/gu,(m,a,b)=>a+b.toLocaleUpperCase('es-MX'))).join(' ');

function diplomaStudentName(student){
 const structured=student?.apellido_paterno||student?.apellido_materno||student?.nombres||student?.nombre_s||student?.nombres_pila;
 if(structured)return titleCase(studentRosterName(student));
 const words=clean(student?.nombre_completo??student?.name??student?.nombre).split(' ').filter(Boolean);
 // En registros heredados de dos componentes, el campo suele venir como NOMBRE APELLIDO.
 if(words.length===2)return titleCase(words[1]+' '+words[0]);
 return titleCase(studentRosterName(student));
}
function placeLabel(rank){
 const n=Number(rank)||0;
 return n===1?'PRIMER LUGAR':n===2?'SEGUNDO LUGAR':n===3?'TERCER LUGAR':n>3?n+'° LUGAR':'MÉRITO ACADÉMICO';
}
// size y max van en píxeles del diseño.
function text(page,value,font,size,px,py,{max=900,align='center',color=NAVY}={}){
 const t=clean(value);let s=size*S;
 while(s>4&&font.widthOfTextAtSize(t,s)>max*S)s-=.2;
 const w=font.widthOfTextAtSize(t,s);
 page.drawText(t,{x:X(px)-(align==='center'?w/2:align==='right'?w:0),y:Y(py),size:s,font,color});
}
function wrap(value,font,size,max){
 const lines=[''];
 for(const word of clean(value).split(' ')){
  const last=lines[lines.length-1],next=(last+' '+word).trim();
  if(last&&font.widthOfTextAtSize(next,size*S)>max*S)lines.push(word);else lines[lines.length-1]=next;
 }
 return lines;
}
async function image(pdf,page,bytes,px,py,pw,ph){
 const png=bytes[0]===0x89;
 const img=png?await pdf.embedPng(bytes):await pdf.embedJpg(bytes);
 page.drawImage(img,{x:X(px),y:Y(py+ph),width:X(pw),height:X(ph)});
 return img;
}

export async function buildExcellenceDiploma({student,period,institution,folio,verificationUrl,qrBytes,issuedAt=new Date()}){
 const pdf=await PDFDocument.create();
 const name=diplomaStudentName(student);
 pdf.setTitle('Diploma de Honor · '+name);
 pdf.setSubject('Reconocimiento institucional verificable · ITHLA');
 pdf.setAuthor('Instituto Tecnológico e Histórico Latinoamericano');
 pdf.setCreator('Plataforma Jaguar · Archivo Escolar');
 pdf.registerFontkit(fontkit);
 const regular=await pdf.embedFont(StandardFonts.TimesRoman);
 const bold=await pdf.embedFont(StandardFonts.TimesRomanBold);
 const italic=await pdf.embedFont(StandardFonts.TimesRomanItalic);
 // Pinyon Script es la cursiva de la plantilla; Parisienne queda de respaldo.
 let scriptBytes,subset=false;
 try{scriptBytes=await readFile(new URL('../assets/fonts/PinyonScript-Regular.ttf',import.meta.url));}
 catch{scriptBytes=await readFile(new URL('../assets/fonts/Parisienne-Regular.ttf',import.meta.url));subset=true;}
 const script=await pdf.embedFont(scriptBytes,{subset});
 const page=pdf.addPage([W,H]);
 page.drawRectangle({x:0,y:0,width:W,height:H,color:PAPER});
 await image(pdf,page,await readFile(new URL('../assets/diploma/base.jpg',import.meta.url)),0,0,1536,1024);

 // Datos de la institución (tabla institucion_config)
 const school=clean(institution?.nombre_institucion||'Instituto Tecnológico e Histórico Latinoamericano').toLocaleUpperCase('es-MX');
 const title=wrap(school,bold,25,640);
 title.slice(0,2).forEach((line,i)=>text(page,line,bold,25,768,title.length>1?90+i*27:104,{max:640}));
 const cct=clean(institution?.cct||'15USU0128X');
 const rvoe=clean(institution?.clave_rvoe||'SEP-2024-0482').replace(/^RVOE\s*/i,'');
 text(page,'CCT '+cct+'    |    RVOE '+rvoe,bold,19,768,148,{max:640});
 text(page,'“'+clean(institution?.lema||'Scientia, Humanitas et Progressum')+'”',italic,23,766,174,{max:600});

 // Escudo y frase opcionales: si no llegan, se conserva el diseño original.
 if(institution?.escudo_bytes){
  await image(pdf,page,await readFile(new URL('../assets/diploma/sin_escudo.jpg',import.meta.url)),132,70,228,224);
  const b=institution.escudo_bytes;
  const img=b[0]===0x89?await pdf.embedPng(b):await pdf.embedJpg(b);
  const k=Math.min(206/img.width,212/img.height),w=img.width*k,h=img.height*k;
  page.drawImage(img,{x:X(247-w/2),y:Y(182+h/2),width:X(w),height:X(h)});
 }
 if(institution?.frase_diploma){
  await image(pdf,page,await readFile(new URL('../assets/diploma/sin_frase.jpg',import.meta.url)),490,612,555,78);
  wrap(institution.frase_diploma,script,30,540).slice(0,2).forEach((l,i)=>text(page,l,script,30,766,639+i*29,{max:540}));
 }

 text(page,name,script,124,770,455,{max:950});
 const grade=student?.grado?clean(student.grado).replace(/\D/g,'')+'° grado':'';
 // En Jaguar, grupo puede llegar como clave compuesta (1F, 1°1F, etc.).
 // El diploma debe mostrar únicamente la letra del grupo: A, B, C, D, E o F.
 const rawGroup=clean(student?.grupo).toLocaleUpperCase('es-MX');
 const groupMatch=rawGroup.match(/[A-F]\s*$/);
 const group=groupMatch?groupMatch[0].trim():rawGroup.replace(/^.*?([A-F])$/,'$1');
 const gradeGroup=[grade,group?`grupo ${group}`:''].filter(Boolean).join(', ');
 const periodNumber=Number(period?.numero_periodo);
 const periodName=clean(period?.nombre);
 const periodDescription=Number.isInteger(periodNumber)&&periodNumber>0
  ? 'periodo '+periodNumber+(periodName?' ('+periodName+')':'')
  : periodName||'periodo académico';
 const body=(gradeGroup?'de '+gradeGroup+', por':'Por')+' haber alcanzado un desempeño académico sobresaliente durante el '
  +periodDescription+' del ciclo escolar '+clean(period?.ciclo_escolar)+', demostrando esfuerzo, disciplina y compromiso con su formación integral.';
 wrap(body,regular,23,730).forEach((line,i)=>text(page,line,regular,23,766,544+i*26,{max:740}));

 text(page,placeLabel(student?.puesto),bold,25,772,729,{max:250});
 const average=Number(student?.promedio);
 text(page,'PROMEDIO: '+(Number.isFinite(average)?average.toLocaleString('es-MX',{maximumFractionDigits:2}):'—'),bold,20,768,756);

 const signatures=[
  ['DIRECCIÓN ESCOLAR','ITHLA',349],
  ['COORDINACIÓN ACADÉMICA','ITHLA',768],
  ['ASESOR DEL GRUPO',clean(student?.asesor)||(group?'Grupo '+group:'ITHLA'),1184]
 ];
 for(const [label,sub,cx] of signatures){
  page.drawLine({start:{x:X(cx-160),y:Y(866)},end:{x:X(cx+160),y:Y(866)},thickness:.8,color:NAVY});
  text(page,label,bold,17,cx,887,{max:320});
  text(page,sub,regular,15,cx,905,{max:320});
 }

 const issued=new Date(issuedAt);
 text(page,'Folio: '+clean(folio),regular,16,145,948,{align:'left',max:340});
 if(!Number.isNaN(issued.getTime()))text(page,'Emisión: '+issued.toLocaleDateString('es-MX'),regular,13,145,966,{align:'left'});
 if(qrBytes){
  // Sin try: un diploma sin su QR de validación no debe emitirse en silencio.
  // Lado derecho, debajo de la medalla.
  page.drawRectangle({x:X(1334),y:Y(636),width:X(100),height:X(100),color:rgb(1,1,1)});
  await image(pdf,page,qrBytes,1338,540,92,92);
  text(page,'Verifica la autenticidad',regular,14,1384,656,{max:170});
  text(page,'de este documento',regular,14,1384,673,{max:170});
 }else if(verificationUrl){
  text(page,verificationUrl,regular,12,1320,966,{align:'right',max:280});
 }
 return Buffer.from(await pdf.save()).toString('base64');
}
