import assert from 'node:assert/strict';
import test from 'node:test';
import { generateRoomCode, normalizeRoomCode } from './peerManager';

test('generateRoomCode returns 6 uppercase alphanumeric characters containing letters and digits', () => {
  for (let i = 0; i < 40; i++) {
    const code = generateRoomCode();
    assert.equal(code.length, 6);
    assert.match(code, /^[A-Z0-9]{6}$/);
    assert.match(code, /[A-Z]/);
    assert.match(code, /[0-9]/);
  }
});

test('normalizeRoomCode converts lowercase, full-width, spaces, and hyphens cleanly', () => {
  assert.equal(normalizeRoomCode('a7k9p2'), 'A7K9P2');
  assert.equal(normalizeRoomCode(' a7k-9p2 '), 'A7K9P2');
  assert.equal(normalizeRoomCode('ａ７ｋ９ｐ２'), 'A7K9P2');
  assert.equal(normalizeRoomCode('AB12CD34'), 'AB12CD');
});
