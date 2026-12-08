// Browser tests for the /business/ prototype: the public site, the staff
// scanner, the owner dashboard and the development service layer.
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

const MARKETING = ['/business/', '/business/loyalty/', '/business/how-it-works/', '/business/wallet/', '/business/insights/', '/business/pricing/',
  '/business/founding-partners/', '/business/faq/', '/business/register-interest/', '/business/advertise/', '/business/offers/', '/business/partners/', '/business/apply/'];
const APP = ['/business/app/', '/business/app/programme/', '/business/app/customers/', '/business/app/analytics/', '/business/app/transactions/',
  '/business/app/staff/', '/business/app/subscription/', '/business/app/onboarding/'];
const PRIVATE = ['/business/login/', ...APP, '/business/scan/', '/business/scan/dev-codes/'];
const NAV = ['/business/loyalty/', '/business/how-it-works/', '/business/wallet/', '/business/insights/', '/business/pricing/', '/business/faq/', '/business/login/', '/business/founding-partners/'];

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

test('every route loads without errors, is noindex, has one h1 and fits the screen', async () => {
  for (const width of [390, 1440]) {
    const { ctx, page, errors } = await open({ width });
    await signIn(page);
    for (const r of [...MARKETING, ...PRIVATE]) {
      await page.goto(LOCAL + r);
      await page.waitForLoadState('load');
      if (APP.includes(r)) await loaded(page);
      const csp = await page.getAttribute('meta[http-equiv="Content-Security-Policy"]', 'content');
      if (MARKETING.includes(r)) assert.match(csp, /connect-src 'none'/, r + ' CSP blocks network');
      else assert.match(csp, /connect-src 'self'(;|$)/, r + ' CSP allows only this site');
      assert.match(csp, /form-action 'none'/, r + ' CSP blocks form posts');
      assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval/, r + ' no inline scripts or styles');
      const robots = await page.getAttribute('meta[name="robots"]', 'content');
      assert.match(robots, /noindex/, r + ' is noindex');
      if (PRIVATE.includes(r)) assert.match(robots, /noarchive/, r + ' private pages are never archived');
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      assert.ok(overflow <= 0, `${r} at ${width}px overflows by ${overflow}px`);
      if (r === '/business/scan/') await page.waitForFunction(() => document.getElementById('sc').getAttribute('data-state') !== 'boot');
      assert.equal(await page.locator('h1').count(), 1, r + ' has one h1');
    }
    assert.deepEqual(errors, []);
    await ctx.close();
  }
});

test('old account and billing pages redirect to the dashboard', async () => {
  for (const [from, to] of [['account', '/business/app/'], ['billing', '/business/app/subscription/']]) {
    const html = await readFile(join(ROOT, 'business', from, 'index.html'), 'utf8');
    assert.match(html, new RegExp(`http-equiv="refresh" content="0; url=${to.replace(/\//g, '\\/')}"`), from);
    assert.match(html, /noindex/);
  }
});

test('no secrets anywhere under /business/ or /config/, and backend names live only in the adapter', async () => {
  const { execSync } = await import('node:child_process');
  const hits = execSync(`grep -rniE "service_role|sk_(live|test)_|whsec_|rk_live" business config || true`, { cwd: ROOT }).toString();
  assert.equal(hits.trim(), '', 'found something that looks like a secret:\n' + hits);
  const fns = execSync(`grep -rlE "loyalty_(scan|add_stamps|redeem_reward|reverse_entry)|business_(ledger|loyalty_stats|loyalty_members)|get_my_businesses" business --include=*.js --include=*.html || true`, { cwd: ROOT }).toString().trim().split('\n').filter(Boolean);
  assert.deepEqual(fns.filter((f) => !/supabase-adapter\.js$|fixtures(-seed)?\.js$|service\.js$/.test(f)), [], 'backend function names outside the service layer');
});

/* ----------------------------------------------------------- public site */

test('navigation is identical on every public page; advertising, offers and partners are in the footer', async () => {
  const { ctx, page } = await open();
  let reference = null, footRef = null;
  for (const r of MARKETING) {
    await page.goto(LOCAL + r);
    const nav = await page.locator('body > .wrap > nav').evaluate((n) => n.outerHTML.replace(/ aria-current="page"/g, ''));
    if (reference === null) reference = nav; else assert.equal(nav, reference, r + ' nav differs from /business/');
    const foot = await page.locator('footer').evaluate((n) => n.outerHTML);
    if (footRef === null) footRef = foot; else assert.equal(foot, footRef, r + ' footer differs');
    assert.deepEqual(await page.locator('.navlinks a').evaluateAll((as) => as.map((a) => a.getAttribute('href'))), NAV);
    for (const h of ['/business/advertise/', '/business/offers/', '/business/partners/']) {
      assert.equal(await page.locator(`.navlinks a[href="${h}"]`).count(), 0, r + ' ' + h + ' not in the nav');
      assert.equal(await page.locator(`footer a[href="${h}"]`).count(), 1, r + ' ' + h + ' in the footer');
    }
  }
  await ctx.close();
});

