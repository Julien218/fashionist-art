// Serveur Fashionist'ART — hébergé sur le serveur IONOS (Coolify).
// Sert le site (dist/) et une petite API qui remplace Base44 / Supabase :
//   - données : /api/entities/:Entity  (stockage JSON dans PostgreSQL)
//   - connexion : lien magique par e-mail (Resend), cookie de session
//   - envoi d'e-mails et téléversement d'images
import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import multer from 'multer';
import { POLICIES, sanitizeForPublic } from './policies.mjs';
import { registerCockpitSso } from './cockpit-sso.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.resolve(__dirname, '..', 'dist');
const UPLOAD_DIR = process.env.UPLOAD_DIR || '/data/uploads';
const PORT = Number(process.env.PORT || 3000);
const SITE_URL = (process.env.SITE_URL || 'https://www.fashionistartdour.be').replace(/\/$/, '');
const emailList = (value) => String(value || '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);
// Super administrateurs (Julien) et administrateurs (Olivier) : décidés par le serveur, jamais par le navigateur.
const SUPER_ADMIN_EMAILS = emailList(process.env.SUPER_ADMIN_EMAILS);
const ADMIN_EMAILS = emailList(process.env.ADMIN_EMAILS);
const EMAIL_FROM = process.env.EMAIL_FROM || "Fashionist'ART <noreply@jsinnovia.com>";
const SESSION_DAYS = 30;
const LINK_MINUTES = 30;

const pool = process.env.DATABASE_URL ? new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 5 }) : null;

// ---------------------------------------------------------------------------
// Base de données
// ---------------------------------------------------------------------------
async function migrate() {
  if (!pool) { console.warn('[db] DATABASE_URL absent : API désactivée'); return; }
  await pool.query(`
    CREATE TABLE IF NOT EXISTS records (
      id UUID PRIMARY KEY,
      entity TEXT NOT NULL,
      data JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      created_by TEXT
    );
    CREATE INDEX IF NOT EXISTS records_entity_idx ON records (entity, created_at);
    CREATE INDEX IF NOT EXISTS records_data_idx ON records USING GIN (data jsonb_path_ops);
    CREATE TABLE IF NOT EXISTS app_users (
      id UUID PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      full_name TEXT,
      role TEXT NOT NULL DEFAULT 'user',
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      last_login_at TIMESTAMPTZ
    );
    CREATE TABLE IF NOT EXISTS login_links (
      token_hash TEXT PRIMARY KEY,
      email TEXT NOT NULL,
      redirect TEXT,
      expires_at TIMESTAMPTZ NOT NULL,
      used_at TIMESTAMPTZ
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id UUID NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
      expires_at TIMESTAMPTZ NOT NULL
    );
  `);
  console.log('[db] schéma prêt');
}

const hash = (v) => crypto.createHash('sha256').update(v).digest('hex');
const newToken = () => crypto.randomBytes(32).toString('base64url');

function toRecord(row) {
  if (!row) return null;
  const created = row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at;
  const updated = row.updated_at instanceof Date ? row.updated_at.toISOString() : row.updated_at;
  return { ...row.data, id: row.id, created_at: created, created_date: created, updated_at: updated, updated_date: updated, created_by: row.created_by || row.data?.created_by };
}

const RESERVED = new Set(['id', 'created_at', 'created_date', 'updated_at', 'updated_date']);
function cleanData(body) {
  const out = {};
  for (const [k, v] of Object.entries(body || {})) if (!RESERVED.has(k)) out[k] = v;
  return out;
}

function orderClause(sort) {
  if (!sort) return 'created_at ASC';
  const desc = sort.startsWith('-');
  const field = desc ? sort.slice(1) : sort;
  const dir = desc ? 'DESC' : 'ASC';
  if (['created_at', 'created_date'].includes(field)) return `created_at ${dir}`;
  if (['updated_at', 'updated_date'].includes(field)) return `updated_at ${dir}`;
  if (!/^[A-Za-z0-9_]+$/.test(field)) return 'created_at ASC';
  return `data->>'${field}' ${dir} NULLS LAST, created_at ASC`;
}

