import { useEffect } from 'react';
import { PAGE_META, SITE_URL, SITE_NAME, DEFAULT_IMAGE, absoluteUrl } from '@/seo/pageMeta';

// Met à jour <head> côté navigateur quand on change de page.
// Le HTML servi aux robots est déjà correct pour chaque page (voir vite.config.js) :
// ce composant garde simplement le même titre / canonical une fois l'app chargée.

function currentCanonical() {
  if (typeof window === 'undefined') return SITE_URL + '/';
  const { pathname, search } = window.location;
  // On garde ?id=… (fiches artiste), on enlève les autres paramètres (utm, fbclid…).
  const id = new URLSearchParams(search).get('id');
  return absoluteUrl(pathname + (id ? `?id=${encodeURIComponent(id)}` : ''));
}

export default function SEOHead({
  pageName,
  title: overrideTitle,
  description: overrideDescription,
  image: overrideImage,
  url: overrideUrl,
  type: overrideType,
}) {
  const base = PAGE_META[pageName];
  const title = overrideTitle || base?.title || PAGE_META.Home.title;
  const description = overrideDescription || base?.description || PAGE_META.Home.description;
  const image = overrideImage ? absoluteUrl(overrideImage) : DEFAULT_IMAGE;
  const url = overrideUrl || (overrideTitle || !base ? currentCanonical() : absoluteUrl(base.path));
  const type = overrideType || 'website';

  useEffect(() => {
    document.title = title;
    document.documentElement.lang = 'fr-BE';

    const setMeta = (attr, key, value) => {
      let el = document.head.querySelector(`meta[${attr}="${key}"]`);
      if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attr, key);
        document.head.appendChild(el);
      }
      el.setAttribute('content', value);
    };
    const setLink = (rel, href) => {
      let el = document.head.querySelector(`link[rel="${rel}"]:not([hreflang])`);
      if (!el) {
        el = document.createElement('link');
        el.setAttribute('rel', rel);
        document.head.appendChild(el);
      }
      el.setAttribute('href', href);
    };

    setMeta('name', 'description', description);
    setLink('canonical', url);

    setMeta('property', 'og:type', type);
    setMeta('property', 'og:site_name', SITE_NAME);
    setMeta('property', 'og:title', title);
    setMeta('property', 'og:description', description);
    setMeta('property', 'og:url', url);
    setMeta('property', 'og:image', image);
    setMeta('property', 'og:image:secure_url', image);
    setMeta('property', 'og:image:alt', title);

    setMeta('name', 'twitter:title', title);
    setMeta('name', 'twitter:description', description);
    setMeta('name', 'twitter:image', image);
    setMeta('name', 'twitter:image:alt', title);

    // Fil d'Ariane (les données Event et Organisation sont déjà dans index.html)
    const ldId = 'dynamic-ld-json';
    let ldEl = document.getElementById(ldId);
    if (!ldEl) {
      ldEl = document.createElement('script');
      ldEl.id = ldId;
      ldEl.type = 'application/ld+json';
      document.head.appendChild(ldEl);
    }
    const crumbs = [{ '@type': 'ListItem', position: 1, name: 'Accueil', item: SITE_URL + '/' }];
    if (url !== SITE_URL + '/') crumbs.push({ '@type': 'ListItem', position: 2, name: title, item: url });
    ldEl.textContent = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'WebPage',
      name: title,
      description,
      url,
      inLanguage: 'fr-BE',
      isPartOf: { '@type': 'WebSite', name: SITE_NAME, url: SITE_URL + '/' },
      breadcrumb: { '@type': 'BreadcrumbList', itemListElement: crumbs },
    });
  }, [title, description, image, url, type]);

  return null;
}
