import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import path from 'path'
import fs from 'fs'
import { PAGE_META, absoluteUrl } from './src/seo/pageMeta.js'

const esc = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

// Remplace l'attribut d'une balise <meta>/<link> repérée par sa clé (ou l'ajoute avant </head>).
function setTag(html, match, attr, value, tag) {
  const re = new RegExp(`<(meta|link)[^>]*${match}[^>]*>`, 'g')
  if (re.test(html)) {
    return html.replace(re, (t) => t.replace(new RegExp(`${attr}="[^"]*"`), `${attr}="${esc(value)}"`))
  }
  return html.replace('</head>', `    ${tag}\n  </head>`)
}

function renderPage(template, meta) {
  const url = absoluteUrl(meta.path)
  let html = template
  html = html.replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(meta.title)}</title>`)
  html = setTag(html, 'name="description"', 'content', meta.description, `<meta name="description" content="${esc(meta.description)}" />`)
  html = setTag(html, 'rel="canonical"', 'href', url, `<link rel="canonical" href="${esc(url)}" />`)
  html = html.replace(/(<link rel="alternate" hreflang="[^"]+" href=")[^"]*(")/g, `$1${esc(url)}$2`)
  for (const [key, value] of [
    ['property="og:url"', url],
    ['property="og:title"', meta.title],
    ['property="og:description"', meta.description],
    ['property="og:image:alt"', meta.title],
    ['name="twitter:title"', meta.title],
    ['name="twitter:description"', meta.description],
    ['name="twitter:image:alt"', meta.title],
  ]) {
    html = setTag(html, key, 'content', value, '')
  }
  // Texte lisible par les robots sans JavaScript ; React le remplace au chargement.
  html = html.replace(
    '<div id="root"></div>',
    `<div id="root"><main style="padding:2rem;color:#fff"><h1>${esc(meta.title)}</h1><p>${esc(meta.description)}</p>` +
      `<nav>${Object.values(PAGE_META)
        .filter((p) => !['/Legal', '/Privacy', '/Sitemap'].includes(p.path))
        .map((p) => `<a href="${p.path}">${esc(p.title.split(' — ')[0])}</a>`)
        .join(' · ')}</nav></main></div>`
  )
  return html
}

// Après le build : un fichier HTML par page (Artists.html, Programme.html…)
// avec son propre titre, sa description et son canonical, + règles serve.json.
function seoPages() {
  return {
    name: 'fashionist-seo-pages',
    apply: 'build',
    closeBundle() {
      const dist = path.resolve(__dirname, 'dist')
      const indexPath = path.join(dist, 'index.html')
      if (!fs.existsSync(indexPath)) return
      const template = fs.readFileSync(indexPath, 'utf8')
      const rewrites = []
      for (const meta of Object.values(PAGE_META)) {
        const html = renderPage(template, meta)
        if (meta.path === '/') {
          fs.writeFileSync(indexPath, html)
          continue
        }
        const file = `${meta.path.slice(1)}.html`
        fs.writeFileSync(path.join(dist, file), html)
        rewrites.push({ source: meta.path, destination: `/${file}` })
      }
      const servePath = path.join(dist, 'serve.json')
      const serve = fs.existsSync(servePath) ? JSON.parse(fs.readFileSync(servePath, 'utf8')) : {}
      const isCatchAll = (r) => r.source === '**' || r.source === '!**/*.html'
      const existing = (serve.rewrites || []).filter((r) => !rewrites.some((n) => n.source === r.source))
      // serve réapplique les règles suivantes après une réécriture : le « tout vers index.html »
      // doit donc ignorer les .html, sinon /Artists → /Artists.html → /index.html.
      serve.rewrites = [
        ...existing.filter((r) => !isCatchAll(r)),
        ...rewrites,
        { source: '!**/*.html', destination: '/index.html' },
      ]
      fs.writeFileSync(servePath, JSON.stringify(serve, null, 2))
      console.log(`[seo] ${rewrites.length + 1} pages HTML générées`)
    },
  }
}

export default defineConfig({
  plugins: [react(), seoPages()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
})
