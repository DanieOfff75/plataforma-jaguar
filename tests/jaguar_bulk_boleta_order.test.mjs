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
test('la lista usa el formato institucional paterno, materno y nombres',()=>{
 assert.match(ui,/function jaguarArchiveStudentNameParts/);
 assert.match(ui,/apellido paterno \+ apellido materno \+ nombre\(s\)/);
 assert.match(ui,/const maternalPart=takeSurnameEnd\(words\.length\),paternalPart=takeSurnameEnd\(maternalPart\.start\)/);
 assert.match(ui,/\.sort\(jaguarArchiveStudentCompare\)/);
});
test('Descarga Masiva presenta y ordena el titular con apellidos primero',()=>{\n assert.match(ui,/const ownerName=x\\.tipo_expediente==='alumno'\\?jaguarArchiveStudentDisplayName\\(owner\\):jaguarNombreInstitucional\\(owner\\)/);\n assert.match(ui,/const cmp=jaguarArchiveStudentCompare\\(A,B\\)/);\n});\ntest('la descarga masiva ofrece los tres grados y todos los grupos del catálogo',()=>{
 assert.match(ui,/api\('archiveDocuments'\),api\('periods'\),api\('groups'\)/);
 assert.match(ui,/filter\(g=>Number\(g\.grado\)>=1&&Number\(g\.grado\)<=3\)/);
 assert.match(ui,/\[1,2,3\]\.map\(g=>/);
 const bulkModule=ui.slice(ui.indexOf('async function jaguarArchiveBulkDownloadsModule'),ui.indexOf('function jaguarArchiveStudentNameParts'));
 assert.doesNotMatch(bulkModule,/<option value="6">6°<\/option>/);
});
test('la generación masiva procesa boletas concurrentemente y evita comprimir PDFs ya comprimidos',()=>{
 assert.match(ui,/Math\.min\(5,students\.length\)/);
 assert.match(ui,/await Promise\.all\(Array\.from\(\{length:Math\.min\(5,students\.length\)\}/);
 assert.match(ui,/compression:'STORE'/);
 assert.match(ui,/function jaguarArchiveDocumentCompare/);
 assert.match(ui,/\.sort\(jaguarArchiveDocumentCompare\)/);
 assert.match(ui,/await Promise\.all\(Array\.from\(\{length:Math\.min\(5,docs\.length\)\}/);
});

test('Excelencia ordena alfabéticamente por apellidos y muestra el nombre institucional',()=>{
 assert.match(ui,/function jaguarArchiveStudentDisplayName/);
 assert.ok(ui.includes("if(words.length===2)return ['',words[1],words[0]];"));
 assert.ok(ui.includes("function jaguarNombreInstitucional(persona)"));
 assert.ok(ui.includes("const mat=surname(),pat=words.length>1?surname():'';"));
 assert.ok(ui.includes("toLocaleUpperCase('es-MX')||'SIN NOMBRE'"));
 assert.match(ui,/window\._jaguarExcelenciaRows=\(rows\.students\|\|\[\]\)\.slice\(\)\.sort/);
 assert.match(ui,/slice\(\)\.sort\(\(a,b\)=>jaguarArchiveStudentCompare/);
 assert.match(ui,/esc\(jaguarArchiveStudentDisplayName\(\{nombre_completo:x\.nombre\}\)\)/);
 assert.match(ui,/Los empates comparten puesto y el siguiente lugar conserva la secuencia consecutiva \(1, 1, 2\)/);\n assert.doesNotMatch(ui.slice(ui.indexOf('async function jaguarExcelenciaPreview'),ui.indexOf('async function jaguarExcelenciaDiplomas')),/if\\(!!a\\.elegible!==!!b\\.elegible\\)/);
});
