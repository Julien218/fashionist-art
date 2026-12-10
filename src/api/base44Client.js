// Ancien nom conservé pour ne pas réécrire tous les imports du site :
// tout passe désormais par l'API du serveur IONOS (voir server/index.mjs).
import { entities, api } from './entities';

const loginUrl = (redirect) => `/Login${redirect ? `?redirect=${encodeURIComponent(redirect)}` : ''}`;

export const base44 = {
  entities,
  auth: {
    // Renvoie l'utilisateur connecté ou null (jamais d'exception pour « non connecté »).
    me: async () => {
      try { return await api('/api/auth/me'); } catch (e) { if (e.status === 401) return null; throw e; }
    },
    isAuthenticated: async () => !!(await base44.auth.me()),
    logout: async (redirect) => {
      await api('/api/auth/logout', { method: 'POST' }).catch(() => {});
      window.location.href = redirect || '/';
    },
    redirectToLogin: (redirect) => { window.location.href = loginUrl(redirect || window.location.pathname); },
    requestLink: (email, redirect) => api('/api/auth/request-link', { method: 'POST', body: { email, redirect } }),
  },
  users: {
    inviteUser: (email, role) => api('/api/users/invite', { method: 'POST', body: { email, role } }),
  },
  integrations: {
    Core: {
      SendEmail: ({ to, subject, body }) => api('/api/integrations/send-email', { method: 'POST', body: { to, subject, body } }),
      UploadFile: ({ file }) => { const fd = new FormData(); fd.append('file', file); return api('/api/integrations/upload', { method: 'POST', body: fd }); },
      InvokeLLM: async () => { throw new Error("L'assistant IA n'est pas encore disponible sur le nouveau serveur."); },
      GenerateImage: async () => { throw new Error("La génération d'images n'est pas encore disponible sur le nouveau serveur."); },
    },
  },
  functions: {
    invoke: async (name, payload) => {
      if (name === 'unsubscribeNewsletter') return { data: await api('/api/newsletter/unsubscribe', { method: 'POST', body: payload }) };
      return { data: await api(`/api/functions/${encodeURIComponent(name)}`, { method: 'POST', body: payload || {} }) };
    },
  },
};

export default base44;
