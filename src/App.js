import * as THREE from 'three';
import { config } from './config.js';
import { shared } from './core/shared.js';
import { CameraRig } from './core/CameraRig.js';
import { Input } from './core/Input.js';
import { PostFX } from './core/PostFX.js';
import { QualityManager, pickQuality } from './core/QualityManager.js';
import { AssetManager } from './core/AssetManager.js';
import { BootManager } from './core/BootManager.js';
import { RenderHealth } from './core/RenderHealth.js';
import { createEnvironment, createFallbackEnvironment } from './core/environment.js';
import { buildPhotoList, placeholderPhotos } from './content/photos.js';
import { createTree } from './world/Tree.js';
import { createDecor } from './world/Decor.js';
import { createStar } from './world/Star.js';
import { createRibbon } from './world/Ribbon.js';
import { createSnow } from './world/Snow.js';
import { createSky } from './world/Sky.js';
import { createGround } from './world/Ground.js';
import { createWinterScene } from './world/WinterScene.js';
import { createV5Environment } from './world/V5Environment.js';
import { createEasterEgg } from './world/EasterEgg.js';
import { createMagicFlow } from './effects/MagicFlow.js';
import { presetFor } from './world/ribbonLayout.js';
import { TREE } from './world/treeShape.js';
import { UI } from './ui/UI.js';
import { PhotoViewer } from './ui/PhotoViewer.js';
import { Letter } from './ui/Letter.js';
import { Chimes } from './audio/Chimes.js';
import { MusicManager } from './audio/MusicManager.js';
import { clamp } from './utils/math.js';

const DEFAULT_HINT = '拖动旋转 · 点亮树顶的星';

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


