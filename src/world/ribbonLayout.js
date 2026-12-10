import { TREE, profileRadius, yAt } from './treeShape.js';

/**
 * 三维螺旋丝带布局（纯函数，可单测）
 * ---------------------------------------------------------------------
 * 版本 B 的照片原本等距排在一条螺旋线上，但初始可见性和「逐张揭晓」
 * 都没有被建模。V3 把布局抽出来，明确回答四个问题：
 *   1. 每张照片在树上的哪一点（position / t / angle）；
 *   2. 卡片朝外还是朝相机（outward / tangent）；
 *   3. 不同宽高比的照片如何占位（width / height / aspect）；
 *   4. 从下往上第几张被点亮（revealOrder）。
 */

export const RIBBON_LAYOUT = {
  desktop: {
    tStart: 0.07,
    tEnd: 0.9,
    turns: 1.18,
    startAngle: 0.26,
    radiusScale: 1.0,
    radiusPad: 0.52,
    cardWidth: 1.05,
    maxHeight: 1.4,
    minHeight: 0.72,
    roll: 0.16,
  },
  compact: {
    tStart: 0.14,
    tEnd: 0.85,
    turns: 1.4,
    startAngle: 0.26,
    radiusScale: 0.9,
    radiusPad: 0.4,
    cardWidth: 0.78,
    maxHeight: 1.05,
    minHeight: 0.6,
    roll: 0.14,
  },
  landscape: {
    tStart: 0.13,
    tEnd: 0.85,
    turns: 1.42,
    startAngle: 0.26,
    radiusScale: 1.0,
    radiusPad: 0.78,
    cardWidth: 0.88,
    maxHeight: 1.18,
    minHeight: 0.66,
    roll: 0.15,
  },
};

export function presetFor(width, height = 1) {
  const aspect = width / Math.max(1, height);
  if (width < 780 && aspect < 0.85) return 'compact';
  if (aspect > 1.95) return 'landscape';
  return 'desktop';
}

export function aspectBucket(aspect) {
  return Math.round(Math.min(1.8, Math.max(0.55, aspect)) * 100) / 100;
}

/**
 * @param {object} options
 * @param {number} options.count
 * @param {number[]} options.aspects 每张照片的 宽/高
 * @param {'desktop'|'compact'|'landscape'} options.preset
 */
export function buildRibbonLayout({ count, aspects = [], preset = 'desktop' }) {
  const p = RIBBON_LAYOUT[preset] || RIBBON_LAYOUT.desktop;
  const total = Math.max(1, count);
  const span = p.tEnd - p.tStart;
  const items = [];

  for (let i = 0; i < total; i += 1) {
    const u = total === 1 ? 0.5 : i / (total - 1);
    const t = p.tStart + span * u;
    const y = yAt(t);
    const radius = profileRadius(t) * p.radiusScale + p.radiusPad;
    const angle = p.startAngle + p.turns * Math.PI * 2 * t;
    const x = Math.sin(angle) * radius;
    const z = Math.cos(angle) * radius;
    const outward = { x: Math.sin(angle), y: 0, z: Math.cos(angle) };
    const tangent = {
      x: Math.cos(angle),
      y: 0,
      z: -Math.sin(angle),
    };

    const rawAspect = aspects[i] ?? 0.8;
    const aspect = Math.min(1.8, Math.max(0.55, rawAspect));
    const width = p.cardWidth;
    const height = Math.min(p.maxHeight, Math.max(p.minHeight, width / aspect));

    items.push({
      index: i,
      t,
      y,
      angle,
      radius,
      position: { x, y, z },
      outward,
      tangent,
      width,
      height,
      aspect,
      // 沿丝带方向轻微侧倾，让照片像挂在同一条带子上，而不是各自站军姿
      roll: Math.sin(angle * 1.7) * p.roll,
      revealOrder: i,
      revealDelay: i * 0.135,
    });
  }

  return {
    preset,
    items,
    startT: p.tStart,
    endT: p.tEnd,
    turns: p.turns,
    startAngle: p.startAngle,
    cardWidth: p.cardWidth,
    revealStep: 0.135,
    revealDuration: 0.85,
    leadIn: 0.42,
  };
}

/** 丝带本体的路径点：和照片同一条螺旋，但上下各留一段尾巴。 */
export function ribbonPathPoint(layout, t) {
  const angle = layout.startAngle + layout.turns * Math.PI * 2 * t;
  const pad = layout.preset === 'compact' ? 0.34 : layout.preset === 'landscape' ? 0.56 : 0.52;
  const radius = profileRadius(t) + pad;
  return {
    x: Math.sin(angle) * radius,
    y: yAt(t) + 0.02,
    z: Math.cos(angle) * radius,
    angle,
    radius,
  };
}

export const RIBBON_TREE = TREE;
