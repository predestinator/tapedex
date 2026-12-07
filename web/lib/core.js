// Pure helpers shared by the crawler, the CLI and the web app. No I/O here.
import { sha256Hex } from '../vendor/tapekit-kernel/sha.js';

export const formatShort = (id, cpu) => `${id}.2.${cpu}`;
export const formatName = (id, cpu) => `${formatShort(id, cpu)}.tape`;
export const hostLabel = (id, cpu) => `${id}-2-${cpu}`;
// TapeKit's Service Worker gateway opens a site at https://<id>-<area>-<cpu>.tapekit.org/
export const gatewayUrl = (id, cpu) => `https://${hostLabel(id, cpu)}.tapekit.org/`;

const ZERO = '0x' + '0'.repeat(64);

/**
 * Status of one file after reading it:
 *   ok          bytes match the declared size and SHA-256
 *   no-hash     owner declared no hash (all zeros); bytes cannot be checked
 *   incomplete  fewer bytes on chain than declared (upload not finished)
 *   mismatch    full length but the hash differs
 */
export function fileStatus(info, actualLen, actualSha) {
  if (info.sha === ZERO) return 'no-hash';
  if (actualLen !== info.size) return 'incomplete';
  if (actualSha === info.sha) return 'ok';
  // SiteRegistry reports the stored size. If the stored bytes are whole 24,000-byte chunks and the
  // hash is wrong, the owner most likely declared the hash of a bigger file and stopped uploading.
  return actualLen > 0 && actualLen % 24000 === 0 ? 'incomplete' : 'mismatch';
}

/**
 * Manifest hash: one SHA-256 over the sorted "path size sha" lines.
 * It changes whenever any file is added, removed or rewritten, so it works as a lockfile
 * for a whole site: pin it once, compare later.
 */
export async function manifestHash(files) {
  const lines = files.map((f) => `${f.path}\t${f.size}\t${f.sha}`).sort();
  return sha256Hex(new TextEncoder().encode(lines.join('\n')));
}

/** Compare two snapshots of one site's file list. */
export function diffFiles(before = [], after = []) {
  const a = new Map(before.map((f) => [f.path, f]));
  const b = new Map(after.map((f) => [f.path, f]));
  const added = [], removed = [], changed = [];
  for (const [p, f] of b) {
    if (!a.has(p)) added.push(p);
    else if (a.get(p).sha !== f.sha || a.get(p).size !== f.size) changed.push(p);
  }
  for (const p of a.keys()) if (!b.has(p)) removed.push(p);
  return { added: added.sort(), removed: removed.sort(), changed: changed.sort(), any: added.length + removed.length + changed.length > 0 };
}

/** Site-level verdict from per-file statuses. */
export function siteVerdict(files) {
  const n = (s) => files.filter((f) => f.status === s).length;
  const counts = { ok: n('ok'), noHash: n('no-hash'), incomplete: n('incomplete'), mismatch: n('mismatch'), unread: n('unread'), tooLarge: n('too-large') };
  let verdict = 'verified';
  if (counts.mismatch) verdict = 'mismatch';
  else if (counts.incomplete) verdict = 'incomplete';
  else if (counts.noHash) verdict = 'unhashed';
  else if (counts.unread || counts.tooLarge) verdict = 'partial';
  return { verdict, counts };
}

const decodeEntities = (s) => s.replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (m, e) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: ' ' }[e]));
const clean = (s, max) => decodeEntities(String(s || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()).slice(0, max);

/** Title, description and language from index.html. */
export function pageMeta(html) {
  const t = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const metaContent = (re) => {
    for (const m of html.matchAll(/<meta\b[^>]*>/gi)) if (re.test(m[0])) {
      const c = /content\s*=\s*("([^"]*)"|'([^']*)')/i.exec(m[0]);
      if (c) return c[2] ?? c[3];
    }
    return '';
  };
  const lang = /<html[^>]*\blang\s*=\s*["']?([a-zA-Z-]+)/i.exec(html);
  return {
    title: clean(t ? t[1] : '', 120) || clean(metaContent(/property\s*=\s*["']og:title/i), 120),
    description: clean(metaContent(/name\s*=\s*["']description/i) || metaContent(/property\s*=\s*["']og:description/i), 300),
    lang: lang ? lang[1].toLowerCase() : '',
  };
}

/** Which TapeOut service manifests the site publishes (TAP-11 TapeAPI, TapeRelay). */
export function servicesOf(paths) {
  const s = [];
  if (paths.includes('.well-known/tapeapi.json')) s.push('tapeapi');
  if (paths.includes('.well-known/taperelay.json')) s.push('taperelay');
  return s;
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const BADGE_COLORS = { verified: '#1f9d55', unhashed: '#b7791f', partial: '#3182ce', incomplete: '#c05621', mismatch: '#c53030' };
const BADGE_TEXT = { verified: 'verified', unhashed: 'no hash', partial: 'partly checked', incomplete: 'upload unfinished', mismatch: 'MISMATCH' };

/** Small shields-style SVG badge for a site. */
export function badgeSvg(name, verdict, active) {
  const left = 'tapedex';
  const right = `${name} · ${BADGE_TEXT[verdict] || verdict}${active ? '' : ' · not activated'}`;
  const lw = 8 + left.length * 6.6, rw = 10 + right.length * 6.3;
  const W = Math.round(lw + rw);
  const color = BADGE_COLORS[verdict] || '#718096';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="20" role="img" aria-label="${esc(left)}: ${esc(right)}">
<title>${esc(left)}: ${esc(right)}</title>
<rect width="${Math.round(lw)}" height="20" fill="#2d3748"/><rect x="${Math.round(lw)}" width="${Math.round(rw)}" height="20" fill="${color}"/>
<g fill="#fff" font-family="Verdana,DejaVu Sans,sans-serif" font-size="11">
<text x="${Math.round(lw / 2)}" y="14" text-anchor="middle">${esc(left)}</text>
<text x="${Math.round(lw + rw / 2)}" y="14" text-anchor="middle">${esc(right)}</text></g></svg>`;
}

/** RSS 2.0 feed of a site's change log (newest first). */
export function rssFeed(site, changes, baseUrl) {
  const items = changes.slice(0, 50).map((c) => {
    const parts = [];
    if (c.added?.length) parts.push(`added ${c.added.join(', ')}`);
    if (c.changed?.length) parts.push(`changed ${c.changed.join(', ')}`);
    if (c.removed?.length) parts.push(`removed ${c.removed.join(', ')}`);
    const title = c.kind === 'first-seen' ? `${site.name} indexed (${site.files} files)` : `${site.name}: ${parts.join('; ')}`;
    return `<item><title>${esc(title)}</title><link>${esc(baseUrl)}/#/site/${esc(site.short)}</link><guid isPermaLink="false">${esc(site.short)}-${esc(c.manifest)}</guid><pubDate>${new Date(c.at * 1000).toUTCString()}</pubDate><description>${esc(`block ${c.block}, manifest ${c.manifest}`)}</description></item>`;
  }).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel><title>${esc(site.name)} changes · TapeDex</title><link>${esc(baseUrl)}/#/site/${esc(site.short)}</link><description>File changes of the on-chain website ${esc(site.name)} on X Layer</description>
${items}
</channel></rss>`;
}
