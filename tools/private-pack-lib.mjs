import {
  createCipheriv,
  createDecipheriv,
  pbkdf2Sync,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';

/**
 * 私密内容包格式（V1）
 * ---------------------------------------------------------------------------
 * vault.json           明文元数据：版本、盐、PBKDF2 迭代次数、清单密文路径；不含照片信息
 * manifest.enc         加密后的清单：照片标题、日期、地点、配文与信件正文
 * photos/<random>.enc  加密后的缩略图与原图；文件名为随机十六进制，不暴露顺序或标题
 *
 * 所有密文格式：ASCII "EGV1" + 12 字节 IV + 16 字节 GCM Tag + 密文
 * 密钥：PBKDF2-SHA256(passphrase, salt, iterations) -> 32 字节 AES-256-GCM 密钥
 * AAD ：固定字符串 evergreen-nocturne-private-v1，前后端保持一致
 */

export const PACK_MAGIC = Buffer.from('EGV1', 'ascii');
export const PACK_AAD = Buffer.from('evergreen-nocturne-private-v1', 'utf8');
export const DEFAULT_ITERATIONS = 250000;
export const MIN_PASSPHRASE_LENGTH = 8;

export function normalizePassphrase(value) {
  return String(value ?? '').normalize('NFC');
}

export function generateSalt(length = 16) {
  return randomBytes(length);
}

export function derivePackKey(passphrase, salt, iterations = DEFAULT_ITERATIONS) {
  return pbkdf2Sync(
    Buffer.from(normalizePassphrase(passphrase), 'utf8'),
    Buffer.isBuffer(salt) ? salt : Buffer.from(salt),
    iterations,
    32,
    'sha256',
  );
}

export function encryptBuffer(key, plaintext) {
  if (!Buffer.isBuffer(key) || key.length !== 32) {
    throw new Error('AES-256-GCM 需要 32 字节密钥');
  }
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(PACK_AAD);
  const ciphertext = Buffer.concat([cipher.update(Buffer.from(plaintext)), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([PACK_MAGIC, iv, tag, ciphertext]);
}

export function decryptBuffer(key, payload) {
  const buffer = Buffer.from(payload);
  if (buffer.length < PACK_MAGIC.length + 12 + 16) {
    throw new Error('密文长度不完整');
  }
  if (!buffer.subarray(0, PACK_MAGIC.length).equals(PACK_MAGIC)) {
    throw new Error('密文格式不正确');
  }
  const offset = PACK_MAGIC.length;
  const iv = buffer.subarray(offset, offset + 12);
  const tag = buffer.subarray(offset + 12, offset + 28);
  const ciphertext = buffer.subarray(offset + 28);
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAAD(PACK_AAD);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

export function encryptJson(key, value) {
  return encryptBuffer(key, Buffer.from(JSON.stringify(value), 'utf8'));
}

export function decryptJson(key, payload) {
  return JSON.parse(decryptBuffer(key, payload).toString('utf8'));
}

export function toBase64(buffer) {
  return Buffer.from(buffer).toString('base64');
}

export function fromBase64(text) {
  return Buffer.from(String(text), 'base64');
}

export function randomName(prefix = '') {
  return `${prefix}${randomBytes(8).toString('hex')}`;
}

export function safeEqual(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  return left.length === right.length && timingSafeEqual(left, right);
}

/**
 * 生成便于口述、但熵足够的通行暗号：3 组 4 位大写字母数字，约 60 位熵。
 * 例如 EVERGREEN-7K3M-9Q2X-4H8P。
 */
export function generatePassphrase() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const group = () => {
    const bytes = randomBytes(4);
    return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join('');
  };
  return `EVERGREEN-${group()}-${group()}-${group()}`;
}