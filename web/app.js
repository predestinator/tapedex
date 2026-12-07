import { createClient } from './lib/chain.js';
import { inspectSite } from './lib/site.js';
import { resolveXLayer } from './lib/resolve.js';
import { diffFiles } from './lib/core.js';

const $app = document.getElementById('app');
const BASE = location.origin + location.pathname.replace(/index\.html$/, '').replace(/\/$/, '');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const kb = (n) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(1)} MB`);
const ago = (t) => {
  if (!t) return '-';
  const s = Date.now() / 1000 - t;
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
};
const utc = (t) => (t ? new Date(t * 1000).toISOString().replace('T', ' ').slice(0, 16) + ' UTC' : '-');
const short = (a) => (a ? a.slice(0, 6) + '…' + a.slice(-4) : '-');
const explorer = (a) => `https://www.oklink.com/xlayer/address/${a}`;

const VERDICT = { verified: ['verified', 'g'], unhashed: ['no hash declared', 'a'], partial: ['partly checked', 'b'], incomplete: ['upload unfinished', 'a'], mismatch: ['hash mismatch', 'r'] };
const vpill = (v) => `<span class="pill ${VERDICT[v]?.[1] || ''}">${esc(VERDICT[v]?.[0] || v)}</span>`;

let INDEX;
async function index() {
  if (!INDEX) INDEX = await (await fetch('data/index.json', { cache: 'no-cache' })).json();
  document.getElementById('foot-block').textContent = `Index: block ${INDEX.block.toLocaleString()} · ${utc(INDEX.blockTime)}`;
  return INDEX;
}

function nav(route) {
  document.querySelectorAll('nav a').forEach((a) => a.classList.toggle('on', a.getAttribute('href') === '#/' + route));
}

// ---------------------------------------------------------------- directory
async function directory() {
  nav('');
  const idx = await index();
  const st = idx.stats;
  const q0 = new URLSearchParams(location.hash.split('?')[1] || '');
  $app.innerHTML = `
    <h1>The directory of on-chain websites on X Layer</h1>
    <p class="lead">Every TapeOut circuit container on X Layer that holds a website, found by reading the chain itself. Each file is hashed and compared with its SHA-256 in SiteRegistry, through OKX and dRPC nodes at one pinned block.</p>
    <div class="stats">
      <div class="stat"><b>${st.sites}</b><span>websites</span></div>
      <div class="stat"><b>${st.activeSites}</b><span>activated names</span></div>
      <div class="stat"><b>${st.verifiedSites}</b><span>fully verified</span></div>
      <div class="stat"><b>${st.services}</b><span>publish services</span></div>
      <div class="stat"><b>${st.files.toLocaleString()}</b><span>files · ${kb(st.bytes)}</span></div>
      <div class="stat"><b>${st.circuits.toLocaleString()}</b><span>circuits · ${st.processors} processors</span></div>
    </div>
    <div class="bar">
      <input type="search" id="q" placeholder="Search title, name, processor, container…" value="${esc(q0.get('q') || '')}">
      <select id="sort"><option value="updated">Recently updated</option><option value="size">Largest</option><option value="files">Most files</option><option value="name">Name</option></select>
      <label class="chk"><input type="checkbox" id="active" checked> Activated only</label>
      <label class="chk"><input type="checkbox" id="verified"> Verified only</label>
      <label class="chk"><input type="checkbox" id="services"> Has services</label>
      <label class="chk"><input type="checkbox" id="pure"> 100% on-chain</label>
    </div>
    <p class="muted" id="count"></p>
    <div class="grid" id="grid"></div>`;
  const draw = () => {
    const q = document.getElementById('q').value.trim().toLowerCase();
    const f = (id) => document.getElementById(id).checked;
    let rows = idx.sites.filter((s) => (!f('active') || s.active) && (!f('verified') || s.verdict === 'verified') && (!f('services') || s.services.length) && (!f('pure') || s.pure === true)
      && (!q || `${s.name} ${s.short} ${s.label} ${s.title} ${s.description} ${s.cpuName} ${s.container} ${s.holder}`.toLowerCase().includes(q)));
    const sort = document.getElementById('sort').value;
    rows = rows.sort(sort === 'size' ? (a, b) => b.bytes - a.bytes : sort === 'files' ? (a, b) => b.files - a.files : sort === 'name' ? (a, b) => a.cpu - b.cpu || a.id - b.id : (a, b) => b.lastUpdated - a.lastUpdated);
    document.getElementById('count').textContent = `${rows.length} of ${idx.sites.length} sites`;
    document.getElementById('grid').innerHTML = rows.map(card).join('') || '<p class="muted">Nothing matches.</p>';
  };
  ['q', 'sort', 'active', 'verified', 'services', 'pure'].forEach((id) => document.getElementById(id).addEventListener('input', draw));
  draw();
}

