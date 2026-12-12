import * as THREE from 'three';
import { clamp, lerp, makeRandom } from '../utils/math.js';
import { makeFallbackFirTexture } from '../utils/textures.js';
import { TREE, profileRadius, yAt } from './treeShape.js';

/**
 * V5 树冠
 * ---------------------------------------------------------------------------
 * V4 的根因不是“卡片不够多”，而是大量卡片的法线统一朝上，形成一圈圈
 * 水平纸片。V5 保留真实枝叶纹理，但把它降级为“叶片细节”，主体改由
 * 三维主枝、二级枝、三级枝和围绕枝条轴向旋转的小枝叶簇构成。
 *
 * 每根枝条都有可见的圆柱段；每个叶簇由三张沿枝条切向排列、法线绕枝条
 * 随机旋转的卡片组成，因此从正面、侧面和背面都能看到不同厚度，而不是
 * 一层层平行纸面。
 */

const TAU = Math.PI * 2;
const UP = new THREE.Vector3(0, 1, 0);

const VERT_PARS = /* glsl */ `
  attribute vec4 aSeed;
  uniform float uTime;
  uniform float uSway;
  uniform float uWaveY;
  uniform float uWaveStrength;
  varying vec3 vTreePos;
`;

const VERT_PROJECT = /* glsl */ `
  vec4 treePos = instanceMatrix * vec4( transformed, 1.0 );
  float swayAmp = uSway * 0.006 * smoothstep( 0.4, 3.6, length( treePos.xz ) ) * ( 0.35 + 0.65 * aSeed.y );
  float swayPhase = uTime * 0.48 + treePos.y * 0.34 + aSeed.x * 6.2831853;
  treePos.x += sin( swayPhase ) * swayAmp;
  treePos.z += cos( swayPhase * 0.83 + 1.1 ) * swayAmp * 0.7;
  float waveBand = exp( -pow( ( treePos.y - uWaveY ) / 0.52, 2.0 ) ) * uWaveStrength;
  treePos.xz *= 1.0 + waveBand * 0.012;
  vTreePos = treePos.xyz;
  vec4 mvPosition = modelViewMatrix * treePos;
  gl_Position = projectionMatrix * mvPosition;
`;

const FRAG_PARS = /* glsl */ `
  uniform float uWarm;
  uniform float uWaveY;
  uniform float uWaveStrength;
  uniform float uBulbWarm;
  uniform float uTime;
  varying vec3 vTreePos;
`;

const FRAG_GLOW = /* glsl */ `
  {
    float warmHeight = smoothstep( 0.4, 3.0, vTreePos.y );
    float waveBand = exp( -pow( ( vTreePos.y - uWaveY ) / 0.52, 2.0 ) ) * uWaveStrength;
    totalEmissiveRadiance += diffuseColor.rgb * uWarm * 0.055 * warmHeight;
    // A small standing warmth keeps the green readable at night. It is tinted
    // by the needle texture, not a flat yellow wash, and is deliberately
    // weaker than the local bulb pools below.
    totalEmissiveRadiance += diffuseColor.rgb * warmHeight * 0.024;
    totalEmissiveRadiance += vec3( 1.0, 0.58, 0.22 ) * waveBand * 0.12;

    // Local bulb influence. The tree is a cone; bulbs sit on its outer envelope.
    // A narrow radial falloff plus a slow diagonal band keeps the warmth in
    // patches around the strings instead of washing the whole crown yellow.
    float h = clamp( vTreePos.y, 0.0, 7.4 );
    float radial = length( vTreePos.xz );
    float t = clamp( ( h - 0.12 ) / 8.85, 0.0, 1.0 );
    float surfaceR = 0.08 + ( 3.22 - 0.08 ) * ( 1.0 - pow( t, 1.18 ) );
    float edge = 1.0 - smoothstep( 0.35, 1.65, abs( radial - surfaceR ) );
    float angle = atan( vTreePos.z, vTreePos.x );
    float band = 0.5 + 0.5 * sin( angle * 4.0 + h * 4.6 + 1.7 );
    band = pow( band, 3.2 );
    float heightFade = smoothstep( 0.25, 1.15, h ) * ( 1.0 - smoothstep( 6.5, 7.35, h ) );
    float breathe = 0.9 + 0.1 * sin( uTime * 0.62 + h * 1.9 );
    float localWarm = edge * band * heightFade * breathe * uBulbWarm;
    totalEmissiveRadiance += vec3( 1.0, 0.62, 0.3 ) * localWarm * 0.07;
    totalEmissiveRadiance += diffuseColor.rgb * localWarm * 0.036;
  }
`;

function perpTo(axis, out = new THREE.Vector3()) {
  const a = Math.abs(axis.y) < 0.86 ? UP : new THREE.Vector3(1, 0, 0);
  return out.crossVectors(axis, a).normalize();
}

