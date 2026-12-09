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
        assert.match(csp, /connect-src 'self'(;|$)/, r + ' CSP allows only this site');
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
    assert.ok(await page.locator('a[href^="/cafes/claim/"]').count() > 0, r + ' links to the claim journey');
  }
  await page.goto(LOCAL + '/cafes/');
  assert.match(await page.locator('h1').innerText(), /Your café\.\s*Your story\./);
  assert.match(await page.locator('body').innerText(), /free/i);
  await page.goto(LOCAL + '/');
  assert.ok(await page.locator('nav a[href="/cafes/"]').count() > 0, 'the main site links to For cafés');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('claim page: an outreach link preselects the café; the page has a strict CSP and is noindex', async () => {
  const { ctx, page, errors } = await open({ width: 390 });
  await page.goto(LOCAL + '/cafes/claim/?cafe=cafe-corner');
  await page.waitForLoadState('load');
  const csp = await page.getAttribute('meta[http-equiv="Content-Security-Policy"]', 'content');
  assert.match(csp, /form-action 'none'/); assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval/);
  assert.match(await page.getAttribute('meta[name="robots"]', 'content'), /noindex/);
  await page.waitForSelector('.cl-chosen');
  assert.match(await page.locator('.cl-chosen').first().innerText(), /Corner Cup/);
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
  assert.equal(await page.evaluate(() => localStorage.getItem('cupd-biz-dev-db-v4')), null, 'demo keeps its data in this tab only');
  assert.ok(await page.evaluate(() => sessionStorage.getItem('cupd-demo-db-v4')), 'demo data lives in sessionStorage');
  await Promise.all([page.waitForURL('**/cafes/demo/'), page.click('[data-exit-demo]')]);
  assert.equal(await page.evaluate(() => sessionStorage.getItem('cupd-demo')), null);
  assert.deepEqual(external, []);
  assert.deepEqual(errors, []);
  await ctx.close();
});

/* ------------------------------------------------- service layer (fixtures) */

test('service: fixtures run only on development hosts; the live site refuses', async () => {
  const { ctx, page, errors } = await open();
  await page.goto(LIVE + '/business/login/');
  assert.equal(await page.evaluate(() => window.CupdBizService.mode), 'unavailable');
  assert.match(await page.locator('#lg-err').innerText(), /isn’t open yet/);
  assert.equal(await page.isDisabled('#lg-go'), true);
  assert.equal(await page.locator('#lg-demo').isHidden(), true, 'no demo accounts on the live site');
  const r = await page.evaluate(() => window.CupdBizService.scan('anything', 'l-halfway-market'));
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
  for (const loc of ['l-halfway-market', 'l-fern', 'l-pour']) {
    const tok = await page.evaluate(() => window.CupdBizService.dev.issueToken('c-jamie'));
    const r = await S(page, 'scan', tok.code, loc);
    assert.equal(r.ok, true, loc + ' ' + r.code);
    seen[loc] = r;
    const keys = JSON.stringify(r);
    for (const other of ['b-halfway', 'b-fern', 'b-pour']) if (!loc.includes(other.slice(2))) assert.ok(!keys.includes(other), loc + ' response leaks ' + other);
    assert.deepEqual(Object.keys(r.card).sort(), ['balance', 'card_id', 'lifetime_stamps', 'new_card', 'stamps_required']);
  }
  assert.deepEqual([seen['l-halfway-market'].card.balance, seen['l-fern'].card.balance, seen['l-pour'].card.balance], [6, 9, 6]);
  assert.equal(new Set(Object.values(seen).map((r) => r.card.card_id)).size, 3, 'three independent cards');
  await ctx.close();
});

