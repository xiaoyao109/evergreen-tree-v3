import * as THREE from 'three';
import { config } from '../config.js';
import { makeRandom } from '../utils/math.js';

/**
 * V5 飘雪
 * ---------------------------------------------------------------------------
 * 三层雪：远景细密、中景是主降雪、近景少量柔焦。
 * 每层使用独立的半径、速度、尺寸和透明度；setRate() 真正进入时间累积，
 * reduced-motion 和低画质不再只是“少画几个点”。
 */

const vertexShader = /* glsl */ `
  attribute float aSpeed;
  attribute float aPhase;
  attribute float aSize;
  attribute float aOpacity;
  attribute float aWarm;
  attribute vec3 aTint;

  uniform float uTime;
  uniform float uViewScale;
  uniform float uSizeMul;
  uniform float uOpacity;
  uniform float uWarm;
  uniform float uMaxSize;

  varying float vAlpha;
  varying vec3 vTint;

  void main() {
    float span = 16.0;
    float fall = mod(position.y - uTime * aSpeed, span);
    vec3 p = position;
    p.y = fall;
    p.x += sin(uTime * 0.21 + aPhase) * 0.42 + sin(uTime * 0.07 + aPhase * 2.0) * 0.3;
    p.z += cos(uTime * 0.16 + aPhase * 1.27) * 0.34;
    p.x += sin(uTime * 0.55 + p.y * 0.6 + aPhase) * 0.06;

    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    float depth = max(1.0, -mv.z);
    gl_PointSize = clamp(aSize * uSizeMul * uViewScale / depth, 1.0, uMaxSize);
    float nearFade = smoothstep(1.2, 3.2, depth);
    float farFade = 1.0 - smoothstep(30.0, 48.0, depth);
    float topFade = smoothstep(0.0, 1.1, fall) * (1.0 - smoothstep(span - 2.3, span, fall));
    vAlpha = aOpacity * uOpacity * nearFade * farFade * topFade;
    vTint = mix(aTint, vec3(1.0, 0.72, 0.43), aWarm * uWarm);
    gl_Position = projectionMatrix * mv;
  }
`;

const fragmentShader = /* glsl */ `
  precision highp float;

  varying float vAlpha;
  varying vec3 vTint;

  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float d = length(p);
    if (d > 0.5) discard;
    float soft = 1.0 - smoothstep(0.03, 0.5, d);
    float core = exp(-d * 8.0);
    gl_FragColor = vec4(vTint * (0.82 + core * 0.35), soft * vAlpha);
  }
`;

