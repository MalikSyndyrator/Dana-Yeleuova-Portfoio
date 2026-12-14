import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { runInNewContext } from 'node:vm';

const origin = 'https://www.danayeleuova.art';
const output = 'dist';
const source = readFileSync('index.html', 'utf8');
const readData = (pattern, result) => {
  const match = source.match(pattern);
  if (!match) throw new Error('Missing portfolio data: ' + result);
  return runInNewContext(match[1] + '\n' + result, {}, { timeout: 1000 });
};
const copy = readData(/(const I18N = \{[\s\S]*?\n\};)/, 'I18N');
const translations = readData(/(const PROJECT_RU = \{[\s\S]*?\n\};)/, 'PROJECT_RU');
const galleries = readData(/(const DRAFTT_GALLERY_ROWS = \[[\s\S]*?const PORTFOLIO_GALLERIES = \{[\s\S]*?\n\};)/, 'PORTFOLIO_GALLERIES');

const slugs = {
  '03': 'athena-studio', '06': 'this-is-me', '08': 'vit-insists',
  '13': 'matcha-verde', '14': 'fiora', '15': 'shades-of-bloom',
  '16': 'fleur-ballet', '17': 'watercolor-desserts', '19': 'type-shift',
  '20': 'izburg', '21': 'buondi-cafe', '22': 'third'
};
const escape = (value) => String(value).replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const decode = (value) => value.replace(/&(amp|quot|apos|lt|gt|#39);/g, (_, key) =>
  ({ amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', '#39': "'" })[key]);
const projects = new Map();
for (const match of source.matchAll(/<article\b ((?:[^">]|"[^"]*")*)>/g)) {
  const attrs = Object.fromEntries([...match[1].matchAll(/data-([\w-]+)="([^"]*)"/g)]
    .map(([, key, value]) => [key, decode(value)]));
  if (slugs[attrs.project] && !projects.has(attrs.project)) projects.set(attrs.project, attrs);
}
if (projects.size !== Object.keys(slugs).length) throw new Error('Missing case cards');

const write = (file, contents) => {
  const path = join(output, file);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, contents);
};
const pathFor = (lang, path) => lang === 'ru' ? '/ru' + (path === '/' ? '' : path) : path;
const projectPath = (lang, id) => pathFor(lang, '/projects/' + slugs[id]);
const alternate = (path) => ['en', 'ru'].map((lang) =>
  `<link rel="alternate" hreflang="${lang}" href="${origin + pathFor(lang, path)}"/>`).join('\n') +
  `\n<link rel="alternate" hreflang="x-default" href="${origin + path}"/>`;
const pagePairs = ['/', '/works', ...Array.from(projects.keys(), (id) => projectPath('en', id))];

function portfolioPage(lang, path) {
  const works = path === '/works';
  const dict = copy[lang];
  const title = dict[works ? 'works.metaTitle' : 'meta.title'];
  const description = dict[works ? 'works.metaDescription' : 'meta.description'];
  const canonical = origin + pathFor(lang, path);
  let page = source
    .replace('<html lang="en">', `<html lang="${lang}"${works ? ' class="works-page"' : ''}>`)
    .replace(/<title>[^<]*<\/title>/, () => `<title>${escape(title)}</title>`)
    .replace(/(<meta (?:name|property)="(?:description|og:description|twitter:description)" content=")[^"]*/g,
      (_, start) => start + escape(description))
    .replace(/(<meta (?:name|property)="(?:og:title|twitter:title)" content=")[^"]*/g,
      (_, start) => start + escape(title))
    .replace(/(<meta property="og:url" content=")[^"]*/, (_, start) => start + canonical)
    .replace(/<link rel="canonical"[^>]+>/, () =>
      `<link rel="canonical" href="${canonical}"/>\n${alternate(path)}`)
    .replace(/(<[\w-]+\b[^>]*\bdata-i18n="([^"]+)"[^>]*>)([^<]*)(<\/)/g,
      (match, start, key, value, end) => dict[key] == null ? match : start + escape(dict[key]) + end);
  if (lang === 'ru') {
    page = page.replace(/href="\/(works|\?from=works|#about|#contact)?"/g,
      (_, route) => 'href="' + pathFor(lang, '/' + (route || '')) + '"');
  }
  if (works) {
    // The card retains its existing quick view. Its footer links to a standalone case.
    page = page.replace(/(data-project="(\d+)"[\s\S]*?<p class="project-card-meta"[^>]*>[^<]*<\/p>)/g,
      (match, footer, id) => !slugs[id] ? match :
        footer + `<a class="case-page-link" href="${projectPath(lang, id)}">${lang === 'ru' ? 'Страница кейса' : 'Project page'}</a>`);
    const links = Array.from(projects, ([id, project]) =>
      `<li><a href="${projectPath(lang, id)}">${escape(lang === 'ru' ? translations[id].title : project.title)}</a></li>`);
    page = page.replace('id="works-cards"></div>', 'id="works-cards"></div>\n<noscript><ul>' + links.join('') + '</ul></noscript>');
  }
  return page;
}

const localized = {
  en: { work: 'Works', contact: 'Get in touch', software: 'Software', year: 'Year', gallery: 'Project gallery' },
  ru: { work: 'Работы', contact: 'Связаться со мной', software: 'Софт', year: 'Год', gallery: 'Галерея проекта' }
};
const assetPath = (asset) => '/' + asset.split('/').map(encodeURIComponent).join('/');
function casePage(lang, id, project) {
  const labels = localized[lang];
  const ru = lang === 'ru' ? translations[id] : null;
  const name = ru?.title || project.title;
  const description = ru?.desc || project.desc;
  const body = ru?.descHtml || `<p>${escape(description)}</p>`;
  const summary = (ru?.desc || ru?.descHtml?.replace(/<[^>]+>/g, ' ') || description)
    .trim().split(/(?<=[.!?])\s+/).slice(0, 2).join(' ');
  const title = name + ' — ' + copy[lang]['name.full'];
  const canonical = origin + projectPath(lang, id);
  const preview = origin + assetPath(project.img);
  const works = pathFor(lang, '/works');
  const contact = pathFor(lang, '/') + '#contact';
  const gallery = galleries[id].map(({ items }) =>
    `<div class="gallery-row" style="--columns:${items.length}">${items.map((item) =>
      `<img src="${assetPath(item.src)}" alt="${escape(name + ' · ' + (lang === 'ru' ? 'работа из проекта' : (item.label || labels.gallery)))}" loading="lazy" decoding="async"/>`
    ).join('')}</div>`).join('\n');

  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>${escape(title)}</title>
<meta name="description" content="${escape(summary)}"/>
<link rel="canonical" href="${canonical}"/>
${alternate(projectPath('en', id))}
<meta property="og:type" content="website"/>
<meta property="og:title" content="${escape(title)}"/>
<meta property="og:description" content="${escape(summary)}"/>
<meta property="og:url" content="${canonical}"/>
<meta property="og:image" content="${preview}"/>
<meta name="twitter:card" content="summary_large_image"/>
<link rel="icon" href="/favicon-32.png"/>
<link rel="preconnect" href="https://fonts.googleapis.com"/>
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin/>
<link href="https://fonts.googleapis.com/css2?family=Libre+Baskerville:wght@400;700&amp;display=swap" rel="stylesheet"/>
<link rel="stylesheet" href="/case-page.css"/>
</head>
<body>
<header>
  <a href="${pathFor(lang, '/')}">${escape(copy[lang]['name.full'])}</a>
  <nav aria-label="${labels.work}">
    <a href="${projectPath(lang === 'ru' ? 'en' : 'ru', id)}" lang="${lang === 'ru' ? 'en' : 'ru'}">${lang === 'ru' ? 'EN' : 'RU'}</a>
    <a href="${works}">${labels.work}</a>
    <a href="${contact}">${labels.contact}</a>
  </nav>
</header>
<main>
  <a class="back" href="${works}">← ${labels.work}</a>
  <h1>${escape(name)}</h1>
  <div class="description">${body}</div>
  <dl>
    <div><dt>${labels.software}</dt><dd>${escape(ru?.software || project.software)}</dd></div>
    <div><dt>${labels.year}</dt><dd>${escape(project.year)}</dd></div>
  </dl>
  <section class="gallery" aria-label="${labels.gallery}">
    ${gallery}
  </section>
</main>
</body>
</html>
`;
}

rmSync(output, { recursive: true, force: true });
mkdirSync(output);
for (const entry of readdirSync('.')) {
  if (entry.startsWith('.') || [output, 'index.html', 'build.mjs', 'vercel.json', 'node_modules'].includes(entry)) continue;
  cpSync(entry, join(output, entry), { recursive: true });
}
for (const lang of ['en', 'ru']) {
  write(lang === 'ru' ? 'ru/index.html' : 'index.html', portfolioPage(lang, '/'));
  write(pathFor(lang, '/works').slice(1) + '.html', portfolioPage(lang, '/works'));
  for (const [id, project] of projects) {
    write(projectPath(lang, id).slice(1) + '.html', casePage(lang, id, project));
  }
}
write('robots.txt', `User-agent: *\nAllow: /\nSitemap: ${origin}/sitemap.xml\n`);
write('sitemap.xml', '<?xml version="1.0" encoding="UTF-8"?>\n' +
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n' +
  pagePairs.flatMap((path) => ['en', 'ru'].map((lang) =>
    `  <url><loc>${origin + pathFor(lang, path)}</loc>${alternate(path).replaceAll('<link ', '<xhtml:link ')}</url>`
  )).join('\n') + '\n</urlset>\n');
