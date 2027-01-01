import test from 'node:test';
import assert from 'node:assert/strict';
import {studentNameParts,studentRosterName,sortInstitutionalPeople,assignDenseAcademicPlaces} from '../lib/institutional_names.js';

test('interpreta el nombre completo con apellido paterno, materno y nombres',()=>{
  assert.deepEqual(studentNameParts({nombre_completo:'GUTIERREZ JUAREZ JUANA'}),['GUTIERREZ','JUAREZ','JUANA']);
  assert.equal(studentRosterName({nombre_completo:'GUTIERREZ JUAREZ JUANA'}),'Gutierrez Juarez Juana');
});
test('prioriza apellidos estructurados y conserva los nombres',()=>{
  const person={apellido_paterno:'Gutiérrez',apellido_materno:'Juárez',nombres:'Juana',nombre_completo:'Juana Gutiérrez Juárez'};
  assert.deepEqual(studentNameParts(person),['Gutiérrez','Juárez','Juana']);
  assert.equal(studentRosterName(person),'Gutiérrez Juárez Juana');
});
test('ordena padrones por paterno, materno y nombres, no por el primer nombre',()=>{
  const rows=[
    {nombre_completo:'ZAMORA LOPEZ ALEJANDRO'},
    {nombre_completo:'GUTIERREZ JUAREZ JUANA'},
    {nombre_completo:'GUTIERREZ JUAREZ ALEJANDRA'},
    {nombre_completo:'GUTIERREZ PEREZ ANA'}
  ];
  assert.deepEqual(sortInstitutionalPeople(rows).map(studentRosterName),[
    'Gutierrez Juarez Alejandra',
    'Gutierrez Juarez Juana',
    'Gutierrez Perez Ana',
    'Zamora Lopez Alejandro'
  ]);
});
test('los empates comparten puesto sin saltar lugares posteriores',()=>{
  const rows=[
    {nombre:'ZAMORA LOPEZ ZOE',promedio:10},
    {nombre:'GUTIERREZ JUAREZ ANA',promedio:10},
    {nombre:'PEREZ RUIZ LUIS',promedio:9.5},
    {nombre:'GARCIA DIAZ LUZ',promedio:9.5},
    {nombre:'LOPEZ MORA MARIA',promedio:9.2},
    {nombre:'SANCHEZ REYES JOSE',promedio:9.1}
  ];
  const ranked=assignDenseAcademicPlaces(rows);
  assert.deepEqual(ranked.map(x=>x.puesto),[1,1,2,2,3,4]);
  assert.deepEqual(ranked.slice(0,2).map(x=>x.nombre),['GUTIERREZ JUAREZ ANA','ZAMORA LOPEZ ZOE']);
});

test('reconoce apellidos compuestos con partículas sin mezclar ambos apellidos',()=>{
  assert.deepEqual(studentNameParts({nombre_completo:'DE LA CRUZ DEL RIO JUAN'}),['DE LA CRUZ','DEL RIO','JUAN']);
  assert.equal(studentRosterName({nombre_completo:'DE LA CRUZ DEL RIO JUAN'}),'De la Cruz Del Rio Juan');
});
