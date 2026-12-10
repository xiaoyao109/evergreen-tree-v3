import * as THREE from 'three';
import { config } from '../config.js';
import { clamp, lerp, makeRandom } from '../utils/math.js';
import { TREE, profileRadius, yAt } from './treeShape.js';
import { buildSkeleton } from './needleTree.js';

/**
 * V4 树冠：真实冷杉枝叶影像簇 + 多层枝叶体积 + 细枝剪影。
 *
 * V3 的根因不是实例数量，而是所有针叶都贴着细枝骨架，枝层之间没有
 * 独立的体积。V4 把树冠拆成三种承担不同距离的层：
 *   1. 外层枝叶簇：真实冷杉枝条照片合成的簇状 alpha 卡片，负责第一眼轮廓；
 *   2. 中间层枝叶：径向/切向交错，填满枝层之间的大空隙；
 *   3. 内层暗枝叶与树芯：任何角度都看不到天空或光滑光锥。
 * 卡片尺度控制在一簇 4–6 根小枝，不再是一整根大枝条贴在树上。
 */

const TAU = Math.PI * 2;

const VERT_PARS = /* glsl */ `
  attribute vec4 aSeed;
  uniform float uTime;
  uniform float uSway;
  varying vec3 vTreePos;
`;

const VERT_PROJECT = /* glsl */ `
  vec4 treePos = instanceMatrix * vec4( transformed, 1.0 );
  float swayAmp = uSway * 0.011 * smoothstep( 0.45, 3.4, length( treePos.xz ) ) * ( 0.35 + 0.65 * aSeed.y );
  float swayPhase = uTime * 0.62 + treePos.y * 0.48 + aSeed.x * 6.2831853;
  treePos.x += sin( swayPhase ) * swayAmp;
  treePos.z += cos( swayPhase * 0.87 + 1.4 ) * swayAmp * 0.78;
  vTreePos = treePos.xyz;
  vec4 mvPosition = modelViewMatrix * treePos;
  gl_Position = projectionMatrix * mvPosition;
`;

const FRAG_PARS = /* glsl */ `
  uniform float uWave;
  uniform float uWaveStrength;
  uniform float uWarm;
  varying vec3 vTreePos;
`;

const FRAG_GLOW = /* glsl */ `
  {
    float dw = ( vTreePos.y - uWave ) / 0.58;
    float wave = exp( - dw * dw ) * uWaveStrength;
    totalEmissiveRadiance += vec3( 1.0, 0.62, 0.28 ) * diffuseColor.rgb * wave * 3.2;
    totalEmissiveRadiance += diffuseColor.rgb * uWarm * 0.20;
  }
`;

function makeCardGeometry() {
  return new THREE.PlaneGeometry(1, 1, 1, 1);
}

function addCard(list, {
  position,
  normal,
  tangent,
  width,
  height,
  tint,
  roll = 0,
  seed = 0,
  flip = false,
}) {
  const z = normal.clone().normalize();
  const x = tangent.clone().sub(z.clone().multiplyScalar(tangent.dot(z)));
  if (x.lengthSq() < 1e-6) x.set(1, 0, 0);
  x.normalize();
  const y = new THREE.Vector3().crossVectors(z, x).normalize();
  if (roll) {
    x.applyAxisAngle(z, roll);
    y.applyAxisAngle(z, roll);
  }
  if (flip) x.multiplyScalar(-1);
  const m = new THREE.Matrix4().makeBasis(
    x.multiplyScalar(width),
    y.multiplyScalar(height),
    z,
  );
  m.setPosition(position);
  list.push({ matrix: m, color: tint, seed });
}

function colorFor(t, random, inner = false) {
  const color = new THREE.Color();
  if (inner) {
    color.setHSL(0.335 + random.range(-0.012, 0.012), 0.16, random.range(0.34, 0.48));
  } else {
    // 纹理本身已经是深绿，实例色只做轻微的明暗/色相变化；
    // 不再整体乘一层暗绿，否则近看会变成一片死黑的苔藓。
    color.setHSL(0.335 + random.range(-0.018, 0.02), 0.13, random.range(0.7, 0.92));
  }
  // 顶部略亮，底部略深，模拟树冠的自然受光
  if (t > 0.55) color.offsetHSL(0, 0, (t - 0.55) * 0.08);
  return color;
}

/**
 * @param {object} options
 * @param {number} options.density 0.6–1.15，低画质只减少最细小的近景枝叶
 */
