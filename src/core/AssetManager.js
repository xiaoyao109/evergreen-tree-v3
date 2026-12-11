import * as THREE from 'three';

/**
 * V7 资源管理器
 * ---------------------------------------------------------------------------
 * V6 的叶片纹理由 TextureLoader 直接发起，没有成功/失败状态，也没有等待
 * 解码和 GPU 上传。手机上只要两个 760 KB 的 PNG 慢一点，加载遮罩就已经
 * 因为“照片加载完成”而移除，用户第一眼看到的就是树干和灯泡。
 *
 * 这里把关键纹理变成可等待的资源：有限重试、明确超时、失败记录和替代
 * 纹理。纹理成功后会调用 renderer.initTexture()，确保至少在 GPU 上传路径
 * 上走通一次，而不是只拿到一个尚未解码的 Image。
 */

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class AssetManager {
  constructor({ renderer = null, health = null, retries = 2, timeout = 8500 } = {}) {
    this.renderer = renderer;
    this.health = health;
    this.retries = retries;
    this.timeout = timeout;
    this.records = new Map();
    this.startedAt = now();
  }

  record(name, patch = {}) {
    const previous = this.records.get(name) || {
      name,
      status: 'pending',
      attempts: 0,
      startedAt: now(),
      finishedAt: null,
      error: null,
      width: 0,
      height: 0,
      fallback: false,
    };
    const next = { ...previous, ...patch };
    this.records.set(name, next);
    return next;
  }

  /**
   * @returns {Promise<THREE.Texture>} 失败时 resolve 替代纹理，不 reject。
   */
  loadTexture(name, url, {
    fallback = null,
    anisotropy = 8,
    colorSpace = THREE.SRGBColorSpace,
    retries = this.retries,
    timeout = this.timeout,
    onStatus = null,
  } = {}) {
    const record = this.record(name, {
      url,
      status: 'loading',
      fallback: Boolean(fallback),
      error: null,
      startedAt: now(),
    });

    const promise = (async () => {
      let lastError = null;
      for (let attempt = 1; attempt <= retries + 1; attempt += 1) {
        record.attempts = attempt;
        onStatus?.({ ...record, status: 'loading' });
        try {
          const texture = await this.loadOnce(url, timeout);
          texture.colorSpace = colorSpace;
          texture.anisotropy = anisotropy;
          texture.minFilter = THREE.LinearMipmapLinearFilter;
          texture.magFilter = THREE.LinearFilter;
          texture.needsUpdate = true;
          if (this.renderer?.initTexture) {
            this.renderer.initTexture(texture);
          }
          record.status = 'ready';
          record.finishedAt = now();
          record.width = texture.image?.width || 0;
          record.height = texture.image?.height || 0;
          record.ms = Math.round(record.finishedAt - record.startedAt);
          onStatus?.({ ...record });
          this.health?.record('texture-ready', { name, attempt, ms: record.ms });
          return texture;
        } catch (error) {
          lastError = error;
          record.error = String(error?.message || error || 'texture load failed');
          this.health?.record('texture-error', { name, attempt, error: record.error });
          if (attempt <= retries) await wait(260 * attempt);
        }
      }

      record.status = 'fallback';
      record.finishedAt = now();
      record.fallbackUsed = true;
      record.width = fallback?.image?.width || 0;
      record.height = fallback?.image?.height || 0;
      record.ms = Math.round(record.finishedAt - record.startedAt);
      onStatus?.({ ...record });
      this.health?.record('texture-fallback', {
        name,
        error: record.error,
        attempts: record.attempts,
      });
      return fallback;
    })();

    record.promise = promise;
    return promise;
  }

  loadOnce(url, timeout) {
    return new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        reject(new Error(`texture timeout after ${timeout}ms`));
      }, timeout);
      const loader = new THREE.TextureLoader();
      loader.load(
        url,
        (texture) => {
          if (settled) {
            texture.dispose?.();
            return;
          }
          settled = true;
          clearTimeout(timer);
          const image = texture.image;
          if (!image || !image.width || !image.height) {
            texture.dispose?.();
            reject(new Error('texture decoded to an empty image'));
            return;
          }
          resolve(texture);
        },
        undefined,
        (error) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          reject(new Error(error?.message || 'texture network/decode error'));
        },
      );
    });
  }

  get ready() {
    return Promise.all([...this.records.values()].map((record) => record.promise).filter(Boolean));
  }

  get progress() {
    const records = [...this.records.values()];
    if (records.length === 0) return 0;
    const done = records.filter((record) => record.status !== 'loading' && record.status !== 'pending').length;
    return done / records.length;
  }

  snapshot() {
    return {
      progress: Number(this.progress.toFixed(3)),
      records: [...this.records.values()].map((record) => ({
        name: record.name,
        status: record.status,
        attempts: record.attempts,
        error: record.error,
        width: record.width,
        height: record.height,
        ms: record.ms || 0,
        fallbackUsed: Boolean(record.fallbackUsed),
      })),
    };
  }
}