function card(s) {
  const title = s.title || s.cpuName || s.name;
  return `<div class="card">
    <a class="t" href="#/site/${esc(s.short)}">${esc(title)}</a>
    <div class="mono muted">${esc(s.name)} · ${esc(s.cpuName)}</div>
    ${s.description ? `<div class="d">${esc(s.description)}</div>` : ''}
    <div class="row">
      ${s.active ? '<span class="pill g">activated</span>' : '<span class="pill">not activated</span>'}
      ${vpill(s.verdict)}
      ${s.pure === true ? '<span class="pill g">100% on-chain</span>' : s.pure === false ? `<span class="pill a" title="${esc(s.external.join(', '))}">loads ${s.external.length} external host${s.external.length === 1 ? '' : 's'}</span>` : ''}
      ${s.services.map((x) => `<span class="pill b">${esc(x)}</span>`).join('')}
      ${s.changes ? `<span class="pill b">${s.changes} change${s.changes > 1 ? 's' : ''} seen</span>` : ''}
    </div>
    <div class="meta"><span>${s.files} files · ${kb(s.bytes)}</span><span title="${utc(s.lastUpdated)}">updated ${ago(s.lastUpdated)}</span></div>
    <div class="links"><a href="#/site/${esc(s.short)}">Report</a>${s.active && s.hasIndex ? `<a href="${esc(s.gateway)}" target="_blank" rel="noopener">Open site ↗</a>` : ''}</div>
  </div>`;
}

