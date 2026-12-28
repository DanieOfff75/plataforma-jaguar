import test from 'node:test';
import assert from 'node:assert/strict';
import { deliveryWindow } from '../routes/boleta-entregas.js';

const base = {
  estado: 'abierta',
  fecha_inicio: '2026-12-28',
  fecha_fin: '2026-12-28',
  hora_inicio: '09:00:00',
  hora_fin: '15:00:00',
  zona_horaria: 'America/Mexico_City'
};

test('jornada programada antes de la fecha', () => {
  const result = deliveryWindow({...base, fecha_inicio:'2026-12-29'}, new Date('2026-12-28T18:00:00.000Z'));
  assert.equal(result.allowed, false);
  assert.equal(result.state, 'programada');
});

test('jornada no permite registrar antes de la hora de apertura', () => {
  const result = deliveryWindow(base, new Date('2026-12-28T14:59:00.000Z'));
  assert.equal(result.allowed, false);
  assert.equal(result.state, 'programada');
});

test('jornada permite registrar dentro del horario de Ciudad de México', () => {
  const result = deliveryWindow(base, new Date('2026-12-28T16:00:00.000Z'));
  assert.equal(result.allowed, true);
  assert.equal(result.state, 'abierta');
  assert.equal(result.date, '2026-12-28');
  assert.equal(result.time, '10:00');
});

test('jornada bloquea registros a partir de la hora de cierre', () => {
  const result = deliveryWindow(base, new Date('2026-12-28T21:00:00.000Z'));
  assert.equal(result.allowed, false);
  assert.equal(result.state, 'fuera_horario');
});

test('jornada cerrada manualmente nunca permite registrar', () => {
  const result = deliveryWindow({...base, estado:'cerrada'}, new Date('2026-12-28T16:00:00.000Z'));
  assert.equal(result.allowed, false);
  assert.equal(result.state, 'cerrada');
});

test('jornada vencida por fecha bloquea registros', () => {
  const result = deliveryWindow({...base, fecha_fin:'2026-12-27'}, new Date('2026-12-28T16:00:00.000Z'));
  assert.equal(result.allowed, false);
  assert.equal(result.state, 'vencida');
});
