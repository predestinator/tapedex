import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { keccakHex } from '../web/vendor/tapekit-kernel/keccak.js';
import { SEL, encodeAggregate3, decodeAggregate3 } from '../web/lib/chain.js';
import { fileStatus, manifestHash, diffFiles, siteVerdict, pageMeta, servicesOf, badgeSvg, rssFeed, formatName, gatewayUrl } from '../web/lib/core.js';
import { exitCodeFor, EXIT } from '../src/cli.js';

const sha = (s) => '0x' + createHash('sha256').update(s).digest('hex');
const ZERO = '0x' + '0'.repeat(64);

test('selectors match their signatures', () => {
  const sigs = {
    cpuCount: 'cpuCount()', cpuAt: 'cpuAt(uint256)', name: 'name()', nextId: 'nextId()',
    accountOf: 'accountOf(address,uint256)', isOpened: 'isOpened(address,uint256)', ownerOf: 'ownerOf(uint256)',
    pathCount: 'pathCount(address)', pathsRange: 'pathsRange(address,uint256,uint256)', fileInfo: 'fileInfo(address,string)',
    read: 'read(address,string)', readRange: 'readRange(address,string,uint256,uint256)', fallbackPath: 'fallbackPath(address)',
    isLive: 'isLive(string,address)', isContainerLive: 'isContainerLive(address)', aggregate3: 'aggregate3((address,bool,bytes)[])',
  };
  for (const [k, s] of Object.entries(sigs)) assert.equal(SEL[k], keccakHex(new TextEncoder().encode(s)).slice(0, 10), k);
});

test('aggregate3 encoding has the expected layout', () => {
  const data = encodeAggregate3([{ to: '0x' + '11'.repeat(20), data: '0xa94da8a7' }]);
  const words = data.slice(10).match(/.{64}/g);
  assert.equal(BigInt('0x' + words[0]), 32n);      // offset of the array
  assert.equal(BigInt('0x' + words[1]), 1n);       // length
  assert.equal(words[3].slice(24), '11'.repeat(20)); // target
  assert.equal(BigInt('0x' + words[4]), 1n);       // allowFailure
  assert.equal(BigInt('0x' + words[6]), 4n);       // calldata length
  assert.ok(words[7].startsWith('a94da8a7'));
});

test('aggregate3 results decode', () => {
  const w = (n) => BigInt(n).toString(16).padStart(64, '0');
  // two results: (true, 0x01..32 bytes) and (false, empty)
  const r1 = w(1) + w(64) + w(32) + w(7);
  const r2 = w(0) + w(64) + w(0);
  const hex = '0x' + w(32) + w(2) + w(64) + w(64 + r1.length / 2) + r1 + r2;
  const out = decodeAggregate3(hex);
  assert.deepEqual(out, [{ ok: true, data: '0x' + w(7) }, { ok: false, data: '0x' }]);
});

test('fileStatus covers every case', () => {
  const s = sha('hello');
  assert.equal(fileStatus({ sha: s, size: 5 }, 5, s), 'ok');
  assert.equal(fileStatus({ sha: ZERO, size: 5 }, 5, s), 'no-hash');
  assert.equal(fileStatus({ sha: s, size: 5 }, 3, s), 'incomplete');
  assert.equal(fileStatus({ sha: s, size: 5 }, 5, sha('world')), 'mismatch');
  assert.equal(fileStatus({ sha: s, size: 48000 }, 48000, sha('x')), 'incomplete', 'whole chunks + wrong hash = unfinished upload');
});

test('manifest hash ignores order and catches any change', async () => {
  const a = [{ path: 'index.html', size: 10, sha: sha('a') }, { path: 'app.js', size: 20, sha: sha('b') }];
  const h1 = await manifestHash(a);
  assert.equal(h1, await manifestHash([...a].reverse()));
  assert.notEqual(h1, await manifestHash([a[0], { ...a[1], sha: sha('c') }]));
  assert.notEqual(h1, await manifestHash([a[0]]));
  assert.notEqual(h1, await manifestHash([...a, { path: 'x.css', size: 1, sha: sha('d') }]));
  assert.match(h1, /^0x[0-9a-f]{64}$/);
});