export function buildV4Tree(options = {}) {
  const density = clamp(options.density ?? 1, 0.6, 1.2);
  const random = makeRandom(options.seed ?? 20261225);
  const { tips } = buildSkeleton(options.seed ?? 20261225);
  const cards = [];
  const fine = [];

  const layers = 31;
  for (let layer = 0; layer < layers; layer += 1) {
    const t = (layer + 0.55) / layers;
    const y = yAt(t);
    const r = profileRadius(t);
    const ring = Math.max(11, Math.round(lerp(38, 15, Math.pow(t, 0.72)) * density));
    const phase = layer * 2.399963 + random.range(-0.18, 0.18);
    const cardWidth = 0.78 + Math.min(0.2, r * 0.06);

    for (let i = 0; i < ring; i += 1) {
      const angle = phase + (i / ring) * TAU + random.range(-0.08, 0.08);
      const radial = new THREE.Vector3(Math.sin(angle), 0, Math.cos(angle));
      const tangent = new THREE.Vector3(Math.cos(angle), 0, -Math.sin(angle));

      // 外层主枝叶：像真实冷杉的层积枝盘，叶片横向铺开、微微下倾。
      // 关键不是“再多几片”，而是让卡片法线朝上、枝轴朝外，形成层层叠加的
      // 水平枝盘，而不是围成一圈竖直纸墙（那是 V4 早期横向分层的根因）。
      for (let k = 0; k < 2; k += 1) {
        const rr = r * (k === 0 ? random.range(0.92, 1.04) : random.range(0.72, 0.9));
        const yy = y + random.range(-0.4, 0.4) - (1 - rr / Math.max(r, 0.05)) * 0.05;
        const width = cardWidth * random.range(0.84, 1.14);
        const normal = new THREE.Vector3(
          radial.x * random.range(0.12, 0.3),
          random.range(0.78, 1.0),
          radial.z * random.range(0.12, 0.3),
        ).normalize();
        const flow = radial.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), random.range(-0.22, 0.22));
        const tint = colorFor(t, random);
        addCard(cards, {
          position: new THREE.Vector3(radial.x * rr, yy, radial.z * rr),
          normal,
          tangent: flow,
          width,
          height: width * random.range(0.5, 0.64),
          tint,
          roll: random.range(-0.5, 0.5),
          seed: random.next(),
          flip: random.next() < 0.5,
        });

        // 侧向剪影片：少数竖直交叉卡，保证平视和侧面仍有蓬松边缘，
        // 占比控制在三分之一左右，避免重新变成纸墙。
        if (random.next() < 0.46) {
          const sideAngle = random.range(-0.5, 0.5);
          addCard(cards, {
            position: new THREE.Vector3(radial.x * rr * 1.01, yy + random.range(-0.1, 0.06), radial.z * rr * 1.01),
            normal: new THREE.Vector3(radial.x, random.range(-0.22, 0.22), radial.z).normalize(),
            tangent: tangent.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), sideAngle),
            width: width * random.range(0.48, 0.68),
            height: width * random.range(0.46, 0.58),
            tint: tint.clone().multiplyScalar(random.range(0.8, 0.96)),
            roll: random.range(-0.5, 0.5),
            seed: random.next(),
            flip: random.next() < 0.5,
          });
        }
      }

      // 中间层：同样以水平枝盘填体积，位置压在外层下面半层，
      // 形成从内到外连续的枝叶厚度，而不是把内部留成黑洞。
      for (let innerCard = 0; innerCard < 2; innerCard += 1) {
        if (random.next() > 0.64) continue;
        const rr = r * random.range(0.36, 0.86);
        const normal = new THREE.Vector3(
          radial.x * random.range(0.18, 0.42),
          random.range(0.55, 0.9),
          radial.z * random.range(0.18, 0.42),
        ).normalize();
        const width = cardWidth * random.range(0.86, 1.06);
        addCard(cards, {
          position: new THREE.Vector3(radial.x * rr, y + random.range(-0.3, 0.06), radial.z * rr),
          normal,
          tangent: radial.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), random.range(-0.3, 0.3)),
          width,
          height: width * random.range(0.5, 0.64),
          tint: colorFor(t, random, true).multiplyScalar(1.55),
          roll: random.range(-0.4, 0.4),
          seed: random.next(),
          flip: random.next() < 0.5,
        });
      }

      // 近景细枝：插在枝尖和枝层边缘，打散大卡片的重复感
      if (random.next() < 0.9) {
        const rr = r * random.range(0.9, 1.07);
        const width = random.range(0.28, 0.46);
        addCard(fine, {
          position: new THREE.Vector3(
            radial.x * rr,
            y - random.range(0.02, 0.14),
            radial.z * rr,
          ),
          normal: new THREE.Vector3(radial.x, random.range(-0.4, 0.4), radial.z).normalize(),
          tangent: tangent.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), random.range(-0.6, 0.6)),
          width,
          height: width * random.range(0.58, 0.8),
          tint: colorFor(t, random).multiplyScalar(random.range(0.86, 1.05)),
          roll: random.range(-0.6, 0.6),
          seed: random.next(),
          flip: random.next() < 0.5,
        });
      }
    }
  }

  // 底部裙枝：真实冷杉最下层枝条会下垂接近雪面，遮住树干与树芯。
  // 这一圈不参与“加密”，只负责把底部从黑色木桩变成有重量的枝摆。
  for (let i = 0; i < 24; i += 1) {
    const angle = (i / 24) * TAU + random.range(-0.09, 0.09);
    const rr = random.range(1.7, 2.35);
    const width = random.range(0.95, 1.35);
    addCard(cards, {
      position: new THREE.Vector3(Math.sin(angle) * rr, random.range(0.3, 0.68), Math.cos(angle) * rr),
      normal: new THREE.Vector3(Math.sin(angle) * 0.2, 1, Math.cos(angle) * 0.2).normalize(),
      tangent: new THREE.Vector3(Math.cos(angle), 0, -Math.sin(angle)),
      width,
      height: width * random.range(0.46, 0.6),
      tint: colorFor(0.05, random).multiplyScalar(0.9),
      roll: random.range(-0.4, 0.4),
      seed: random.next(),
      flip: random.next() < 0.5,
    });
  }

  // 第二圈更低的裙枝：把树干根部和树芯底部完全盖住。
  for (let i = 0; i < 20; i += 1) {
    const angle = (i / 20) * TAU + random.range(-0.12, 0.12);
    const rr = random.range(1.35, 2.35);
    const width = random.range(1.0, 1.4);
    addCard(cards, {
      position: new THREE.Vector3(Math.sin(angle) * rr, random.range(0.1, 0.3), Math.cos(angle) * rr),
      normal: new THREE.Vector3(Math.sin(angle) * 0.16, 1, Math.cos(angle) * 0.16).normalize(),
      tangent: new THREE.Vector3(Math.cos(angle), 0, -Math.sin(angle)),
      width,
      height: width * random.range(0.44, 0.56),
      tint: colorFor(0.02, random, true).multiplyScalar(1.05),
      roll: random.range(-0.35, 0.35),
      seed: random.next(),
      flip: random.next() < 0.5,
    });
  }

  // 枝尖：故意越过外轮廓 6–14%，把平滑锥形边缘打碎成真实枝梢
  for (let i = 0; i < 190; i += 1) {
    const t = random.range(0.03, 0.93);
    const r = profileRadius(t);
    const angle = random.range(0, TAU);
    const rr = r * random.range(1.0, 1.16);
    const width = random.range(0.3, 0.52);
    addCard(fine, {
      position: new THREE.Vector3(
        Math.sin(angle) * rr,
        yAt(t) + random.range(-0.2, 0.16),
        Math.cos(angle) * rr,
      ),
      normal: new THREE.Vector3(
        Math.sin(angle),
        random.range(-0.45, 0.35),
        Math.cos(angle),
      ).normalize(),
      tangent: new THREE.Vector3(Math.cos(angle), 0, -Math.sin(angle)),
      width,
      height: width * random.range(0.52, 0.76),
      tint: colorFor(t, random).multiplyScalar(random.range(0.9, 1.08)),
      roll: random.range(-0.7, 0.7),
      seed: random.next(),
      flip: random.next() < 0.5,
    });
  }

  // 层间补枝：不规则地插在两层之间，打断水平分层线
  for (let i = 0; i < 380; i += 1) {
    const t = random.range(0.02, 0.94);
    const r = profileRadius(t);
    const angle = random.range(0, TAU);
    const rr = r * random.range(0.82, 1.0);
    const width = random.range(0.5, 0.82) * (0.75 + Math.min(0.25, r * 0.06));
    addCard(cards, {
      position: new THREE.Vector3(
        Math.sin(angle) * rr,
        yAt(t) + random.range(-0.52, 0.52),
        Math.cos(angle) * rr,
      ),
      normal: new THREE.Vector3(
        Math.sin(angle),
        random.range(-0.4, 0.45),
        Math.cos(angle),
      ).normalize(),
      tangent: new THREE.Vector3(Math.cos(angle), 0, -Math.sin(angle)),
      width,
      height: width * random.range(0.46, 0.64),
      tint: colorFor(t, random),
      roll: random.range(-0.6, 0.6),
      seed: random.next(),
      flip: random.next() < 0.5,
    });
  }

  // 侧向主枝：垂直的径向长卡片，从侧面看就是伸出的真实枝条，
  // 负责打破“完美圆锥”的外轮廓。
  for (let i = 0; i < 52; i += 1) {
    const t = random.range(0.07, 0.88);
    const r = profileRadius(t);
    const angle = random.range(0, TAU);
    const radial = new THREE.Vector3(Math.sin(angle), 0, Math.cos(angle));
    const tangent = new THREE.Vector3(Math.cos(angle), 0, -Math.sin(angle));
    const length = random.range(0.9, 1.5) * (0.7 + Math.min(0.45, r * 0.13));
    addCard(fine, {
      position: new THREE.Vector3(
        radial.x * (r * 0.98 + length * 0.3),
        yAt(t) - random.range(0.08, 0.28),
        radial.z * (r * 0.98 + length * 0.3),
      ),
      // 法线朝切线方向：正面看是细线，转到侧面才展开成完整枝条
      normal: new THREE.Vector3(tangent.x, random.range(-0.1, 0.2), tangent.z).normalize(),
      tangent: radial,
      width: length,
      height: length * random.range(0.3, 0.45),
      tint: colorFor(t, random).multiplyScalar(random.range(0.88, 1.02)),
      roll: random.range(-0.16, 0.16),
      seed: random.next(),
      flip: random.next() < 0.5,
    });
  }

  // 树冠内部：暗色卡片填实，缝隙里只能看到深绿
  const innerCount = Math.round(420 * density);
  for (let i = 0; i < innerCount; i += 1) {
    const t = random.range(0.02, 0.93);
    const r = profileRadius(t);
    const angle = random.range(0, TAU);
    const rr = r * random.range(0.08, 0.6);
    const width = random.range(0.45, 0.78);
    addCard(cards, {
      position: new THREE.Vector3(
        Math.sin(angle) * rr,
        yAt(t) + random.range(-0.18, 0.18),
        Math.cos(angle) * rr,
      ),
      normal: new THREE.Vector3(
        Math.sin(angle) * random.range(0.4, 1),
        random.range(-0.6, 0.6),
        Math.cos(angle) * random.range(0.4, 1),
      ).normalize(),
      tangent: new THREE.Vector3(Math.cos(angle), 0, -Math.sin(angle)),
      width,
      height: width * random.range(0.55, 0.75),
      tint: colorFor(t, random, true),
      roll: random.range(-0.9, 0.9),
      seed: random.next(),
      flip: random.next() < 0.5,
    });
  }

  // 树尖：细密小枝收束，不用一个大圆锥封顶
  for (let i = 0; i < 34; i += 1) {
    const angle = random.range(0, TAU);
    const rr = random.range(0.01, 0.1);
    const width = random.range(0.16, 0.3);
    addCard(fine, {
      position: new THREE.Vector3(
        Math.sin(angle) * rr,
        TREE.baseY + TREE.height - random.range(0.05, 0.6),
        Math.cos(angle) * rr,
      ),
      normal: new THREE.Vector3(Math.sin(angle), random.range(0.2, 0.8), Math.cos(angle)).normalize(),
      tangent: new THREE.Vector3(Math.cos(angle), 0, -Math.sin(angle)),
      width,
      height: width * random.range(0.7, 1),
      tint: colorFor(0.9, random).multiplyScalar(1.06),
      roll: random.range(-0.9, 0.9),
      seed: random.next(),
      flip: random.next() < 0.5,
    });
  }

  const group = new THREE.Group();
  group.name = 'tree';

  const load = (name) => {
    const texture = new THREE.TextureLoader().load(
      new URL(`../assets/v4/${name}`, import.meta.url).href,
    );
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    return texture;
  };
  const textureA = load('fir-cluster-a.webp');
  const textureB = load('fir-cluster-b.webp');

  const uniforms = {
    uTime: { value: 0 },
    uSway: { value: 1 },
    uWave: { value: -20 },
    uWaveStrength: { value: 0 },
    uWarm: { value: 0 },
  };

  function makeMaterial(map, key) {
    const material = new THREE.MeshStandardMaterial({
      map,
      color: '#ffffff',
      alphaTest: 0.34,
      alphaToCoverage: false,
      transparent: false,
      side: THREE.DoubleSide,
      roughness: 0.82,
      metalness: 0.01,
      envMapIntensity: 0.55,
      emissive: new THREE.Color('#123522'),
      emissiveIntensity: 0.7,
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
    material.customProgramCacheKey = () => `evergreen-v4-${key}`;
    return material;
  }

  const materialA = makeMaterial(textureA, 'a');
  const materialB = makeMaterial(textureB, 'b');

  function makeInstanced(list, name, material) {
    const geometry = makeCardGeometry();
    const mesh = new THREE.InstancedMesh(geometry, material, list.length);
    const seeds = new Float32Array(list.length * 4);
    list.forEach((item, i) => {
      mesh.setMatrixAt(i, item.matrix);
      mesh.setColorAt(i, item.color);
      seeds[i * 4] = item.seed;
      seeds[i * 4 + 1] = random.next();
      seeds[i * 4 + 2] = 0.5;
      seeds[i * 4 + 3] = random.next();
    });
    geometry.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor.needsUpdate = true;
    mesh.frustumCulled = false;
    mesh.name = name;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    return mesh;
  }

  const cardsA = cards.filter((_, i) => i % 2 === 0);
  const cardsB = cards.filter((_, i) => i % 2 === 1);
  const fineA = fine.filter((_, i) => i % 2 === 0);
  const fineB = fine.filter((_, i) => i % 2 === 1);

  const foliageA = makeInstanced(cardsA, 'foliage-a', materialA);
  const foliageB = makeInstanced(cardsB, 'foliage-b', materialB);
  const fineFoliageA = makeInstanced(fineA, 'fine-foliage-a', materialA);
  const fineFoliageB = makeInstanced(fineB, 'fine-foliage-b', materialB);
  group.add(foliageA, foliageB, fineFoliageA, fineFoliageB);

  // 深色内芯：藏在枝叶后面，低画质时也不会透出天空
  const profile = [];
  const steps = 28;
  for (let i = 0; i <= steps; i += 1) {
    const s = i / steps;
    // 树芯只负责中上部的遮挡，不延伸到雪面，避免底部露出深色圆锥。
    profile.push(new THREE.Vector2(Math.max(0.015, profileRadius(s) * 0.5), Math.max(0.62, yAt(s) - 0.04)));
  }
  const coreGeometry = new THREE.LatheGeometry(profile, 20);
  const coreMaterial = new THREE.MeshStandardMaterial({
    // 树芯是“被枝叶遮住的深绿体积”，不是黑洞。
    color: '#123123',
    roughness: 0.98,
    metalness: 0,
    side: THREE.DoubleSide,
    emissive: '#071a10',
    emissiveIntensity: 0.55,
  });
  const core = new THREE.Mesh(coreGeometry, coreMaterial);
  core.name = 'tree-core';
  group.add(core);

  const trunkHeight = 0.95;
  const trunkGeometry = new THREE.CylinderGeometry(0.16, 0.26, trunkHeight, 10, 3);
  const trunkMaterial = new THREE.MeshStandardMaterial({
    color: '#1a120c',
    roughness: 0.96,
    metalness: 0,
  });
  const trunk = new THREE.Mesh(trunkGeometry, trunkMaterial);
  trunk.position.y = TREE.baseY + trunkHeight * 0.5 - 0.08;
  trunk.name = 'tree-trunk';
  group.add(trunk);

  return {
    group,
    foliage: foliageA,
    fineFoliage: fineFoliageA,
    core,
    trunk,
    uniforms,
    tips,
    scheme: 'v4',
    cardCount: cards.length + fine.length,
    setNeedleRatio(ratio) {
      // 质量档不改变树冠体积：只收掉最细的一层近景小枝。
      const r = clamp(ratio, 0.65, 1);
      fineFoliageA.count = Math.max(20, Math.floor(fineA.length * r));
      fineFoliageB.count = Math.max(20, Math.floor(fineB.length * r));
    },
    setWave(y, strength) {
      uniforms.uWave.value = y;
      uniforms.uWaveStrength.value = strength;
    },
    setWarm(value) {
      uniforms.uWarm.value = clamp(value, 0, 1);
    },
    update(time) {
      uniforms.uTime.value = time;
    },
    dispose() {
      [foliageA, foliageB, fineFoliageA, fineFoliageB].forEach((mesh) => mesh.geometry.dispose());
      materialA.dispose();
      materialB.dispose();
      textureA.dispose();
      textureB.dispose();
      coreGeometry.dispose();
      coreMaterial.dispose();
      trunkGeometry.dispose();
      trunkMaterial.dispose();
    },
  };
}
