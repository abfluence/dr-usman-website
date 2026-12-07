#!/usr/bin/env node
/**
 * Generates both language versions of the site from one source.
 *
 *   src/index.html  +  translations.js   ->   index.html    (Arabic, at /)
 *                                        ->   en/index.html (English, at /en/)
 *
 * Arabic is the DEFAULT: most search demand in Saudi Arabia is Arabic, so
 * Arabic gets the root URL and English moves to /en/. The previous /ar/ is
 * 301'd to / in .htaccess — it is in the submitted sitemap, so it must keep
 * resolving.
 *
 * src/index.html is written in English with data-i18n attributes; English
 * output therefore needs no substitution, only the head rewrite. Never edit
 * index.html or en/index.html by hand: both are overwritten on every build.
 *
 *     node build.js
 *
 * Both outputs use absolute asset paths. /en/ sits one level down, so every
 * relative reference would break there; making both absolute keeps the two
 * outputs identical in that respect rather than only one of them correct.
 */

const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const SRC = path.join(ROOT, 'src', 'index.html');

const win = {};
new Function('window', fs.readFileSync(path.join(ROOT, 'translations.js'), 'utf8'))(win);
const I18N = win.DR_USMAN_I18N;
if (!I18N || !I18N.ar) { console.error('translations.js did not load'); process.exit(1); }

const get = (o, k) => k.split('.').reduce((a, b) => (a == null ? undefined : a[b]), o);
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escAttr = s => esc(s).replace(/"/g, '&quot;');

const BANNER = '<!-- GENERATED FILE — DO NOT EDIT.\n' +
               '     Source: src/index.html + translations.js. Rebuild: node build.js -->\n';

// Arabic head copy. جراحة التجميل والترميم is never prefixed with استشاري —
// that is a graded SCFHS title and claiming it is a claim about his rank.
const AR_TITLE = 'د. عثمان علي لياقت — جراحة التجميل والترميم | الخبر والدمام';
const AR_DESC  = 'د. عثمان علي لياقت — جراحة التجميل والترميم في الخبر والدمام بالمملكة العربية السعودية. أكثر من ٩ سنوات خبرة و‏٦٠٠٠+ عملية.';
const AR_KEYS  = 'جراح تجميل الخبر, جراح تجميل الدمام, عمليات تجميل السعودية, شد البطن, نحت الجسم, تجميل الأنف, حقن المؤخرة';

const EN_TITLE = 'Dr. Usman Ali Liaqat — Plastic & Reconstructive Surgeon';
const EN_DESC  = 'Board-certified plastic & reconstructive surgeon in Al Khobar & Dammam. 9+ years, 6,000+ procedures. Book a consultation.';

function translate(html, t) {
  const miss = [];

  html = html.replace(
    /(<([a-z0-9]+)\b[^>]*\bdata-i18n="([^"]+)"[^>]*>)([\s\S]*?)(<\/\2>)/gi,
    (m, open, tag, key, inner, close) => {
      const v = get(t, key);
      if (v === undefined) { miss.push(key); return m; }
      if (/hero-word-inner/.test(inner)) {
        return open + inner.replace(
          /(<span class="hero-word-inner"[^>]*>)([\s\S]*?)(<\/span>)/i,
          (mm, a, _b, c) => a + esc(v) + c) + close;
      }
      return open + esc(v) + close;
    });

  html = html.replace(
    /(<([a-z0-9]+)\b[^>]*\bdata-i18n-html="([^"]+)"[^>]*>)([\s\S]*?)(<\/\2>)/gi,
    (m, open, tag, key, _inner, close) => {
      const v = get(t, key);
      if (v === undefined) { miss.push(key); return m; }
      return open + v + close;
    });

  html = html.replace(
    /<(input|textarea|option)\b([^>]*\bdata-i18n-placeholder="([^"]+)"[^>]*)>/gi,
    (m, tag, attrs, key) => {
      const v = get(t, key);
      if (v === undefined) { miss.push(key); return m; }
      const a = /\bplaceholder="/.test(attrs)
        ? attrs.replace(/\bplaceholder="[^"]*"/, `placeholder="${escAttr(v)}"`)
        : attrs + ` placeholder="${escAttr(v)}"`;
      return `<${tag}${a}>`;
    });
  html = html.replace(
    /(<option value="" disabled selected data-i18n-placeholder="contact\.phProc">)[^<]*/i,
    (m, open) => open + esc(t.contact.phProc));

  html = html.replace(
    /<div class="pac-item([^"]*)"([^>]*\bdata-proc-idx="(\d+)"[^>]*)>([\s\S]*?)(?=<div class="pac-item|<\/div>\s*<\/div>\s*<\/section>)/gi,
    (m, cls, attrs, idx, body) => {
      const p = t.proc && t.proc.items && t.proc.items[+idx];
      if (!p) { miss.push('proc.items[' + idx + ']'); return m; }
      const b = body
        .replace(/(<[^>]*class="pac-cat"[^>]*>)[\s\S]*?(<\/)/i,   (x, a, c) => a + esc(p.cat) + c)
        .replace(/(<[^>]*class="pac-title"[^>]*>)[\s\S]*?(<\/)/i, (x, a, c) => a + esc(p.title) + c)
        .replace(/(<[^>]*class="pac-desc"[^>]*>)[\s\S]*?(<\/)/i,  (x, a, c) => a + esc(p.desc) + c);
      return `<div class="pac-item${cls}"${attrs}>` + b;
    });

  return { html, miss };
}

