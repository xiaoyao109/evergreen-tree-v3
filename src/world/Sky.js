import * as THREE from 'three';
import { config } from '../config.js';
import { shared } from '../core/shared.js';

const vertexShader = /* glsl */ `
  varying vec3 vDir;

  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  precision highp float;

  uniform vec3 uTop;
  uniform vec3 uHorizon;
  uniform vec3 uHaze;
  uniform vec3 uWarm;
  uniform vec3 uCool;
  uniform float uTime;
  uniform float uEgg;

  varying vec3 vDir;

  float hash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  void main() {
    vec3 dir = normalize(vDir);
    float height = dir.y;

    vec3 color = mix(uHorizon, uTop, smoothstep(-0.08, 0.62, height));

    // haze sitting on the horizon, as if a town were buried in fog
    float haze = exp(-abs(height) * 8.0);
    color += uHaze * haze * 0.45;

    // slow aurora curtains
    float azimuth = atan(dir.z, dir.x);
    float band = 0.5 + 0.5 * sin(azimuth * 3.0 + uTime * 0.018);
    float curtain = smoothstep(0.16, 0.46, height) * (1.0 - smoothstep(0.5, 0.86, height));
    color += uCool * pow(band, 3.0) * curtain * (0.035 + uEgg * 0.05);

    // cold pin stars
    vec2 sphereUv = vec2(azimuth / 6.28318, asin(clamp(height, -1.0, 1.0)) / 3.14159);
    vec2 grid = sphereUv * vec2(190.0, 96.0);
    vec2 id = floor(grid);
    vec2 local = fract(grid) - 0.5;
    float rnd = hash(id);
    float star = step(0.9885, rnd) * (1.0 - smoothstep(0.0, 0.5, length(local)));
    float twinkle = 0.6 + 0.4 * sin(uTime * 1.1 + rnd * 19.0);
    color += vec3(0.82, 0.9, 1.0) * star * twinkle * smoothstep(-0.02, 0.2, height) * 0.85;

    // a low winter moon, mostly a soft halo; placed to balance the title
    vec3 moonDir = normalize(vec3(0.52, 0.36, -0.78));
    float moonDot = max(dot(dir, moonDir), 0.0);
    float moonHalo = pow(moonDot, 12.0);
    float moonDisc = smoothstep(0.99990, 0.99998, moonDot);
    color += vec3(0.84, 0.9, 0.95) * (moonDisc * 0.58 + moonHalo * 0.075);

    gl_FragColor = vec4(color, 1.0);
  }
`;

export function createSky() {
  const geometry = new THREE.SphereGeometry(70, 48, 32);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTop: { value: new THREE.Color(config.theme.skyTop) },
      uHorizon: { value: new THREE.Color(config.theme.skyHorizon) },
      uHaze: { value: new THREE.Color(config.theme.haze) },
      uWarm: { value: new THREE.Color(config.theme.warm) },
      uCool: { value: new THREE.Color(config.theme.cool) },
      uTime: shared.time,
      uEgg: shared.egg,
    },
    vertexShader,
    fragmentShader,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'sky';
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;

  // distant warm dots: a village on the other side of the fog
  const count = 150;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    const angle = Math.random() * Math.PI * 2;
    const radius = 22 + Math.random() * 18;
    positions[i * 3] = Math.cos(angle) * radius;
    positions[i * 3 + 1] = -0.4 + Math.random() * 3.4;
    positions[i * 3 + 2] = Math.sin(angle) * radius;
    const c = new THREE.Color(config.theme.warm).multiplyScalar(0.8 + Math.random() * 0.5);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  const dotsGeometry = new THREE.BufferGeometry();
  dotsGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  dotsGeometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));

  const dotsMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uPixelRatio: shared.pixelRatio,
      uTime: shared.time,
    },
    vertexShader: /* glsl */ `
      attribute vec3 aColor;
      uniform float uPixelRatio;
      uniform float uTime;
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp((1.6 + 1.2 * sin(uTime * 0.2 + position.x)) * uPixelRatio, 1.0, 5.0);
        vColor = aColor;
        vAlpha = 0.25 + 0.2 * sin(uTime * 0.3 + position.z);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vec2 p = gl_PointCoord - 0.5;
        float d = length(p);
        if (d > 0.5) discard;
        gl_FragColor = vec4(vColor, 1.0 - smoothstep(0.0, 0.5, d) * vAlpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const dots = new THREE.Points(dotsGeometry, dotsMaterial);
  dots.name = 'horizon-lights';
  dots.frustumCulled = false;

  return {
    mesh,
    dots,
    dispose() {
      geometry.dispose();
      material.dispose();
      dotsGeometry.dispose();
      dotsMaterial.dispose();
    },
  };
}