// ---------------------------------------------------------------- site report
async function sitePage(shortName) {
  nav('');
  const idx = await index();
  let s;
  try { s = await (await fetch(`data/sites/${encodeURIComponent(shortName)}.json`, { cache: 'no-cache' })).json(); } catch { s = null; }
  if (!s) { $app.innerHTML = `<p>No indexed site called ${esc(shortName)}. <a href="#/check/${esc(shortName)}">Check it live</a>.</p>`; return; }
  const badgeUrl = `${BASE}/data/badges/${s.short}.svg`;
  const pageUrl = `${BASE}/#/site/${s.short}`;
  $app.innerHTML = `
    <p class="muted"><a href="#/">Directory</a> / ${esc(s.name)}</p>
    <h1>${esc(s.title || s.cpuName || s.name)}</h1>
    <p class="lead mono">${esc(s.name)} · tape://${esc(s.name)}/</p>
    <div class="row" style="margin-bottom:16px">
      <span class="verdict ${esc(s.verdict)}">${esc(VERDICT[s.verdict]?.[0] || s.verdict)}</span>
      ${s.active ? '<span class="pill g">activated</span>' : '<span class="pill">not activated: official TapeOut shells will not display it</span>'}
      ${s.pure === true ? '<span class="pill g">100% on-chain</span>' : s.pure === false ? '<span class="pill a">loads off-chain resources</span>' : ''}
      ${s.services.map((x) => `<span class="pill b">${esc(x)}</span>`).join('')}
    </div>
    ${s.description ? `<p>${esc(s.description)}</p>` : ''}
    <div class="links" style="margin:10px 0 18px">
      ${s.hasIndex ? `<a href="${esc(s.gateway)}" target="_blank" rel="noopener">Open via TapeKit gateway ↗</a>` : ''}
      <a href="#/check/${esc(s.short)}">Re-check live in this browser</a>
      <a href="data/sites/${esc(s.short)}.json" target="_blank">JSON</a>
      <a href="data/feeds/${esc(s.short)}.xml" target="_blank">RSS feed of changes</a>
    </div>
    <div class="kv">
      <div>Container</div><div class="mono"><a href="${explorer(s.container)}" target="_blank" rel="noopener">${esc(s.container)}</a></div>
      <div>Processor</div><div class="mono"><a href="${explorer(s.processor)}" target="_blank" rel="noopener">${esc(s.processor)}</a> · "${esc(s.cpuName)}" · processor #${s.cpu}, circuit #${s.id}</div>
      <div>Holder</div><div class="mono">${s.holder ? `<a href="${explorer(s.holder)}" target="_blank" rel="noopener">${esc(s.holder)}</a>` : '-'}</div>
      <div>Activation</div><div>${s.active ? `paid (via ${esc(s.paidVia)})` : 'not paid'}</div>
      <div>Files</div><div>${s.files} files, ${kb(s.bytes)} · ${s.fileCounts.ok} ok, ${s.fileCounts.mismatch} mismatch, ${s.fileCounts.incomplete} incomplete, ${s.fileCounts.noHash} without hash${s.fileCounts.unread ? `, ${s.fileCounts.unread} not read yet` : ''}</div>
      <div>Off-chain hosts</div><div>${s.pure === null ? 'not scanned' : s.external.length ? esc(s.external.join(', ')) : 'none found in HTML/CSS'}</div>
      <div>First / last write</div><div>${utc(s.firstUploaded)} / ${utc(s.lastUpdated)}</div>
      <div>Manifest hash</div><div class="mono">${esc(s.manifest)}</div>
      <div>Snapshot</div><div>block ${s.block.toLocaleString()} · ${utc(s.at)} · OKX and dRPC agreed</div>
    </div>
    <div class="two">
      <div>
        <h2>Badge</h2>
        <p><img alt="TapeDex badge" src="data/badges/${esc(s.short)}.svg"></p>
        <pre>&lt;a href="${esc(pageUrl)}"&gt;&lt;img src="${esc(badgeUrl)}" alt="TapeDex: ${esc(s.name)}"&gt;&lt;/a&gt;</pre>
        <pre>[![TapeDex](${esc(badgeUrl)})](${esc(pageUrl)})</pre>
      </div>
      <div>
        <h2>Pin this version</h2>
        <p class="muted">Fail a build, or stop an agent, if the site changes after you reviewed it:</p>
        <pre>tapedex check ${esc(s.name)} \\\n  --expect ${esc(s.manifest)}</pre>
        <p class="muted">Exit 0 = same files and all verified, 1 = a file failed its check, 2 = the site changed.</p>
      </div>
    </div>
    <h2>Change history</h2>
    <ul class="feed">${(s.history || []).map((h) => `<li>${utc(h.at)} · block ${h.block.toLocaleString()} · ${h.kind === 'first-seen' ? 'first indexed' : `${h.added.length} added, ${h.changed.length} changed, ${h.removed.length} removed`} <span class="mono muted">${esc(h.manifest.slice(0, 18))}…</span></li>`).join('')}</ul>
    <h2>Files</h2>
    <table><thead><tr><th>Path</th><th>Type</th><th class="num">Size</th><th>Last write</th><th>On-chain SHA-256</th><th>Check</th></tr></thead>
    <tbody>${s.fileList.sort((a, b) => a.path.localeCompare(b.path)).map((f) => `<tr><td class="mono">${esc(f.path)}</td><td class="muted">${esc(f.type)}</td><td class="num">${kb(f.size)}</td><td class="muted">${utc(f.updatedAt)}</td><td class="mono muted" title="${esc(f.sha)}">${esc(f.sha.slice(0, 14))}…</td><td>${statusPill(f.status)}</td></tr>`).join('')}</tbody></table>`;
}