// ---------------------------------------------------------------------------
// Sessions
// ---------------------------------------------------------------------------
function parseCookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function roleFor(user) {
  if (!user) return null;
  const email = user.email.toLowerCase();
  if (SUPER_ADMIN_EMAILS.includes(email)) return 'super_admin';
  if (ADMIN_EMAILS.includes(email)) return user.role === 'super_admin' ? 'super_admin' : 'admin';
  return user.role;
}

// Connexion déléguée par le Cockpit (initialisée plus bas, une fois l'application créée).
let cockpit = { enabled: false, userFromRequest: async () => undefined, revoke: async () => {} };

async function currentUser(req) {
  if (!pool) return null;
  // Une délégation Cockpit présente prime : refusée => non connecté, sans repli sur une autre session.
  const delegated = await cockpit.userFromRequest(req);
  if (delegated !== undefined) return delegated;
  const token = parseCookies(req).fa_session;
  if (!token) return null;
  const { rows } = await pool.query(
    `SELECT u.* FROM sessions s JOIN app_users u ON u.id = s.user_id WHERE s.token_hash = $1 AND s.expires_at > now()`,
    [hash(token)],
  );
  if (!rows[0]) return null;
  return { ...rows[0], role: roleFor(rows[0]) };
}

const isAdmin = (u) => u && (u.role === 'admin' || u.role === 'super_admin');

// ---------------------------------------------------------------------------
// E-mails (Resend)
// ---------------------------------------------------------------------------
async function sendEmail({ to, subject, html, replyTo }) {
  if (!process.env.RESEND_API_KEY) throw new Error("Envoi d'e-mails non configuré (RESEND_API_KEY manquante)");
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: EMAIL_FROM, to: [to], subject, html, reply_to: replyTo }),
  });
  if (!r.ok) throw new Error(`Resend ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return r.json();
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function brandEmail(title, inner) {
  return `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;background:#0A0A0F;color:#fff;padding:40px;border-radius:16px;">
<h1 style="color:#FF2D8A;margin:0 0 24px;">Fashionist'<span style="color:#fff;font-weight:900;">ART</span></h1>
<h2 style="color:#fff;font-size:20px;">${title}</h2>${inner}
<p style="color:#555;font-size:11px;margin-top:32px;">Fashionist'ART Dour — 15-18 avril 2027 — Centre Athéna, Dour (Belgique)</p></div>`;
}

// ---------------------------------------------------------------------------
// Limiteur très simple (par IP et par clé), en mémoire
// ---------------------------------------------------------------------------
const hits = new Map();
function limited(key, max, windowMs) {
  const now = Date.now();
  const arr = (hits.get(key) || []).filter((t) => now - t < windowMs);
  arr.push(now);
  hits.set(key, arr);
  return arr.length > max;
}
const ipOf = (req) => (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').toString().split(',')[0].trim();

// ---------------------------------------------------------------------------
// Application
// ---------------------------------------------------------------------------
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', true);
app.use('/api', express.json({ limit: '1mb' }));
app.use('/api/integrations/cockpit', express.urlencoded({ extended: false, limit: '2kb' }));

const needDb = (req, res, next) => (pool ? next() : res.status(503).json({ error: 'Base de données non configurée' }));
const wrap = (fn) => (req, res) => fn(req, res).catch((e) => {
  console.error('[api]', req.method, req.path, e.message);
  res.status(e.status || 500).json({ error: e.expose ? e.message : 'Erreur serveur' });
});
const fail = (status, message) => Object.assign(new Error(message), { status, expose: true });

cockpit = registerCockpitSso(app, {
  siteOrigins: [SITE_URL, SITE_URL.replace('://www.', '://')],
  isAdmin: (u) => isAdmin(u),
  async userForEmail(email) {
    if (!pool) return null;
    const known = SUPER_ADMIN_EMAILS.includes(email) || ADMIN_EMAILS.includes(email);
    const { rows } = known
      ? await pool.query(
        `INSERT INTO app_users (id, email, last_login_at) VALUES ($1,$2, now())
         ON CONFLICT (email) DO UPDATE SET last_login_at = now() RETURNING *`,
        [crypto.randomUUID(), email],
      )
      : await pool.query('SELECT * FROM app_users WHERE email = $1', [email]);
    return rows[0] ? { ...rows[0], role: roleFor(rows[0]) } : null;
  },
});

app.get('/api/health', (req, res) => res.json({ ok: true, db: !!pool, email: !!process.env.RESEND_API_KEY, cockpit: cockpit.enabled }));

// ---- Connexion par lien e-mail ----
app.post('/api/auth/request-link', needDb, wrap(async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw fail(400, 'Adresse e-mail invalide');
  if (limited(`ip:${ipOf(req)}`, 10, 15 * 60e3) || limited(`mail:${email}`, 3, 15 * 60e3)) throw fail(429, 'Trop de demandes, réessayez dans quelques minutes');
  let redirect = String(req.body?.redirect || '/');
  if (!redirect.startsWith('/') || redirect.startsWith('//')) redirect = '/';
  const token = newToken();
  await pool.query(
    `INSERT INTO login_links (token_hash, email, redirect, expires_at) VALUES ($1,$2,$3, now() + interval '${LINK_MINUTES} minutes')`,
    [hash(token), email, redirect],
  );
  const link = `${SITE_URL}/api/auth/verify?token=${token}`;
  await sendEmail({
    to: email,
    subject: "Votre lien de connexion — Fashionist'ART",
    html: brandEmail('Connexion à votre espace', `<p style="color:#aaa;">Cliquez sur le bouton ci-dessous pour vous connecter. Ce lien est valable ${LINK_MINUTES} minutes et ne peut servir qu'une fois.</p>
<p style="text-align:center;margin:28px 0;"><a href="${link}" style="background:#FF2D8A;color:#fff;padding:14px 28px;border-radius:999px;text-decoration:none;font-weight:700;">Me connecter</a></p>
<p style="color:#666;font-size:12px;">Si vous n'avez pas demandé ce lien, ignorez simplement ce message.</p>`),
  });
  res.json({ ok: true });
}));

