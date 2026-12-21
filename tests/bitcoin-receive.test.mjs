import test from 'node:test';
import assert from 'node:assert/strict';
import { isBitcoinMainnetReceiveAddress as valid } from '../src/lib/wallet/bitcoin-receive.ts';

test('accepts valid mainnet native SegWit address and rejects corruption', () => {
  const address = 'bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4';
  assert.equal(valid(address), true);
  assert.equal(valid(address.toUpperCase()), true);
  assert.equal(valid(address.slice(0, -1) + 'q'), false);
  assert.equal(valid('BC1' + address.slice(3)), false);
});

test('rejects EVM, testnet, empty and malformed addresses', () => {
  for (const address of ['', '0x' + '1'.repeat(40), 'tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx', 'bc1invalid']) {
    assert.equal(valid(address), false);
  }
});
