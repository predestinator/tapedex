// Read-only X Layer client. Every read goes to two independent operators
// (OKX and dRPC) at one pinned block; the answer is used only if both match.
import { encodeCall, decodeResult, hexToBytes, bytesToHex } from '../vendor/tapekit-kernel/abi.js';

export const XLAYER = Object.freeze({
  chainId: 196,
  // TapeOut on X Layer (same addresses as TapeKit kernel config.js, L2_CONTRACTS)
  factory: '0x1f09daefa827f02cbb40967cc91b259763760761',
  opener: '0x536add8f30f03b69f6fbf29d425a816a0dc50106',
  registry: '0xd6efb7adcc9c83dc4924ad56f6a8e4e969b9adb6',
  binding: '0x68809fd2fb343aa57d0aeb7f33defe477c9666f9',
  expectedImpl: {
    '0xd6efb7adcc9c83dc4924ad56f6a8e4e969b9adb6': ['0xa85c4143d1d4a77f54b8e4ecc9e6d1418afea45f'],
    '0x68809fd2fb343aa57d0aeb7f33defe477c9666f9': ['0x5ebf29b80789e548907c707530c3c7607c4347df'],
  },
  multicall: '0xca11bde05977b3631167028862be2a173976ca11',
  // one URL per operator; OKX's two domains and thirdweb count as one operator
  rpcs: [
    { url: 'https://rpc.xlayer.tech', operator: 'okx' },
    { url: 'https://xlayer.drpc.org', operator: 'drpc' },
  ],
});

export const IMPL_SLOT = '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';

export const SEL = {
  cpuCount: '0xa94da8a7', cpuAt: '0x4bc7cbbd', name: '0x06fdde03', nextId: '0x61b8ce8c',
  accountOf: '0x0c1905e5', isOpened: '0x8b508494', ownerOf: '0x6352211e',
  pathCount: '0xb554782b', pathsRange: '0xb056072c', fileInfo: '0x6c609107', read: '0xccaa7afb', readRange: '0x15a4cae2',
  fallbackPath: '0xa76c7713', isLive: '0xd6b062cd', isContainerLive: '0xdcca979e',
  aggregate3: '0x82ad56cb',
};

export class QuorumError extends Error {}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function post(url, body, fetchImpl, tries = 4, backoff = 400) {
  let last;
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetchImpl(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      if (r.status === 429 || r.status >= 500) throw new Error(`${url} HTTP ${r.status}`);
      const j = await r.json();
      if (j.error && /rate|limit|too many|timeout/i.test(j.error.message || '')) throw new Error(`${url}: ${j.error.message}`);
      return j;
    } catch (e) { last = e; if (i < tries - 1) await sleep(backoff * (i + 1) ** 2); }
  }
  throw last;
}

export function createClient({ rpcs = XLAYER.rpcs, fetchImpl = globalThis.fetch.bind(globalThis), quorum = 2, tries = 4, backoff = 400 } = {}) {
  if (new Set(rpcs.map((r) => r.operator)).size < quorum) throw new Error('need nodes from at least ' + quorum + ' operators');
  let id = 0;
  const stats = { requests: 0, agreed: 0 };

  // Ask every node, require byte-identical answers from >= quorum operators, never majority-vote.
  async function agree(method, params, pick = (r) => r) {
    const results = await Promise.allSettled(rpcs.map((r) => post(r.url, { jsonrpc: '2.0', id: ++id, method, params }, fetchImpl, tries, backoff)));
    stats.requests += rpcs.length;
    const answers = [];
    results.forEach((res, i) => {
      if (res.status !== 'fulfilled') return;
      const j = res.value;
      answers.push({ op: rpcs[i].operator, key: JSON.stringify(j.error ? { error: j.error.message } : { result: pick(j.result) }), j });
    });
    const ops = new Set(answers.map((a) => a.op));
    if (ops.size < quorum) throw new QuorumError(`${method}: only ${ops.size} operator(s) answered`);
    if (new Set(answers.map((a) => a.key)).size > 1) throw new QuorumError(`${method}: operators disagree`);
    stats.agreed++;
    return answers[0].j;
  }

  async function pinBlock() {
    const heads = await Promise.all(rpcs.map(async (r) => BigInt((await post(r.url, { jsonrpc: '2.0', id: ++id, method: 'eth_blockNumber', params: [] }, fetchImpl)).result)));
    const min = heads.reduce((a, b) => (a < b ? a : b));
    return '0x' + (min - 2n).toString(16);
  }

  async function ethCall(to, data, block) {
    const j = await agree('eth_call', [{ to, data }, block]);
    return j.error ? { ok: false, error: j.error.message } : { ok: true, data: j.result };
  }

  async function storageAt(addr, slot, block) {
    const j = await agree('eth_getStorageAt', [addr, slot, block]);
    return j.result;
  }

  async function blockInfo(block) {
    const j = await agree('eth_getBlockByNumber', [block, false], (b) => b && [b.number, b.hash, b.timestamp]);
    return { number: Number(BigInt(j.result.number)), timestamp: Number(BigInt(j.result.timestamp)), hash: j.result.hash };
  }

  // Multicall3.aggregate3 with allowFailure = true. calls: [{to, data}] -> [{ok, data}]
  async function multi(calls, block, chunk = 120) {
    const out = [];
    for (let i = 0; i < calls.length; i += chunk) {
      const part = calls.slice(i, i + chunk);
      const r = await ethCall(XLAYER.multicall, encodeAggregate3(part), block);
      if (!r.ok) throw new Error('multicall failed: ' + r.error);
      out.push(...decodeAggregate3(r.data));
    }
    return out;
  }

  return { agree, pinBlock, ethCall, storageAt, blockInfo, multi, stats, rpcs };
}

// ---- ABI helpers for aggregate3((address,bool,bytes)[]) -> (bool,bytes)[]
const w = (n) => BigInt(n).toString(16).padStart(64, '0');
export function encodeAggregate3(calls) {
  const n = calls.length;
  let heads = '', tails = '';
  const elems = calls.map((c) => {
    const d = c.data.slice(2);
    const len = d.length / 2;
    return w(c.to) + w(1) + w(96) + w(len) + d.padEnd(Math.ceil(len / 32) * 64, '0');
  });
  let off = n * 32;
  for (const e of elems) { heads += w(off); tails += e; off += e.length / 2; }
  return SEL.aggregate3 + w(32) + w(n) + heads + tails;
}

export function decodeAggregate3(hex) {
  const b = hexToBytes(hex);
  const u = (o) => { let v = 0n; for (let i = 0; i < 32; i++) v = (v << 8n) | BigInt(b[o + i]); return Number(v); };
  const arr = u(0);
  const n = u(arr);
  const base = arr + 32;
  const out = [];
  for (let i = 0; i < n; i++) {
    const e = base + u(base + i * 32);
    const ok = u(e) === 1;
    const p = e + u(e + 32);
    const len = u(p);
    out.push({ ok, data: bytesToHex(b.slice(p + 32, p + 32 + len)) });
  }
  return out;
}

export const call = (to, sel, types = [], values = []) => ({ to, data: encodeCall(sel, types, values) });
export const dec = (types, r) => (r && r.ok && r.data && r.data.length > 2 ? decodeResult(types, r.data) : null);
