import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveAuroraBankOrigin} from '../lib/aurora-origin.js';

test('Aurora origin defaults to production and strips trailing slashes',()=>{
 assert.equal(resolveAuroraBankOrigin(''),'https://banco-aurora.vercel.app');
 assert.equal(resolveAuroraBankOrigin('https://aurora-preview.vercel.app///'),'https://aurora-preview.vercel.app');
});
test('Aurora origin requires an HTTPS origin without path, credentials or query',()=>{
 for(const value of ['http://banco-aurora.vercel.app','https://user:pass@banco-aurora.vercel.app','https://banco-aurora.vercel.app/path','https://banco-aurora.vercel.app?x=1','not-a-url'])
  assert.throws(()=>resolveAuroraBankOrigin(value),/dirección segura/);
});
