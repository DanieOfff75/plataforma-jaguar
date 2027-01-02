/** Nombre institucional de alumnos: apellido paterno, apellido materno y nombre(s).
 * Los campos explícitos prevalecen; el campo heredado nombre_completo sigue la convención institucional
 * confirmada por Control Escolar: primero apellidos y al final nombre(s).
 */
const tidy = value => String(value ?? '').normalize('NFC').replace(/\s+/g,' ').trim();
const collator = new Intl.Collator('es-MX', {sensitivity:'base',numeric:true});
const particles = new Set(['DE','DEL','LA','LAS','LOS','SAN','SANTA','VAN','VON','DA','DAS','DOS','DI','DU']);
function takeSurname(words,start){
  let i=start;
  while(i<words.length && particles.has(words[i].toLocaleUpperCase('es-MX'))) i++;
  if(i<words.length)i++;
  return {value:words.slice(start,i).join(' '),next:i};
}
export function institutionalName(person){
  return studentRosterName(person) || '—';
}
export function studentNameParts(person){
  const s=typeof person==='string'?{nombre_completo:person}:(person||{});
  const raw=tidy(s.nombre_completo ?? s.name ?? s.nombre);
  const paternal=tidy(s.apellido_paterno ?? s.primer_apellido);
  const maternal=tidy(s.apellido_materno ?? s.segundo_apellido);
  let given=tidy(s.nombres ?? s.nombre_s ?? s.nombres_pila);
  if(paternal || maternal){
    if(!given && raw){
      const prefix=tidy(paternal+' '+maternal);
      if(prefix && raw.toLocaleUpperCase('es-MX').startsWith(prefix.toLocaleUpperCase('es-MX'))) given=tidy(raw.slice(prefix.length));
      else if(prefix && raw.toLocaleUpperCase('es-MX').endsWith(prefix.toLocaleUpperCase('es-MX'))) given=tidy(raw.slice(0,raw.length-prefix.length));
      else {
        let remaining=raw;
        for(const surname of [paternal,maternal].filter(Boolean)){
          const at=remaining.toLocaleLowerCase('es-MX').indexOf(surname.toLocaleLowerCase('es-MX'));
          if(at>=0)remaining=remaining.slice(0,at)+' '+remaining.slice(at+surname.length);
        }
        given=tidy(remaining);
      }
    }
    return [paternal,maternal,given];
  }
  if(!raw)return ['','',''];
  if(raw.includes(',')){
    const [surnameBlock,...givenParts]=raw.split(',');
    const words=tidy(surnameBlock).split(' ').filter(Boolean);
    const first=takeSurname(words,0),second=takeSurname(words,first.next);
    return [first.value,second.value,tidy(givenParts.join(' '))];
  }
  const words=raw.split(' ').filter(Boolean);
  if(words.length<2)return [raw,'',''];
  if(words.length===2)return ['',words[1],words[0]];
  const takeSurnameEnd=end=>{
    let start=end-1;
    while(start>0 && particles.has(words[start-1].toLocaleUpperCase('es-MX')))start--;
    return {value:words.slice(start,end).join(' '),start};
  };
  const maternalPart=takeSurnameEnd(words.length),paternalPart=takeSurnameEnd(maternalPart.start);
  return [paternalPart.value,maternalPart.value,words.slice(0,paternalPart.start).join(' ')];
}
function titleCasePart(value){
  return tidy(value).toLocaleLowerCase('es-MX').split(' ').filter(Boolean).map((word,index)=>
    index>0&&particles.has(word.toLocaleUpperCase('es-MX'))?word:word.charAt(0).toLocaleUpperCase('es-MX')+word.slice(1)
  ).join(' ');
}
export function studentRosterName(person){
  return studentNameParts(person).filter(Boolean).join(' ').replace(/\s+/g,' ').trim().toLocaleUpperCase('es-MX') || 'SIN NOMBRE';
}
export function compareInstitutionalStudents(a,b){
  const A=studentNameParts(a),B=studentNameParts(b);
  for(let i=0;i<3;i++){const cmp=collator.compare(A[i]||'',B[i]||'');if(cmp)return cmp;}
  return collator.compare(tidy(a?.matricula??''),tidy(b?.matricula??'')) ||
    collator.compare(tidy(a?.id??''),tidy(b?.id??''));
}
export function sortInstitutionalPeople(rows){
  return [...(Array.isArray(rows)?rows:[])].sort(compareInstitutionalStudents);
}

/** Empates comparten puesto y el siguiente puesto no deja huecos: 1, 1, 2, 3. */
export function assignDenseAcademicPlaces(rows){
  const ordered=[...(Array.isArray(rows)?rows:[])].sort((a,b)=>
    Number(b.promedio)-Number(a.promedio) ||
    compareInstitutionalStudents(
      {nombre_completo:a.nombre??a.nombre_completo,matricula:a.matricula},
      {nombre_completo:b.nombre??b.nombre_completo,matricula:b.matricula}
    )
  );
  let previous=null,place=0;
  for(const row of ordered){
    if(previous===null||Number(row.promedio)!==previous)place++;
    row.puesto=place;
    previous=Number(row.promedio);
  }
  return ordered;
}
