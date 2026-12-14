import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { damp } from '../utils/math.js';

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uResolution: { value: new THREE.Vector2(1, 1) },
    uVignette: { value: 0.5 },
    uGrain: { value: 0.05 },
    uCA: { value: 0.0016 },
    uFocus: { value: 0 },
    uFocusCenter: { value: new THREE.Vector2(0.5, 0.47) },
    uFocusHalf: { value: new THREE.Vector2(0.16, 0.3) },
    uAspect: { value: 1 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    precision highp float;

    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform vec2 uResolution;
    uniform float uVignette;
    uniform float uGrain;
    uniform float uCA;
    uniform float uFocus;
    uniform vec2 uFocusCenter;
    uniform vec2 uFocusHalf;
    uniform float uAspect;

    varying vec2 vUv;

    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
    }

    void main() {
      vec2 uv = vUv;
      vec2 center = uv - 0.5;
      float radius = length(center);

      float ca = uCA * smoothstep(0.2, 0.8, radius);
      vec3 color;
      color.r = texture2D(tDiffuse, uv + center * ca).r;
      color.g = texture2D(tDiffuse, uv).g;
      color.b = texture2D(tDiffuse, uv - center * ca).b;

      // A screen-space photographic falloff: keep the focused print crisp,
      // then dissolve the close-up foliage into a soft bokeh halo outside it.
      if (uFocus > 0.001) {
        vec2 q = abs(uv - uFocusCenter);
        vec2 outside = max(q - uFocusHalf, vec2(0.0));
        vec2 margin = vec2(0.12, 0.15);
        float d = length(outside / margin);
        float blurMask = smoothstep(0.0, 1.0, d) * uFocus;
        if (blurMask > 0.001) {
          float radius = 0.005 + 0.009 * blurMask;
          vec3 blurred = vec3(0.0);
          for (int i = 0; i < 24; i += 1) {
            float t = (float(i) + 0.5) / 24.0;
            float rr = sqrt(t);
            float a = float(i) * 2.3999632;
            vec2 off = vec2(cos(a) / uAspect, sin(a)) * radius * rr;
            blurred += texture2D(tDiffuse, uv + off).rgb;
          }
          blurred /= 24.0;
          color = mix(color, blurred, blurMask * 0.78);
        }
      }

      float vignette = 1.0 - smoothstep(0.18, 0.92, radius);
      color *= mix(1.0, vignette, uVignette);

      float grain = hash(uv * uResolution + fract(uTime) * 60.0) - 0.5;
      color += grain * uGrain;

      color += vec3(0.0025, 0.003, 0.0045);
      gl_FragColor = vec4(max(color, 0.0), 1.0);
    }
  `,
};

export class PostFX {
  constructor(renderer, scene, camera, options = {}) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.mobile = options.mobile ?? false;

    const size = renderer.getSize(new THREE.Vector2());
    const buffer = renderer.getDrawingBufferSize(new THREE.Vector2());

    this.composer = new EffectComposer(renderer);
    this.composer.renderTarget1.samples = this.mobile ? 0 : 4;
    this.composer.renderTarget2.samples = this.mobile ? 0 : 4;

    this.renderPass = new RenderPass(scene, camera);
    this.composer.addPass(this.renderPass);

    const bloomResolution = new THREE.Vector2(
      Math.max(1, Math.round(buffer.x * 0.5)),
      Math.max(1, Math.round(buffer.y * 0.5)),
    );

    this.bloomPass = new UnrealBloomPass(bloomResolution, 0.3, 0.55, 1.15);
    this.composer.addPass(this.bloomPass);

    this.gradePass = new ShaderPass(GradeShader);
    const grainMode = options.grain || 'light';
    this.gradePass.uniforms.uGrain.value = grainMode === '0' || grainMode === 'off'
      ? 0
      : grainMode === 'original'
        ? (this.mobile ? 0.02 : 0.016)
        : (this.mobile ? 0.0025 : 0.003);
    this.gradePass.uniforms.uVignette.value = 0.52;
    this.composer.addPass(this.gradePass);

    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);

    this.focus = 0;
    this.focusTarget = 0;
    this.direct = false;
    this.baseExposure = renderer.toneMappingExposure;
    this.composer.setSize(size.x, size.y);
    this.time = 0;
  }

  setSize(width, height) {
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(width, height);
    const buffer = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.gradePass.uniforms.uResolution.value.copy(buffer);
    this.gradePass.uniforms.uAspect.value = buffer.x / Math.max(1, buffer.y);
  }

  setFocus(on, centerX, centerY, halfX, halfY) {
    this.focusTarget = on ? 1 : 0;
    if (Number.isFinite(centerX) && Number.isFinite(centerY)) {
      this.gradePass.uniforms.uFocusCenter.value.set(centerX, centerY);
    }
    if (Number.isFinite(halfX) && Number.isFinite(halfY)) {
      this.gradePass.uniforms.uFocusHalf.value.set(
        Math.max(0.05, halfX),
        Math.max(0.06, halfY),
      );
    }
  }

  updateFocus(dt) {
    this.focus = damp(this.focus, this.focusTarget, 4.2, dt);
    this.gradePass.uniforms.uFocus.value = this.focus;
  }

  setQuality(level) {
    // V9: the light tier gets a genuinely direct render path. V8 merely
    // disabled Bloom but still paid for RenderPass, a full-screen grade pass,
    // the OutputPass and two composer targets every frame. The direct path
    // keeps the art direction through emissive bulbs, additive halos and the
    // CSS vignette/grain already present in the DOM.
    this.direct = level >= 3;
    // The composer's OutputPass applies tone mapping after the scene target;
    // a direct render tone-maps once. Lift exposure slightly so the low tier
    // keeps the same readable snow and warm window light as the composed path.
    this.renderer.toneMappingExposure = this.direct ? this.baseExposure * 1.42 : this.baseExposure;
    this.bloomPass.enabled = level < 3;
    if (level <= 1) {
      this.bloomPass.strength = this.mobile ? 0.38 : 0.44;
      this.bloomPass.radius = 0.72;
      this.bloomPass.threshold = 0.82;
      this.gradePass.uniforms.uCA.value = 0.0016;
    } else if (level === 2) {
      this.bloomPass.strength = 0.34;
      this.bloomPass.radius = 0.62;
      this.bloomPass.threshold = 0.88;
      this.gradePass.uniforms.uCA.value = 0.001;
    } else {
      this.bloomPass.strength = 0.30;
      this.bloomPass.radius = 0.58;
      this.bloomPass.threshold = 0.95;
      this.gradePass.uniforms.uCA.value = 0.0006;
    }
  }

  render(dt) {
    this.time += dt;
    if (this.direct) {
      this.renderer.setRenderTarget(null);
      this.renderer.render(this.scene, this.camera);
      return;
    }
    this.gradePass.uniforms.uTime.value = this.time;
    this.composer.render(dt);
  }

  dispose() {
    this.composer.dispose();
    this.bloomPass.dispose();
    this.gradePass.dispose();
    this.outputPass.dispose?.();
  }
}
