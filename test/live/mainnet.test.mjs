// Reads X Layer mainnet. Run with: npm run test:live
import test from 'node:test';
import assert from 'node:assert/strict';
import { check } from '../../src/cli.js';
import { createClient, XLAYER, SEL, IMPL_SLOT } from '../../web/lib/chain.js';

test('store implementations are the audited ones', async () => {
  const c = createClient();
  const block = await c.pinBlock();
  for (const [proxy, allowed] of Object.entries(XLAYER.expectedImpl)) {
    const impl = '0x' + (await c.storageAt(proxy, IMPL_SLOT, block)).slice(-40);
    assert.ok(allowed.includes(impl), proxy + ' -> ' + impl);
  }
});

test('121.2.0.tape resolves and verifies', { timeout: 120000 }, async () => {
  const r = await check('121.2.0.tape');
  assert.equal(r.container, '0xb1d1f4b4a376146c450876eac2cc7919ddc4d2b7');
  assert.equal(r.processor, '0x839bdd6fa7a66416a609a735e11de5411b98574e');
  assert.equal(r.verdict, 'verified');
});

test('container address input resolves to the same site', { timeout: 120000 }, async () => {
  const r = await check('0xb1d1f4b4a376146c450876eac2cc7919ddc4d2b7');
  assert.equal(r.name, '121.2.0.tape');
});
