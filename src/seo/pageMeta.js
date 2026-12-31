// Métadonnées SEO par page — source unique.
// Utilisé côté navigateur (components/shared/SEOHead.jsx) ET au build
// (vite.config.js génère un HTML par page pour que Google, Bing, Facebook
// et les IA lisent le bon titre / la bonne description sans exécuter le JS).
// Pas d'alias "@" ici : ce fichier est aussi importé par Node au build.

export const SITE_URL = 'https://www.fashionistartdour.be';
export const SITE_NAME = "Fashionist'ART Dour";
export const DEFAULT_IMAGE =
  'https://www.fashionistartdour.be/media/ef497c4fd_artisteimageb.jpg';

export const PAGE_META = {
  Home: {
    path: '/',
    title: "Fashionist'ART Dour 2027 — Festival Mode & Art | 15-18 avril",
    description:
      "Festival mode & art contemporain à Dour (Belgique), du 15 au 18 avril 2027 : défilés, performances, expositions et ateliers. Entrée gratuite.",
  },
  Programme: {
    path: '/Programme',
    title: "Programme 2027 — Fashionist'ART Dour | 15-18 avril",
    description:
      "Le programme de Fashionist'ART Dour 2027 jour par jour : défilés, performances, expositions et ateliers créatifs du 15 au 18 avril à Dour.",
  },
  Artists: {
    path: '/Artists',
    title: "Artistes & créateurs 2027 — Fashionist'ART Dour",
    description:
      "Découvrez les artistes, stylistes et créateurs de Fashionist'ART Dour 2027 : mode, peinture, sculpture, danse et performance.",
  },
  Gallery: {
    path: '/Gallery',
    title: "Galerie photos & vidéos — Fashionist'ART Dour",
    description:
      "Photos, vidéos et coulisses du festival Fashionist'ART à Dour : défilés, œuvres et moments forts des éditions passées.",
  },
  Infos: {
    path: '/Infos',
    title: "Infos pratiques — Fashionist'ART Dour 2027 | Accès, horaires",
    description:
      "Accès, parking, horaires et accessibilité PMR pour Fashionist'ART Dour 2027, du 15 au 18 avril à Dour (Belgique). Entrée gratuite.",
  },
  Billetterie: {
    path: '/Billetterie',
    title: "Réservation gratuite — Fashionist'ART Dour 2027",
    description:
      "Réservez gratuitement votre place pour Fashionist'ART Dour 2027, du 15 au 18 avril à Dour. Inscription en ligne en une minute.",
  },
  Candidature: {
    path: '/Candidature',
    title: "Artistes, rejoignez-nous — Fashionist'ART Dour 2027",
    description:
      "Cirque, cerceau et tissu aériens, gospel, opéra, performances rares : proposez votre numéro pour Fashionist'ART, du 15 au 18 avril 2027 à Dour.",
  },
  Actus: {
    path: '/Actus',
    title: "Actualités — Fashionist'ART Dour 2027",
    description:
      "Les dernières nouvelles de Fashionist'ART Dour : artistes annoncés, programme, partenaires et coulisses de l'édition 2027.",
  },
  Partners: {
    path: '/Partners',
    title: "Partenaires & sponsors — Fashionist'ART Dour 2027",
    description:
      "Les partenaires qui soutiennent Fashionist'ART Dour 2027. Entreprises et institutions : découvrez comment rejoindre le festival.",
  },
  Blog: {
    path: '/Blog',
    title: "Blog mode & art — Fashionist'ART Dour",
    description:
      "Articles, coulisses et portraits autour de Fashionist'ART Dour, le festival qui réunit mode et art contemporain en Wallonie.",
  },
  Histoire: {
    path: '/Histoire',
    title: "Histoire du festival — Fashionist'ART Dour",
    description:
      "Les origines de Fashionist'ART, festival mode & art né à Dour (Belgique), et le retour sur ses éditions passées.",
  },
  Legal: {
    path: '/Legal',
    title: "Mentions légales — Fashionist'ART Dour",
    description: "Mentions légales et conditions d'utilisation du site officiel de Fashionist'ART Dour (ASBL Starlight Dour).",
  },
  Privacy: {
    path: '/Privacy',
    title: "Confidentialité & cookies — Fashionist'ART Dour",
    description: "Politique de confidentialité, cookies et RGPD du site officiel de Fashionist'ART Dour.",
  },
  Sitemap: {
    path: '/Sitemap',
    title: "Plan du site — Fashionist'ART Dour",
    description: "Toutes les pages du site officiel de Fashionist'ART Dour.",
  },
};

export function absoluteUrl(path = '/') {
  return new URL(path, SITE_URL + '/').toString();
}
