// Browser tests for Cupd. for cafés: the public café pages, the claim
// journey, the demo, the dashboard, billing, the staff scanner and the
// development service layer.
// Run from tests/business: npm install && npm test
//
// Pages are served from the repo through Playwright request interception,
// so no server is needed. `http://localhost/` behaves like local
// development (fixtures and the enquiry mock on); `http://cupd.test/` stands
// in for the live site, where both must refuse. Requests to other hosts are
// answered with an empty response, so the tests run offline.
//
// Everything here runs on FICTIONAL fixture data. These tests prove the
// website's behaviour, not backend security: that needs the real backend.
//
// Set PW_CHROME to use a specific Chromium build.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { chromium } from 'playwright';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const LOCAL = 'http://localhost';
const LIVE = 'http://cupd.test';
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpeg': 'image/jpeg', '.webmanifest': 'application/manifest+json' };

const PUBLIC = ['/', '/cafes/', '/cafes/pricing/', '/cafes/faq/', '/cafes/claim/', '/cafes/demo/', '/treats/'];
const APP = ['/business/app/', '/business/app/programme/', '/business/app/customers/', '/business/app/analytics/', '/business/app/transactions/',
  '/business/app/staff/', '/business/app/onboarding/', '/business/app/profile/', '/business/app/insights/', '/business/app/billing/', '/business/app/cafes/'];
const PRIVATE = ['/business/login/', ...APP, '/business/scan/', '/business/scan/dev-codes/'];

let browser;
before(async () => { browser = await chromium.launch(process.env.PW_CHROME ? { executablePath: process.env.PW_CHROME } : {}); });
after(async () => { await browser?.close(); });

/* Serve repo files for localhost and cupd.test. `overrides` maps a URL path
   to (text) => text, to tweak a file for one test. */
async function open({ width = 1280, height = 900, overrides = {}, onRequest, init } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
  if (init) await ctx.addInitScript(init);
  const errors = [];
  await ctx.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (onRequest && (await onRequest(route, url))) return;
    if (url.hostname !== 'localhost' && url.hostname !== 'cupd.test') return route.fulfill({ status: 200, body: '' });
    let p = decodeURIComponent(url.pathname);
    if (p.endsWith('/')) p += 'index.html';
    const file = normalize(join(ROOT, p));
    if (!file.startsWith(ROOT)) return route.fulfill({ status: 403, body: '' });
    try {
      const text = ['.html', '.js', '.css', '.webmanifest'].includes(extname(file));
      let body = await readFile(file, text ? 'utf8' : undefined);
      if (overrides[url.pathname]) body = overrides[url.pathname](body);
      return route.fulfill({ status: 200, body, headers: { 'content-type': TYPES[extname(file)] || 'application/octet-stream' } });
    } catch {
      return route.fulfill({ status: 404, body: 'not found' });
    }
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => {
    // the fixture sync endpoint only exists on the dev server; a 404 here is expected
    if (m.type() === 'error' && !/__dev\/fixture-db|404 \(Not Found\)/.test(m.text() + (m.location()?.url || ''))) errors.push('console: ' + m.text());
  });
  return { ctx, page, errors };
}

