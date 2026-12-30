import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { motion } from 'framer-motion';
import SectionTitle from '@/components/shared/SectionTitle';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import { MapPin, Clock, Car, Train, Bus, Loader2, Send, ParkingCircle } from 'lucide-react';
import { Link } from 'react-router-dom';
import { createPageUrl } from '@/utils';

// Google Maps embed — Centre Athéna, Dour
const MAP_EMBED_URL = "https://www.google.com/maps?q=Centre+Ath%C3%A9na,+Rue+%C3%89mile+Esti%C3%A9venart+14,+7370+Dour,+Belgique&output=embed";


export default function Infos() {
  const [form, setForm] = useState({ name: '', email: '', message: '', consent_rgpd: false });
  const [sending, setSending] = useState(false);

  const handleContact = async (e) => {
    e.preventDefault();
    if (!form.consent_rgpd) { toast.error('Veuillez accepter la politique de confidentialité.'); return; }
    setSending(true);
    try {
      await base44.entities.ContactMessage.create(form);
      toast.success('Message envoyé !');
      setForm({ name: '', email: '', message: '', consent_rgpd: false });
    } catch (err) {
      toast.error(err.message || "Le message n'a pas pu être envoyé.");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="py-12 px-4">
      <div className="max-w-5xl mx-auto">
        <SectionTitle title="Infos pratiques" subtitle="Tout ce qu'il faut savoir pour votre visite" />

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 mb-16">
          <div className="space-y-5">
            {[
              { icon: MapPin, color: 'text-[#FF2D8A]', title: 'Adresse', content: <p>Centre Athéna<br />Rue Émile Estiévenart 14<br />7370 Dour, Belgique</p> },
              { icon: Clock, color: 'text-[#D4AF37]', title: 'Horaires', content: <p><strong>Du jeudi 15 au dimanche 18 avril 2027</strong><br />Horaires détaillés dans le programme</p> },
              { icon: Car, color: 'text-purple-400', title: 'Accès & Transports', content: (
                <div className="space-y-2 text-sm">
                  <p className="flex items-start gap-2"><Car className="w-4 h-4 mt-0.5 text-[#FF2D8A]/60 flex-shrink-0" /><span><strong className="text-white">En voiture :</strong> Autoroute E19/E42, sortie Dour.</span></p>
                  <p className="flex items-start gap-2"><ParkingCircle className="w-4 h-4 mt-0.5 text-[#FF2D8A]/60 flex-shrink-0" /><span><strong className="text-white">Parking :</strong> Parking gratuit sur place.</span></p>
                  <p className="flex items-start gap-2"><Train className="w-4 h-4 mt-0.5 text-[#FF2D8A]/60 flex-shrink-0" /><span><strong className="text-white">En train :</strong> Gare de Dour (SNCB), puis bus ou quelques minutes à pied.</span></p>
                  <p className="flex items-start gap-2"><Bus className="w-4 h-4 mt-0.5 text-[#FF2D8A]/60 flex-shrink-0" /><span><strong className="text-white">En bus :</strong> Lignes TEC vers Dour centre.</span></p>
                </div>
              )},
            ].map(({ icon: Icon, color, title, content }) => (
              <motion.div key={title} initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }}
                className="glass-dark neon-border rounded-2xl p-5">
                <div className="flex items-start gap-4">
                  <div className="p-2.5 rounded-xl bg-white/5"><Icon className={`w-5 h-5 ${color}`} /></div>
                  <div>
                    <h3 className="font-display font-bold text-white mb-2">{title}</h3>
                    <div className="text-white/50 text-sm">{content}</div>
                  </div>
                </div>
              </motion.div>
            ))}
          </div>

          <motion.div initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }}
            className="glass-dark neon-border rounded-2xl overflow-hidden min-h-[400px] relative group">
            {/* Static map image via OpenStreetMap staticmap */}
            <img
              src="https://staticmap.openstreetmap.de/staticmap.php?center=50.3945,3.7735&zoom=15&size=800x500&maptype=mapnik&markers=50.3945,3.7735,red"
              alt="Carte Centre Athéna, Dour"
              className="w-full h-full object-cover min-h-[400px]"
              onError={(e) => {
                e.target.style.display = 'none';
                e.target.nextSibling.style.display = 'flex';
              }}
            />
            {/* Fallback */}
            <div className="hidden w-full h-full min-h-[400px] flex-col items-center justify-center gap-4 p-8 text-center">
              <MapPin className="w-12 h-12 text-[#FF2D8A]" />
              <div>
                <p className="font-display font-bold text-white mb-1">Centre Athéna</p>
                <p className="text-white/50 text-sm">Dour, Belgique</p>
              </div>
            </div>
            {/* Overlay link to Google Maps */}
            <a
              href="https://www.google.com/maps/search/?api=1&query=Centre+Ath%C3%A9na+Rue+%C3%89mile+Esti%C3%A9venart+14+7370+Dour"
              target="_blank"
              rel="noopener noreferrer"
              className="absolute inset-0 flex items-end justify-center pb-6 opacity-0 group-hover:opacity-100 transition-opacity"
            >
              <span className="bg-[#FF2D8A] text-white text-sm font-display font-semibold px-5 py-2.5 rounded-full shadow-lg flex items-center gap-2">
                <MapPin className="w-4 h-4" /> Ouvrir dans Google Maps
              </span>
            </a>
          </motion.div>
        </div>

        <div className="divider mb-16" />
        <SectionTitle title="Contactez-nous" />

        <motion.div initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }}
          className="max-w-xl mx-auto glass-dark neon-border rounded-3xl p-8">
          <form onSubmit={handleContact} className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input placeholder="Votre nom" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="h-12 bg-white/5 border-white/10 text-white placeholder:text-white/30 rounded-xl focus:border-[#FF2D8A]/50" />
              <Input type="email" placeholder="Votre e-mail" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="h-12 bg-white/5 border-white/10 text-white placeholder:text-white/30 rounded-xl focus:border-[#FF2D8A]/50" />
            </div>
            <Textarea placeholder="Votre message..." required value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })}
              className="bg-white/5 border-white/10 text-white placeholder:text-white/30 rounded-xl focus:border-[#FF2D8A]/50 min-h-[120px]" />
            <div className="flex items-start gap-2">
              <Checkbox id="contact-rgpd" checked={form.consent_rgpd} onCheckedChange={(v) => setForm({ ...form, consent_rgpd: v })} className="mt-0.5 border-white/20" />
              <label htmlFor="contact-rgpd" className="text-xs text-white/40 cursor-pointer">
                J'accepte que mes données soient traitées conformément à la <Link to={createPageUrl('Privacy')} className="text-[#FF2D8A] underline">politique de confidentialité</Link>.
              </label>
            </div>
            <Button type="submit" disabled={sending} className="btn-primary w-full h-12 rounded-full border-0">
              {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              Envoyer
            </Button>
          </form>
        </motion.div>
      </div>
    </div>
  );
}