function addCard(list, {
  position,
  tangent,
  normal,
  width,
  height,
  tint,
  seed,
}) {
  const z = normal.clone().normalize();
  const y = tangent.clone().normalize();
  const x = new THREE.Vector3().crossVectors(y, z);
  if (x.lengthSq() < 1e-6) return;
  x.normalize();
  y.crossVectors(z, x).normalize();
  const m = new THREE.Matrix4().makeBasis(
    x.multiplyScalar(width * 0.46),
    y.multiplyScalar(height * 1.85),
    z,
  );
  m.setPosition(position);
  list.push({ matrix: m, color: tint, seed });
}

function colorFor(t, random, inner = false) {
  const color = new THREE.Color();
  if (inner) {
    color.setHSL(0.335 + random.range(-0.014, 0.016), 0.3, random.range(0.16, 0.3));
  } else {
    // Deep fir green, not pale sage. V7's very light tint turned cream under
    // the warm bulbs, so the lower branches read as straw. A darker, slightly
    // more saturated base keeps the tree green; the bulbs now paint gold only
    // on the needle edges they actually reach.
    color.setHSL(0.335 + random.range(-0.02, 0.02), 0.34, random.range(0.46, 0.76));
    if (t < 0.12) color.offsetHSL(0, 0.02, -0.05);
    if (t > 0.72) color.offsetHSL(0, 0, (t - 0.72) * 0.1);
  }
  return color;
}

function addCluster(target, random, {
  position,
  tangent,
  scale,
  tint,
  seed,
}) {
  const normalBase = perpTo(tangent);
  for (let k = 0; k < 4; k += 1) {
    const spine = tangent.clone()
      .addScaledVector(normalBase, random.range(-0.16, 0.16))
      .add(new THREE.Vector3(0, random.range(-0.12, 0.12), 0))
      .normalize();
    const normal = perpTo(spine).applyAxisAngle(spine, random.range(0, TAU) + k * 1.57);
    const width = scale * random.range(0.78, 1.12);
    addCard(target, {
      position: position.clone().add(new THREE.Vector3(
        random.range(-0.04, 0.04),
        random.range(-0.04, 0.04),
        random.range(-0.04, 0.04),
      )),
      tangent: spine,
      normal,
      width,
      height: width * random.range(0.66, 0.76),
      tint: tint.clone().multiplyScalar(random.range(0.88, 1.08)),
      seed: random.next(),
    });
  }
}

/**
 * 一根 15–20cm 长的冷杉小枝：中心枝轴 + 24 片真实三维针叶。
 * 几何沿 +Y 从 0 到 1，实例化时按枝条切线拉伸；针叶长短、角度、
 * 朝向都不同，近景不再是整片纹理卡片。
 */
