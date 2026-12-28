import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

export default function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return res.status(405).end('Method not allowed');
  }
  try {
    const entry = require.resolve('@supabase/supabase-js');
    const packageRoot = path.resolve(path.dirname(entry), '..');
    const sdkPath = path.join(packageRoot, 'dist', 'umd', 'supabase.js');
    const sdk = fs.readFileSync(sdkPath, 'utf8');
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (req.method === 'HEAD') return res.status(200).end();
    return res.status(200).send(sdk);
  } catch (error) {
    console.error('Unable to serve bundled Supabase browser SDK', error);
    return res.status(503).json({ ok: false, error: 'El módulo local de autenticación no está disponible.' });
  }
}
