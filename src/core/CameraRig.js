import * as THREE from 'three';
import { clamp, damp, easeInOutCubic } from '../utils/math.js';

export class CameraRig {
  constructor(camera) {
    this.camera = camera;
    this.target = new THREE.Vector3(0, 4.45, 0);

    this.theta = 0.22;
    this.thetaGoal = 0.22;
    this.phi = 1.35;
    this.phiGoal = 1.35;
    this.radius = 13.0;
    this.radiusGoal = 13.0;

    this.basePhi = 1.35;
    this.baseRadius = 13.0;
    this.fov = 38;
    this.fovGoal = 38;

    this.aspect = 1;
    this.isMobile = false;

    this.pointer = new THREE.Vector2();
    this.pointerSmooth = new THREE.Vector2();

    this.overrideWeight = 0;
    this.overrideGoal = 0;
    this.overridePos = new THREE.Vector3();
    this.overrideTarget = new THREE.Vector3();
    this.transitionFromPos = new THREE.Vector3();
    this.transitionFromLook = new THREE.Vector3();
    this.transitionT = 0;
    this.transitionDuration = 1.45;
    this.transitioning = false;

    this.orbitPos = new THREE.Vector3();
    this.lookTarget = new THREE.Vector3();
    this.blendTarget = new THREE.Vector3();

    this.autoRotate = true;
    this.autoSpeed = 0.035;
    this.userActive = 0;
  }

  setAspect(aspect) {
    this.aspect = aspect;
    this.isMobile = aspect < 0.78;
    this.isLandscape = aspect > 2.0;
    if (this.isMobile) {
      this.basePhi = 1.32;
      // 竖屏必须给树冠、树下礼物和页脚留出真实空间；V4 早期直接沿用桌面距离，
      // 树冠铺满屏幕、礼物被裁掉，属于真实体验缺陷。V8 真机截图中树仍然横向
      // 出画，因此按竖屏水平视场重新计算距离，而不是继续用桌面距离加一点。
      this.baseRadius = 24.6;
      this.fovGoal = 50;
      this.target.set(-0.7, 4.55, 0);
    } else if (aspect < 1.25) {
      this.basePhi = 1.32;
      this.baseRadius = 17.1;
      this.fovGoal = 46;
      this.target.set(0, 4.5, 0);
    } else if (aspect > 1.9) {
      // short landscape phones and ultrawide monitors need more breathing room
      this.basePhi = 1.335;
      this.baseRadius = 16.4;
      this.fovGoal = 44;
      this.target.set(0, 4.7, 0);
    } else {
      this.basePhi = 1.335;
      this.baseRadius = 16.7;
      this.fovGoal = 40;
      // 视线略降，给树下礼物和雪地留出真实接触空间，同时把星星留在画内。
      this.target.set(0, 4.55, 0);
    }
    this.radiusGoal = this.baseRadius;
    this.phiGoal = this.basePhi;
  }

  drag(dx, dy) {
    this.userActive = 1;
    this.thetaGoal -= dx * 0.0042;
    this.phiGoal = clamp(this.phiGoal - dy * 0.0026, 1.13, 1.62);
  }

  zoomBy(delta) {
    this.userActive = 1;
    this.radiusGoal = clamp(
      this.radiusGoal * (1 + delta * 0.0012),
      9.4,
      Math.max(19.5, this.baseRadius + 2.5),
    );
  }

  setPointer(x, y) {
    this.pointer.set(clamp(x, -1, 1), clamp(y, -1, 1));
  }

  setOverride(position, target) {
    // Switching from one focused card (or focus -> egg) while the override is
    // already fully applied would otherwise snap the camera. Keep the current
    // camera as the start of a short glide to the next composition.
    if (this.overrideWeight > 0.35) {
      this.transitionFromPos.copy(this.camera.position);
      this.transitionFromLook.copy(this.lookTarget);
      this.transitionT = 0;
      this.transitioning = true;
    } else {
      this.transitioning = false;
    }
    this.overridePos.copy(position);
    this.overrideTarget.copy(target);
    this.overrideGoal = 1;
  }

  clearOverride() {
    this.overrideGoal = 0;
    this.transitioning = false;
  }

  update(dt, elapsed) {
    this.userActive = Math.max(0, this.userActive - dt * 0.8);

    if (this.autoRotate && this.userActive < 0.25 && this.overrideGoal < 0.5) {
      this.thetaGoal += this.autoSpeed * dt;
    }

    const idle = 1 - clamp(this.overrideWeight, 0, 1);
    this.theta = damp(this.theta, this.thetaGoal, 4.2, dt);
    this.phi = damp(this.phi, this.phiGoal, 4.2, dt);
    this.radius = damp(this.radius, this.radiusGoal, 4.0, dt);
    this.fov = damp(this.fov, this.fovGoal, 4.0, dt);
    this.overrideWeight = damp(this.overrideWeight, this.overrideGoal, 2.8, dt);

    this.pointerSmooth.x = damp(this.pointerSmooth.x, this.pointer.x, 3, dt);
    this.pointerSmooth.y = damp(this.pointerSmooth.y, this.pointer.y, 3, dt);

    const theta = this.theta + this.pointerSmooth.x * 0.075 * idle;
    const phi = clamp(this.phi + this.pointerSmooth.y * 0.035 * idle, 1.1, 1.68);
    const radius = this.radius;

    this.orbitPos.set(
      this.target.x + radius * Math.sin(phi) * Math.sin(theta),
      this.target.y + radius * Math.cos(phi),
      this.target.z + radius * Math.sin(phi) * Math.cos(theta),
    );

    this.lookTarget.copy(this.target);

    if (this.overrideWeight > 0.0005) {
      this.orbitPos.lerp(this.overridePos, this.overrideWeight);
      this.lookTarget.lerp(this.overrideTarget, this.overrideWeight);
    }

    if (this.transitioning) {
      this.transitionT = Math.min(this.transitionDuration, this.transitionT + dt);
      const k = easeInOutCubic(this.transitionT / this.transitionDuration);
      this.camera.position.copy(this.transitionFromPos).lerp(this.orbitPos, k);
      this.blendTarget.copy(this.transitionFromLook).lerp(this.lookTarget, k);
      this.lookTarget.copy(this.blendTarget);
      if (this.transitionT >= this.transitionDuration) this.transitioning = false;
    } else {
      this.camera.position.copy(this.orbitPos);
    }
    this.camera.lookAt(this.lookTarget);

    const targetFov = this.fov;
    if (Math.abs(this.camera.fov - targetFov) > 0.01) {
      this.camera.fov = targetFov;
      this.camera.updateProjectionMatrix();
    }
  }
}

