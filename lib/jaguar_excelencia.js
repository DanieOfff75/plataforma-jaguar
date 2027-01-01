import crypto from 'node:crypto';

/**
 * Archivo Escolar: calcula reconocimientos exclusivamente desde calificaciones
 * persistidas del periodo solicitado. No modifica calificaciones ni expedientes.
 */
export async function buildAcademicExcellence(admin,{periodId,groupId=null,grade=null,turno=null,threshold=9}={}){
  const pid=Number(periodId);
  if(!Number.isSafeInteger(pid)||pid<1)throw Object.assign(Error('Selecciona un periodo académico válido.'),{status:400});
  const min=Number(threshold);
  if(!Number.isFinite(min)||min<0||min>10)throw Object.assign(Error('El mínimo de mención debe estar entre 0 y 10.'),{status:400});
  const {data:period,error:pe}=await admin.from('periodos_escolares').select('id,nombre,ciclo_escolar,numero_periodo,fecha_inicio,fecha_fin').eq('id',pid).maybeSingle();
  if(pe)throw pe;if(!period)throw Object.assign(Error('El periodo solicitado no existe.'),{status:404});
  let studentsQ=admin.from('alumnos').select('id,nombre_completo,matricula,grupo_id,activo,estado_escolar,grupos(id,clave,grado,letra,turno)').eq('activo',true).order('nombre_completo').limit(5000);
  if(groupId)studentsQ=studentsQ.eq('grupo_id',Number(groupId));
  const {data:students,error:se}=await studentsQ;if(se)throw se;
  const scoped=(students||[]).filter(s=>(!grade||Number(s.grupos?.grado)===Number(grade))&&(!turno||String(s.grupos?.turno||'').toLowerCase()===String(turno).toLowerCase()));
  if(!scoped.length)return {period,students:[],results:[],total:0,eligible:0,pending:0};
  const ids=scoped.map(s=>Number(s.id));
  const {data:grades,error:ge}=await admin.from('calificaciones').select('id,alumno_id,grupo_materia_id,periodo_id,calificacion,calificacion_calculada,observaciones,detalle_evaluacion,grupo_materias!inner(id,grupo_id,materia_id,materias(id,nombre,clave))').eq('periodo_id',pid).in('alumno_id',ids).limit(30000);
  if(ge)throw ge;
  const groupIds=[...new Set(scoped.map(s=>Number(s.grupo_id)).filter(Boolean))];
  const {data:subjects,error:me}=await admin.from('grupo_materias').select('id,grupo_id,materia_id,materias(nombre,clave)').in('grupo_id',groupIds).limit(10000);
  if(me)throw me;
  const byStudent=new Map(scoped.map(s=>[Number(s.id),[]]));
  for(const row of grades||[]){
    const arr=byStudent.get(Number(row.alumno_id));if(!arr)continue;
    const gm=row.grupo_materias||{};
    if(Number(gm.grupo_id)!==Number(scoped.find(s=>Number(s.id)===Number(row.alumno_id))?.grupo_id))continue;
    const marker=String(row.observaciones||'').toUpperCase();
    if(/\b(AP|RP)\b/.test(marker))continue;
    const raw=row.calificacion_calculada??row.calificacion;
    if(raw===null||raw===undefined||raw===''||!Number.isFinite(Number(raw)))continue;
    arr.push({subjectId:Number(gm.materia_id),subject:gm.materias?.nombre||'Materia',value:Number(raw)});
  }
  const expected=new Map();
  for(const s of scoped)expected.set(Number(s.id),(subjects||[]).filter(x=>Number(x.grupo_id)===Number(s.grupo_id)).length);
  const rows=scoped.map(s=>{
    const marks=byStudent.get(Number(s.id))||[];
    const bySubject=new Map();for(const mark of marks)bySubject.set(Number(mark.subjectId),mark);
    const uniqueMarks=[...bySubject.values()];
    const complete=expected.get(Number(s.id))>0&&uniqueMarks.length===expected.get(Number(s.id));
    const avg=complete?uniqueMarks.reduce((a,x)=>a+x.value,0)/uniqueMarks.length:null;
    return {studentId:s.id,nombre:s.nombre_completo,matricula:s.matricula,grupo:s.grupos?.clave||'',grado:s.grupos?.grado||null,turno:s.grupos?.turno||'',promedio:avg,completas:complete,materiasRegistradas:unique.size,materiasEsperadas:expected.get(Number(s.id))||0,elegible:complete&&avg>=min};
  });
  const eligible=rows.filter(x=>x.elegible).sort((a,b)=>b.promedio-a.promedio||String(a.nombre).localeCompare(String(b.nombre),'es'));
  let prev=null,place=0;
  for(let i=0;i<eligible.length;i++){if(prev===null||eligible[i].promedio!==prev)place=i+1;eligible[i].puesto=place;prev=eligible[i].promedio;}
  const rankMap=new Map(eligible.map(x=>[Number(x.studentId),x]));
  const results=rows.map(x=>({...x,puesto:rankMap.get(Number(x.studentId))?.puesto||null}));
  return {period,students:results,total:rows.length,eligible:eligible.length,pending:rows.filter(x=>!x.completas).length,threshold:min};
}

export function excellenceSnapshotFolio(){return 'ITHLA-EXC-'+new Date().toISOString().slice(0,10).replaceAll('-','')+'-'+crypto.randomBytes(4).toString('hex').toUpperCase();}