test('diffFiles reports added, changed and removed paths', () => {
  const before = [{ path: 'a', size: 1, sha: '1' }, { path: 'b', size: 1, sha: '1' }, { path: 'c', size: 1, sha: '1' }];
  const after = [{ path: 'a', size: 1, sha: '1' }, { path: 'b', size: 1, sha: '2' }, { path: 'd', size: 1, sha: '1' }];
  assert.deepEqual(diffFiles(before, after), { added: ['d'], removed: ['c'], changed: ['b'], any: true });
  assert.equal(diffFiles(before, before).any, false);
});

test('siteVerdict picks the worst problem', () => {
  const f = (...st) => st.map((status) => ({ status }));
  assert.equal(siteVerdict(f('ok', 'ok')).verdict, 'verified');
  assert.equal(siteVerdict(f('ok', 'no-hash')).verdict, 'unhashed');
  assert.equal(siteVerdict(f('ok', 'unread')).verdict, 'partial');
  assert.equal(siteVerdict(f('incomplete', 'no-hash')).verdict, 'incomplete');
  assert.equal(siteVerdict(f('incomplete', 'mismatch')).verdict, 'mismatch');
  assert.equal(siteVerdict([]).verdict, 'verified');
});

test('pageMeta reads title, description, language', () => {
  const m = pageMeta('<html lang="zh-CN"><head><title> My &amp; Site </title><meta content="Desc here" name="description"></head></html>');
  assert.deepEqual(m, { title: 'My & Site', description: 'Desc here', lang: 'zh-cn' });
  assert.equal(pageMeta('<meta property="og:title" content="OG">').title, 'OG');
  assert.equal(pageMeta('<title><b>x</b></title>').title, 'x');
});

test('servicesOf finds TapeAPI and TapeRelay manifests', () => {
  assert.deepEqual(servicesOf(['index.html', '.well-known/tapeapi.json', '.well-known/taperelay.json']), ['tapeapi', 'taperelay']);
  assert.deepEqual(servicesOf(['index.html']), []);
});

test('badge escapes text and shows state', () => {
  const svg = badgeSvg('1.2.3.tape', 'mismatch', false);
  assert.match(svg, /MISMATCH/);
  assert.match(svg, /not activated/);
  assert.ok(!badgeSvg('<x>', 'verified', true).includes('<x>'));
});

test('rss feed lists changes', () => {
  const xml = rssFeed({ name: '1.2.3.tape', short: '1.2.3', files: 2 }, [
    { kind: 'changed', at: 1765000000, block: 9, manifest: '0xab', added: ['a.js'], changed: ['index.html'], removed: [] },
    { kind: 'first-seen', at: 1764000000, block: 1, manifest: '0xaa' },
  ], 'https://example.org');
  assert.match(xml, /<rss version="2.0">/);
  assert.equal((xml.match(/<item>/g) || []).length, 2);
  assert.match(xml, /changed index.html/);
});

test('names and gateway links follow the X Layer form', () => {
  assert.equal(formatName(1, 344), '1.2.344.tape');
  assert.equal(gatewayUrl(10, 101), 'https://10-2-101.tapekit.org/');
});

test('CLI exit codes', () => {
  assert.equal(exitCodeFor({ verdict: 'verified', manifest: '0xAA' }), EXIT.ok);
  assert.equal(exitCodeFor({ verdict: 'verified', manifest: '0xAA' }, '0xaa'), EXIT.ok);
  assert.equal(exitCodeFor({ verdict: 'verified', manifest: '0xAA' }, '0xbb'), EXIT.changed);
  assert.equal(exitCodeFor({ verdict: 'mismatch', manifest: '0xAA' }), EXIT.problem);
});