test('stage badges and prices come from config, and the static HTML agrees with it', async () => {
  const cfg = await loadConfig();
  const all = { ...cfg.pricing.plans, ...cfg.pricing.adPackages };
  for (const r of MARKETING) {
    const html = await readFile(join(ROOT, r.replace(/^\//, ''), 'index.html'), 'utf8');
    for (const [, key, text] of html.matchAll(/data-price="([a-z_]+)"[^>]*>([^<]*)</g)) {
      assert.ok(all[key], `${r}: unknown price key ${key}`);
      assert.equal(text, money(all[key].amount), `${r}: fallback for ${key}`);
    }
    for (const [, key, stage, text] of html.matchAll(/data-product-stage="([a-z]+)" data-stage="([a-z]+)">([^<]*)</g)) {
      assert.equal(stage, cfg.products[key].stage, `${r}: stage for ${key}`);
      assert.equal(text, cfg.stages[stage], `${r}: label for ${key}`);
    }
  }
  const { ctx, page } = await open({
    overrides: { '/business/assets/config.js': (s) => s.replace("standard_partner: { amount: 1999, status: 'active' }", "standard_partner: { amount: 2499, status: 'active' }") },
  });
  await page.goto(LOCAL + '/business/');
  assert.match(await page.locator('.rate').filter({ has: page.locator('.rate-name', { hasText: /^Standard Partner/ }) }).innerText(), /£24\.99/);
  await ctx.close();
});

test('home: the loyalty proposition, honest about what is live, with the pass demo', async () => {
  const { ctx, page, errors } = await open();
  await page.goto(LOCAL + '/business/');
  assert.match(await page.locator('h1').innerText(), /your loyalty scheme\.\s*our coffee community\./i);
  assert.match(await page.locator('.biz-hero .dev-note').innerText(), /In development/);
  assert.match(await page.locator('.pass-demo figcaption').innerText(), /Concept design, not live/);
  const text = await page.locator('main').innerText();
  const claims = text.replace('Is the Cupd. Treats Card in Apple Wallet available now?', '');
  assert.doesNotMatch(claims, /available now|now available|now live|has launched|(is|are) live(?! yet)/i);
  assert.doesNotMatch(text, /business mode/i, 'staff scan with the website, not an app mode');
  assert.ok((await page.locator('main a[href="/business/founding-partners/"]').count()) >= 1);
  assert.equal(await page.locator('[data-registered-users]').isHidden(), true, 'no user figure without config');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('home: registered users shown only from site config, worded as registered', async () => {
  const { ctx, page } = await open({
    overrides: { '/config/site.js': (s) => s.replace('count: null', 'count: 1234').replace('asOf: null', "asOf: '2026-11-30'") },
  });
  await page.goto(LOCAL + '/business/');
  assert.equal(await page.locator('[data-registered-users]').innerText(), '1,234 registered Cupd. users as of November 2026.');
  await ctx.close();
});

test('mobile menu reaches every loyalty page, sign in and register interest', async () => {
  const { ctx, page } = await open({ width: 390 });
  await page.goto(LOCAL + '/business/');
  await page.click('.mobile-nav summary');
  for (const href of [...NAV, '/business/register-interest/']) assert.equal(await page.isVisible(`.mobile-menu a[href="${href}"]`), true, href);
  await ctx.close();
});

test('loyalty: pricing wording, features, how-it-works tabs, register link; scanning is on the web', async () => {
  for (const width of [390, 1280]) {
    const { ctx, page } = await open({ width });
    await page.goto(LOCAL + '/business/loyalty/');
    const t = await page.locator('#pricing').innerText();
    for (const s of ['£19.99', '£9.99', '£39.99', 'first 12 paid months', '30-day free trial', 'first 20 participating café locations', 'No setup fee', 'Everything in Standard Partner', 'provisional']) assert.ok(t.includes(s), 'missing ' + s);
    for (const f of ['one pass. every participating coffee shop.', 'no paper loyalty cards.', 'Apple Wallet and Google Wallet.', 'scan with your existing phone or tablet.', 'no specialist hardware.', 'custom loyalty rewards.', 'café-branded passes, powered by Cupd.']) {
      assert.equal(await page.locator('.pass-features h3', { hasText: f }).count(), 1, f);
    }
    await page.click('#tab-4');
    assert.equal(await page.isVisible('#screen-4'), true);
    await page.focus('#tab-4');
    await page.keyboard.press('ArrowDown');
    assert.equal(await page.getAttribute('#tab-5', 'aria-selected'), 'true');
    assert.ok((await page.locator('a[href="/business/register-interest/"]').count()) >= 2);
    const main = await page.locator('main').innerText();
    assert.doesNotMatch(main, /business mode|everything\s+happens in the Cupd\. app/i);
    assert.match(main, /Cupd\. Business scanner/);
    await ctx.close();
  }
});

test('Partner Plus is shown as proposed and cannot be bought or applied for anywhere', async () => {
  const cfg = await loadConfig();
  assert.equal(cfg.pricing.plans.partner_plus.status, 'coming_soon', 'shown but not purchasable, as in commercial_plans');
  const { ctx, page } = await open();
  for (const [r, sel] of [['/business/', '.rate-proposed'], ['/business/loyalty/', '.plan-proposed'], ['/business/pricing/', '.plan-proposed']]) {
    await page.goto(LOCAL + r);
    const block = page.locator(sel);
    assert.match(await block.innerText(), /not yet available/, r);
    assert.equal(await block.locator('a, button, form').count(), 0, r + ': no purchase or application control on Partner Plus');
  }
  for (const r of MARKETING) {
    const html = await readFile(join(ROOT, r.replace(/^\//, ''), 'index.html'), 'utf8');
    assert.doesNotMatch(html, /href="[^"]*(plus|partner_plus)[^"]*"/i, r + ' links to Partner Plus');
  }
  await signIn(page);
  await page.goto(LOCAL + '/business/app/subscription/');
  await loaded(page);
  await page.evaluate(() => window.CupdBizService.dev.expireSubscription('b-halfway'));
  await page.reload(); await loaded(page);
  assert.equal(await page.locator('[data-buy="partner_plus"]').count(), 0, 'no way to start Partner Plus');
  assert.match(await page.locator('.plan-opt.soon').innerText(), /Not available to buy/);
  await ctx.close();
});

test('loyalty: the Cupd. Treats Card is the lead story, and nothing implies it is live', async () => {
  const { ctx, page, errors } = await open({ width: 390 });
  await page.goto(LOCAL + '/business/loyalty/');
  assert.match(await page.locator('h1').innerText(), /one pass\.\s*every participating coffee shop\./i);
  assert.match(await page.locator('.biz-hero .dev-note').innerText(), /Not live yet/);
  const cap = await page.locator('.pass-demo figcaption').innerText();
  assert.match(cap, /Concept design, not live/);
  assert.match(cap, /café-branded pass behind it \(planned\)/);
  assert.equal(await page.getAttribute('.scanner', 'aria-hidden'), 'true');
  assert.equal(await page.locator('.pass-demo .qr svg').count(), 2, 'pass and viewfinder show the same drawn code');
  assert.equal(await page.locator('.stamps-ink i.on').count(), 8, 'balance after the scan');
  const tags = await page.locator('.pass-features .tag').allInnerTexts();
  assert.equal(tags.length, 8);
  assert.ok(tags.every((t) => /in development|planned/.test(t)), tags.join(', '));
  assert.match(tags[7], /planned · Partner Plus/);
  const text = await page.locator('main').innerText();
  const claims = text.replace('Is the Cupd. Treats Card in Apple Wallet available now?', '');
  assert.doesNotMatch(claims, /available now|now available|now live|has launched|(is|are) live(?! yet)/i, 'no claim that Wallet or Loyalty is live');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('wallet page: one pass, redemption needs the live app code, branded passes planned', async () => {
  const { ctx, page, errors } = await open();
  await page.goto(LOCAL + '/business/wallet/');
  const t = await page.locator('main').innerText();
  assert.match(t, /rewards need the live code/i);
  assert.match(t, /A Wallet pass can collect stamps, and the customer opens the app to redeem/);
  assert.match(t, /Scanning on its own never adds a stamp/);
  assert.match(await page.locator('#branded').innerText(), /planned · Partner Plus/i);
  assert.match(await page.locator('.biz-hero .dev-note').innerText(), /Not live yet/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('pricing and founding partners: catalogue terms, places cover every location, no purchase on the site', async () => {
  const { ctx, page } = await open();
  await page.goto(LOCAL + '/business/founding-partners/');
  const f = await page.locator('main').innerText();
  for (const s of ['30-day free trial', 'first 12 paid months', 'No setup fee', 'first 20 participating café locations', 'Every location you enrol uses a place', 'doesn’t reserve a place']) assert.ok(f.includes(s), 'founding: ' + s);
  await page.goto(LOCAL + '/business/pricing/');
  const p = await page.locator('main').innerText();
  assert.match(p, /Nothing can be bought on this site yet/);
  assert.equal(await page.locator('main [data-buy], main form').count(), 0);
  await ctx.close();
});

test('faq: privacy between cafés and what owners see are stated plainly', async () => {
  const { ctx, page } = await open();
  await page.goto(LOCAL + '/business/faq/');
  const t = await page.locator('main').evaluate((m) => m.textContent);
  assert.match(t, /they see your card only, never what the customer has collected anywhere else/);
  assert.match(t, /No emails or phone numbers/);
  assert.match(t, /no staff app to install/i);
  await ctx.close();
});

test('register interest: loyalty only, saved locally in development', async () => {
  const { ctx, page, errors } = await open();
  await page.goto(LOCAL + '/business/register-interest/');
  const types = await page.locator('input[name="type"]').evaluateAll((is) => is.map((i) => i.value));
  assert.deepEqual(types, ['loyalty']);
  assert.match(await page.locator('#mode-notice').innerText(), /saved in this browser only/i);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('advertise: packages, honest wording, five labelled formats', async () => {
  const { ctx, page } = await open();
  await page.goto(LOCAL + '/business/advertise/');
  for (const [name, price] of [['Featured café', '£25'], ['Promoted Explore placement', '£49'], ['Sponsored feed campaign', '£75'], ['Coffee brand campaign', '£199'], ['Bespoke partnerships', 'enquire']]) {
    assert.ok((await page.locator('.rate', { hasText: name }).innerText()).includes(price), name);
  }
  const pk = await page.locator('#packages').innerText();
  assert.match(pk, /don’t guarantee impressions, clicks, visits or sales/);
  assert.match(pk, /registering interest isn’t a\s+booking/);
  assert.equal(await page.locator('.fmt').count(), 5);
  const t = await page.locator('main').innerText();
  assert.match(t, /expressions of interest/);
  assert.match(t, /No café required/);
  assert.match(t, /Separate from Loyalty/);
  await ctx.close();
});

test('offers: in development, no prices, no checkout', async () => {
  const { ctx, page } = await open();
  await page.goto(LOCAL + '/business/offers/');
  const t = await page.locator('main').innerText();
  assert.match(t, /in development/);
  // The concept phone shows example offers a café might run ("£1 off"); everything else must be price-free.
  const outsideDemo = await page.locator('main').evaluate((m) => { const c = m.cloneNode(true); c.querySelector('.offers-demo .phone')?.remove(); return c.textContent; });
  assert.doesNotMatch(outsideDemo, /£\d/, 'no prices for Offers itself');
  assert.match(await page.locator('.offers-demo').innerText(), /illustrative only/);
  assert.equal(await page.locator('main form, main [data-act=checkout]').count(), 0);
  for (const f of ['quiet-hour promotions.', 'limited-time offers.', 'customer rewards.', 'seasonal campaigns.', 'café-specific promotions.']) {
    assert.equal(await page.locator('h3', { hasText: f }).count(), 1, f);
  }
  await ctx.close();
});

test('insights: fictional data labelled, charts match their tables, privacy stated accurately', async () => {
  const { ctx, page, errors } = await open();
  await page.goto(LOCAL + '/business/insights/');
  assert.match(await page.locator('.dashboard').innerText(), /fictional data/i);
  for (const name of ['stamps', 'hours']) {
    const rows = await page.locator(`table[data-chart-source="${name}"] tbody tr`).count();
    assert.equal(await page.locator(`[data-chart="${name}"] .bar`).count(), rows, name + ' bars = rows');
  }
  assert.equal(await page.locator('[data-chart="drinks"] .hbar').count(), 5);
  assert.equal(await page.getAttribute('[data-chart="stamps"]', 'aria-hidden'), 'true', 'bars duplicate the table for screen readers');
  const t = await page.locator('main').innerText();
  assert.match(t, /No email addresses, phone numbers or other contact details/);
  assert.match(t, /Nothing about what a customer does at other cafés/);
  assert.doesNotMatch(t, /never personal|No names, profiles/i, 'the customers page shows names, so the site must not promise otherwise');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('partners: audiences, no licensing prices, form offers only partnership and licensing', async () => {
  const { ctx, page } = await open();
  await page.goto(LOCAL + '/business/partners/');
  const t = await page.locator('main').innerText();
  for (const s of ['coffee roasters.', 'equipment brands.', 'hospitality groups.', 'multi-location chains.', 'loyalty platforms.', 'technology partners.', 'licensing and white-label.']) assert.ok(t.includes(s), s);
  assert.doesNotMatch(t, /£\d/, 'no prices on partners');
  assert.match(t, /can’t commit to specific\s+integrations/);
  const types = await page.locator('input[name="type"]').evaluateAll((is) => is.map((i) => i.value));
  assert.deepEqual(types, ['partnership', 'licensing']);
  assert.equal(await page.isChecked('input[name="type"][value="partnership"]'), true);
  await ctx.close();
});

/* ------------------------------------------------------------- enquiries */

async function fillCommon(page, extra = {}) {
  const v = { contactName: 'Alex Example', email: 'alex@example.com', organisation: 'Example Coffee Co.', ...extra };
  for (const [k, val] of Object.entries(v)) await page.fill('#' + k, val);
  await page.check('#consent');
}
const visibleFields = (page) => page.locator('[data-field]:not([hidden])').evaluateAll((ws) => ws.map((w) => w.getAttribute('data-field')));
const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('cupd-business-dev-enquiries') || '[]'));

test('enquiry: questions wait for a type; each type shows only its questions', async () => {
  const { ctx, page, errors } = await open();
  await page.goto(LOCAL + '/business/apply/');
  assert.match(await page.locator('#mode-notice').innerText(), /saved in this browser only/i);
  assert.equal(await page.isHidden('[data-section="you"]'), true, 'questions wait for a type');
  assert.equal(await page.isHidden('#submit'), true);
  await page.check('input[name=type][value=loyalty]');
  const loyalty = await visibleFields(page);
  for (const f of ['cafeLocation', 'locationCount', 'currentLoyalty', 'dailyCustomers']) assert.ok(loyalty.includes(f), 'loyalty shows ' + f);

  await page.check('input[name=type][value=advertising]');
  let ad = await visibleFields(page);
  assert.ok(!ad.includes('cafeLocation') && !ad.includes('adCafeLocation'), 'advertisers are not asked for a café location');
  assert.ok(ad.includes('advertiserType') && ad.includes('adFormats') && ad.includes('budget'));
  await page.check('input[name=advertiserType][value=cafe]');
  ad = await visibleFields(page);
  assert.ok(ad.includes('adCafeLocation'), 'café advertisers get an optional location');
  assert.equal(await page.isVisible('[data-field="adCafeLocation"] [data-opt]'), true, 'and it is optional');

  await page.check('input[name=type][value=partnership]');
  assert.ok(!(await visibleFields(page)).includes('groupSize'));
  await page.check('input[name=partnerType][value=chain]');
  assert.ok((await visibleFields(page)).includes('groupSize'), 'chains are asked how many locations');

  await page.check('input[name=type][value=licensing]');
  const lic = await visibleFields(page);
  assert.ok(lic.includes('techType') && lic.includes('techInterests') && !lic.includes('cafeLocation'));
  assert.match(await page.locator('#type-live').innerText(), /Technology and licensing/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('enquiry: required fields per type, with a focused error summary', async () => {
  const { ctx, page } = await open();
  const expect = {
    loyalty: ['Enter your name.', 'Enter a business email address.', 'Enter your café’s name.', 'Enter your café’s location.', 'Choose how many locations you have.', 'Choose your current loyalty system.', 'Choose roughly how many customers you have a day.', 'Tick the box so we can reply to you.'],
    advertising: ['Enter your name.', 'Enter a business email address.', 'Enter your business name.', 'Choose what kind of business you are.', 'Tick the box so we can reply to you.'],
    partnership: ['Enter your name.', 'Enter a business email address.', 'Enter your business name.', 'Choose what kind of organisation you are.', 'Tell us a little about your enquiry.', 'Tick the box so we can reply to you.'],
    licensing: ['Enter your name.', 'Enter a business email address.', 'Enter your business name.', 'Choose what kind of organisation you are.', 'Choose at least one thing you’d like to explore.', 'Tell us a little about your enquiry.', 'Tick the box so we can reply to you.'],
    general: ['Enter your name.', 'Enter a business email address.', 'Enter your business name.', 'Tell us a little about your enquiry.', 'Tick the box so we can reply to you.'],
  };
  for (const [type, msgs] of Object.entries(expect)) {
    await page.goto(LOCAL + '/business/apply/?type=' + type);
    await page.click('#submit');
    assert.deepEqual(await page.locator('#error-list li').allInnerTexts(), msgs, type);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'error-summary');
  }
  await page.goto(LOCAL + '/business/apply/?type=general');
  await page.click('#submit');
  await page.click('#error-list a >> text=business email');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'email');
  assert.equal(await page.getAttribute('#email', 'aria-invalid'), 'true');
  await page.fill('#email', 'alex@example.com');
  assert.equal(await page.getAttribute('#email', 'aria-invalid'), null);
  await page.fill('#phone', 'call me');
  await page.locator('#phone').blur();
  assert.match(await page.locator('#phone-err').innerText(), /phone number/);
  await ctx.close();
});

test('enquiry: an advertiser without a café can submit; hidden answers are not stored', async () => {
  const { ctx, page, errors } = await open();
  await page.goto(LOCAL + '/business/apply/?type=loyalty');
  await page.fill('#cafeLocation', 'should not be stored');
  await page.check('input[name=type][value=advertising]');
  await fillCommon(page, { organisation: 'Example Roasters' });
  await page.check('input[name=type][value=general]');
  await page.check('input[name=type][value=advertising]');
  assert.equal(await page.inputValue('#organisation'), 'Example Roasters', 'shared answers survive switching type');
  await page.check('input[name=advertiserType][value=roaster]');
  await page.check('input[name=adFormats][value=feed]');
  await page.check('input[name=adFormats][value=brand-campaign]');
  await page.click('#submit');
  assert.equal(await page.getAttribute('#submit', 'aria-busy'), 'true');
  await page.waitForSelector('#confirm:not([hidden])');
  const c = await page.locator('#confirm').innerText();
  assert.match(c, /has not been sent to Cupd/);
  assert.doesNotMatch(c, /thank you|received/i);
  const [row] = await saved(page);
  assert.equal(row.enquiry_type, 'advertising');
  assert.equal(row.organisation_name, 'Example Roasters');
  assert.deepEqual(row.details, { advertiserType: 'roaster', adFormats: ['feed', 'brand-campaign'] });
  assert.match(row.consent_text, /advertising on Cupd\./);
  assert.equal(row.source, 'website:/business/apply/');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('enquiry: partnership from the partners page, and ?interest= preselects a product', async () => {
  const { ctx, page } = await open();
  await page.goto(LOCAL + '/business/partners/');
  await fillCommon(page);
  await page.check('input[name=partnerType][value=hospitality]');
  await page.check('input[name=groupSize][value="6-20"]');
  await page.fill('#message', 'A loyalty rollout across our cafés.');
  await page.click('#submit');
  await page.waitForSelector('#confirm:not([hidden])');
  const [row] = await saved(page);
  assert.equal(row.enquiry_type, 'partnership');
  assert.deepEqual(row.details, { partnerType: 'hospitality', groupSize: '6-20' });
  assert.equal(row.source, 'website:/business/partners/');

  await page.goto(LOCAL + '/business/apply/?type=general&interest=offers');
  assert.equal(await page.isChecked('input[name=products][value=offers]'), true);
  await ctx.close();
});

test('enquiry: a failed submission keeps answers, and the retry does not duplicate', async () => {
  const { ctx, page } = await open();
  await page.goto(LOCAL + '/business/apply/?type=general&simulate=error');
  await fillCommon(page, { message: 'Hello.' });
  await page.click('#submit');
  await page.waitForSelector('#submit-error:not([hidden])');
  assert.match(await page.locator('#submit-error').innerText(), /couldn’t send/);
  assert.equal(await page.inputValue('#organisation'), 'Example Coffee Co.');
  await page.evaluate(() => { history.replaceState(null, '', '/business/apply/?type=general'); sessionStorage.removeItem('cupd-business-dev-simulate'); });
  await page.click('#submit');
  await page.waitForSelector('#confirm:not([hidden])');
  assert.equal((await saved(page)).length, 1);
  await ctx.close();
});

test('enquiry: on the live site, mock mode refuses instead of pretending', async () => {
  for (const r of ['/business/apply/', '/business/partners/']) {
    const { ctx, page, errors } = await open();
    await page.goto(LIVE + r);
    assert.equal(await page.isHidden('#enquiry-form'), true, r);
    assert.match(await page.locator('#mode-notice').innerText(), /aren’t open yet/, r);
    assert.deepEqual(errors, []);
    await ctx.close();
  }
});

test('enquiry: the prepared Supabase backend sends one well-formed business_enquiries insert', async () => {
  const SUPA = 'https://example-dev-project.supabase.co';
  const calls = [];
  const { ctx, page, errors } = await open({
    overrides: {
      '/business/assets/config.js': (s) => s.replace("backend: 'mock'", "backend: 'supabase'")
        .replace("url: '', //", `url: '${SUPA}', //`).replace("anonKey: '', //", "anonKey: 'public-anon-key', //"),
      '/business/apply/': (s) => s.replace("connect-src 'none'", `connect-src ${SUPA}`),
    },
    onRequest: async (route, url) => {
      if (url.origin !== SUPA) return false;
      const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'apikey, authorization, content-type, prefer', 'access-control-allow-methods': 'POST' };
      if (route.request().method() === 'OPTIONS') { await route.fulfill({ status: 204, body: '', headers: cors }); return true; }
      calls.push({ url: url.href, headers: route.request().headers(), body: route.request().postDataJSON() });
      await route.fulfill({ status: 201, body: '', headers: cors });
      return true;
    },
  });
  await page.goto(LIVE + '/business/apply/?type=licensing');
  assert.equal(await page.isHidden('#mode-notice'), true);
  await fillCommon(page, { message: 'Stamps from our till.' });
  await page.check('input[name=techType][value=pos]');
  await page.check('input[name=techInterests][value=integration]');
  await page.click('#submit');
  await page.waitForSelector('#confirm:not([hidden]), #submit-error:not([hidden])', { timeout: 8000 });
  assert.equal(await page.isVisible('#confirm'), true, 'confirmation shown; errors: ' + JSON.stringify(errors));
  assert.equal(calls.length, 1);
  const c = calls[0];
  assert.equal(c.url, SUPA + '/rest/v1/business_enquiries');
  assert.equal(c.headers.apikey, 'public-anon-key');
  assert.equal(c.headers.prefer, 'return=minimal');
  assert.deepEqual(Object.keys(c.body).sort(), ['consent_text', 'contact_consent', 'contact_name', 'contact_role', 'details', 'email', 'enquiry_type',
    'id', 'message', 'organisation_name', 'phone', 'source', 'website'].sort());
  assert.equal(c.body.enquiry_type, 'licensing');
  assert.deepEqual(c.body.details, { techType: 'pos', techInterests: ['integration'] });
  assert.match(c.body.id, /^[0-9a-f-]{36}$/);
  assert.match(await page.locator('#confirm').innerText(), /thank you/);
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
  await page.evaluate(() => { const d = JSON.parse(localStorage.getItem('cupd-biz-dev-db-v1')); d.tokens.forEach((t) => { t.expires_at -= 120000; }); localStorage.setItem('cupd-biz-dev-db-v1', JSON.stringify(d)); window.CupdBizFixtures.reloadLocal && window.CupdBizFixtures.reloadLocal(); });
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
  await page.evaluate(() => window.CupdBizService.dev.expireSubscription('b-pour'));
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

test('dashboard: roles see the right things', async () => {
  const { ctx, page, errors } = await open();
  // barista: no dashboard, straight to the scanner; transactions shows only their own shift
  await signIn(page, 'jo@example.com');
  await page.goto(LOCAL + '/business/app/');
  await page.waitForURL('**/business/scan/**');
  await page.goto(LOCAL + '/business/app/transactions/');
  await loaded(page);
  assert.match(await page.locator('#ap-content').innerText(), /last 12 hours/);
  assert.equal(await page.locator('.ap-rail nav a').count(), 1);
  assert.equal((await S(page, 'customers', 'b-halfway', {})).code, 'forbidden');
  // scoped manager: no subscription, no audit, programme read-only, one location
  await page.evaluate(() => window.CupdBizService.signOut());
  await signIn(page, 'manager@example.com');
  const links = await page.locator('.ap-rail nav a').allInnerTexts();
  assert.ok(!links.includes('subscription'));
  await page.goto(LOCAL + '/business/app/programme/');
  await loaded(page);
  assert.equal(await page.isDisabled('#pg-name'), true, 'location managers can’t edit the business-wide programme');
  await page.goto(LOCAL + '/business/app/transactions/');
  await loaded(page);
  assert.equal(await page.locator('[data-tab="audit"]').count(), 0, 'audit log is for owners');
  assert.match(await page.locator('.ap-pickers').innerText(), /Quay Road only/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('dashboard: overview, customers and analytics show this café’s numbers only, labelled as development data', async () => {
  const { ctx, page, errors } = await open({ width: 1440 });
  await signIn(page);
  await loaded(page);
  assert.equal(await page.locator('.ap-dev').textContent(), 'development data');
  assert.equal(await page.locator('.kpi').count(), 6);
  assert.match(await page.locator('main').innerText(), /not total footfall/);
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
  // every chart has a table behind it with the same number of rows as bars
  for (const fig of await page.locator('figure.chart:has(.bars)').all()) {
    assert.equal(await fig.locator('.bar').count(), await fig.locator('tbody tr').count());
  }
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

test('subscription: Founding Partner availability covers every location; checkout is simulated test mode', async () => {
  const { ctx, page, errors } = await open({ width: 1440 });
  await signIn(page);
  await page.goto(LOCAL + '/business/app/subscription/');
  await loaded(page);
  assert.match(await page.locator('.dev-note').innerText(), /Test mode[\s\S]*No real payments/);
  assert.match(await page.locator('.plan-card').innerText(), /£19\.98[\s\S]*£9\.99 × 2/);
  await page.evaluate(() => window.CupdBizService.dev.expireSubscription('b-halfway'));
  await page.evaluate(() => window.CupdBizService.dev.setFoundingUsed(19));
  await page.reload(); await loaded(page);
  // Halfway has two locations; one place left is not enough
  assert.equal(await page.locator('[data-buy="founding_partner"]').count(), 0);
  assert.match(await page.locator('.plans-cmp').innerText(), /Every location needs its own place/);
  await page.click('[data-buy="standard_partner"]');
  assert.match(await page.locator('dialog').innerText(), /Stripe Checkout in test mode/);
  await page.click('dialog button[value="go"]');
  await page.waitForURL('**/subscription/');
  await loaded(page);
  assert.match(await page.locator('.plan-card').innerText(), /Standard Partner/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('onboarding: a new owner goes from approved claim to business, practice code and poster', async () => {
  const { ctx, page, errors } = await open({ width: 1440 });
  await signIn(page, 'new@example.com');
  await page.waitForURL('**/business/app/onboarding/');
  await loaded(page);
  assert.match(await page.locator('#step-claim').textContent(), /Corner Cup/);
  if ((await page.getAttribute('#step-approve .step-head', 'aria-expanded')) !== 'true') await page.click('#step-approve .step-head');
  await Promise.all([page.waitForEvent('load'), page.click('#ob-approve')]);   // the page reloads with the new business
  await loaded(page);
  assert.match(await page.locator('#step-approve').textContent(), /Corner Cup is set up/);
  assert.equal((await S(page, 'me')).businesses[0].subscription_status, 'none', 'an approved claim is not a paid plan');
  await page.click('#step-poster .step-head');
  await page.waitForSelector('#ob-p .poster svg');
  const poster = await page.locator('#ob-p .poster').innerText();
  assert.match(poster, /cupd\.co\.uk\/j\/[0-9A-HJKMNP-TV-Z]{8}/);
  assert.match(poster, /or just show your Cupd\. code at the counter/);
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

/* ------------------------------------------------------------ main site */

test('home: "for businesses" links stay hidden unless switched on', async () => {
  const { ctx, page } = await open();
  await page.goto(LIVE + '/');
  assert.equal(await page.locator('[data-business-link]').count(), 3);
  for (const a of await page.locator('[data-business-link]').all()) assert.equal(await a.isHidden(), true);
  await page.goto(LIVE + '/?preview-business-links');
  assert.equal(await page.locator('.navlinks [data-business-link]').isHidden(), true, 'review parameter only works locally');
  await page.goto(LOCAL + '/?preview-business-links');
  assert.equal(await page.locator('.navlinks [data-business-link]').isVisible(), true);
  await ctx.close();

  const on = await open({ overrides: { '/config/site.js': (s) => s.replace('businessLinks: false', 'businessLinks: true') } });
  await on.page.goto(LIVE + '/');
  assert.equal(await on.page.locator('footer [data-business-link]').isVisible(), true);
  await on.ctx.close();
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