/** Every asset reference becomes absolute: /en/ sits one level down. */
function absolutise(html) {
  const abs = u => /^(?:https?:|\/|#|mailto:|tel:|data:)/.test(u) ? u : '/' + u;
  return html
    // srcset is a comma-separated candidate list — every URL in it, not just
    // the first, or the larger widths 404 and desktop silently loses images.
    .replace(/\bsrcset="([^"]*)"/g, (m, list) =>
      'srcset="' + list.split(',').map(part => {
        const seg = part.trim().split(/\s+/);
        if (!seg[0]) return part.trim();
        seg[0] = abs(seg[0]);
        return seg.join(' ');
      }).join(', ') + '"')
    .replace(/(\b(?:href|src|data-src)=")([^"]*)"/g, (m, a, u) => a + abs(u) + '"')
    .replace(/("(?:before|after)":")([^"]*)"/g, (m, a, u) => a + abs(u) + '"');
}

function head(html, lang) {
  const ar = lang === 'ar';
  const canonical = ar ? 'https://drusmanpk.com/' : 'https://drusmanpk.com/en/';
  const title = ar ? AR_TITLE : EN_TITLE;
  const desc  = ar ? AR_DESC  : EN_DESC;

  html = html.replace('<html lang="en">',
    ar ? '<html lang="ar" dir="rtl">' : '<html lang="en" dir="ltr">');

  // The URL decides the language, never localStorage: / is Arabic, /en/ is
  // English. A stored preference here would render one language at the
  // other's URL and hand Google duplicate content.
  html = html.replace(
    /<script>\(function\(\)\{var t=localStorage[\s\S]*?\)\(\);<\/script>/,
    `<script>(function(){var t=localStorage.getItem('dr-usman-theme');` +
    `document.documentElement.setAttribute('data-theme',t==='light'?'light':'dark');` +
    `document.documentElement.setAttribute('data-lang','${lang}');` +
    `document.documentElement.setAttribute('dir','${ar ? 'rtl' : 'ltr'}');` +
    `document.documentElement.setAttribute('lang','${lang}');})();</script>`);

  html = html.replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(title)}</title>`);
  html = html.replace(/(<meta name="description" content=")[^"]*(")/, `$1${escAttr(desc)}$2`);
  if (ar) {
    html = html.replace(/<meta name="keywords" content="[^"]*"\/>/,
      `<meta name="keywords" content="${escAttr(AR_KEYS)}"/>`);
  }

  html = html.replace(/<link rel="canonical" href="[^"]*"\/>/,
    `<link rel="canonical" href="${canonical}"/>`);
  html = html.replace(/<link rel="alternate" hreflang="en" href="[^"]*"\/>/,
    '<link rel="alternate" hreflang="en" href="https://drusmanpk.com/en/"/>');
  html = html.replace(/<link rel="alternate" hreflang="ar" href="[^"]*"\/>/,
    '<link rel="alternate" hreflang="ar" href="https://drusmanpk.com/"/>');
  html = html.replace(/<link rel="alternate" hreflang="x-default" href="[^"]*"\/>/,
    '<link rel="alternate" hreflang="x-default" href="https://drusmanpk.com/"/>');

  html = html.replace(/(<meta property="og:url" content=")[^"]*(")/, `$1${canonical}$2`);
  html = html.replace(/(<meta property="og:title" content=")[^"]*(")/, `$1${escAttr(title)}$2`);
  html = html.replace(/(<meta property="og:description" content=")[^"]*(")/, `$1${escAttr(desc)}$2`);
  html = html.replace(/(<meta name="twitter:title" content=")[^"]*(")/, `$1${escAttr(title)}$2`);
  html = html.replace(/(<meta name="twitter:description" content=")[^"]*(")/, `$1${escAttr(desc)}$2`);
  const card = ar ? '/assets/og-card-ar.jpg' : '/assets/og-card-en.jpg';
  html = html.replace(/(<meta property="og:image" content=")[^"]*(")/, `$1https://drusmanpk.com${card}$2`);
  html = html.replace(/(<meta name="twitter:image" content=")[^"]*(")/, `$1https://drusmanpk.com${card}$2`);
  html = html.replace(/(<meta property="og:image:alt" content=")[^"]*(")/,
    `$1${escAttr(ar ? 'د. عثمان علي لياقت — جراحة التجميل والترميم' : 'Dr. Usman Ali Liaqat, plastic and reconstructive surgeon')}$2`);
  html = html.replace(/("image": ")[^"]*(")/, `$1https://drusmanpk.com${card}$2`);

  html = html.replace(/<meta property="og:locale" content="[^"]*"\/>/,
    `<meta property="og:locale" content="${ar ? 'ar_SA' : 'en_US'}"/>`);
  html = html.replace(/<meta property="og:locale:alternate" content="[^"]*"\/>/,
    `<meta property="og:locale:alternate" content="${ar ? 'en_US' : 'ar_SA'}"/>`);

  // ONE Physician entity across both pages. Two @ids would split his
  // identity into two doctors as far as a knowledge graph is concerned.
  html = html.replace(/"@id": "https:\/\/drusmanpk\.com\/[^"]*#physician"/g,
    '"@id": "https://drusmanpk.com/#physician"');
  html = html.replace(/"publisher": \{ "@id": "https:\/\/drusmanpk\.com\/[^"]*#physician" \}/,
    '"publisher": { "@id": "https://drusmanpk.com/#physician" }');

  // A real link between the two URLs, not a button swapping text in place:
  // crawlers need a route, and hreflang alone is only a hint.
  const toggle = ar
    ? '<a class="lang-toggle lang-link" id="langToggle" href="/en/" hreflang="en" aria-label="Switch to English">\n' +
      '    <span class="lt-opt" data-val="en">EN</span>\n' +
      '    <span class="lt-opt lt-active" data-val="ar">AR</span>\n' +
      '    <span class="lt-indicator"></span>\n  </a>'
    : '<a class="lang-toggle lang-link" id="langToggle" href="/" hreflang="ar" aria-label="التبديل إلى العربية">\n' +
      '    <span class="lt-opt lt-active" data-val="en">EN</span>\n' +
      '    <span class="lt-opt" data-val="ar">AR</span>\n' +
      '    <span class="lt-indicator"></span>\n  </a>';
  html = html.replace(/<(a|button) class="lang-toggle[^"]*" id="langToggle"[\s\S]*?<\/\1>/, toggle);

  return html;
}

function build(lang, outPath) {
  let html = fs.readFileSync(SRC, 'utf8');
  let miss = [];
  if (lang === 'ar') ({ html, miss } = translate(html, I18N.ar));
  html = head(html, lang);
  html = absolutise(html);
  html = html.replace(/^<!DOCTYPE html>\n?/i, '<!DOCTYPE html>\n' + BANNER);

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, html, 'utf8');

  const body = html.replace(/<script[\s\S]*?<\/script>/g, '');
  const arChars = (body.match(/[؀-ۿ]/g) || []).length;
  console.log(`wrote ${path.relative(ROOT, outPath)}  (lang=${lang}, arabic chars: ${arChars})`);
  if (miss.length) console.log('  MISSING keys:', [...new Set(miss)].join(', '));
}

build('ar', path.join(ROOT, 'index.html'));
build('en', path.join(ROOT, 'en', 'index.html'));
