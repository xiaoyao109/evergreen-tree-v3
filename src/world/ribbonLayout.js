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
    tStart: 0.15,
    tEnd: 0.9,
    turns: 1.18,
    startAngle: 0.26,
    radiusScale: 1.0,
    radiusPad: 1.12,
    cardWidth: 0.9,
    maxHeight: 1.24,
    minHeight: 0.62,
    roll: 0.16,
  },
  compact: {
    tStart: 0.17,
    tEnd: 0.88,
    turns: 1.4,
    startAngle: 0.26,
    radiusScale: 0.9,
    radiusPad: 1.0,
    cardWidth: 0.74,
    maxHeight: 1.0,
    minHeight: 0.56,
    roll: 0.14,
  },
  landscape: {
    tStart: 0.16,
    tEnd: 0.88,
    turns: 1.42,
    startAngle: 0.26,
    radiusScale: 1.0,
    radiusPad: 1.24,
    cardWidth: 0.8,
    maxHeight: 1.14,
    minHeight: 0.6,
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
  const countScale = Math.pow(12 / total, 0.34);
  // 12 张不能机械塞进 V3 的 1.18 圈；照片越多，圈数越密，
  // 但卡片同步缩小，保证沿丝带的间距仍然可读。
  const turns = total <= 2
    ? Math.max(p.turns, 1.25)
    : Math.max(2.15, Math.min(3.0, 0.95 + total * 0.082));
  const cardWidth = p.cardWidth * Math.max(0.66, Math.min(1.12, countScale));
  const revealStep = Math.max(0.12, Math.min(0.24, 2.6 / total));
  const leadIn = 0.42;
  const revealDuration = 0.78;
  const items = [];

  for (let i = 0; i < total; i += 1) {
    const u = total === 1 ? 0.5 : i / (total - 1);
    const t = p.tStart + span * u;
    const y = yAt(t);
    const radius = profileRadius(t) * p.radiusScale + p.radiusPad;
    const angle = p.startAngle + turns * Math.PI * 2 * t;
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
    const width = cardWidth;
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
      revealDelay: i * revealStep,
    });
  }

  const lastRevealEnd = leadIn + (total - 1) * revealStep + revealDuration;
  const panelAt = Math.max(2.35, lastRevealEnd + 0.12);
  const done = Math.max(2.95, panelAt + 0.55);

  return {
    preset,
    items,
    startT: p.tStart,
    endT: p.tEnd,
    turns,
    startAngle: p.startAngle,
    cardWidth,
    radiusPad: p.radiusPad,
    radiusScale: p.radiusScale,
    revealStep,
    revealDuration,
    leadIn,
    revealTiming: {
      count: total,
      leadIn,
      step: revealStep,
      duration: revealDuration,
      lastRevealEnd,
      panelAt,
      done,
    },
  };
}

/** 丝带本体的路径点：和照片同一条螺旋，但上下各留一段尾巴。 */
export function ribbonPathPoint(layout, t) {
  const angle = layout.startAngle + layout.turns * Math.PI * 2 * t;
  const radius = profileRadius(t) * (layout.radiusScale ?? 1) + (layout.radiusPad ?? 0.52);
  return {
    x: Math.sin(angle) * radius,
    y: yAt(t) + 0.02,
    z: Math.cos(angle) * radius,
    angle,
    radius,
  };
}

export const RIBBON_TREE = TREE;