const statusPill = (st) => ({ ok: '<span class="pill g">ok</span>', 'no-hash': '<span class="pill a">no hash</span>', incomplete: '<span class="pill a">incomplete</span>', mismatch: '<span class="pill r">mismatch</span>', unread: '<span class="pill">not read</span>', 'too-large': '<span class="pill">too large</span>' }[st] || esc(st));

// ---------------------------------------------------------------- live check
async function checkPage(input) {
  nav('check');
  await index();
  $app.innerHTML = `
    <h1>Check a site live</h1>
    <p class="lead">Paste any tape name, container address or processor#ID. Your browser resolves it with the TapeKit kernel, reads every file from X Layer through OKX and dRPC, and hashes it locally. Nothing goes through our server.</p>
    <form class="bar" id="f"><input type="text" id="in" placeholder="1.2.344.tape · #1@2.344 · 0xcontainer · 0xprocessor#1" value="${esc(input || '')}"><button class="primary" id="go">Check</button></form>
    <div id="out"></div>`;
  document.getElementById('f').addEventListener('submit', (e) => { e.preventDefault(); location.hash = '#/check/' + encodeURIComponent(document.getElementById('in').value.trim()); });
  if (input) runCheck(input);
}

async function runCheck(input) {
  const out = document.getElementById('out');
  const btn = document.getElementById('go');
  btn.disabled = true;
  out.innerHTML = `<p class="muted" id="phase">Resolving ${esc(input)} on X Layer…</p><div class="progress"><i id="bar"></i></div><div id="res"></div>`;
  try {
    const res = await resolveXLayer(input);
    const client = createClient();
    const block = await client.pinBlock();
    document.getElementById('phase').textContent = `${res.name}: container ${res.ref.container}. Reading files at block ${parseInt(block, 16).toLocaleString()}…`;
    const r = await inspectSite(client, res.ref, block, {
      concurrency: 4,
      onFile: (f, d, n) => { document.getElementById('bar').style.width = `${(100 * d) / n}%`; document.getElementById('phase').textContent = `Reading and hashing ${d}/${n}: ${f.path}`; },
    });
    const idx = await index();
    const snap = idx.sites.find((s) => s.short === r.short);
    let prev = null;
    if (snap) { try { prev = await (await fetch(`data/sites/${encodeURIComponent(r.short)}.json`)).json(); } catch {} }
    const d = prev ? diffFiles(prev.fileList, r.fileList) : null;
    document.getElementById('bar').style.width = '100%';
    document.getElementById('phase').textContent = `Done. ${client.stats.agreed} reads, each answered identically by OKX and dRPC.`;
    document.getElementById('res').innerHTML = `
      <div class="row" style="margin:8px 0 14px"><span class="verdict ${esc(r.verdict)}">${esc(VERDICT[r.verdict]?.[0] || r.verdict)}</span>
      ${r.active ? '<span class="pill g">activated</span>' : '<span class="pill">not activated</span>'}
      ${r.pure === true ? '<span class="pill g">100% on-chain</span>' : r.pure === false ? `<span class="pill a">loads ${esc(r.external.join(', '))}</span>` : ''}</div>
      ${snap ? (d.any ? `<div class="notice warn">Changed since the TapeDex snapshot of ${utc(prev.at)}: ${d.added.length} added, ${d.changed.length} changed, ${d.removed.length} removed${[...d.added, ...d.changed, ...d.removed].length ? ` (${esc([...d.changed, ...d.added, ...d.removed].slice(0, 8).join(', '))})` : ''}.</div>` : `<div class="notice">Same files as the TapeDex snapshot of ${utc(prev.at)} (manifest ${esc(r.manifest.slice(0, 18))}…).</div>`) : '<div class="notice warn">Not in the TapeDex index yet. It will appear after the next crawl.</div>'}
      <div class="kv">
        <div>Name</div><div class="mono">${esc(r.name)} (${esc(r.label)})</div>
        <div>Container</div><div class="mono">${esc(r.container)}</div>
        <div>Processor</div><div class="mono">${esc(r.processor)} · "${esc(res.cpuName)}"</div>
        <div>Holder</div><div class="mono">${esc(r.holder || '-')}</div>
        <div>Files</div><div>${r.files} files, ${kb(r.bytes)} · ${r.fileCounts.ok} ok, ${r.fileCounts.mismatch} mismatch, ${r.fileCounts.incomplete} incomplete, ${r.fileCounts.noHash} without hash, ${r.fileCounts.unread} unread</div>
        <div>Manifest hash</div><div class="mono">${esc(r.manifest)}</div>
        <div>Block</div><div>${parseInt(block, 16).toLocaleString()}</div>
      </div>
      ${snap ? `<p class="links" style="margin-top:12px"><a href="#/site/${esc(r.short)}">Full report and badge</a></p>` : ''}
      <h2>Files</h2>
      <table><thead><tr><th>Path</th><th class="num">Size</th><th>On-chain SHA-256</th><th>SHA-256 of bytes read</th><th>Check</th></tr></thead><tbody>
      ${r.fileList.sort((a, b) => a.path.localeCompare(b.path)).map((f) => `<tr><td class="mono">${esc(f.path)}</td><td class="num">${kb(f.size)}</td><td class="mono muted">${esc(f.sha.slice(0, 14))}…</td><td class="mono muted">${f.actualSha ? esc(f.actualSha.slice(0, 14)) + '…' : '-'}</td><td>${statusPill(f.status)}</td></tr>`).join('')}
      </tbody></table>`;
  } catch (e) {
    document.getElementById('phase').innerHTML = `<div class="notice bad">${esc(e.message || e)}</div>`;
  } finally { btn.disabled = false; }
}

