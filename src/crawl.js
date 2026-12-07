// Crawl every TapeOut circuit on X Layer, find the containers that hold a website,
// read and hash every file, and write the static index the web app serves.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createClient, XLAYER, SEL, IMPL_SLOT, call, dec } from '../web/lib/chain.js';
import { diffFiles, badgeSvg, rssFeed } from '../web/lib/core.js';
import { inspectSite } from '../web/lib/site.js';

const log = (...a) => console.error(new Date().toISOString().slice(11, 19), ...a);

async function readJson(p, fallback) {
  try { return JSON.parse(await fs.readFile(p, 'utf8')); } catch { return fallback; }
}

/** Every circuit on X Layer with its container, and which containers are opened and hold files. */
export async function scanCircuits(c, block) {
  const cpuCount = Number(dec(['uint'], await c.ethCall(XLAYER.factory, SEL.cpuCount, block))[0]);
  const cpuAddrs = (await c.multi([...Array(cpuCount).keys()].map((i) => call(XLAYER.factory, SEL.cpuAt, ['uint256'], [i])), block)).map((r) => dec(['address'], r)[0]);
  const nextIds = (await c.multi(cpuAddrs.map((a) => call(a, SEL.nextId)), block)).map((r) => Number(dec(['uint'], r)?.[0] ?? 1n));
  const cpuNames = (await c.multi(cpuAddrs.map((a) => call(a, SEL.name)), block)).map((r) => { try { return dec(['string'], r)?.[0] ?? ''; } catch { return ''; } });
  const circuits = [];
  cpuAddrs.forEach((a, cpu) => { for (let id = 1; id < nextIds[cpu]; id++) circuits.push({ cpu, id, processor: a }); });
  const acc = await c.multi(circuits.map((x) => call(XLAYER.opener, SEL.accountOf, ['address', 'uint256'], [x.processor, x.id])), block);
  const opened = await c.multi(circuits.map((x) => call(XLAYER.opener, SEL.isOpened, ['address', 'uint256'], [x.processor, x.id])), block);
  circuits.forEach((x, i) => { x.container = dec(['address'], acc[i])?.[0]; x.opened = !!dec(['bool'], opened[i])?.[0]; });
  const open = circuits.filter((x) => x.opened && x.container);
  const counts = await c.multi(open.map((x) => call(XLAYER.registry, SEL.pathCount, ['address'], [x.container])), block);
  open.forEach((x, i) => { x.pathCount = Number(dec(['uint'], counts[i])?.[0] ?? 0n); });
  return { cpuCount, cpuNames, circuits, open, withSite: open.filter((x) => x.pathCount > 0) };
}

export async function storeCheck(c, block) {
  const stores = {};
  for (const [proxy, allowed] of Object.entries(XLAYER.expectedImpl)) {
    const impl = '0x' + (await c.storageAt(proxy, IMPL_SLOT, block)).slice(-40);
    stores[proxy] = { implementation: impl, pinned: allowed.includes(impl) };
  }
  return stores;
}

export async function crawl({ outDir, baseUrl = '', budgetBytes = Infinity, client = createClient() } = {}) {
  const c = client;
  const block = await c.pinBlock();
  const { timestamp, hash } = await c.blockInfo(block);
  const blockNo = parseInt(block, 16);
  log('pinned block', blockNo, hash);

  const stores = await storeCheck(c, block);
  const scan = await scanCircuits(c, block);
  log('processors', scan.cpuCount, 'circuits', scan.circuits.length, 'opened', scan.open.length, 'with files', scan.withSite.length);

  await fs.mkdir(outDir, { recursive: true });
  const cachePath = path.join(outDir, 'verify-cache.json');
  const cache = await readJson(cachePath, {});
  let bytesRead = 0;
  const sites = [];
  for (const x of scan.withSite) {
    const s = await inspectSite(c, x, block, { cache, budget: budgetBytes - bytesRead });
    s.cpuName = scan.cpuNames[x.cpu];
    bytesRead += s.bytesRead;
    sites.push(s);
    log(s.name, s.files, 'files', s.verdict, s.active ? 'active' : 'inactive', `${(bytesRead / 1e6).toFixed(1)} MB read`);
    await fs.writeFile(cachePath, JSON.stringify(cache));
  }

  // change log per site: compare with the previous snapshot
  for (const d of ['sites', 'badges', 'feeds', 'history']) await fs.mkdir(path.join(outDir, d), { recursive: true });
  const prev = await readJson(path.join(outDir, 'index.json'), { sites: [] });
  const recent = await readJson(path.join(outDir, 'changes.json'), []);
  for (const s of sites) {
    const hp = path.join(outDir, 'history', s.short + '.json');
    const hist = await readJson(hp, []);
    if (!hist.length) {
      hist.unshift({ kind: 'first-seen', block: blockNo, at: timestamp, manifest: s.manifest });
    } else if (hist[0].manifest !== s.manifest) {
      const before = (await readJson(path.join(outDir, 'sites', s.short + '.json'), {})).fileList || [];
      const d = diffFiles(before, s.fileList);
      const entry = { kind: 'changed', block: blockNo, at: timestamp, manifest: s.manifest, from: hist[0].manifest, added: d.added, removed: d.removed, changed: d.changed };
      hist.unshift(entry);
      recent.unshift({ site: s.short, ...entry });
    }
    s.changes = hist.length - 1;
    s.changedAt = hist[0].kind === 'changed' ? hist[0].at : null;
    delete s.bytesRead;
    await fs.writeFile(hp, JSON.stringify(hist, null, 1));
    await fs.writeFile(path.join(outDir, 'sites', s.short + '.json'), JSON.stringify({ ...s, block: blockNo, blockHash: hash, at: timestamp, history: hist }, null, 1));
    await fs.writeFile(path.join(outDir, 'badges', s.short + '.svg'), badgeSvg(s.name, s.verdict, s.active));
    await fs.writeFile(path.join(outDir, 'feeds', s.short + '.xml'), rssFeed(s, hist, baseUrl));
  }
  for (const s of prev.sites) if (!sites.find((x) => x.short === s.short)) recent.unshift({ site: s.short, kind: 'gone', block: blockNo, at: timestamp });
  await fs.writeFile(path.join(outDir, 'changes.json'), JSON.stringify(recent.slice(0, 500), null, 1));

  const index = {
    generatedAt: new Date().toISOString(), chainId: 196, block: blockNo, blockHash: hash, blockTime: timestamp,
    operators: c.rpcs.map((r) => r.operator),
    contracts: { factory: XLAYER.factory, opener: XLAYER.opener, registry: XLAYER.registry, binding: XLAYER.binding, multicall: XLAYER.multicall },
    stores,
    stats: {
      processors: scan.cpuCount, circuits: scan.circuits.length, openedContainers: scan.open.length, sites: sites.length,
      activeSites: sites.filter((s) => s.active).length, verifiedSites: sites.filter((s) => s.verdict === 'verified').length,
      files: sites.reduce((n, s) => n + s.files, 0), bytes: sites.reduce((n, s) => n + s.bytes, 0),
      services: sites.filter((s) => s.services.length).length, bytesReadThisRun: bytesRead, agreedReads: c.stats.agreed,
    },
    sites: sites.map(({ fileList, ...s }) => s).sort((a, b) => (b.active - a.active) || (b.lastUpdated - a.lastUpdated)),
  };
  await fs.writeFile(path.join(outDir, 'index.json'), JSON.stringify(index, null, 1));
  return index;
}
