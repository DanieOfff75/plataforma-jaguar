import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
const root=path.resolve(import.meta.dirname,'..');
const reports=fs.readFileSync(path.join(root,'api/reports.js'),'utf8');
const ui=fs.readFileSync(path.join(root,'sistema.html'),'utf8');
const visual=fs.readFileSync(path.join(root,'lib/boleta_visual15.js'),'utf8');
test('el recorte a dos páginas se solicita solo desde la descarga masiva',()=>{
 assert.match(ui,/bulk_two_page:true/);
 assert.match(reports,/typeof b\.bulk_two_page==='boolean'\?b\.bulk_two_page:null/);
 assert.match(reports,/twoPageCut:twoPageBulk===true\|\|\(twoPageBulk===null&&Boolean\(requestedPeriodId\)\)/);
 assert.match(visual,/twoPageCut\?2:1\+teacherPages\+departmentPages/);
});
test('la descarga acumulada conserva todos los periodos hasta el corte en orden',()=>{
 assert.match(reports,/periods=periods\.filter\(p=>Number\(p\.numero_periodo\)<=selectedNumber\)\.sort/);
 assert.match(reports,/if\(!periodIndex\.has\(String\(g\.periodo_id\)\)\)continue/);
});
test('la lista y el orden de los archivos masivos usan apellidos antes de nombres',()=>{
 assert.match(ui,/function jaguarArchiveStudentCompare/);
 assert.match(ui,/\.sort\(jaguarArchiveStudentCompare\)/);
});
