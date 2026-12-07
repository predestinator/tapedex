// Inspect one container's website: list files, read them at one pinned block through
// both operators, hash them and compare with SiteRegistry. Runs in Node and in the browser.
import { XLAYER, SEL, call, dec } from './chain.js';
import { formatName, formatShort, hostLabel, gatewayUrl, fileStatus, manifestHash, siteVerdict, pageMeta, servicesOf } from './core.js';
import { sha256Hex } from '../vendor/tapekit-kernel/sha.js';
import { scanSite } from '../vendor/tapekit-kernel/purity.js';

export const RANGE = 96 * 1024;
export const MAX_FILE = 350 * 24_000;

async function pool(items, n, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) { const k = i++; await fn(items[k], k); }
  }));
}

export async function readFile(c, container, p, size, block) {
  if (size <= RANGE) {
    const v = dec(['bytes'], await c.ethCall(XLAYER.registry, call(XLAYER.registry, SEL.read, ['address', 'string'], [container, p]).data, block));
    return v ? v[0] : null;
  }
  const parts = [];
  for (let off = 0; off < size; off += RANGE) {
    const v = dec(['bytes'], await c.ethCall(XLAYER.registry, call(XLAYER.registry, SEL.readRange, ['address', 'string', 'uint256', 'uint256'], [container, p, off, RANGE]).data, block));
    if (!v) return null;
    parts.push(v[0]);
    if (v[0].length < RANGE) break;
  }
  const all = new Uint8Array(parts.reduce((s, b) => s + b.length, 0));
  let o = 0;
  for (const b of parts) { all.set(b, o); o += b.length; }
  return all;
}

/** Paths and fileInfo of a container, plus holder and activation. */
export async function listSite(c, { container, processor, id, cpu }, block) {
  const name = formatName(id, cpu);
  const pc = Number(dec(['uint'], await c.ethCall(XLAYER.registry, call(XLAYER.registry, SEL.pathCount, ['address'], [container]).data, block))?.[0] ?? 0n);
  const paths = [];
  for (let from = 0; from < Math.min(pc, 5000); from += 200) {
    const r = dec(['string[]'], await c.ethCall(XLAYER.registry, call(XLAYER.registry, SEL.pathsRange, ['address', 'uint256', 'uint256'], [container, from, 200]).data, block));
    paths.push(...(r ? r[0] : []));
  }
  const meta = await c.multi([
    call(processor, SEL.ownerOf, ['uint256'], [id]),
    call(XLAYER.binding, SEL.isLive, ['string', 'address'], [name, container]),
    call(XLAYER.binding, SEL.isContainerLive, ['address'], [container]),
    call(XLAYER.registry, SEL.fallbackPath, ['address'], [container]),
    ...paths.map((p) => call(XLAYER.registry, SEL.fileInfo, ['address', 'string'], [container, p])),
  ], block, 60);
  const nameLive = !!dec(['bool'], meta[1])?.[0];
  const containerLive = !!dec(['bool'], meta[2])?.[0];
  const files = paths.map((p, i) => {
    const v = dec(['uint', 'string', 'bytes32', 'uint', 'uint'], meta[4 + i]);
    return v ? { path: p, size: Number(v[0]), type: v[1], sha: v[2], updatedAt: Number(v[3]), chunks: Number(v[4]) } : null;
  }).filter((f) => f && f.chunks > 0);
  return {
    name, short: formatShort(id, cpu), label: `#${id}@2.${cpu}`, cpu, id, processor, container,
    holder: dec(['address'], meta[0])?.[0] ?? null,
    active: nameLive || containerLive, paidVia: nameLive ? 'name' : containerLive ? 'container' : null,
    fallback: dec(['string'], meta[3])?.[0] ?? '', files, paths,
  };
}

/**
 * Full inspection. opts.cache: {key -> status} of versions already verified;
 * opts.budget: max bytes to read; opts.onFile(file, done, total) for progress.
 */
export async function inspectSite(c, ref, block, opts = {}) {
  const { cache = {}, budget = Infinity, onFile, concurrency = 3 } = opts;
  const s = await listSite(c, ref, block);
  const bodies = new Map();
  let bytesRead = 0, done = 0;
  await pool(s.files, concurrency, async (f) => {
    const key = `${s.container}|${f.path}|${f.sha}|${f.size}|${f.updatedAt}`;
    const wantBody = /\.(html?|css)$/i.test(f.path);
    try {
      if (f.size > MAX_FILE) { f.status = 'too-large'; return; }
      if (cache[key] && !wantBody) { f.status = cache[key]; return; }
      if (bytesRead + f.size > budget && !cache[key]) { f.status = 'unread'; return; }
      const bytes = await readFile(c, s.container, f.path, f.size, block);
      if (!bytes) { f.status = 'unread'; return; }
      bytesRead += bytes.length;
      f.actualSha = await sha256Hex(bytes);
      f.actualSize = bytes.length;
      f.status = fileStatus(f, bytes.length, f.actualSha);
      cache[key] = f.status;
      if (f.size <= 1024 * 1024 && /html|css/.test(f.type || '')) bodies.set(f.path, { bytes, contentType: f.type });
    } catch (e) {
      f.status = cache[key] || 'unread';
      f.error = String(e.message || e);
    } finally { done++; onFile && onFile(f, done, s.files.length); }
  });
  let pm = { title: '', description: '', lang: '' };
  const idx = bodies.get('index.html');
  if (idx) { try { pm = pageMeta(new TextDecoder().decode(idx.bytes)); } catch {} }
  const purity = bodies.size ? scanSite(bodies) : { pure: null, external: [] };
  const hosts = new Set();
  for (const e of purity.external) { try { hosts.add(new URL(e.url.startsWith('//') ? 'https:' + e.url : e.url).host); } catch { hosts.add(e.url); } }
  const { verdict, counts } = siteVerdict(s.files);
  const { paths, files, ...rest } = s;
  return {
    ...rest,
    files: files.length, bytes: files.reduce((n, f) => n + f.size, 0),
    lastUpdated: files.reduce((m, f) => Math.max(m, f.updatedAt), 0),
    firstUploaded: files.length ? files.reduce((m, f) => Math.min(m, f.updatedAt), Infinity) : 0,
    hasIndex: paths.includes('index.html'),
    title: pm.title, description: pm.description, lang: pm.lang,
    services: servicesOf(paths),
    pure: purity.pure, external: [...hosts].slice(0, 12),
    verdict, fileCounts: counts,
    manifest: await manifestHash(files),
    gateway: gatewayUrl(ref.id, ref.cpu), host: hostLabel(ref.id, ref.cpu),
    fileList: files, bytesRead,
  };
}
