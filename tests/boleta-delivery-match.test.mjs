import test from 'node:test';
import assert from 'node:assert/strict';
import {findCurrentDeliveryBoleta} from '../lib/boleta_delivery_match.js';

const docs=[
 {id:10,alumno_id:7,folio:'BOL-ANTERIOR',fecha_emision:'2026-09-01T12:00:00Z',datos_publicos:{ciclo_escolar:'2026-2027',periodos:[{id:20}]}},
 {id:11,alumno_id:7,folio:'BOL-ACTUAL',fecha_emision:'2026-08-20T12:00:00Z',datos_publicos:{ciclo_escolar:'2026-2027',periodos:[{id:21}]}},
 {id:12,alumno_id:8,folio:'OTRO-ALUMNO',fecha_emision:'2026-10-01T12:00:00Z',datos_publicos:{ciclo_escolar:'2026-2027',periodos:[{id:21}]}},
 {id:13,alumno_id:7,folio:'BOL-OTRO-CICLO',fecha_emision:'2026-10-02T12:00:00Z',datos_publicos:{ciclo_escolar:'2025-2026',periodos:[{id:21}]}},
];

test('la boleta visible para registrar entrega es la misma que resuelve la confirmación',()=>{
 const found=findCurrentDeliveryBoleta(docs,7,'2026-2027',21,0);
 assert.equal(found?.folio,'BOL-ACTUAL');
});

test('no descarta la boleta actual por tener fecha anterior a la boleta anterior',()=>{
 const found=findCurrentDeliveryBoleta(docs,7,'2026-2027',21,0);
 assert.equal(found?.id,11);
});

test('no acepta documentos de otro alumno, ciclo o periodo',()=>{
 assert.equal(findCurrentDeliveryBoleta(docs,7,'2026-2027',99,0),undefined);
 assert.equal(findCurrentDeliveryBoleta(docs,7,'2025-2026',21,0),undefined);
 assert.equal(findCurrentDeliveryBoleta(docs,9,'2026-2027',21,0),undefined);
});

test('conserva compatibilidad con boletas históricas sin ciclo ni periodo explícitos',()=>{
 const legacy={id:20,alumno_id:7,folio:'BOL-LEGACY',fecha_emision:'2026-08-15T12:00:00Z',datos_publicos:{}};
 const found=findCurrentDeliveryBoleta([legacy],7,'2026-2027',21,Date.parse('2026-08-01T00:00:00Z'));
 assert.equal(found?.folio,'BOL-LEGACY');
});