app.get('/api/auth/verify', needDb, wrap(async (req, res) => {
  const token = String(req.query.token || '');
  const { rows } = await pool.query(
    `UPDATE login_links SET used_at = now() WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now() RETURNING email, redirect`,
    [hash(token)],
  );
  if (!rows[0]) return res.redirect('/Login?erreur=lien');
  const { email, redirect } = rows[0];
  const u = await pool.query(
    `INSERT INTO app_users (id, email, last_login_at) VALUES ($1,$2, now())
     ON CONFLICT (email) DO UPDATE SET last_login_at = now() RETURNING *`,
    [crypto.randomUUID(), email],
  );
  const session = newToken();
  await pool.query(`INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1,$2, now() + interval '${SESSION_DAYS} days')`, [hash(session), u.rows[0].id]);
  res.setHeader('Set-Cookie', `fa_session=${session}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}`);
  res.redirect(redirect || '/');
}));

app.get('/api/auth/me', wrap(async (req, res) => {
  const u = await currentUser(req);
  if (!u) return res.status(401).json({ error: 'Non connecté' });
  res.json({ id: u.id, email: u.email, full_name: u.full_name, role: u.role });
}));

app.post('/api/auth/logout', wrap(async (req, res) => {
  await cockpit.revoke(req, res);
  const token = parseCookies(req).fa_session;
  if (token && pool) await pool.query('DELETE FROM sessions WHERE token_hash = $1', [hash(token)]);
  res.setHeader('Set-Cookie', 'fa_session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0');
  res.json({ ok: true });
}));

// ---- Utilisateurs (admin) ----
app.get('/api/users', needDb, wrap(async (req, res) => {
  if (!isAdmin(await currentUser(req))) throw fail(403, 'Réservé aux administrateurs');
  const { rows } = await pool.query('SELECT id, email, full_name, role, created_at, last_login_at FROM app_users ORDER BY created_at');
  res.json(rows.map((r) => ({ ...r, role: roleFor(r), created_date: r.created_at })));
}));

