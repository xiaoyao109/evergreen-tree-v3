import * as THREE from 'three';
import { config } from '../config.js';
import { shared } from '../core/shared.js';
import { damp, clamp } from '../utils/math.js';
import { TREE } from '../world/treeShape.js';

export class EasterEgg {
  constructor({ star, ribbon, snow, cameraRig, ui, chimes, onEnter, onExit }) {
    this.star = star;
    this.ribbon = ribbon;
    this.snow = snow;
    this.cameraRig = cameraRig;
    this.ui = ui;
    this.chimes = chimes;
    this.onEnter = onEnter;
    this.onExit = onExit;

    this.active = false;
    this.strength = 0;
    this.target = 0;
    this.waveTime = 0;
    const mobile = cameraRig.isMobile;
    this.eggCamera = new THREE.Vector3();
    this.eggTarget = new THREE.Vector3();
    this.configureCamera(mobile);
  }

  configureCamera(mobile = this.cameraRig.isMobile) {
    const landscape = this.cameraRig.isLandscape;
    if (landscape) {
      this.eggCamera.set(0, 8.4, 18.4);
      this.eggTarget.set(-3.5, 4.9, 0);
    } else if (mobile) {
      this.eggCamera.set(0, 9.2, 19.4);
      this.eggTarget.set(0, 4.5, 0);
    } else {
      this.eggCamera.set(0, 8.6, 24.0);
      this.eggTarget.set(0, 5.0, 0);
    }
  }

  enter() {
    if (this.active) return;
    this.active = true;
    this.target = 1;
    this.waveTime = 0;
    this.configureCamera();
    this.ui.openEgg(config.star);
    this.ribbon.enterEgg();
    this.snow.setRate(0.16);
    this.cameraRig.setOverride(this.eggCamera, this.eggTarget);
    this.chimes.star();
    this.onEnter?.();
  }

  exit() {
    if (!this.active) return;
    this.active = false;
    this.target = 0;
    this.ui.closeEgg();
    this.ribbon.exitEgg();
    this.snow.setRate(1);
    this.cameraRig.clearOverride();
    this.chimes.click();
    this.onExit?.();
  }

  update(dt) {
    this.strength = damp(this.strength, this.target, this.active ? 1.8 : 2.6, dt);
    shared.egg.value = this.strength;
    this.star.setEgg(this.strength);
    this.star.pulse = damp(this.star.pulse, this.active ? 0.75 : 0, 3, dt);

    if (this.active) {
      this.waveTime += dt;
      const progress = clamp(this.waveTime / 2.6, 0, 1);
      shared.wave.value = TREE.baseY + TREE.height + 1.4 - progress * (TREE.height + 3.2);
    }
  }
}
