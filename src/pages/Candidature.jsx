import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { createPageUrl } from '@/utils';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Button } from '@/components/ui/button';
import { Check, Loader2, Send } from 'lucide-react';

const STAGE = ['Cerceau aérien', 'Tissu aérien', 'Acrobatie', 'Arts du cirque', 'Gospel', 'Opéra', 'Performance visuelle', 'Autre discipline rare'];
const EXPO = ['Arts visuels', 'Mode et couture'];
const AERIAL = ['Cerceau aérien', 'Tissu aérien', 'Acrobatie', 'Arts du cirque'];
const DAYS = ['Jeudi 15', 'Vendredi 16', 'Samedi 17', 'Dimanche 18'];

const EMPTY = {
  first_name: '', last_name: '', stage_name: '', email: '', phone: '', city: '', country: 'Belgique',
  discipline: '', discipline_detail: '', act_description: '', portfolio_url: '', social_url: '',
  act_duration: '', team_size: '', technical_needs: '', fee: '', how_did_you_hear: '',
  days: [], consent_rgpd: false, age_ok: false, consent_live: false, fa_ref: '',
};

const inputClass = 'h-12 bg-black/40 border-white/20 text-white text-base placeholder:text-white/40 rounded-xl focus-visible:ring-[#FF2D8A]';

function Field({ id, label, hint, children }) {
  return (
    <div>
      <label htmlFor={id} className="text-sm text-white/80 mb-1.5 block">{label}</label>
      {children}
      {hint && <p id={`${id}-aide`} className="text-xs text-white/60 mt-1.5">{hint}</p>}
    </div>
  );
}

function Step({ title, children }) {
  return (
    <fieldset className="space-y-5 border-t border-white/10 pt-7 first:border-0 first:pt-0">
      <legend className="float-left w-full mb-5 font-display font-bold text-lg text-white">{title}</legend>
      <div className="clear-both space-y-5">{children}</div>
    </fieldset>
  );
}