function isSoftwareRenderer(renderer) {
  try {
    const gl = renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const name = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
    return /swiftshader|llvmpipe|software/i.test(name);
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
    this.treeScheme = this.params.get('tree') === 'card'
      ? 'card'
      : this.params.get('tree') === 'needle'
        ? 'needle'
        : this.params.get('tree') === 'v4'
          ? 'v4'
          : 'v5';
    this.haloMode = this.params.get('ring') === '1';

    this.errors = [];
    this.health = new RenderHealth();
    this.fallbackMode = false;
    this.photoLoaded = 0;
    this.ready = false;
    this.focusIndex = -1;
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
    this.tmpVecB = new THREE.Vector3();

    this.abort = new AbortController();
    this.onWindowError = (event) => {
      const message = String(event.message || event.error || 'unknown error');
      this.errors.push(message);
      this.health.record('window-error', { message: message.slice(0, 400) });
    };

    if (!webglAvailable() || this.forceFallback) {
      this.startFallback().catch((error) => {
        console.error('[evergreen] static fallback failed', error);
        this.errors.push(String(error?.message || error));
        this.ui?.showFallback?.();
        this.ui?.finishLoading?.();
      });
      return;
    }

    try {
      this.init().catch((error) => {
        console.error('[evergreen] init failed', error);
        this.errors.push(String(error?.message || error));
        this.showFallback(error);
      });
    } catch (error) {
      console.error('[evergreen] init failed', error);
      this.errors.push(String(error?.message || error));
      this.showFallback(error);
    }
  }

  get mode() {
    if (this.fallbackMode) return 'fallback';
    if (!this.ready) return this.bootMode || 'boot';
    if (this.focusIndex >= 0) return 'focus';
    if (this.egg && this.egg.act !== 'sealed') return 'egg';
    return 'idle';
  }

  get act() {
    return this.egg?.act ?? 'boot';
  }

  async startFallback(error) {
    if (this.fallbackMode) {
      if (error) console.error('[evergreen]', error);
      return;
    }
    this.fallbackMode = true;
    this.bootMode = 'fallback';
    this.stopLoop();
    try { this.music?.dispose?.(); } catch { /* noop */ }
    this.music = null;
    this.health.record('static-fallback', { error: String(error?.message || error || 'WebGL unavailable') });
    if (error) console.warn('[evergreen]', error);

    this.ui = new UI();
    this.ui.setLoading(0.12);
    this.ui.setLoadingDetail('正在准备一张可以打开的圣诞贺卡');
    this.viewer = new PhotoViewer({
      onPrev: () => this.stepFocus(-1),
      onNext: () => this.stepFocus(1),
      onClose: () => this.closeFocus(),
    });
    this.letter = new Letter({ onClose: () => this.closeLetter() });
    this.music = new MusicManager({
      enabled: Boolean(config.options.sound),
      volume: config.options.musicVolume ?? 1,
      onState: (state) => this.ui.setSoundState(state),
    });
    this.chimes = new Chimes({ music: this.music });
    this.chimes.setEnabled(this.music.state.enabled);
    this.ui.setSoundState(this.music.state);

    try {
      this.photos = await buildPhotoList({
        deferAspect: true,
        onProgress: (progress) => this.ui.setLoading(0.18 + progress * 0.68),
      });
    } catch (photoError) {
      this.errors.push(`fallback photos: ${photoError}`);
      this.photos = placeholderPhotos();
    }

    // 静态贺卡不需要三维状态机，但保留与主场景相同的交互对象，
    // 这样照片焦点、连续浏览和信件逻辑可以原样复用。
    this.egg = {
      act: 'open',
      open: true,
      busy: false,
      update() {},
      trigger() { return false; },
      close() { return false; },
    };
    this.ui.showStaticCard({
      onStar: () => this.staticMagic(),
      onPhoto: (index) => this.showStaticPhoto(index),
      onOpenLetter: () => this.openLetter(),
      onToggleSound: () => this.toggleSound(),
    });
    this.ui.setSoundState(this.music.state);
    this.ui.setLoading(1);
    this.ui.setLoadingDetail('');
    this.ui.finishLoading();
    this.ready = true;
    this.music.tryAutoplay().catch(() => {});
    this.exposeApi();
  }

  staticMagic() {
    this.ui?.playStaticMagic?.();
    this.chimes?.star?.();
    this.music?.setScene('open', { fade: 2.2 });
  }

  showStaticPhoto(index) {
    if (!this.photos?.length) return;
    this.focusIndex = Math.max(0, Math.min(this.photos.length - 1, Number(index) || 0));
    this.viewer?.show(this.focusIndex, this.photos);
    this.chimes?.photo?.();
    this.stage?.classList.add('is-focus');
  }

  showFallback(error) {
    if (this.fallbackMode) {
      this.ui?.toast?.('贺卡模式已经打开', 1800);
      return;
    }
    this.startFallback(error);
  }

  async init() {
    this.bootPhases = {};
    const mark = (key) => { this.bootPhases[key] = Math.round(performance.now()); };
    this._mark = mark;
    mark('start');
    this.ui = new UI();
    this.boot = new BootManager({ ui: this.ui, health: this.health, marks: mark });
    this.boot.set(0.04, '正在准备第一束灯光');
    this.mobile = window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 780;
    this.adaptive = this.params.get('adaptive') !== '0';
    this.dprCap = this.mobile
      ? config.performance.maxPixelRatioMobile
      : config.performance.maxPixelRatioDesktop;
    this.initialLevel = pickQuality({ mobile: this.mobile, forced: this.forcedQuality });

    this.viewer = new PhotoViewer({
      onPrev: () => this.stepFocus(-1),
      onNext: () => this.stepFocus(1),
      onClose: () => this.closeFocus(),
    });
    this.letter = new Letter({
      onClose: () => this.closeLetter(),
    });
    this.music = new MusicManager({
      enabled: Boolean(config.options.sound),
      volume: config.options.musicVolume ?? 1,
      onState: (state) => this.ui.setSoundState(state),
    });
    this.chimes = new Chimes({ music: this.music });
    this.chimes.setEnabled(this.music.state.enabled);
    this.ui.setSoundState(this.music.state);

    // 照片清单不再阻塞主场景：配置里已有 aspect 时直接建丝带，缩略图
    // 由 Ribbon 在后台按需加载。这样手机首屏先看到完整的树，而不是先
    // 等 12 张图片探测宽高。
    this.photos = await buildPhotoList({
      deferAspect: true,
      onProgress: (progress) => this.boot.set(0.05 + progress * 0.09, '正在整理回忆的照片'),
    });
    this.boot.set(0.14, '正在搭建冬夜');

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
    this.renderer.toneMappingExposure = 1.16;
    this.renderer.setClearColor(new THREE.Color(config.theme.ink), 1);

    const width = Math.max(1, this.stage.clientWidth);
    const height = Math.max(1, this.stage.clientHeight);
    this.renderer.setSize(width, height, false);
    this.renderer.debug.checkShaderErrors = true;
    this.renderer.debug.onShaderError = (gl, program, vertexShader, fragmentShader) => {
      const info = gl.getProgramInfoLog(program) || '';
      const vertexLog = gl.getShaderInfoLog(vertexShader) || '';
      const fragmentLog = gl.getShaderInfoLog(fragmentShader) || '';
      this.health.record('shader-error', {
        program: String(info).slice(0, 500),
        vertex: String(vertexLog).slice(0, 500),
        fragment: String(fragmentLog).slice(0, 500),
      });
      this.errors.push(`shader: ${String(info || vertexLog || fragmentLog).slice(0, 240)}`);
    };
    this.assets = new AssetManager({
      renderer: this.renderer,
      health: this.health,
      retries: 1,
      timeout: this.mobile ? 9000 : 7000,
    });
    mark('renderer');

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2('#0a2024', 0.021);
    this.scene.background = new THREE.Color(config.theme.ink);
    this.camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 140);

    this.cameraRig = new CameraRig(this.camera);
    this.cameraRig.setAspect(width / height);
    this.cameraRig.autoRotate = Boolean(config.options.autoRotate);
    this.cameraRig.autoSpeed = config.options.idleSpeed ?? 0.035;

    mark('preWorld');
    this.post = new PostFX(this.renderer, this.scene, this.camera, { mobile: this.mobile, grain: this.params.get('grain') });

    this.setupLights();
    this.setupWorld();

    mark('world');
    this.quality = new QualityManager({
      renderer: this.renderer,
      post: this.post,
      forced: this.forcedQuality,
      onLevelChange: (level) => {
        this.post.setQuality(level);
        this.applySnowDensity(level);
        this.applyNeedleDensity(level);
        this.resizePending = true;
      },
    });
    this.mobile = this.quality.mobile;
    this.quality.apply();

    this.ui.bind({
      onClosePhoto: () => this.closeFocus(),
      onCloseEgg: () => this.exitEgg(),
      onToggleSound: () => this.toggleSound(),
      onVolume: (value) => this.music.setVolume(value),
      onStarKey: () => this.illuminate(),
      onOpenLetter: () => this.openLetter(),
    });
    this.ui.setSoundState(this.music.state);
    this.ui.setStarKeyVisible(false);

    mark('quality');
    this.egg = createEasterEgg({
      star: this.star,
      ribbon: this.ribbon,
      tree: this.tree,
      decor: this.decor,
      magic: this.magic,
      cameraRig: this.cameraRig,
      ui: this.ui,
      chime: this.chimes,
      audio: this.music,
      reducedMotion: this.reduceMotion,
    });

    this.input = new Input(this.canvas, {
      onDrag: (dx, dy) => {
        if (this.focusIndex < 0) this.cameraRig.drag(dx, dy);
      },
      onZoom: (delta) => {
        if (this.focusIndex < 0) this.cameraRig.zoomBy(delta);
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
    this.applyNeedleDensity(this.quality.level);
    this.ui.buildA11y(this.photos, (index) => this.focusPhoto(index));

    this.cameraRig.update(0.016, 0);
    // 首帧编译只覆盖用户第一眼必须看到的树、雪地、天空、星星和灯饰。
    // 不再 compileAsync(整个 scene)：隐藏的相框、信件装饰和魔法材质会
    // 让移动 GPU 在加载阶段编译上百个 program，反而把遮罩卡住。
    // 魔法 Shader 在首屏结束后用空闲时间预编译，点击星星时仍然不冷启动。
    const compilePromise = this.compileBootShaders();

    this.clock = null;
    this.lastFrame = performance.now();
    this.startLoop();
    mark('loop');
    this.boot.set(0.3, '正在准备灯光与树影');
    this.finishBoot(compilePromise);
    mark('finishBoot');

    this.exposeApi();
  }

  setupLights() {
    this.hemi = new THREE.HemisphereLight('#7fa8ad', '#040d11', 0.78);
    this.scene.add(this.hemi);

    this.keyLight = new THREE.DirectionalLight('#c4d9de', 1.35);
    this.keyLight.position.set(-5.5, 10, 7);
    this.scene.add(this.keyLight);

    // 暖光放在树冠外侧，只给前景枝叶一点透光，不再在树体中心烧出白斑。
    this.treeGlow = new THREE.PointLight('#ffb26e', 7.2, 13, 2);
    this.treeGlow.position.set(0, 3.9, 4.8);
    this.scene.add(this.treeGlow);

    // 上层树冠的暖补光：树顶不能黑成剪影，否则上半棵树的针叶和装饰都看不见。
    this.treeTopGlow = new THREE.PointLight('#ffc07a', 4.6, 8.0, 2);
    this.treeTopGlow.position.set(-0.4, 6.5, 4.2);
    this.scene.add(this.treeTopGlow);

    // 正面暖补光：让最近的针叶有一点透光，避免整棵树变成黑剪影
    this.fillLight = new THREE.PointLight('#ffd0a3', 2.8, 13, 2);
    this.fillLight.position.set(3.6, 2.2, 6.2);
    this.scene.add(this.fillLight);

    this.rimLight = new THREE.PointLight('#70c9c3', 5.6, 16, 2);
    this.rimLight.position.set(-5.5, 4.2, -6);
    this.scene.add(this.rimLight);

    // 底部暖光：冷杉下层枝条离主光最远，没有这盏灯会黑成一团灌木。
    // 只覆盖树根与礼物附近，不参与树冠上半部的造型。
    this.baseGlow = new THREE.PointLight('#ffc185', 5.8, 8.5, 2);
    this.baseGlow.position.set(0.9, 1.15, 3.8);
    this.scene.add(this.baseGlow);

    // 冷色侧补：把树体左侧从黑块里拉回来，同时保留暖冷对比。
    this.leftFill = new THREE.PointLight('#b9dcd6', 2.5, 14, 2);
    this.leftFill.position.set(-5.6, 5.2, 5.4);
    this.scene.add(this.leftFill);

    // 月光方向光：给中景冷杉一层蓝灰轮廓，让森林有纵深而不是黑纸片。
    this.moonLight = new THREE.DirectionalLight('#8fc6d2', 0.8);
    this.moonLight.position.set(-12, 16, -18);
    this.scene.add(this.moonLight);

    // 低角度月光擦过雪面，让法线起伏和雪脊有可读的明暗。
    this.snowRake = new THREE.DirectionalLight('#a9cdd5', 0.68);
    this.snowRake.position.set(-14, 4.0, 7);
    this.scene.add(this.snowRake);
  }

  setupWorld() {
    const level = this.initialLevel;
    // V4 的画质分级不改变树冠体积：只收最细的近景小枝。
    const needleDensity = level === 3 ? 0.82 : level === 2 ? 0.92 : 1;
    const needleCount = this.mobile ? 54000 : 90000;

    // 仅用于压力测试：?photos=24&stress=1 会把现有照片循环成 24 张，
    // 验证布局、时间线和资源稳定性；正式默认仍是 12 张不重复照片。
    const stressCount = Number(this.params.get('photos'));
    if (this.params.get('stress') === '1' && stressCount > this.photos.length && stressCount <= 48) {
      const base = this.photos.slice();
      this.photos = Array.from({ length: stressCount }, (_, index) => {
        const source = base[index % base.length];
        return {
          ...source,
          id: `${source.id}-stress-${index + 1}`,
          index,
          title: `${source.title} · ${String(index + 1).padStart(2, '0')}`,
        };
      });
    }

    this.tree = createTree({
      scheme: this.treeScheme,
      density: needleDensity,
      needleCount,
      seed: 20261225,
      assets: this.assets,
    });
    this.scene.add(this.tree.group);

    this.decor = createDecor(this.tree);
    this.scene.add(this.decor.group);

    this.star = createStar({ touch: this.mobile });
    this.scene.add(this.star.group);

    const width = Math.max(1, this.stage.clientWidth);
    const height = Math.max(1, this.stage.clientHeight);
    this.ribbon = createRibbon(this.photos, {
      preset: presetFor(width, height),
      anisotropy: this.renderer.capabilities.getMaxAnisotropy(),
      onPhotoReady: () => {
        this.photoLoaded += 1;
      },
      onPhotoError: (index) => {
        this.errors.push(`photo ${index + 1} failed to decode`);
        this.health.record('photo-error', { index, source: 'ribbon-thumb' });
      },
    });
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

    this.winter = createWinterScene({ sampleHeight: this.ground.sampleHeight });
    this.winter.setViewport(width, height);
    this.scene.add(this.winter.group);

    this.environmentV5 = createV5Environment({
      sampleHeight: this.ground.sampleHeight,
    });
    this.scene.add(this.environmentV5.group);

    this.magic = createMagicFlow({
      topY: TREE.baseY + TREE.height + 0.52,
      baseY: 0.55,
      height: TREE.height,
      quality: this.initialLevel,
      touch: this.mobile,
    });
    this.magic.group.visible = false;
    this.scene.add(this.magic.group);

    // 软件渲染器（SwiftShader/llvmpipe）跑 PMREM 会阻塞十几秒，
    // 直接跳过环境反射；硬件 GPU 仍保留完整的金色/玻璃高光。
    this.softwareRenderer = isSoftwareRenderer(this.renderer);
    this.environment = this.softwareRenderer
      ? createFallbackEnvironment()
      : createEnvironment(this.renderer);
    {
      this.decor.setEnvironment(this.environment.texture);
      this.ribbon.setEnvironment(this.environment.texture);
      this.star.material.envMap = this.environment.texture;
      this.star.material.needsUpdate = true;
    }

    if (this.haloMode) this.ribbon.setHaloMode(true);
  }

  applySnowDensity(level) {
    if (!this.snow) return;
    this.snow.setDensity(level === 3 ? 0.55 : level === 2 ? 0.8 : 1);
  }

  applyNeedleDensity(level) {
    if (!this.tree) return;
    if (this.tree.scheme === 'v5') {
      // 低画质只收最细的枝尖簇和积雪，枝叶体积与灯饰不动。
      this.tree.setNeedleRatio(level === 3 ? 0.72 : level === 2 ? 0.88 : 1);
      return;
    }
    if (this.tree.scheme === 'v4') {
      // 只收最细小的近景枝条；树冠外轮廓和体积保持完整。
      this.tree.setNeedleRatio(level === 3 ? 0.82 : level === 2 ? 0.92 : 1);
      return;
    }
    if (this.tree.scheme !== 'needle') return;
    this.tree.setNeedleRatio(level === 3 ? 0.48 : level === 2 ? 0.74 : 1);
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
        if (this.letter?.open) {
          if (event.key === 'Escape') this.closeLetter();
          return;
        }
        if (this.viewer?.open) {
          if (event.key === 'Escape') this.closeFocus();
          else if (event.key === 'ArrowLeft') this.stepFocus(-1);
          else if (event.key === 'ArrowRight') this.stepFocus(1);
          return;
        }
        if (event.key !== 'Escape') return;
        if (this.focusIndex >= 0) this.closeFocus();
        else if (this.egg && this.egg.act !== 'sealed') this.exitEgg();
      },
      { signal },
    );

    // 浏览器允许时，任意第一次真实操作都可以解锁音频；这不是“自动播放
    // 失败后的重试循环”，只监听一次，避免反复 resume 干扰用户。
    const unlockAudio = () => {
      if (this.music?.state.enabled && !this.music.state.playing) {
        this.music.unlock().catch(() => {});
      }
    };
    window.addEventListener('pointerdown', unlockAudio, { signal, once: true });
    window.addEventListener('keydown', unlockAudio, { signal, once: true });

    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.hidden) {
          this.stopLoop();
          this.music?.setHidden(true);
        } else if (!this.contextLost) {
          this.lastFrame = performance.now();
          this.startLoop();
          this.music?.setHidden(false);
        }
      },
      { signal },
    );

    this.canvas.addEventListener(
      'webglcontextlost',
      (event) => {
        event.preventDefault();
        this.contextLost = true;
        this.health.record('context-lost', {});
        this.stopLoop();
        this.ui?.showRecovering?.();
        this.ui.toast('画面暂时中断，正在等待图形上下文恢复…', 4000);
        this.errors.push('webgl context lost');
        // 恢复事件并不保证一定到达（部分内置浏览器只丢不还）。给用户
        // 一张可继续打开的静态贺卡，而不是让画面永久停在白色。
        clearTimeout(this.recoveryTimer);
        this.recoveryTimer = setTimeout(() => {
          if (this.contextLost && !this.fallbackMode) {
            this.startFallback(new Error('WebGL context did not recover')).catch(() => {});
          }
        }, 3200);
      },
      { signal },
    );

    this.canvas.addEventListener(
      'webglcontextrestored',
      () => {
        this.contextLost = false;
        clearTimeout(this.recoveryTimer);
        this.lastFrame = performance.now();
        this.health.record('context-restored', {});
        this.ui?.hideRecovering?.();
        // 上下文恢复后不能只恢复循环：先确认叶片纹理仍在、再让渲染器
        // 重新上传一次核心纹理，最后才揭开“已恢复”提示。
        const textures = this.tree?.getTextureSnapshot?.() ?? [];
        for (const item of textures) {
          if (item.map && this.renderer?.initTexture) {
            try { this.renderer.initTexture(item.map); } catch { /* context may still settle */ }
          }
        }
        const restore = this.renderer.compileAsync
          ? this.renderer.compileAsync(this.scene, this.camera).catch(() => null)
          : Promise.resolve(null);
        restore.finally(() => {
          this.health.record('context-restore-render', {
            textures: textures.length,
            treeReady: this.tree?.ready ? 'promise' : 'unknown',
          });
          this.startLoop();
          this.ui.toast('画面已恢复');
        });
      },
      { signal },
    );

    window.addEventListener('error', this.onWindowError, { signal });
    window.addEventListener(
      'unhandledrejection',
      (event) => {
        this.errors.push(`promise: ${event.reason}`);
        this.health.record('unhandled-rejection', { reason: String(event.reason).slice(0, 400) });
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
    this.renderer.setPixelRatio(
      this.quality ? this.quality.dpr : Math.min(window.devicePixelRatio || 1, this.dprCap),
    );
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.cameraRig.setAspect(width / height);
    this.post.setSize(width, height);
    if (this.ribbon) {
      this.ribbon.setViewport(width, height);
      const preset = presetFor(width, height);
      if (this.ribbon.state.preset !== preset) this.ribbon.relayout(preset);
    }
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

  viewScale() {
    const fov = THREE.MathUtils.degToRad(this.camera.fov);
    return this.renderer.domElement.height / (2 * Math.tan(fov / 2));
  }

  renderTick(dt, real) {
    if (this.needsResize()) this.resize();

    this.stepWorld(dt);

    if (this.hoverDirty && this.focusIndex < 0) this.updateHover();

    this.renderer.info.reset();
    this.post.render(real);
    this.captureInfo();

    if (this.ready && this.adaptive && !this.egg.busy && this.timeScale > 0) {
      this.quality.tick(real);
    }
  }

  stepWorld(dt) {
    this.cameraRig.update(dt, this.elapsed);
    const scale = this.viewScale();

    this.egg.update(dt, this.elapsed, scale);
    this.camera.userData.viewScale = scale;
    this.star.update(this.camera, this.elapsed, dt);
    this.decor.update(this.camera, this.renderer.domElement.height, this.egg.open ? 0.7 : 0);
    this.ribbon.update(dt, this.elapsed, this.camera);
    this.snow.update(dt, this.camera, this.renderer.domElement.height, 1);
    this.winter.update(dt, this.elapsed);
    this.environmentV5.update(this.elapsed, this.camera);

    if (this.focusIndex >= 0 && this.ribbon?.group.visible) {
      const card = this.photoScreenRect(this.focusIndex);
      if (card) this.post.setFocus(true, card.cx, card.cy, card.hx, card.hy);
      else this.post.setFocus(false);
    } else {
      this.post.setFocus(false);
    }
    this.post.updateFocus(dt);

    if (document.body.dataset.act !== this.egg.act) {
      document.body.dataset.act = this.egg.act;
    }
  }

  /**
   * Deterministic time advance, used by the visual / interaction tests so that
   * software-rendered headless runs do not undersample slow transitions.
   */
  advance(seconds) {
    if (this.needsResize()) this.resize();
    const total = clamp(Number(seconds) || 0, 0, 16);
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
    this.star.setHovered(false);
    this.canvas.classList.remove('is-pointing');
  }

  updateHover() {
    this.hoverDirty = false;
    if (!this.pointerInside) return;
    const hit = this.pick(this.lastPointer.x, this.lastPointer.y);
    this.star.setHovered(hit?.type === 'star');
    if (hit?.type === 'photo') {
      this.canvas.classList.add('is-pointing');
      this.ribbon.setHover(hit.index);
    } else {
      this.canvas.classList.add('is-pointing');
      this.ribbon.setHover(-1);
    }
    if (!hit) this.canvas.classList.remove('is-pointing');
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

    const candidates = [
      ...this.ribbon.items.filter((item) => item.reveal > 0.72).map((item) => item.hit),
      this.star.hit,
    ];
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

    const hit = this.pick(clientX, clientY);
    if (hit?.type === 'star') {
      this.toggleStar();
      return;
    }
    if (hit?.type === 'photo') {
      this.focusPhoto(hit.index);
      return;
    }
    if (this.focusIndex >= 0) this.closeFocus();
  }

  toggleStar() {
    if (!this.ready) return;
    if (this.fallbackMode) {
      this.staticMagic();
      return;
    }
    if (this.egg.act === 'sealed') {
      if (this.haloMode) this.ribbon.setHaloMode(true);
      this.egg.trigger();
      this.idleTime = 0;
      return;
    }
    if (this.egg.act === 'open' || this.egg.act === 'revealing') {
      this.exitEgg();
    }
  }

  /** 无障碍入口：只负责点亮，不会把已经展开的回忆收起。 */
  illuminate() {
    if (!this.ready) return;
    if (this.fallbackMode) {
      this.staticMagic();
      return;
    }
    if (this.egg.act === 'sealed') {
      if (this.haloMode) this.ribbon.setHaloMode(true);
      this.egg.trigger();
      this.idleTime = 0;
    }
  }

  focusPhoto(index) {
    if (!this.ready) return;
    if (this.fallbackMode) {
      this.showStaticPhoto(index);
      return;
    }
    const item = this.ribbon?.items[index];
    if (!item || item.reveal < 0.72 || !item.loaded) return;

    if (this.focusIndex >= 0) {
      // 连续浏览：只换 DOM 照片，不重置相机、不重播音乐。
      this.focusIndex = index;
      this.viewer.show(index, this.photos);
      this.chimes.photo();
      return;
    }

    // 相机只做一个克制的推近，真正清晰的照片由 DOM 层承载。
    // 树、彩灯线、礼物和丝带在这一状态下让位，避免任何角度切到人物头部。
    const direction = this.cameraRig.target.clone().sub(this.camera.position).normalize();
    const camPos = this.camera.position.clone().addScaledVector(direction, 0.82);
    this.cameraRig.setOverride(camPos, this.cameraRig.target.clone());
    this.focusIndex = index;
    this.ribbon.setFocus(index);
    this.ribbon.group.visible = false;
    if (this.tree) this.tree.group.visible = false;
    if (this.decor) this.decor.group.visible = false;
    if (this.star) this.star.group.visible = false;
    if (this.magic) this.magic.group.visible = false;

    this.ui.setFocusModeUI(true);
    this.stage.classList.add('is-focus');
    this.viewer.show(index, this.photos);
    this.chimes.photo();
    this.canvas.classList.remove('is-pointing');
    this.ribbon.setHover(-1);
    this.post.setFocus(false);
  }

  stepFocus(delta) {
    if (this.focusIndex < 0 || !this.viewer?.open) return;
    if (delta > 0) this.viewer.next();
    else this.viewer.prev();
    this.focusIndex = this.viewer.currentIndex;
    this.chimes.photo();
  }

  closeFocus() {
    if (this.focusIndex < 0 && !this.viewer?.open) return;
    this.viewer?.close();
    this.ribbon?.setFocus(-1);
    if (this.ribbon) this.ribbon.group.visible = true;
    if (this.tree) this.tree.group.visible = true;
    if (this.decor) this.decor.group.visible = true;
    if (this.star) this.star.group.visible = true;
    if (this.magic) this.magic.group.visible = Boolean(this.egg && this.egg.act !== 'sealed');
    this.ui?.setFocusModeUI(false);
    this.stage?.classList.remove('is-focus');
    this.cameraRig?.clearOverride();
    this.focusIndex = -1;
    this.idleTime = 0;
    this.chimes?.click();
    this.post?.setFocus(false);
    if (!this.fallbackMode && this.egg && this.egg.act !== 'sealed') {
      this.cameraRig.radiusGoal = Math.min(19.5, this.cameraRig.baseRadius * 1.07);
      this.cameraRig.phiGoal = this.cameraRig.basePhi + 0.015;
    }
  }

  openLetter() {
    if (!this.letter?.enabled) return;
    if (!this.fallbackMode && this.egg?.act === 'sealed') return;
    this.letter.show();
    this.chimes?.click();
  }

  closeLetter() {
    this.letter?.close();
    this.chimes.click();
  }

  getPhotoPose(index) {
    const item = this.ribbon?.items[index];
    if (!item) return null;
    const photo = this.photos[index];
    const normal = new THREE.Vector3();
    item.group.getWorldDirection(normal);
    if (normal.lengthSq() < 1e-6) normal.set(0, 0, 1);
    normal.normalize();
    const position = item.group.getWorldPosition(new THREE.Vector3());
    // 卡片是双面的，getWorldDirection 可能指向树内。焦点相机必须站在
    // 当前观众这一侧，否则会钻进树冠里，照片被枝叶完全挡住。
    const toCamera = this.camera.position.clone().sub(position);
    if (normal.dot(toCamera) < 0) normal.negate();
    return {
      index,
      position,
      normal,
      title: photo?.title || config.defaultPhotoTitle,
      date: photo?.date || '',
      note: photo?.note || '',
      width: item.width,
      height: item.height,
    };
  }

  exitEgg() {
    if (!this.egg || this.egg.act === 'sealed') return;
    if (this.focusIndex >= 0) this.closeFocus();
    this.egg.close();
    this.idleTime = 0;
    this.ribbon?.setHaloMode(false);
  }

  async toggleSound() {
    if (this.music.state.playing) {
      this.music.disable();
      this.chimes.setEnabled(false);
      this.ui.toast('声音已关闭', 1600);
      return;
    }
    this.chimes.setEnabled(true);
    const ok = await this.music.enable();
    if (ok) {
      this.chimes.click();
      this.ui.toast('声音已开启', 1600);
    } else {
      this.ui.toast('浏览器还在等待一次点击，再试一次即可', 2400);
    }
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
      visible:
        this.tmpVec.z < 1 &&
        item.group.visible &&
        item.group.scale.x > 0.1 &&
        item.reveal > 0.72 &&
        item.opacity > 0.2,
      reveal: item.reveal,
      opacity: item.opacity,
      width: item.width,
      height: item.height,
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
    const hw = item.width * 0.56;
    const hh = item.height * 0.6;
    const corners = [
      [-hw, -hh],
      [hw, -hh],
      [hw, hh],
      [-hw, hh],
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

  async finishBoot(compilePromise = Promise.resolve(null)) {
    // 关键路径：核心叶片纹理有结果（成功或回退） -> 首屏 Shader 编译有结果
    // （完成或超时） -> 主场景至少真正绘制过一帧。照片缩略图不在关键路径里。
    const treeReady = this.tree?.ready || this.tree?.texturePromise || Promise.resolve(true);
    await this.boot.wait(treeReady, {
      timeout: this.mobile ? 6500 : 6000,
      label: '正在展开树冠',
      weight: 0.34,
    });
    await this.boot.wait(compilePromise, {
      timeout: this.mobile ? 4200 : 6500,
      label: '正在点亮灯饰',
      weight: 0.22,
    });
    await this.boot.wait(this.waitForFirstFrame(), {
      timeout: 3500,
      label: '正在调整最后一束光',
      weight: 0.12,
    });

    this.boot.finish('圣诞夜准备好了');
    this.ready = true;
    this.ui.finishLoading();
    this.ui.setStarKeyVisible(true);
    this.ui.setHint(config.star?.hint || DEFAULT_HINT);
    this.ui.setFocusModeUI(false);
    this.scheduleMagicPrecompile();

    // 首次进入尝试自动播放；被浏览器拒绝时只显示一个克制的“开启声音”
    // 入口，不弹原生提示，也不阻断星星和照片交互。
    this.music.tryAutoplay().catch(() => {});
    this.ui.setSoundState(this.music.state);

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

  waitForFirstFrame(timeout = 3500) {
    return new Promise((resolve) => {
      const start = performance.now();
      const check = () => {
        const drawn = (this.lastInfo?.drawCalls || 0) > 0 && (this.lastInfo?.triangles || 0) > 0;
        if (drawn) {
          this.health.record('first-frame', {
            drawCalls: this.lastInfo.drawCalls,
            triangles: this.lastInfo.triangles,
            textures: this.lastInfo.textures,
          });
          resolve(true);
          return;
        }
        if (performance.now() - start > timeout) {
          this.health.record('first-frame-timeout', { timeout });
          resolve(false);
          return;
        }
        requestAnimationFrame(check);
      };
      check();
    });
  }

  /**
   * 分组编译，避免一次 compileAsync(scene) 把主线程锁死十几秒。
   * 每完成一组都会让出一次事件循环，加载文案和进度仍能更新。
   */
  async compileBootShaders() {
    if (!this.renderer?.compileAsync) return true;
    const groups = [
      ['sky', this.sky?.mesh, this.sky?.dots],
      ['ground', this.ground?.group],
      ['tree', this.tree?.group],
      ['star', this.star?.group],
      ['decor', this.decor?.group],
      ['winter', this.winter?.group],
      ['forest', this.environmentV5?.group],
      ['ribbon', this.ribbon?.group],
    ];
    for (const [name, ...objects] of groups) {
      for (const object of objects.filter(Boolean)) {
        const started = performance.now();
        try {
          // 故障注入：只用于验证编译失败时首屏仍能降级，不会伪造真实 GPU 错误。
          if (this.params.get('shaderfail') === '1' && name === 'tree') {
            throw new Error('injected shader compile failure');
          }
          await this.renderer.compileAsync(object, this.camera);
          this.health.record('shader-compiled', {
            group: name,
            ms: Math.round(performance.now() - started),
            programs: this.renderer.info.programs?.length ?? 0,
          });
        } catch (error) {
          this.health.record('shader-compile-error', {
            group: name,
            error: String(error?.message || error),
          });
        }
      }
      // 让出一帧，加载遮罩的计时器才有机会检查“是否已经够久了”。
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
    return true;
  }

  scheduleMagicPrecompile() {
    if (!this.renderer?.compileAsync || !this.magic) return;
    const timer = setTimeout(() => {
      if (this.disposed || this.magic.active) return;
      this.magic.group.visible = true;
      const started = performance.now();
      this.renderer.compileAsync(this.magic.group, this.camera)
        .catch(() => null)
        .finally(() => {
          if (!this.magic?.active) this.magic.group.visible = false;
          this.health.record('magic-precompiled', {
            ms: Math.round(performance.now() - started),
            programs: this.renderer.info.programs?.length ?? 0,
          });
        });
    }, 1600);
    this.timers?.add?.(timer);
    this.magicPrecompileTimer = timer;
  }

  waitForPhotos(timeout = 15000) {
    return new Promise((resolve) => {
      const start = performance.now();
      const check = () => {
        const progress = this.photos.length ? this.photoLoaded / this.photos.length : 1;
        this.ui.setLoading(0.3 + progress * 0.62);
        if (this.photoLoaded >= this.photos.length || performance.now() - start > timeout) {
          resolve();
          return;
        }
        setTimeout(check, 80);
      };
      check();
    });
  }

  stats() {
    const info = this.lastInfo || {};
    return {
      ready: this.ready,
      mode: this.mode,
      act: this.act,
      camera: this.camera ? this.camera.position.toArray().map((v) => Number(v.toFixed(2))) : null,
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
      photoAspects: this.photos?.map((photo) => Number(Number(photo.aspect).toFixed(3))) ?? [],
      visiblePhotos: this.ribbon?.visibleCount ?? 0,
      revealed: this.ribbon?.revealed ?? false,
      needles: this.tree?.needleCount ?? 0,
      treeScheme: this.tree?.scheme ?? '',
      halo: Boolean(this.haloMode),
      quality: this.quality?.level ?? 0,
      software: Boolean(this.softwareRenderer),
      music: this.music?.state ?? null,
      musicContext: this.music?.contextState ?? 'none',
      bootPhases: this.bootPhases || null,
      assets: this.assets?.snapshot?.() ?? null,
      health: this.health?.snapshot?.() ?? null,
      treeTextures: this.tree?.getTextureSnapshot?.() ?? null,
      loading: {
        progress: this.boot?.progress ?? null,
        detail: this.boot?.detail ?? '',
        visible: !this.ui?.el?.loading?.classList.contains('is-done'),
      },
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
      get act() {
        return app.act;
      },
      get focusIndex() {
        return app.focusIndex;
      },
      stats: () => app.stats(),
      focusPhoto: (index) => app.focusPhoto(index),
      closeFocus: () => app.closeFocus(),
      nextPhoto: () => app.stepFocus(1),
      prevPhoto: () => app.stepFocus(-1),
      toggleSound: () => app.toggleSound(),
      setSound: async (on) => {
        if (on) return app.music.enable();
        app.music.disable();
        return false;
      },
      setVolume: (value) => app.music.setVolume(value),
      musicState: () => app.music?.debugState(),
      // 仅给本地实录脚本使用：拿到真实的 WebAudio 总线，不伪造声音。
      captureStream: () => app.music?.captureStream ?? null,
      openLetter: () => app.openLetter(),
      closeLetter: () => app.closeLetter(),
      triggerStar: () => app.toggleStar(),
      enterEgg: () => app.illuminate(),
      exitEgg: () => app.exitEgg(),
      photoScreenPosition: (index) => app.photoScreenPosition(index),
      setQuality: (level) => {
        if (!app.quality) return;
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
      hoverPhoto: (index) => app.ribbon?.setHover(index),
      setHalo: (on) => {
        app.haloMode = Boolean(on);
        app.ribbon?.setHaloMode(app.haloMode);
      },
      resetCamera: () => {
        if (!app.cameraRig) return;
        app.cameraRig.clearOverride();
        app.cameraRig.thetaGoal = 0.22;
        app.cameraRig.radiusGoal = app.cameraRig.baseRadius;
        app.cameraRig.phiGoal = app.cameraRig.basePhi;
      },
      setView: (view = {}) => {
        const rig = app.cameraRig;
        if (!rig) return;
        rig.autoRotate = false;
        rig.clearOverride();
        if (Number.isFinite(view.theta)) rig.theta = rig.thetaGoal = view.theta;
        if (Number.isFinite(view.radius)) rig.radius = rig.radiusGoal = view.radius;
        if (Number.isFinite(view.phi)) rig.phi = rig.phiGoal = view.phi;
        if (Number.isFinite(view.targetY)) rig.target.y = view.targetY;
        if (Number.isFinite(view.targetX)) rig.target.x = view.targetX;
        if (Number.isFinite(view.targetZ)) rig.target.z = view.targetZ;
        if (Number.isFinite(view.fov)) {
          rig.fov = rig.fovGoal = view.fov;
        }
      },
      errors: app.errors,
    };
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.stopLoop();
    this.abort.abort();
    if (this.magicPrecompileTimer) clearTimeout(this.magicPrecompileTimer);
    this.input?.destroy();
    this.ribbon?.dispose();
    this.tree?.dispose();
    this.decor?.dispose();
    this.star?.dispose();
    this.magic?.dispose();
    this.snow?.dispose();
    this.sky?.dispose();
    this.ground?.dispose();
    this.winter?.dispose();
    this.environmentV5?.dispose();
    this.environment?.dispose();
    this.post?.dispose();
    this.viewer?.destroy();
    this.letter?.destroy();
    this.chimes?.dispose();
    this.music?.dispose();
    this.ui?.destroy();
    this.renderer?.dispose();
    this.renderer?.forceContextLoss?.();
  }
}
