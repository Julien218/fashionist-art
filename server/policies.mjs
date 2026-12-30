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
      if (!rec.email) return;
      await sendEmail({
        to: rec.email,
        subject: "Confirmation d'inscription — Fashionist'ART — 15-18 avril 2027",
        html: brandEmail('Votre inscription est confirmée !', `<p>Bonjour ${esc(rec.first_name)} ${esc(rec.last_name)},</p>
<p style="color:#aaa;">Votre inscription à <strong style="color:#fff;">Fashionist'ART</strong> est bien enregistrée.</p>
<div style="background:rgba(255,45,138,0.1);border:1px solid rgba(255,45,138,0.3);border-radius:12px;padding:20px;text-align:center;margin:20px 0;">
<p style="margin:0;color:#FF2D8A;font-weight:700;font-size:18px;">📅 15-18 avril 2027</p>
<p style="margin:5px 0 0;color:#aaa;">📍 Centre Athéna, Rue Émile Estiévenart 14, 7370 Dour</p>
<p style="margin:10px 0 0;color:#D4AF37;font-weight:700;">ENTRÉE GRATUITE</p></div>
<p style="color:#aaa;">À très bientôt !</p>`),
      });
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
