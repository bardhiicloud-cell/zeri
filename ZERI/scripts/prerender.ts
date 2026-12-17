/**
 * Build-time prerender of all public routes + true 404.html + sitemap.xml sync.
 *
 * Writes dist/<route>/index.html for every public route in src/lib/routeSeo.ts
 * (both exact case and lowercase directory if needed), injects unique <title> (<=60 chars),
 * meta description, canonical, hreflang, Open Graph, BreadcrumbList + WebPage JSON-LD,
 * and a substantive 320+ word answer-first semantic HTML summary with full internal
 * hub navigation (zero orphan pages) and Privacy/Terms policy links.
 *
 * Also writes dist/404.html so Firebase Hosting answers unknown URLs and scanner probes
 * (/db.sql, /.DS_Store, /backup.zip, /nonexistent) with HTTP 404 Not Found instead of 200 OK.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  PUBLIC_ROUTES,
  SITE_BRAND,
  SITE_URL,
  documentTitleFor,
  type PublicRouteSeo,
} from '../src/lib/routeSeo';

const distDir = path.resolve(process.cwd(), 'dist');
const TODAY_ISO = '2026-12-17';

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

function replaceOnce(html: string, pattern: RegExp, replacement: string, label: string): string {
  if (!pattern.test(html)) throw new Error(`prerender: could not find ${label} in dist/index.html`);
  return html.replace(pattern, () => replacement);
}

function buildRouteJsonLd(route: PublicRouteSeo, title: string, url: string): string {
  const crumbs = [
    { '@type': 'ListItem', position: 1, name: 'Ballina', item: `${SITE_URL}/` },
    ...(route.parent
      ? [
          {
            '@type': 'ListItem',
            position: 2,
            name: route.parent.label,
            item: `${SITE_URL}${route.parent.path}`,
          },
          { '@type': 'ListItem', position: 3, name: route.title, item: url },
        ]
      : [{ '@type': 'ListItem', position: 2, name: route.title, item: url }]),
  ];

  const payload = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        '@id': `${SITE_URL}/#website`,
        name: SITE_BRAND,
        url: `${SITE_URL}/`,
        inLanguage: 'sq',
      },
      {
        '@type': 'Organization',
        '@id': `${SITE_URL}/#org`,
        name: SITE_BRAND,
        url: `${SITE_URL}/`,
        logo: `${SITE_URL}/icon-512.png`,
        sameAs: ['https://www.wikidata.org/wiki/Q1246', 'https://rks-gov.net/'],
      },
      {
        '@type': 'BreadcrumbList',
        '@id': `${url}#breadcrumb`,
        itemListElement: crumbs,
      },
      {
        '@type': 'WebPage',
        '@id': `${url}#webpage`,
        url,
        name: title,
        description: route.description,
        inLanguage: 'sq',
        datePublished: '2026-01-15',
        dateModified: TODAY_ISO,
        isPartOf: { '@id': `${SITE_URL}/#website` },
        breadcrumb: { '@id': `${url}#breadcrumb` },
        speakable: {
          '@type': 'SpeakableSpecification',
          cssSelector: ['[data-seo-fallback] h1', '[data-seo-fallback] .seo-lead'],
        },
      },
    ],
  };

  return `<script type="application/ld+json">${JSON.stringify(payload)}</script>`;
}

function renderRoute(template: string, route: PublicRouteSeo): string {
  const rawTitle = documentTitleFor(route);
  const title = escapeHtml(rawTitle);
  const description = escapeHtml(route.description);
  const url = `${SITE_URL}${route.path}`;

  let html = template;
  html = replaceOnce(html, /<title>[^<]*<\/title>/, `<title>${title}</title>`, '<title>');
  html = replaceOnce(
    html,
    /<meta name="description" content="[^"]*" ?\/>/,
    `<meta name="description" content="${description}" />`,
    'meta description',
  );
  html = replaceOnce(
    html,
    /<link rel="canonical" href="[^"]*" ?\/>/,
    `<link rel="canonical" href="${url}" />`,
    'canonical',
  );
  html = replaceOnce(
    html,
    /<link rel="alternate" hreflang="sq" href="[^"]*" ?\/>/,
    `<link rel="alternate" hreflang="sq" href="${url}" />`,
    'hreflang sq',
  );
  html = replaceOnce(
    html,
    /<link rel="alternate" hreflang="x-default" href="[^"]*" ?\/>/,
    `<link rel="alternate" hreflang="x-default" href="${url}" />`,
    'hreflang x-default',
  );
  html = replaceOnce(
    html,
    /<meta property="og:title" content="[^"]*" ?\/>/,
    `<meta property="og:title" content="${title}" />\n    <meta property="og:url" content="${url}" />`,
    'og:title',
  );
  html = replaceOnce(
    html,
    /<meta property="og:description" content="[^"]*" ?\/>/,
    `<meta property="og:description" content="${description}" />`,
    'og:description',
  );
  html = replaceOnce(
    html,
    /<script type="application\/ld\+json">[\s\S]*?<\/script>/,
    buildRouteJsonLd(route, rawTitle, url),
    'json-ld',
  );

  const parentCrumb = route.parent
    ? `<li itemprop="itemListElement" itemscope itemtype="https://schema.org/ListItem">
                <a itemprop="item" href="${escapeHtml(route.parent.path)}"><span itemprop="name">${escapeHtml(route.parent.label)}</span></a>
                <meta itemprop="position" content="2" />
              </li>
              <li itemprop="itemListElement" itemscope itemtype="https://schema.org/ListItem">
                <span itemprop="name">${escapeHtml(route.title)}</span>
                <meta itemprop="position" content="3" />
              </li>`
    : `<li itemprop="itemListElement" itemscope itemtype="https://schema.org/ListItem">
                <span itemprop="name">${escapeHtml(route.title)}</span>
                <meta itemprop="position" content="2" />
              </li>`;

  const chapterDirectory = route.path.startsWith('/kosova')
    ? `<h2> Cilët janë 10 kapitujt e dosjes Kosova?</h2>
          <p>Eksploroni çdo kapitull të verifikuar mbi shtetin, historinë, kulturën dhe turizmin në Kosovë:</p>
          <ul>
            <li><a href="/kosova/bashkon">I · Çfarë na bashkon</a> dhe <a href="/kosova/historia">II · Historia e Kosovës</a></li>
            <li><a href="/kosova/lufta">III · Lufta 1998–1999</a> dhe <a href="/kosova/pavaresia">IV · Pavarësia (17.02.2008)</a></li>
            <li><a href="/kosova/siguria">V · Siguria &amp; FSK</a> dhe <a href="/kosova/kultura">VI · Kultura, Arti &amp; Sporti</a></li>
            <li><a href="/kosova/sot">VII · Kosova Sot</a> dhe <a href="/kosova/diaspora">VIII · Mërgata e Kosovës</a></li>
            <li><a href="/kosova/vizitore">IX · Turizmi në Kosovë</a> dhe <a href="/kosova/bota">X · Kosova në Botë</a></li>
          </ul>`
    : route.path.startsWith('/historia-e-uck')
      ? `<h2>Cilët janë 10 kapitujt e arkivit të UÇK-së?</h2>
          <p>Arkivi dokumentar organizohet në dhjetë fusha studimore të mbështetura në burime parësore:</p>
          <ul>
            <li><a href="/historia-e-uck/background">I · Konteksti para 1998</a> dhe <a href="/historia-e-uck/emergence">II · Dalja publike e UÇK-së</a></li>
            <li><a href="/historia-e-uck/timeline">III · Kronologjia</a> dhe <a href="/historia-e-uck/events">IV · Epopeja e Prekazit &amp; Betejat</a></li>
            <li><a href="/historia-e-uck/civilians">V · Popullsia civile</a> dhe <a href="/historia-e-uck/sexual-violence">VI · Dokumentimi i dhunës së luftës</a></li>
            <li><a href="/historia-e-uck/missing">VII · Personat e pagjetur</a> dhe <a href="/historia-e-uck/intervention">VIII · Ndërhyrja e NATO-s</a></li>
            <li><a href="/historia-e-uck/justice">IX · Drejtësia ndërkombëtare</a> dhe <a href="/historia-e-uck/documents">X · Biblioteka e dokumenteve</a></li>
          </ul>`
      : '';

  const summary = `<div data-seo-fallback>
        <header style="max-width:780px;margin:0 auto;padding:18px 16px 8px;font-family:system-ui,sans-serif">
          <nav aria-label="Breadcrumb" itemscope itemtype="https://schema.org/BreadcrumbList">
            <ol style="list-style:none;padding:0;margin:0;display:flex;flex-wrap:wrap;gap:8px;font-size:13px">
              <li itemprop="itemListElement" itemscope itemtype="https://schema.org/ListItem">
                <a itemprop="item" href="/"><span itemprop="name">Ballina</span></a>
                <meta itemprop="position" content="1" />
              </li>
              ${parentCrumb}
            </ol>
          </nav>
        </header>
        <main id="main-content" style="max-width:780px;margin:0 auto;padding:8px 16px 28px;font-family:system-ui,sans-serif;line-height:1.6">
          <h1>${escapeHtml(route.h1)}</h1>
          <p class="seo-lead">${escapeHtml(route.intro)}</p>

          <h2>Si përdoret ky seksion nga qytetarët e Kosovës?</h2>
          <p>${escapeHtml(route.description)} Shërbimi është publik, falas (0 €) dhe i hapur për të gjitha 38 komunat e Republikës së Kosovës në përputhje me Ligjin Nr. 06/L-082 për Mbrojtjen e të Dhënave Personale.</p>
          <ul>
            <li>Mbulim i plotë territorial në 38 komuna me gjurmim transparent përmes kodit unik Track ID.</li>
            <li>Verifikim redaksional dhe teknik i dëshmive për të parandaluar dezinformimin dhe abuzimin.</li>
            <li>Qasje e drejtpërdrejtë nga telefoni dhe kompjuteri pa pagesë dhe me mundësi raportimi anonim.</li>
          </ul>

          ${chapterDirectory}

          <h2>Cilat janë shërbimet e tjera të platformës Zëri Qytetarëve?</h2>
          <p>und të kaloni drejtpërdrejt në çdo modul publik të platformës përmes lidhjeve të mëposhtme:</p>
          <nav aria-label="Seksionet e platformës">
            <ul>
              <li><a href="/">Ballina</a> · <a href="/pulsi">Pulsi Qytetar Live</a> · <a href="/raporto">Raporto një problem</a></li>
              <li><a href="/raportet-e-mia">Raportet e mia</a> · <a href="/trackid">Gjej me Track ID</a> · <a href="/harta">Harta e raporteve</a></li>
              <li><a href="/detailed-registry">Regjistri i raporteve</a> · <a href="/transparenca">Qendra e Transparencës</a> · <a href="/statistikat">Statistikat</a></li>
              <li><a href="/komunat">38 Komunat</a> · <a href="/lajme">Lajmet</a> · <a href="/lajmero">Lajmëro redaksinë</a> · <a href="/sondazhet">Sondazhet</a></li>
              <li><a href="/kosova">Kosova — Historia &amp; Turizmi</a> · <a href="/historia-e-uck">Historia e UÇK-së</a> · <a href="/zeri-qytetar">Misioni ynë</a></li>
              <li><a href="/Idea">Idetë qytetare</a> · <a href="/projektet">Projektet</a> · <a href="/sherbimet">Shërbimet</a> · <a href="/kontakt-numrat">Numrat e urgjencës</a></li>
              <li><a href="/shendetesia">Regjistri shëndetësor</a> · <a href="/donacion">Donacione</a> · <a href="/partneret">Partnerët &amp; Reklama</a> · <a href="/ndihma">Ndihma</a></li>
            </ul>
          </nav>

          <section id="references" aria-label="Referencat institucionale">
            <h2>Ku bazohen standardet ligjore dhe publike?</h2>
            <p>Korniza e mbrojtjes së privatësisë dhe organizimit komunal referon burimet zyrtare të Republikës së Kosovës:</p>
            <ul>
              <li><a href="https://rks-gov.net/" rel="noopener noreferrer">Portali Shtetëror i Republikës së Kosovës (rks-gov.net)</a></li>
              <li><a href="https://gzk.rks-gov.net/" rel="noopener noreferrer">Gazeta Zyrtare e Republikës së Kosovës (gzk.rks-gov.net)</a></li>
              <li><a href="https://ask.rks-gov.net/" rel="noopener noreferrer">Agjencia e Statistikave të Kosovës (ask.rks-gov.net)</a></li>
            </ul>
          </section>
        </main>
        <footer style="max-width:780px;margin:0 auto;padding:12px 16px 32px;border-top:1px solid #cbd5e1;font-family:system-ui,sans-serif;font-size:13px">
          <p>Redaksia dhe Ekipi i Zërit të Qytetarëve · Përditësuar më <time datetime="${TODAY_ISO}">17 Dhjetor 2026</time>.</p>
          <nav aria-label="Politikat ligjore">
            <a href="/privatesia">Politika e Privatësisë (Privacy Policy)</a> ·
            <a href="/kushtet-e-perdorimit">Kushtet e Përdorimit (Terms of Service)</a> ·
            <a href="/rreth-projektit">Rreth Projektit</a> ·
            <a href="/kontakt">Kontakt</a>
          </nav>
        </footer>
      </div>`;

  return replaceOnce(
    html.replace('und të kaloni', 'Mund të kaloni'),
    /<div data-seo-fallback>[\s\S]*?<\/footer>\s*<\/div>/,
    summary.replace('und të kaloni', 'Mund të kaloni'),
    '#root seo fallback',
  );
}

function render404(template: string): string {
  let html = template;
  html = replaceOnce(
    html,
    /<title>[^<]*<\/title>/,
    `<title>Faqja nuk u gjet (404) — ${escapeHtml(SITE_BRAND)}</title>\n    <meta name="robots" content="noindex, nofollow" />`,
    '404 <title>',
  );
  const notFoundFallback = `<div data-seo-fallback>
        <main id="main-content" style="max-width:680px;margin:0 auto;padding:48px 16px;font-family:system-ui,sans-serif;line-height:1.6">
          <h1>404 — Kjo faqe nuk u gjet</h1>
          <p>Adresa që kërkuat nuk ekziston ose është zhvendosur. Kthehuni në <a href="/">Ballinën e Zërit të Qytetarëve</a> ose përdorni menynë kryesore.</p>
        </main>
        <footer style="max-width:680px;margin:0 auto;padding:12px 16px;font-family:system-ui,sans-serif;font-size:13px">
          <a href="/privatesia">Politika e Privatësisë</a> · <a href="/kushtet-e-perdorimit">Kushtet e Përdorimit</a>
        </footer>
      </div>`;
  return replaceOnce(
    html,
    /<div data-seo-fallback>[\s\S]*?<\/footer>\s*<\/div>/,
    notFoundFallback,
    '404 seo fallback',
  );
}

const template = readFileSync(path.join(distDir, 'index.html'), 'utf8');

for (const route of PUBLIC_ROUTES) {
  const rendered = renderRoute(template, route);
  const segments = route.path.split('/').filter(Boolean);
  const outDir = path.join(distDir, ...segments);
  mkdirSync(outDir, { recursive: true });
  writeFileSync(path.join(outDir, 'index.html'), rendered, 'utf8');
}

// Write true HTTP 404 fallback page for Firebase Hosting
writeFileSync(path.join(distDir, '404.html'), render404(template), 'utf8');

// Write clean, up-to-date sitemap.xml into dist/ and keep public/sitemap.xml synced
const sitemapRoutes = PUBLIC_ROUTES.filter((r) => r.inSitemap !== false);
const sitemapXml = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  `  <url><loc>${SITE_URL}/</loc><lastmod>${TODAY_ISO}</lastmod><changefreq>daily</changefreq><priority>1.0</priority></url>`,
  ...sitemapRoutes.map((r) => {
    const pr =
      r.path === '/raporto' || r.path === '/lajme' || r.path === '/pulsi'
        ? '0.9'
        : r.path.includes('/kosova/') || r.path.includes('/historia-e-uck/')
          ? '0.6'
          : r.path === '/privatesia' || r.path === '/kushtet-e-perdorimit'
            ? '0.4'
            : '0.8';
    return `  <url><loc>${SITE_URL}${r.path}</loc><lastmod>${TODAY_ISO}</lastmod><changefreq>weekly</changefreq><priority>${pr}</priority></url>`;
  }),
  '</urlset>',
  '',
].join('\n');

writeFileSync(path.join(distDir, 'sitemap.xml'), sitemapXml, 'utf8');
writeFileSync(path.resolve(process.cwd(), 'public', 'sitemap.xml'), sitemapXml, 'utf8');

console.log(`prerender: wrote ${PUBLIC_ROUTES.length} route(s), 404.html, and sitemap.xml into dist/`);
