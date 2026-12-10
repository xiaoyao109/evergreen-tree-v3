import * as THREE from 'three';
import { config } from '../config.js';
import { makeShadowTexture } from '../utils/textures.js';

const groundVertex = /* glsl */ `
  varying vec3 vWorld;
  varying vec2 vUv;

  void main() {
    vUv = uv;
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const groundFragment = /* glsl */ `
  precision highp float;

  uniform vec3 uDeep;
  uniform vec3 uSnow;
  uniform vec3 uWarm;
  uniform vec3 uHorizon;

  varying vec3 vWorld;
  varying vec2 vUv;

  void main() {
    float r = length(vWorld.xz);

    // light pooled under the tree, spilling softly outward
    float pool = exp(-r * 0.36);
    float wide = exp(-r * 0.12);
    vec3 base = mix(uDeep, uSnow, 0.2 + 0.3 * wide);
    base += uWarm * pool * 0.2;

    // a pale, trodden clearing around the tree, so the drifts and gifts sit on
    // snow instead of floating on a dark stage floor
    float clearing = smoothstep(12.0, 2.8, r);
    base = mix(base, uSnow * 1.16, 0.42 * clearing);

    // contact shadow at the base
    float shadow = exp(-pow(r / 3.4, 2.0));
    base *= 1.0 - shadow * 0.5;

    // broad wind-shaped undulation: low frequency, no per-pixel noise
    float dune = sin(vWorld.x * 0.1 + vWorld.z * 0.06 + sin(vWorld.z * 0.045) * 1.3);
    base += uSnow * dune * 0.03 * smoothstep(3.0, 10.0, r);

    // Dissolve into the horizon haze well before the geometric rim. The old
    // fade started too late, which left a bright grey stripe under the sky.
    float rim = smoothstep(6.0, 38.0, r);
    vec3 color = mix(base, uHorizon, rim);
    float alpha = 0.99 * smoothstep(40.0, 16.0, r);

    gl_FragColor = vec4(color, alpha);
  }
`;

export function createGround() {
  const group = new THREE.Group();
  group.name = 'ground';

  const geometry = new THREE.CircleGeometry(62, 96);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uDeep: { value: new THREE.Color('#061518') },
      uSnow: { value: new THREE.Color('#829d9f') },
      uWarm: { value: new THREE.Color(config.theme.warm) },
      uHorizon: { value: new THREE.Color('#082128') },
    },
    vertexShader: groundVertex,
    fragmentShader: groundFragment,
    transparent: true,
    depthWrite: false,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = -0.02;
  mesh.renderOrder = -2;
  group.add(mesh);

  const shadowTexture = makeShadowTexture(256);
  const shadowMaterial = new THREE.MeshBasicMaterial({
    map: shadowTexture,
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
  });
  const shadowPlane = new THREE.Mesh(new THREE.PlaneGeometry(10.5, 10.5), shadowMaterial);
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.005;
  group.add(shadowPlane);

  return {
    group,
    mesh,
    dispose() {
      geometry.dispose();
      material.dispose();
      shadowTexture.dispose();
      shadowMaterial.dispose();
    },
  };
}
