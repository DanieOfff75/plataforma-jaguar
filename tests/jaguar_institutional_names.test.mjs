import test from 'node:test';
import assert from 'node:assert/strict';
import {studentNameParts,studentRosterName,institutionalName,sortInstitutionalPeople,assignDenseAcademicPlaces} from '../lib/institutional_names.js';

test('convierte nombres convencionales a apellidos primero y nombres al final',()=>{
  assert.deepEqual(studentNameParts({nombre_completo:'ANA CAMPOS ALVARADO'}),['CAMPOS','ALVARADO','ANA']);
  assert.equal(studentRosterName({nombre_completo:'ANA CAMPOS ALVARADO'}),'CAMPOS ALVARADO ANA');
  assert.deepEqual(studentNameParts({nombre_completo:'ALEJANDRA ZAMORA'}),['','ZAMORA','ALEJANDRA']);
  assert.equal(studentRosterName({nombre_completo:'ALEJANDRA ZAMORA'}),'ZAMORA ALEJANDRA');
  assert.equal(studentRosterName({nombre_completo:'JUANA GUTIERREZ JUAREZ'}),'GUTIERREZ JUAREZ JUANA');
  assert.equal(institutionalName('Ana Campos Alvarado'),'CAMPOS ALVARADO ANA');
});
test('prioriza apellidos estructurados y conserva los nombres',()=>{
  const person={apellido_paterno:'Gutiérrez',apellido_materno:'Juárez',nombres:'Juana',nombre_completo:'Juana Gutiérrez Juárez'};
  assert.deepEqual(studentNameParts(person),['Gutiérrez','Juárez','Juana']);
  assert.equal(studentRosterName(person),'GUTIÉRREZ JUÁREZ JUANA');
});
test('ordena padrones por paterno, materno y nombres, no por el primer nombre',()=>{
  const rows=[
    {nombre_completo:'ALEJANDRO ZAMORA LOPEZ'},
    {nombre_completo:'JUANA GUTIERREZ JUAREZ'},
    {nombre_completo:'ALEJANDRA GUTIERREZ JUAREZ'},
    {nombre_completo:'ANA GUTIERREZ PEREZ'},
    {nombre_completo:'LUZ ÑANDO PEREZ'}
  ];
  assert.deepEqual(sortInstitutionalPeople(rows).map(studentRosterName),[
    'GUTIERREZ JUAREZ ALEJANDRA',
    'GUTIERREZ JUAREZ JUANA',
    'GUTIERREZ PEREZ ANA',
    'ÑANDO PEREZ LUZ',
    'ZAMORA LOPEZ ALEJANDRO'
  ]);
});
test('interpreta apellido primero cuando el registro ya viene separado por coma',()=>{
  assert.deepEqual(studentNameParts({nombre_completo:'CAMPOS ALVARADO, ANA SOFIA'}),['CAMPOS','ALVARADO','ANA SOFIA']);
  assert.equal(studentRosterName({nombre_completo:'CAMPOS ALVARADO, Ana Sofía'}),'CAMPOS ALVARADO ANA SOFÍA');
});
test('los empates comparten puesto sin saltar lugares posteriores',()=>{
  const rows=[
    {nombre:'ZOE ZAMORA LOPEZ',promedio:10},
    {nombre:'ANA GUTIERREZ JUAREZ',promedio:10},
    {nombre:'LUIS PEREZ RUIZ',promedio:9.5},
    {nombre:'LUZ GARCIA DIAZ',promedio:9.5},
    {nombre:'MARIA LOPEZ MORA',promedio:9.2},
    {nombre:'JOSE SANCHEZ REYES',promedio:9.1}
  ];
  const ranked=assignDenseAcademicPlaces(rows);
  assert.deepEqual(ranked.map(x=>x.puesto),[1,1,2,2,3,4]);
  assert.deepEqual(ranked.slice(0,2).map(x=>x.nombre),['ANA GUTIERREZ JUAREZ','ZOE ZAMORA LOPEZ']);
});
test('reconoce apellidos compuestos con partículas en registros apellido primero',()=>{
  assert.deepEqual(studentNameParts({nombre_completo:'DE LA CRUZ DEL RIO, JUAN CARLOS'}),['DE LA CRUZ','DEL RIO','JUAN CARLOS']);
  assert.equal(studentRosterName({nombre_completo:'DE LA CRUZ DEL RIO, JUAN CARLOS'}),'DE LA CRUZ DEL RIO JUAN CARLOS');
});
