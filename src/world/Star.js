import * as THREE from 'three';
import { shared } from '../core/shared.js';
import { config } from '../config.js';
import { makeGlowTexture } from '../utils/textures.js';
import { TREE } from './treeShape.js';

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  precision highp float;

  uniform float uTime;
  uniform float uEgg;
  uniform vec3 uColor;
  uniform vec3 uCoreColor;

  varying vec2 vUv;

  float ray(vec2 p, vec2 dir, float len, float sharp) {
    vec2 d = normalize(dir);
    float proj = dot(p, d);
    float side = abs(dot(p, vec2(-d.y, d.x)));
    float falloff = pow(max(0.0, 1.0 - max(proj, 0.0) / len), 2.2);
    return pow(max(0.0, 1.0 - side / sharp), 2.5) * falloff * step(0.0, proj);
  }

  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);

    float four = 0.0;
    four += ray(p, vec2(0.0, 1.0), 1.0, 0.062);
    four += ray(p, vec2(0.0, -1.0), 0.9, 0.062);
    four += ray(p, vec2(1.0, 0.0), 0.68, 0.05);
    four += ray(p, vec2(-1.0, 0.0), 0.68, 0.05);

    float diagonal = 0.0;
    diagonal += ray(p, normalize(vec2(1.0, 1.0)), 0.34, 0.026);
    diagonal += ray(p, normalize(vec2(-1.0, 1.0)), 0.34, 0.026);
    diagonal += ray(p, normalize(vec2(1.0, -1.0)), 0.34, 0.026);
    diagonal += ray(p, normalize(vec2(-1.0, -1.0)), 0.34, 0.026);

    float core = exp(-r * 9.0);
    float halo = exp(-r * 3.2) * 0.32;
    float disc = smoothstep(0.22, 0.03, r);

    float breathe = 0.94 + 0.06 * sin(uTime * 1.4);

    vec3 bodyColor = mix(uColor, uCoreColor, clamp(disc * 0.9 + core * 0.4, 0.0, 1.0));
    float arms = clamp(four * 0.9 + diagonal * 0.5, 0.0, 1.0);
    vec3 color = bodyColor * (0.92 + uEgg * 0.35) * breathe;
    color = mix(color, uColor, clamp(arms * 0.55, 0.0, 1.0));

    float alpha = clamp(disc + core * 0.55 + arms * 0.9 + halo * 0.45, 0.0, 1.0);
    gl_FragColor = vec4(clamp(color, 0.0, 1.0), alpha);
  }
`;

export function createStar() {
  const group = new THREE.Group();
  group.name = 'star';
  const baseY = TREE.baseY + TREE.height + 0.5;
  group.position.set(0, baseY, 0);
  shared.starPos.value.copy(group.position);

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: shared.time,
      uEgg: { value: 0 },
      uColor: { value: new THREE.Color(config.theme.warm) },
      uCoreColor: { value: new THREE.Color('#fff3d6') },
    },
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
  });

  const geometry = new THREE.PlaneGeometry(2.5, 2.5);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'star-billboard';
  mesh.renderOrder = 2;
  group.add(mesh);

  const glowTexture = makeGlowTexture(128);
  const glowMaterial = new THREE.SpriteMaterial({
    map: glowTexture,
    color: new THREE.Color('#ffce96'),
    transparent: true,
    opacity: 0.26,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const glow = new THREE.Sprite(glowMaterial);
  glow.scale.set(3.6, 3.6, 1);
  glow.name = 'star-glow';
  glow.renderOrder = 1;
  group.add(glow);

  const light = new THREE.PointLight(new THREE.Color('#ffc182'), 16, 24, 2);
  light.position.set(0, 0, 0);
  group.add(light);

  const hitGeometry = new THREE.SphereGeometry(1.05, 16, 12);
  const hitMaterial = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const hit = new THREE.Mesh(hitGeometry, hitMaterial);
  hit.name = 'star-hit';
  group.add(hit);

  return {
    group,
    mesh,
    glow,
    light,
    hit,
    material,
    pulse: 0,
    update(camera) {
      // During the Easter egg the star lifts clear of the crown so the four
      // points stay legible at the centre of the photo halo.
      group.position.y = baseY + shared.egg.value * 1.15;
      shared.starPos.value.copy(group.position);
      mesh.quaternion.copy(camera.quaternion);
      const scale = 1 + this.pulse * 0.16;
      mesh.scale.setScalar(scale);
      glow.scale.set(3.6 * (1 + this.pulse * 0.5), 3.6 * (1 + this.pulse * 0.5), 1);
      glowMaterial.opacity = 0.24 + this.pulse * 0.24;
      light.intensity = 16 + this.pulse * 20;
    },
    setEgg(value) {
      material.uniforms.uEgg.value = value;
    },
    dispose() {
      geometry.dispose();
      hitGeometry.dispose();
      material.dispose();
      hitMaterial.dispose();
      glowTexture.dispose();
      glowMaterial.dispose();
    },
  };
}