/* Sign in to the dashboard/scanner with a FICTIONAL development account. */
async function signIn(page, email = 'owner@example.com') {
  await page.goto(LOCAL + '/business/login/');
  await page.waitForSelector('#lg-demo:not([hidden])');   // the login script is ready
  await page.fill('#lg-email', email);
  await page.fill('#lg-pw', 'cupd-demo');
  await page.click('#lg-go');
  // Sign-in can navigate twice (login → land() redirect), which aborts a waitForURL,
  // so poll the URL instead and then wait for the final page to load.
  for (let i = 0; i < 300 && /\/login\//.test(new URL(page.url()).pathname); i++) await page.waitForTimeout(100);
  assert.doesNotMatch(new URL(page.url()).pathname, /\/login\//, 'sign-in did not leave the login page');
  await page.waitForLoadState('load');
}
const loaded = (page) => page.waitForFunction(() => { const c = document.getElementById('ap-content'); return c && !c.querySelector('.loading'); });
const S = (page, fn, ...args) => page.evaluate(([f, a]) => window.CupdBizService[f](...a), [fn, args]);

async function loadConfig() {
  const ctx = { window: {} };
  vm.runInNewContext(await readFile(join(ROOT, 'business/assets/config.js'), 'utf8'), ctx);
  return ctx.window.CUPD_BUSINESS;
}
const money = (p) => (p === 0 ? 'free' : '£' + (p % 100 === 0 ? String(p / 100) : (p / 100).toFixed(2)));

/* --------------------------------------------------------- every route */

test('every route loads without errors, has one h1 and fits the screen; private pages are noindex with a strict CSP', async () => {
  for (const width of [390, 1440]) {
    const { ctx, page, errors } = await open({ width });
    await signIn(page);
    for (const r of [...PUBLIC, ...PRIVATE]) {
      await page.goto(LOCAL + r);
      await page.waitForLoadState('load');
      if (APP.includes(r)) await loaded(page);
      if (PRIVATE.includes(r)) {
        const csp = await page.getAttribute('meta[http-equiv="Content-Security-Policy"]', 'content');
        assert.match(csp, /connect-src 'self'( https:\/\/qptwehtgqjgxpsjtzdhf\.supabase\.co)?(;|$)/, r + ' CSP allows only this site and the one Cupd. project');
        assert.match(csp, /form-action 'none'/, r + ' CSP blocks form posts');
        assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval/, r + ' no inline scripts or styles');
        assert.match(await page.getAttribute('meta[name="robots"]', 'content'), /noindex[\s\S]*noarchive/, r + ' private pages are never indexed or archived');
      }
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      assert.ok(overflow <= 0, `${r} at ${width}px overflows by ${overflow}px`);
      if (r === '/business/scan/') await page.waitForFunction(() => document.getElementById('sc').getAttribute('data-state') !== 'boot');
      assert.equal(await page.locator('h1').count(), 1, r + ' has one h1');
    }
    assert.deepEqual(errors, []);
    await ctx.close();
  }
});

test('retired /business/ pages redirect to their /cafes/ or dashboard equivalents', async () => {
  const map = { account: '/business/app/', billing: '/business/app/billing/', '': '/cafes/', 'how-it-works': '/cafes/', insights: '/cafes/', partners: '/cafes/', advertise: '/cafes/', offers: '/cafes/',
    pricing: '/cafes/pricing/', 'founding-partners': '/cafes/pricing/', faq: '/cafes/faq/', apply: '/cafes/claim/', 'register-interest': '/cafes/claim/', loyalty: '/treats/', wallet: '/treats/' };
  for (const [from, to] of Object.entries(map)) {
    const html = await readFile(join(ROOT, 'business', from, 'index.html'), 'utf8');
    assert.match(html, new RegExp(`http-equiv="refresh" content="0; url=${to.replace(/\//g, '\\/')}"`), from || 'business home');
    assert.match(html, /noindex/);
  }
  const sub = await readFile(join(ROOT, 'business/app/subscription/index.html'), 'utf8');
  assert.match(sub, /url=\/business\/app\/billing\//, 'old subscription page points at billing');
});

test('no secrets anywhere under /business/ or /config/, and backend names live only in the adapter', async () => {
  const { execSync } = await import('node:child_process');
  const hits = execSync(`grep -rniE "service_role|sk_(live|test)_|whsec_|rk_live" business config || true`, { cwd: ROOT }).toString();
  assert.equal(hits.trim(), '', 'found something that looks like a secret:\n' + hits);
  const fns = execSync(`grep -rlE "loyalty_(scan|add_stamps|redeem_reward|reverse_entry)|business_(ledger|loyalty_stats|loyalty_members)|get_my_businesses" business --include=*.js --include=*.html || true`, { cwd: ROOT }).toString().trim().split('\n').filter(Boolean);
  assert.deepEqual(fns.filter((f) => !/supabase-adapter\.js$|fixtures(-seed)?\.js$|service\.js$/.test(f)), [], 'backend function names outside the service layer');
});

/* ------------------------------------------------- public café pages */

test('public café pages: free profile and £19.99 Treats agree with config; retired tiers appear nowhere', async () => {
  const cfg = await loadConfig();
  const price = '£' + (cfg.pricing.plans.treats.amount / 100).toFixed(2);
  const { ctx, page, errors } = await open({ width: 1440 });
  for (const r of ['/cafes/', '/cafes/pricing/', '/cafes/faq/', '/treats/']) {
    await page.goto(LOCAL + r);
    await page.waitForLoadState('load');
    const t = await page.locator('body').textContent();
    assert.ok(t.includes(price), r + ' shows ' + price);
    assert.doesNotMatch(t, /Founding Partner|Partner Plus|\d+[- ]day (free )?trial/i, r + ' mentions a retired tier or an unapproved trial');
    // Until online management opens, public pages point at the in-app claim
    // (live today) and never at the web claim, invite or sign-in pages.
    assert.ok(await page.locator('a[href="/cafes/#claim"]').count() > 0, r + ' links to how to claim');
    assert.equal(await page.locator('a[href^="/cafes/claim"], a[href^="/cafes/invite"], a[href^="/business/login"]').count(), 0, r + ' links to a page that isn’t open');
    assert.doesNotMatch(t, /\bVAT\b|Apple Wallet/, r + ' mentions VAT or Apple Wallet');
  }
  for (const r of ['/', '/cafes/demo/', '/support.html', '/journal/']) {
    await page.goto(LOCAL + r);
    assert.equal(await page.locator('a[href^="/cafes/claim"], a[href^="/business/login"]').count(), 0, r + ' links to a page that isn’t open');
    assert.doesNotMatch(await page.locator('body').textContent(), /Apple Wallet/, r + ' mentions Apple Wallet');
  }
  await page.goto(LOCAL + '/cafes/');
  assert.match(await page.locator('h1').innerText(), /Your café\.\s*Your story\./);
  assert.match(await page.locator('body').innerText(), /free/i);
  await page.goto(LOCAL + '/');
  assert.ok(await page.locator('nav a[href="/cafes/"]').count() > 0, 'the main site links to For cafés');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('claim page: an outreach link preselects the café after sign-in; the page has a strict CSP and is noindex', async () => {
  const { ctx, page, errors } = await open({ width: 390 });
  await page.goto(LOCAL + '/cafes/claim/?cafe=cafe-lantern');
  await page.waitForLoadState('load');
  const csp = await page.getAttribute('meta[http-equiv="Content-Security-Policy"]', 'content');
  assert.match(csp, /form-action 'none'/); assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval|\*/);
  assert.match(await page.getAttribute('meta[name="robots"]', 'content'), /noindex/);
  await page.waitForSelector('.cl-chosen');
  assert.match(await page.locator('.cl-chosen').first().innerText(), /Sign in to continue/, 'search needs a signed-in user (§6)');
  await page.fill('#si-email', 'manager@example.com');
  await page.fill('#si-pw', 'cupd-demo');
  await page.click('[data-signin] button[type="submit"]');
  await page.waitForSelector('.cl-chosen:visible b:has-text("Lantern Lane Café")');
  assert.equal(await page.inputValue('#c-email'), 'manager@example.com', 'the business email starts as the account email');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('demo: needs no sign-in, never touches the network or the development data, and can be left', async () => {
  const external = [];
  const { ctx, page, errors } = await open({ width: 1440, onRequest: async (route, url) => { if (!['localhost', 'cupd.test'].includes(url.hostname)) external.push(url.href); return false; } });
  await page.goto(LOCAL + '/cafes/demo/');
  assert.match(await page.getAttribute('meta[http-equiv="Content-Security-Policy"]', 'content'), /connect-src 'none'/);
  await page.goto(LOCAL + '/business/app/?demo=1&as=owner');
  await loaded(page);
  assert.match(await page.locator('.ap-demo').innerText(), /fictional café/);
  await page.goto(LOCAL + '/business/app/?demo=1&as=editor');
  await loaded(page);
  assert.match(await page.locator('.ap-rail-foot').innerText(), /Editor/);
  assert.equal(await page.evaluate(() => localStorage.getItem('cupd-biz-dev-db-v6')), null, 'demo keeps its data in this tab only');
  assert.ok(await page.evaluate(() => sessionStorage.getItem('cupd-demo-db-v6')), 'demo data lives in sessionStorage');
  await Promise.all([page.waitForURL('**/cafes/demo/'), page.click('[data-exit-demo]')]);
  assert.equal(await page.evaluate(() => sessionStorage.getItem('cupd-demo')), null);
  assert.deepEqual(external, []);
  assert.deepEqual(errors, []);
  await ctx.close();
});

/* ------------------------------------------------- service layer (fixtures) */

test('service: the committed config uses the real backend on the live site and fixtures on development hosts', async () => {
  const external = [];
  const { ctx, page } = await open({ onRequest: async (route, url) => { if (/supabase\.co$/.test(url.hostname)) { external.push(url.hostname); await route.abort(); return true; } return false; } });
  await page.goto(LIVE + '/business/login/');
  assert.equal(await page.evaluate(() => window.CupdBizService.mode), 'supabase');
  const cfg = await page.evaluate(() => window.CUPD_BUSINESS.service.supabase);
  assert.equal(cfg.url, 'https://qptwehtgqjgxpsjtzdhf.supabase.co');
  assert.match(cfg.anonKey, /^sb_publishable_/, 'only the public publishable key');
  const csp = await page.getAttribute('meta[http-equiv="Content-Security-Policy"]', 'content');
  assert.match(csp, /connect-src 'self' https:\/\/qptwehtgqjgxpsjtzdhf\.supabase\.co;/);
  assert.doesNotMatch(csp, /\*/);
  await page.goto(LOCAL + '/business/login/');
  assert.equal(await page.evaluate(() => window.CupdBizService.mode), 'fixtures', 'localhost never reaches production');
  assert.ok(external.every((h) => h === 'qptwehtgqjgxpsjtzdhf.supabase.co'));
  await ctx.close();
});

test('service: with fixtures configured, the live site refuses', async () => {
  const { ctx, page, errors } = await open({ overrides: { '/business/assets/config.js': (t) => t.replace("backend: 'supabase',", "backend: 'fixtures',") } });
  await page.goto(LIVE + '/business/login/');
  assert.equal(await page.evaluate(() => window.CupdBizService.mode), 'unavailable');
  assert.match(await page.locator('#lg-err').innerText(), /isn’t open yet/);
  assert.equal(await page.isDisabled('#lg-go'), true);
  assert.equal(await page.locator('#lg-demo').isHidden(), true, 'no demo accounts on the live site');
  const r = await page.evaluate(() => window.CupdBizService.scan('anything', 'l-cupd'));
  assert.deepEqual(r, { ok: false, code: 'not_configured' });
  await page.goto(LIVE + '/business/app/');
  assert.match(await page.locator('body').innerText(), /isn’t open yet/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('service: one customer code works at every café; each café sees only its own card', async () => {
  const { ctx, page } = await open();
  await signIn(page, 'barista@example.com');   // Sam works at all three fictional businesses
  const seen = {};
  for (const loc of ['l-cupd', 'l-fern', 'l-pour']) {
    const tok = await page.evaluate(() => window.CupdBizService.dev.issueToken('c-jamie'));
    const r = await S(page, 'scan', tok.code, loc);
    assert.equal(r.ok, true, loc + ' ' + r.code);
    seen[loc] = r;
    const keys = JSON.stringify(r);
    for (const other of ['b-cupd', 'b-fern', 'b-pour']) if (!loc.includes(other.slice(2))) assert.ok(!keys.includes(other), loc + ' response leaks ' + other);
    assert.deepEqual(Object.keys(r.card).sort(), ['balance', 'card_id', 'lifetime_stamps', 'new_card', 'stamps_required']);
  }
  assert.deepEqual([seen['l-cupd'].card.balance, seen['l-fern'].card.balance, seen['l-pour'].card.balance], [6, 9, 6]);
  assert.equal(new Set(Object.values(seen).map((r) => r.card.card_id)).size, 3, 'three independent cards');
  await ctx.close();
});

test('service: codes are single use and expire; typed codes match the QR; Wallet passes stamp but never redeem', async () => {
  const { ctx, page } = await open();
  await signIn(page, 'barista@example.com');
  const loc = 'l-cupd';
  const tok = await page.evaluate(() => window.CupdBizService.dev.issueToken('c-0003'));
  assert.equal((await S(page, 'scan', tok.code, loc)).ok, true);
  assert.equal((await S(page, 'scan', tok.code, loc)).code, 'code_already_used');
  // the typed version of a used token answers like any wrong code: no oracle
  assert.equal((await S(page, 'scan', tok.manual_code, loc)).code, 'invalid_code');
  const t2 = await page.evaluate(() => window.CupdBizService.dev.issueToken('c-0003'));
  const typed = await S(page, 'scan', t2.manual_code.replace(' ', '-'), loc);
  assert.equal(typed.ok, true); assert.equal(typed.source, 'manual_code'); assert.equal(typed.can_redeem, true);
  assert.equal((await S(page, 'scan', 'CUPD:L1:' + 'a'.repeat(64), loc)).code, 'invalid_code', 'real production codes are refused by fixtures');
  // an expired token
  const t3 = await page.evaluate(() => window.CupdBizService.dev.issueToken('c-0004'));
  await page.evaluate(() => window.CupdBizService.dev.expireTokens());
  assert.equal((await S(page, 'scan', t3.code, loc)).code, 'code_expired');
  // Wallet pass: Jamie has a reward ready at Cupd Café, but the pass can't redeem it
  const w = await S(page, 'scan', 'CUPD:DEV:P1:c-jamie', loc);
  assert.equal(w.ok, true); assert.equal(w.source, 'wallet_pass'); assert.equal(w.can_redeem, false);
  const reward = w.rewards.find((x) => x.available);
  assert.ok(reward, 'a reward is ready');
  assert.equal((await S(page, 'redeem', w.session_id, reward.id, await page.evaluate(() => window.CupdBizService.newKey()))).code, 'needs_app_code');
  await ctx.close();
});

test('service: stamps need a session, honour limits, and an idempotency key never double-stamps', async () => {
  const { ctx, page } = await open();
  await signIn(page, 'barista@example.com');
  const tok = await page.evaluate(() => window.CupdBizService.dev.issueToken('c-0005'));
  const r = await S(page, 'scan', tok.code, 'l-cupd');
  const key = await page.evaluate(() => window.CupdBizService.newKey());
  assert.equal((await S(page, 'addStamps', r.session_id, 3, key)).code, 'invalid_count', 'over the per-visit maximum');
  const a = await S(page, 'addStamps', r.session_id, 1, key);
  const b = await S(page, 'addStamps', r.session_id, 1, key);
  assert.equal(a.ok, true); assert.equal(b.duplicate, true); assert.equal(b.balance, a.balance, 'retry with the same key is not a second stamp');
  assert.equal((await S(page, 'addStamps', r.session_id, 1, await page.evaluate(() => window.CupdBizService.newKey()))).code, 'already_stamped');
  const again = await S(page, 'scan', (await page.evaluate(() => window.CupdBizService.dev.issueToken('c-0005'))).code, 'l-cupd');
  assert.equal(again.stamps_allowed_now, 0); assert.ok(again.cooldown_seconds_remaining > 0, 'cooldown after a stamp');
  await ctx.close();
});

test('service: feature flags and the Treats state are checked on every call; free management never depends on Treats', async () => {
  const { ctx, page } = await open();
  await signIn(page, 'owner@example.com');
  const D = (fn, ...a) => page.evaluate(([f, x]) => window.CupdBizService.dev[f](...x), [fn, a]);
  const code = async () => (await D('issueToken', 'c-jamie')).code;
  // Treats flag off: the counter refuses, the café profile still works
  await D('setFlag', 'off');
  assert.equal((await S(page, 'scan', await code(), 'l-cupd')).code, 'feature_unavailable');
  assert.equal((await S(page, 'profileGet', 'cafe-cupd')).ok, true, 'free management does not need Treats');
  await D('setFlag', 'allowlist');
  // café management flag off: memberships refuse
  await D('setCafeManagementFlag', 'off');
  await D('setFlag', 'off');
  assert.equal((await S(page, 'me')).code, 'feature_unavailable');
  await D('setCafeManagementFlag', 'allowlist'); await D('setFlag', 'allowlist');
  // a claimed café without Treats is not entitled
  assert.equal((await S(page, 'scan', await code(), 'l-cupd-quay')).code, 'not_entitled', 'claiming a café is not Treats');
  // Treats ended: 30 days of redeem-only, then paused
  await D('endTreats', 'b-cupd');
  assert.equal((await S(page, 'treatsStatus', 'b-cupd')).state, 'honour');
  const h = await S(page, 'scan', await code(), 'l-cupd');
  assert.equal(h.ok, true); assert.ok(h.honour_until, 'the scan says when redeeming stops');
  assert.equal((await S(page, 'addStamps', h.session_id, 1, await page.evaluate(() => window.CupdBizService.newKey()))).code, 'treats_paused');
  const reward = h.rewards.find((x) => x.available);
  assert.ok(reward, 'Jamie has a reward ready');
  assert.equal((await S(page, 'redeem', h.session_id, reward.id, await page.evaluate(() => window.CupdBizService.newKey()))).ok, true, 'earned rewards can still be redeemed');
  await D('pauseTreats', 'b-cupd');
  assert.equal((await S(page, 'scan', await code(), 'l-cupd')).code, 'honour_period_ended');
  assert.equal((await S(page, 'profileGet', 'cafe-cupd')).ok, true, 'the profile is untouched');
  assert.equal((await S(page, 'teamList', 'b-cupd')).ok, true, 'and so is the team');
  await ctx.close();
});

/* ---------------------------------------------------------------- scanner */

test('scanner: a barista scans, stamps, redeems, undoes; the same code fails the second time', async () => {
  const { ctx, page, errors } = await open({ width: 390, height: 844 });
  await signIn(page, 'barista@example.com');
  await page.waitForURL('**/business/scan/**');
  await page.waitForSelector('.sc-loc-opt');
  await page.click('.sc-loc-opt[data-id="l-cupd"]');
  await page.waitForSelector('#sc-panel:not([hidden])');
  const tok = await page.evaluate(() => window.CupdBizService.dev.issueToken('c-jamie'));
  await page.evaluate((c) => window.CupdBizScanner.lookUp(c), tok.code);
  await page.waitForSelector('[data-act="stamp"]');
  const sheet = await page.locator('#sc-sheet').innerText();
  assert.match(sheet, /Jamie \(demo\)/); assert.match(sheet, /6\s*of 8/);
  assert.doesNotMatch(sheet, /Little Fern|North Pour|9 of 10/, 'never another café');
  await page.click('[data-act="stamp"][data-n="1"]');
  await page.waitForSelector('#sc-confirm:not([hidden])');
  assert.match(await page.locator('#sc-confirm').innerText(), /stamp added\.[\s\S]*7 of 8/);
  await page.click('[data-c="redeem"]');
  await page.click('[data-act="redeem"] >> nth=0');
  await page.waitForSelector('#sc-confirm:not([hidden]) >> text=reward redeemed.');
  await page.click('[data-c="undo"]');
  await page.waitForSelector('#sc-again');
  assert.match(await page.locator('#sc-sheet').innerText(), /undone/);
  await page.click('#sc-again');
  await page.evaluate((c) => window.CupdBizScanner.lookUp(c), tok.code);
  await page.waitForSelector('#sc-again');
  assert.match(await page.locator('#sc-sheet').innerText(), /just been used/);
  const ledger = await S(page, 'ledger', 'b-cupd', {});
  assert.deepEqual(ledger.entries.slice(0, 3).map((e) => e.type), ['reversal', 'redeem', 'stamp']);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('scanner: reads a real QR from the camera with the jsQR fallback (iOS Safari path)', async () => {
  const { ctx, page, errors } = await open({
    width: 390, height: 844,
    init: () => {
      navigator.mediaDevices.getUserMedia = async () => {
        const c = document.createElement('canvas'); c.width = 640; c.height = 480;
        const g = c.getContext('2d');
        (function draw() { g.fillStyle = '#fff'; g.fillRect(0, 0, 640, 480); if (window.__qr) g.drawImage(window.__qr, 170, 90, 300, 300); requestAnimationFrame(draw); })();
        return c.captureStream(15);
      };
    },
  });
  await signIn(page, 'jo@example.com');            // one location: no picker
  await page.goto(LOCAL + '/business/scan/?decoder=jsqr');
  await page.waitForSelector('#sc-panel:not([hidden])');
  await page.click('#sc-panel-actions button >> nth=0');
  await page.waitForFunction(() => document.getElementById('sc').getAttribute('data-state') === 'scanning');
  const tok = await page.evaluate(() => window.CupdBizService.dev.issueToken('c-0006'));
  await page.addScriptTag({ url: '/business/assets/vendor/qrcode.js' });
  await page.addScriptTag({ url: '/business/assets/qr.js' });
  await page.evaluate(async (code) => {
    const img = new Image();
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(window.CupdQR.svg(code, { margin: 2 }));
    await img.decode(); window.__qr = img;
  }, tok.code);
  await page.waitForSelector('[data-act="stamp"]', { timeout: 15000 });
  assert.match(await page.locator('#sc-sheet').innerText(), /Cupd\. app/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('scanner: camera blocked, offline and manual entry are clear', async () => {
  const { ctx, page } = await open({
    width: 390, height: 844,
    init: () => { navigator.mediaDevices.getUserMedia = async () => { const e = new Error('no'); e.name = 'NotAllowedError'; throw e; }; },
  });
  await signIn(page, 'jo@example.com');
  await page.goto(LOCAL + '/business/scan/');
  await page.click('#sc-panel-actions button >> nth=0');
  await page.waitForSelector('#sc-panel-title:text("camera blocked.")');
  assert.equal(await page.locator('#sc-panel-actions button', { hasText: 'type a code' }).count(), 1);
  // manual: wrong digits answer invalid_code
  await page.click('#sc-manual');
  await page.fill('#sc-code', '1111 2222');
  await page.click('#sc-find');
  await page.waitForSelector('#sc-again');
  assert.match(await page.locator('#sc-sheet').innerText(), /isn’t a Cupd\. code/);
  await page.click('#sc-again');
  await ctx.setOffline(true);
  await page.evaluate(() => window.dispatchEvent(new Event('offline')));
  assert.match(await page.locator('#sc-hint').innerText(), /offline/);
  assert.equal(await page.locator('#sc-net').getAttribute('class'), 'sc-net off');
  await ctx.setOffline(false);
  await ctx.close();
});

test('scanner: a failed stamp can be retried with the same key and is counted once', async () => {
  const { ctx, page } = await open({ width: 390, height: 844 });
  await signIn(page, 'jo@example.com');
  await page.goto(LOCAL + '/business/scan/');
  await page.waitForSelector('#sc-panel:not([hidden])');
  const tok = await page.evaluate(() => window.CupdBizService.dev.issueToken('c-0007'));
  await page.evaluate((c) => window.CupdBizScanner.lookUp(c), tok.code);
  await page.waitForSelector('[data-act="stamp"]');
  await page.evaluate(() => window.CupdBizService.dev.failNext('network'));
  await page.click('[data-act="stamp"][data-n="1"]');
  await page.waitForSelector('.sc-flash');
  assert.match(await page.locator('.sc-flash').innerText(), /won’t be counted twice/);
  await page.click('[data-act="stamp"][data-n="1"]');
  await page.waitForSelector('#sc-confirm:not([hidden])');
  const ledger = await S(page, 'ledger', 'b-cupd', {});
  assert.ok(ledger.entries.every((e) => !('customer' in e) && /^[0-9A-Z]{6}$/.test(e.card_ref)), 'outside a live scan a card is only a card_ref (§11.5)');
  assert.equal(ledger.entries.filter((e) => e.card_ref === ledger.entries[0].card_ref && e.type === 'stamp' && Date.now() - new Date(e.created_at) < 60000).length, 1);
  await ctx.close();
});

/* -------------------------------------------------------------- dashboard */

test('dashboard: Owner, Editor and Treats Staff see the right things', async () => {
  const { ctx, page, errors } = await open();
  // Treats Staff: no dashboard, straight to the scanner; stamps shows only their own shift
  await signIn(page, 'jo@example.com');
  await page.goto(LOCAL + '/business/app/');
  await page.waitForURL('**/business/scan/**');
  await page.goto(LOCAL + '/business/app/transactions/');
  await loaded(page);
  assert.match(await page.locator('#ap-content').innerText(), /last 12 hours/);
  assert.deepEqual(await page.locator('.ap-rail nav a').allInnerTexts(), ['Stamps & rewards', 'My cafés']);
  assert.equal((await S(page, 'treatsSummary', 'b-cupd')).code, 'forbidden');
  assert.equal((await S(page, 'profileGet', 'cafe-cupd')).code, 'forbidden', 'Treats Staff can’t edit the café profile');
  assert.equal((await S(page, 'treatsStatus', 'b-cupd')).current_period_end, undefined, 'staff see the Treats state only');
  // Editor at Cupd Café Quay: profile and insights; no team, Treats set-up or billing
  await page.evaluate(() => window.CupdBizService.signOut());
  await signIn(page, 'manager@example.com');
  await loaded(page);
  const links = await page.locator('.ap-rail nav a').allInnerTexts();
  assert.ok(links.includes('Café profile') && links.includes('Insights'));
  for (const no of ['Billing', 'Team', 'Treats card']) assert.ok(!links.includes(no), 'Editors don’t see ' + no);
  assert.match(await page.locator('.ap-rail-foot').innerText(), /Editor/);
  assert.equal((await S(page, 'treatsCheckout', 'b-quay')).code, 'forbidden');
  assert.equal((await S(page, 'teamList', 'b-quay')).code, 'forbidden');
  assert.equal((await S(page, 'programme', 'b-quay')).code, 'forbidden', 'only owners set up Treats');
  assert.equal((await S(page, 'profileGet', 'cafe-cupd')).code, 'forbidden', 'roles are per café');
  assert.equal((await S(page, 'profileGet', 'cafe-cupd-quay')).ok, true);
  assert.equal((await S(page, 'profileHistory', 'cafe-cupd-quay')).ok, true, 'Editors can see who changed what');
  // Owner of two cafés: the Quay has no Treats, so its Treats pages offer to start it
  await page.evaluate(() => window.CupdBizService.signOut());
  await signIn(page, 'owner@example.com');
  await page.evaluate(() => localStorage.setItem('cupd-biz-business', 'b-quay'));
  await page.goto(LOCAL + '/business/app/programme/');
  await page.waitForSelector('.lock');
  assert.match(await page.locator('.lock').innerText(), /Treats isn’t on for Cupd Café Quay/);
  assert.equal(await page.locator('.lock a[href="/business/app/billing/"]').count(), 1, 'Owners can start Treats');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('dashboard: overview, Treats members and analytics show this café’s numbers only, without customer names', async () => {
  const { ctx, page, errors } = await open({ width: 1440 });
  await signIn(page);
  await page.evaluate(() => localStorage.setItem('cupd-biz-business', 'b-cupd'));
  await page.goto(LOCAL + '/business/app/');
  await loaded(page);
  assert.equal(await page.locator('.ap-dev').textContent(), 'private preview · fictional data');
  assert.equal(await page.locator('.ov-phone .cp-phone').count(), 1, 'shows the published profile');
  await page.goto(LOCAL + '/business/app/customers/');
  await loaded(page);
  const main = await page.locator('main').innerText();
  assert.doesNotMatch(main, /Jamie/, 'no customer names outside a live scan (§11.5)');
  const ledger = await S(page, 'ledger', 'b-cupd', { limit: 5 });
  await page.fill('#cu-ref', 'zz');
  await page.click('#cu-form button[type="submit"]');
  await page.waitForFunction(() => document.getElementById('cu-err').textContent.length > 0);
  assert.match(await page.locator('#cu-err').innerText(), /6 letters/);
  await page.fill('#cu-ref', ledger.entries[0].card_ref.toLowerCase());
  await page.click('#cu-form button[type="submit"]');
  await page.waitForSelector('dialog.drawer');
  const d = await page.locator('dialog.drawer').innerText();
  assert.match(d, new RegExp('Card #' + ledger.entries[0].card_ref), 'refs are shown with # (v2.5.1)');
  assert.doesNotMatch(d, /Jamie|Little Fern|North Pour/, 'history never shows names or other cafés');
  assert.equal((await S(page, 'customerHistory', 'b-cupd', 'ZZZZZZ')).code, 'not_found');
  await page.click('dialog.drawer button[value=""]');
  await page.goto(LOCAL + '/business/app/analytics/');
  await loaded(page);
  await page.click('[data-r="90"]');
  await page.waitForFunction(() => document.querySelectorAll('.chart').length >= 3);
  for (const fig of await page.locator('figure.chart:has(.bars)').all()) {
    assert.equal(await fig.locator('.bar').count(), await fig.locator('tbody tr').count());
  }
  assert.doesNotMatch(await page.locator('main').innerText(), /Alex Morgan|Sam Kelly|Jo Byrne/, 'staff appear by username');
  await page.goto(LOCAL + '/business/app/insights/');
  await loaded(page);
  assert.match(await page.locator('main').innerText(), /fewer than 5|Fewer than 5/i);
  const ins = await S(page, 'cafeInsights', 'cafe-cupd');
  for (const v of Object.values(ins.rating.by_score)) assert.ok(v === null || v === 0 || v >= 5, 'counts 1–4 are suppressed');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('dashboard: programme saves, validates and previews', async () => {
  const { ctx, page, errors } = await open({ width: 1440 });
  await signIn(page);
  await page.goto(LOCAL + '/business/app/programme/');
  await loaded(page);
  await page.click('.stepper:has(#pg-req) button[data-d="1"]');
  assert.match(await page.locator('.pv-foot').innerText(), /of 9/);
  assert.equal(await page.isVisible('#pg-save'), true);
  await page.fill('#rw-n-0', '');
  await page.click('#pg-submit');
  assert.match(await page.locator('.toast').innerText(), /Name reward 1/);
  await page.fill('#rw-n-0', 'Slice of cake');
  assert.equal(await page.locator('#pg-fg-t, #pg-logo, #pg-dn').count(), 0, 'card branding is retired (D8)');
  assert.match(await page.locator('#pg-look').innerText(), /café profile/);
  assert.match(await page.locator('.pv-name').innerText(), /Cupd Café/);
  await page.click('#pg-submit');
  await page.waitForSelector('.toast:text("Programme saved.")');
  const pg = await S(page, 'programme', 'b-cupd');
  assert.equal(pg.programme.stamps_required, 9);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('dashboard: the ledger searches by card reference only (v2.5.0 p_card_ref)', async () => {
  const { ctx, page, errors } = await open({ width: 1440 });
  await signIn(page);
  const all = await S(page, 'ledger', 'b-cupd', { limit: 100 });
  const ref = all.entries[0].card_ref;
  const one = await S(page, 'ledger', 'b-cupd', { card_ref: '#' + ref.toLowerCase(), limit: 100 });
  assert.ok(one.entries.length > 0 && one.entries.every((e) => e.card_ref === ref), 'normalised: # and case');
  assert.equal((await S(page, 'ledger', 'b-cupd', { search: String(all.entries[0].id), limit: 100 })).entries.length, all.entries.length, 'the old search filter is gone');
  await page.goto(LOCAL + '/business/app/transactions/');
  await loaded(page);
  assert.match(await page.getAttribute('#tx-q', 'placeholder'), /card reference/);
  assert.doesNotMatch(await page.getAttribute('#tx-q', 'placeholder'), /entry/);
  await page.fill('#tx-q', 'ABC');
  await page.waitForSelector('#tx-q-hint:text("6 letters or numbers")');
  await page.fill('#tx-q', ref.toLowerCase());
  await page.waitForFunction(() => document.getElementById('tx-q-hint').textContent === '');
  await page.waitForFunction((r) => { const c = [...document.querySelectorAll('#tx-rows tr')]; return c.length && c.every((tr) => tr.innerText.includes(r)); }, ref);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('dashboard: reversals need a reason and keep the original entry', async () => {
  const { ctx, page } = await open({ width: 1440 });
  await signIn(page);
  await page.goto(LOCAL + '/business/app/transactions/');
  await loaded(page);
  await page.waitForSelector('[data-rev]');
  const id = +(await page.getAttribute('[data-rev] >> nth=0', 'data-rev'));
  await page.click('[data-rev] >> nth=0');
  await page.click('dialog button[value="go"]');
  assert.match(await page.locator('#rv-err').innerText(), /at least 3 characters/);
  await page.fill('#rv-why', 'stamped twice by mistake');
  await page.click('dialog button[value="go"]');
  await page.waitForSelector('.toast');
  const l = await S(page, 'ledger', 'b-cupd', {});
  const rev = l.entries.find((e) => e.reverses_entry_id === id);
  assert.ok(rev, 'reversal recorded'); assert.equal(rev.reason, 'stamped twice by mistake');
  assert.equal(l.entries.find((e) => e.id === id)?.reversed ?? true, true, 'original kept, marked reversed');
  await page.click('[data-tab="audit"]');
  await page.waitForSelector('#tx-audit tbody tr');
  assert.match(await page.locator('#tx-audit').innerText(), /stamped twice by mistake/);
  await ctx.close();
});

test('team: owners invite by email with a role; the token never reaches the café; the last owner stays', async () => {
  const { ctx, page, errors } = await open();
  await signIn(page);
  await page.evaluate(() => localStorage.setItem('cupd-biz-business', 'b-cupd'));
  await page.goto(LOCAL + '/business/app/staff/');
  await loaded(page);
  assert.equal((await S(page, 'inviteByEmail', 'b-cupd', 'not-an-email', 'editor')).code, 'invalid_email');
  assert.equal((await S(page, 'inviteByEmail', 'b-cupd', 'x@example.com', 'manager')).code, 'invalid_role', 'there is no manager role');
  await page.click('#st-add');
  await page.fill('#inv-em', 'new.editor@example.com');
  await page.check('input[name="role"][value="editor"]');
  await page.click('dialog button[value="go"]');
  await page.waitForSelector('.toast:has-text("Invitation sent to new.editor@example.com")');
  const team = await S(page, 'teamList', 'b-cupd');
  const inv = team.invitations.find((i) => i.role === 'editor');
  assert.ok(inv && !JSON.stringify(team).includes('devtok-'), 'invitation listed without its token');
  assert.equal((await S(page, 'inviteByEmail', 'b-cupd', 'new.editor@example.com', 'editor')).code, 'already_invited');
  // two Editors per café, free, counting open invitations (contract v2.3.0)
  const before = team.members.filter((m) => m.role === 'editor').length + team.invitations.filter((i) => i.role === 'editor').length;
  for (let n = before; n < 2; n++) assert.equal((await S(page, 'inviteByEmail', 'b-cupd', `editor${n}@example.com`, 'editor')).ok, true);
  const over = await S(page, 'inviteByEmail', 'b-cupd', 'third.editor@example.com', 'editor');
  assert.equal(over.code, 'editor_limit');
  assert.equal(over.limit, 2);
  assert.equal((await S(page, 'inviteByEmail', 'b-cupd', 'barista2@example.com', 'barista')).ok, true, 'Treats Staff are not counted');
  // several owners: one can step down while another remains, but never the last
  const chris = team.members.find((m) => m.username === 'chris.demo');
  assert.equal((await S(page, 'setMemberRole', team.me, 'editor')).code, 'cannot_change_self');
  assert.equal((await S(page, 'removeMember', chris.member_id)).ok, true);
  assert.equal((await S(page, 'removeMember', team.me)).code, 'last_owner');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('billing: one Treats subscription per café; Treats turns on only after the (simulated) webhook', async () => {
  const { ctx, page, errors } = await open({ width: 1440 });
  await signIn(page);
  await page.goto(LOCAL + '/business/app/billing/');
  await loaded(page);
  assert.match(await page.locator('.ap-test').textContent(), /Test mode · no real payments/);
  const text = await page.locator('#ap-content').innerText();
  assert.match(text, /£19\.99 a month for each café\. No trial/);
  assert.doesNotMatch(text, /VAT/, 'no VAT wording while vat_inclusive is null');
  assert.equal((await S(page, 'treatsCheckout', 'b-cupd')).code, 'already_subscribed', 'no duplicate for a café with Treats');
  // start Treats at the Quay
  await page.click('[data-start="b-quay"]');
  assert.match(await page.locator('dialog').innerText(), /Cupd Café Quay[\s\S]*£19\.99 a month/);
  await page.click('dialog button[value="go"]');
  await page.waitForURL('**/billing/checkout/?session=cs_test_*');
  await page.waitForSelector('#co-card');
  const again = await S(page, 'treatsCheckout', 'b-quay');
  assert.equal(again.ok, true); assert.match(again.url, new RegExp(new URL(page.url()).searchParams.get('session')), 'an open checkout is reused, not duplicated');
  await page.fill('#co-card', '4000 0000 0000 0002');
  await page.click('.co-btn');
  await page.waitForFunction(() => document.getElementById('co-err').textContent.length > 0);
  assert.match(await page.locator('#co-err').innerText(), /declined/);
  await page.fill('#co-card', '4242 4242 4242 4242');
  await page.click('.co-btn');
  await page.waitForURL('**/billing/?checkout=success&business_id=b-quay');
  await loaded(page);
  // the return page never turns Treats on by itself
  assert.equal((await S(page, 'treatsStatus', 'b-quay')).confirming, true, 'not entitled until the webhook');
  assert.match(await page.locator('#ap-content').innerText(), /Confirming/);
  await page.waitForSelector('#bl-confirm.banner-good', { timeout: 15000 });
  assert.equal((await S(page, 'treatsStatus', 'b-quay')).state, 'active');
  // cancel in the (simulated) Customer Portal: Treats stays on until the period end
  await page.goto(LOCAL + '/business/app/billing/');
  await loaded(page);
  await page.click('[data-portal="b-quay"]');
  await page.waitForURL('**/billing/portal/?business_id=b-quay');
  page.once('dialog', (d) => d.accept());
  await Promise.all([page.waitForURL('**/billing/?portal=return&business_id=b-quay'), page.click('#pt-cancel')]);
  await loaded(page);
  assert.match(await page.locator('#ap-content').innerText(), /Back from Stripe[\s\S]*Ends on/);
  const st = await S(page, 'treatsStatus', 'b-quay');
  assert.equal(st.cancel_at_period_end, true); assert.equal(st.state, 'active');
  await page.evaluate(() => window.CupdBizService.dev.endTreats('b-quay'));
  assert.equal((await S(page, 'treatsStatus', 'b-quay')).state, 'honour');
  const me = await S(page, 'me');
  assert.equal(me.businesses.find((x) => x.id === 'b-quay').role, 'owner', 'ending Treats never removes ownership');
  assert.equal((await S(page, 'profileGet', 'cafe-cupd-quay')).ok, true, 'the free profile still works');
  // a cancelled checkout charges nothing and says so
  await page.goto(LOCAL + '/business/app/billing/?checkout=cancelled&business_id=b-quay');
  await loaded(page);
  assert.match(await page.locator('#ap-content').innerText(), /Checkout cancelled\. Nothing was charged/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('billing: a failed payment flags the café but keeps the profile; checkout is refused on the live site', async () => {
  const { ctx, page, errors } = await open({ width: 1440 });
  await signIn(page);
  await page.evaluate(() => { localStorage.setItem('cupd-biz-business', 'b-cupd'); return window.CupdBizService.dev.setPastDue('b-cupd'); });
  await page.goto(LOCAL + '/business/app/');
  await loaded(page);
  assert.match(await page.locator('.banner-bad').innerText(), /payment failed[\s\S]*café profile isn’t affected/i);
  await page.goto(LOCAL + '/business/app/billing/');
  await loaded(page);
  assert.match(await page.locator('.bl-locs').innerText(), /couldn’t take the last payment/);
  await page.evaluate(() => window.CupdBizService.dev.restoreTreats('b-cupd'));
  assert.deepEqual(errors, []);
  await ctx.close();
  const cfg = await loadConfig();
  assert.equal(cfg.billing.checkoutEnabled, false, 'real checkout stays off until approved');
  assert.equal(cfg.billing.stripeMode, 'test');
  assert.deepEqual(Object.keys(cfg.pricing.plans).sort(), ['free', 'treats']);
  assert.equal(cfg.pricing.plans.treats.amount, 1999);
});

test('claim and invitation: a new owner waits for review, then gets a free profile; an invitation is accepted from My cafés', async () => {
  const { ctx, page, errors } = await open({ width: 1440 });
  await signIn(page, 'new@example.com');
  await page.waitForURL('**/business/app/cafes/');
  await loaded(page);
  assert.match(await page.locator('.welcome').innerText(), /Your claim is with us/);
  assert.match(await page.locator('.claims').innerText(), /Corner Cup[\s\S]*Kiln Coffee House[\s\S]*more information/);
  // refusals come from the server, with the contract's codes
  const found = await S(page, 'cafeSearch', 'cupd');
  const taken = found.cafes.find((c) => c.claimed);
  assert.ok(taken, 'a claimed café is in the results');
  assert.equal((await S(page, 'submitClaim', taken.cafe_id, 'X Ltd', 'x@example.com', '')).code, 'cafe_already_claimed');
  assert.equal((await S(page, 'submitClaim', 'cafe-corner', 'X Ltd', 'x@example.com', '')).code, 'claim_already_pending');
  assert.equal((await S(page, 'submitClaim', 'cafe-tidewater', 'X Ltd', 'x@example.com', 'n'.repeat(1001))).code, 'note_too_long');
  assert.equal((await S(page, 'submitClaim', 'cafe-kiln', 'Kiln Coffee House', 'hello@kiln.example', 'Call us on the café number.')).ok, true, 'a claim that needed more information can be sent again');
  // Cupd. approves (simulated): the new owner gets a free profile, not Treats
  await page.reload(); await loaded(page);
  await page.click('[data-dev="approveClaim"][data-id="claim-1"]');
  await page.waitForSelector('[data-open][data-to="/business/app/onboarding/"]');
  await Promise.all([page.waitForURL('**/business/app/onboarding/'), page.click('[data-open][data-to="/business/app/onboarding/"]')]);
  await loaded(page);
  const me = await S(page, 'me');
  const corner = me.businesses.find((x) => x.cafe_id === 'cafe-corner');
  assert.equal(corner.role, 'owner');
  assert.equal(corner.treats.state, 'none', 'an approved claim is a free profile, not a paid plan');
  // the invitation from Little Fern, accepted without a token
  await page.goto(LOCAL + '/business/app/cafes/');
  await loaded(page);
  await page.click('[data-accept]');
  let me2 = null;
  for (let i = 0; i < 60 && !(me2 && me2.businesses.some((x) => x.id === 'b-fern')); i++) {
    await page.waitForTimeout(100);
    try { await page.waitForLoadState('load'); me2 = await S(page, 'me'); } catch { /* the page reloaded mid-call */ }
  }
  assert.equal(me2.businesses.find((x) => x.id === 'b-fern').role, 'editor');
  assert.equal(me2.invitations.length, 0);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('invite email_mismatch (Hide My Email): both fixes are offered; changing the account email needs verification, then the invite can be accepted', async () => {
  const { ctx, page, errors } = await open({ width: 390 });
  await signIn(page, 'owner@example.com');
  const inv = await S(page, 'inviteByEmail', 'b-cupd', 'alex.real@example.com', 'editor');
  assert.equal(inv.ok, true);
  const mail = await page.evaluate((id) => window.CupdBizService.dev.inviteEmail(id), inv.invitation_id);
  // the invitee's Cupd. account has a different (relay) address
  await page.evaluate(() => window.CupdBizService.signOut());
  await signIn(page, 'manager@example.com');
  const before = (await S(page, 'me')).user;
  await page.goto(LOCAL + mail.link);
  await page.waitForSelector('[data-yes]');
  await page.click('[data-yes]');
  await page.waitForSelector('[data-ce]');
  const txt = await page.locator('main').innerText();
  assert.match(txt, /different email address/);
  assert.match(txt, /Ask the café to invite the address above/);
  assert.match(txt, /Change your Cupd\. account email/);
  // refused inputs change nothing
  await page.fill('#ce-em', 'not-an-email');
  await page.click('[data-ce] button[type="submit"]');
  await page.waitForSelector('[data-ce-msg] .cf-alert');
  assert.equal((await S(page, 'changeEmail', 'owner@example.com')).code, 'email_in_use', 'cannot take another account\'s address');
  assert.equal((await S(page, 'me')).user.email, before.email, 'nothing changes before verification');
  // the second fix: change the email, open the verification link, accept
  await page.fill('#ce-em', 'alex.real@example.com');
  await page.click('[data-ce] button[type="submit"]');
  await page.waitForSelector('[data-ce-msg] [data-dev-new]');
  assert.match(await page.locator('[data-ce-msg]').innerText(), /Check both inboxes/);
  const curLink = await page.getAttribute('[data-dev-cur]', 'href'), newLink = await page.getAttribute('[data-dev-new]', 'href');
  assert.equal((await S(page, 'me')).user.email, before.email, 'still unchanged until the links are opened');
  // Secure email change: the new address alone is not enough
  await page.goto(LOCAL + newLink);
  await page.waitForSelector('main .cf-alert:has-text("One more step")');
  assert.equal(new URL(page.url()).hash, '', 'the link is tidied from the address bar');
  assert.equal((await S(page, 'me')).user.email, before.email, 'one of two confirmations changes nothing');
  await page.goto(LOCAL + curLink);
  await page.waitForSelector('main .cf-alert:has-text("Your email address is changed")');
  await page.waitForURL(/\/cafes\/invite\//, { timeout: 8000 });
  await page.waitForSelector('[data-yes]');
  await page.click('[data-yes]');
  await page.waitForSelector('main .cf-alert:has-text("on the team at Cupd Café")');
  const me = await S(page, 'me');
  assert.equal(me.user.email, 'alex.real@example.com');
  assert.equal(me.businesses.find((x) => x.id === 'b-cupd').role, 'editor');
  await page.evaluate(() => window.CupdBizService.signOut());
  assert.equal((await S(page, 'changeEmail', 'x@example.com')).code, 'not_signed_in', 'signed-out callers are refused');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('confirm page: Supabase email_change halfway message and expired links (v2.5.1)', async () => {
  const { ctx, page, errors } = await open({ width: 390 });
  await page.goto(LOCAL + '/cafes/confirm/#message=Confirmation+link+accepted.+Please+proceed+to+confirm+link+sent+to+the+other+email');
  await page.waitForSelector('main .cf-alert:has-text("One more step")');
  assert.equal(new URL(page.url()).hash, '');
  await page.goto(LOCAL + '/cafes/confirm/#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired');
  await page.waitForSelector('main .cf-alert:has-text("expired")');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('media: removing an already-removed item is fine (v2.5.1); someone else\'s is still refused', async () => {
  const { ctx, page } = await open({ width: 1440 });
  await signIn(page);
  const p = await S(page, 'profileGet', 'cafe-cupd');
  const m = p.media[0];
  assert.ok(m, 'seed has media');
  assert.equal((await S(page, 'mediaRemove', m.media_id)).ok, true);
  assert.equal((await S(page, 'mediaRemove', m.media_id)).ok, true, 'idempotent');
  assert.equal((await S(page, 'mediaRemove', 'no-such-media')).code, 'not_found');
  await ctx.close();
});

test('invite link: the token leaves the URL before any request, is never sent anywhere, and needs the invited email', async () => {
  const seen = [];
  const { ctx, page, errors } = await open({ width: 390, onRequest: async (route, url) => { seen.push(url.href); return false; } });
  await signIn(page, 'owner@example.com');
  const inv = await page.evaluate(() => window.CupdBizService.inviteByEmail('b-cupd', 'manager@example.com', 'editor'));
  assert.equal(inv.ok, true);
  const mail = await page.evaluate((id) => window.CupdBizService.dev.inviteEmail(id), inv.invitation_id);
  const token = mail.link.split('#t=')[1];
  assert.match(mail.link, /^\/cafes\/invite\/#t=/);
  // the wrong account: refused, nothing joined
  await page.goto(LOCAL + mail.link);
  await page.waitForLoadState('load');
  assert.equal(new URL(page.url()).hash, '', 'the token is stripped from the address bar');
  assert.ok(!seen.some((u) => u.includes(token)), 'the token is never in a request');
  await page.waitForSelector('[data-yes]');
  assert.match(await page.locator('main').innerText(), /Cupd Café[\s\S]*Editor[\s\S]*Signed in as\s*owner@example\.com/);
  await page.click('[data-yes]');
  await page.waitForSelector('[data-out]');
  assert.match(await page.locator('main').innerText(), /signed in as owner@example\.com/i);
  assert.equal((await S(page, 'teamList', 'b-cupd')).members.filter((m) => m.username === 'alex.demo').length, 1, 'nobody joined');
  // the invited account accepts
  await page.click('[data-out]');
  await page.waitForSelector('#a-em');
  await page.fill('#a-em', 'manager@example.com');
  await page.fill('#a-pw', 'cupd-demo');
  await page.click('form:has(#a-em) button[type="submit"]');
  await page.waitForSelector('[data-yes]');
  await page.click('[data-yes]');
  await page.waitForSelector('main .cf-alert:has-text("on the team at Cupd Café")');
  const me = await S(page, 'me');
  assert.equal(me.businesses.find((x) => x.id === 'b-cupd').role, 'editor');
  assert.equal(await page.evaluate(() => sessionStorage.getItem('cupd.invite_token')), null, 'the token is deleted after use');
  assert.ok(!seen.some((u) => u.includes(token)));
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('profile: save and publish goes live at once with a version check; bad input is refused like the server', async () => {
  const { ctx, page, errors } = await open({ width: 1440 });
  await signIn(page);
  await page.evaluate(() => localStorage.setItem('cupd-biz-business', 'b-cupd'));
  await page.goto(LOCAL + '/business/app/profile/');
  await loaded(page);
  const v0 = (await S(page, 'profileGet', 'cafe-cupd')).version;
  await page.fill('textarea[data-k="description"]', 'Small-batch coffee and good bakes on Market Street.');
  await page.click('#pf-save');
  await page.waitForSelector('.toast:has-text("live in the Cupd. app")');
  const pr = await S(page, 'profileGet', 'cafe-cupd');
  assert.equal(pr.version, v0 + 1);
  assert.equal(pr.fields.description, 'Small-batch coffee and good bakes on Market Street.');
  const pub = await S(page, 'cafePublicProfile', 'cafe-cupd');
  assert.equal(pub.fields.description, pr.fields.description, 'no draft: what was saved is what app users see');
  const hist = await S(page, 'profileHistory', 'cafe-cupd');
  assert.deepEqual(hist.revisions[0].changed_fields, ['description']); assert.equal(hist.revisions[0].actor_username, 'alex.demo');
  // someone else saved in between
  assert.equal((await S(page, 'profileSave', 'cafe-cupd', { story: 'x' }, v0)).code, 'version_conflict');
  const v = pr.version;
  assert.equal((await S(page, 'profileSave', 'cafe-cupd', { website_url: 'http://insecure.example' }, v)).code, 'invalid_website_url');
  assert.equal((await S(page, 'profileSave', 'cafe-cupd', { description: 'x'.repeat(601) }, v)).code, 'invalid_description');
  assert.equal((await S(page, 'profileSave', 'cafe-cupd', { socials: { instagram: 'bad handle!' } }, v)).code, 'invalid_socials');
  assert.equal((await S(page, 'profileSave', 'cafe-cupd', { menu: [] }, v)).code, 'invalid_field', 'there is no typed menu');
  const late = { weekly: [{ day: 5, opens: '18:00', closes: '01:00' }], notes: '' };
  assert.equal((await S(page, 'profileSave', 'cafe-cupd', { opening_hours: late }, v)).ok, true, 'closing after midnight is allowed');
  // media: begin → upload → finish; quotas and types are checked
  assert.equal((await S(page, 'mediaBegin', 'cafe-cupd', 'gallery', 'image/gif', 1000)).code, 'invalid_mime');
  assert.equal((await S(page, 'mediaBegin', 'cafe-cupd', 'menu_pdf', 'application/pdf', 11 * 1024 * 1024)).code, 'too_large');
  const b = await S(page, 'mediaBegin', 'cafe-cupd', 'gallery', 'image/webp', 1000);
  assert.equal((await S(page, 'mediaFinish', b.media_id, 10, 10)).code, 'not_found', 'nothing to finish before the upload');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('onboarding: practice codes land on a hidden practice card, never in Treats figures', async () => {
  const { ctx, page } = await open();
  await signIn(page);
  const before = await S(page, 'stats', 'b-cupd', {});
  const sumBefore = await S(page, 'treatsSummary', 'b-cupd');
  const p = await S(page, 'issuePracticeCode', 'l-cupd');
  assert.equal(p.practice, true);
  const r = await S(page, 'scan', p.code, 'l-cupd');
  assert.equal(r.practice, true);
  const a = await S(page, 'addStamps', r.session_id, 1, await page.evaluate(() => window.CupdBizService.newKey()));
  assert.equal(a.ok, true);
  const after = await S(page, 'stats', 'b-cupd', {});
  assert.equal(after.totals.stamps_issued, before.totals.stamps_issued, 'practice stamps are not counted');
  assert.equal((await S(page, 'treatsSummary', 'b-cupd')).members_total, sumBefore.members_total, 'nor is the practice card');
  assert.equal((await S(page, 'ledger', 'b-cupd', { limit: 1 })).entries[0].practice, false);
  assert.equal((await S(page, 'ledger', 'b-cupd', { limit: 1, include_practice: true })).entries[0].practice, true);
  assert.equal((await S(page, 'scan', p.code, 'l-fern')).code, 'forbidden', 'and only at its own café');
  await ctx.close();
});

test('login: wrong password is refused; the return path is an allowlist kept in this tab, never a URL parameter', async () => {
  const { ctx, page } = await open();
  await page.goto(LOCAL + '/business/login/');
  await page.waitForSelector('#lg-demo:not([hidden])');
  await page.fill('#lg-email', 'owner@example.com');
  await page.fill('#lg-pw', 'wrong');
  await page.click('#lg-go');
  await page.waitForSelector('#lg-err:not([hidden])');
  assert.match(await page.locator('#lg-err').innerText(), /don’t match/);
  // a hostile ?next= is ignored; so is a hostile stored value
  await page.goto(LOCAL + '/business/login/?next=https://evil.example/');
  await page.evaluate(() => sessionStorage.setItem('cupd.next', '//evil.example/'));
  await page.waitForSelector('#lg-demo:not([hidden])');
  await page.fill('#lg-email', 'owner@example.com');
  await page.fill('#lg-pw', 'cupd-demo');
  await page.click('#lg-go');
  for (let i = 0; i < 100 && /\/login\//.test(page.url()); i++) await page.waitForTimeout(100);
  assert.equal(new URL(page.url()).href, LOCAL + '/business/app/', 'hostile return paths go home');
  // signed out, a private page sends you to sign in and back
  await page.waitForFunction(() => window.CupdBizService);
  await page.evaluate(() => window.CupdBizService.signOut());
  await page.goto(LOCAL + '/business/app/staff/');
  await page.waitForURL('**/business/login/');
  assert.equal(await page.evaluate(() => sessionStorage.getItem('cupd.next')), '/business/app/staff/');
  await ctx.close();
});

test('adapter: contract v2.6.0, covers every operation the pages use, holds no keys; CSP never uses a wildcard', async () => {
  const src = await readFile(join(ROOT, 'business/assets/service/supabase-adapter.js'), 'utf8');
  const ctx = { location: { origin: LOCAL }, localStorage: { getItem: () => null, setItem() {} }, console };
  ctx.window = ctx; vm.runInNewContext(src, ctx);
  const A = ctx.CupdBizSupabaseAdapter;
  assert.equal(A.contract, '2.6.0');
  const api = A.create({});
  const fx = [...(await readFile(join(ROOT, 'business/assets/service/fixtures.js'), 'utf8')).matchAll(/^  api\.([A-Za-z0-9]+) = function/gm)].map((m) => m[1]);
  assert.deepEqual(fx.filter((k) => !(k in api)), [], 'every fixture operation has a real mapping');
  assert.equal(api.profileGet('cafe-x').code, 'not_configured', 'unconfigured, it refuses instead of guessing');
  assert.doesNotMatch(src, /service_role|sk_(live|test)_|whsec_|eyJ[A-Za-z0-9_-]{20,}/, 'no secrets');
  for (const fn of ['get_my_cafe_memberships', 'business_invite_by_email', 'cafe_profile_save', 'cafe_media_begin_upload', 'business_treats_status', 'cafe_insights', 'submit_cafe_claim', 'business_member_history']) assert.match(src, new RegExp("'" + fn + "'"));
  assert.doesNotMatch(src, /business_loyalty_members|business_invite_member|p_card_id/, 'v1-only names are gone');
  const pages = [...PUBLIC, ...PRIVATE, '/cafes/invite/', '/cafes/confirm/', '/cafes/reset/'];
  for (const p of pages) {
    const html = await readFile(join(ROOT, p, 'index.html'), 'utf8').catch(() => '');
    const csp = (html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/) || [])[1] || '';
    assert.doesNotMatch(csp, /\*/, p + ' CSP has a wildcard');
  }
});

test('next.js: only the allowlisted relative paths survive', async () => {
  const N = (await import(join(ROOT, 'business/assets/next.js'))).default;
  const good = ['/business/app/', '/business/app/staff/', '/cafes/claim/?cafe=cafe-corner', '/cafes/invite/'];
  const bad = ['//evil.com', '/\\evil.com', 'javascript:alert(1)', '/business/app/%2F%2Fevil.com', 'https://cupd.co.uk/business/app/', '/business/app/@evil.com',
    '/cafes/', '/business/app/../../evil', '/business/app/./x', 'business/app/', '/cafes/claim/?next=http://x', '/cafes/invite/#t=abc', '', null, undefined, 42];
  for (const g of good) assert.equal(N.safe(g), g, g);
  for (const b of bad) assert.equal(N.safe(b), N.HOME, String(b));
});

test('PWA: manifest starts at the scanner inside /business/; the service worker never caches data', async () => {
  const m = JSON.parse(await readFile(join(ROOT, 'business/manifest.webmanifest'), 'utf8'));
  assert.equal(m.scope, '/business/');
  assert.match(m.start_url, /^\/business\/scan\//);
  assert.equal(m.display, 'standalone');
  const sw = await readFile(join(ROOT, 'business/sw.js'), 'utf8');
  assert.match(sw, /__dev/);
  assert.match(sw, /origin/, 'other origins (the backend) pass straight through');
  assert.doesNotMatch(sw, /cache\.put\([^)]*(__dev|rpc)/);
});

/* ------------------------------------- Treats Card redemption with phone approval (contract §3a) */

const KEY = (page) => page.evaluate(() => window.CupdBizService.newKey());
const pending = (page) => page.evaluate(() => window.CupdBizService.dev.pendingApprovals());
const answer = (page, id, yes) => page.evaluate(([i, y]) => window.CupdBizService.dev.respondApproval(i, y), [id, yes]);

test('approval: a Treats Card redeems only after the customer approves, once, for the staff member who asked', async () => {
  const { ctx, page } = await open();
  await signIn(page, 'barista@example.com');
  const loc = 'l-cupd';
  // app codes still redeem directly; a Treats Card at an opted-in café goes through approval
  const tok = await page.evaluate(() => window.CupdBizService.dev.issueToken('c-0003'));
  assert.equal((await S(page, 'scan', tok.code, loc)).redeem_via, 'direct');
  const w = await S(page, 'scan', 'CUPD:DEV:P1:c-jamie', loc);
  assert.equal(w.redeem_via, 'approval'); assert.equal(w.can_redeem, false);
  const reward = w.rewards.find((x) => x.available);
  assert.equal((await S(page, 'redeem', w.session_id, reward.id, await KEY(page))).code, 'needs_app_code', 'never directly');
  const before = w.card.balance;
  const key = await KEY(page);
  const req = await S(page, 'requestApproval', w.session_id, reward.id, key);
  assert.equal(req.ok, true); assert.equal(req.status, 'pending');
  assert.equal((await S(page, 'requestApproval', w.session_id, reward.id, key)).duplicate, true, 'same key: same request');
  assert.equal((await S(page, 'requestApproval', w.session_id, reward.id, await KEY(page))).code, 'approval_pending', 'one open request per card');
  // nothing changes until the customer answers
  const ck = await KEY(page);
  assert.equal((await S(page, 'completeApproval', req.request_id, ck)).code, 'approval_pending');
  assert.equal((await S(page, 'approvalStatus', req.request_id)).status, 'pending');
  assert.equal((await answer(page, req.request_id, true)).status, 'approved');
  assert.equal((await answer(page, req.request_id, true)).code, 'already_answered', 'single use');
  assert.equal((await S(page, 'approvalStatus', req.request_id)).status, 'approved');
  const done = await S(page, 'completeApproval', req.request_id, await KEY(page));
  assert.equal(done.ok, true); assert.equal(done.balance, before - reward.stamps_cost);
  assert.equal((await S(page, 'completeApproval', req.request_id, await KEY(page))).code, 'already_redeemed', 'completes once');
  assert.equal((await S(page, 'approvalStatus', req.request_id)).status, 'completed');
  // another staff member can't poll or complete someone else's request
  await page.evaluate(() => window.CupdBizService.signOut());
  await signIn(page, 'owner@example.com');
  assert.equal((await S(page, 'approvalStatus', req.request_id)).code, 'forbidden');
  assert.equal((await S(page, 'completeApproval', req.request_id, await KEY(page))).code, 'forbidden');
  const led = await S(page, 'ledger', 'b-cupd', { limit: 1 });
  assert.equal(led.entries[0].type, 'redeem'); assert.equal(led.entries[0].source, 'wallet_pass'); assert.equal(led.entries[0].via, 'approval');
  await ctx.close();
});

test('approval: declines, opt-out, the flag and practice cards all fall back to the app code', async () => {
  const { ctx, page } = await open();
  await signIn(page, 'barista@example.com');
  const loc = 'l-cupd';
  // three declines in 24 hours pause phone approval for that card
  for (let i = 0; i < 3; i++) {
    const w = await S(page, 'scan', 'CUPD:DEV:P1:c-jamie', loc);
    const req = await S(page, 'requestApproval', w.session_id, w.rewards.find((x) => x.available).id, await KEY(page));
    assert.equal(req.ok, true, 'request ' + (i + 1));
    await answer(page, req.request_id, false);
    assert.equal((await S(page, 'approvalStatus', req.request_id)).status, 'declined');
    assert.equal((await S(page, 'completeApproval', req.request_id, await KEY(page))).code, 'approval_declined');
  }
  const w4 = await S(page, 'scan', 'CUPD:DEV:P1:c-jamie', loc);
  assert.equal((await S(page, 'requestApproval', w4.session_id, w4.rewards.find((x) => x.available).id, await KEY(page))).code, 'approval_paused');
  // a café that hasn't opted in (Little Fern) answers app_code
  const f = await S(page, 'scan', 'CUPD:DEV:P1:c-jamie', 'l-fern');
  assert.equal(f.redeem_via, 'app_code');
  assert.equal((await S(page, 'requestApproval', f.session_id, f.rewards[0].id, await KEY(page))).code, 'needs_app_code');
  // only business-wide owners and managers can change the setting, and it's audited
  assert.equal((await S(page, 'setWalletApproval', 'b-cupd', false)).code, 'forbidden');
  await page.evaluate(() => window.CupdBizService.signOut());
  await signIn(page, 'owner@example.com');
  assert.equal((await S(page, 'setWalletApproval', 'b-cupd', false)).wallet_approval_enabled, false);
  const audit = await S(page, 'auditEntries', 'b-cupd');
  assert.ok(audit.entries.some((a) => /Phone approval switched off/.test(a.detail)));
  assert.equal((await S(page, 'scan', 'CUPD:DEV:P1:c-0002', loc)).redeem_via, 'app_code');
  await S(page, 'setWalletApproval', 'b-cupd', true);
  // the server flag off: no approval anywhere
  await page.evaluate(() => window.CupdBizService.dev.setApprovalFlag('off'));
  const off = await S(page, 'scan', 'CUPD:DEV:P1:c-0002', loc);
  assert.equal(off.redeem_via, 'app_code');
  assert.equal((await S(page, 'requestApproval', off.session_id, 'r-x', await KEY(page))).code, 'feature_unavailable');
  await page.evaluate(() => window.CupdBizService.dev.setApprovalFlag('allowlist'));
  // practice cards never use phone approval
  const pc = await S(page, 'issuePracticeCode', loc);
  const ps = await S(page, 'scan', pc.code, loc);
  assert.equal(ps.redeem_via, 'direct');
  assert.equal((await S(page, 'requestApproval', ps.session_id, 'r-x', await KEY(page))).code, 'practice_use_app_code');
  await ctx.close();
});

test('approval: the scanner waits for the customer, redeems on approve and explains a decline', async () => {
  const { ctx, page, errors } = await open({ width: 390, height: 844 });
  await signIn(page, 'barista@example.com');
  await page.waitForURL('**/business/scan/**');
  await page.waitForSelector('.sc-loc-opt');
  await page.click('.sc-loc-opt[data-id="l-cupd"]');
  await page.waitForSelector('#sc-panel:not([hidden])');
  // decline first
  await page.evaluate(() => window.CupdBizScanner.lookUp('CUPD:DEV:P1:c-jamie'));
  await page.waitForSelector('[data-act="approve"]');
  assert.match(await page.locator('#sc-sheet').innerText(), /approves on their phone/);
  await page.click('[data-act="approve"] >> nth=0');
  await page.waitForSelector('#sc-sheet[data-kind="waiting"]');
  assert.match(await page.locator('#sc-sheet').innerText(), /waiting for Jamie \(demo\)\.[\s\S]*Nothing is redeemed until they do/);
  let reqs = await pending(page);
  assert.equal(reqs.length, 1);
  await answer(page, reqs[0].id, false);
  await page.waitForSelector('#sc-again');
  assert.match(await page.locator('#sc-sheet').innerText(), /not approved\.[\s\S]*Nothing was redeemed/);
  await page.click('#sc-again');
  // then approve
  await page.evaluate(() => window.CupdBizScanner.lookUp('CUPD:DEV:P1:c-jamie'));
  await page.click('[data-act="approve"] >> nth=0');
  await page.waitForSelector('#sc-sheet[data-kind="waiting"]');
  reqs = await pending(page);
  await answer(page, reqs[0].id, true);
  await page.waitForSelector('#sc-confirm:not([hidden]) >> text=reward redeemed.');
  assert.match(await page.locator('#sc-confirm').innerText(), /Slice of cake[\s\S]*0 of 8/);
  await page.click('[data-c="next"]');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('approval: a customer’s “not me?” report reaches owners, who can reverse the redemption', async () => {
  const { ctx, page, errors } = await open({ width: 1440 });
  await signIn(page, 'barista@example.com');
  const w = await S(page, 'scan', 'CUPD:DEV:P1:c-jamie', 'l-cupd');
  const req = await S(page, 'requestApproval', w.session_id, w.rewards.find((x) => x.available).id, await KEY(page));
  await answer(page, req.request_id, true);
  const done = await S(page, 'completeApproval', req.request_id, await KEY(page));
  await page.evaluate((id) => window.CupdBizService.dev.reportRedemption(id, 'I wasn’t at the café today.'), done.entry_id);
  assert.equal((await S(page, 'redemptionReports', 'b-cupd')).code, 'forbidden', 'baristas don’t see reports');
  await page.evaluate(() => window.CupdBizService.signOut());
  await signIn(page, 'owner@example.com');
  await page.goto(LOCAL + '/business/app/transactions/?tab=reports');
  await page.waitForSelector('#tx-reports:not([hidden]) [data-rrev]');
  const reps = await page.locator('#tx-reports').innerText();
  assert.match(reps, /[0-9A-Z]{6}[\s\S]*Slice of cake[\s\S]*I wasn’t at the café today/);
  assert.doesNotMatch(reps, /Jamie/, 'reports show a card_ref, never the customer’s name');
  await page.click('[data-rrev]');
  await page.fill('#rv-why', 'Customer reported it wasn’t them.');
  await page.click('dialog[open] button:has-text("reverse entry")');
  await page.waitForSelector('#tx-reports >> text=reversed');
  const led = await S(page, 'ledger', 'b-cupd', { limit: 1 });
  assert.equal(led.entries[0].type, 'reversal'); assert.equal(led.entries[0].reverses_entry_id, done.entry_id);
  assert.deepEqual(errors, []);
  await ctx.close();
});

/* ======================================================================
   Free café management (contract v2.3.0 / v2.4.0): permissions,
   limits, migration, evidence, sign-up and the public-data guarantee.
   Every refusal is tested, not only the happy paths.
   ====================================================================== */
const refused = (r, codes = ['forbidden', 'not_found']) => r.ok === false && codes.includes(r.code);
async function as(page, email) {
  await page.evaluate(() => window.CupdBizService.signOut());
  await signIn(page, email);
}
const dev = (page, fn, ...args) => page.evaluate(([f, a]) => window.CupdBizService.dev[f](...a), [fn, args]);

test('permissions: owner, editor, Treats staff, outsider and signed-out, on every free-management operation', async () => {
  const { ctx, page, errors } = await open();
  // Signed out: nothing but the public sign-in pages works
  await page.goto(LOCAL + '/cafes/claim/');
  await page.waitForFunction(() => window.CupdBizService);
  for (const [fn, args] of [['me', []], ['profileGet', ['cafe-cupd']], ['profileSave', ['cafe-cupd', { story: 'x' }, 1]], ['teamList', ['b-cupd']], ['inviteByEmail', ['b-cupd', 'x@example.com', 'editor']],
    ['cafeSearch', ['cupd']], ['submitClaim', ['cafe-corner', 'Biz', 'a@b.co', '']], ['myClaims', []], ['claimEvidenceList', ['claim-1']], ['cafePublicProfile', ['cafe-cupd']], ['mediaBegin', ['cafe-cupd', 'gallery', 'image/jpeg', 10]]]) {
    const r = await S(page, fn, ...args);
    assert.equal(r.ok, false, 'signed out: ' + fn);
    assert.match(r.code, /not_signed_in|not_authenticated/, 'signed out: ' + fn);
  }

  // Editor at Cupd Café Quay (manager@): profile yes; team, Treats and billing no
  await signIn(page, 'manager@example.com');
  let v = (await S(page, 'profileGet', 'cafe-cupd-quay')).version;
  assert.equal((await S(page, 'profileSave', 'cafe-cupd-quay', { dietary_options: ['oat_milk', 'decaf'], amenities: ['wifi', 'dog_friendly'] }, v)).ok, true, 'editor edits the profile');
  assert.equal((await S(page, 'mediaBegin', 'cafe-cupd-quay', 'menu_pdf', 'application/pdf', 2000)).ok, true, 'editor uploads a menu');
  assert.equal((await S(page, 'cafeInsights', 'cafe-cupd-quay')).ok, true, 'editor sees insights');
  assert.equal((await S(page, 'profileHistory', 'cafe-cupd-quay')).ok, true, 'editor sees history');
  for (const [fn, args] of [['inviteByEmail', ['b-quay', 'x@example.com', 'editor']], ['teamList', ['b-quay']], ['treatsCheckout', ['b-quay']], ['treatsPortal', ['b-quay']],
    ['treatsSummary', ['b-quay']], ['programme', ['b-quay']], ['saveProgramme', ['b-quay', { name: 'x', stamps_required: 8, max_stamps_per_visit: 1, cooldown_minutes: 10, daily_cap: 3, status: 'active', rewards: [{ name: 'x', stamps_cost: 8 }] }]], ['auditEntries', ['b-quay']]]) {
    assert.ok(refused(await S(page, fn, ...args)), 'editor refused: ' + fn);
  }
  assert.equal((await S(page, 'treatsStatus', 'b-quay')).current_period_end ?? null, null, 'editors get the Treats state only');
  // …and nothing at a café they aren't on
  assert.ok(refused(await S(page, 'profileGet', 'cafe-cupd')), 'editor of one café cannot read another');
  assert.ok(refused(await S(page, 'profileSave', 'cafe-cupd', { story: 'x' }, 1)), 'editor of one café cannot edit another');

  // Treats staff (barista@): the counter only
  await as(page, 'barista@example.com');
  for (const [fn, args] of [['profileGet', ['cafe-cupd']], ['profileSave', ['cafe-cupd', { story: 'x' }, 1]], ['mediaBegin', ['cafe-cupd', 'gallery', 'image/jpeg', 10]], ['cafeInsights', ['cafe-cupd']],
    ['inviteByEmail', ['b-cupd', 'x@example.com', 'barista']], ['teamList', ['b-cupd']], ['treatsCheckout', ['b-cupd']], ['profileHistory', ['cafe-cupd']]]) {
    assert.ok(refused(await S(page, fn, ...args)), 'Treats staff refused: ' + fn);
  }

  // Outsider (owner of Little Fern) at Cupd Café: nothing, and other people's claims look like no claim
  await as(page, 'fern@example.com');
  for (const [fn, args] of [['profileGet', ['cafe-cupd']], ['teamList', ['b-cupd']], ['inviteByEmail', ['b-cupd', 'x@example.com', 'owner']], ['setMemberRole', ['m-3', 'owner']],
    ['removeMember', ['m-1']], ['treatsStatus', ['b-cupd']], ['claimEvidenceList', ['claim-1']], ['claimEvidenceBegin', ['claim-1', 'application/pdf', 10, 'x.pdf']], ['resendInvitation', ['inv-1']], ['revokeInvitation', ['inv-1']]]) {
    assert.ok(refused(await S(page, fn, ...args)), 'outsider refused: ' + fn);
  }
  // Owner: everything, and the last owner can't leave
  assert.equal((await S(page, 'removeMember', 'm-5')).code, 'last_owner', 'the only owner of Little Fern cannot remove themselves');
  assert.equal((await S(page, 'setMemberRole', 'm-5', 'editor')).code, 'cannot_change_self');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('team limits: 3 Owners and 2 Editors per café, counting open invitations; expired and revoked ones free the seat', async () => {
  const { ctx, page, errors } = await open();
  await signIn(page);   // Alex: owner of Cupd Café (2 owners) and Cupd Café Quay (1 owner, 1 editor)
  // Owners at Cupd Café: 2 active → one more invitation fits, the next doesn't
  assert.equal((await S(page, 'inviteByEmail', 'b-cupd', 'third.owner@example.com', 'owner')).ok, true);
  const o = await S(page, 'inviteByEmail', 'b-cupd', 'fourth.owner@example.com', 'owner');
  assert.equal(o.code, 'owner_limit'); assert.equal(o.limit, 3);
  assert.equal((await S(page, 'setMemberRole', 'm-3', 'owner')).code, 'owner_limit', 'promoting counts too');
  // Revoking frees the seat
  let team = await S(page, 'teamList', 'b-cupd');
  const inv = team.invitations.find((i) => i.role === 'owner');
  assert.equal((await S(page, 'revokeInvitation', inv.invitation_id)).ok, true);
  assert.equal((await S(page, 'setMemberRole', 'm-3', 'owner')).ok, true, 'after revoking, a promotion fits');
  assert.equal((await S(page, 'inviteByEmail', 'b-cupd', 'fourth.owner@example.com', 'owner')).code, 'owner_limit', 'now three active owners');
  // Editors at Cupd Café Quay: Priya (1 active) + one invitation = 2
  assert.equal((await S(page, 'inviteByEmail', 'b-quay', 'ed2@example.com', 'editor')).ok, true);
  assert.equal((await S(page, 'inviteByEmail', 'b-quay', 'ed3@example.com', 'editor')).code, 'editor_limit');
  // An expired invitation no longer counts
  team = await S(page, 'teamList', 'b-quay');
  await dev(page, 'expireInvitation', team.invitations.find((i) => i.role === 'editor').invitation_id);
  assert.equal((await S(page, 'inviteByEmail', 'b-quay', 'ed3@example.com', 'editor')).ok, true, 'expired invitations free the seat');
  assert.equal((await S(page, 'inviteByEmail', 'b-quay', 'barista9@example.com', 'barista')).ok, true, 'Treats Staff are never limited');
  // The team page shows the seats
  await page.evaluate(() => localStorage.setItem('cupd-biz-business', 'b-quay'));
  await page.goto(LOCAL + '/business/app/staff/');
  await loaded(page);
  assert.match(await page.locator('#st-seats').innerText(), /Owners 1 of 3 · Editors 2 of 2/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('migration: an owner approved in the app gets their café without claiming again; unclear cases are never migrated', async () => {
  const { ctx, page, errors } = await open();
  await signIn(page, 'legacy@example.com');
  let me = await S(page, 'me');
  assert.equal(me.businesses.length, 0, 'before the backfill: no café yet');
  const claims = (await S(page, 'myClaims')).claims;
  assert.equal(claims.find((c) => c.cafe_id === 'cafe-tidewater').status, 'approved', 'the app claim is already approved');
  // Dry run: reports, creates nothing
  const dry = await dev(page, 'backfill', null, true);
  assert.deepEqual(dry.ready, ['claim-v1-a']);
  assert.deepEqual(dry.manual_review.map((x) => x.claim_id).sort(), ['claim-v1-b', 'claim-v1-c'], 'two approved claims for one café go to manual review');
  assert.ok(dry.already_done.includes('claim-0'));
  assert.equal((await S(page, 'me')).businesses.length, 0, 'a dry run changes nothing');
  // The real run
  const run = await dev(page, 'backfill', null, false);
  assert.ok(run.batch_id);
  me = await S(page, 'me');
  assert.deepEqual(me.businesses.map((b) => [b.cafe_id, b.role]), [['cafe-tidewater', 'owner']], 'owner straight away');
  assert.equal((await S(page, 'submitClaim', 'cafe-tidewater', 'Tidewater', 'm@t.example', '')).code, 'cafe_already_claimed', 'no claiming again');
  // Running again changes nothing
  const again = await dev(page, 'backfill', null, false);
  assert.deepEqual(again.ready, []);
  assert.ok(again.already_done.includes('claim-v1-a'));
  // Free management works with no Treats
  const p = await S(page, 'profileGet', 'cafe-tidewater');
  assert.equal((await S(page, 'profileSave', 'cafe-tidewater', { description: 'Harbour views, good flat whites.' }, p.version)).ok, true);
  assert.equal((await S(page, 'treatsStatus', me.businesses[0].id)).state, 'none');
  // Undo refuses once the owner has used it
  assert.equal((await dev(page, 'undoBackfill', run.batch_id)).code, 'backfill_in_use');
  // The unclear cases stay unmigrated
  await as(page, 'casey@example.com');
  assert.equal((await S(page, 'me')).businesses.length, 0);
  await as(page, 'new@example.com');
  assert.ok(!(await S(page, 'me')).businesses.some((b) => b.cafe_id === 'cafe-small-hours'));
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('migration: a clean backfill can be undone before anyone uses it', async () => {
  const { ctx, page } = await open();
  await signIn(page, 'legacy@example.com');
  const run = await dev(page, 'backfill', ['claim-v1-a'], false);
  assert.equal((await S(page, 'me')).businesses.length, 1);
  assert.equal((await dev(page, 'undoBackfill', run.batch_id)).ok, true);
  assert.equal((await S(page, 'me')).businesses.length, 0);
  await ctx.close();
});

test('claim evidence: private, own claim only, open claims only, type, size and count checked; deleted 90 days after the decision', async () => {
  const { ctx, page, errors } = await open({ width: 390 });
  await signIn(page, 'new@example.com');   // Robin: claim-1 pending, claim-2 needs info
  // Refusals
  assert.equal((await S(page, 'claimEvidenceBegin', 'claim-1', 'image/gif', 100, 'x.gif')).code, 'invalid_mime');
  assert.equal((await S(page, 'claimEvidenceBegin', 'claim-1', 'application/pdf', 11 * 1024 * 1024, 'big.pdf')).code, 'too_large');
  assert.equal((await S(page, 'claimEvidenceBegin', 'claim-0', 'application/pdf', 100, 'x.pdf')).code, 'not_found', 'someone else’s claim looks like no claim');
  // A file whose real size doesn't match what was reserved is rejected
  const b = await S(page, 'claimEvidenceBegin', 'claim-1', 'application/pdf', 100, 'x.pdf');
  assert.equal((await page.evaluate(([p]) => window.CupdBizService.claimEvidenceUpload(p, new File([new Uint8Array(50)], 'x.pdf', { type: 'application/pdf' })), [b.path])).ok, true);
  assert.equal((await S(page, 'claimEvidenceFinish', b.evidence_id)).code, 'upload_failed');
  assert.equal((await S(page, 'claimEvidenceUpload', b.path + 'x', {})).ok, false, 'only a reserved path');
  // Through the page: add two files on the claim being checked
  await page.goto(LOCAL + '/cafes/claim/#status');
  await page.click('[data-evidence="claim-1"]');
  await page.waitForSelector('[data-ev-slot="claim-1"] input[type="file"]');
  assert.match(await page.locator('[data-ev-slot="claim-1"]').innerText(), /don’t send personal ID/);
  await page.setInputFiles('[data-ev-slot="claim-1"] input[type="file"]', [
    { name: 'rates-bill.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 fictional') },
    { name: 'hygiene.png', mimeType: 'image/png', buffer: Buffer.alloc(2048) }]);
  await page.waitForFunction(() => document.querySelectorAll('[data-ev-slot="claim-1"] [data-ev-files] li:not([data-ev-busy])').length === 2);
  const list = await S(page, 'claimEvidenceList', 'claim-1');
  assert.deepEqual(list.files.map((f) => f.file_name), ['rates-bill.pdf', 'hygiene.png']);
  assert.doesNotMatch(JSON.stringify(list), /url|path|https?:/i, 'names and sizes only: no way to open a file');
  // A wrong type through the page is explained, not sent
  await page.setInputFiles('[data-ev-slot="claim-1"] input[type="file"]', [{ name: 'passport.gif', mimeType: 'image/gif', buffer: Buffer.alloc(10) }]);
  await page.waitForSelector('[data-ev-slot="claim-1"] [data-ev-err] .is-error');
  // At most 5
  for (let i = 0; i < 3; i++) {
    const e = await S(page, 'claimEvidenceBegin', 'claim-1', 'image/png', 4, 'p' + i + '.png');
    await page.evaluate(([p]) => window.CupdBizService.claimEvidenceUpload(p, new File([new Uint8Array(4)], 'p.png', { type: 'image/png' })), [e.path]);
    assert.equal((await S(page, 'claimEvidenceFinish', e.evidence_id)).ok, true);
  }
  assert.equal((await S(page, 'claimEvidenceBegin', 'claim-1', 'image/png', 4, 'six.png')).code, 'evidence_limit');
  // The claim on "needs info" also takes evidence; a decided one doesn't
  assert.equal((await S(page, 'claimEvidenceBegin', 'claim-2', 'image/png', 4, 'x.png')).ok, true);
  await dev(page, 'rejectClaim', 'claim-2');
  assert.equal((await S(page, 'claimEvidenceBegin', 'claim-2', 'image/png', 4, 'y.png')).code, 'claim_not_open');
  // Retention: kept until 90 days after the decision, then deleted
  await dev(page, 'approveClaim', 'claim-1');
  const t0 = await page.evaluate(() => Date.now());
  assert.equal((await dev(page, 'purgeEvidence', t0 + 89 * 864e5)).deleted, 0);
  assert.ok((await dev(page, 'purgeEvidence', t0 + 91 * 864e5)).deleted >= 5);
  assert.deepEqual(await dev(page, 'evidence'), [], 'every file of a decided claim is gone, abandoned uploads included');
  // Emails were queued, never sent
  const box = await dev(page, 'outbox');
  assert.ok(box.some((o) => o.claim_id === 'claim-1' && o.event === 'approved') && box.every((o) => o.sent === false));
  assert.deepEqual(errors.filter((e) => !/Failed to load resource/.test(e)), []);
  await ctx.close();
});

test('claim: a new account picks a username first; invalid or taken names are refused before sign-up; acknowledgement queued', async () => {
  const { ctx, page, errors } = await open({ width: 390 });
  await page.goto(LOCAL + '/cafes/claim/');
  await page.click('[data-acc="signup"]');
  await page.fill('#su-name', 'Jordan Ellis');
  await page.fill('#su-user', 'alex.demo');
  await page.fill('#su-email', 'jordan@example.com');
  await page.fill('#su-pw', 'long-enough-1');
  await page.click('[data-signup] button[type="submit"]');
  await page.waitForSelector('[data-signup] [data-err] .is-error');
  assert.match(await page.locator('[data-signup] [data-err]').innerText(), /taken/);
  await page.fill('#su-user', 'cupd.official');
  await page.click('[data-signup] button[type="submit"]');
  await page.waitForFunction(() => /taken/.test(document.querySelector('[data-signup] [data-err]').innerText));
  assert.equal((await S(page, 'signUp', 'J', 'j@example.com', 'long-enough-1', 'ab')).code, 'invalid_name');
  assert.equal((await S(page, 'signUp', 'Jo', 'j@example.com', 'long-enough-1', 'No Spaces')).code, 'invalid_username');
  await page.fill('#su-user', 'jordan.ellis');
  await page.click('[data-signup] button[type="submit"]');
  await page.waitForSelector('[data-check-email]:not([hidden])');
  assert.equal((await S(page, 'isUsernameAvailable', 'jordan.ellis')).available, false, 'now taken');
  // Without a username (the app's own sign-up), one is made up
  assert.equal((await S(page, 'signUp', 'Kim', 'kim@example.com', 'long-enough-1')).ok, true);
  // Confirm, sign in, claim: the acknowledgement is queued for the login email
  await page.goto(LOCAL + (await dev(page, 'confirmLink', 'jordan@example.com')));
  await page.waitForLoadState('load');
  await page.evaluate(() => window.CupdBizService.signIn('jordan@example.com', 'long-enough-1'));
  const me = await S(page, 'me');
  assert.equal(me.user.username, 'jordan.ellis', 'the chosen username was kept');
  const r = await S(page, 'submitClaim', 'cafe-lantern', 'Lantern Lane Café', 'hello@lantern.example', '');
  assert.equal(r.ok, true); assert.ok(r.claim_id);
  const q = (await dev(page, 'outbox')).filter((o) => o.claim_id === r.claim_id);
  assert.deepEqual(q.map((o) => [o.event, o.to, o.sent]), [['received', 'jordan@example.com', false]], 'to the login email, not the typed business email; never sent here');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('profile editing: coffee, dietary options, amenities and menus save and publish; bad values are refused like the server', async () => {
  const { ctx, page, errors } = await open();
  await signIn(page);
  const v = (await S(page, 'profileGet', 'cafe-cupd')).version;
  const coffee = { roasters: [{ name: 'Example Roasters', website_url: 'https://roasters.example' }], beans: [{ name: 'House espresso', roaster: 'Example Roasters', origin: 'Brazil', notes: 'Chocolate, hazelnut' }] };
  const s1 = await S(page, 'profileSave', 'cafe-cupd', { coffee, dietary_options: ['oat_milk', 'vegan_food', 'gluten_free_food'], amenities: ['wifi', 'step_free_access', 'dog_friendly'] }, v);
  assert.equal(s1.ok, true);
  const pub = await S(page, 'cafePublicProfile', 'cafe-cupd');
  assert.deepEqual(pub.fields.dietary_options, ['oat_milk', 'vegan_food', 'gluten_free_food']);
  assert.equal(pub.fields.coffee.beans[0].origin, 'Brazil');
  for (const [k, val, code] of [['dietary_options', ['oat_milk', 'unicorn_milk'], 'invalid_dietary_options'], ['amenities', ['helipad'], 'invalid_amenities'],
    ['coffee', { roasters: [{ name: 'x', website_url: 'http://insecure.example' }], beans: [] }, 'invalid_coffee'], ['contact_phone', 'call me', 'invalid_contact_phone']]) {
    assert.equal((await S(page, 'profileSave', 'cafe-cupd', { [k]: val }, s1.version)).code, code, k);
  }
  // Menus: images and PDFs, at most 10; other types refused
  assert.equal((await S(page, 'mediaBegin', 'cafe-cupd', 'menu_pdf', 'application/pdf', 3 * 1024 * 1024)).ok, true);
  assert.equal((await S(page, 'mediaBegin', 'cafe-cupd', 'menu_pdf', 'application/zip', 3000)).code, 'invalid_mime');
  assert.equal((await S(page, 'mediaBegin', 'cafe-cupd', 'gallery', 'image/jpeg', 6 * 1024 * 1024)).code, 'too_large');
  assert.equal((await S(page, 'mediaBegin', 'cafe-cupd', 'menu_html', 'text/html', 10)).code, 'invalid_kind');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('public profile: only published visible fields, visible media and suppressed aggregates; never team, claims, evidence, billing or hidden content', async () => {
  const { ctx, page } = await open();
  await signIn(page, 'fern@example.com');   // a signed-in app user who doesn't manage Cupd Café
  const p = await S(page, 'cafePublicProfile', 'cafe-cupd');
  assert.deepEqual(Object.keys(p).sort(), ['cafe_address', 'cafe_name', 'claimed', 'community', 'fields', 'media', 'ok', 'stats', 'treats', 'verified', 'viewer_can_manage']);
  assert.equal(p.viewer_can_manage, false);
  assert.deepEqual(Object.keys(p.treats), ['enabled']);
  assert.doesNotMatch(JSON.stringify(p), /owner@example|alex\.demo|chris|claim_|"claims"|evidence|subscription|stripe|audit|business_email|u-owner|"m-1|user_id|member/i);
  for (const m of p.media) assert.deepEqual(Object.keys(m).filter((k) => /hidden|reason|status|user|uploaded_by/.test(k)), [], 'media carry no moderation or uploader data');
  for (const v of Object.values(p.community)) assert.ok(v === null || v >= 5, 'small counts are null');
  // Unclaimed: name and address only
  const u = await S(page, 'cafePublicProfile', 'cafe-corner');
  assert.deepEqual(u.fields, {}); assert.equal(u.verified, false);
  await ctx.close();
});

test('demo isolation: even with the real backend configured, the demo runs on fixtures in the tab and never reaches Supabase', async () => {
  const external = [];
  const { ctx, page, errors } = await open({
    overrides: { '/business/assets/config.js': (t) => t.replace("devHosts: 'fixtures'", "devHosts: 'supabase'").replace(/url: 'https:\/\/[a-z]+\.supabase\.co', anonKey: '[^']+'/, "url: 'https://previewref.supabase.co', anonKey: 'anon-test-key'") },
    onRequest: async (route, url) => { if (/supabase\.co/.test(url.hostname)) { external.push(url.href); await route.abort(); return true; } return false; },
  });
  await page.goto(LIVE + '/business/app/?demo=1&as=owner');
  await loaded(page);
  assert.equal(await page.evaluate(() => window.CupdBizService.mode), 'demo');
  assert.match(await page.evaluate(() => JSON.stringify(window.CUPD_BUSINESS.service)), /supabase/, 'the override applied');
  const p = await S(page, 'profileGet', 'cafe-cupd');
  assert.equal(p.ok, true);
  assert.equal(await page.evaluate(() => localStorage.getItem('cupd-biz-dev-db-v6')), null, 'nothing written outside the tab');
  await page.goto(LIVE + '/business/app/');   // the same browser without ?demo: the real (here unreachable) backend, never the demo data
  await page.waitForLoadState('load');
  assert.notEqual(await page.evaluate(() => window.CupdBizService.mode), 'fixtures');
  assert.deepEqual(external, [], 'the demo made no request to Supabase');
  assert.deepEqual(errors.filter((e) => !/supabase|Failed to load/.test(e)), []);
  await ctx.close();
});
