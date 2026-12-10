import * as THREE from 'three';

/**
 * Uniforms shared by every material. Keeping time / star energy in one place
 * avoids the classic bug where one effect freezes during a state transition.
 */
export const shared = {
  time: { value: 0 },
  starPos: { value: new THREE.Vector3(0, 9.55, 0) },
  starColor: { value: new THREE.Color('#ffd6a0') },
  starPower: { value: 1 },
  egg: { value: 0 },
  wave: { value: 0 },
  quality: { value: 1 },
  fogColor: { value: new THREE.Color('#071a22') },
  pixelRatio: { value: 1 },
};
