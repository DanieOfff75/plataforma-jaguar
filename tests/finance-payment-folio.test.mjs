import assert from 'node:assert/strict';
import {financePaymentFolio} from '../lib/finance-folios.js';

for(const [method,prefix] of Object.entries({efectivo:'EFCT',transferencia:'TRANSF',deposito:'DEPOS',tarjeta:'TARJ',otro:'OTRO'})){
  const folio=financePaymentFolio(method);
  assert.match(folio,new RegExp('^PAG-'+prefix+'-[A-F0-9]{7}-[A-F0-9]{7}$'));
  assert.ok(folio.length<=30);
}
const aurora=financePaymentFolio('tarjeta','aurora');
assert.match(aurora,/^PAG-AUBANK-[A-F0-9]{7}-[A-F0-9]{7}$/);
assert.notEqual(aurora,'AU-059C948F30B44B9CBA25749B936096CB');
console.log('OK: folios Jaguar independientes de referencias bancarias y prefijados por método.');
