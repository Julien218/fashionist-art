// node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { registerCockpitSso, BRIDGE_COOKIE } from '../server/cockpit-sso.mjs';

const COCKPIT = 'https://cockpit.jsinnovia.com';
const SITE = 'https://www.fashionistartdour.be';
const key = 'k'.repeat(43);
const ticket = 't'.repeat(43);
const grant = 'g'.repeat(43);

function setup({ identity = 'julien.pagin.pv@gmail.com', role = 'super_admin', env = { COCKPIT_SSO_SECRET: key } } = {}) {
  const calls = [];
  const live = new Set([grant]);
  const request = async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push({ url, auth: init.headers.Authorization, body });
    const op = url.split('/').pop();
    if (init.headers.Authorization !== `Bearer ${key}` || body.site_id !== 'fashionistart') return new Response('{}', { status: 401 });
    if (op === 'exchange') return body.ticket === ticket ? Response.json({ active: true, grant, email: identity }) : new Response('{}', { status: 401 });
    if (op === 'verify') return live.has(body.grant) ? Response.json({ active: true, email: identity }) : new Response('{}', { status: 401 });
    if (op === 'revoke') { live.delete(body.grant); return Response.json({ active: false }); }
    return new Response('{}', { status: 404 });
  };
  const app = express();
  app.use('/api', express.json());
  app.use('/api/integrations/cockpit', express.urlencoded({ extended: false }));
  const sso = registerCockpitSso(app, {
    env, request, siteOrigins: [SITE],
    isAdmin: (u) => u.role === 'admin' || u.role === 'super_admin',
    userForEmail: async (email) => ({ id: '1', email, role }),
  });
  app.get('/api/auth/me', async (req, res) => {
    const u = await sso.userFromRequest(req);
    if (!u) return res.status(401).json({ error: 'Non connecté', delegated: u === null });
    res.json({ email: u.email, role: u.role });
  });
  app.post('/api/auth/logout', async (req, res) => {
    await sso.revoke(req, res);
    res.append('Set-Cookie', 'fa_session=; Path=/; Max-Age=0');
    res.json({ ok: true });
  });
  app.post('/api/write', async (req, res) => res.json({ ok: !!(await sso.userFromRequest(req)) }));
  app.get('/Admin', (req, res) => res.send('admin'));
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  return { sso, calls, live, base, close: () => server.close() };
}

const post = (base, path, { origin = COCKPIT, body = `ticket=${ticket}`, cookie } = {}) => fetch(base + path, {
  method: 'POST', redirect: 'manual',
  headers: { Origin: origin, 'Content-Type': 'application/x-www-form-urlencoded', ...(cookie ? { Cookie: cookie } : {}) },
  body,
});

test('désactivé sans clé valide', async () => {
  const s = setup({ env: { COCKPIT_SSO_SECRET: 'court' } });
  assert.equal(s.sso.enabled, false);
  assert.equal((await post(s.base, '/api/integrations/cockpit/session')).status, 404);
  s.close();
});

test('ticket échangé : cookie partitionné, redirection vers /Admin, iframe limitée au Cockpit', async () => {
  const s = setup();
  const r = await post(s.base, '/api/integrations/cockpit/session');
  assert.equal(r.status, 200);
  const setCookie = r.headers.get('set-cookie');
  assert.match(setCookie, new RegExp(`^${BRIDGE_COOKIE}=${grant};`));
  for (const attr of ['HttpOnly', 'Secure', 'SameSite=None', 'Partitioned', 'Path=/']) assert.ok(setCookie.includes(attr), attr);
  assert.doesNotMatch(setCookie, /Domain=/);
  assert.equal(r.headers.get('content-security-policy'), `frame-ancestors 'self' ${COCKPIT}`);
  const html = await r.text();
  assert.match(html, /location\.replace\("\/Admin"\)/);
  assert.ok(!html.includes(grant) && !html.includes(ticket));
  assert.equal(s.calls[0].url, `${COCKPIT}/api/client-site-sso/exchange`);
  s.close();
});

test('origine ou ticket invalides refusés sans appel au Cockpit', async () => {
  const s = setup();
  assert.equal((await post(s.base, '/api/integrations/cockpit/session', { origin: 'https://evil.example' })).status, 403);
  assert.equal((await post(s.base, '/api/integrations/cockpit/session', { body: 'ticket=court' })).status, 403);
  assert.equal(s.calls.length, 0);
  s.close();
});

test('compte Cockpit sans rôle admin sur le site : refusé', async () => {
  const s = setup({ identity: 'quelquun@example.com', role: 'user' });
  const r = await post(s.base, '/api/integrations/cockpit/session');
  assert.equal(r.status, 401);
  assert.match(r.headers.get('set-cookie'), /Max-Age=0/);
  s.close();
});

test('délégation revérifiée à chaque requête, révoquée à la déconnexion', async () => {
  const s = setup();
  const cookie = `${BRIDGE_COOKIE}=${grant}`;
  const me = await fetch(`${s.base}/api/auth/me`, { headers: { Cookie: cookie } });
  assert.deepEqual(await me.json(), { email: 'julien.pagin.pv@gmail.com', role: 'super_admin' });
  assert.equal(s.calls.at(-1).url, `${COCKPIT}/api/client-site-sso/verify`);
  const out = await post(s.base, '/api/auth/logout', { origin: SITE, cookie, body: '' });
  const cleared = out.headers.getSetCookie();
  assert.ok(cleared.some((c) => c.startsWith(`${BRIDGE_COOKIE}=;`) && c.includes('Max-Age=0')), 'cookie Cockpit effacé');
  assert.ok(cleared.some((c) => c.startsWith('fa_session=;')), 'session directe effacée');
  const after = await fetch(`${s.base}/api/auth/me`, { headers: { Cookie: cookie } });
  assert.equal(after.status, 401);
  assert.equal((await after.json()).delegated, true);
  assert.ok(after.headers.getSetCookie().some((c) => c.startsWith(`${BRIDGE_COOKIE}=;`)), 'délégation refusée effacée');
  s.close();
});

test('écriture avec délégation depuis une autre origine refusée', async () => {
  const s = setup();
  const cookie = `${BRIDGE_COOKIE}=${grant}`;
  assert.equal((await post(s.base, '/api/write', { origin: 'https://evil.example', cookie, body: '' })).status, 403);
  assert.equal((await post(s.base, '/api/write', { origin: SITE, cookie, body: '' })).status, 200);
  s.close();
});

test('sans cookie de délégation : la session directe reste utilisée', async () => {
  const s = setup();
  const r = await fetch(`${s.base}/api/auth/me`);
  assert.equal(r.status, 401);
  assert.equal((await r.json()).delegated, false);
  assert.equal(s.calls.length, 0);
  s.close();
});
