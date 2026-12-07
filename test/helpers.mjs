// Minimal ABI encoder for fake node answers in tests.
const w = (n) => BigInt(n).toString(16).padStart(64, '0');
const bytesHex = (b) => Buffer.from(b).toString('hex');
const dyn = (b) => w(b.length) + bytesHex(b).padEnd(Math.ceil(b.length / 32) * 64, '0');
export const enc = {
  uint: (n) => '0x' + w(n),
  bool: (v) => '0x' + w(v ? 1 : 0),
  address: (a) => '0x' + a.slice(2).toLowerCase().padStart(64, '0'),
  bytes: (b) => '0x' + w(32) + dyn(b),
  string: (s) => '0x' + w(32) + dyn(Buffer.from(s)),
  strings: (arr) => {
    const items = arr.map((s) => dyn(Buffer.from(s)));
    let off = arr.length * 32, heads = '';
    for (const it of items) { heads += w(off); off += it.length / 2; }
    return '0x' + w(32) + w(arr.length) + heads + items.join('');
  },
  // (uint32 size, string contentType, bytes32 sha, uint40 updatedAt, uint256 chunkCount)
  fileInfo: (size, type, sha, at, chunks) => '0x' + w(size) + w(160) + sha.slice(2) + w(at) + w(chunks) + dyn(Buffer.from(type)),
};
export const sel = (data) => data.slice(0, 10);
