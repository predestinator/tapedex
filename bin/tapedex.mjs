#!/usr/bin/env node
// tapedex check <name|container|processor#id> [--expect <manifest>] [--json] [--budget <bytes>]
// tapedex list [--active] [--q <text>] [--index <url|file>]
import fs from 'node:fs/promises';
import { check, formatReport, EXIT } from '../src/cli.js';

const argv = process.argv.slice(2);
const flag = (k) => argv.includes(k);
const opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const cmd = argv[0];

async function main() {
  if (cmd === 'check' && argv[1]) {
    const r = await check(argv[1], {
      expect: opt('--expect'), budget: Number(opt('--budget', 'Infinity')),
      onFile: flag('--json') ? undefined : (f, d, n) => process.stderr.write(`\r  reading ${d}/${n}`),
    });
    if (!flag('--json')) process.stderr.write('\n');
    console.log(flag('--json') ? JSON.stringify(r, null, 1) : formatReport(r, opt('--expect')));
    return r.exit;
  }
  if (cmd === 'list') {
    const src = opt('--index', 'https://tapedex.surge.sh/data/index.json');
    const idx = src.startsWith('http') ? await (await fetch(src)).json() : JSON.parse(await fs.readFile(src, 'utf8'));
    const q = (opt('--q', '') || '').toLowerCase();
    const rows = idx.sites.filter((s) => (!flag('--active') || s.active) && (!q || `${s.name} ${s.title} ${s.cpuName}`.toLowerCase().includes(q)));
    for (const s of rows) console.log(`${s.name.padEnd(18)} ${(s.active ? 'active' : '-').padEnd(7)} ${s.verdict.padEnd(10)} ${String(s.files).padStart(4)} files  ${s.title || s.cpuName}`);
    console.error(`${rows.length} sites, index block ${idx.block}`);
    return EXIT.ok;
  }
  console.error('usage:\n  tapedex check <1.2.344.tape | 0xcontainer | 0xprocessor#id> [--expect <manifest>] [--json]\n  tapedex list [--active] [--q text]');
  return EXIT.error;
}
main().then((c) => process.exit(c), (e) => { console.error('error:', e.message); process.exit(EXIT.error); });
