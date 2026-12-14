/* Contract tests for business/assets/service/supabase-adapter.js against the
   app's contract v2.6.0, with a FAKE supabase-js client. Nothing here
   touches a network or a real project.

   Also writes docs/cafes/rpc-calls.json: every database function, Edge
   Function and Storage call the website makes, with its parameter names,
   so the app session can diff it against the SQL.

   Run: node --test tests/business/adapter-contract.test.mjs */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const SRC = await readFile(join(ROOT, 'business/assets/service/supabase-adapter.js'), 'utf8');
const CODE = SRC.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');   // without comments

const ok = (data) => ({ data, error: null });
const raise = (message) => ({ data: null, error: { message } });
const USER = { id: 'u-1', email: 'owner@example.com', email_confirmed_at: '2026-12-01T00:00:00Z', user_metadata: { username: 'alex.demo', display_name: 'Alex' } };

/* A fake supabase-js v2 client. `rpc` answers from `responses[fn]`
   (a value, or a function of the args). Every call is recorded. */
function load(responses = {}, { user = USER, configured = true, edge, upload } = {}) {
  const calls = [];
  let created = 0;
  const client = {
    rpc(fn, args) {
      calls.push({ kind: 'rpc', fn, args });
      const r = responses[fn];
      const v = typeof r === 'function' ? r(args) : r;
      return v instanceof Error ? Promise.reject(v) : Promise.resolve(v === undefined ? ok({ ok: true }) : v);
    },
    auth: {
      getUser: () => Promise.resolve({ data: { user } }),
      getSession: () => Promise.resolve({ data: { session: user ? { user } : null } }),
      signInWithPassword: (o) => { calls.push({ kind: 'auth', fn: 'signInWithPassword', args: { email: o.email } }); return Promise.resolve(responses['auth.signIn'] || { data: { user }, error: null }); },
      signUp: (o) => { calls.push({ kind: 'auth', fn: 'signUp', args: o }); return Promise.resolve(responses['auth.signUp'] || { data: { session: null, user: {} }, error: null }); },
      resetPasswordForEmail: (e, o) => { calls.push({ kind: 'auth', fn: 'resetPasswordForEmail', args: o }); return Promise.resolve({ error: null }); },
      updateUser: (a, o) => { calls.push({ kind: 'auth', fn: 'updateUser', args: Object.assign({}, a, o || {}) }); return Promise.resolve(responses['auth.updateUser'] || { error: null }); },
      signInWithOAuth: (o) => { calls.push({ kind: 'auth', fn: 'signInWithOAuth', args: Object.assign({ provider: o.provider }, o.options) }); return Promise.resolve(responses['auth.oauth'] || { data: { url: 'https://x' }, error: null }); },
      signOut: () => Promise.resolve({}),
    },
    storage: { from: (bucket) => ({ upload: (path, file, opt) => { calls.push({ kind: 'storage', fn: 'upload', args: { bucket, path, contentType: opt.contentType, upsert: opt.upsert } }); return Promise.resolve(upload || { error: null }); } }) },
    functions: { invoke: (name, o) => { calls.push({ kind: 'edge', fn: name, args: o.body }); return Promise.resolve(edge ? edge(name, o) : ok({ url: 'https://checkout.stripe.com/c/pay/cs_test_x' })); } },
  };
  class Blob { constructor(parts, o) { this.type = o.type; this.size = parts.reduce((a, p) => a + p.length, 0); } }
  const ctx = { location: { origin: 'https://cupd.co.uk' }, localStorage: { getItem: () => null, setItem() {} }, console, Intl, Promise, Date, Blob, atob: (s) => Buffer.from(s, 'base64').toString('binary'), Uint8Array };
  ctx.window = ctx;
  ctx.supabase = { createClient: (url, key) => { created++; assert.match(url, /^https:\/\/[a-z0-9]+\.supabase\.co$/); assert.equal(key, 'anon-test-key'); return client; } };
  vm.runInNewContext(SRC, ctx);
  const api = ctx.CupdBizSupabaseAdapter.create(configured ? { url: 'https://previewref.supabase.co', anonKey: 'anon-test-key' } : {});
  const rpcs = () => calls.filter((c) => c.kind === 'rpc').map((c) => c.fn);
  return { api, calls, rpcs, created: () => created, A: ctx.CupdBizSupabaseAdapter };
}
const plain = (o) => JSON.parse(JSON.stringify(o));   // cross-realm objects → comparable

