import * as THREE from 'three';
import { config } from './config.js';
import { shared } from './core/shared.js';
import { CameraRig } from './core/CameraRig.js';
import { Input } from './core/Input.js';
import { PostFX } from './core/PostFX.js';
import { QualityManager, pickQuality } from './core/QualityManager.js';
import { createEnvironment } from './core/environment.js';
import { buildPhotoList } from './content/photos.js';
import { createTree } from './world/Tree.js';
import { createDecor } from './world/Decor.js';
import { createStar } from './world/Star.js';
import { createRibbon } from './world/Ribbon.js';
import { createSnow } from './world/Snow.js';
import { createSky } from './world/Sky.js';
import { createGround } from './world/Ground.js';
import { createWinterScene } from './world/WinterScene.js';
import { EasterEgg } from './world/EasterEgg.js';
import { UI } from './ui/UI.js';
import { Chimes } from './audio/Chimes.js';
import { clamp } from './utils/math.js';

const DEFAULT_HINT = '拖动旋转 · 轻触照片 · 点亮树顶的星';

function webglAvailable() {
  try {
    const canvas = document.createElement('canvas');
    const gl =
      canvas.getContext('webgl2') ||
      canvas.getContext('webgl') ||
      canvas.getContext('experimental-webgl');
    return Boolean(gl);
  } catch {
    return false;
  }
}

export class App {
  constructor() {
    this.stage = document.getElementById('stage');
    this.canvas = document.getElementById('scene');
    this.params = new URLSearchParams(window.location.search);
    this.forcedQuality = this.params.get('quality');
    this.forceFallback = this.params.get('fallback') === '1';

    this.errors = [];
    this.photoLoaded = 0;
    this.ready = false;
    this.mode = 'boot';
    this.timeScale = 1;
    this.elapsed = 0;
    this.realElapsed = 0;
    this.fps = 60;
    this.idleTime = 0;
    this.resizePending = true;
    this.hoverDirty = false;
    this.pointerInside = false;
    this.lastPointer = { x: 0, y: 0 };
    this.destroyed = false;
    this.contextLost = false;
    this.reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    this.raycaster = new THREE.Raycaster();
    this.ndc = new THREE.Vector2();
    this.tmpVec = new THREE.Vector3();

    this.abort = new AbortController();
    this.onWindowError = (event) => {
      this.errors.push(String(event.message || event.error || 'unknown error'));
    };

    if (!webglAvailable() || this.forceFallback) {
      this.showFallback();
      return;
    }

    try {
      this.init();
    } catch (error) {
      console.error('[evergreen] init failed', error);
      this.errors.push(String(error?.message || error));
      this.showFallback(error);
    }
  }

  showFallback(error) {
    const ui = new UI();
    ui.showFallback();
    ui.finishLoading();
    if (error) console.error('[evergreen]', error);
    this.mode = 'fallback';
    window.__evergreen = { ready: false, mode: 'fallback', stats: () => ({ error: String(error || 'WebGL unavailable') }) };
  }

