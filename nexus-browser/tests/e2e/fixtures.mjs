// Servidores locales para las pruebas E2E: HTTP, HTTPS con certificado autofirmado y un
// proveedor de IA simulado compatible con la API de OpenAI (streaming SSE).
import http from 'node:http';
import https from 'node:https';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

function makePdf(text) {
  // PDF mínimo válido con una línea de texto (tabla xref calculada).
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    null,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Title (Documento NEXUS) >>',
  ];
  const stream = `BT /F1 18 Tf 72 720 Td (${text}) Tj ET`;
  objs[3] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  let out = '%PDF-1.4\n';
  const offsets = [];
  objs.forEach((o, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info 6 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

const page = (title, body, head = '') => `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${title}</title>${head}</head><body>${body}</body></html>`;

export async function startFixtures() {
  const aiRequests = [];
  const handler = (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const send = (status, type, body, headers = {}) => {
      res.writeHead(status, { 'content-type': type, ...headers });
      res.end(body);
    };
    switch (url.pathname) {
      case '/':
      case '/index.html':
        return send(200, 'text/html; charset=utf-8', page('Página de prueba NEXUS',
          `<main><h1>Bienvenido a la prueba</h1><p id="p">El navegador NEXUS carga páginas reales. Palabra clave: zanahoria. Otra zanahoria aquí.</p>
           <a id="lnk" href="/second.html">Segunda página</a>
           <script src="https://doubleclick.net/ads/tracker.js"></script>
           <img src="https://www.google-analytics.com/collect?v=1" alt="">
           <div class="adsbygoogle" id="ad">anuncio</div></main>`,
          ), { 'x-content-type-options': 'nosniff', 'set-cookie': 'session=abc123; Path=/; HttpOnly' });
      case '/second.html':
        return send(200, 'text/html; charset=utf-8', page('Segunda página', '<h1>Segunda</h1>'));
      case '/slow.html':
        setTimeout(() => send(200, 'text/html; charset=utf-8', page('Lenta', '<p>lenta</p>')), 400);
        return;
      case '/login.html':
        return send(200, 'text/html; charset=utf-8', page('Login', `<form id="f" action="/logged.html" method="post">
          <input name="user" id="user" type="text" value="ana@example.com"><input name="pass" id="pass" type="password" value="S3creta!">
          <button id="go" type="submit">Entrar</button></form>`));
      case '/logged.html':
        req.resume();
        return send(200, 'text/html; charset=utf-8', page('Dentro', '<p>ok</p>'));
      case '/geo.html':
        return send(200, 'text/html; charset=utf-8', page('Geo', '<script>navigator.geolocation.getCurrentPosition(()=>{document.title="geo-ok"},()=>{document.title="geo-denied"})</script>'));
      case '/data.json':
        return send(200, 'application/json', JSON.stringify({ ok: true, items: [1, 2, 3], nested: { name: 'nexus' } }));
      case '/doc.pdf':
        return send(200, 'application/pdf', makePdf('Informe confidencial sobre zanahorias'));
      case '/file.txt':
        return send(200, 'text/plain', 'contenido de prueba', { 'content-disposition': 'attachment; filename="notas.txt"' });
      case '/setup.exe':
        return send(200, 'application/octet-stream', Buffer.alloc(2048, 1), { 'content-disposition': 'attachment; filename="setup.exe"' });
      case '/echo':
        {
          let body = '';
          req.on('data', (c) => (body += c));
          req.on('end', () => send(201, 'application/json', JSON.stringify({ method: req.method, body, ua: req.headers['user-agent'], dnt: req.headers['dnt'] ?? null, gpc: req.headers['sec-gpc'] ?? null })));
        }
        return;
      case '/v1/chat/completions': {
        let body = '';
        req.on('data', (c) => (body += c));
        req.on('end', () => {
          const j = JSON.parse(body);
          aiRequests.push(j);
          res.writeHead(200, { 'content-type': 'text/event-stream' });
          const user = j.messages[j.messages.length - 1].content;
          const reply = user.includes('zanahoria') ? 'La página habla de zanahorias [1].' : 'Respuesta simulada.';
          for (const word of reply.split(' ')) res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: `${word} ` } }] })}\n\n`);
          res.write('data: [DONE]\n\n');
          res.end();
        });
        return;
      }
      default:
        return send(404, 'text/plain', 'no encontrado');
    }
  };

  const server = http.createServer(handler);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;

  // HTTPS con certificado autofirmado (para probar las alertas de certificado inválido).
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-cert-'));
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', path.join(dir, 'key.pem'), '-out', path.join(dir, 'cert.pem'), '-days', '1', '-subj', '/CN=localhost'], { stdio: 'ignore' });
  const secure = https.createServer({ key: fs.readFileSync(path.join(dir, 'key.pem')), cert: fs.readFileSync(path.join(dir, 'cert.pem')) }, handler);
  await new Promise((r) => secure.listen(0, '127.0.0.1', r));
  const sport = secure.address().port;

  return {
    base: `http://localhost:${port}`,
    ip: `http://127.0.0.1:${port}`,
    secure: `https://localhost:${sport}`,
    aiRequests,
    close: () => {
      server.close();
      secure.close();
    },
  };
}
