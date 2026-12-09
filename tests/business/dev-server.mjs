// Local development server for the Cupd. Business prototype.
//
//   cd tests/business && node dev-server.mjs
//
// - http://localhost:8770/business/            laptop
// - https://<this Mac's LAN IP>:8771/business/  phone (camera needs HTTPS)
//
// HTTPS uses a local certificate authority created on first run in
// ~/cupd-review/business/dev-cert/ (never in the repo). Install
// cupd-dev-ca.pem on the phone once and trust it (see docs/business/README.md).
//
// It also shares the fictional fixture data between devices through
// GET/PUT /__dev/fixture-db, stored in ~/cupd-review/business/dev-data/.
// Only the public website folders are served: never supabase/, tests/,
// docs/, node_modules or dotfiles. Development only; never deploy this.

import http from 'node:http';
import https from 'node:https';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { readFile, writeFile, stat } from 'node:fs/promises';
import { homedir, networkInterfaces, hostname } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const HTTP_PORT = +(process.env.PORT || 8770);
const HTTPS_PORT = HTTP_PORT + 1;
const HOME = join(homedir(), 'cupd-review', 'business');
const CERT_DIR = join(HOME, 'dev-cert');
const DATA_FILE = join(HOME, 'dev-data', process.env.CUPD_DEV_DATA || 'fixture-db.json');
const ALLOWED = [/^\/business\//, /^\/cafes\//, /^\/journal\//, /^\/objects\//, /^\/site\.js$/, /^\/[a-z0-9-]+\.html$/, /^\/treats\//, /^\/config\//, /^\/images\//, /^\/styles\.css$/, /^\/index\.html$/, /^\/$/, /^\/favicon/, /^\/apple-touch-icon/];
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8',
};

function lanAddresses() {
  return Object.values(networkInterfaces()).flat().filter((a) => a && a.family === 'IPv4' && !a.internal).map((a) => a.address);
}

function ensureCert() {
  mkdirSync(CERT_DIR, { recursive: true });
  const ca = join(CERT_DIR, 'cupd-dev-ca.pem'), caKey = join(CERT_DIR, 'cupd-dev-ca.key');
  const crt = join(CERT_DIR, 'server.pem'), key = join(CERT_DIR, 'server.key');
  const ips = lanAddresses();
  const host = hostname().replace(/\.local$/, '');
  const sanList = ['DNS:localhost', `DNS:${host}.local`, 'IP:127.0.0.1', ...ips.map((ip) => 'IP:' + ip)];
  const sanFile = join(CERT_DIR, 'san.txt');
  const wanted = sanList.join(',');
  const have = existsSync(sanFile) ? readFileSync(sanFile, 'utf8') : '';
  const ssl = (args) => execFileSync('openssl', args, { stdio: 'pipe' });
  if (!existsSync(ca)) {
    ssl(['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', caKey, '-out', ca, '-days', '825', '-subj', '/CN=Cupd. local development CA (this Mac only)',
      '-addext', 'basicConstraints=critical,CA:TRUE', '-addext', 'keyUsage=critical,keyCertSign,cRLSign']);
  }
  if (!existsSync(crt) || have !== wanted) {
    const csr = join(CERT_DIR, 'server.csr'), ext = join(CERT_DIR, 'server.ext');
    writeFileSync(ext, `basicConstraints=CA:FALSE\nkeyUsage=digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\nsubjectAltName=${wanted}\n`);
    ssl(['req', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', csr, '-subj', '/CN=Cupd. Business dev server']);
    ssl(['x509', '-req', '-in', csr, '-CA', ca, '-CAkey', caKey, '-CAcreateserial', '-out', crt, '-days', '397', '-sha256', '-extfile', ext]);
    writeFileSync(sanFile, wanted);
  }
  return { cert: readFileSync(crt), key: readFileSync(key), ca };
}

async function handle(req, res) {
  const url = new URL(req.url, 'http://x');
  let p = decodeURIComponent(url.pathname);

  if (p === '/__dev/fixture-db') {
    if (req.method === 'GET') {
      if (!existsSync(DATA_FILE)) { res.writeHead(204); return res.end(); }
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      return res.end(await readFile(DATA_FILE));
    }
    if (req.method === 'PUT') {
      const chunks = []; let size = 0;
      for await (const c of req) { size += c.length; if (size > 8e6) { res.writeHead(413); return res.end(); } chunks.push(c); }
      try { JSON.parse(Buffer.concat(chunks).toString()); } catch { res.writeHead(400); return res.end(); }
      mkdirSync(join(HOME, 'dev-data'), { recursive: true });
      await writeFile(DATA_FILE, Buffer.concat(chunks));
      res.writeHead(204); return res.end();
    }
    if (req.method === 'DELETE') { try { await writeFile(DATA_FILE, ''); } catch {} res.writeHead(204); return res.end(); }
    res.writeHead(405); return res.end();
  }

  // Never let the local preview write to the live waiting list: serve a
  // switched-off config, so waitlist.js uses its local mock instead.
  if (p === '/treats/waitlist-config.js') {
    res.writeHead(200, { 'content-type': 'text/javascript', 'cache-control': 'no-cache' });
    return res.end('/* Local preview: live waiting list switched off. */\nwindow.CUPD_TREATS_WAITLIST = { enabled: false, noticeVersion: "2026-12-06" };\n');
  }
  if (p.endsWith('/')) p += 'index.html';
  if (p.split('/').some((seg) => seg.startsWith('.')) || !ALLOWED.some((re) => re.test(p))) { res.writeHead(404); return res.end('not found'); }
  const file = normalize(join(ROOT, p));
  if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
  try {
    const s = await stat(file);
    if (s.isDirectory()) { res.writeHead(302, { location: url.pathname + '/' }); return res.end(); }
    const headers = { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' };
    if (p === '/business/sw.js') headers['service-worker-allowed'] = '/business/';
    res.writeHead(200, headers);
    res.end(await readFile(file));
  } catch { res.writeHead(404); res.end('not found'); }
}

const { cert, key, ca } = ensureCert();
http.createServer(handle).listen(HTTP_PORT, '0.0.0.0');
https.createServer({ cert, key }, handle).listen(HTTPS_PORT, '0.0.0.0');

const ips = lanAddresses();
console.log(`Cupd. Business dev server (fictional data only)
  laptop:  http://localhost:${HTTP_PORT}/business/
  phone:   ${ips.map((ip) => `https://${ip}:${HTTPS_PORT}/business/scan/`).join('\n           ') || '(no network address found)'}
  CA cert to install on the phone once: ${ca}
  shared fixture data: ${DATA_FILE}
Press Ctrl+C to stop.`);
