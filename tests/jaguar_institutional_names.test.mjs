import test from 'node:test';
import assert from 'node:assert/strict';
import {studentNameParts,studentRosterName,sortInstitutionalPeople,assignDenseAcademicPlaces} from '../lib/institutional_names.js';

test('convierte nombre(s) + apellidos al formato institucional en MAYÚSCULAS',()=>{
  assert.deepEqual(studentNameParts({nombre_completo:'JUANA GUTIERREZ JUAREZ'}),['GUTIERREZ','JUAREZ','JUANA']);
  assert.equal(studentRosterName({nombre_completo:'Juana Gutierrez Juarez'}),'GUTIERREZ JUAREZ JUANA');
});
test('dos palabras: mueve el apellido paterno al inicio sin inventar apellido materno',()=>{
  assert.deepEqual(studentNameParts({nombre_completo:'Alejandra Zamora'}),['Zamora','','Alejandra']);
  assert.equal(studentRosterName({nombre_completo:'Alejandra Zamora'}),'ZAMORA ALEJANDRA');
});
test('prioriza apellidos estructurados y conserva los nombres originales',()=>{
  const person={apellido_paterno:'Gutiérrez',apellido_materno:'Juárez',nombres:'Juana',nombre_completo:'Juana Gutiérrez Juárez'};
  assert.deepEqual(studentNameParts(person),['Gutiérrez','Juárez','Juana']);
  assert.equal(studentRosterName(person),'GUTIÉRREZ JUÁREZ JUANA');
});
test('ordena por apellido paterno, materno y nombres, no por nombre de pila',()=>{
  const rows=[
    {nombre_completo:'Alejandro Lopez Zamora'},
    {nombre_completo:'Juana Gutierrez Juarez'},
    {nombre_completo:'Alejandra Gutierrez Juarez'},
    {nombre_completo:'Ana Gutierrez Perez'},
    {nombre_completo:'Alejandra Zamora'}
  ];
  assert.deepEqual(sortInstitutionalPeople(rows).map(studentRosterName),[
    'GUTIERREZ JUAREZ ALEJANDRA',
    'GUTIERREZ JUAREZ JUANA',
    'GUTIERREZ PEREZ ANA',
    'LOPEZ ZAMORA ALEJANDRO',
    'ZAMORA ALEJANDRA'
  ]);
});
test('el abecedario español coloca Ñ después de N',()=>{
  const rows=[{nombre_completo:'Ana OCHOA RUIZ'},{nombre_completo:'Ana NUNEZ RUIZ'},{nombre_completo:'Ana ÑANDU RUIZ'}];
  assert.deepEqual(sortInstitutionalPeople(rows).map(studentRosterName),[
    'NUNEZ RUIZ ANA','ÑANDU RUIZ ANA','OCHOA RUIZ ANA'
  ]);
});
test('los empates comparten puesto sin saltar lugares posteriores',()=>{
  const rows=[
    {nombre:'Zoe Zamora Lopez',promedio:10},
    {nombre:'Ana Gutierrez Juarez',promedio:10},
    {nombre:'Luis Perez Ruiz',promedio:9.5},
    {nombre:'Luz Garcia Diaz',promedio:9.5},
    {nombre:'Maria Lopez Mora',promedio:9.2},
    {nombre:'Jose Sanchez Reyes',promedio:9.1}
  ];
  const ranked=assignDenseAcademicPlaces(rows);
  assert.deepEqual(ranked.map(x=>x.puesto),[1,1,2,2,3,4]);
  assert.deepEqual(ranked.slice(0,2).map(x=>x.nombre),['Ana Gutierrez Juarez','Zoe Zamora Lopez']);
});
test('reconoce apellidos compuestos al final del nombre sin mezclar ambos apellidos',()=>{
  assert.deepEqual(studentNameParts({nombre_completo:'Juan De La Cruz Del Rio'}),['De La Cruz','Del Rio','Juan']);
  assert.equal(studentRosterName({nombre_completo:'Juan De La Cruz Del Rio'}),'DE LA CRUZ DEL RIO JUAN');
});
