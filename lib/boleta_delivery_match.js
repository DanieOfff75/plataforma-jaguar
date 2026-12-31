/** Resolución única de la boleta vigente para una jornada de entrega. */
export function findCurrentDeliveryBoleta(documents, studentId, cycle, periodId, cycleStart = 0) {
  const expectedStudent = Number(studentId);
  const expectedPeriod = Number(periodId);
  const start = Number(cycleStart) || 0;
  return (Array.isArray(documents) ? documents : []).find((doc) => {
    if (Number(doc?.alumno_id) !== expectedStudent) return false;
    const payload = doc?.datos_publicos || {};
    const periodIds = (Array.isArray(payload.periodos) ? payload.periodos : [])
      .map((period) => Number(period?.id)).filter(Number.isFinite);
    const emittedAt = new Date(doc?.fecha_emision || 0).getTime();
    const legacyCycle = !payload.ciclo_escolar && start > 0 && Number.isFinite(emittedAt) && emittedAt >= start;
    const cycleMatches = payload.ciclo_escolar === cycle || legacyCycle;
    const periodMatches = periodIds.includes(expectedPeriod) || legacyCycle;
    return cycleMatches && periodMatches;
  });
}
