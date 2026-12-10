import { clamp } from '../utils/math.js';

export const TREE = {
  height: 8.85,
  baseY: 0.12,
  baseRadius: 3.22,
  topRadius: 0.08,
  tiers: 27,
};

/**
 * Radius envelope of the tree. A tiny cosine scallop keeps the silhouette from
 * reading as a mathematically perfect cone, which is the main source of the
 * "cheap 3D model" look.
 */
export function profileRadius(t) {
  const x = clamp(t, 0, 1);
  const bell = 1 - Math.pow(x, 1.18);
  const scallop = 1 + 0.028 * Math.cos(x * Math.PI * 7.2) + 0.012 * Math.sin(x * Math.PI * 17);
  return TREE.topRadius + (TREE.baseRadius - TREE.topRadius) * bell * scallop;
}

export function yAt(t) {
  return TREE.baseY + clamp(t, 0, 1) * TREE.height;
}

export function radiusAtY(y) {
  return profileRadius((y - TREE.baseY) / TREE.height);
}