export default function Candidature() {
  const [form, setForm] = useState(EMPTY);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const errorRef = useRef(null);
  const doneRef = useRef(null);

  useEffect(() => { if (error) errorRef.current?.focus(); }, [error]);
  useEffect(() => { if (done) { window.scrollTo(0, 0); doneRef.current?.focus(); } }, [done]);

  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }));
  const bind = (key) => ({ id: key, name: key, value: form[key], onChange: (e) => set(key, e.target.value), className: inputClass });
  const toggleDay = (d) => set('days', form.days.includes(d) ? form.days.filter((x) => x !== d) : [...form.days, d]);
  const isExpo = EXPO.includes(form.discipline);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!form.age_ok || !form.consent_rgpd) {
      setTimeout(() => setError('Cochez les deux cases obligatoires pour envoyer votre candidature.'));
      return;
    }
    setSending(true);
    const { days, ...rest } = form;
    try {
      await base44.entities.ParticipantForm.create({ ...rest, availability: DAYS.filter((d) => days.includes(d)).join(', '), status: 'en_attente' });
      setDone(true);
    } catch (err) {
      setError(err.status === 400 || err.status === 429 ? err.message : "Votre candidature n'est pas partie. Vos réponses sont toujours là : réessayez dans un instant.");
    } finally {
      setSending(false);
    }
  };

  if (done) {
    return (
      <div className="py-20 px-4">
        <div className="max-w-lg mx-auto rounded-3xl p-8 sm:p-10 text-center border border-[#FF2D8A]/30 bg-[#0A0A0F]/85 backdrop-blur-xl">
          <div className="w-20 h-20 rounded-full bg-green-500/10 mx-auto mb-6 flex items-center justify-center"><Check className="w-10 h-10 text-green-400" /></div>
          <h1 ref={doneRef} tabIndex={-1} className="font-display font-bold text-2xl text-white mb-3 outline-none">Candidature envoyée</h1>
          <p className="text-white/70 mb-8">Merci {form.first_name} ! Notre équipe regarde votre projet et vous répond à l'adresse {form.email}.</p>
          <Link to={createPageUrl('Artists')} className="inline-flex items-center justify-center gap-2 min-h-[48px] px-8 bg-gradient-to-br from-[#FF2D8A] to-[#C2185B] text-white font-display font-bold rounded-full shadow-[0_4px_20px_rgba(255,45,138,0.35)] hover:brightness-110 transition">Découvrir les artistes</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="py-12 px-4">
      <div className="max-w-2xl mx-auto">
        <header className="text-center mb-6 rounded-3xl px-5 py-8 sm:px-8 border border-[#FF2D8A]/30 bg-[#0A0A0F]/85 backdrop-blur-xl">
          <h1 className="font-display font-black text-[clamp(2rem,6vw,3.2rem)] leading-[1.05] text-white mb-4">
            Artistes, <span className="text-[#FF2D8A] whitespace-nowrap">surprenez-nous</span>
          </h1>
          <p className="text-white/80 max-w-xl mx-auto">Nous cherchons des numéros que le public n'a pas l'habitude de voir. Rejoignez-nous du 15 au 18 avril 2027 au Centre Athéna, à Dour, et faites connaître votre art.</p>
        </header>

        <form onSubmit={handleSubmit} className="rounded-3xl p-6 sm:p-8 space-y-8 border border-[#FF2D8A]/30 bg-[#0A0A0F]/85 backdrop-blur-xl">
          <Step title="Votre discipline">
            <div className="space-y-4">
              {[['Sur scène', STAGE], ['En exposition ou en défilé', EXPO]].map(([title, list]) => (
                <div key={title}>
                  <p className="text-sm text-white/60 mb-2">{title}</p>
                  <div className="flex flex-wrap gap-2">
                    {list.map((d) => (
                      <label key={d} className={`relative inline-flex items-center min-h-[44px] px-4 rounded-full text-sm font-medium cursor-pointer border transition-colors focus-within:ring-2 focus-within:ring-white ${form.discipline === d ? 'bg-[#D81B72] border-[#FF2D8A] text-white' : 'bg-white/5 border-white/20 text-white/80 hover:border-white/50'}`}>
                        <input type="radio" name="discipline" required value={d} checked={form.discipline === d} onChange={() => set('discipline', d)} className="absolute inset-0 opacity-0 cursor-pointer" />
                        {d}
                      </label>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            <Field id="discipline_detail" label={form.discipline === 'Autre discipline rare' ? 'Laquelle ? *' : 'Précisez si besoin'}>
              <Input {...bind('discipline_detail')} required={form.discipline === 'Autre discipline rare'} maxLength={160} placeholder="Ex. roue Cyr, dessin sur sable, chœur de 20 voix" />
            </Field>
            <Field id="act_description" label={isExpo ? 'Présentez votre travail *' : 'Décrivez votre numéro *'} hint="Que va voir le public, et qu'est-ce qui va le surprendre ?">
              <Textarea {...bind('act_description')} required maxLength={3000} aria-describedby="act_description-aide" className="bg-black/40 border-white/20 text-white text-base rounded-xl min-h-[130px] focus-visible:ring-[#FF2D8A]" />
            </Field>
            <Field id="portfolio_url" label={isExpo ? 'Lien vers vos œuvres *' : 'Lien vers une vidéo *'} hint={isExpo ? 'Site, Instagram, Facebook ou dossier partagé.' : 'YouTube, Instagram, TikTok, Facebook ou dossier partagé. Une vidéo filmée au téléphone suffit.'}>
              <Input {...bind('portfolio_url')} required inputMode="url" autoCapitalize="none" maxLength={500} aria-describedby="portfolio_url-aide" placeholder="https://" />
            </Field>
          </Step>

          <Step title="Côté pratique">
            {!isExpo && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <Field id="act_duration" label="Durée du numéro"><Input {...bind('act_duration')} maxLength={80} placeholder="Ex. 8 minutes" /></Field>
                <Field id="team_size" label="Artistes sur scène"><Input {...bind('team_size')} maxLength={40} placeholder="Ex. 2" /></Field>
              </div>
            )}
            <Field id="technical_needs" label="Besoins techniques" hint={AERIAL.includes(form.discipline) ? 'Hauteur nécessaire, type d’accroche, portique autonome ou non, tapis, assurance.' : isExpo ? 'Surface, murs, tables, éclairage, électricité.' : 'Espace, son, micros, lumière, obscurité.'}>
              <Textarea {...bind('technical_needs')} maxLength={2000} aria-describedby="technical_needs-aide" className="bg-black/40 border-white/20 text-white text-base rounded-xl min-h-[90px] focus-visible:ring-[#FF2D8A]" />
            </Field>
            <div role="group" aria-labelledby="jours">
              <p id="jours" className="text-sm text-white/80 mb-2">Vos disponibilités en avril 2027</p>
              <div className="grid grid-cols-2 gap-2">
                {DAYS.map((d) => (
                  <label key={d} className="flex items-center gap-3 min-h-[44px] px-3 rounded-xl bg-white/5 border border-white/15 text-sm text-white/80 cursor-pointer">
                    <Checkbox checked={form.days.includes(d)} onCheckedChange={() => toggleDay(d)} aria-label={`${d} avril`} className="border-white/50" />{d}
                  </label>
                ))}
              </div>
            </div>
            <Field id="fee" label="Tarif souhaité" hint="Une estimation suffit, déplacement compris si possible."><Input {...bind('fee')} maxLength={200} aria-describedby="fee-aide" placeholder="Ex. 400 €" /></Field>
          </Step>

          <Step title="Vos coordonnées">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <Field id="first_name" label="Prénom *"><Input {...bind('first_name')} required maxLength={80} autoComplete="given-name" /></Field>
              <Field id="last_name" label="Nom *"><Input {...bind('last_name')} required maxLength={80} autoComplete="family-name" /></Field>
            </div>
            <Field id="stage_name" label="Nom de scène ou de la compagnie"><Input {...bind('stage_name')} maxLength={120} /></Field>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <Field id="email" label="E-mail *"><Input {...bind('email')} type="email" required maxLength={200} autoComplete="email" /></Field>
              <Field id="phone" label="Téléphone"><Input {...bind('phone')} type="tel" maxLength={40} autoComplete="tel" /></Field>
              <Field id="city" label="Ville"><Input {...bind('city')} maxLength={80} autoComplete="address-level2" /></Field>
              <Field id="country" label="Pays"><Input {...bind('country')} maxLength={80} autoComplete="country-name" /></Field>
            </div>
            <Field id="social_url" label="Autre lien (site, réseau social)"><Input {...bind('social_url')} inputMode="url" autoCapitalize="none" maxLength={500} placeholder="https://" /></Field>
            <Field id="how_did_you_hear" label="Comment avez-vous connu Fashionist'ART ?"><Input {...bind('how_did_you_hear')} maxLength={200} /></Field>
          </Step>

          <div className="absolute w-px h-px overflow-hidden -left-[9999px]" aria-hidden="true">
            <input tabIndex={-1} autoComplete="off" name="fa_ref" value={form.fa_ref} onChange={(e) => set('fa_ref', e.target.value)} />
          </div>

          <div className="space-y-4 border-t border-white/10 pt-7">
            {[
              ['age_ok', <>J'ai 18 ans ou plus, ou un parent est d'accord avec cette candidature. *</>],
              ['consent_rgpd', <>J'accepte que mes données servent à traiter ma candidature, selon la <Link to={createPageUrl('Privacy')} target="_blank" className="text-[#FF6BB3] underline">politique de confidentialité</Link>. *</>],
              ['consent_live', <>Je suis d'accord pour que ma prestation soit filmée et diffusée en direct. (facultatif, on peut en discuter)</>],
            ].map(([key, text]) => (
              <div key={key} className="flex items-start gap-3">
                <Checkbox id={key} checked={form[key]} onCheckedChange={(v) => set(key, v === true)} className="mt-1 border-white/50" />
                <label htmlFor={key} className="text-sm text-white/80 cursor-pointer">{text}</label>
              </div>
            ))}
          </div>

          {error && <p ref={errorRef} tabIndex={-1} role="alert" className="rounded-xl border border-red-400/50 bg-red-500/15 px-4 py-3 text-sm text-red-100 outline-none">{error}</p>}

          <Button type="submit" disabled={sending} className="w-full h-14 text-base border-0 hover:brightness-110 bg-gradient-to-br from-[#FF2D8A] to-[#C2185B] text-white font-display font-bold rounded-full">
            {sending ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />}
            {sending ? 'Envoi en cours' : 'Envoyer ma candidature'}
          </Button>
        </form>
      </div>
    </div>
  );
}
