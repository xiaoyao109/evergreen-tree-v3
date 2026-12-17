import { monthLabelOf, monthOf } from '../content/photoModel.js';

/**
 * 私密内容包客户端解密
 * ---------------------------------------------------------------------------
 * 公开站点只保存密文：vault.json 只有盐与 KDF 参数，清单（标题、配文、信件）
 * 和照片/缩略图都是 AES-256-GCM 密文。收礼人输入暗号后，浏览器用
 * PBKDF2-SHA256 派生密钥并在本机解密；原图等到真正打开时才下载并解密。
 *
 * 格式与 tools/private-pack-lib.mjs 保持一致。
 */

const MAGIC = new Uint8Array([0x45, 0x47, 0x56, 0x31]); // EGV1
const AAD = new TextEncoder().encode('evergreen-nocturne-private-v1');
const MIN_PACK_LENGTH = MAGIC.length + 12 + 16;

export class VaultError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'VaultError';
    this.code = code;
  }
}

function normalizePassphrase(value) {
  return String(value ?? '').normalize('NFC');
}

function base64ToBytes(text) {
  const binary = atob(String(text || '').replace(/\s+/g, ''));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function bytesEqual(left, right) {
  if (left.length !== right.length) return false;
  for (let i = 0; i < left.length; i += 1) if (left[i] !== right[i]) return false;
  return true;
}

/**
 * 只在构建时检测到 public/private/vault.json 才会调用；公开演示构建不会
 * 发出任何探测请求，也不会在控制台留下 404。
 */
export async function detectPrivateVault() {
  if (!globalThis.crypto?.subtle) {
    throw new VaultError('insecure-context', '这份礼物需要 HTTPS 或 localhost 才能安全解密。');
  }
  const vaultUrl = new URL('./private/vault.json', document.baseURI).href;
  let response;
  try {
    response = await fetch(vaultUrl, { cache: 'no-store', credentials: 'same-origin' });
  } catch {
    throw new VaultError('network', '加密内容暂时没有连上，请检查网络后再试。');
  }
  if (!response.ok) {
    throw new VaultError('vault-missing', '加密内容包没有找到，请确认已经重新构建并部署私密版。');
  }
  let info;
  try {
    info = await response.json();
  } catch {
    throw new VaultError('vault-invalid', '加密内容包版本无法识别，请重新生成私密版。');
  }
  if (info?.v !== 1 || info?.kdf !== 'PBKDF2-SHA256' || info?.cipher !== 'AES-256-GCM' || !info?.salt || !info?.manifest) {
    throw new VaultError('vault-invalid', '加密内容包版本无法识别，请重新生成私密版。');
  }
  const iterations = Number(info.iterations);
  if (!Number.isInteger(iterations) || iterations < 100000 || iterations > 2000000) {
    throw new VaultError('vault-invalid', '加密参数不在安全范围内，请重新生成私密版。');
  }
  return new PrivateVault(info, new URL('./', vaultUrl).href);
}

export class PrivateVault {
  constructor(info, baseUrl) {
    this.info = info;
    this.baseUrl = baseUrl;
    this.key = null;
    this.manifest = null;
    this.blobUrls = new Set();
  }

  async unlock(passphrase) {
    if (!globalThis.crypto?.subtle) {
      throw new VaultError('insecure-context', '这份礼物需要 HTTPS 或 localhost 才能安全解密。');
    }
    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(normalizePassphrase(passphrase)),
      'PBKDF2',
      false,
      ['deriveKey'],
    );
    const key = await crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt: base64ToBytes(this.info.salt),
        iterations: Number(this.info.iterations),
        hash: 'SHA-256',
      },
      keyMaterial,
      { name: 'AES-GCM', length: 256 },
      false,
      ['decrypt'],
    );

    const payload = await this.fetchBytes(this.info.manifest);
    let plain;
    try {
      plain = await this.decryptWithKey(key, payload);
    } catch {
      throw new VaultError('wrong-passphrase', '暗号不对，再想一想。');
    }
    let manifest;
    try {
      manifest = JSON.parse(new TextDecoder().decode(plain));
    } catch {
      throw new VaultError('vault-invalid', '加密清单格式不正确，请重新生成私密版。');
    }
    if (manifest?.v !== 1 || !Array.isArray(manifest.photos) || manifest.photos.length === 0 || !manifest.letter) {
      throw new VaultError('vault-invalid', '加密清单缺少照片或信件内容。');
    }
    this.key = key;
    this.manifest = manifest;
    return manifest;
  }

  async fetchBytes(path) {
    const url = new URL(path, this.baseUrl).href;
    let response;
    try {
      response = await fetch(url, { cache: 'no-store', credentials: 'same-origin' });
    } catch {
      throw new VaultError('network', '加密内容加载失败，请检查网络后再试。');
    }
    if (!response.ok) {
      throw new VaultError('network', `加密内容加载失败（${response.status}）。`);
    }
    return new Uint8Array(await response.arrayBuffer());
  }

  async decryptWithKey(key, payload) {
    const buffer = payload instanceof Uint8Array ? payload : new Uint8Array(payload);
    if (buffer.length < MIN_PACK_LENGTH) throw new Error('cipher too short');
    if (!bytesEqual(buffer.subarray(0, MAGIC.length), MAGIC)) throw new Error('bad magic');
    const offset = MAGIC.length;
    const iv = buffer.subarray(offset, offset + 12);
    const tag = buffer.subarray(offset + 12, offset + 28);
    const ciphertext = buffer.subarray(offset + 28);
    const combined = new Uint8Array(ciphertext.length + tag.length);
    combined.set(ciphertext, 0);
    combined.set(tag, ciphertext.length);
    return new Uint8Array(await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv, additionalData: AAD, tagLength: 128 },
      key,
      combined,
    ));
  }

  async decryptToBlobUrl(path, mime = 'image/jpeg') {
    if (!this.key) throw new VaultError('locked', '还没有解锁。');
    const encrypted = await this.fetchBytes(path);
    let plain;
    try {
      plain = await this.decryptWithKey(this.key, encrypted);
    } catch {
      throw new VaultError('decrypt-failed', '这张照片没有解开，请重试。');
    }
    const url = URL.createObjectURL(new Blob([plain], { type: mime }));
    this.blobUrls.add(url);
    return url;
  }

  async buildPhotos() {
    if (!this.manifest) throw new VaultError('locked', '还没有解锁。');
    const sorted = this.manifest.photos
      .map((entry, position) => ({
        ...entry,
        month: monthOf(entry.month) ?? monthOf(entry.date),
        order: Number.isFinite(Number(entry.order)) ? Number(entry.order) : position + 1,
        aspect: Number(entry.aspect) || 0.8,
      }))
      .sort((a, b) => (a.month ?? 99) - (b.month ?? 99) || a.order - b.order || String(a.id).localeCompare(String(b.id), 'en'));

    // 缩略图很小，先全部解密用于丝带与相册；原图等到真正打开时再解密。
    const thumbs = await Promise.all(sorted.map((entry) => this.decryptToBlobUrl(entry.thumb, entry.mime || 'image/jpeg')));
    return sorted.map((entry, index) => {
      const photo = {
        id: entry.id || `private-${index + 1}`,
        file: `${entry.id || `private-${index + 1}`}.private`,
        src: null,
        thumb: thumbs[index],
        index,
        order: entry.order,
        month: entry.month,
        monthLabel: entry.monthLabel || monthLabelOf(entry.month),
        aspect: entry.aspect,
        configuredAspect: entry.aspect,
        title: String(entry.title || ''),
        date: String(entry.date || ''),
        place: String(entry.place || ''),
        note: String(entry.note || ''),
        focus: null,
        private: true,
      };
      // 延迟解密原图：第一次打开或丝带需要高清纹理时调用，成功后缓存 Blob URL；
      // 失败时清掉进行中的 Promise，PhotoViewer 的“重新加载照片”可以再次尝试。
      photo.loadFull = async () => {
        if (photo._fullUrl) return photo._fullUrl;
        if (!photo._fullPromise) {
          photo._fullPromise = this.decryptToBlobUrl(entry.full, entry.mime || 'image/jpeg')
            .then((url) => {
              photo._fullUrl = url;
              photo.src = url;
              return url;
            })
            .catch((error) => {
              photo._fullPromise = null;
              throw error;
            });
        }
        return photo._fullPromise;
      };
      return photo;
    });
  }

  revoke() {
    for (const url of this.blobUrls) {
      try { URL.revokeObjectURL(url); } catch { /* ignore */ }
    }
    this.blobUrls.clear();
  }
}