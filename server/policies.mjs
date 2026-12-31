import crypto from 'node:crypto';

// Qui peut lire / écrire quoi. Par défaut : réservé aux administrateurs.
//   publicRead      : lisible par tout le monde (champs sensibles retirés)
//   publicWhere     : filtre supplémentaire pour la lecture publique
//   publicCreate    : création ouverte au public (formulaires), avec nettoyage
//   tokenField      : accès par lien personnel (?token=… ou en-tête X-Access-Token)
//   ownerField      : la personne connectée gère ses propres fiches
//   protectedFields : champs qu'un non-admin ne peut jamais modifier
//   uniqueField     : pas de doublon sur ce champ (insensible à la casse)

const SENSITIVE = /(token|email|phone|telephone|address|adresse|owner_user_id|stripe|iban|password|secret|birth|naissance)/i;

export function sanitizeForPublic(rec, policy) {
  const out = {};
  for (const [k, v] of Object.entries(rec)) {
    if (policy.publicFields ? policy.publicFields.includes(k) || ['id', 'created_date', 'created_at'].includes(k) : !SENSITIVE.test(k)) out[k] = v;
  }
  delete out.created_by;
  return out;
}

// Formulaire public : champs simples uniquement, longueur limitée, jamais de champ de statut/jeton.
function formData(d, forced = {}) {
  const out = {};
  for (const [k, v] of Object.entries(d || {}).slice(0, 40)) {
    if (!/^[a-z][a-z0-9_]{0,39}$/.test(k) || /(status|token|role|stripe|owner|admin)/.test(k)) continue;
    if (v === null || typeof v === 'boolean' || typeof v === 'number') out[k] = v;
    else if (typeof v === 'string') out[k] = v.slice(0, 5000);
  }
  if (typeof out.email === 'string') out.email = out.email.trim().toLowerCase().slice(0, 200);
  return { ...out, ...forced };
}

// Candidature d'exposant déposée depuis /Candidature : liste fermée de champs, contrôles côté serveur.
const CANDIDATURE_LIMITS = {
  first_name: 80, last_name: 80, stage_name: 120, email: 200, phone: 40, city: 80, country: 80,
  discipline: 80, discipline_detail: 160, act_description: 3000, portfolio_url: 500, social_url: 500,
  artworks: 300, availability: 200, technical_needs: 2000, how_did_you_hear: 200,
};
const CANDIDATURE_REQUIRED = ['first_name', 'last_name', 'email', 'discipline', 'act_description', 'portfolio_url'];
const refuse = (message) => { throw Object.assign(new Error(message), { status: 400, expose: true }); };
export function candidatureData(d = {}) {
  if (d.fa_ref) refuse('Candidature refusée'); // champ piège, invisible pour un humain
  const out = {};
  for (const [k, max] of Object.entries(CANDIDATURE_LIMITS)) {
    const v = typeof d[k] === 'string' ? d[k].trim().slice(0, max) : '';
    if (v) out[k] = v;
  }
  if (CANDIDATURE_REQUIRED.some((k) => !out[k])) refuse('Merci de remplir tous les champs obligatoires');
  out.email = out.email.toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(out.email)) refuse('Adresse e-mail invalide');
  for (const k of ['portfolio_url', 'social_url']) {
    if (!out[k]) continue;
    if (!/^[a-z][a-z0-9+.-]*:/i.test(out[k])) out[k] = `https://${out[k]}`;
    let ok = false;
    try { const u = new URL(out[k]); ok = /^https?:$/.test(u.protocol) && u.hostname.includes('.'); } catch { /* lien illisible */ }
    if (!ok) refuse('Lien invalide : copiez une adresse complète, par exemple https://youtube.com/…');
  }
  if (d.consent_rgpd !== true) refuse('Merci d’accepter le traitement de vos données pour envoyer la candidature');
  if (d.age_ok !== true) refuse('Merci de confirmer votre âge ou l’accord d’un parent');
  return {
    ...out,
    consent_rgpd: true,
    age_ok: true,
    consent_live: d.consent_live === true,
    participation_type: 'exposant',
    source: 'candidature_site',
    status: 'en_attente',
    submitted_at: new Date().toISOString(),
  };
}

