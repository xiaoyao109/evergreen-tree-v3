import * as THREE from 'three';
import { config } from '../config.js';
import { makeRandom } from '../utils/math.js';

const vertexShader = /* glsl */ `
  attribute float aSpeed;
  attribute float aPhase;
  attribute float aSize;
  attribute float aOpacity;
  attribute vec3 aTint;

  uniform float uTime;
  uniform float uViewScale;
  uniform float uSizeMul;
  uniform float uOpacity;

  varying float vAlpha;
  varying vec3 vTint;

  void main() {
    float fall = mod(position.y - uTime * aSpeed, 12.0);
    vec3 p = position;
    p.y = fall;
    p.x += sin(uTime * 0.16 + aPhase) * 0.55;
    p.z += cos(uTime * 0.12 + aPhase * 1.4) * 0.4;

    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = clamp(aSize * uSizeMul * uViewScale / max(1.0, -mv.z), 1.0, 58.0);
    float depthFade = 0.55 + 0.45 * smoothstep(26.0, 7.0, -mv.z);
    vAlpha = aOpacity * uOpacity * depthFade * smoothstep(0.0, 1.4, fall) * smoothstep(12.0, 9.2, fall);
    vAlpha *= smoothstep(1.1, 3.2, -mv.z);
    vTint = aTint;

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
    float soft = smoothstep(0.5, 0.06, d);
    gl_FragColor = vec4(vTint, soft * vAlpha);
  }
`;

function buildGeometry(count, seed, nearOnly = false) {
  const random = makeRandom(seed);
  const position = new Float32Array(count * 3);
  const speed = new Float32Array(count);
  const phase = new Float32Array(count);
  const size = new Float32Array(count);
  const opacity = new Float32Array(count);
  const tint = new Float32Array(count * 3);

  for (let i = 0; i < count; i += 1) {
    const radius = nearOnly ? random.range(2.5, 6.4) : random.range(1.2, 8.6);
    const angle = random.range(0, Math.PI * 2);
    position[i * 3] = Math.cos(angle) * radius;
    position[i * 3 + 1] = random.range(0, 12);
    position[i * 3 + 2] = Math.sin(angle) * radius;
    speed[i] = nearOnly ? random.range(0.18, 0.34) : random.range(0.22, 0.62);
    phase[i] = random.range(0, Math.PI * 2);
    size[i] = nearOnly ? random.range(0.011, 0.024) : random.range(0.009, 0.026);
    opacity[i] = nearOnly ? random.range(0.045, 0.085) : random.range(0.2, 0.55);

    const cold = new THREE.Color('#dfeef0');
    const warm = new THREE.Color(config.theme.warm);
    const c = cold.clone().lerp(warm, nearOnly ? 0.28 : random.range(0, 0.12));
    tint[i * 3] = c.r;
    tint[i * 3 + 1] = c.g;
    tint[i * 3 + 2] = c.b;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setAttribute('aSpeed', new THREE.BufferAttribute(speed, 1));
  geometry.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  geometry.setAttribute('aOpacity', new THREE.BufferAttribute(opacity, 1));
  geometry.setAttribute('aTint', new THREE.BufferAttribute(tint, 3));
  return geometry;
}

export function createSnow(quality = 1) {
  const group = new THREE.Group();
  group.name = 'snow';

  const count = Math.round(1250 * quality * (config.options.snow ?? 1));
  const nearCount = Math.round(14 * quality);

  const geometry = buildGeometry(count, 61, false);
  const nearGeometry = buildGeometry(nearCount, 89, true);

  const fallTime = { value: 0 };

  const makeMaterial = (opacity, sizeMul) =>
    new THREE.ShaderMaterial({
      uniforms: {
        uTime: fallTime,
        uViewScale: { value: 1000 },
        uSizeMul: { value: sizeMul },
        uOpacity: { value: opacity },
      },
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

  const snowMaterial = makeMaterial(1, 1);
  const nearMaterial = makeMaterial(0.8, 1);

  const snow = new THREE.Points(geometry, snowMaterial);
  snow.name = 'snow-main';
  snow.frustumCulled = false;

  const near = new THREE.Points(nearGeometry, nearMaterial);
  near.name = 'snow-near';
  near.frustumCulled = false;

  group.add(snow, near);

  return {
    group,
    snow,
    near,
    count,
    nearCount,
    rate: 1,
    targetRate: 1,
    setDensity(fraction) {
      const f = Math.min(1, Math.max(0.2, fraction));
      geometry.setDrawRange(0, Math.max(1, Math.floor(count * f)));
      nearGeometry.setDrawRange(0, Math.max(1, Math.floor(nearCount * f)));
    },
    update(dt, camera, heightPx, timeScale = 1) {
      fallTime.value += dt * timeScale;
      const fov = THREE.MathUtils.degToRad(camera.fov);
      const viewScale = heightPx / (2 * Math.tan(fov / 2));
      snowMaterial.uniforms.uViewScale.value = viewScale;
      nearMaterial.uniforms.uViewScale.value = viewScale;
    },
    setRate(target) {
      this.targetRate = target;
    },
    dispose() {
      geometry.dispose();
      nearGeometry.dispose();
      snowMaterial.dispose();
      nearMaterial.dispose();
    },
  };
}
