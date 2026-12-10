export const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
export const lerp = (a, b, t) => a + (b - a) * t;

/**
 * 与 GLSL 同名的 smoothstep。
 * - smoothstep(x)：把 x 当已归一化的 0..1 值（v29 旧用法）
 * - smoothstep(edge0, edge1, x)：GLSL 语义，先做区间映射
 * 之前这里只实现了单参版本，但 V3 多处按 GLSL 传了三个参数，
 * 结果 edge0 被当成 x、后两个参数被忽略，阈值全部退化为常数。
 */
export const smoothstep = (edge0, edge1, x) => {
  if (x === undefined) {
    const t = clamp(edge0, 0, 1);
    return t * t * (3 - 2 * t);
  }
  const t = clamp((x - edge0) / Math.max(1e-6, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};

export const easeInOutCubic = (t) =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
export const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
export const easeOutQuint = (t) => 1 - Math.pow(1 - t, 5);
export const easeInOutQuint = (t) =>
  t < 0.5 ? 16 * t * t * t * t * t : 1 - Math.pow(-2 * t + 2, 5) / 2;
export const easeOutExpo = (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));
export const easeOutBack = (t) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};

export function damp(current, target, lambda, dt) {
  return lerp(current, target, 1 - Math.exp(-lambda * dt));
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function random() {
    a += 0x6d2b79f5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeRandom(seed = 1) {
  const random = mulberry32(seed);
  return {
    next: random,
    range: (min, max) => min + random() * (max - min),
    int: (min, max) => Math.floor(min + random() * (max - min + 1)),
    pick: (list) => list[Math.floor(random() * list.length)],
  };
}

/**
 * Minimal tween runner. Deliberately tiny: every state change in the scene
 * goes through one queue, so cancelling a state means cancelling one tag.
 */
export class Animator {
  constructor() {
    this.items = [];
  }

  add(options) {
    const {
      target,
      props,
      duration = 1,
      delay = 0,
      ease = easeInOutCubic,
      tag = null,
      onUpdate,
      onComplete,
    } = options;

    const item = {
      target,
      props,
      duration: Math.max(0.0001, duration),
      delay,
      ease,
      tag,
      elapsed: 0,
      onUpdate,
      onComplete,
      from: {},
      done: false,
    };

    for (const key of Object.keys(props)) {
      item.from[key] = target[key];
    }

    this.items.push(item);
    return item;
  }

  cancelTag(tag) {
    this.items = this.items.filter((item) => item.tag !== tag);
  }

  clear() {
    this.items.length = 0;
  }

  get busy() {
    return this.items.some((item) => !item.done);
  }

  update(dt) {
    for (const item of this.items) {
      if (item.done) continue;
      item.elapsed += dt;
      if (item.elapsed < item.delay) continue;

      const t = clamp((item.elapsed - item.delay) / item.duration, 0, 1);
      const eased = item.ease(t);

      for (const key of Object.keys(item.props)) {
        item.target[key] = lerp(item.from[key], item.props[key], eased);
      }

      if (item.onUpdate) item.onUpdate(eased, t);

      if (t >= 1) {
        item.done = true;
        if (item.onComplete) item.onComplete();
      }
    }

    this.items = this.items.filter((item) => !item.done);
  }
}

export function formatIndex(index, total) {
  return `${String(index + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`;
}
