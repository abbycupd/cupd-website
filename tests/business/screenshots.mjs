// Review screenshots of the /business/ prototype: the public website, the
// owner dashboard and the scanner, at laptop (1440px) and phone (390px) widths.
// Serves the repo through request interception, like the tests, so no server
// is needed. Everything shown is fictional development data.
//
//   cd tests/business && node screenshots.mjs [output-dir]
//
// Default output: ~/cupd-review/business/<YYYY-MM-DD>/ (outside the repo, so
// screenshots are never committed). Set PW_CHROME to use a specific Chromium.

import { readFile, mkdir } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const OUT = process.argv[2] || join(homedir(), 'cupd-review', 'business', new Date().toISOString().slice(0, 10));
const B = 'http://localhost';
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.svg': 'image/svg+xml', '.jpeg': 'image/jpeg', '.jpg': 'image/jpeg', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.json': 'application/json' };

const PUBLIC = ['', 'loyalty/', 'how-it-works/', 'wallet/', 'insights/', 'pricing/', 'founding-partners/', 'faq/',
  'register-interest/', 'advertise/', 'offers/', 'partners/', 'apply/'];
const DASHBOARD = ['', 'programme/', 'customers/', 'analytics/', 'transactions/', 'staff/', 'subscription/', 'onboarding/'];
const VIEWS = { laptop: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } };

async function serve(ctx) {
  await ctx.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== 'localhost') return route.fulfill({ status: 200, body: '' });
    let p = decodeURIComponent(url.pathname);
    if (p.endsWith('/')) p += 'index.html';
    const file = normalize(join(ROOT, p));
    if (!file.startsWith(ROOT)) return route.fulfill({ status: 403, body: '' });
    try {
      return route.fulfill({ status: 200, body: await readFile(file), headers: { 'content-type': TYPES[extname(file)] || 'application/octet-stream' } });
    } catch { return route.fulfill({ status: 404, body: '' }); }
  });
}

const name = (p, fallback) => p.replace(/\/$/, '').replace(/\//g, '-') || fallback;
// One slow or stalled shot (e.g. the machine sleeping) shouldn't lose the rest: retry once, then move on.
async function snap(page, path, opts = {}) {
  for (let i = 0; i < 2; i++) {
    try { return await page.screenshot({ path, ...opts }); } catch (e) { if (i) console.warn('skipped ' + path + ': ' + e.message.split('\n')[0]); }
  }
}
const hideDevbar = (page) => page.evaluate(() => document.querySelector('.devbar')?.remove());

async function signIn(page, email) {
  await page.goto(B + '/business/login/');
  await page.waitForSelector('#lg-demo:not([hidden])');
  await page.evaluate(() => window.CupdBizService.dev.reset());
  await page.fill('#lg-email', email);
  await page.fill('#lg-pw', 'cupd-demo');
  await page.click('#lg-go');
  // Sign-in can navigate twice (login → redirect), so poll rather than waitForURL.
  for (let i = 0; i < 300 && !/\/business\/(app|scan)\//.test(page.url()); i++) await page.waitForTimeout(100);
  await page.waitForLoadState('load');
}

const browser = await chromium.launch(process.env.PW_CHROME ? { executablePath: process.env.PW_CHROME } : {});
await mkdir(OUT, { recursive: true });

for (const [vn, vp] of Object.entries(VIEWS)) {
  const ctx = await browser.newContext({ viewport: vp, reducedMotion: 'reduce', deviceScaleFactor: vn === 'phone' ? 2 : 1 });
  await serve(ctx);
  const page = await ctx.newPage();

  for (const p of PUBLIC) {
    await page.goto(B + '/business/' + p, { waitUntil: 'load' });
    await page.waitForTimeout(250);
    await hideDevbar(page);
    await snap(page, join(OUT, `${vn}-public-${name(p, 'home')}.png`), { fullPage: true });
  }

  await signIn(page, 'owner@example.com');
  for (const p of DASHBOARD) {
    await page.goto(B + '/business/app/' + p);
    await page.waitForSelector('#ap-content:not(:has(.loading))', { timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(300);
    await hideDevbar(page);
    await snap(page, join(OUT, `${vn}-dashboard-${name(p, 'overview')}.png`), { fullPage: true });
  }

  // Scanner, as a barista: pick a location, type a customer's code, stamp, confirm.
  await signIn(page, 'barista@example.com');
  await page.waitForSelector('.sc-loc-opt');
  await snap(page, join(OUT, `${vn}-scanner-1-location.png`));
  await page.click('.sc-loc-opt >> nth=0');
  await page.waitForSelector('#sc-panel:not([hidden])');
  await snap(page, join(OUT, `${vn}-scanner-2-start.png`));
  const { manual_code } = await page.evaluate(() => window.CupdBizService.dev.issueToken('c-jamie'));
  await page.click('#sc-manual');
  await page.fill('#sc-code', manual_code);
  await page.click('#sc-find');
  await page.waitForSelector('#sc-sheet [data-act="stamp"]');
  await snap(page, join(OUT, `${vn}-scanner-3-result.png`));
  await page.click('[data-act="stamp"][data-n="1"]');
  await page.waitForSelector('#sc-confirm:not([hidden])');
  await snap(page, join(OUT, `${vn}-scanner-4-stamped.png`));

  await ctx.close();
}
await browser.close();
console.log('screenshots written to ' + OUT);