  init() {
    this.ui = new UI();
    this.mobile = window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 780;
    this.adaptive = this.params.get('adaptive') !== '0';
    this.dprCap = this.mobile
      ? config.performance.maxPixelRatioMobile
      : config.performance.maxPixelRatioDesktop;
    this.initialLevel = pickQuality({ mobile: this.mobile, forced: this.forcedQuality });

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: false,
      alpha: false,
      powerPreference: 'high-performance',
      stencil: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.dprCap));
    this.renderer.info.autoReset = false;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setClearColor(new THREE.Color(config.theme.ink), 1);

    const width = Math.max(1, this.stage.clientWidth);
    const height = Math.max(1, this.stage.clientHeight);
    this.renderer.setSize(width, height, false);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2('#0a2024', 0.028);
    this.scene.background = new THREE.Color(config.theme.ink);
    this.camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 140);

    this.cameraRig = new CameraRig(this.camera);
    this.cameraRig.setAspect(width / height);
    this.cameraRig.autoRotate = Boolean(config.options.autoRotate);
    this.cameraRig.autoSpeed = config.options.idleSpeed ?? 0.035;

    this.post = new PostFX(this.renderer, this.scene, this.camera, { mobile: this.mobile });

    this.setupLights();
    this.setupWorld();

    this.quality = new QualityManager({
      renderer: this.renderer,
      post: this.post,
      forced: this.forcedQuality,
      onLevelChange: (level) => {
        this.post.setQuality(level);
        this.applySnowDensity(level);
        this.resizePending = true;
      },
    });
    this.mobile = this.quality.mobile;
    this.quality.apply();

    this.ui.bind({
      onClosePhoto: () => this.closeFocus(),
      onCloseEgg: () => this.exitEgg(),
      onToggleSound: () => this.toggleSound(),
      onStarKey: () => this.enterEgg(),
    });
    this.ui.setSound(Boolean(config.options.sound));
    this.ui.setStarKeyVisible(false);

    this.chimes = new Chimes();
    this.chimes.setEnabled(Boolean(config.options.sound));

    this.egg = new EasterEgg({
      star: this.star,
      ribbon: this.ribbon,
      snow: this.snow,
      cameraRig: this.cameraRig,
      ui: this.ui,
      chimes: this.chimes,
      onEnter: () => {
        this.mode = 'egg';
        this.idleTime = 0;
        this.ui.setFocusModeUI(true);
        this.canvas.classList.remove('is-pointing');
      },
      onExit: () => {
        this.mode = 'idle';
        this.ui.setFocusModeUI(false);
        this.ui.setHint(DEFAULT_HINT);
        if (this.reduceMotion) this.snow?.setRate(0.3);
      },
    });

    this.input = new Input(this.canvas, {
      onDrag: (dx, dy) => {
        if (this.mode === 'idle') this.cameraRig.drag(dx, dy);
      },
      onZoom: (delta) => {
        if (this.mode === 'idle') this.cameraRig.zoomBy(delta);
      },
      onTap: (x, y) => this.handleTap(x, y),
      onPointerMove: (nx, ny, cx, cy, type) => this.handlePointerMove(nx, ny, cx, cy, type),
      onPointerLeave: () => this.handlePointerLeave(),
      onPointerUp: () => {
        this.hoverDirty = true;
      },
    });

    this.bindWindowEvents();
    this.resize();
    this.applySnowDensity(this.quality.level);
    this.ui.buildA11y(this.photos, (index) => this.focusPhoto(index));

    this.cameraRig.update(0.016, 0);
    try {
      this.renderer.compile(this.scene, this.camera);
    } catch (error) {
      this.errors.push(`shader compile: ${error?.message || error}`);
    }

    this.clock = null;
    this.lastFrame = performance.now();
    this.startLoop();
    this.ui.setLoading(0.28);
    this.finishBoot();

    this.exposeApi();
  }

  setupLights() {
    this.hemi = new THREE.HemisphereLight('#9fcfc2', '#06161a', 0.7);
    this.scene.add(this.hemi);

    this.keyLight = new THREE.DirectionalLight('#d3e7de', 1.35);
    this.keyLight.position.set(-4.5, 9, 6);
    this.scene.add(this.keyLight);

    this.treeGlow = new THREE.PointLight('#ffb877', 26, 14, 2);
    this.treeGlow.position.set(0, 3.6, 1.2);
    this.scene.add(this.treeGlow);

    this.rimLight = new THREE.PointLight('#7fd0c0', 10, 14, 2);
    this.rimLight.position.set(-5.5, 4.2, -6);
    this.scene.add(this.rimLight);
  }

  setupWorld() {
    const level = this.initialLevel;
    const density = level === 3 ? 0.75 : level === 2 ? 0.9 : 1.05;

    this.photos = buildPhotoList();

    this.tree = createTree({ density });
    this.scene.add(this.tree.group);

    this.decor = createDecor(this.tree);
    this.scene.add(this.decor.group);

    this.star = createStar();
    this.scene.add(this.star.group);

    this.ribbon = createRibbon(this.photos, {
      anisotropy: this.renderer.capabilities.getMaxAnisotropy(),
      compact: this.mobile,
      onPhotoReady: () => {
        this.photoLoaded += 1;
      },
      onPhotoError: (index) => {
        this.errors.push(`photo ${index + 1} failed to decode`);
      },
    });
    this.ribbon.setViewport(this.stage.clientWidth, this.stage.clientHeight);
    this.scene.add(this.ribbon.group);

    const snowQuality = level === 3 ? 0.55 : level === 2 ? 0.8 : 1;
    this.snow = createSnow(snowQuality);
    this.scene.add(this.snow.group);

    if (this.reduceMotion) {
      this.cameraRig.autoRotate = false;
      this.snow.setRate(0.3);
    }

    this.sky = createSky();
    this.scene.add(this.sky.mesh);
    this.scene.add(this.sky.dots);

    this.ground = createGround();
    this.scene.add(this.ground.group);

    this.winter = createWinterScene();
    this.winter.setViewport(this.stage.clientWidth, this.stage.clientHeight);
    this.scene.add(this.winter.group);

    this.environment = createEnvironment(this.renderer);
    this.decor.setEnvironment(this.environment.texture);
    this.ribbon.setEnvironment(this.environment.texture);
  }

  applySnowDensity(level) {
    if (!this.snow) return;
    this.snow.setDensity(level === 3 ? 0.55 : level === 2 ? 0.8 : 1);
  }

  bindWindowEvents() {
    const signal = this.abort.signal;

    this.onResize = () => {
      this.resizePending = true;
    };
    window.addEventListener('resize', this.onResize, { signal });
    window.visualViewport?.addEventListener('resize', this.onResize, { signal });

    window.addEventListener(
      'keydown',
      (event) => {
        if (event.key === 'Escape') {
          if (this.mode === 'egg') this.exitEgg();
          else if (this.mode === 'focus') this.closeFocus();
        }
      },
      { signal },
    );

    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.hidden) this.stopLoop();
        else if (!this.contextLost) {
          this.lastFrame = performance.now();
          this.startLoop();
        }
      },
      { signal },
    );

    this.canvas.addEventListener(
      'webglcontextlost',
      (event) => {
        event.preventDefault();
        this.contextLost = true;
        this.stopLoop();
        this.ui.toast('画面暂时中断，正在等待图形上下文恢复…', 5000);
        this.errors.push('webgl context lost');
      },
      { signal },
    );

    this.canvas.addEventListener(
      'webglcontextrestored',
      () => {
        this.contextLost = false;
        this.lastFrame = performance.now();
        this.startLoop();
        this.ui.toast('画面已恢复');
      },
      { signal },
    );

    window.addEventListener('error', this.onWindowError, { signal });
    window.addEventListener(
      'unhandledrejection',
      (event) => {
        this.errors.push(`promise: ${event.reason}`);
      },
      { signal },
    );
  }

  resize() {
    if (!this.renderer) return;
    const width = Math.max(1, this.stage.clientWidth);
    const height = Math.max(1, this.stage.clientHeight);
    this.lastWidth = width;
    this.lastHeight = height;
    this.renderer.setPixelRatio(this.quality ? this.quality.dpr : Math.min(window.devicePixelRatio || 1, this.dprCap));
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.cameraRig.setAspect(width / height);
    this.post.setSize(width, height);
    this.ribbon?.setViewport(width, height);
    this.winter?.setViewport(width, height);
    shared.pixelRatio.value = this.renderer.getPixelRatio();
    this.resizePending = false;
  }

  needsResize() {
    if (!this.renderer) return false;
    const width = Math.max(1, this.stage.clientWidth);
    const height = Math.max(1, this.stage.clientHeight);
    return this.resizePending || width !== this.lastWidth || height !== this.lastHeight;
  }

  startLoop() {
    if (this.rafId || this.destroyed) return;
    this.lastFrame = performance.now();
    const tick = () => {
      if (this.destroyed) return;
      this.rafId = requestAnimationFrame(tick);
      const now = performance.now();
      const real = Math.min((now - this.lastFrame) / 1000, 0.05);
      this.lastFrame = now;
      this.realElapsed += real;
      const dt = real * this.timeScale;
      this.elapsed += dt;
      shared.time.value = this.elapsed;
      this.fps = this.fps * 0.9 + (1 / Math.max(real, 0.001)) * 0.1;
      this.renderTick(dt, real);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  stopLoop() {
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = 0;
  }

  renderTick(dt, real) {
    if (this.needsResize()) this.resize();

    this.stepWorld(dt);

    if (this.hoverDirty && this.mode !== 'egg') this.updateHover();

    this.renderer.info.reset();
    this.post.render(real);
    this.captureInfo();

    if (this.ready && this.adaptive && !this.egg.active && this.timeScale > 0) this.quality.tick(real);
  }

  stepWorld(dt) {
    this.cameraRig.update(dt, this.elapsed);
    this.egg.update(dt);

    if (!this.egg.active && this.egg.strength < 0.03) {
      this.idleTime += dt;
      const invitation = this.reduceMotion ? 0 : this.idleTime > 18 ? 0.12 : 0.035;
      this.star.pulse = invitation + Math.sin(this.realElapsed * 1.3) * invitation * 0.55;
    }

    shared.starPower.value = 0.8 + this.egg.strength * 1.5 + this.star.pulse * 0.25;

    this.star.update(this.camera);
    this.decor.update(this.camera, this.renderer.domElement.height, this.egg.strength);
    this.ribbon.update(dt, this.elapsed, this.camera);
    this.snow.update(dt, this.camera, this.renderer.domElement.height, 1);
    this.winter.update(dt, this.elapsed);

    if (this.mode === 'focus' && this.ribbon.focusedIndex >= 0) {
      const card = this.photoScreenRect(this.ribbon.focusedIndex);
      if (card) {
        this.post.setFocus(true, card.cx, card.cy, card.hx, card.hy);
      } else {
        this.post.setFocus(false);
      }
    } else {
      this.post.setFocus(false);
    }
    this.post.updateFocus(dt);
  }

  /**
   * Deterministic time advance, used by the visual / interaction tests so that
   * software-rendered headless runs do not undersample slow transitions.
   */
  advance(seconds) {
    if (this.needsResize()) this.resize();
    const total = clamp(Number(seconds) || 0, 0, 14);
    const step = 1 / 60;
    let cursor = 0;
    while (cursor < total) {
      const dt = Math.min(step, total - cursor);
      this.elapsed += dt;
      shared.time.value = this.elapsed;
      this.realElapsed += dt;
      this.stepWorld(dt);
      cursor += dt;
    }
    this.renderer.info.reset();
    this.post.render(step);
    this.captureInfo();
  }

  captureInfo() {
    const info = this.renderer.info;
    this.lastInfo = {
      drawCalls: info.render.calls,
      triangles: info.render.triangles,
      points: info.render.points,
      lines: info.render.lines,
      programs: info.programs?.length ?? 0,
      geometries: info.memory.geometries,
      textures: info.memory.textures,
    };
  }

  handlePointerMove(nx, ny, cx, cy, type) {
    this.pointerInside = true;
    this.hoverDirty = true;
    this.lastPointer.x = cx;
    this.lastPointer.y = cy;
    if (type === 'mouse') this.cameraRig.setPointer(nx, ny);
  }

  handlePointerLeave() {
    this.pointerInside = false;
    this.hoverDirty = false;
    this.cameraRig.setPointer(0, 0);
    this.ribbon.setHover(-1);
    this.canvas.classList.remove('is-pointing');
  }

  updateHover() {
    this.hoverDirty = false;
    if (!this.pointerInside) return;
    const hit = this.pick(this.lastPointer.x, this.lastPointer.y);
    if (hit) {
      this.canvas.classList.add('is-pointing');
      if (hit.type === 'photo') this.ribbon.setHover(hit.index);
      else this.ribbon.setHover(-1);
    } else {
      this.canvas.classList.remove('is-pointing');
      this.ribbon.setHover(-1);
    }
  }

  pick(clientX, clientY) {
    if (!this.ribbon || !this.star) return null;
    const rect = this.canvas.getBoundingClientRect();
    this.ndc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(this.ndc, this.camera);
    this.scene.updateMatrixWorld(true);

    const candidates = [...this.ribbon.hits, this.star.hit];
    const intersections = this.raycaster.intersectObjects(candidates, false);
    for (const intersection of intersections) {
      const object = intersection.object;
      let node = object;
      let visible = true;
      while (node) {
        if (node.visible === false) {
          visible = false;
          break;
        }
        node = node.parent;
      }
      if (!visible) continue;
      if (object === this.star.hit) return { type: 'star' };
      if (typeof object.userData.index === 'number') {
        return { type: 'photo', index: object.userData.index };
      }
    }
    return null;
  }

  handleTap(clientX, clientY) {
    if (!this.ready) return;
    if (this.mode === 'egg') {
      this.exitEgg();
      return;
    }

    const hit = this.pick(clientX, clientY);
    if (hit?.type === 'star') {
      this.enterEgg();
      return;
    }
    if (hit?.type === 'photo') {
      this.focusPhoto(hit.index);
      return;
    }
    if (this.mode === 'focus') this.closeFocus();
  }

  focusPhoto(index) {
    if (!this.ready) return;
    if (this.mode === 'egg') {
      this.egg.exit();
      this.mode = 'idle';
      this.ui.setFocusModeUI(false);
    }

    const pose = this.ribbon.getPhotoPose(index);
    if (!pose) return;

    const mobile = this.cameraRig.isMobile;
    const landscape = this.cameraRig.isLandscape;
    const distance = landscape ? 4.8 : mobile ? 4.9 : 3.9;
    const lift = landscape ? 0.24 : 0.42;
    const lifted = pose.position.clone().addScaledVector(pose.normal, lift);
    lifted.y += 0.12;
    const camPos = lifted.clone().addScaledVector(pose.normal, distance);
    camPos.y += mobile ? 0.12 : 0.1;
    const target = lifted.clone();
    target.y -= mobile ? 0.3 : 0.03;

    this.cameraRig.setOverride(camPos, target);
    this.ribbon.focus(index);
    this.ui.openCaption(pose, this.photos.length);
    this.ui.setFocusModeUI(true);
    this.stage.classList.add('is-focus');
    this.mode = 'focus';
    this.chimes.photo();
    this.canvas.classList.remove('is-pointing');
    this.ribbon.setHover(-1);
  }

  closeFocus() {
    if (this.mode !== 'focus') return;
    this.ribbon.clearFocus();
    this.ui.closeCaption();
    this.ui.setFocusModeUI(false);
    this.stage.classList.remove('is-focus');
    this.cameraRig.clearOverride();
    this.mode = 'idle';
    this.idleTime = 0;
    this.chimes.click();
  }

  enterEgg() {
    if (!this.ready) return;
    if (this.mode === 'focus') {
      this.ribbon.clearFocus();
      this.ui.closeCaption();
      this.ui.setFocusModeUI(false);
      this.cameraRig.clearOverride();
    }
    this.stage.classList.remove('is-focus');
    this.mode = 'egg';
    this.egg.enter();
  }

  exitEgg() {
    if (!this.egg || !this.egg.active) return;
    this.egg.exit();
    this.mode = 'idle';
    this.idleTime = 0;
  }

  toggleSound() {
    const on = !this.chimes.enabled;
    this.chimes.setEnabled(on);
    this.ui.setSound(on);
    config.options.sound = on;
    if (on) this.chimes.click();
    this.ui.toast(on ? '声音已开启' : '声音已关闭', 1800);
  }

  photoScreenPosition(index) {
    const item = this.ribbon?.items[index];
    if (!item) return null;
    const rect = this.canvas.getBoundingClientRect();
    this.tmpVec.setFromMatrixPosition(item.group.matrixWorld);
    this.tmpVec.project(this.camera);
    return {
      x: rect.left + (this.tmpVec.x * 0.5 + 0.5) * rect.width,
      y: rect.top + (-this.tmpVec.y * 0.5 + 0.5) * rect.height,
      visible: this.tmpVec.z < 1 && item.group.visible && item.group.scale.x > 0.1,
    };
  }

  /** Normalised screen rectangle of a photo, used for the focus bokeh mask. */
  photoScreenRect(index) {
    const item = this.ribbon?.items[index];
    if (!item) return null;
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return null;
    this.scene.updateMatrixWorld(true);
    this.camera.updateMatrixWorld();
    const corners = [
      [-0.55, -0.68],
      [0.55, -0.68],
      [0.55, 0.68],
      [-0.55, 0.68],
    ];
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const [x, y] of corners) {
      this.tmpVec.set(x, y, 0.05).applyMatrix4(item.group.matrixWorld).project(this.camera);
      const px = this.tmpVec.x * 0.5 + 0.5;
      const py = -this.tmpVec.y * 0.5 + 0.5;
      minX = Math.min(minX, px);
      maxX = Math.max(maxX, px);
      minY = Math.min(minY, py);
      maxY = Math.max(maxY, py);
    }
    const pad = 0.025;
    return {
      cx: (minX + maxX) * 0.5,
      cy: (minY + maxY) * 0.5,
      hx: (maxX - minX) * 0.5 + pad,
      hy: (maxY - minY) * 0.5 + pad,
    };
  }

  async finishBoot() {
    this.ui.setLoading(0.3);
    await this.waitForPhotos();
    this.ui.setLoading(1);
    this.ready = true;
    this.mode = 'idle';
    this.photoLoaded = this.photos.length;
    this.ui.finishLoading();
    this.ui.setStarKeyVisible(true);
    this.ui.setHint(DEFAULT_HINT);
    this.ui.setFocusModeUI(false);

    // a gentle dolly-in after the loading curtain lifts
    if (this.reduceMotion) {
      this.cameraRig.radius = this.cameraRig.baseRadius;
      this.cameraRig.phi = this.cameraRig.basePhi;
      this.cameraRig.radiusGoal = this.cameraRig.baseRadius;
      this.cameraRig.phiGoal = this.cameraRig.basePhi;
    } else {
      this.cameraRig.radius = this.cameraRig.baseRadius * 1.16;
      this.cameraRig.phi = 1.41;
      this.cameraRig.theta = this.cameraRig.theta + 0.28;
      this.cameraRig.thetaGoal = this.cameraRig.theta - 0.28;
      this.cameraRig.radiusGoal = this.cameraRig.baseRadius;
      this.cameraRig.phiGoal = this.cameraRig.basePhi;
    }
  }

  waitForPhotos(timeout = 12000) {
    return new Promise((resolve) => {
      const start = performance.now();
      const check = () => {
        const progress = this.photos.length ? this.photoLoaded / this.photos.length : 1;
        this.ui.setLoading(0.3 + progress * 0.62);
        if (this.photoLoaded >= this.photos.length || performance.now() - start > timeout) {
          resolve();
          return;
        }
        setTimeout(check, 90);
      };
      check();
    });
  }

  stats() {
    const info = this.lastInfo || {};
    return {
      ready: this.ready,
      mode: this.mode,
      fps: Number(this.fps.toFixed(1)),
      drawCalls: info.drawCalls ?? 0,
      triangles: info.triangles ?? 0,
      points: info.points ?? 0,
      lines: info.lines ?? 0,
      geometries: info.geometries ?? 0,
      textures: info.textures ?? 0,
      programs: info.programs ?? 0,
      dpr: this.renderer?.getPixelRatio() ?? 0,
      size: [this.renderer?.domElement.width ?? 0, this.renderer?.domElement.height ?? 0],
      photos: this.photos?.length ?? 0,
      loaded: this.photoLoaded,
      quality: this.quality?.level ?? 0,
      errors: this.errors.slice(),
      heapMB:
        performance.memory && performance.memory.usedJSHeapSize
          ? Math.round(performance.memory.usedJSHeapSize / 1048576)
          : null,
    };
  }

  exposeApi() {
    const app = this;
    window.__evergreen = {
      app,
      get ready() {
        return app.ready;
      },
      get mode() {
        return app.mode;
      },
      stats: () => app.stats(),
      focusPhoto: (index) => app.focusPhoto(index),
      closeFocus: () => app.closeFocus(),
      triggerStar: () => app.enterEgg(),
      exitEgg: () => app.exitEgg(),
      photoScreenPosition: (index) => app.photoScreenPosition(index),
      setQuality: (level) => {
        app.quality.level = clamp(Number(level) || 1, 1, 3);
        app.quality.apply();
      },
      freeze: () => {
        app.timeScale = 0;
      },
      unfreeze: () => {
        app.timeScale = 1;
      },
      setTimeScale: (value) => {
        app.timeScale = Number(value) || 0;
      },
      advance: (seconds) => app.advance(seconds),
      hoverPhoto: (index) => app.ribbon.setHover(index),
      resetCamera: () => {
        app.cameraRig.clearOverride();
        app.cameraRig.thetaGoal = 0.22;
        app.cameraRig.radiusGoal = app.cameraRig.baseRadius;
        app.cameraRig.phiGoal = app.cameraRig.basePhi;
      },
      errors: app.errors,
    };
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.stopLoop();
    this.abort.abort();
    this.input?.destroy();
    this.ribbon?.dispose();
    this.tree?.dispose();
    this.decor?.dispose();
    this.star?.dispose();
    this.snow?.dispose();
    this.sky?.dispose();
    this.ground?.dispose();
    this.winter?.dispose();
    this.environment?.dispose();
    this.post?.dispose();
    this.chimes?.dispose();
    this.ui?.destroy();
    this.renderer?.dispose();
    this.renderer?.forceContextLoss?.();
  }
}
