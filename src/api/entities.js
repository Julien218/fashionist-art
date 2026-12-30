// Accès aux données via l'API du serveur IONOS (/api/entities/…).
// Même interface que l'ancien client Base44 : list, filter, get, create, update, delete.

export async function api(path, { method = 'GET', body, token, headers = {} } = {}) {
  const res = await fetch(path, {
    method,
    credentials: 'same-origin',
    headers: {
      ...(body !== undefined && !(body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { 'X-Access-Token': token } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body),
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = { error: text }; }
  if (!res.ok) {
    const err = new Error(data?.error || `Erreur ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

function createEntity(name) {
  const base = `/api/entities/${name}`;
  const qs = (params) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') p.set(k, v);
    const s = p.toString();
    return s ? `?${s}` : '';
  };
  return {
    // list('-created_date', 50) / filter({ champ: valeur }, '-created_date', 50)
    list(sort, limit) {
      return api(base + qs({ sort: typeof sort === 'string' ? sort : '', limit }));
    },
    filter(filters = {}, sort, limitOrAsc) {
      const clean = Object.fromEntries(Object.entries(filters || {}).filter(([, v]) => v !== undefined && v !== null));
      let s = typeof sort === 'string' ? sort : '';
      if (limitOrAsc === false && s && !s.startsWith('-')) s = `-${s}`;
      const token = Object.entries(clean).find(([k]) => /token|session_id/.test(k))?.[1];
      return api(base + qs({ filter: JSON.stringify(clean), sort: s, limit: typeof limitOrAsc === 'number' ? limitOrAsc : '' }), { token });
    },
    get(id, { token } = {}) {
      return api(`${base}/${encodeURIComponent(id)}`, { token });
    },
    create(record) {
      return api(base, { method: 'POST', body: record });
    },
    // Le 3e argument permet d'agir via un lien personnel : update(id, data, { token })
    update(id, record, { token } = {}) {
      return api(`${base}/${encodeURIComponent(id)}`, { method: 'PATCH', body: record, token });
    },
    delete(id) {
      return api(`${base}/${encodeURIComponent(id)}`, { method: 'DELETE' });
    },
  };
}

const NAMES = [
  'Artist', 'ArtistWork', 'ArtistBioGenerated', 'ArtistDailySpotlight', 'BlogPost', 'ContactMessage',
  'GalleryMedia', 'HistoryDraft', 'HistoryPage', 'HomePageConfig', 'MissMisterReservation',
  'NewsletterCampaign', 'NewsletterSendLog', 'NewsletterSubscriber', 'Organization', 'Organizer',
  'ParticipantForm', 'Partner', 'PaymentConfig', 'PlatformFeeRule', 'ProgramEvent', 'Registration',
  'Sale', 'SiteNews', 'SocialPostDraft', 'SocialPostPublishLog', 'Testimonial',
];

export const entities = Object.fromEntries(NAMES.map((n) => [n, createEntity(n)]));

// Les utilisateurs ne sont pas une entité ordinaire : liste réservée aux administrateurs.
entities.User = {
  list: () => api('/api/users'),
  filter: async (f = {}) => (await api('/api/users')).filter((u) => Object.entries(f).every(([k, v]) => u[k] === v)),
};
