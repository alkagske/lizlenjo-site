// Downloads the logos for the /survey brand wall into public/survey/logos/ and writes
// src/content/survey/logos.json (brand id -> file). Runs in GitHub Actions (see
// .github/workflows/survey-logos.yml), because the logos come from Wikipedia / Wikimedia
// Commons and the simple-icons package. Brands with no usable logo get a typeset tile instead.
// Logos are used only inside Liz's private, noindex brand-discovery survey.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const require = createRequire(import.meta.url);
const brands = JSON.parse(readFileSync('src/content/survey/brands.json', 'utf8'));
const OUT = 'public/survey/logos';
mkdirSync(OUT, { recursive: true });
const UA = { 'user-agent': 'LizLenjoSiteLogoFetch/1.1 (https://lizlenjo.com; one-off build script)', 'api-user-agent': 'LizLenjoSiteLogoFetch/1.1 (https://lizlenjo.com)' };
// Polite fetch: retries on 429/5xx with back-off, honouring Retry-After.
async function get(url, opts = {}) {
  for (let i = 0; i < 6; i++) {
    const r = await fetch(url, { headers: UA, redirect: 'follow', ...opts });
    if (r.status !== 429 && r.status < 500) return r;
    const wait = Number(r.headers.get('retry-after')) * 1000 || 2000 * 2 ** i;
    console.warn(`  ${r.status} on ${url.slice(0, 90)}; waiting ${wait} ms`);
    await sleep(wait);
  }
  return fetch(url, { headers: UA, redirect: 'follow', ...opts });
}
const API = 'https://en.wikipedia.org/w/api.php';

let si = {};
try {
  const pkg = require('simple-icons');
  for (const v of Object.values(pkg)) if (v && v.slug) si[v.slug] = v;
} catch (e) {
  console.warn('simple-icons not installed', e.message);
}

const GOOD_RASTER = /logo|wordmark|emblem|seal|crest|coat|arms|lockup|brand/i;

async function infoboxFile(title) {
  const u = `${API}?action=query&prop=revisions&rvprop=content&rvsection=0&redirects=1&format=json&titles=${encodeURIComponent(title)}`;
  const r = await get(u);
  if (!r.ok) { console.warn(`  infobox ${title}: HTTP ${r.status}`); return null; }
  const j = await r.json();
  const p = Object.values(j.query?.pages ?? {})[0];
  const w = p?.revisions?.[0]?.['*'] ?? '';
  const re = /\|\s*(logo|image_logo|logo_image|seal|image_seal|wordmark|image)\s*=\s*(?:\[\[)?(?:File:|Image:)?([^|\]\n<{]+?\.(svg|png|jpe?g|gif|webp))/gi;
  let m;
  while ((m = re.exec(w))) {
    const f = m[2].trim();
    if (/\.svg$/i.test(f) || GOOD_RASTER.test(f)) return f;
  }
  return null;
}

async function download(file, id) {
  const isSvg = /\.svg$/i.test(file);
  const base = `https://en.wikipedia.org/wiki/Special:FilePath/${encodeURIComponent(file.replace(/ /g, '_'))}`;
  if (isSvg) {
    const r = await get(base);
    if (r.ok) {
      const t = await r.text();
      if (t.includes('<svg') && t.length < 350_000 && !/<script/i.test(t)) {
        writeFileSync(`${OUT}/${id}.svg`, t);
        return `${id}.svg`;
      }
    }
  }
  const r = await get(`${base}?width=480`);
  const type = r.headers.get('content-type') || '';
  if (!r.ok || !type.startsWith('image/')) { console.warn(`  download ${file}: HTTP ${r.status} ${type}`); return null; }
  const ext = type.includes('png') ? 'png' : type.includes('gif') ? 'gif' : type.includes('webp') ? 'webp' : 'jpg';
  writeFileSync(`${OUT}/${id}.${ext}`, Buffer.from(await r.arrayBuffer()));
  return `${id}.${ext}`;
}

function simpleIcon(slug, id) {
  const icon = si[slug];
  if (!icon) return null;
  const svg = icon.svg.replace('<svg ', `<svg fill="#${icon.hex}" `);
  writeFileSync(`${OUT}/${id}.svg`, svg);
  return `${id}.svg`;
}

const map = existsSync('src/content/survey/logos.json') ? JSON.parse(readFileSync('src/content/survey/logos.json', 'utf8')) : {};
const report = [];
for (const b of brands) {
  if (map[b.id] && existsSync(`public${map[b.id]}`)) { report.push(`KEEP ${b.id}`); continue; }
  let got = null, how = '';
  try {
    const file = b.file || (b.wiki ? await infoboxFile(b.wiki) : null);
    if (file) { got = await download(file, b.id); how = `wiki:${file}`; }
  } catch (e) { how = `error:${e.message}`; }
  if (!got && b.si) { got = simpleIcon(b.si, b.id); how = `simple-icons:${b.si}`; }
  if (got) map[b.id] = `/survey/logos/${got}`;
  report.push(`${got ? 'OK  ' : 'NONE'} ${b.id.padEnd(16)} ${how}`);
  await sleep(1200);
}
writeFileSync('src/content/survey/logos.json', JSON.stringify(map, null, 1) + '\n');
console.log(report.join('\n'));
console.log(`\n${Object.keys(map).length} of ${brands.length} brands have a logo.`);