const isPublishedPost = (r) => r.published === true || ['published', 'publie', 'publié'].includes(String(r.status || '').toLowerCase());
// Fiche artiste visible seulement si elle est validée ou marquée « afficher sur le site ».
const isVisibleArtist = (r) => r.show_on_site === true || ['approved', 'active'].includes(String(r.status || '').toLowerCase());
const published = (r) => !r.status || ['published', 'active', 'approved', 'publie', 'publié', 'validated', 'live'].includes(String(r.status).toLowerCase());

export const POLICIES = {
  // ---- Contenu public du site ----
  Artist: {
    publicRead: true,
    publicWhere: isVisibleArtist,
    tokenField: 'info_request_token',
    ownerField: 'owner_user_id',
    protectedFields: ['status', 'show_on_site', 'info_request_token', 'info_request_token_expires_at', 'share_slug'],
    consumeToken: true,
    consumeAlso: ['info_request_token_expires_at'],
    ownerCreate: (d) => ({ ...d, status: 'pending', show_on_site: false }),
  },
  ArtistWork: { publicRead: true, ownerField: 'owner_user_id' },
  ArtistBioGenerated: { publicRead: true },
  ArtistDailySpotlight: { publicRead: true },
  BlogPost: { publicRead: true, publicWhere: isPublishedPost },
  GalleryMedia: { publicRead: true },
  HistoryPage: { publicRead: true },
  HomePageConfig: { publicRead: true },
  Organizer: { publicRead: true },
  Partner: { publicRead: true, publicWhere: published },
  ProgramEvent: { publicRead: true },
  SiteNews: { publicRead: true, publicWhere: published },
  Testimonial: { publicRead: true, publicWhere: published },

  // ---- Formulaires publics ----
  Registration: {
    publicCreate: (d) => formData(d, { status: 'confirmed' }),
    afterPublicCreate: async (rec, { sendEmail, brandEmail, esc }) => {
      const to = process.env.CONTACT_TO;
      const jobs = [];
      if (rec.email) jobs.push(sendEmail({
        to: rec.email,
        subject: "Confirmation d'inscription — Fashionist'ART — 15-18 avril 2027",
        html: brandEmail('Votre inscription est confirmée !', `<p>Bonjour ${esc(rec.first_name)} ${esc(rec.last_name)},</p>
<p style="color:#aaa;">Votre inscription à <strong style="color:#fff;">Fashionist'ART</strong> est bien enregistrée.</p>
<div style="background:rgba(255,45,138,0.1);border:1px solid rgba(255,45,138,0.3);border-radius:12px;padding:20px;text-align:center;margin:20px 0;">
<p style="margin:0;color:#FF2D8A;font-weight:700;font-size:18px;">📅 15-18 avril 2027</p>
<p style="margin:5px 0 0;color:#aaa;">📍 Centre Athéna, Rue Émile Estiévenart 14, 7370 Dour</p>
<p style="margin:10px 0 0;color:#D4AF37;font-weight:700;">ENTRÉE GRATUITE</p></div>
<p style="color:#aaa;">À très bientôt !</p>`),
      }));
      if (to) jobs.push(sendEmail({
        to,
        replyTo: rec.email || undefined,
        subject: `Nouvelle réservation — ${rec.first_name || ''} ${rec.last_name || ''}`.replace(/[\r\n]+/g, ' ').trim(),
        html: brandEmail('Nouvelle réservation de visiteur', `<p><strong>${esc(rec.first_name)} ${esc(rec.last_name)}</strong> &lt;${esc(rec.email)}&gt;</p>
<p style="color:#aaa;">Accepte d'être recontacté : ${rec.accepts_contact ? 'oui' : 'non'}</p>
<p style="color:#888;">Liste complète : espace Admin du site, onglet Inscriptions.</p>`),
      }));
      // Un e-mail en échec n'empêche pas l'autre de partir.
      const failed = (await Promise.allSettled(jobs)).filter((r) => r.status === 'rejected');
      if (failed.length) throw new Error(failed.map((f) => f.reason?.message).join(' | '));
    },
  },
  ContactMessage: {
    publicCreate: (d) => formData(d, { status: 'new' }),
    afterPublicCreate: async (rec, { sendEmail, brandEmail, esc }) => {
      const to = process.env.CONTACT_TO;
      if (!to) return;
      await sendEmail({
        to,
        replyTo: rec.email || undefined,
        subject: `Nouveau message du site — ${rec.name || rec.email || 'visiteur'}`,
        html: brandEmail('Nouveau message via fashionistartdour.be', `<p><strong>${esc(rec.name)}</strong> &lt;${esc(rec.email)}&gt;</p>
<p style="white-space:pre-wrap;color:#ddd;">${esc(rec.message)}</p>`),
      });
    },
  },
  NewsletterSubscriber: {
    uniqueField: 'email',
    publicCreate: (d) => formData(d, { unsubscribed: false, consent_date: new Date().toISOString(), unsubscribe_token: crypto.randomBytes(24).toString('hex') }),
    onDuplicate: (existing, d) => (existing.unsubscribed
      ? { unsubscribed: false, consent: true, consent_date: new Date().toISOString(), unsubscribed_at: null, first_name: existing.first_name || d.first_name || null,
          unsubscribe_token: existing.unsubscribe_token || crypto.randomBytes(24).toString('hex') }
      : null),
  },

  // ---- Accès par lien personnel ----
  ParticipantForm: {
    publicCreate: candidatureData,
    afterPublicCreate: async (rec, { sendEmail, brandEmail, esc }) => {
      const to = process.env.CONTACT_TO;
      const name = rec.stage_name || `${rec.first_name} ${rec.last_name}`;
      const line = (label, v) => (v ? `<p style="margin:6px 0;color:#ddd;"><span style="color:#888;">${label} :</span> ${esc(v)}</p>` : '');
      const jobs = [sendEmail({
        to: rec.email,
        replyTo: to || undefined,
        subject: "Candidature bien reçue — Fashionist'ART 2027",
        html: brandEmail('Merci, votre candidature est arrivée !', `<p>Bonjour ${esc(rec.first_name)},</p>
<p style="color:#aaa;">Nous avons bien reçu votre candidature (${esc(rec.discipline)}) pour Fashionist'ART, du 15 au 18 avril 2027 au Centre Athéna, à Dour.</p>
<p style="color:#aaa;">Notre équipe la regarde et vous répond par e-mail. Ce message confirme la réception, pas encore votre participation.</p>`),
      })];
      if (to) jobs.push(sendEmail({
        to,
        replyTo: rec.email,
        subject: `Nouvel exposant — ${name} (${rec.discipline})`.replace(/[\r\n]+/g, ' '),
        html: brandEmail('Nouvelle candidature d’exposant', `${line('Artiste', name)}${line('Contact', `${rec.first_name} ${rec.last_name} — ${rec.email}${rec.phone ? ` — ${rec.phone}` : ''}`)}
${line('Discipline', [rec.discipline, rec.discipline_detail].filter(Boolean).join(' — '))}${line('Présentation', rec.act_description)}${line('Photos des œuvres', rec.portfolio_url)}
${line('Œuvres', rec.artworks)}${line('Place et matériel', rec.technical_needs)}${line('Disponibilités', rec.availability)}
<p style="color:#888;">Fiche complète : espace Admin du site, onglet Participants.</p>`),
      }));
      // Un e-mail en échec n'empêche pas l'autre de partir.
      const failed = (await Promise.allSettled(jobs)).filter((r) => r.status === 'rejected');
      if (failed.length) throw new Error(failed.map((f) => f.reason?.message).join(' | '));
    },
    tokenField: 'invitation_token',
    protectedFields: ['invitation_token'],
    // Le participant peut seulement soumettre son formulaire : le statut passe « en attente ».
    tokenPatch: (p) => ({ ...p, status: 'en_attente' }),
  },
  HistoryDraft: {
    tokenField: 'validation_token',
    consumeToken: true,
    // L'organisateur valide ou refuse ; il ne réécrit pas le texte.
    tokenPatch: (p) => ({
      status: p.status === 'APPROVED' ? 'APPROVED' : 'REJECTED',
      approved_at: p.status === 'APPROVED' ? new Date().toISOString() : null,
      organizer_decision_note: typeof p.organizer_decision_note === 'string' ? p.organizer_decision_note.slice(0, 2000) : null,
    }),
  },
  MissMisterReservation: { tokenField: 'stripe_session_id', protectedFields: ['stripe_session_id', 'status', 'amount', 'paid_at'] },

  // ---- Administration uniquement ----
  NewsletterCampaign: {},
  NewsletterSendLog: {},
  Organization: {},
  PaymentConfig: {},
  PlatformFeeRule: {},
  Sale: {},
  SocialPostDraft: {},
  SocialPostPublishLog: {},
};