/* --------------------------------------------------------------- basics */

test('contract version, no keys, no deprecated or admin calls', () => {
  const { A } = load();
  assert.equal(A.contract, '2.6.0');
  assert.doesNotMatch(SRC, /service_role|sk_(live|test)_|whsec_|rk_live|eyJ[A-Za-z0-9_-]{20,}/, 'no secrets');
  assert.doesNotMatch(CODE, /get_my_businesses/, 'v1 get_my_businesses is never called (deprecated, removed in v3)');
  assert.doesNotMatch(CODE, /'admin_|'billing_|'commercial_reserve|business_loyalty_members|p_card_id/, '§14 must-nots and removed v1 names');
  assert.doesNotMatch(CODE, /storage\.from\('claim-evidence'\)\.(download|createSignedUrl|list|getPublicUrl)/, 'claim evidence is never read back');
});

test('unconfigured: every operation refuses with not_configured and no client is created', async () => {
  const { api, created } = load({}, { configured: false });
  for (const op of Object.keys(api).filter((k) => typeof api[k] === 'function' && !/^(onboarding|saveOnboarding|signOut|session|treatsPlan|checkoutSession|payCheckout|portalSetCancel|portalUpdateCard|_)/.test(k))) {
    const r = await api[op]('x', 'y', 'z');
    assert.equal(r.code, 'not_configured', op);
  }
  assert.equal(created(), 0);
});

/* ------------------------------------------- refusals and raised errors */

test('refusals pass through; raised codes become codes; anything else is server_error; a failed request is network_error', async () => {
  const { api } = load({
    business_invite_by_email: (a) => a.p_role === 'owner' ? ok({ ok: false, code: 'owner_limit', limit: 3 }) : ok({ ok: false, code: 'editor_limit', limit: 2 }),
    business_set_member_role: raise('forbidden'),
    business_remove_member: ok({ ok: false, code: 'last_owner' }),
    cafe_profile_save: raise('duplicate key value violates unique constraint "x"'),
    cafe_media_remove: new Error('fetch failed'),
  });
  assert.deepEqual(plain(await api.inviteByEmail('b', 'a@b.co', 'owner')), { ok: false, code: 'owner_limit', limit: 3 });
  assert.deepEqual(plain(await api.inviteByEmail('b', 'a@b.co', 'editor')), { ok: false, code: 'editor_limit', limit: 2 });
  assert.equal((await api.setMemberRole('m', 'owner')).code, 'forbidden');
  assert.equal((await api.removeMember('m')).code, 'last_owner');
  assert.equal((await api.profileSave('c', {}, 1)).code, 'server_error', 'a raw database message never reaches the page');
  assert.equal((await api.mediaRemove('m')).code, 'network_error');
});

/* --------------------------------------------------------------- §2 sign-up */

test('sign-up: username checked first; invalid or taken never calls Auth; valid is sent as metadata; destination never in the link', async () => {
  let t = load({ is_username_available: (a) => ok(a.p_username !== 'alex.demo') });
  assert.equal((await t.api.signUp('Al', 'al@example.com', 'password1', 'Bad Name')).code, 'invalid_username');
  assert.equal((await t.api.signUp('Al', 'al@example.com', 'password1', 'alex.demo')).code, 'username_taken');
  assert.equal(t.calls.filter((c) => c.fn === 'signUp').length, 0, 'Auth not called for a bad username');
  const r = await t.api.signUp('Al Jones', ' al@example.com ', 'password1', 'Al.Jones');
  assert.equal(r.ok, true);
  const su = t.calls.find((c) => c.fn === 'signUp').args;
  assert.equal(su.email, 'al@example.com');
  assert.deepEqual(plain(su.options.data), { display_name: 'Al Jones', username: 'al.jones' });
  assert.equal(su.options.emailRedirectTo, 'https://cupd.co.uk/cafes/confirm/', 'exactly the allowlisted confirm page, with no next or token');
  t = load({ is_username_available: ok({ available: true }) });
  await t.api.signUp('Al', 'al@example.com', 'password1');
  assert.ok(!('username' in t.calls.find((c) => c.fn === 'signUp').args.options.data), 'no username: the trigger makes user_xxxxxxxx');
  assert.ok(!t.rpcs().includes('is_username_available'));
  t = load({ is_username_available: ok(true), 'auth.signUp': { data: null, error: { message: 'Database error saving new user' } } });
  assert.equal((await t.api.signUp('Al', 'al@example.com', 'password1', 'racey')).code, 'username_taken', 'lost a race for the name');
  t = load();
  await t.api.requestPasswordReset('a@b.co');
  assert.equal(t.calls.find((c) => c.fn === 'resetPasswordForEmail').args.redirectTo, 'https://cupd.co.uk/cafes/reset/');
});

/* ------------------------------------------------------------ §7 profile */

test('profile: fields under `fields`, nulls dropped; content_status lists hidden only; media hidden by status or map; stats from the public profile', async () => {
  const { api, rpcs } = load({
    get_my_cafe_memberships: ok({ ok: true, memberships: [{ business_id: 'b', cafe_id: 'c', cafe_name: 'Cupd Café', cafe_address: '1 St', location_id: 'l', role: 'editor', permissions: ['profile.edit', 'media.manage'], treats: { enabled: false, state: 'none' } }], invitations: [] }),
    cafe_profile_get: ok({ ok: true, cafe_id: 'c', version: 4, updated_at: 't',
      fields: { description: 'Hi', story: null, website_url: null, socials: null, contact_email: null, contact_phone: null, coffee: null, dietary_options: ['oat_milk'], amenities: [], opening_hours: null },
      content_status: { story: { status: 'hidden', reason: 'Off-topic' }, 'media:m2': { status: 'hidden', reason: 'Not the café' } },
      media: [{ media_id: 'm1', kind: 'cover', url: 'u1', status: 'visible', reason: null }, { media_id: 'm2', kind: 'gallery', url: 'u2' }, { media_id: 'm3', kind: 'menu_pdf', url: 'u3', status: 'hidden', reason: 'Wrong file' }] }),
    get_cafe_public_profile: ok({ ok: true, cafe_name: 'Cupd Café', cafe_address: '1 St', community: { cupds: 42, people: null, average_rating: null, rating_count: 3 } }),
  });
  await api.me();
  const p = plain(await api.profileGet('c'));
  assert.deepEqual(p.fields, { description: 'Hi', dietary_options: ['oat_milk'], amenities: [] });
  assert.equal(p.content_status.story.content_status, 'hidden');
  assert.equal(p.content_status.story.reason, 'Off-topic');
  assert.equal(p.content_status.description.content_status, 'visible');
  assert.deepEqual(p.media.map((m) => [m.id, m.content_status, m.hidden_reason]), [['m1', 'visible', null], ['m2', 'hidden', 'Not the café'], ['m3', 'hidden', 'Wrong file']]);
  assert.deepEqual(p.stats, { rating: null, rating_count: 3, cupds: 42, people: null }, 'suppressed values stay null, never 0');
  assert.equal(p.cafe_name, 'Cupd Café');
  assert.equal(p.can_media, true);
  assert.deepEqual(rpcs().slice(-2), ['cafe_profile_get', 'get_cafe_public_profile']);
});

test('profile save, history, media: exact names and parameters; storage only at the reserved path', async () => {
  const { api, calls } = load({ cafe_media_begin_upload: ok({ ok: true, media_id: 'm9', path: 'c/m9' }) });
  await api.profileSave('c', { coffee: { roasters: [], beans: [] }, dietary_options: ['decaf'], amenities: ['wifi'] }, 4);
  await api.profileHistory('c', 200);
  await api.mediaBegin('c', 'menu_pdf', 'application/pdf', 1234);
  await api.mediaUpload('c/m9', 'data:application/pdf;base64,' + Buffer.from('%PDF').toString('base64'));
  await api.mediaFinish('m9', null, null);
  const byFn = Object.fromEntries(calls.map((c) => [c.fn, c.args]));
  assert.deepEqual(Object.keys(byFn.cafe_profile_save), ['p_cafe_id', 'p_fields', 'p_expected_version']);
  assert.equal(byFn.cafe_profile_history.p_limit, 50, 'limit capped');
  assert.deepEqual(plain(byFn.cafe_media_begin_upload), { p_cafe_id: 'c', p_kind: 'menu_pdf', p_mime: 'application/pdf', p_bytes: 1234 });
  assert.deepEqual(plain(byFn.upload), { bucket: 'cafe-media', path: 'c/m9', contentType: 'application/pdf', upsert: false });
});

/* ------------------------------------------------------- §6 claims, evidence */

test('claims: submit returns the claim id (read back); evidence goes to the private bucket, upload only, and lists no URLs', async () => {
  const { api, calls } = load({
    submit_cafe_claim: ok({ status: 'pending', review_state: null }),   // pre-2.5.0 shape: id read back
    get_my_cafe_claims: ok([{ claim_id: 'cl-1', cafe_id: 'c', status: 'pending' }, { claim_id: 'cl-0', cafe_id: 'c', status: 'rejected' }]),
    claim_evidence_begin_upload: (a) => a.p_mime === 'image/gif' ? ok({ ok: false, code: 'invalid_mime' }) : ok({ ok: true, evidence_id: 'e1', path: 'cl-1/e1' }),
    claim_evidence_list: ok([{ evidence_id: 'e1', file_name: 'bill.pdf', mime: 'application/pdf', bytes: 10, uploaded_at: 't', url: 'https://leak.example/x', path: 'cl-1/e1' }]),
    cafe_search: ok({ ok: true, cafes: [] }),
  });
  assert.equal((await api.submitClaim('c', 'Biz', 'a@b.co', '')).claim_id, 'cl-1');
  assert.equal((await api.claimEvidenceBegin('cl-1', 'image/gif', 10)).code, 'invalid_mime');
  const b = await api.claimEvidenceBegin('cl-1', 'application/pdf', 10, 'bill.pdf');
  assert.deepEqual(plain(calls.filter((c) => c.fn === 'claim_evidence_begin_upload').pop().args), { p_claim_id: 'cl-1', p_mime: 'application/pdf', p_bytes: 10, p_file_name: 'bill.pdf' });
  assert.equal((await api.claimEvidenceUpload(b.path, { type: 'application/pdf', size: 10 })).ok, true);
  assert.equal((await api.claimEvidenceUpload('../cafe-media/x', { type: 'application/pdf' })).ok, false, 'a strange path is refused before Storage');
  await api.claimEvidenceFinish('e1');
  const list = plain(await api.claimEvidenceList('cl-1'));
  assert.deepEqual(Object.keys(list.files[0]).sort(), ['bytes', 'evidence_id', 'file_name', 'mime', 'uploaded_at'], 'no url or path, even if the server sent one');
  const up = calls.filter((c) => c.fn === 'upload');
  assert.equal(up.length, 1);
  assert.deepEqual(plain(up[0].args), { bucket: 'claim-evidence', path: 'cl-1/e1', contentType: 'application/pdf', upsert: false });
  // v2.5.0: claim_id comes back from submit_cafe_claim, with no second call
  const v25 = load({ submit_cafe_claim: ok({ status: 'pending', claim_id: 'cl-9' }) });
  assert.equal((await v25.api.submitClaim('c', 'Biz', 'a@b.co', '')).claim_id, 'cl-9');
  assert.ok(!v25.rpcs().includes('get_my_cafe_claims'));
  const sub = calls.find((c) => c.fn === 'submit_cafe_claim').args;
  assert.deepEqual(Object.keys(sub), ['p_cafe_id', 'p_business_name', 'p_business_email', 'p_note']);
  await api.cafeSearch('  tide ');
  assert.deepEqual(plain(calls.find((c) => c.fn === 'cafe_search').args), { p_query: 'tide', p_limit: 20 });
});

/* ------------------------------------------------------------- §4 Treats setup */

test('Treats setup: programme and join code from business_get_treats_setup; removed rewards are archived', async () => {
  const setup = ok({ ok: true, program: { program_id: 'p', name: 'Card', status: 'active', stamps_required: 8, max_stamps_per_visit: 1, stamp_cooldown_minutes: 10, daily_stamp_cap: 5, terms: '', eligible_purchases: '', wallet_approval_enabled: false,
    rewards: [{ reward_id: 'r1', name: 'Drink', stamps_cost: 8, status: 'active' }, { reward_id: 'r2', name: 'Cake', stamps_cost: 6, status: 'active' }] },
    locations: [{ location_id: 'l', cafe_id: 'c', cafe_name: 'Cupd Café', join_code: 'ABCD2345' }] });
  const { api, calls, rpcs } = load({
    business_get_treats_setup: setup, business_treats_status: ok({ ok: true, state: 'active' }),
    get_my_cafe_memberships: ok({ ok: true, memberships: [{ business_id: 'b', cafe_id: 'c', location_id: 'l', role: 'owner', permissions: [] }] }),
    cafe_profile_get: ok({ ok: true, version: 1, fields: {}, content_status: { 'media:m2': { status: 'hidden', reason: 'x' } },
      media: [{ media_id: 'm2', kind: 'logo', url: 'https://cdn.example/hidden.png' }, { media_id: 'm1', kind: 'logo', url: 'https://cdn.example/logo.png' }, { media_id: 'm3', kind: 'cover', url: 'https://cdn.example/c.jpg' }] }),
    loyalty_save_program: ok({ ok: true, program_id: 'p' }),
  });
  await api.me();
  const pr = plain(await api.programme('b'));
  assert.equal(pr.programme.daily_cap, 5);
  assert.equal(pr.logo, 'https://cdn.example/logo.png', 'the logo comes from the café profile; hidden media are skipped');
  assert.ok(!('brand' in pr));
  assert.ok(!rpcs().some((f) => /business_(get|save)_brand/.test(f)), 'branding RPCs are retired (D8)');
  assert.deepEqual(pr.rewards.map((r) => r.id), ['r1', 'r2']);
  assert.deepEqual(plain(await api.joinCode('l')), { ok: true, join_code: 'ABCD2345', cafe_name: 'Cupd Café', business_name: 'Cupd Café' });
  await api.saveProgramme('b', { name: 'Card', stamps_required: 8, max_stamps_per_visit: 1, cooldown_minutes: 10, daily_cap: 5, status: 'active', rewards: [{ id: 'r1', name: 'Drink', stamps_cost: 8 }] });
  const saves = calls.filter((c) => c.fn === 'loyalty_save_reward').map((c) => [c.args.p_reward_id, c.args.p_status]);
  assert.deepEqual(saves, [['r1', 'active'], ['r2', 'archived']]);
  assert.ok(!rpcs().includes('get_my_businesses'));
  const forbidden = load({ business_get_treats_setup: raise('forbidden'), business_treats_status: ok({ ok: true, state: 'none' }) });
  assert.equal((await forbidden.api.programme('b')).code, 'forbidden', 'editors and staff are refused by the server');
});

/* ------------------------------------------------------ §11.5 Treats summary */

test('Treats summary: Europe/London dates, inclusive; counts kept as numbers or null; contract bands', async () => {
  const { api, calls } = load({ business_treats_summary: ok({ ok: true, from: '2026-03-02', to: '2026-03-29', members_total: 120, new_members: null, active_members: 48, lapsed_members: 30, rewards_ready: 9, redemptions: 11, stamps_issued: 302,
    progress_bands: [{ band: '0-24', cards: 40 }, { band: '100', cards: 9 }] }) });
  const r = plain(await api.treatsSummary('b', '2026-03-01T23:30:00Z', '2026-03-29T23:30:00Z'));
  const a = calls.find((c) => c.fn === 'business_treats_summary').args;
  assert.equal(a.p_from, '2026-03-01', 'GMT: same day');
  assert.equal(a.p_to, '2026-03-30', 'BST: 23:30 UTC is already the next day in London');
  assert.equal(r.new_members, null);
  assert.deepEqual(r.progress_bands, [{ band: '0-24', cards: 40 }, { band: '100', cards: 9 }]);
});

/* ------------------------------------------------- §11.2 Edge Function errors */

test('Edge Functions: the refusal code is read from error.context.json(); only Stripe URLs are followed', async () => {
  const httpErr = (status, body) => ({ data: null, error: { name: 'FunctionsHttpError', message: 'Edge Function returned a non-2xx status code', context: { status, json: () => Promise.resolve(body) } } });
  let t = load({}, { edge: () => httpErr(503, { ok: false, code: 'billing_unavailable' }) });
  assert.equal((await t.api.treatsCheckout('b')).code, 'billing_unavailable');
  assert.deepEqual(plain(t.calls.find((c) => c.kind === 'edge')), { kind: 'edge', fn: 'treats-checkout', args: { business_id: 'b' } });
  t = load({}, { edge: () => httpErr(409, { ok: false, code: 'already_subscribed' }) });
  assert.equal((await t.api.treatsCheckout('b')).code, 'already_subscribed');
  t = load({}, { edge: () => httpErr(500, '<html>') });
  assert.equal((await t.api.treatsPortal('b')).code, 'server_error');
  t = load({}, { edge: () => ({ data: null, error: { name: 'FunctionsFetchError', message: 'Failed to send a request' } }) });
  assert.equal((await t.api.treatsPortal('b')).code, 'network_error');
  t = load({}, { edge: () => ok({ url: 'https://evil.example/checkout' }) });
  assert.equal((await t.api.treatsCheckout('b')).code, 'server_error', 'never follows a non-Stripe URL');
  t = load({}, { edge: () => ok({ url: 'https://billing.stripe.com/p/session/x' }) });
  assert.equal((await t.api.treatsPortal('b')).url, 'https://billing.stripe.com/p/session/x');
});

/* ------------------------------------------------------------ §4 memberships */

test('memberships: several cafés, roles and permissions per café, straight from the server', async () => {
  const { api } = load({ get_my_cafe_memberships: ok({ ok: true, memberships: [
    { business_id: 'b1', cafe_id: 'c1', location_id: 'l1', cafe_name: 'Cupd Café', role: 'owner', permissions: ['team.manage', 'billing.manage'], treats: { enabled: false, state: 'none' } },
    { business_id: 'b2', cafe_id: 'c2', location_id: 'l2', cafe_name: 'Cupd Café Quay', role: 'editor', permissions: ['profile.edit'], treats: { enabled: true, state: 'past_due' } }],
    invitations: [{ invitation_id: 'i', cafe_name: 'Fern', role: 'editor', expires_at: 't' }] }) });
  const me = plain(await api.me());
  assert.deepEqual(me.businesses.map((b) => [b.id, b.role, b.permissions.join()]), [['b1', 'owner', 'team.manage,billing.manage'], ['b2', 'editor', 'profile.edit']]);
  assert.equal(me.businesses[1].payment_problem, false, 'only owners see payment problems');
  assert.equal(me.invitations.length, 1);
  assert.equal(me.user.username, 'alex.demo');
  const out = load({}, { user: null });
  assert.equal((await out.api.me()).code, 'not_signed_in');
});

/* ------------------------------------------- v2.5.0 ledger card ref, email change */

test('ledger: p_card_ref (upper case, no #, six letters or digits, else null); there is no p_search', async () => {
  const { api, calls } = load({ business_ledger: ok({ ok: true, entries: [] }) });
  const sent = async (v) => { await api.ledger('b', { card_ref: v }); return plain(calls.filter((c) => c.fn === 'business_ledger').pop().args); };
  const a = await sent('#k7q2mx');
  assert.equal(a.p_card_ref, 'K7Q2MX');
  assert.ok(!('p_search' in a));
  assert.deepEqual(Object.keys(a), ['p_business_id', 'p_location_id', 'p_from', 'p_to', 'p_types', 'p_staff_user_id', 'p_card_ref', 'p_include_practice', 'p_limit', 'p_before_id'], 'contract order');
  for (const bad of ['K7Q2M', 'K7Q2MXX', 'k7-q2m', "'; drop", 1234, null, undefined, '']) assert.equal((await sent(bad)).p_card_ref, null, 'not sent: ' + bad);
});

test('changeEmail: Supabase updateUser with the confirm redirect; refusals mapped; nothing else called', async () => {
  let t = load({});
  assert.equal((await t.api.changeEmail('not an email')).code, 'invalid_email');
  assert.equal(t.calls.length, 0, 'an invalid address is never sent');
  const r = await t.api.changeEmail(' Alex.Real@Example.com ');
  assert.deepEqual(plain(r), { ok: true, email: 'alex.real@example.com' });
  assert.deepEqual(plain(t.calls.pop()), { kind: 'auth', fn: 'updateUser', args: { email: 'alex.real@example.com', emailRedirectTo: 'https://cupd.co.uk/cafes/confirm/' } });
  t = load({ 'auth.updateUser': { error: { message: 'A user with this email address has already been registered' } } });
  assert.equal((await t.api.changeEmail('a@b.co')).code, 'email_in_use');
  t = load({ 'auth.updateUser': { error: { message: 'Email rate limit exceeded' } } });
  assert.equal((await t.api.changeEmail('a@b.co')).code, 'rate_limited');
});

/* ------------------------------------------- v2.6.0 notices, Apple and Google */

test('notices: me lists them; dismissNotice calls business_notice_dismiss with p_notice_id', async () => {
  const { api, calls } = load({ get_my_cafe_memberships: ok({ ok: true, memberships: [], invitations: [],
    notices: [{ notice_id: 'n1', kind: 'claim_approved', cafe_id: 'c1', cafe_name: 'Fern', created_at: 't' }, null, { kind: 'no id' }] }) });
  const me = plain(await api.me());
  assert.deepEqual(me.notices.map((n) => n.notice_id), ['n1'], 'malformed notices are dropped');
  assert.equal((await api.dismissNotice('n1')).ok, true);
  assert.deepEqual(plain(calls.pop()), { kind: 'rpc', fn: 'business_notice_dismiss', args: { p_notice_id: 'n1' } });
  const t = load({ business_notice_dismiss: raise('not_found') });
  assert.equal((await t.api.dismissNotice('nx')).code, 'not_found');
});

test('signInWithProvider: Apple and Google only, always back to /business/login/', async () => {
  const { api, calls } = load({});
  for (const p of ['apple', 'google']) {
    assert.equal((await api.signInWithProvider(p)).ok, true);
    assert.deepEqual(plain(calls.pop()), { kind: 'auth', fn: 'signInWithOAuth', args: { provider: p, redirectTo: 'https://cupd.co.uk/business/login/' } });
  }
  assert.equal((await api.signInWithProvider('github')).ok, false);
  assert.equal(calls.length, 0, 'other providers are never sent');
  const t = load({ 'auth.oauth': { data: null, error: { message: 'Unsupported provider: provider is not enabled' } } });
  assert.equal((await t.api.signInWithProvider('apple')).code, 'server_error');
});

/* --------------------------------------------- the call log for the app session */

test('writes docs/cafes/rpc-calls.json: every call the website makes, with parameter names', async () => {
  const { api, calls } = load({
    get_my_cafe_memberships: ok({ ok: true, memberships: [{ business_id: 'b', cafe_id: 'c', location_id: 'l', role: 'owner', permissions: ['media.manage'] }], invitations: [] }),
    business_get_treats_setup: ok({ ok: true, program: null, locations: [{ location_id: 'l', join_code: 'X' }] }),
    submit_cafe_claim: ok({ status: 'pending' }), get_my_cafe_claims: ok([]),
    loyalty_save_program: ok({ ok: true, program_id: 'p' }), is_username_available: ok(true),
    cafe_profile_get: ok({ ok: true, version: 1, fields: {}, media: [] }), cafe_media_begin_upload: ok({ ok: true, media_id: 'm', path: 'c/m' }), claim_evidence_begin_upload: ok({ ok: true, evidence_id: 'e', path: 'cl/e' }),
  });
  const run = {
    me: [], features: [], cafeSearch: ['tide'], submitClaim: ['c', 'Biz', 'a@b.co', 'note'], myClaims: [],
    claimEvidenceBegin: ['cl', 'application/pdf', 10, 'bill.pdf'], claimEvidenceUpload: ['cl/e', { type: 'application/pdf', size: 10 }], claimEvidenceFinish: ['e'], claimEvidenceList: ['cl'],
    isUsernameAvailable: ['new.name'], changeEmail: ['a@b.co'], signUp: ['Name', 'a@b.co', 'password1', 'new.name'], signIn: ['a@b.co', 'x'], requestPasswordReset: ['a@b.co'],
    profileGet: ['c'], profileSave: ['c', { description: 'x' }, 1], profileHistory: ['c'], mediaBegin: ['c', 'gallery', 'image/jpeg', 10], mediaUpload: ['c/m', 'data:image/jpeg;base64,AA=='],
    mediaFinish: ['m', 100, 100], mediaUpdate: ['m', 'cap', 1], mediaRemove: ['m'], cafePublicProfile: ['c'], cafeInsights: ['c', '2026-11-01', '2026-11-28'],
    teamList: ['b'], inviteByEmail: ['b', 'a@b.co', 'editor'], resendInvitation: ['i'], revokeInvitation: ['i'], setMemberRole: ['m', 'editor'], removeMember: ['m'],
    dismissNotice: ['n'], signInWithProvider: ['apple'],
    invitationPreview: ['t'], invitationAccept: ['t'], invitationDecline: ['t'], invitationAcceptMine: ['i'], invitationDeclineMine: ['i'],
    treatsStatus: ['b'], treatsPlan: [], treatsCheckout: ['b'], treatsPortal: ['b'], treatsSummary: ['b', '2026-11-01', '2026-11-28'],
    programme: ['b'], saveProgramme: ['b', { name: 'x', stamps_required: 8, max_stamps_per_visit: 1, cooldown_minutes: 10, daily_cap: 3, status: 'active', rewards: [] }], joinCode: ['l'],
    scan: ['code', 'l'], addStamps: ['s', 1, 'k'], redeem: ['s', 'r', 'k'], reverse: ['e', 'reason', 'k'], customerHistory: ['b', 'k7q2mx'],
    ledger: ['b', { card_ref: 'K7Q2MX' }], stats: ['b', {}], auditEntries: ['b'], regenerateJoinCode: ['l'], issuePracticeCode: ['l'], resetPracticeCard: ['l', 'k'],
  };
  const log = [];
  for (const [op, args] of Object.entries(run)) {
    const before = calls.length;
    await api[op](...args);
    for (const c of calls.slice(before)) log.push({ operation: op, kind: c.kind, name: c.fn, params: c.kind === 'auth' ? Object.keys(c.args).sort() : Object.keys(c.args || {}) });
  }
  const seen = new Set(log.map((l) => l.kind + ':' + l.name + ':' + l.params.join(',')));
  const unique = log.filter((l) => { const k = l.kind + ':' + l.name + ':' + l.params.join(','); if (!seen.has(k)) return false; seen.delete(k); return true; });
  assert.ok(unique.some((l) => l.name === 'business_get_treats_setup'));
  assert.ok(!unique.some((l) => /^admin_|get_my_businesses|business_(get|save)_brand/.test(l.name)));
  assert.ok(!unique.some((l) => l.params.includes('p_search')));
  await writeFile(join(ROOT, 'docs/cafes/rpc-calls.json'), JSON.stringify({ contract: '2.6.0', generated_by: 'tests/business/adapter-contract.test.mjs', calls: unique }, null, 2) + '\n');
});