// ---------------------------------------------------------------- changes
async function changesPage() {
  nav('changes');
  const idx = await index();
  let ch = [];
  try { ch = await (await fetch('data/changes.json', { cache: 'no-cache' })).json(); } catch {}
  const recent = [...idx.sites].sort((a, b) => b.lastUpdated - a.lastUpdated).slice(0, 25);
  $app.innerHTML = `
    <h1>Changes</h1>
    <p class="lead">On-chain sites can be rewritten by their holder at any time. TapeDex compares each crawl with the last one and records which files were added, changed or removed. Every site also has its own RSS feed.</p>
    <h2>Seen between crawls</h2>
    ${ch.length ? `<ul class="feed">${ch.slice(0, 100).map((c) => `<li>${utc(c.at)} · <a href="#/site/${esc(c.site)}">${esc(c.site)}.tape</a> · ${c.kind === 'gone' ? 'removed all files' : `${c.added.length} added, ${c.changed.length} changed, ${c.removed.length} removed <span class="mono muted">${esc([...c.changed, ...c.added, ...c.removed].slice(0, 6).join(', '))}</span>`}</li>`).join('')}</ul>` : '<p class="muted">No changes between crawls yet.</p>'}
    <h2>Latest file writes on chain</h2>
    <table><thead><tr><th>Site</th><th>Title</th><th>Last write</th><th class="num">Files</th></tr></thead><tbody>
    ${recent.map((s) => `<tr><td class="mono"><a href="#/site/${esc(s.short)}">${esc(s.name)}</a></td><td>${esc(s.title || s.cpuName)}</td><td title="${utc(s.lastUpdated)}">${ago(s.lastUpdated)}</td><td class="num">${s.files}</td></tr>`).join('')}
    </tbody></table>`;
}