test('service: codes are single use and expire; typed codes match the QR; Wallet passes stamp but never redeem', async () => {
  const { ctx, page } = await open();
  await signIn(page, 'barista@example.com');
  const loc = 'l-halfway-market';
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
  await page.evaluate(() => { const d = JSON.parse(localStorage.getItem('cupd-biz-dev-db-v4')); d.tokens.forEach((t) => { t.expires_at -= 120000; }); localStorage.setItem('cupd-biz-dev-db-v4', JSON.stringify(d)); window.CupdBizFixtures.reloadLocal && window.CupdBizFixtures.reloadLocal(); });
  assert.equal((await S(page, 'scan', t3.code, loc)).code, 'code_expired');
  // Wallet pass: Jamie has a reward ready at Halfway, but the pass can't redeem it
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
  const r = await S(page, 'scan', tok.code, 'l-halfway-market');
  const key = await page.evaluate(() => window.CupdBizService.newKey());
  assert.equal((await S(page, 'addStamps', r.session_id, 3, key)).code, 'invalid_count', 'over the per-visit maximum');
  const a = await S(page, 'addStamps', r.session_id, 1, key);
  const b = await S(page, 'addStamps', r.session_id, 1, key);
  assert.equal(a.ok, true); assert.equal(b.duplicate, true); assert.equal(b.balance, a.balance, 'retry with the same key is not a second stamp');
  assert.equal((await S(page, 'addStamps', r.session_id, 1, await page.evaluate(() => window.CupdBizService.newKey()))).code, 'already_stamped');
  const again = await S(page, 'scan', (await page.evaluate(() => window.CupdBizService.dev.issueToken('c-0005'))).code, 'l-halfway-market');
  assert.equal(again.stamps_allowed_now, 0); assert.ok(again.cooldown_seconds_remaining > 0, 'cooldown after a stamp');
  await ctx.close();
});

test('service: the feature flag and plan entitlement are checked on every call', async () => {
  const { ctx, page } = await open();
  await signIn(page, 'barista@example.com');
  await page.evaluate(() => window.CupdBizService.dev.setFlag('off'));
  assert.equal((await S(page, 'me')).code, 'feature_unavailable');
  await page.evaluate(() => window.CupdBizService.dev.setFlag('allowlist'));
  await page.evaluate(() => window.CupdBizService.dev.expireSubscription('l-pour'));
  const tok = await page.evaluate(() => window.CupdBizService.dev.issueToken('c-jamie'));
  assert.equal((await S(page, 'scan', tok.code, 'l-pour')).code, 'not_entitled', 'claiming a café is not a plan');
  await ctx.close();
});

/* ---------------------------------------------------------------- scanner */

