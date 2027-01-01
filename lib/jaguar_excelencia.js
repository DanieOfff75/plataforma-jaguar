import crypto from 'node:crypto';
import {compareInstitutionalStudents,sortInstitutionalPeople} from './institutional_names.js';

/**
 * Archivo Escolar: clasifica desde las calificaciones persistidas del periodo.
 * El grupo se reconstruye desde la relación histórica de cada calificación,
 * no desde el grupo actual del alumno.
 */
export async function buildAcademicExcellence(admin,{periodId,groupId=null,grade=null,turno=null,threshold=9}={}){
  const pid=Number(periodId);
  if(!Number.isSafeInteger(pid)||pid<1)throw Object.assign(Error('Selecciona un periodo académico válido.'),{status:400});
  const min=Number(threshold);
  if(!Number.isFinite(min)||min<0||min>10)throw Object.assign(Error('El mínimo de mención debe estar entre 0 y 10.'),{status:400});
  const {data:period,error:pe}=await admin.from('periodos_escolares').select('id,nombre,ciclo_escolar,numero_periodo,fecha_inicio,fecha_fin').eq('id',pid).maybeSingle();
  if(pe)throw pe;if(!period)throw Object.assign(Error('El periodo solicitado no existe.'),{status:404});

  const gradeRows=[];
  for(let offset=0;offset<30000;offset+=1000){
    const {data:page,error}=await admin.from('calificaciones')
      .select('id,alumno_id,grupo_materia_id,periodo_id,calificacion,calificacion_calculada,observaciones,detalle_evaluacion,grupo_materias!inner(id,grupo_id,materia_id,materias(id,nombre,clave),grupos(id,clave,grado,letra,turno))')
      .eq('periodo_id',pid).order('id',{ascending:true}).range(offset,offset+999);
    if(error)throw error;
    gradeRows.push(...(page||[]));
    if((page||[]).length<1000)break;
  }
  const studentIds=[...new Set(gradeRows.map(x=>Number(x.alumno_id)).filter(Number.isSafeInteger))];
  if(!studentIds.length)return {period,students:[],results:[],total:0,eligible:0,pending:0,threshold:min};
  const {data:students,error:se}=await admin.from('alumnos')
    .select('id,nombre_completo,matricula,grupo_id,activo,estado_escolar')
    .in('id',studentIds).limit(5000);
  if(se)throw se;
  const studentMap=new Map((students||[]).map(x=>[Number(x.id),x]));
  const groupMap=new Map();
  const studentGroups=new Map();
  for(const row of gradeRows){
    const sid=Number(row.alumno_id),g=row.grupo_materias?.grupos;
    if(!sid||!g)continue;
    groupMap.set(Number(g.id),g);
    const ids=studentGroups.get(sid)||new Map();ids.set(Number(g.id),g);studentGroups.set(sid,ids);
  }
  const historicRows=[];
  for(const sid of studentIds){
    const student=studentMap.get(sid);if(!student)continue;
    const groups=[...(studentGroups.get(sid)?.values()||[])];
    const conflict=groups.length!==1;
    const historicalGroup=groups.length===1?groups[0]:null;
    if(groupId&&!groups.some(g=>Number(g.id)===Number(groupId)))continue;
    if(grade&&!groups.some(g=>Number(g.grado)===Number(grade)))continue;
    if(turno&&!groups.some(g=>String(g.turno||'').toLowerCase()===String(turno).toLowerCase()))continue;
    historicRows.push({...student,__historicalGroup:historicalGroup,__historicalGroups:groups,__groupConflict:conflict});
  }
  if(!historicRows.length)return {period,students:[],results:[],total:0,eligible:0,pending:0,threshold:min};
  const groupIds=[...new Set(historicRows.flatMap(s=>s.__historicalGroups.map(g=>Number(g.id))).filter(Number.isSafeInteger))];
  const {data:subjects,error:me}=await admin.from('grupo_materias')
    .select('id,grupo_id,materia_id,materias(nombre,clave)').in('grupo_id',groupIds).limit(30000);
  if(me)throw me;
  const expectedByGroup=new Map();
  for(const row of subjects||[])expectedByGroup.set(Number(row.grupo_id),(expectedByGroup.get(Number(row.grupo_id))||0)+1);
  const gradesByStudent=new Map(historicRows.map(s=>[Number(s.id),[]]));
  for(const row of gradeRows){
    const sid=Number(row.alumno_id),student=historicRows.find(s=>Number(s.id)===sid);
    if(!student||student.__groupConflict)continue;
    const gm=row.grupo_materias||{};
    if(Number(gm.grupo_id)!==Number(student.__historicalGroup?.id))continue;
    const marker=String(row.observaciones||'').toUpperCase();
    if(/\b(AP|RP)\b/.test(marker))continue;
    const raw=row.calificacion_calculada??row.calificacion;
    if(raw===null||raw===undefined||raw===''||!Number.isFinite(Number(raw)))continue;
    gradesByStudent.get(sid).push({subjectId:Number(gm.materia_id),subject:gm.materias?.nombre||'Materia',value:Number(raw)});
  }
  const rows=historicRows.map(s=>{
    const marks=gradesByStudent.get(Number(s.id))||[];
    const bySubject=new Map();for(const mark of marks)bySubject.set(Number(mark.subjectId),mark);
    const uniqueMarks=[...bySubject.values()];
    const expected=s.__historicalGroup?Number(expectedByGroup.get(Number(s.__historicalGroup.id))||0):0;
    const complete=!s.__groupConflict&&expected>0&&uniqueMarks.length===expected;
    const avg=complete?uniqueMarks.reduce((sum,x)=>sum+x.value,0)/uniqueMarks.length:null;
    const group=s.__historicalGroup;
    return {
      studentId:s.id,nombre:s.nombre_completo,matricula:s.matricula,
      grupo:group?.clave||(s.__groupConflict?'Grupo histórico no conciliado':'Sin grupo histórico'),
      grado:group?.grado||null,turno:group?.turno||'',promedio:avg,
      completas:complete,materiasRegistradas:uniqueMarks.length,materiasEsperadas:expected,
      elegible:complete&&avg>=min,grupo_historico_conflictivo:!!s.__groupConflict
    };
  });
  const eligible=rows.filter(x=>x.elegible).sort((a,b)=>b.promedio-a.promedio||compareInstitutionalStudents({nombre_completo:a.nombre,matricula:a.matricula},{nombre_completo:b.nombre,matricula:b.matricula}));
  // Puesto denso: los empates comparten lugar, pero no generan saltos (1, 1, 2, 3).
  // El promedio exacto se conserva; no se redondea para decidir empates.
  let previousAverage=null,place=0;
  for(const row of eligible){
    if(previousAverage===null||row.promedio!==previousAverage)place++;
    row.puesto=place;
    previousAverage=row.promedio;
  }
  const rankMap=new Map(eligible.map(x=>[Number(x.studentId),x]));
  const results=sortInstitutionalPeople(rows.map(x=>({...x,puesto:rankMap.get(Number(x.studentId))?.puesto||null})));
  return {period,students:results,total:rows.length,eligible:eligible.length,pending:rows.filter(x=>!x.completas).length,threshold:min};
}

export function excellenceSnapshotFolio(){return 'ITHLA-EXC-'+new Date().toISOString().slice(0,10).replaceAll('-','')+'-'+crypto.randomBytes(4).toString('hex').toUpperCase();}
