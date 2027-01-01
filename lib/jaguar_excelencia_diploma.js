import {PDFDocument,StandardFonts,rgb} from 'pdf-lib';

const NAVY=rgb(27/255,54/255,93/255),TEAL=rgb(0,128/255,128/255),GOLD=rgb(212/255,175/255,55/255),INK=rgb(.16,.20,.25),MUTED=rgb(.38,.43,.48),WHITE=rgb(1,1,1);
const clean=v=>String(v??'').replace(/\\s+/g,' ').trim();
function fit(text,font,size,max){let s=size;while(s>8&&font.widthOfTextAtSize(clean(text),s)>max)s-=.5;return s;}
export async function buildExcellenceDiploma({student,period,institution,folio,verificationUrl,qrBytes,issuedAt=new Date()}){
 const pdf=await PDFDocument.create();pdf.setTitle('Reconocimiento de Excelencia Académica · '+clean(student.nombre));pdf.setSubject('Documento verificable ITHLA');pdf.setCreator('Plataforma Jaguar · ITHLA');
 const page=pdf.addPage([792,612]),{width:W,height:H}=page.getSize();
 const reg=await pdf.embedFont(StandardFonts.Helvetica),bold=await pdf.embedFont(StandardFonts.HelveticaBold),serif=await pdf.embedFont(StandardFonts.TimesRomanBold);
 page.drawRectangle({x:0,y:0,width:W,height:H,color:WHITE});
 page.drawRectangle({x:15,y:15,width:W-30,height:H-30,borderColor:NAVY,borderWidth:2});
 page.drawRectangle({x:22,y:22,width:W-44,height:H-44,borderColor:GOLD,borderWidth:.9});
 page.drawRectangle({x:29,y:29,width:W-58,height:H-58,borderColor:TEAL,borderWidth:.5});
 page.drawRectangle({x:0,y:H-9,width:W,height:9,color:NAVY});page.drawRectangle({x:0,y:H-13,width:W,height:4,color:GOLD});
 const rank=Number(student.puesto),metal=rank===1?GOLD:rank===2?rgb(.68,.72,.76):rank===3?rgb(.70,.43,.25):TEAL;
 const school=clean(institution?.nombre_institucion||'Instituto Tecnológico e Histórico Latinoamericano');
 page.drawText('INSTITUTO TECNOLÓGICO E HISTÓRICO LATINOAMERICANO',{x:0,y:H-58,size:11,font:bold,color:NAVY,maxWidth:W,align:'center'});
 page.drawText('ITHLA  ·  SCIENTIA, HUMANITAS ET PROGRESSUM',{x:0,y:H-76,size:7.5,font:reg,color:TEAL});
 page.drawLine({start:{x:95,y:H-91},end:{x:W-95,y:H-91},color:GOLD,thickness:1.2});
 page.drawText('RECONOCIMIENTO',{x:0,y:H-137,size:12,font:bold,color:TEAL});
 page.drawText('A LA EXCELENCIA ACADÉMICA',{x:0,y:H-169,size:24,font:serif,color:NAVY});
 const subtitle=rank===1?'PRIMER LUGAR':rank===2?'SEGUNDO LUGAR':rank===3?'TERCER LUGAR':'MÉRITO ACADÉMICO';
 page.drawText(subtitle,{x:0,y:H-197,size:12,font:bold,color:metal});
 page.drawText('Se otorga el presente reconocimiento a:',{x:0,y:H-239,size:10,font:reg,color:MUTED});
 const name=clean(student.nombre).toUpperCase(),ns=fit(name,serif,25,W-150);
 page.drawText(name,{x:(W-serif.widthOfTextAtSize(name,ns))/2,y:H-282,size:ns,font:serif,color:INK});
 page.drawLine({start:{x:120,y:H-296},end:{x:W-120,y:H-296},color:GOLD,thickness:1});
 const details=[`Matrícula: ${clean(student.matricula||'—')}`,`Grado y grupo: ${clean(student.grado?student.grado+'°':'—')} · ${clean(student.grupo||'—')}`,`Turno: ${clean(student.turno||'—')}`,`Promedio del periodo: ${Number(student.promedio).toLocaleString('es-MX',{maximumFractionDigits:6})}`];
 details.forEach((v,i)=>{const size=8.7;page.drawText(v,{x:W/2+18,y:H-326-i*18,size,font:reg,color:INK});});
 page.drawText(`Por su destacado desempeño durante ${clean(period?.nombre||'el periodo académico')}, ciclo escolar ${clean(period?.ciclo_escolar||'—')}.`,{x:90,y:174,size:9,font:reg,color:INK,maxWidth:W-180});
 page.drawText('Fecha de emisión: '+issuedAt.toLocaleDateString('es-MX'),{x:90,y:145,size:8,font:reg,color:MUTED});
 page.drawLine({start:{x:90,y:93},end:{x:300,y:93},color:NAVY,thickness:.8});
 page.drawText('ARCHIVO ESCOLAR',{x:90,y:78,size:8,font:bold,color:NAVY});
 page.drawText('Autorización institucional',{x:90,y:65,size:7,font:reg,color:MUTED});
 page.drawText('FOLIO '+folio,{x:90,y:48,size:7,font:bold,color:TEAL});
 if(qrBytes){try{const qr=await pdf.embedPng(qrBytes);page.drawImage(qr,{x:W-122,y:44,width:76,height:76});page.drawText('VERIFICAR',{x:W-119,y:32,size:6.2,font:bold,color:TEAL});}catch{}}
 page.drawText('Documento verificable · '+clean(verificationUrl).slice(0,65),{x:W-390,y:49,size:5.6,font:reg,color:MUTED});
 return Buffer.from(await pdf.save()).toString('base64');
}