test('scanner: a barista scans, stamps, redeems, undoes; the same code fails the second time', async () => {
  const { ctx, page, errors } = await open({ width: 390, height: 844 });
  await signIn(page, 'barista@example.com');
  await page.waitForURL('**/business/scan/**');
  await page.waitForSelector('.sc-loc-opt');
  await page.click('.sc-loc-opt[data-id="l-halfway-market"]');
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
  const ledger = await S(page, 'ledger', 'b-halfway', {});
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
  const ledger = await S(page, 'ledger', 'b-halfway', {});
  assert.equal(ledger.entries.filter((e) => e.customer.display_name === ledger.entries[0].customer.display_name && e.type === 'stamp' && Date.now() - new Date(e.created_at) < 60000).length, 1);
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
  assert.equal((await S(page, 'customers', 'b-halfway', {})).code, 'forbidden');
  assert.equal((await S(page, 'profile', 'l-halfway-market')).code, 'forbidden', 'Treats Staff can’t edit the café page');
  // Editor (scoped to one location): profile and insights, no team and no billing
  await page.evaluate(() => window.CupdBizService.signOut());
  await signIn(page, 'manager@example.com');
  await loaded(page);
  const links = await page.locator('.ap-rail nav a').allInnerTexts();
  assert.ok(links.includes('Café profile') && links.includes('Insights'));
  assert.ok(!links.includes('Billing') && !links.includes('Team'), 'Editors don’t manage billing or the team');
  assert.match(await page.locator('.ap-rail-foot').innerText(), /Editor/);
  assert.equal((await S(page, 'billing', 'b-halfway')).code, 'forbidden');
  assert.equal((await S(page, 'createCheckout', 'l-halfway-quay')).code, 'forbidden');
  assert.equal((await S(page, 'staff', 'b-halfway')).code, 'forbidden');
  assert.equal((await S(page, 'profile', 'l-halfway-market')).code, 'forbidden', 'scoped Editors only edit their own location');
  assert.equal((await S(page, 'profile', 'l-halfway-quay')).ok, true);
  // Quay Road has no Treats yet, so its Editor sees the free café tools and a note to ask the Owner
  await page.goto(LOCAL + '/business/app/programme/');
  await page.waitForSelector('.lock');
  assert.match(await page.locator('.lock').innerText(), /Ask the Owner/);
  assert.equal(await page.locator('.lock a[href="/business/app/billing/"]').count(), 0, 'Editors can’t start Treats');
  assert.match(await page.locator('.ap-pickers').innerText(), /Quay Road only/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('dashboard: overview, customers and analytics show this café’s numbers only, labelled as fictional', async () => {
  const { ctx, page, errors } = await open({ width: 1440 });
  await signIn(page);
  await loaded(page);
  assert.equal(await page.locator('.ap-dev').textContent(), 'private preview · fictional data');
  assert.equal(await page.locator('.kpi').count(), 3);
  assert.match(await page.locator('main').innerText(), /Cupds logged[\s\S]*Next steps/);
  assert.equal(await page.locator('.ov-phone .cp-phone').count(), 1, 'shows the published page');
  await page.goto(LOCAL + '/business/app/customers/');
  await loaded(page);
  await page.fill('#cu-q', 'jamie');
  await page.waitForFunction(() => /Jamie/.test(document.getElementById('cu-rows').textContent) && document.querySelectorAll('#cu-rows tr').length === 1);
  await page.click('[data-card]');
  const d = await page.locator('dialog.drawer').innerText();
  assert.match(d, /Jamie \(demo\)/);
  assert.doesNotMatch(d, /Little Fern|North Pour/, 'history never shows other cafés');
  await page.click('dialog.drawer button[value=""]');
  await page.goto(LOCAL + '/business/app/analytics/');
  await loaded(page);
  await page.click('[data-r="90"]');
  await page.waitForFunction(() => document.querySelectorAll('.chart').length >= 4);
  for (const fig of await page.locator('figure.chart:has(.bars)').all()) {
    assert.equal(await fig.locator('.bar').count(), await fig.locator('tbody tr').count());
  }
  await page.goto(LOCAL + '/business/app/insights/');
  await loaded(page);
  assert.match(await page.locator('main').innerText(), /Sample figures for a fictional café[\s\S]*Counts under 5 are hidden/);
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
  await page.fill('#pg-fg-t', '#1F2A25');
  await page.click('#pg-submit');
  assert.match(await page.locator('.toast').last().innerText(), /hard to read/);
  await page.fill('#pg-fg-t', '#F5F1E8');
  await page.click('#pg-submit');
  await page.waitForSelector('.toast:text("Programme saved.")');
  const pg = await S(page, 'programme', 'b-halfway');
  assert.equal(pg.programme.stamps_required, 9);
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
  const l = await S(page, 'ledger', 'b-halfway', {});
  const rev = l.entries.find((e) => e.reverses_entry_id === id);
  assert.ok(rev, 'reversal recorded'); assert.equal(rev.reason, 'stamped twice by mistake');
  assert.equal(l.entries.find((e) => e.id === id)?.reversed ?? true, true, 'original kept, marked reversed');
  await page.click('[data-tab="audit"]');
  await page.waitForSelector('#tx-audit tbody tr');
  assert.match(await page.locator('#tx-audit').innerText(), /stamped twice by mistake/);
  await ctx.close();
});

test('dashboard: staff invites check email and roles; owners can add managers', async () => {
  const { ctx, page } = await open();
  await signIn(page);
  await page.goto(LOCAL + '/business/app/staff/');
  await loaded(page);
  await page.click('#st-add');
  await page.fill('#st-email', 'not-an-email');
  await page.click('dialog button[value="go"]');
  assert.match(await page.locator('#st-err').innerText(), /name@example\.com/);
  await page.fill('#st-email', 'new.barista@example.com');
  await page.click('dialog button[value="go"]');
  await page.waitForSelector('text=new.barista@example.com');
  assert.equal((await S(page, 'invite', 'b-halfway', 'someone@example.com', 'owner', null)).code, 'invalid_role', 'no one can be invited as owner');
  await ctx.close();
});

test('billing: one Treats subscription per location; Treats turns on only after the (simulated) webhook', async () => {
  const { ctx, page, errors } = await open({ width: 1440 });
  await signIn(page);
  await page.goto(LOCAL + '/business/app/billing/');
  await loaded(page);
  assert.match(await page.locator('.ap-test').textContent(), /Test mode · no real payments/);
  assert.match(await page.locator('#ap-content').innerText(), /£19\.99 per location per month/);
  assert.equal((await S(page, 'createCheckout', 'l-halfway-market')).code, 'already_subscribed', 'no duplicate for a live location');
  // start Treats at Quay Road
  await page.click('[data-start="l-halfway-quay"]');
  assert.match(await page.locator('dialog').innerText(), /Quay Road[\s\S]*£19\.99 a month/);
  await page.click('dialog button[value="go"]');
  await page.waitForURL('**/billing/checkout/?session=cs_test_*');
  await page.waitForSelector('#co-card');
  const again = await S(page, 'createCheckout', 'l-halfway-quay');
  assert.equal(again.ok, true); assert.match(again.url, new RegExp(new URL(page.url()).searchParams.get('session')), 'an open checkout is reused, not duplicated');
  await page.fill('#co-card', '4000 0000 0000 0002');
  await page.click('.co-btn');
  await page.waitForFunction(() => document.getElementById('co-err').textContent.length > 0);
  assert.match(await page.locator('#co-err').innerText(), /declined/);
  await page.fill('#co-card', '1234 5678 9012 3456');
  await page.click('.co-btn');
  await page.waitForFunction(() => /test card/i.test(document.getElementById('co-err').textContent));
  await page.fill('#co-card', '4242 4242 4242 4242');
  await page.click('.co-btn');
  await page.waitForURL('**/billing/?checkout=success*');
  await loaded(page);
  // the return page never turns Treats on by itself
  const me1 = await S(page, 'me');
  assert.equal(me1.businesses[0].locations.find((l) => l.id === 'l-halfway-quay').entitled, false, 'not entitled until the webhook');
  assert.match(await page.locator('#ap-content').innerText(), /Confirming/);
  await page.waitForFunction(() => /Treats on/.test(((document.querySelector('.bl-locs') || {}).textContent || '').split('Quay Road').slice(1).join('')), null, { timeout: 15000 });
  const me2 = await S(page, 'me');
  assert.equal(me2.businesses[0].locations.find((l) => l.id === 'l-halfway-quay').entitled, true);
  // cancel at period end: Treats stays on until then, and the profile is untouched
  assert.equal((await S(page, 'setCancel', 'l-halfway-quay', true)).ok, true);
  const b = await S(page, 'billing', 'b-halfway');
  const q = b.locations.find((l) => l.id === 'l-halfway-quay');
  assert.equal(q.subscription.cancel_at_period_end, true); assert.equal(q.status, 'active');
  await page.evaluate(() => window.CupdBizService.dev.expireSubscription('l-halfway-quay'));
  const me3 = await S(page, 'me');
  assert.equal(me3.businesses[0].locations.find((l) => l.id === 'l-halfway-quay').entitled, false);
  assert.equal(me3.businesses[0].role, 'owner', 'ending Treats never removes ownership');
  assert.equal((await S(page, 'profile', 'l-halfway-quay')).ok, true, 'the free profile still works');
  // a cancelled checkout charges nothing and says so
  await page.goto(LOCAL + '/business/app/billing/?checkout=cancelled');
  await loaded(page);
  assert.match(await page.locator('#ap-content').innerText(), /Checkout cancelled\. Nothing was charged/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('billing: a failed payment flags the location but keeps the profile; checkout is refused on the live site', async () => {
  const { ctx, page, errors } = await open({ width: 1440 });
  await signIn(page);
  await page.evaluate(() => window.CupdBizService.dev.setPastDue('l-halfway-market'));
  await page.goto(LOCAL + '/business/app/');
  await loaded(page);
  assert.match(await page.locator('.banner-bad').innerText(), /payment failed[\s\S]*café profile is not affected/i);
  await page.goto(LOCAL + '/business/app/billing/');
  await loaded(page);
  assert.match(await page.locator('.bl-locs').innerText(), /couldn’t take the last payment/);
  await page.evaluate(() => window.CupdBizService.dev.restoreSubscription('l-halfway-market'));
  assert.deepEqual(errors, []);
  await ctx.close();
  const cfg = await loadConfig();
  assert.equal(cfg.billing.checkoutEnabled, false, 'real checkout stays off until approved');
  assert.equal(cfg.billing.stripeMode, 'test');
  assert.deepEqual(Object.keys(cfg.pricing.plans).sort(), ['free', 'treats']);
  assert.equal(cfg.pricing.plans.treats.amount, 1999);
});

test('claim: a new owner finds their café, waits for review, and gets a free profile and checklist once approved', async () => {
  const { ctx, page, errors } = await open({ width: 1440 });
  await signIn(page, 'new@example.com');
  await page.waitForURL('**/business/app/cafes/');
  await loaded(page);
  assert.match(await page.locator('.welcome').innerText(), /Your claim is with us/);
  assert.match(await page.locator('.claims').innerText(), /Corner Cup[\s\S]*/);
  // already-claimed and duplicate claims are refused
  const found = await S(page, 'searchCafes', 'halfway');
  const taken = found.results.find((c) => c.claimed);
  assert.ok(taken, 'a claimed café is in the results');
  assert.equal((await S(page, 'submitClaim', { cafe_id: taken.id, business_name: 'X', business_email: 'x@example.com', role: 'owner', confirm: true })).code, 'already_claimed');
  assert.equal((await S(page, 'submitClaim', { cafe_id: 'cafe-corner', business_name: 'X', business_email: 'x@example.com', role: 'owner', confirm: true })).code, 'claim_exists');
  await Promise.all([page.waitForURL('**/business/app/onboarding/'), page.click('[data-approve]')]);
  await loaded(page);
  assert.match(await page.locator('#ap-content').innerText(), /0 of \d done/);
  const me = await S(page, 'me');
  assert.equal(me.businesses[0].role, 'owner');
  assert.equal(me.businesses[0].treats_locations, 0, 'an approved claim is a free profile, not a paid plan');
  await page.goto(LOCAL + '/business/app/programme/');
  await loaded(page);
  assert.match(await page.locator('.lock').innerText(), /Treats isn’t on/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('profile: drafts save privately, publish goes live, new photos wait for review, bad input is refused', async () => {
  const { ctx, page, errors } = await open({ width: 1440 });
  await signIn(page);
  await page.goto(LOCAL + '/business/app/profile/');
  await loaded(page);
  await page.fill('#pf-tag', 'A test tagline for the preview.');
  await page.waitForFunction(() => /Draft saved/.test(document.getElementById('pf-state').textContent));
  let pr = await S(page, 'profile', 'l-halfway-market');
  assert.equal(pr.draft.tagline, 'A test tagline for the preview.');
  assert.notEqual(pr.published.tagline, pr.draft.tagline, 'customers still see the published version');
  assert.match(await page.locator('#pf-phone').innerText(), /A test tagline/);
  const draft = pr.draft;
  draft.cover = 'data:image/jpeg;base64,' + 'A'.repeat(40);
  assert.equal((await S(page, 'saveProfile', 'l-halfway-market', { ...draft, hours: { ...draft.hours, mon: [['18:00', '09:00']] } })).code, 'invalid_hours');
  assert.equal((await S(page, 'saveProfile', 'l-halfway-market', { ...draft, links: { website: 'http://insecure.example' } })).code, 'invalid_website');
  assert.equal((await S(page, 'saveProfile', 'l-halfway-market', { ...draft, story: 'x'.repeat(1501) })).code, 'story_too_long');
  assert.equal((await S(page, 'saveProfile', 'l-halfway-market', draft)).ok, true);
  const pub = await S(page, 'publishProfile', 'l-halfway-market');
  assert.equal(pub.ok, true); assert.equal(pub.pending_photos, 1);
  pr = await S(page, 'profile', 'l-halfway-market');
  assert.equal(pr.published.tagline, 'A test tagline for the preview.');
  assert.notEqual(pr.published.cover, draft.cover, 'a new photo is not public until reviewed');
  assert.equal(pr.pending_photos.length, 1);
  assert.equal((await S(page, 'publishProfile', 'l-halfway-market')).code, 'nothing_to_publish');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('onboarding: practice codes land on a hidden practice card, never in customers or analytics', async () => {
  const { ctx, page } = await open();
  await signIn(page);
  const before = await S(page, 'stats', 'b-halfway', {});
  const p = await S(page, 'issuePracticeCode', 'l-halfway-market');
  assert.equal(p.practice, true);
  const r = await S(page, 'scan', p.code, 'l-halfway-market');
  assert.equal(r.practice, true);
  const a = await S(page, 'addStamps', r.session_id, 1, await page.evaluate(() => window.CupdBizService.newKey()));
  assert.equal(a.ok, true);
  const after = await S(page, 'stats', 'b-halfway', {});
  assert.equal(after.totals.stamps_issued, before.totals.stamps_issued, 'practice stamps are not counted');
  assert.equal((await S(page, 'customers', 'b-halfway', { search: 'practice' })).customers.length, 0);
  assert.equal((await S(page, 'ledger', 'b-halfway', { limit: 1 })).entries[0].practice, false);
  assert.equal((await S(page, 'ledger', 'b-halfway', { limit: 1, include_practice: true })).entries[0].practice, true);
  assert.equal((await S(page, 'scan', p.code, 'l-fern')).code, 'forbidden', 'and only at its own business');
  await ctx.close();
});

test('login: wrong password is refused; next can’t leave /business/', async () => {
  const { ctx, page } = await open();
  await page.goto(LOCAL + '/business/login/');
  await page.fill('#lg-email', 'owner@example.com');
  await page.fill('#lg-pw', 'wrong');
  await page.click('#lg-go');
  await page.waitForSelector('#lg-err:not([hidden])');
  assert.match(await page.locator('#lg-err').innerText(), /don’t match/);
  await page.goto(LOCAL + '/business/login/?next=https://evil.example/');
  await page.fill('#lg-email', 'owner@example.com');
  await page.fill('#lg-pw', 'cupd-demo');
  await page.click('#lg-go');
  await page.waitForURL(LOCAL + '/business/app/');
  await page.evaluate(() => window.CupdBizService.signOut());
  await page.goto(LOCAL + '/business/app/staff/');
  await page.waitForURL('**/business/login/?next=%2Fbusiness%2Fapp%2Fstaff%2F');
  await ctx.close();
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
  const loc = 'l-halfway-market';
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
  const led = await S(page, 'ledger', 'b-halfway', { limit: 1 });
  assert.equal(led.entries[0].type, 'redeem'); assert.equal(led.entries[0].source, 'wallet_pass'); assert.equal(led.entries[0].via, 'approval');
  await ctx.close();
});

test('approval: declines, opt-out, the flag and practice cards all fall back to the app code', async () => {
  const { ctx, page } = await open();
  await signIn(page, 'barista@example.com');
  const loc = 'l-halfway-market';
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
  assert.equal((await S(page, 'setWalletApproval', 'b-halfway', false)).code, 'forbidden');
  await page.evaluate(() => window.CupdBizService.signOut());
  await signIn(page, 'owner@example.com');
  assert.equal((await S(page, 'setWalletApproval', 'b-halfway', false)).wallet_approval_enabled, false);
  const audit = await S(page, 'auditEntries', 'b-halfway');
  assert.ok(audit.entries.some((a) => /Phone approval switched off/.test(a.detail)));
  assert.equal((await S(page, 'scan', 'CUPD:DEV:P1:c-0002', loc)).redeem_via, 'app_code');
  await S(page, 'setWalletApproval', 'b-halfway', true);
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
  await page.click('.sc-loc-opt[data-id="l-halfway-market"]');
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
  const w = await S(page, 'scan', 'CUPD:DEV:P1:c-jamie', 'l-halfway-market');
  const req = await S(page, 'requestApproval', w.session_id, w.rewards.find((x) => x.available).id, await KEY(page));
  await answer(page, req.request_id, true);
  const done = await S(page, 'completeApproval', req.request_id, await KEY(page));
  await page.evaluate((id) => window.CupdBizService.dev.reportRedemption(id, 'I wasn’t at the café today.'), done.entry_id);
  assert.equal((await S(page, 'redemptionReports', 'b-halfway')).code, 'forbidden', 'baristas don’t see reports');
  await page.evaluate(() => window.CupdBizService.signOut());
  await signIn(page, 'owner@example.com');
  await page.goto(LOCAL + '/business/app/transactions/?tab=reports');
  await page.waitForSelector('#tx-reports:not([hidden]) [data-rrev]');
  assert.match(await page.locator('#tx-reports').innerText(), /Jamie \(demo\)[\s\S]*Slice of cake[\s\S]*I wasn’t at the café today/);
  await page.click('[data-rrev]');
  await page.fill('#rv-why', 'Customer reported it wasn’t them.');
  await page.click('dialog[open] button:has-text("reverse entry")');
  await page.waitForSelector('#tx-reports >> text=reversed');
  const led = await S(page, 'ledger', 'b-halfway', { limit: 1 });
  assert.equal(led.entries[0].type, 'reversal'); assert.equal(led.entries[0].reverses_entry_id, done.entry_id);
  assert.deepEqual(errors, []);
  await ctx.close();
});
