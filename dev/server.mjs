// Servidor local para probar la app sin AWS:  node dev/server.mjs  ->  http://localhost:8080
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHandler } from './harness.mjs';

const PORT = Number(process.env.PORT || 8080);
const ADMIN_KEY = process.env.ADMIN_KEY || 'clave-local';
const root = fileURLToPath(new URL('../frontend/', import.meta.url));
const { handler } = createHandler({ adminKey: ADMIN_KEY });
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript' };

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname.startsWith('/api/')) {
    let body = '';
    for await (const c of req) body += c;
    const headers = Object.fromEntries(Object.entries(req.headers).map(([k, v]) => [k.toLowerCase(), String(v)]));
    const out = await handler({ routeKey: `${req.method} ${url.pathname}`, headers, body, isBase64Encoded: false });
    res.writeHead(out.statusCode, out.headers).end(out.body);
    return;
  }
  const file = normalize(join(root, url.pathname === '/' ? 'index.html' : url.pathname));
  if (!file.startsWith(root)) return res.writeHead(403).end();
  try {
    res.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream' }).end(await readFile(file));
  } catch { res.writeHead(404).end('No encontrado'); }
}).listen(PORT, () => console.log(`App local en http://localhost:${PORT}  (sorteo: /sorteo.html, clave: ${ADMIN_KEY})`));
