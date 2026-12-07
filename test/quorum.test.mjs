import test from 'node:test';
import assert from 'node:assert/strict';
import { createClient, QuorumError } from '../web/lib/chain.js';

const RPCS = [{ url: 'https://a', operator: 'okx' }, { url: 'https://b', operator: 'drpc' }];
const fakeFetch = (answers) => async (url, init) => {
  const body = JSON.parse(init.body);
  const a = answers[url](body);
  if (a instanceof Error) throw a;
  return { status: 200, json: async () => ({ jsonrpc: '2.0', id: body.id, ...a }) };
};

test('accepts a read only when both operators agree', async () => {
  const c = createClient({ rpcs: RPCS, fetchImpl: fakeFetch({ 'https://a': () => ({ result: '0x01' }), 'https://b': () => ({ result: '0x01' }) }) });
  assert.deepEqual(await c.ethCall('0x' + '0'.repeat(40), '0x', '0x10'), { ok: true, data: '0x01' });
});

test('rejects when operators disagree (no majority vote)', async () => {
  const c = createClient({ rpcs: RPCS, fetchImpl: fakeFetch({ 'https://a': () => ({ result: '0x01' }), 'https://b': () => ({ result: '0x02' }) }) });
  await assert.rejects(c.ethCall('0x' + '0'.repeat(40), '0x', '0x10'), QuorumError);
});

test('rejects when one operator is down', async () => {
  const c = createClient({ rpcs: RPCS, fetchImpl: fakeFetch({ 'https://a': () => ({ result: '0x01' }), 'https://b': () => new Error('down') }), tries: 2, backoff: 1 });
  await assert.rejects(c.ethCall('0x' + '0'.repeat(40), '0x', '0x10'), QuorumError);
});

test('a revert counts as an answer when both agree', async () => {
  const err = () => ({ error: { code: 3, message: 'execution reverted' } });
  const c = createClient({ rpcs: RPCS, fetchImpl: fakeFetch({ 'https://a': err, 'https://b': err }) });
  assert.deepEqual(await c.ethCall('0x' + '0'.repeat(40), '0x', '0x10'), { ok: false, error: 'execution reverted' });
});

test('two URLs of one operator are not a quorum', () => {
  assert.throws(() => createClient({ rpcs: [{ url: 'https://a', operator: 'okx' }, { url: 'https://c', operator: 'okx' }] }));
});

test('pins the lower head minus two', async () => {
  const c = createClient({ rpcs: RPCS, fetchImpl: fakeFetch({ 'https://a': () => ({ result: '0x64' }), 'https://b': () => ({ result: '0x62' }) }) });
  assert.equal(await c.pinBlock(), '0x60');
});

test('block info compares only number, hash and timestamp', async () => {
  const blk = (extra) => () => ({ result: { number: '0x10', hash: '0xabc', timestamp: '0x5', ...extra } });
  const c = createClient({ rpcs: RPCS, fetchImpl: fakeFetch({ 'https://a': blk({ size: '0x1' }), 'https://b': blk({ totalDifficulty: '0x0' }) }) });
  assert.deepEqual(await c.blockInfo('0x10'), { number: 16, timestamp: 5, hash: '0xabc' });
});