app.post('/api/users/invite', needDb, wrap(async (req, res) => {
  const me = await currentUser(req);
  if (!isAdmin(me)) throw fail(403, 'Réservé aux administrateurs');
  const email = String(req.body?.email || '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw fail(400, 'Adresse e-mail invalide');
  const role = req.body?.role === 'admin' ? 'admin' : 'user';
  await pool.query(
    `INSERT INTO app_users (id, email, role) VALUES ($1,$2,$3) ON CONFLICT (email) DO UPDATE SET role = EXCLUDED.role`,
    [crypto.randomUUID(), email, role],
  );
  const token = newToken();
  await pool.query(`INSERT INTO login_links (token_hash, email, redirect, expires_at) VALUES ($1,$2,'/Admin', now() + interval '7 days')`, [hash(token), email]);
  const link = `${SITE_URL}/api/auth/verify?token=${token}`;
  await sendEmail({
    to: email,
    replyTo: me.email,
    subject: "Invitation à l'espace d'administration — Fashionist'ART",
    html: brandEmail("Vous êtes invité(e) à l'administration du site", `<p style="color:#aaa;">${esc(me.email)} vous donne accès à l'espace d'administration du site Fashionist'ART.</p>
<p style="text-align:center;margin:28px 0;"><a href="${link}" style="background:#FF2D8A;color:#fff;padding:14px 28px;border-radius:999px;text-decoration:none;font-weight:700;">Accéder à l'administration</a></p>
<p style="color:#666;font-size:12px;">Ce lien est valable 7 jours et ne sert qu'une fois. Ensuite, connectez-vous sur ${SITE_URL}/Login avec cette adresse e-mail.</p>`),
  });
  res.json({ ok: true });
}));

// ---- Entités ----
async function loadPolicy(req) {
  const policy = POLICIES[req.params.entity];
  if (!policy) throw fail(404, 'Entité inconnue');
  return { policy, user: await currentUser(req) };
}

function tokenMatch(policy, record, req) {
  if (!policy.tokenField) return false;
  const supplied = req.get('x-access-token') || req.query.token;
  return !!supplied && !!record?.[policy.tokenField] && supplied === record[policy.tokenField];
}

app.get('/api/entities/:entity', needDb, wrap(async (req, res) => {
  const { policy, user } = await loadPolicy(req);
  const admin = isAdmin(user);
  let filter = {};
  try { filter = req.query.filter ? JSON.parse(req.query.filter) : {}; } catch { throw fail(400, 'Filtre invalide'); }
  if (typeof filter !== 'object' || Array.isArray(filter)) throw fail(400, 'Filtre invalide');

  let mode = null;
  if (admin) mode = 'admin';
  else if (policy.tokenField && typeof filter[policy.tokenField] === 'string' && filter[policy.tokenField].length >= 8) mode = 'token';
  else if (policy.ownerField && user && filter[policy.ownerField] === user.id) mode = 'owner';
  else if (policy.publicRead) mode = 'public';
  if (!mode) throw fail(user ? 403 : 401, 'Accès refusé');

  const limit = Math.min(Number(req.query.limit) || 1000, 5000);
  const { rows } = await pool.query(
    `SELECT * FROM records WHERE entity = $1 AND data @> $2::jsonb ORDER BY ${orderClause(String(req.query.sort || ''))} LIMIT ${limit}`,
    [req.params.entity, JSON.stringify(filter)],
  );
  let out = rows.map(toRecord);
  if (mode === 'public') out = out.filter((r) => (policy.publicWhere ? policy.publicWhere(r) : true)).map((r) => sanitizeForPublic(r, policy));
  res.json(out);
}));

app.get('/api/entities/:entity/:id', needDb, wrap(async (req, res) => {
  const { policy, user } = await loadPolicy(req);
  const { rows } = await pool.query('SELECT * FROM records WHERE entity = $1 AND id = $2', [req.params.entity, req.params.id]).catch(() => ({ rows: [] }));
  const rec = toRecord(rows[0]);
  if (!rec) throw fail(404, 'Introuvable');
  if (isAdmin(user) || tokenMatch(policy, rec, req) || (policy.ownerField && user && rec[policy.ownerField] === user.id)) return res.json(rec);
  if (policy.publicRead && (!policy.publicWhere || policy.publicWhere(rec))) return res.json(sanitizeForPublic(rec, policy));
  throw fail(user ? 403 : 401, 'Accès refusé');
}));

app.post('/api/entities/:entity', needDb, wrap(async (req, res) => {
  const { policy, user } = await loadPolicy(req);
  const admin = isAdmin(user);
  let data = cleanData(req.body);
  if (!admin) {
    if (policy.publicCreate) {
      if (limited(`create:${req.params.entity}:${ipOf(req)}`, 20, 60 * 60e3)) throw fail(429, 'Trop de demandes');
      data = policy.publicCreate(data);
    } else if (policy.ownerField && user) {
      data[policy.ownerField] = user.id;
      if (policy.ownerCreate) data = policy.ownerCreate(data);
    } else throw fail(user ? 403 : 401, 'Accès refusé');
  }
  if (policy.uniqueField && data[policy.uniqueField]) {
    const dup = await pool.query(`SELECT * FROM records WHERE entity = $1 AND lower(data->>'${policy.uniqueField}') = lower($2) LIMIT 1`, [req.params.entity, String(data[policy.uniqueField])]);
    if (dup.rows[0]) {
      // Nouvelle demande d'une adresse déjà connue : on la réactive si elle s'était désinscrite.
      const reopen = policy.onDuplicate ? policy.onDuplicate(toRecord(dup.rows[0]), data) : null;
      const row = reopen
        ? (await pool.query('UPDATE records SET data = data || $2::jsonb, updated_at = now() WHERE id = $1 RETURNING *', [dup.rows[0].id, JSON.stringify(reopen)])).rows[0]
        : dup.rows[0];
      return res.json(admin ? toRecord(row) : { id: row.id, already_exists: !reopen, ok: true });
    }
  }
  const { rows } = await pool.query(
    'INSERT INTO records (id, entity, data, created_by) VALUES ($1,$2,$3,$4) RETURNING *',
    [crypto.randomUUID(), req.params.entity, JSON.stringify(data), user?.email || null],
  );
  const rec = toRecord(rows[0]);
  if (policy.afterPublicCreate && !admin) policy.afterPublicCreate(rec, { sendEmail, brandEmail, esc }).catch((e) => console.error('[after-create]', e.message));
  res.status(201).json(admin || (policy.ownerField && user) ? rec : { id: rec.id, ok: true });
}));

app.patch('/api/entities/:entity/:id', needDb, wrap(async (req, res) => {
  const { policy, user } = await loadPolicy(req);
  const cur = await pool.query('SELECT * FROM records WHERE entity = $1 AND id = $2', [req.params.entity, req.params.id]).catch(() => ({ rows: [] }));
  const rec = toRecord(cur.rows[0]);
  if (!rec) throw fail(404, 'Introuvable');
  let patch = cleanData(req.body);
  if (!isAdmin(user)) {
    const owner = policy.ownerField && user && rec[policy.ownerField] === user.id;
    const viaToken = !owner && tokenMatch(policy, rec, req);
    if (!owner && !viaToken) throw fail(user ? 403 : 401, 'Accès refusé');
    if (viaToken && policy.tokenPatch) patch = policy.tokenPatch(patch, rec);
    for (const f of policy.protectedFields || []) delete patch[f];
    if (policy.ownerField) delete patch[policy.ownerField];
    // Un lien personnel ne sert qu'une fois quand la politique le prévoit.
    if (viaToken && policy.consumeToken) {
      patch[policy.tokenField] = null;
      for (const f of policy.consumeAlso || []) patch[f] = null;
    }
  }
  const { rows } = await pool.query(
    'UPDATE records SET data = data || $3::jsonb, updated_at = now() WHERE entity = $1 AND id = $2 RETURNING *',
    [req.params.entity, req.params.id, JSON.stringify(patch)],
  );
  res.json(toRecord(rows[0]));
}));

app.delete('/api/entities/:entity/:id', needDb, wrap(async (req, res) => {
  const { policy, user } = await loadPolicy(req);
  const cur = await pool.query('SELECT * FROM records WHERE entity = $1 AND id = $2', [req.params.entity, req.params.id]).catch(() => ({ rows: [] }));
  const rec = toRecord(cur.rows[0]);
  if (!rec) throw fail(404, 'Introuvable');
  const owner = policy.ownerField && user && rec[policy.ownerField] === user.id;
  if (!isAdmin(user) && !owner) throw fail(user ? 403 : 401, 'Accès refusé');
  await pool.query('DELETE FROM records WHERE entity = $1 AND id = $2', [req.params.entity, req.params.id]);
  res.json({ ok: true });
}));

// ---- E-mail libre (admin) ----
app.post('/api/integrations/send-email', wrap(async (req, res) => {
  if (!isAdmin(await currentUser(req))) throw fail(403, 'Réservé aux administrateurs');
  const { to, subject, body } = req.body || {};
  if (!to || !subject) throw fail(400, 'Destinataire et sujet requis');
  res.json(await sendEmail({ to, subject, html: body || '' }));
}));

// ---- Téléversement d'images (personnes connectées) ----
fs.mkdirSync(UPLOAD_DIR, { recursive: true });
// Le type annoncé par le navigateur ne compte pas : on lit la signature du fichier
// et c'est elle qui fixe l'extension (jamais de .html/.svg servi depuis /uploads).
function imageKind(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  if (buf.length > 6 && /^GIF8[79]a$/.test(buf.toString('ascii', 0, 6))) return 'gif';
  return null;
}
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024, files: 1 } });
app.post('/api/integrations/upload', wrap(async (req, res) => {
  if (!(await currentUser(req))) throw fail(401, 'Connexion requise');
  await new Promise((ok, ko) => upload.single('file')(req, res, (e) => (e ? ko(fail(400, 'Fichier refusé')) : ok())));
  const kind = req.file && imageKind(req.file.buffer);
  if (!kind) throw fail(400, 'Image JPEG, PNG, WebP ou GIF requise');
  const name = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}.${kind}`;
  await fs.promises.writeFile(path.join(UPLOAD_DIR, name), req.file.buffer, { mode: 0o644 });
  res.json({ file_url: `/uploads/${name}` });
}));
app.use('/uploads', (req, res, next) => {
  if (!/^\/[A-Za-z0-9-]+\.(jpg|png|webp|gif)$/.test(req.path)) return res.status(404).end();
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'");
  next();
}, express.static(UPLOAD_DIR, { maxAge: '30d', index: false, dotfiles: 'deny' }));

// ---- Désinscription newsletter (jeton personnel enregistré à l'inscription) ----
app.post('/api/newsletter/unsubscribe', needDb, wrap(async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const token = String(req.body?.token || '');
  if (token.length < 16) throw fail(400, 'Lien de désinscription invalide');
  const { rowCount } = await pool.query(
    `UPDATE records SET data = data || jsonb_build_object('unsubscribed', true, 'unsubscribed_at', now()), updated_at = now()
     WHERE entity = 'NewsletterSubscriber' AND data->>'unsubscribe_token' = $1 AND ($2 = '' OR lower(data->>'email') = $2)`,
    [token, email],
  );
  if (!rowCount) throw fail(400, 'Lien de désinscription invalide');
  res.json({ ok: true });
}));

// ---- Fonctions historiques Base44 pas encore portées ----
app.post('/api/functions/:name', (req, res) => res.status(501).json({ error: `La fonction « ${req.params.name} » n'est pas encore disponible sur le nouveau serveur.` }));
app.all('/api/*', (req, res) => res.status(404).json({ error: 'Route inconnue' }));

// ---------------------------------------------------------------------------
// Site statique : une page HTML par route (SEO), sinon l'application React
// ---------------------------------------------------------------------------
app.use(express.static(DIST, {
  index: false,
  setHeaders(res, file) {
    if (/\/assets\//.test(file) || /\/media\//.test(file)) res.setHeader('Cache-Control', 'public, max-age=2592000, immutable');
  },
}));
const pageCache = new Map();
app.get('*', (req, res) => {
  // Fichier manquant (image, script…) : vraie erreur 404 plutôt que la page d'accueil.
  if (path.extname(req.path)) return res.status(404).type('text/plain').send('Introuvable');
  const name = req.path.replace(/^\/+|\/+$/g, '');
  let file = path.join(DIST, 'index.html');
  if (/^[A-Za-z0-9_-]+$/.test(name)) {
    const candidate = path.join(DIST, `${name}.html`);
    if (pageCache.has(candidate) ? pageCache.get(candidate) : pageCache.set(candidate, fs.existsSync(candidate)).get(candidate)) file = candidate;
  }
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(file);
});

migrate()
  .catch((e) => console.error('[db] migration impossible :', e.message))
  .finally(() => app.listen(PORT, () => console.log(`Fashionist'ART en écoute sur ${PORT}`)));
