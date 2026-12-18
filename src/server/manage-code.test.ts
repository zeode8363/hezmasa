import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  generateManageCode,
  hashManageCode,
  isManageCodeValid,
  normalizeManageCode,
  verifyManageCodeHash,
} from './manage-code.ts';

describe('private author manage-code crypto helpers', () => {
  it('generates distinct high-entropy codes matching HZM-XXXX-XXXX-XXXX', () => {
    const codes = new Set<string>();
    for (let i = 0; i < 50; i += 1) {
      const code = generateManageCode();
      assert.equal(isManageCodeValid(code), true);
      assert.match(code, /^HZM-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/);
      codes.add(code);
    }
    assert.equal(codes.size, 50);
  });

  it('normalizes lowercase, extra spaces, and missing dashes', () => {
    const raw = '  hzm abcd efgh jklm ';
    const norm = normalizeManageCode(raw);
    assert.equal(norm, 'HZM-ABCD-EFGH-JKLM');
    assert.equal(isManageCodeValid(raw), true);
    assert.equal(isManageCodeValid('BAD-123'), false);
  });

  it('hashes with HMAC-SHA256 and verifies in constant time', () => {
    const prevSecret = process.env['MANAGE_CODE_SECRET'];
    process.env['MANAGE_CODE_SECRET'] = 'unit-test-manage-code-secret-value-123456';
    try {
      const code = generateManageCode();
      const hash = hashManageCode(code);
      assert.equal(hash.length, 64);
      assert.match(hash, /^[0-9a-f]{64}$/);
      assert.notEqual(hash, code);

      assert.equal(verifyManageCodeHash(code.toLowerCase(), hash), true);
      assert.equal(verifyManageCodeHash('HZM-2222-3333-4444', hash), false);
      assert.equal(verifyManageCodeHash(code, 'deadbeef'), false);
    } finally {
      if (prevSecret === undefined) {
        delete process.env['MANAGE_CODE_SECRET'];
      } else {
        process.env['MANAGE_CODE_SECRET'] = prevSecret;
      }
    }
  });
});
