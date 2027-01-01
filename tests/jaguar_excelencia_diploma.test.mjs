import test from 'node:test';
import assert from 'node:assert/strict';
import {PDFDocument} from 'pdf-lib';
import {buildExcellenceDiploma} from '../lib/jaguar_excelencia_diploma.js';

const base={
 student:{nombre:'ALEJANDRO ZAMORA',matricula:'ITH-2026-001',grado:3,grupo:'A',turno:'Matutino',promedio:9.75,puesto:1},
 period:{nombre:'Tercer periodo',ciclo_escolar:'2026-2027'},
 institution:{nombre_institucion:'Instituto Tecnológico e Histórico Latinoamericano'},
 folio:'ITHLA-EXC-20261231-ABCD1234',
 verificationUrl:'https://ithla.edu.mx/verificar/ABCD1234'
};
for(const puesto of [1,2,3,4]){
 test('diploma institucional: PDF horizontal válido para puesto '+puesto,async()=>{
  const pdfBase64=await buildExcellenceDiploma({...base,student:{...base.student,puesto}});
  const bytes=Buffer.from(pdfBase64,'base64');
  assert.ok(bytes.length>1500,'El PDF no debe estar vacío ni ser una hoja mínima');
  const pdf=await PDFDocument.load(bytes);
  assert.equal(pdf.getPageCount(),1);
  const page=pdf.getPage(0);
  assert.equal(Math.round(page.getWidth()),792);
  assert.equal(Math.round(page.getHeight()),612);
  assert.equal(pdf.getTitle(),'Distinción de Excelencia Académica · ZAMORA ALEJANDRO');
 });
}

test('diploma conserva el orden institucional con apellidos y nombres explícitos',async()=>{
 const pdfBase64=await buildExcellenceDiploma({...base,student:{...base.student,nombre:'ALEJANDRO ZAMORA',apellido_paterno:'ZAMORA',apellido_materno:'',nombres:'ALEJANDRO'}});
 const pdf=await PDFDocument.load(Buffer.from(pdfBase64,'base64'));
 assert.equal(pdf.getTitle(),'Distinción de Excelencia Académica · ZAMORA ALEJANDRO');
});

test('diploma reemplaza símbolos fuera de WinAnsi y no cancela la emisión',async()=>{
 const pdfBase64=await buildExcellenceDiploma({
  ...base,
  student:{...base.student,nombre:'GUTIERREZ JUAREZ ✦ JUANA'},
  folio:'CAPGOE-H36FVLE6'
 });
 const pdf=await PDFDocument.load(Buffer.from(pdfBase64,'base64'));
 assert.equal(pdf.getPageCount(),1);
});
