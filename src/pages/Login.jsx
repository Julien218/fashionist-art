import React, { useState } from 'react';
import { Mail, Loader2, CheckCircle2 } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import SEOHead from '@/components/shared/SEOHead';

// Connexion sans mot de passe : on reçoit un lien par e-mail.
export default function Login() {
  const params = new URLSearchParams(window.location.search);
  const redirect = params.get('redirect') || '/Admin';
  const linkError = params.get('erreur') === 'lien';
  const [email, setEmail] = useState('');
  const [state, setState] = useState('idle'); // idle | sending | sent | error
  const [message, setMessage] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    setState('sending');
    try {
      await base44.auth.requestLink(email.trim(), redirect);
      setState('sent');
    } catch (err) {
      setMessage(err.message || 'Envoi impossible pour le moment.');
      setState('error');
    }
  };

  return (
    <div className="min-h-[70vh] flex items-center justify-center px-4 py-20">
      <SEOHead title="Connexion — Fashionist'ART Dour" description="Espace de connexion de Fashionist'ART Dour." />
      <div className="glass-dark neon-border rounded-3xl p-8 w-full max-w-md">
        <h1 className="font-display font-black text-2xl text-white mb-2">Connexion</h1>
        {state === 'sent' ? (
          <div className="text-center py-6">
            <CheckCircle2 className="w-12 h-12 text-[#FF2D8A] mx-auto mb-4" />
            <p className="text-white mb-2">Un lien de connexion vient de partir vers <strong>{email}</strong>.</p>
            <p className="text-white/50 text-sm">Ouvrez l'e-mail et cliquez sur « Me connecter ». Le lien est valable 30 minutes. Pensez à vérifier les indésirables.</p>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            <p className="text-white/50 text-sm">Entrez votre adresse e-mail : vous recevrez un lien pour vous connecter, sans mot de passe.</p>
            {linkError && <p className="text-amber-300 text-sm">Ce lien a expiré ou a déjà servi. Demandez-en un nouveau ci-dessous.</p>}
            <label className="block">
              <span className="sr-only">Adresse e-mail</span>
              <div className="flex items-center gap-2 bg-white/5 border border-white/10 rounded-xl px-4">
                <Mail className="w-4 h-4 text-white/40" />
                <input
                  type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)}
                  placeholder="vous@exemple.be" className="flex-1 bg-transparent py-3 text-white outline-none"
                />
              </div>
            </label>
            {state === 'error' && <p className="text-red-400 text-sm">{message}</p>}
            <button type="submit" disabled={state === 'sending'} className="btn-primary w-full inline-flex items-center justify-center gap-2">
              {state === 'sending' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mail className="w-4 h-4" />}
              Recevoir mon lien de connexion
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
