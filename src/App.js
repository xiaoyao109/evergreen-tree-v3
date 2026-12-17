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
    const storedQuality = (() => {
      try { return localStorage.getItem('evergreen-quality'); } catch { return null; }
    })();
    this.forcedQuality = this.params.get('quality') || (storedQuality === 'high' || storedQuality === 'low' ? storedQuality : null);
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
    this.lastRawDelta = 0;
    this.lastSimDelta = 0;
    this.frameCount = 0;
    this.visibleSince = performance.now();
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
    // Invalidate any in-flight finishBoot / compile chain. A late compile must
    // never flip a failed page back to ready or create a second renderer loop.
    this.bootToken = (this.bootToken || 0) + 1;
    this.ready = false;
    this.stopLoop();
    this.health.record('static-fallback', { error: String(error?.message || error || 'WebGL unavailable') });
    if (error) console.warn('[evergreen]', error);

    this.ui = this.ui || new UI();
    this.ui.setLoading(0.12);
    this.ui.setLoadingDetail('正在准备一张可以打开的圣诞贺卡');
    this.viewer = this.viewer || new PhotoViewer({
      onPrev: () => this.stepFocus(-1),
      onNext: () => this.stepFocus(1),
      onClose: () => this.closeFocus(),
    });
    this.letter = this.letter || new Letter({
      onClose: () => this.closeLetter(),
      onOpen: () => this.chimes?.click(),
    });
    // If WebGL fails after the page has already started, keep the track that
    // is currently playing instead of restarting the music from zero.
    if (!this.music) {
      this.music = new MusicManager({
        enabled: Boolean(config.options.sound),
        volume: config.options.musicVolume ?? 1,
        onState: (state) => this.ui.setSoundState(state),
      });
    }
    this.chimes = this.chimes || new Chimes({ music: this.music });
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

  /**
   * Last-resort quality hand-off. This is deliberately a visible choice, not a
   * silent redirect: the user keeps the current scene, music and place until
   * they accept the lighter gift. A persistent low-FPS device can then use
   * lite.html without downloading Three.js a second time.
   */
  offerLite(reason = '') {
    if (this.liteOffered) return;
    this.liteOffered = true;
    // 离线单文件（standalone.html）旁边没有 lite.html，不能再把用户送往
    // 一个不存在的地址；单文件本身已经内置了同一张可用的静态贺卡。
    if (window.__EVERGREEN_STANDALONE__) {
      this.health.record('compatibility-suggested', { reason, standalone: true });
      return;
    }
    this.health.record('compatibility-suggested', { reason });
    this.ui?.showCompatibilityPrompt?.(reason, () => this.switchToLite(reason));
  }

  switchToLite(reason = '') {
    if (window.__EVERGREEN_STANDALONE__) {
      this.ui?.toast?.('当前是离线单文件，轻量贺卡已内置', 2200);
      return;
    }
    try {
      sessionStorage.setItem('evergreen-lite-handoff', JSON.stringify({
        reason,
        at: Date.now(),
        track: this.music?.state?.currentTrack || this.music?.state?.desiredTrack || 'christmas',
        unlocked: Boolean(this.music?.state?.unlocked),
        eggOpen: this.egg?.act === 'open' || this.egg?.act === 'revealing',
        photoIndex: Number.isInteger(this.focusIndex) ? this.focusIndex : -1,
        photoOpen: Boolean(this.viewer?.open),
        letterStage: this.letter?.stage || 'closed',
        letterScroll: this.letter?.el?.paper?.scrollTop || 0,
        quality: this.quality?.level || 3,
      }));
    } catch { /* private mode */ }
    const target = new URL('./lite.html', window.location.href);
    target.searchParams.set('from', 'auto');
    window.location.href = target.href;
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
      onOpen: () => this.chimes?.click(),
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
        this.stage.classList.toggle('is-direct', level >= 3);
        this.applySnowDensity(level);
        this.applyNeedleDensity(level);
        this.resizePending = true;
      },
      onCompatibility: (reason) => this.offerLite(reason),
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
    this.bindSettings();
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
    // 先编译、后启动渲染循环。V7/V8 之前是“立即 startLoop + 同时分组编译”，
    // 浏览器会在第一帧又整场编译一次，主线程被锁近十秒，加载遮罩里的文案
    // 也停住不动。现在把首帧让给分组编译：遮罩保持，编译完再开循环，第一帧
    // 不再触发整场冷编译。若编译过程抛错，finally 仍会启动循环，避免白屏。
    const compilePromise = this.compileBootShaders().finally(() => {
      if (!this.destroyed) {
        this.startLoop();
        mark('loop');
      }
    });

    this.clock = null;
    this.lastFrame = performance.now();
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

    // 移动端每次新增一盏 PointLight，所有标准材质都要重新编译并永久多算
    // 一次逐像素光照。V8 真机卡顿的主要原因之一就是桌面级 20 盏点光被原样
    // 带进了微信 WebView：首帧编译接近十秒，之后每个像素还要循环全部灯光。
    // 手机上只保留“正面树光 + 背面冷轮廓”两盏；树冠内部的暖光由 v5Tree
    // 的 uBulbWarm Shader 完成，装饰球由三盏采样灯负责，不靠堆真实光源。
    this.treeGlow = new THREE.PointLight('#ffb26e', 7.2, 13, 2);
    this.treeGlow.position.set(0, 3.9, 4.8);
    this.scene.add(this.treeGlow);

    if (!this.mobile) {
      // 上层树冠的暖补光：树顶不能黑成剪影，否则上半棵树的针叶和装饰都看不见。
      this.treeTopGlow = new THREE.PointLight('#ffc07a', 4.6, 8.0, 2);
      this.treeTopGlow.position.set(-0.4, 6.5, 4.2);
      this.scene.add(this.treeTopGlow);

      // 正面暖补光：让最近的针叶有一点透光，避免整棵树变成黑剪影
      this.fillLight = new THREE.PointLight('#ffd0a3', 2.8, 13, 2);
      this.fillLight.position.set(3.6, 2.2, 6.2);
      this.scene.add(this.fillLight);
    }

    this.rimLight = new THREE.PointLight('#70c9c3', 5.6, 16, 2);
    this.rimLight.position.set(-5.5, 4.2, -6);
    this.scene.add(this.rimLight);

    if (!this.mobile) {
      // 底部暖光：冷杉下层枝条离主光最远，没有这盏灯会黑成一团灌木。
      this.baseGlow = new THREE.PointLight('#ffc185', 2.2, 6.2, 2);
      this.baseGlow.position.set(0.9, 2.35, 4.2);
      this.scene.add(this.baseGlow);

      // 冷色侧补：把树体左侧从黑块里拉回来，同时保留暖冷对比。
      this.leftFill = new THREE.PointLight('#b9dcd6', 2.5, 14, 2);
      this.leftFill.position.set(-5.6, 5.2, 5.4);
      this.scene.add(this.leftFill);
    }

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
      needleTiers: this.mobile ? 7 : 10,
      seed: 20261225,
      assets: this.assets,
    });
    this.scene.add(this.tree.group);

    this.decor = createDecor(this.tree, { mobile: this.mobile });
    this.scene.add(this.decor.group);
    if (this.params.get('bulblights') === '0') this.decor.setBulbLighting(false);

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

    this.ground = createGround({ mobile: this.mobile });
    this.scene.add(this.ground.group);

    this.winter = createWinterScene({
      sampleHeight: this.ground.sampleHeight,
      low: this.initialLevel === 3,
    });
    this.winter.setViewport(width, height);
    this.scene.add(this.winter.group);

    this.environmentV5 = createV5Environment({
      sampleHeight: this.ground.sampleHeight,
      mobile: this.mobile,
      assets: this.assets,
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
      // The light tier keeps the visible spray count close to V8, but each
      // spray uses seven tiers instead of ten. This preserves the full crown
      // while cutting the needle triangle bill by roughly a third.
      this.tree.setNeedleRatio(
        level === 3 ? 0.78 : level === 2 ? 0.9 : 1,
        level === 3 ? 0.62 : level === 2 ? 0.84 : 1,
      );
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
      // Two clocks, deliberately:
      //   rawDelta        = wall-clock interval. FPS / percentiles / quality
      //                     decisions must see the truth, including a 5 FPS
      //                     phone. Never clamp this one.
      //   simulationDelta = clamped interval for stable animation after a
      //                     background tab, a lock screen or a long shader
      //                     compile. A 12 s resume must not teleport the scene.
      const rawDelta = Math.max(0, (now - this.lastFrame) / 1000);
      const simulationDelta = Math.min(rawDelta, 0.05);
      this.lastFrame = now;
      this.lastRawDelta = rawDelta;
      this.lastSimDelta = simulationDelta;
      this.frameCount += 1;
      if (rawDelta > 0.5) {
        this.health.record('long-frame', { ms: Math.round(rawDelta * 1000) });
      }
      // A backgrounded tab produces one enormous delta when it resumes. It is
      // a visibility event, not a rendering-speed sample; the quality monitor
      // excludes it from its rolling distribution but keeps the event above.
      const sampled = document.visibilityState === 'visible' && rawDelta < 1.5;
      if (sampled) {
        this.realElapsed += rawDelta;
        this.fps = this.fps * 0.9 + (1 / Math.max(rawDelta, 0.001)) * 0.1;
      }
      const dt = simulationDelta * this.timeScale;
      if (sampled) this.elapsed += dt;
      shared.time.value = this.elapsed;
      this.renderTick(dt, sampled ? rawDelta : 0);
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

    if (this.ready && this.adaptive && this.timeScale > 0) {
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
    // The keyboard / screen-reader list must expose all twelve memories once
    // the star has been lit, even for frames that happen to be facing away
    // from the camera. Visual ray picks still require reveal > 0.72, but the
    // accessible list is not tied to the current ribbon rotation.
    if (!item || !item.loaded || this.egg.act === 'sealed') return;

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

  bindSettings() {
    const toggle = document.getElementById('settings-toggle');
    const menu = document.getElementById('settings-menu');
    if (!toggle || !menu) return;
    const close = () => {
      menu.hidden = true;
      toggle.setAttribute('aria-expanded', 'false');
    };
    const markActive = () => {
      for (const button of menu.querySelectorAll('[data-quality]')) {
        const level = Number(button.dataset.quality) === 'high' ? 1 : 3;
        button.classList.toggle('is-active', this.quality?.level === level);
      }
    };
    toggle.addEventListener('click', (event) => {
      event.stopPropagation();
      const open = menu.hidden;
      menu.hidden = !open;
      toggle.setAttribute('aria-expanded', String(open));
      if (open) markActive();
    }, { signal: this.abort.signal });
    menu.addEventListener('click', (event) => {
      const qualityButton = event.target.closest('[data-quality]');
      if (qualityButton) {
        const level = qualityButton.dataset.quality === 'high' ? 1 : 3;
        this.quality?.setUserLevel(level);
        try { localStorage.setItem('evergreen-quality', qualityButton.dataset.quality); } catch { /* noop */ }
        markActive();
        this.chimes?.click();
        this.ui?.toast?.(level === 1 ? '已切换到高清模式' : '已切换到流畅模式', 1600);
        close();
        return;
      }
      if (event.target.closest('[data-compat]')) {
        const url = new URL(window.location.href);
        url.searchParams.set('fallback', '1');
        url.searchParams.delete('quality');
        window.location.href = url.toString();
      }
    }, { signal: this.abort.signal });
    document.addEventListener('click', (event) => {
      if (!event.target.closest('.settings')) close();
    }, { signal: this.abort.signal });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') close();
    }, { signal: this.abort.signal });
  }

  openLetter() {
    if (!this.letter?.enabled) return;
    if (!this.fallbackMode && this.egg?.act === 'sealed') return;
    // 照片焦点层关闭时根元素有 0.55s 的 visibility 延迟。如果用户刚合上
    // 照片就立刻拆信，两层会短暂叠在一起。拆信前先完整关闭焦点层。
    if (this.viewer?.open || this.focusIndex >= 0) this.closeFocus();
    this.quality?.setLocked(true);
    this.stage?.classList.add('is-letter');
    this.letter.show();
    this.chimes?.click();
  }

  closeLetter() {
    this.letter?.close();
    this.quality?.setLocked(false);
    this.stage?.classList.remove('is-letter');
    this.chimes?.click();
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
    } else if (this.music.state.error) {
      this.ui.toast('音乐加载失败，请检查网络后再点一次重试', 2800);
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
    const token = (this.bootToken || 0) + 1;
    this.bootToken = token;
    this.boot.transition('CORE_ASSET_LOADING', '正在展开树冠');
    // 关键路径：核心叶片纹理有结果（成功或回退） -> 首屏 Shader 编译有结果
    // （完成、超时或明确失败） -> 主场景至少真正绘制过一帧。照片缩略图不在关键路径里。
    const treeReady = this.tree?.ready || this.tree?.texturePromise || Promise.resolve(true);
    const treeResult = await this.boot.wait(treeReady, {
      timeout: this.mobile ? 6500 : 6000,
      fallback: false,
      label: '正在展开树冠',
      weight: 0.34,
    });
    const treeWait = this.boot.lastWait;
    if (token !== this.bootToken) return;

    this.boot.transition('CORE_ASSET_LOADING', '正在唤醒远处森林');
    const forestResult = await this.boot.wait(this.environmentV5?.forestReady || Promise.resolve(false), {
      timeout: this.mobile ? 4500 : 3500,
      fallback: false,
      label: '正在唤醒远处森林',
      weight: 0.08,
    });
    const forestWait = this.boot.lastWait;
    if (token !== this.bootToken) return;

    this.boot.transition('SHADER_PREPARING', '正在编译第一束灯光');
    const compileResult = await this.boot.wait(compilePromise, {
      timeout: this.mobile ? 4200 : 6500,
      fallback: false,
      label: '正在点亮灯饰',
      weight: 0.22,
    });
    const compileWait = this.boot.lastWait;
    if (token !== this.bootToken) return;

    this.boot.transition('RENDER_VALIDATING', '正在检查树冠与森林');
    const frameResult = await this.boot.wait(this.waitForFirstFrame(3500), {
      timeout: 4200,
      fallback: false,
      label: '正在调整最后一束光',
      weight: 0.12,
    });
    const frameWait = this.boot.lastWait;
    if (token !== this.bootToken) return;

    const validation = this.validateBootRender({ treeResult, treeWait, forestResult, forestWait, compileResult, compileWait, frameResult, frameWait });
    if (!validation.ok) {
      this.boot.transition('FAILED_RECOVERABLE', validation.reason);
      this.health.record('boot-validation-failed', validation);
      await this.startFallback(new Error(`首屏未通过渲染校验: ${validation.reason}`));
      return;
    }

    this.boot.transition(validation.degraded ? 'READY_DEGRADED_3D' : 'READY_3D', validation.reason);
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

  validateBootRender({ treeResult, treeWait, forestResult, forestWait, compileResult, compileWait, frameResult, frameWait }) {
    const info = this.lastInfo || {};
    const gl = this.renderer?.getContext?.();
    const view = this.renderer?.domElement;
    const treeMeshes = [];
    this.tree?.group?.traverse?.((child) => {
      if (child.isMesh && child.geometry) treeMeshes.push(child);
    });
    const treeHasTexture = Boolean(
      this.tree?.textureState?.a?.ready
      || this.tree?.textureState?.b?.ready
      || treeMeshes.some((mesh) => mesh.material?.map?.image),
    );
    const forest = this.environmentV5?.getForestState?.() || [];
    const forestVisible = forest.some((item) => item.visible && item.materialVisible && item.texture);
    const backdrop = forest.some((item) => /backdrop/.test(item.name) && item.visible && item.texture);
    const hasFrame = Boolean(frameResult) && (info.drawCalls || 0) > 0 && (info.triangles || 0) > 2000;
    const contextLost = Boolean(gl?.isContextLost?.() || this.contextLost);
    const treeVisible = Boolean(this.tree?.group?.visible && treeMeshes.length > 0 && treeMeshes.some((mesh) => mesh.visible));
    const reasons = [];
    // A tree texture timeout is recoverable when the local fallback leaf maps
    // are already on the materials. The old code removed the mask after the
    // timeout anyway; V9 records it as degraded instead of pretending it was
    // a successful original-texture load.
    if ((treeWait?.timedOut || treeWait?.rejected) && !treeHasTexture) reasons.push('树冠纹理超时且没有兜底');
    if (compileWait?.timedOut && !hasFrame) reasons.push('Shader 编译超时且没有可验证首帧');
    if (compileWait?.rejected || compileResult === false) {
      if (!hasFrame) reasons.push('Shader 编译失败且没有可验证首帧');
    }
    if (frameWait?.timedOut || !hasFrame) reasons.push('首帧没有可验证的绘制');
    if (!treeVisible) reasons.push('主树冠对象不可见');
    if (!treeHasTexture) reasons.push('树冠没有可用纹理');
    if (contextLost) reasons.push('WebGL 上下文丢失');
    if (!view || view.width < 2 || view.height < 2) reasons.push('画布尺寸无效');

    // A missing forest is recoverable only when the procedural backdrop is
    // actually in the scene. `visible=true` alone is never enough.
    const forestOk = forestVisible || backdrop;
    if (!forestOk) reasons.push('森林与森林兜底都不可见');
    const degraded = Boolean(
      !treeResult
      || treeWait?.timedOut
      || forestWait?.timedOut
      || !forestResult
      || compileWait?.timedOut
      || compileResult === false
      || !forestVisible,
    );
    return {
      ok: reasons.length === 0,
      degraded,
      reason: reasons.length ? reasons.join('；') : (degraded ? '主场景已渲染，部分资源使用了兜底' : '主树冠、森林与首帧均已验证'),
      checks: {
        treeWait,
        compileWait,
        frameWait,
        hasFrame,
        drawCalls: info.drawCalls || 0,
        triangles: info.triangles || 0,
        treeVisible,
        treeHasTexture,
        forestVisible,
        backdrop,
        contextLost,
        canvas: view ? [view.width, view.height] : null,
        bootHistory: this.boot.history.slice(-8),
      },
    };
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
            programs: this.lastInfo.programs,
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
    let compileOk = true;
    if (!this.renderer?.compileAsync) return true;
    // 树冠纹理是异步解码的。如果先编译、后贴图，material.map 从无到有会
    // 改变 shader 的 USE_MAP 变体，第一帧又把整棵树重编一遍——这正是
    // “编译结束到首帧之间又卡四秒”的原因。先让树冠纹理落地，再编译。
    await Promise.race([
      Promise.resolve(this.tree?.ready).catch(() => null),
      new Promise((resolve) => setTimeout(resolve, this.mobile ? 6000 : 7000)),
    ]);
    // 一次编译“首屏真正会看见的核心场景”，而不是逐组编译。
    // 逐组传 this.scene 作为 targetScene 会把组内自带的 4 盏树灯重复计入
    // 灯光数量（编译时 12 盏、渲染时 8 盏），所有装饰材质仍会在首帧重编。
    // 这里临时摘下封印态的丝带和隐藏的魔法层，让 compile 面对与首帧完全
    // 相同的场景、灯光和线性 RenderTarget；只编译一次，灯光不会被重复计数。
    const detached = [];
    for (const object of [this.ribbon?.group, this.magic?.group]) {
      if (object?.parent === this.scene) {
        this.scene.remove(object);
        detached.push(object);
      }
    }
    // 首帧通过 EffectComposer 渲染到线性色彩空间的 RenderTarget；compileAsync
    // 默认按屏幕的 sRGB 输出编译，缓存键会从 srgb 变成 srgb-linear，于是所有
    // 标准材质在第一帧重编一遍。把编译目标切到 composer 的 linear target，
    // 编译产物才和首帧真正使用的 shader 完全一致。
    const previousTarget = this.renderer.getRenderTarget();
    const compileTarget = this.post?.composer?.renderTarget1 ?? null;
    if (compileTarget) this.renderer.setRenderTarget(compileTarget);
    const started = performance.now();
    try {
      // 故障注入：只用于验证编译失败时首屏仍能降级，不会伪造真实 GPU 错误。
      if (this.params.get('shaderfail') === '1') {
        throw new Error('injected shader compile failure');
      }
      await this.renderer.compileAsync(this.scene, this.camera);
      this.health.record('shader-compiled', {
        group: 'core-scene',
        ms: Math.round(performance.now() - started),
        programs: this.renderer.info.programs?.length ?? 0,
      });
      // compile 只保证 shader 就绪，纹理仍会在第一次 draw 时集中上传。
      // 手机上十几张大纹理同时上传会把主线程锁住数秒，正好落在
      // “遮罩刚消失”的瞬间。提前上传，每几张贴图让出一帧。
      await this.warmGroupTextures(this.scene, 'core-scene');
    } catch (error) {
      compileOk = false;
      this.health.record('shader-compile-error', {
        group: 'core-scene',
        error: String(error?.message || error),
      });
    } finally {
      this.renderer.setRenderTarget(previousTarget);
      // 顺序不影响渲染；恢复为可交互的完整场景。
      for (const object of detached) this.scene.add(object);
    }
    if (this.params.get('prof') === '1') {
      this.health.record('program-keys-boot', {
        keys: (this.renderer.info.programs ?? []).map((program) => String(program.cacheKey)),
      });
      this._bootMaterialKeys = new Map();
      this.scene.traverse((object) => {
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        for (const material of materials) {
          if (!material) continue;
          const program = this.renderer.properties.get(material).currentProgram;
          if (!program) continue;
          this._bootMaterialKeys.set(material.uuid, {
            object: object.name || object.type,
            key: String(program.cacheKey),
            version: material.version,
            hasMap: Boolean(material.map),
            type: material.type,
          });
        }
      });
    }
    return compileOk;
  }

  async warmGroupTextures(object, groupName = '') {
    if (!this.renderer?.initTexture) return;
    const textures = new Set();
    const addTexture = (texture) => {
      if (texture?.isTexture && texture.image) textures.add(texture);
    };
    object.traverse((child) => {
      const materials = Array.isArray(child.material) ? child.material : [child.material];
      for (const material of materials) {
        if (!material) continue;
        for (const key of [
          'map', 'alphaMap', 'emissiveMap', 'normalMap', 'roughnessMap',
          'metalnessMap', 'bumpMap', 'aoMap', 'envMap', 'lightMap',
        ]) addTexture(material[key]);
        if (material.uniforms) {
          for (const value of Object.values(material.uniforms)) {
            if (value?.value?.isTexture) addTexture(value.value);
          }
        }
      }
    });
    if (!textures.size) return;
    const started = performance.now();
    let index = 0;
    for (const texture of textures) {
      try { this.renderer.initTexture(texture); } catch { /* 单张纹理失败不阻断首屏 */ }
      index += 1;
      if (index % 4 === 0) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
      }
    }
    this.health.record('textures-warmed', {
      group: groupName,
      count: textures.size,
      ms: Math.round(performance.now() - started),
    });
  }

  scheduleMagicPrecompile() {
    if (!this.renderer?.compileAsync || !this.magic) return;
    const timer = setTimeout(async () => {
      if (this.disposed) return;
      // 照片丝带在封印态完全不可见，不需要占用首屏的关键路径。等用户
      // 看到完整圣诞树后，再用空闲时间编译丝带与魔法材质；点击星星通常
      // 发生在几秒之后，动画开始时不会冷启动。
      if (this.ribbon?.group) {
        const ribbonStarted = performance.now();
        try {
          await this.renderer.compileAsync(this.ribbon.group, this.camera, this.scene);
          await this.warmGroupTextures(this.ribbon.group, 'ribbon-deferred');
          this.health.record('ribbon-precompiled', {
            ms: Math.round(performance.now() - ribbonStarted),
            programs: this.renderer.info.programs?.length ?? 0,
          });
        } catch {
          this.health.record('ribbon-precompile-skipped', {
            ms: Math.round(performance.now() - ribbonStarted),
          });
        }
      }
      if (this.disposed || this.magic.active) return;
      this.magic.group.visible = true;
      const started = performance.now();
      this.renderer.compileAsync(this.magic.group, this.camera, this.scene)
        .then(() => this.warmGroupTextures(this.magic.group, 'magic-deferred'))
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
      bootState: this.boot?.state || (this.fallbackMode ? 'READY_LITE' : 'BOOT'),
      bootHistory: this.boot?.history?.slice(-12) || [],
      fps: Number(this.fps.toFixed(1)),
      lastRawDelta: Number(this.lastRawDelta.toFixed(4)),
      lastSimDelta: Number(this.lastSimDelta.toFixed(4)),
      frameCount: this.frameCount,
      camera: this.camera ? this.camera.position.toArray().map((v) => Number(v.toFixed(2))) : null,
      drawCalls: info.drawCalls ?? 0,
      triangles: info.triangles ?? 0,
      points: info.points ?? 0,
      lines: info.lines ?? 0,
      geometries: info.geometries ?? 0,
      textures: info.textures ?? 0,
      programs: info.programs ?? 0,
      lights: (() => {
        let total = 0;
        let point = 0;
        this.scene?.traverse((object) => {
          if (object.isLight && object.visible) {
            total += 1;
            if (object.isPointLight) point += 1;
          }
        });
        return { total, point };
      })(),
      dpr: this.renderer?.getPixelRatio() ?? 0,
      size: [this.renderer?.domElement.width ?? 0, this.renderer?.domElement.height ?? 0],
      canvasCss: this.renderer
        ? [this.renderer.domElement.clientWidth, this.renderer.domElement.clientHeight]
        : null,
      qualityInfo: this.quality?.snapshot?.() ?? null,
      forest: this.environmentV5?.getForestState?.() ?? null,
      forestStatus: this.environmentV5?.getForestStatus?.() ?? null,
      compatibility: {
        offered: Boolean(this.liteOffered),
        suggested: Boolean(this.quality?.compatSuggested),
        reason: this.quality?.lastAdvice || '',
        lowSince: Number(this.quality?.lowSince?.toFixed?.(1) || 0),
      },
      photos: this.photos?.length ?? 0,
      loaded: this.photoLoaded,
      photoAspects: this.photos?.map((photo) => Number(Number(photo.aspect).toFixed(3))) ?? [],
      visiblePhotos: this.ribbon?.visibleCount ?? 0,
      revealed: this.ribbon?.revealed ?? false,
      needles: this.tree?.getInstanceStats?.().needles.visible ?? 0,
      treeInstances: this.tree?.getInstanceStats?.() ?? null,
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

