import crypto from 'node:crypto';

const METHOD_PREFIX = Object.freeze({
  efectivo: 'EFCT',
  transferencia: 'TRANSF',
  deposito: 'DEPOS',
  tarjeta: 'TARJ',
  otro: 'OTRO'
});

function token(){
  return crypto.randomBytes(5).toString('hex').toUpperCase().slice(0,7);
}

/**
 * Folio interno del recibo Jaguar. La referencia bancaria real nunca se usa
 * como folio: se conserva por separado en recursos_pagos.referencia_pago.
 */
export function financePaymentFolio(method='otro',source='local'){
  const prefix=source==='aurora'?'AUBANK':(METHOD_PREFIX[String(method||'').toLowerCase()]||'OTRO');
  return `PAG-${prefix}-${token()}-${token()}`;
}