// ---------------------------------------------------------------- developers
async function devPage() {
  nav('developers');
  const idx = await index();
  const c = idx.contracts;
  $app.innerHTML = `
    <h1>Developers</h1>
    <p class="lead">Everything TapeDex shows is static JSON you can fetch. The repo also ships a zero-dependency Node CLI (<span class="mono">bin/tapedex.mjs</span>) for scripts, CI and agents.</p>
    <h2>Static API</h2>
    <table><tbody>
      <tr><td class="mono">GET /data/index.json</td><td>All sites with verdict, activation, services, manifest hash</td></tr>
      <tr><td class="mono">GET /data/sites/&lt;id.2.cpu&gt;.json</td><td>One site: every file with size, type, on-chain SHA-256, check result, history</td></tr>
      <tr><td class="mono">GET /data/badges/&lt;id.2.cpu&gt;.svg</td><td>Embeddable badge</td></tr>
      <tr><td class="mono">GET /data/feeds/&lt;id.2.cpu&gt;.xml</td><td>RSS feed of file changes</td></tr>
      <tr><td class="mono">GET /data/changes.json</td><td>All changes seen between crawls</td></tr>
    </tbody></table>
    <h2>CLI</h2>
    <pre>tapedex check 1.2.344.tape                   # resolve, read every file, verify
tapedex check 0xcontainer --json             # machine-readable report
tapedex check 1.2.344.tape --expect 0x…      # exit 2 if the site changed
tapedex list --active --q market             # search the directory</pre>
    <h2>How a check works</h2>
    <ol>
      <li>The TapeKit kernel resolves the input: factory.cpuAt → opener.accountOf → ownerOf → isOpened → DomainBinding.isLive / isContainerLive.</li>
      <li>One block is pinned (lowest head of the two operators, minus 2).</li>
      <li>SiteRegistry.pathsRange and fileInfo list the files; read / readRange fetch the bytes in 96 KB segments.</li>
      <li>Every call goes to OKX and dRPC. The answer is used only if both are byte-identical. No majority vote.</li>
      <li>The bytes are hashed with SHA-256 locally and compared with the on-chain hash and size.</li>
      <li>The proxy implementations of SiteRegistry and DomainBinding are compared with TapeKit's audited list (ERC-1967 slot).</li>
    </ol>
    <h2>Contracts read (X Layer, chain 196)</h2>
    <table><tbody>
      <tr><td>TapeOut processor factory</td><td class="mono">${esc(c.factory)}</td></tr>
      <tr><td>Container opener (ERC-6551)</td><td class="mono">${esc(c.opener)}</td></tr>
      <tr><td>SiteRegistry (proxy)</td><td class="mono">${esc(c.registry)} → impl ${esc(idx.stores[c.registry]?.implementation)} ${idx.stores[c.registry]?.pinned ? '(pinned)' : '(NOT PINNED)'}</td></tr>
      <tr><td>DomainBinding (proxy)</td><td class="mono">${esc(c.binding)} → impl ${esc(idx.stores[c.binding]?.implementation)} ${idx.stores[c.binding]?.pinned ? '(pinned)' : '(NOT PINNED)'}</td></tr>
      <tr><td>Multicall3 (batching only)</td><td class="mono">${esc(c.multicall)}</td></tr>
    </tbody></table>`;
}

// ---------------------------------------------------------------- router
async function route() {
  const h = decodeURIComponent(location.hash.replace(/^#\/?/, '').split('?')[0]);
  window.scrollTo(0, 0);
  try {
    if (h.startsWith('site/')) return await sitePage(h.slice(5));
    if (h === 'check' || h.startsWith('check/')) return await checkPage(h.slice(6));
    if (h === 'changes') return await changesPage();
    if (h === 'developers') return await devPage();
    return await directory();
  } catch (e) { $app.innerHTML = `<div class="notice bad">${esc(e.message || e)}</div>`; }
}
window.addEventListener('hashchange', route);
route();
