import { createClient } from '../web/lib/chain.js';
import { inspectSite } from '../web/lib/site.js';
import { resolveXLayer } from '../web/lib/resolve.js';

export const EXIT = { ok: 0, problem: 1, changed: 2, error: 3 };

const kb = (n) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(2)} MB`);
const when = (t) => (t ? new Date(t * 1000).toISOString().replace('T', ' ').slice(0, 16) + ' UTC' : '-');

/** Decide the exit code from a report and an optional pinned manifest hash. */
export function exitCodeFor(report, expect) {
  if (expect && report.manifest.toLowerCase() !== expect.toLowerCase()) return EXIT.changed;
  return report.verdict === 'verified' ? EXIT.ok : EXIT.problem;
}

export function formatReport(r, expect) {
  const lines = [];
  lines.push(`${r.name}  (${r.label}, processor "${r.cpuName}")`);
  lines.push(`  container   ${r.container}`);
  lines.push(`  processor   ${r.processor}  circuit #${r.id}`);
  lines.push(`  holder      ${r.holder || '-'}`);
  lines.push(`  activated   ${r.active ? `yes (paid via ${r.paidVia})` : 'no'}`);
  lines.push(`  files       ${r.files}, ${kb(r.bytes)}, last write ${when(r.lastUpdated)}`);
  lines.push(`  checked     ${r.fileCounts.ok} ok, ${r.fileCounts.mismatch} mismatch, ${r.fileCounts.incomplete} incomplete, ${r.fileCounts.noHash} no hash, ${r.fileCounts.unread + r.fileCounts.tooLarge} unread`);
  lines.push(`  on-chain    ${r.pure === null ? 'not scanned' : r.pure ? 'yes, no external references' : 'loads from ' + r.external.join(', ')}`);
  if (r.services.length) lines.push(`  services    ${r.services.join(', ')}`);
  lines.push(`  manifest    ${r.manifest}`);
  if (expect) lines.push(`  pinned      ${expect.toLowerCase() === r.manifest.toLowerCase() ? 'unchanged' : 'CHANGED since ' + expect}`);
  lines.push(`  block       ${parseInt(r.block, 16)} (OKX and dRPC agreed on every read)`);
  lines.push(`  verdict     ${r.verdict.toUpperCase()}`);
  for (const f of r.fileList.filter((f) => f.status !== 'ok')) lines.push(`    ${f.status.padEnd(10)} ${f.path}`);
  return lines.join('\n');
}

export async function check(input, { expect, budget = Infinity, client = createClient(), onFile } = {}) {
  const res = await resolveXLayer(input);
  const block = await client.pinBlock();
  const r = await inspectSite(client, res.ref, block, { budget, onFile });
  return { ...r, cpuName: res.cpuName, kernelStatus: res.status, block, exit: exitCodeFor(r, expect) };
}