function buildGeometry(count, seed, { near = false, far = false } = {}) {
  const random = makeRandom(seed);
  const position = new Float32Array(count * 3);
  const speed = new Float32Array(count);
  const phase = new Float32Array(count);
  const size = new Float32Array(count);
  const opacity = new Float32Array(count);
  const warm = new Float32Array(count);
  const tint = new Float32Array(count * 3);

  for (let i = 0; i < count; i += 1) {
    const radius = far ? random.range(18, 58) : near ? random.range(1.2, 4.2) : random.range(3.6, 18);
    const angle = random.range(0, Math.PI * 2);
    position[i * 3] = Math.cos(angle) * radius;
    position[i * 3 + 1] = random.range(0, 16);
    position[i * 3 + 2] = Math.sin(angle) * radius - 2;
    speed[i] = far ? random.range(0.35, 0.72) : near ? random.range(0.12, 0.28) : random.range(0.42, 0.95);
    phase[i] = random.range(0, Math.PI * 2);
    size[i] = far ? random.range(0.03, 0.055) : near ? random.range(0.03, 0.058) : random.range(0.03, 0.062);
    opacity[i] = far ? random.range(0.24, 0.48) : near ? random.range(0.10, 0.2) : random.range(0.22, 0.42);
    const cold = new THREE.Color(far ? '#b8d4da' : '#edf7f6');
    const c = cold.clone().lerp(new THREE.Color('#fff0da'), near ? 0.2 : random.range(0, 0.08));
    tint[i * 3] = c.r;
    tint[i * 3 + 1] = c.g;
    tint[i * 3 + 2] = c.b;
    const dist = Math.hypot(position[i * 3], position[i * 3 + 2]);
    warm[i] = far ? 0 : Math.max(0, 1 - dist / 15) * random.range(0.2, 0.9);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setAttribute('aSpeed', new THREE.BufferAttribute(speed, 1));
  geometry.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  geometry.setAttribute('aOpacity', new THREE.BufferAttribute(opacity, 1));
  geometry.setAttribute('aWarm', new THREE.BufferAttribute(warm, 1));
  geometry.setAttribute('aTint', new THREE.BufferAttribute(tint, 3));
  return geometry;
}

export function createSnow(quality = 1) {
  const group = new THREE.Group();
  group.name = 'snow-v5';
  const q = Math.min(1.15, Math.max(0.45, quality));
  const counts = {
    far: Math.round(1900 * q),
    mid: Math.round(1150 * q),
    near: Math.round(48 * q),
  };
  const farGeometry = buildGeometry(counts.far, 61, { far: true });
  const midGeometry = buildGeometry(counts.mid, 89, {});
  const nearGeometry = buildGeometry(counts.near, 137, { near: true });
  const fallTime = { value: 0 };

  const makeMaterial = (opacity, sizeMul, warm, maxSize) =>
    new THREE.ShaderMaterial({
      uniforms: {
        uTime: fallTime,
        uViewScale: { value: 1000 },
        uSizeMul: { value: sizeMul },
        uOpacity: { value: opacity },
        uWarm: { value: warm },
        uMaxSize: { value: maxSize },
      },
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

  const farMaterial = makeMaterial(0.72, 0.86, 0.0, 3.2);
  const midMaterial = makeMaterial(0.58, 0.78, 0.3, 4.8);
  const nearMaterial = makeMaterial(0.4, 1.0, 0.3, 10);

  const far = new THREE.Points(farGeometry, farMaterial);
  far.name = 'snow-far';
  far.frustumCulled = false;
  const mid = new THREE.Points(midGeometry, midMaterial);
  mid.name = 'snow-mid';
  mid.frustumCulled = false;
  const near = new THREE.Points(nearGeometry, nearMaterial);
  near.name = 'snow-near';
  near.frustumCulled = false;
  group.add(far, mid, near);

  return {
    group,
    far,
    mid,
    near,
    count: counts.far + counts.mid + counts.near,
    nearCount: counts.near,
    rate: 1,
    targetRate: 1,
    setDensity(fraction) {
      const f = Math.min(1, Math.max(0.2, fraction));
      farGeometry.setDrawRange(0, Math.max(1, Math.floor(counts.far * f)));
      midGeometry.setDrawRange(0, Math.max(1, Math.floor(counts.mid * f)));
      nearGeometry.setDrawRange(0, Math.max(1, Math.floor(counts.near * Math.max(0.55, f))));
    },
    update(dt, camera, heightPx, timeScale = 1) {
      this.rate += (this.targetRate - this.rate) * Math.min(1, dt * 2.2);
      fallTime.value += dt * timeScale * this.rate;
      const fov = THREE.MathUtils.degToRad(camera.fov);
      const viewScale = heightPx / (2 * Math.tan(fov / 2));
      for (const material of [farMaterial, midMaterial, nearMaterial]) {
        material.uniforms.uViewScale.value = viewScale;
      }
      // 近景雪跟着相机走，才会像镜头前的虚焦雪片，而不是树脚下一圈小点。
      near.position.set(camera.position.x, 0, camera.position.z);
      midMaterial.uniforms.uOpacity.value = 0.92 + Math.sin(fallTime.value * 0.7) * 0.05;
    },
    setRate(target) {
      this.targetRate = Math.min(1.6, Math.max(0.05, target));
    },
    dispose() {
      farGeometry.dispose();
      midGeometry.dispose();
      nearGeometry.dispose();
      farMaterial.dispose();
      midMaterial.dispose();
      nearMaterial.dispose();
    },
  };
}
