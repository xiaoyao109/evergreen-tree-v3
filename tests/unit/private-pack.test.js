import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PACK_MAGIC,
  decryptBuffer,
  decryptJson,
  derivePackKey,
  encryptBuffer,
  encryptJson,
  generatePassphrase,
  generateSalt,
  normalizePassphrase,
  toBase64,
  fromBase64,
} from '../../tools/private-pack-lib.mjs';

test('私密包：加密后可用同一暗号解密并还原中文内容', () => {
  const salt = generateSalt();
  const key = derivePackKey('只有我们知道的暗号 2026', salt);
  const source = { v: 1, photos: [{ title: '雪夜散步', note: '灯很暖' }], letter: '见字如面' };
  const payload = encryptJson(key, source);
  assert.equal(payload.subarray(0, 4).toString('ascii'), 'EGV1');
  assert.ok(payload.subarray(0, 4).equals(PACK_MAGIC));
  const decoded = decryptJson(key, payload);
  assert.deepEqual(decoded, source);
  assert.equal(Buffer.from(decryptBuffer(key, encryptBuffer(key, Buffer.from('abc')))).toString(), 'abc');
});

test('私密包：错误暗号无法解密', () => {
  const salt = generateSalt();
  const key = derivePackKey('correct horse battery staple', salt);
  const wrong = derivePackKey('correct horse battery stapl3', salt);
  const payload = encryptBuffer(key, Buffer.from('private photos'));
  assert.throws(() => decryptBuffer(wrong, payload));
});

test('私密包：密文被篡改或截断时拒绝解密', () => {
  const salt = generateSalt();
  const key = derivePackKey('a-long-enough-passphrase', salt);
  const payload = encryptBuffer(key, Buffer.from('secret payload'));
  const tampered = Buffer.from(payload);
  tampered[tampered.length - 1] ^= 0x5a;
  assert.throws(() => decryptBuffer(key, tampered));
  assert.throws(() => decryptBuffer(key, payload.subarray(0, 20)));
  assert.throws(() => decryptBuffer(key, Buffer.from('not-a-valid-pack-payload')));
});

test('私密包：同一明文每次加密使用不同 IV，密文不重复', () => {
  const key = derivePackKey('same passphrase', generateSalt());
  const first = encryptBuffer(key, Buffer.from('repeated photo bytes'));
  const second = encryptBuffer(key, Buffer.from('repeated photo bytes'));
  assert.notDeepEqual(first, second);
  assert.equal(decryptBuffer(key, first).toString(), decryptBuffer(key, second).toString());
});

test('私密包：PBKDF2 盐与暗号的 Unicode 规范化在两端一致', () => {
  const salt = generateSalt();
  const composed = 'café 2026 雪';
  const decomposed = composed.normalize('NFD');
  assert.notEqual(composed, decomposed);
  const first = derivePackKey(composed, salt, 100000);
  const second = derivePackKey(decomposed, salt, 100000);
  assert.deepEqual(first, second);
  assert.equal(normalizePassphrase(decomposed), composed.normalize('NFC'));
  assert.equal(fromBase64(toBase64(salt)).toString('hex'), salt.toString('hex'));
});

test('私密包：随机暗号长度足够且格式稳定', () => {
  const passphrase = generatePassphrase();
  assert.match(passphrase, /^EVERGREEN-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
  assert.ok(passphrase.length >= 24);
  assert.notEqual(generatePassphrase(), passphrase);
});