function makeNeedleSprayGeometry(tiers = 10) {
  const positions = [];
  const colors = [];
  const indices = [];
  let vertex = 0;
  for (let tier = 0; tier < tiers; tier += 1) {
    const v = (tier + 0.5) / tiers;
    const y = 0.035 + v * 0.93;
    const perTier = 4;
    for (let j = 0; j < perTier; j += 1) {
      const angle = (j / perTier) * TAU + tier * 0.62;
      const radial = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle));
      const up = 0.2 - v * 0.44;
      const dir = radial.clone().add(new THREE.Vector3(0, up, 0)).normalize();
      const length = 0.125 * (0.76 + 0.24 * Math.sin(tier * 1.7 + j * 2.3)) * (1 - v * 0.12);
      const base = radial.clone().multiplyScalar(0.007).add(new THREE.Vector3(0, y, 0));
      const tip = base.clone().addScaledVector(dir, length);
      tip.y -= length * 0.16;
      const side = new THREE.Vector3().crossVectors(dir, UP);
      if (side.lengthSq() < 1e-5) side.set(1, 0, 0);
      side.normalize().multiplyScalar(0.0062);
      positions.push(
        base.x - side.x, base.y - side.y, base.z - side.z,
        base.x + side.x, base.y + side.y, base.z + side.z,
        tip.x, tip.y, tip.z,
      );
      const shade = 0.82 + 0.24 * ((tier * 7 + j * 3) % 5) / 4;
      colors.push(shade, shade, shade, shade, shade, shade, shade, shade, shade);
      indices.push(vertex, vertex + 1, vertex + 2);
      vertex += 3;
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function addSpray(list, random, {
  position,
  tangent,
  scale,
  tint,
  seed,
}) {
  const y = tangent.clone().normalize();
  const x = perpTo(y);
  const z = new THREE.Vector3().crossVectors(x, y).normalize();
  const spin = random.range(0, TAU);
  x.applyAxisAngle(y, spin);
  z.applyAxisAngle(y, spin);
  const m = new THREE.Matrix4().makeBasis(
    x.multiplyScalar(scale * 0.72),
    y.multiplyScalar(scale),
    z.multiplyScalar(scale * 0.72),
  );
  m.setPosition(position);
  list.push({ matrix: m, color: tint, seed });
}

export function buildV5Tree(options = {}) {
  const density = clamp(options.density ?? 1, 0.64, 1.2);
  const random = makeRandom(options.seed ?? 20261225);
  const cards = [];
  const fineCards = [];
  const needleSprays = [];
  const tips = [];
  const snowSeeds = [];
  const branchSegments = [];

  const whorls = 27;
  const baseRadius = TREE.baseRadius;

  function makeBranch({ start, end, radiusStart, radiusEnd, segments = 6 }) {
    const control = start.clone().lerp(end, 0.58);
    control.y += (end.y - start.y) * 0.18 + 0.06;
    const curve = new THREE.QuadraticBezierCurve3(start, control, end);
    let prev = curve.getPoint(0);
    for (let i = 1; i <= segments; i += 1) {
      const curr = curve.getPoint(i / segments);
      const mid = prev.clone().add(curr).multiplyScalar(0.5);
      const dir = curr.clone().sub(prev);
      const len = dir.length();
      if (len > 1e-4) {
        dir.normalize();
        const q = new THREE.Quaternion().setFromUnitVectors(UP, dir);
        const radius = lerp(radiusStart, radiusEnd, i / segments) * 0.62;
        const matrix = new THREE.Matrix4().compose(
          mid,
          q,
          new THREE.Vector3(radius, len * 1.03, radius),
        );
        branchSegments.push({ matrix, color: new THREE.Color('#2a3623') });
      }
      prev = curr;
    }
    return curve;
  }

  function addBranchFoliage(curve, length, t, primary = true) {
    const count = Math.max(10, Math.round(lerp(19, 13, t) * (primary ? 1 : 0.8) * density));
    for (let i = 0; i < count; i += 1) {
      const u = clamp(0.12 + (i + random.range(0.04, 0.92)) / count * 0.88, 0.1, 0.995);
      const p = curve.getPoint(u);
      const tangent = curve.getTangent(u).normalize();
      const radial = new THREE.Vector3(p.x, 0, p.z);
      if (radial.lengthSq() < 1e-5) radial.copy(tangent);
      radial.normalize();
      const outer = u > 0.58;
      if (primary && outer && i % 3 === 1) {
        snowSeeds.push({ position: p.clone().addScaledVector(radial, 0.07).add(new THREE.Vector3(0, 0.04, 0)) });
      }
      const scale = (primary ? 0.48 : 0.35) * (0.86 + Math.min(0.28, length * 0.07)) * random.range(0.82, 1.14);
      addCluster(cards, random, {
        position: p.clone().addScaledVector(radial, random.range(-0.02, 0.06)),
        tangent,
        scale,
        tint: colorFor(t, random, !outer).multiplyScalar(random.range(0.9, 1.06)),
        seed: random.next(),
      });
      if (primary && (i % 3 === 0 || outer)) {
        addSpray(needleSprays, random, {
          position: p.clone().addScaledVector(radial, random.range(0.05, 0.16)),
          tangent,
          scale: scale * random.range(0.62, 0.86),
          tint: colorFor(t, random, false).multiplyScalar(random.range(0.88, 1.06)),
          seed: random.next(),
        });
      }

      if (primary && i % 3 === 1) {
        const secondaryDir = tangent.clone()
          .applyAxisAngle(UP, random.range(0.32, 0.72) * (random.next() < 0.5 ? -1 : 1));
        secondaryDir.y -= random.range(0.04, 0.18);
        secondaryDir.normalize();
        const secondLength = length * random.range(0.24, 0.42);
        const secondEnd = p.clone().addScaledVector(secondaryDir, secondLength);
        secondEnd.y -= random.range(0.03, 0.15);
        const secondCurve = makeBranch({
          start: p.clone(),
          end: secondEnd,
          radiusStart: 0.009,
          radiusEnd: 0.003,
          segments: 3,
        });
        addBranchFoliage(secondCurve, secondLength, t, false);
      }
    }
    // 枝尖的小簇：不增加大块体积，只让轮廓出现自然的毛边。
    const tip = curve.getPoint(random.range(0.9, 1.0));
    const tipTangent = curve.getTangent(1).normalize();
    addCluster(cards, random, {
      position: tip,
      tangent: tipTangent,
      scale: 0.26 * random.range(0.8, 1.2),
      tint: colorFor(t, random).multiplyScalar(random.range(0.92, 1.08)),
      seed: random.next(),
    });
    addSpray(needleSprays, random, {
      position: tip.clone().addScaledVector(tipTangent, 0.03),
      tangent: tipTangent,
      scale: 0.4 * random.range(0.8, 1.2),
      tint: colorFor(t, random).multiplyScalar(random.range(0.92, 1.08)),
      seed: random.next(),
    });
    tips.push({ position: tip.clone(), t, angle: Math.atan2(tip.z, tip.x) });
  }

  for (let w = 0; w < whorls; w += 1) {
    const t = 0.06 + (w / (whorls - 1)) * 0.94;
    const y = yAt(t);
    const r = profileRadius(t);
    const ring = Math.max(7, Math.round(lerp(15, 7, Math.pow(t, 0.58)) * density));
    const phase = w * 2.399963 + random.range(-0.16, 0.16);

    for (let b = 0; b < ring; b += 1) {
      const angle = phase + (b / ring) * TAU + random.range(-0.09, 0.09);
      const dir = new THREE.Vector3(Math.sin(angle), 0, Math.cos(angle));
      const length = r * random.range(0.84, 1.12);
      if (length < 0.08) continue;
      const start = new THREE.Vector3(
        dir.x * 0.08,
        y + random.range(-0.24, 0.24),
        dir.z * 0.08,
      );
      const droop = Math.min(length * random.range(0.24, 0.42), Math.max(0.06, y - 0.2));
      const end = new THREE.Vector3(
        dir.x * length,
        y - droop - (t < 0.12 ? 0.02 : 0),
        dir.z * length,
      );
      const curve = makeBranch({
        start,
        end,
        radiusStart: 0.018 + r * 0.004,
        radiusEnd: 0.004,
        segments: 6,
      });
      addBranchFoliage(curve, length, t, true);
    }

    // 树干遮挡：每层在中心放几簇短针叶，避免镜头仰视时露出成段的黑圆柱。
    for (let c = 0; c < 3; c += 1) {
      const angle = random.range(0, TAU);
      addCluster(cards, random, {
        position: new THREE.Vector3(
          Math.cos(angle) * random.range(0.02, 0.1),
          y + random.range(-0.12, 0.12),
          Math.sin(angle) * random.range(0.02, 0.1),
        ),
        tangent: new THREE.Vector3(Math.cos(angle), random.range(0.15, 0.5), Math.sin(angle)).normalize(),
        scale: random.range(0.3, 0.42),
        tint: colorFor(t, random, false).multiplyScalar(0.84),
        seed: random.next(),
      });
    }
  }

  // Mid-crown fill: the large whorl cards describe the silhouette, but after
  // the phone tier trims needles the gaps between whorls read as a thin tree.
  // These small tufts sit just inside the outer envelope, so they close the
  // holes without widening the silhouette or adding another draw call.
  const fillRandom = makeRandom(31415926);
  for (let i = 0; i < 1800; i += 1) {
    const t = fillRandom.range(0.06, 0.66);
    const r = profileRadius(t);
    const angle = fillRandom.range(0, TAU);
    const radial = new THREE.Vector3(Math.sin(angle), 0, Math.cos(angle));
    const tangent = radial.clone();
    tangent.y = fillRandom.range(-0.28, -0.06);
    tangent.normalize();
    addCluster(fineCards, fillRandom, {
      position: new THREE.Vector3(
        radial.x * r * fillRandom.range(0.7, 0.98),
        yAt(t) + fillRandom.range(-0.2, 0.16),
        radial.z * r * fillRandom.range(0.7, 0.98),
      ),
      tangent,
      scale: fillRandom.range(0.17, 0.28),
      tint: colorFor(t, fillRandom, false).multiplyScalar(fillRandom.range(0.82, 0.98)),
      seed: fillRandom.next(),
    });
  }

  // Bottom skirt: the lowest whorls are the first place where a reduced
  // instance count becomes visible as bare black branch tips. Keep a small,
  // always-full layer of downward tufts here so the light tier still has a
  // lush base instead of a row of spikes over the snow.
  const skirtCards = [];
  const skirtRandom = makeRandom(8675309);
  for (let i = 0; i < 1200; i += 1) {
    const t = skirtRandom.range(0.025, 0.24);
    const r = profileRadius(t);
    const angle = skirtRandom.range(0, TAU);
    const radial = new THREE.Vector3(Math.sin(angle), 0, Math.cos(angle));
    const tangent = radial.clone();
    tangent.y = skirtRandom.range(-0.34, -0.08);
    tangent.normalize();
    addCluster(skirtCards, skirtRandom, {
      position: new THREE.Vector3(
        radial.x * r * skirtRandom.range(0.82, 1.06),
        yAt(t) + skirtRandom.range(-0.18, 0.14),
        radial.z * r * skirtRandom.range(0.82, 1.06),
      ),
      tangent,
      scale: skirtRandom.range(0.25, 0.4),
      tint: colorFor(t, skirtRandom, false).multiplyScalar(skirtRandom.range(0.86, 1.04)),
      seed: skirtRandom.next(),
    });
  }

  // 内部体积：暗色小叶簇填实缝隙，外部轮廓交给三维针叶小枝。
  for (let i = 0; i < Math.round(900 * density); i += 1) {
    const t = random.range(0.02, 0.94);
    const r = profileRadius(t);
    const angle = random.range(0, TAU);
    const rr = r * random.range(0.12, 0.86);
    const tangent = new THREE.Vector3(Math.cos(angle), random.range(-0.5, 0.5), -Math.sin(angle)).normalize();
    addCluster(fineCards, random, {
      position: new THREE.Vector3(Math.sin(angle) * rr, yAt(t) + random.range(-0.24, 0.24), Math.cos(angle) * rr),
      tangent,
      scale: random.range(0.28, 0.48),
      tint: colorFor(t, random, true).multiplyScalar(random.range(0.7, 0.9)),
      seed: random.next(),
    });
  }
  for (let i = 0; i < Math.round(1500 * density); i += 1) {
    const t = random.range(0.02, 0.94);
    const r = profileRadius(t);
    const angle = random.range(0, TAU);
    const rr = r * random.range(0.22, 0.96);
    const tangent = new THREE.Vector3(Math.cos(angle), random.range(-0.6, 0.3), -Math.sin(angle)).normalize();
    addSpray(needleSprays, random, {
      position: new THREE.Vector3(Math.sin(angle) * rr, yAt(t) + random.range(-0.24, 0.24), Math.cos(angle) * rr),
      tangent,
      scale: random.range(0.34, 0.52),
      tint: colorFor(t, random, false).multiplyScalar(random.range(0.74, 0.96)),
      seed: random.next(),
    });
  }

  // 树尖：细碎叶簇收口。
  for (let i = 0; i < 32; i += 1) {
    const angle = random.range(0, TAU);
    const p = new THREE.Vector3(Math.sin(angle) * random.range(0.01, 0.12), TREE.baseY + TREE.height - random.range(0.02, 0.62), Math.cos(angle) * random.range(0.01, 0.12));
    addSpray(needleSprays, random, {
      position: p,
      tangent: new THREE.Vector3(Math.sin(angle), 0.55, Math.cos(angle)).normalize(),
      scale: random.range(0.26, 0.4),
      tint: colorFor(0.92, random).multiplyScalar(1.08),
      seed: random.next(),
    });
  }

  // 灯串：沿树冠包络面采样，半径略大于枝叶外缘，避免埋进枝叶。
  const lightPoints = [];
  const strings = 4;
  for (let s = 0; s < strings; s += 1) {
    const offset = (s / strings) * TAU + random.range(-0.18, 0.18);
    const count = 68;
    for (let i = 0; i < count; i += 1) {
      const u = (i + 0.5) / count;
      const t = 0.07 + u * 0.9;
      const y = yAt(t);
      const angle = offset + t * TAU * 3.15 + Math.sin(t * 7.2 + s * 1.7) * 0.08;
      const radius = Math.max(0.16, profileRadius(t) * 1.055 + 0.05 + random.range(-0.03, 0.04));
      lightPoints.push({
        position: new THREE.Vector3(Math.cos(angle) * radius, y + random.range(-0.07, 0.07), Math.sin(angle) * radius),
        phase: random.range(0, TAU),
        speed: random.range(0.22, 2.15),
        warm: random.next(),
        strand: s,
        index: i,
      });
    }
  }
  for (let i = 0; i < 100; i += 1) {
    const tip = tips[random.int(0, tips.length - 1)];
    if (!tip) break;
    const radial = new THREE.Vector3(tip.position.x, 0, tip.position.z).normalize();
    lightPoints.push({
      position: tip.position.clone().addScaledVector(radial, 0.03).add(new THREE.Vector3(0, random.range(-0.12, -0.03), 0)),
      phase: random.range(0, TAU),
      speed: random.range(0.22, 2.3),
      warm: random.next(),
    });
  }

  const group = new THREE.Group();
  group.name = 'tree';
  const assets = options.assets || null;
  const fallbackA = makeFallbackFirTexture(0);
  const fallbackB = makeFallbackFirTexture(1);
  let textureA = fallbackA;
  let textureB = fallbackB;
  const textureUrlA = new URL('../assets/v5/fir-tuft-a.png', import.meta.url).href;
  const textureUrlB = new URL('../assets/v5/fir-tuft-b.png', import.meta.url).href;

  const loadLegacy = (url, fallback, onReady) => {
    if (!assets) {
      const loader = new THREE.TextureLoader();
      return new Promise((resolve) => {
        loader.load(
          url,
          (texture) => {
            texture.colorSpace = THREE.SRGBColorSpace;
            texture.anisotropy = 8;
            texture.minFilter = THREE.LinearMipmapLinearFilter;
            texture.magFilter = THREE.LinearFilter;
            onReady(texture);
            resolve(texture);
          },
          undefined,
          () => resolve(fallback),
        );
      });
    }
    return assets.loadTexture(url === textureUrlA ? 'fir-tuft-a' : 'fir-tuft-b', url, {
      fallback,
      anisotropy: 8,
      timeout: 8500,
      retries: 2,
    }).then((texture) => {
      onReady(texture);
      return texture;
    });
  };

  const uniforms = {
    uTime: { value: 0 },
    uSway: { value: 1 },
    uWarm: { value: 0 },
    uWaveY: { value: -20 },
    uWaveStrength: { value: 0 },
    uBulbWarm: { value: 1 },
  };

  function makeMaterial(map, key) {
    const material = new THREE.MeshStandardMaterial({
      map,
      color: '#ffffff',
      alphaTest: 0.16,
      transparent: false,
      side: THREE.DoubleSide,
      roughness: 0.72,
      metalness: 0.01,
      envMapIntensity: 0.38,
      emissive: new THREE.Color('#14351f'),
      emissiveIntensity: 0.48,
    });
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${VERT_PARS}`)
        .replace('#include <project_vertex>', VERT_PROJECT);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${FRAG_PARS}`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${FRAG_GLOW}`);
    };
    material.customProgramCacheKey = () => `evergreen-v5-${key}`;
    return material;
  }

  // 先用本地回退纹理建材质：网络再慢，第一帧也有完整树冠。
  const materialA = makeMaterial(textureA, 'a');
  const materialB = makeMaterial(textureB, 'b');

  let resolveReady;
  const ready = new Promise((resolve) => { resolveReady = resolve; });
  let settled = 0;
  const settle = () => {
    settled += 1;
    if (settled < 2) return;
    // 只要有一张原图成功，就让两侧共用它，避免半边树冠是回退纹理。
    if (textureA === fallbackA && textureB !== fallbackB) {
      textureA = textureB;
      materialA.map = textureB;
      materialA.needsUpdate = true;
    } else if (textureB === fallbackB && textureA !== fallbackA) {
      textureB = textureA;
      materialB.map = textureA;
      materialB.needsUpdate = true;
    }
    resolveReady({ a: textureA, b: textureB, fallbackA: textureA === fallbackA, fallbackB: textureB === fallbackB });
  };

  const promiseA = loadLegacy(textureUrlA, fallbackA, (texture) => {
    textureA = texture || fallbackA;
    if (textureA !== fallbackA) {
      materialA.map = textureA;
      materialA.needsUpdate = true;
    }
  }).finally(settle);
  const promiseB = loadLegacy(textureUrlB, fallbackB, (texture) => {
    textureB = texture || fallbackB;
    if (textureB !== fallbackB) {
      materialB.map = textureB;
      materialB.needsUpdate = true;
    }
  }).finally(settle);

  // 打乱顺序后再实例化：低画质截断实例数量时是均匀变稀，而不是整片树冠消失。
  for (let i = needleSprays.length - 1; i > 0; i -= 1) {
    const j = random.int(0, i);
    [needleSprays[i], needleSprays[j]] = [needleSprays[j], needleSprays[i]];
  }
  const needleTiers = clamp(Math.round(options.needleTiers ?? 10), 6, 10);
  const needleGeometry = makeNeedleSprayGeometry(needleTiers);
  const needleMaterial = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    vertexColors: true,
    roughness: 0.76,
    metalness: 0,
    side: THREE.DoubleSide,
    emissive: new THREE.Color('#0a2416'),
    emissiveIntensity: 0.42,
    envMapIntensity: 0.32,
  });
  const needleMesh = new THREE.InstancedMesh(
    needleGeometry,
    needleMaterial,
    Math.max(1, needleSprays.length),
  );
  needleSprays.forEach((item, i) => {
    needleMesh.setMatrixAt(i, item.matrix);
    needleMesh.setColorAt(i, item.color);
  });
  if (needleSprays.length === 0) needleMesh.count = 0;
  needleMesh.instanceMatrix.needsUpdate = true;
  if (needleMesh.instanceColor) needleMesh.instanceColor.needsUpdate = true;
  needleMesh.frustumCulled = false;
  needleMesh.name = 'v5-needles';
  group.add(needleMesh);

  function makeInstanced(list, name, material) {
    const geometry = new THREE.PlaneGeometry(1, 1, 1, 1);
    const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, list.length));
    const seeds = new Float32Array(Math.max(1, list.length) * 4);
    list.forEach((item, i) => {
      mesh.setMatrixAt(i, item.matrix);
      mesh.setColorAt(i, item.color);
      seeds[i * 4] = item.seed;
      seeds[i * 4 + 1] = random.next();
      seeds[i * 4 + 2] = 0.5;
      seeds[i * 4 + 3] = random.next();
    });
    if (list.length === 0) mesh.count = 0;
    geometry.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.frustumCulled = false;
    mesh.name = name;
    return mesh;
  }

  // 低画质会截断实例数量。先把卡片打散，截断后才是整棵树均匀变稀，
  // 而不是从下往上成片消失，导致树冠内部露出黑色树芯。
  for (const list of [cards, fineCards]) {
    for (let i = list.length - 1; i > 0; i -= 1) {
      const j = random.int(0, i);
      [list[i], list[j]] = [list[j], list[i]];
    }
  }
  const cardsA = cards.filter((_, i) => i % 2 === 0);
  const cardsB = cards.filter((_, i) => i % 2 === 1);
  const fineA = fineCards.filter((_, i) => i % 2 === 0);
  const fineB = fineCards.filter((_, i) => i % 2 === 1);
  const skirtA = skirtCards.filter((_, i) => i % 2 === 0);
  const skirtB = skirtCards.filter((_, i) => i % 2 === 1);

  const foliageA = makeInstanced(cardsA, 'v5-foliage-a', materialA);
  const foliageB = makeInstanced(cardsB, 'v5-foliage-b', materialB);
  const fineFoliageA = makeInstanced(fineA, 'v5-fine-a', materialA);
  const fineFoliageB = makeInstanced(fineB, 'v5-fine-b', materialB);
  const skirtFoliageA = makeInstanced(skirtA, 'v5-skirt-a', materialA);
  const skirtFoliageB = makeInstanced(skirtB, 'v5-skirt-b', materialB);
  group.add(foliageA, foliageB, fineFoliageA, fineFoliageB, skirtFoliageA, skirtFoliageB);

  // 枝条：实例化圆柱，保证侧面和近景能看到真实木质分叉。
  const branchGeometry = new THREE.CylinderGeometry(1, 1, 1, 5, 1, true);
  const branchMaterial = new THREE.MeshStandardMaterial({
    color: '#1c2118',
    roughness: 0.96,
    metalness: 0,
  });
  const branches = new THREE.InstancedMesh(branchGeometry, branchMaterial, branchSegments.length);
  branchSegments.forEach((segment, i) => {
    branches.setMatrixAt(i, segment.matrix);
    branches.setColorAt(i, segment.color);
  });
  branches.instanceMatrix.needsUpdate = true;
  if (branches.instanceColor) branches.instanceColor.needsUpdate = true;
  branches.frustumCulled = false;
  branches.name = 'v5-branches';
  group.add(branches);

  // 树芯只做遮挡，半径远小于枝叶，正常视角看不到圆锥轮廓。
  const profile = [];
  for (let i = 0; i <= 22; i += 1) {
    const t = i / 22;
    profile.push(new THREE.Vector2(Math.max(0.012, profileRadius(t) * 0.42), Math.max(0.58, yAt(t) - 0.03)));
  }
  const coreGeometry = new THREE.LatheGeometry(profile, 18);
  const coreMaterial = new THREE.MeshStandardMaterial({
    color: '#1d3824',
    roughness: 0.96,
    metalness: 0,
    side: THREE.DoubleSide,
    emissive: '#102b1a',
    emissiveIntensity: 0.55,
  });
  const core = new THREE.Mesh(coreGeometry, coreMaterial);
  core.name = 'v5-core';
  group.add(core);

  const trunkGeometry = new THREE.CylinderGeometry(0.14, 0.3, 0.78, 10, 2);
  const trunkMaterial = new THREE.MeshStandardMaterial({
    color: '#21160e',
    roughness: 0.97,
    metalness: 0,
  });
  const trunk = new THREE.Mesh(trunkGeometry, trunkMaterial);
  trunk.position.y = TREE.baseY + 0.34;
  trunk.name = 'v5-trunk';
  group.add(trunk);

  // 枝上积雪：少量扁雪团，落在上层枝条的枝背，不铺满整棵树。
  const snowGeometry = new THREE.SphereGeometry(1, 6, 4);
  const snowMaterial = new THREE.MeshStandardMaterial({
    color: '#e6f2f1',
    roughness: 0.9,
    metalness: 0,
    emissive: '#375355',
    emissiveIntensity: 0.26,
    flatShading: true,
  });
  const snowCount = Math.round(140 * density);
  const snowCaps = new THREE.InstancedMesh(snowGeometry, snowMaterial, Math.max(1, snowCount));
  for (let i = 0; i < snowCount; i += 1) {
    const seed = snowSeeds.length
      ? snowSeeds[random.int(0, snowSeeds.length - 1)]
      : { position: tips[random.int(0, tips.length - 1)].position };
    const s = random.range(0.055, 0.105);
    const m = new THREE.Matrix4().compose(
      seed.position.clone().add(new THREE.Vector3(random.range(-0.06, 0.06), random.range(0.015, 0.045), random.range(-0.06, 0.06))),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, random.range(0, TAU), 0)),
      new THREE.Vector3(s, s * random.range(0.2, 0.34), s * random.range(1.0, 1.65)),
    );
    snowCaps.setMatrixAt(i, m);
  }
  if (snowCount === 0) snowCaps.count = 0;
  snowCaps.instanceMatrix.needsUpdate = true;
  snowCaps.name = 'v5-snow-caps';
  group.add(snowCaps);

  return {
    group,
    foliage: foliageA,
    fineFoliage: fineFoliageA,
    branches,
    core,
    trunk,
    uniforms,
    tips,
    lightPoints,
    branchCount: branchSegments.length,
    cardCount: cards.length + fineCards.length,
    sprayCount: needleSprays.length,
    getInstanceStats() {
      return {
        foliageCards: { visible: foliageA.count + foliageB.count, total: cardsA.length + cardsB.length },
        fineCards: { visible: fineFoliageA.count + fineFoliageB.count, total: fineA.length + fineB.length },
        skirtCards: { visible: skirtFoliageA.count + skirtFoliageB.count, total: skirtA.length + skirtB.length },
        needles: { visible: needleMesh.count, total: needleSprays.length },
        branches: { visible: branches.count, total: branchSegments.length },
      };
    },
    scheme: 'v5',
    ready,
    texturePromise: Promise.all([promiseA, promiseB]),
    get textureState() {
      return {
        a: { ready: textureA !== fallbackA, fallback: textureA === fallbackA, width: textureA?.image?.width || 0 },
        b: { ready: textureB !== fallbackB, fallback: textureB === fallbackB, width: textureB?.image?.width || 0 },
      };
    },
    getTextureSnapshot() {
      return [
        { name: 'fir-tuft-a', map: materialA.map, fallback: textureA === fallbackA },
        { name: 'fir-tuft-b', map: materialB.map, fallback: textureB === fallbackB },
      ].map((item) => ({
        name: item.name,
        fallback: item.fallback,
        width: item.map?.image?.width || 0,
        height: item.map?.image?.height || 0,
        complete: item.map?.image?.complete ?? null,
      }));
    },
    setNeedleRatio(ratio, bodyOverride = null) {
      const r = clamp(ratio, 0.55, 1);
      // The two large foliage meshes hold tens of thousands of tiny cards.
      // On the light tier, trimming them is far cheaper than blurring the
      // canvas: the outer silhouette stays because cards are distributed
      // evenly over the whole crown, not only at the tips.
      const bodyRatio = bodyOverride == null ? (r < 0.95 ? r : 1) : clamp(bodyOverride, 0.45, 1);
      foliageA.count = Math.max(4000, Math.floor(cardsA.length * bodyRatio));
      foliageB.count = Math.max(4000, Math.floor(cardsB.length * bodyRatio));
      // Needle sprays are a detail layer on top of the large foliage cards,
      // not the silhouette itself. On the light tier V8 only removed 16%,
      // which left ~147k triangles of tiny needles on a 390px phone. The
      // cards keep the silhouette; the spray layer can genuinely follow the
      // requested ratio without making the crown thin.
      needleMesh.count = Math.max(200, Math.floor(needleSprays.length * r));
      // Bare branch cylinders are almost completely covered by foliage at
      // normal viewing distance. Trim the least visible subset on light tier.
      branches.count = Math.max(1200, Math.floor(branchSegments.length * (0.62 + 0.38 * r)));
      const fineRatio = 0.6 + 0.4 * r;
      fineFoliageA.count = Math.max(1800, Math.floor(fineA.length * fineRatio));
      fineFoliageB.count = Math.max(1800, Math.floor(fineB.length * fineRatio));
      // The base is never trimmed below 92%: it is the layer that hides bare
      // branch ends, and costs only ~1k triangles.
      skirtFoliageA.count = Math.max(10, Math.floor(skirtA.length * Math.max(0.92, r)));
      skirtFoliageB.count = Math.max(10, Math.floor(skirtB.length * Math.max(0.92, r)));
      snowCaps.count = Math.min(snowCount, Math.max(12, Math.floor(snowCount * (0.55 + 0.45 * r))));
    },
    setWave(y = -20, strength = 0) {
      uniforms.uWaveY.value = Number.isFinite(y) ? y : -20;
      uniforms.uWaveStrength.value = clamp(Number(strength) || 0, 0, 2.2);
    },
    setWarm(value) {
      uniforms.uWarm.value = clamp(value, 0, 1);
    },
    setBulbWarm(value) {
      uniforms.uBulbWarm.value = clamp(Number(value) || 0, 0, 1.6);
    },
    update(time) {
      uniforms.uTime.value = time;
    },
    dispose() {
      [foliageA, foliageB, fineFoliageA, fineFoliageB, skirtFoliageA, skirtFoliageB, branches, snowCaps].forEach((mesh) => mesh.geometry.dispose());
      needleGeometry.dispose();
      needleMaterial.dispose();
      materialA.dispose();
      materialB.dispose();
      const maps = new Set([textureA, textureB, fallbackA, fallbackB]);
      for (const texture of maps) texture?.dispose?.();
      branchMaterial.dispose();
      coreGeometry.dispose();
      coreMaterial.dispose();
      trunkGeometry.dispose();
      trunkMaterial.dispose();
      snowMaterial.dispose();
    },
  };
}


