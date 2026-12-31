// Connexion déléguée depuis le Cockpit JS-Innov.IA (« Mes sites »).
// Même protocole que Miss & Mister Dour (miss2026/server/_core/cockpit-sso.ts) :
//   1. Le Cockpit POSTe un ticket opaque de 30 s dans l'iframe du module.
//   2. Ce serveur l'échange auprès du Cockpit avec sa propre clé (COCKPIT_SSO_SECRET).
//   3. Une délégation opaque (8 h max) est gardée dans un cookie dédié, partitionné.
//   4. À chaque requête API qui l'utilise, la délégation est revérifiée auprès du Cockpit.
// Aucun mot de passe, cookie de session Cockpit ou rôle ne transite par le navigateur.
// Le rôle local reste décidé ici (SUPER_ADMIN_EMAILS / ADMIN_EMAILS) : seuls les
// administrateurs du site peuvent entrer par le Cockpit.

export const BRIDGE_COOKIE = '__Host-cockpit-module';
export const SITE_ID = 'fashionistart';
const opaque = (value) => typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value);
const COOKIE_ATTRS = 'Path=/; HttpOnly; Secure; SameSite=None; Partitioned';

function parseCookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

export function cockpitSsoConfig(env = process.env) {
  const secret = env.COCKPIT_SSO_SECRET || '';
  if (!opaque(secret)) return null; // désactivé tant que la clé n'est pas posée des deux côtés
  const origin = new URL(env.COCKPIT_SSO_ORIGIN || 'https://cockpit.jsinnovia.com').origin;
  if (!origin.startsWith('https://')) throw new Error('Cockpit SSO requires HTTPS');
  return { secret, origin };
}

/**
 * @param {import('express').Express} app
 * @param {{
 *   siteOrigins: string[],
 *   userForEmail: (email: string) => Promise<{ id: string, email: string, role: string } | null>,
 *   isAdmin: (user: any) => boolean,
 *   destination?: string,
 *   env?: NodeJS.ProcessEnv,
 *   request?: typeof fetch,
 * }} options
 * @returns {{ enabled: boolean, userFromRequest: (req: import('express').Request) => Promise<any|null|undefined>, revoke: (req: any, res: any) => Promise<void> }}
 *   userFromRequest : undefined = pas de délégation (session directe), null = délégation refusée.
 */
export function registerCockpitSso(app, options) {
  const env = options.env || process.env;
  const request = options.request || fetch;
  const config = cockpitSsoConfig(env);
  const destination = options.destination || '/Admin';
  if (!config) {
    return { enabled: false, userFromRequest: async () => undefined, revoke: async () => {} };
  }
  const { secret, origin } = config;

  async function call(operation, body) {
    const response = await request(`${origin}/api/client-site-sso/${operation}`, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
      headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ site_id: SITE_ID, ...body }),
    });
    if (!response.ok) throw new Error('Cockpit session unavailable');
    return response.json();
  }

  async function localAdmin(result) {
    if (!result?.active || typeof result.email !== 'string') throw new Error('Invalid identity');
    const email = result.email.trim().toLowerCase();
    const user = await options.userForEmail(email);
    if (!user || user.email.trim().toLowerCase() !== email || !options.isAdmin(user)) throw new Error('No authorized space');
    return user;
  }

  const clear = (res) => res.append('Set-Cookie', `${BRIDGE_COOKIE}=; ${COOKIE_ATTRS}; Max-Age=0`);

  // Autorise uniquement le site lui-même et le Cockpit à l'afficher dans une iframe.
  app.use((req, res, next) => {
    if (!req.path.startsWith('/uploads/')) res.setHeader('Content-Security-Policy', `frame-ancestors 'self' ${origin}`);
    next();
  });

  app.post('/api/integrations/cockpit/session', async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    const ticket = req.body?.ticket;
    if (req.get('origin') !== origin || !opaque(ticket)) {
      res.status(403).type('text/plain').send('Connexion au module refusée.');
      return;
    }
    try {
      const result = await call('exchange', { ticket });
      await localAdmin(result);
      if (!opaque(result.grant)) throw new Error('Invalid delegation');
      res.append('Set-Cookie', `${BRIDGE_COOKIE}=${result.grant}; ${COOKIE_ATTRS}; Max-Age=${8 * 60 * 60}`);
      // Navigation terminée dans le document du site (Chromium peut annuler un 303 inter-sites
      // dans une iframe nommée). Ni ticket, ni délégation, ni identité dans la page ou l'URL.
      res.type('html').send(`<!doctype html><html lang="fr"><meta charset="utf-8"><title>Ouverture de votre espace</title><p>Ouverture de votre espace…</p><script>location.replace(${JSON.stringify(destination)})</script><a href="${destination}">Ouvrir mon espace</a></html>`);
    } catch {
      clear(res);
      res.status(401).type('text/plain').send("Ce module n'est pas accessible avec votre compte Cockpit. Reconnectez-le depuis Mes sites ou contactez JS-Innov.IA.");
    }
  });

  // Revérification à chaque requête API portant la délégation. Pas de repli sur une autre session.
  // Une délégation refusée (expirée, révoquée, compte retiré) est effacée du navigateur :
  // la requête reste refusée, et la connexion par e-mail redevient possible ensuite.
  app.use('/api', async (req, res, next) => {
    if (!(BRIDGE_COOKIE in parseCookies(req))) return next();
    res.setHeader('Cache-Control', 'private, no-store');
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && !options.siteOrigins.includes(req.get('origin') || '')) {
      res.status(403).json({ error: 'Origine non autorisée.' });
      return;
    }
    if (req.path !== '/integrations/cockpit/session' && (await userFromRequest(req)) === null) clear(res);
    next();
  });

  async function userFromRequest(req) {
    if (req.cockpitUser !== undefined) return req.cockpitUser;
    const grant = parseCookies(req)[BRIDGE_COOKIE];
    if (grant === undefined) return (req.cockpitUser = undefined);
    if (!opaque(grant)) return (req.cockpitUser = null);
    try {
      return (req.cockpitUser = await localAdmin(await call('verify', { grant })));
    } catch {
      return (req.cockpitUser = null);
    }
  }

  async function revoke(req, res) {
    const grant = parseCookies(req)[BRIDGE_COOKIE];
    if (opaque(grant)) await call('revoke', { grant }).catch(() => {});
    if (grant !== undefined) clear(res);
  }

  return { enabled: true, userFromRequest, revoke };
}
