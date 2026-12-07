import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { SEL, decodeAggregate3 } from '../web/lib/chain.js';
import { inspectSite } from '../web/lib/site.js';
import { decodeResult } from '../web/vendor/tapekit-kernel/abi.js';
import { enc, sel } from './helpers.mjs';

const sha = (b) => '0x' + createHash('sha256').update(b).digest('hex');
const CONTAINER = '0x' + 'cc'.repeat(20);
const PROC = '0x' + 'aa'.repeat(20);

// A fake chain with one website. files: path -> { stored bytes, declared sha, declared size }
function fakeClient(files, { holder = '0x' + '11'.repeat(20), live = true } = {}) {
  const paths = Object.keys(files);
  const argString = (data, idx) => decodeResult(['address', 'string'], '0x' + data.slice(10))[idx];
  const answer = (to, data) => {
    switch (sel(data)) {
      case SEL.pathCount: return enc.uint(paths.length);
      case SEL.pathsRange: return enc.strings(paths);
      case SEL.ownerOf: return enc.address(holder);
      case SEL.isLive: return enc.bool(live);
      case SEL.isContainerLive: return enc.bool(false);
      case SEL.fallbackPath: return enc.string('');
      case SEL.fileInfo: { const f = files[argString(data, 1)]; return enc.fileInfo(f.size ?? f.bytes.length, f.type || 'text/html', f.sha ?? sha(f.bytes), 1765000000, 1); }
      case SEL.read: return enc.bytes(files[argString(data, 1)].bytes);
      default: throw new Error('unexpected call ' + sel(data));
    }
  };
  return {
    stats: { agreed: 0 },
    async ethCall(to, data) { return { ok: true, data: answer(to, data) }; },
    async multi(calls) { return calls.map((c) => ({ ok: true, data: answer(c.to, c.data) })); },
  };
}

const ref = { container: CONTAINER, processor: PROC, id: 7, cpu: 42 };

test('a clean site is verified and scanned for off-chain hosts', async () => {
  const html = Buffer.from('<html lang="en"><title>Shop</title><script src="https://cdn.example.com/x.js"></script></html>');
  const r = await inspectSite(fakeClient({ 'index.html': { bytes: html }, 'app.js': { bytes: Buffer.from('1+1'), type: 'text/javascript' } }), ref, '0x10');
  assert.equal(r.name, '7.2.42.tape');
  assert.equal(r.verdict, 'verified');
  assert.equal(r.title, 'Shop');
  assert.equal(r.active, true);
  assert.equal(r.paidVia, 'name');
  assert.equal(r.pure, false);
  assert.deepEqual(r.external, ['cdn.example.com']);
  assert.equal(r.files, 2);
});

test('a tampered file is a mismatch', async () => {
  const r = await inspectSite(fakeClient({ 'index.html': { bytes: Buffer.from('<p>new</p>'), sha: sha(Buffer.from('<p>old</p>')) } }), ref, '0x10');
  assert.equal(r.verdict, 'mismatch');
  assert.equal(r.fileList[0].status, 'mismatch');
});

test('missing bytes are an unfinished upload', async () => {
  const r = await inspectSite(fakeClient({ 'big.bin': { bytes: Buffer.alloc(10), size: 20, type: 'application/octet-stream' } }), ref, '0x10');
  assert.equal(r.verdict, 'incomplete');
});

test('cached versions are not read again, budget leaves the rest unread', async () => {
  const files = { 'a.js': { bytes: Buffer.from('a'), type: 'text/javascript' }, 'b.js': { bytes: Buffer.from('bb'), type: 'text/javascript' } };
  const c = fakeClient(files);
  let reads = 0;
  const orig = c.ethCall;
  c.ethCall = async (to, data) => { if (sel(data) === SEL.read) reads++; return orig(to, data); };
  const cache = {};
  const r1 = await inspectSite(c, ref, '0x10', { cache });
  assert.equal(r1.verdict, 'verified');
  assert.equal(reads, 2);
  const r2 = await inspectSite(c, ref, '0x10', { cache });
  assert.equal(reads, 2, 'second run served from cache');
  assert.equal(r2.verdict, 'verified');
  const r3 = await inspectSite(c, ref, '0x10', { budget: 1, concurrency: 1 });
  assert.equal(r3.verdict, 'partial');
});
