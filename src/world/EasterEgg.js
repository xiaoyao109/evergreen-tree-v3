import { config } from '../config.js';
import { clamp, lerp, smoothstep } from '../utils/math.js';
import { TREE } from './treeShape.js';

/**
 * 四幕导演（V3）
 * ---------------------------------------------------------------------
 * 第一幕 初见：只有树、丝带、装饰球、星和冬夜。
 * 第二幕 点亮：点星 → 星芒、钟声、金色光流沿树体下行。
 * 第三幕 揭晓：照片从丝带底部开始，一张一张显形，形成螺旋长廊。
 * 第四幕 回忆：照片焦点由 App 接管，这里只负责把场景让出来。
 *
 * 所有时间都由 update(dt) 推进，因此测试里的 advance() 可以精确复现，
 * 不依赖 setTimeout，也不会在切后台后跳到某一帧。
 */

const TIMELINE = {
  flash: 0.0,
  cascadeStart: 0.18,
  cascadeLength: 1.9,
  revealStart: 0.42,
  eggPanelAt: 2.35,
  done: 2.95,
  closeLength: 1.05,
};

export function createEasterEgg({
  ribbon,
  star,
  tree,
  decor,
  magic,
  cameraRig,
  ui,
  chime,
  audio = null,
  reducedMotion = false,
}) {
  const topY = TREE.baseY + TREE.height + 0.52;
  const baseY = 0.55;
  // 彩蛋结束时间必须跟着照片数量走：12 张时约 4.3 秒，24 张时约 4.6 秒，
  // 而不是 V3 固定的 2.95 秒。最后一张完全展开后才进入 open。
  const ribbonTiming = ribbon.revealTiming ?? {};
  const timeline = {
    ...TIMELINE,
    eggPanelAt: Math.max(TIMELINE.eggPanelAt, ribbonTiming.panelAt ?? 0),
    done: Math.max(TIMELINE.done, ribbonTiming.done ?? 0),
  };
  const state = {
    act: 'sealed',
    clock: 0,
    cascade: 0,
    waveStrength: 0,
  };

  let baseRadius = cameraRig.baseRadius;
  let basePhi = cameraRig.basePhi;

  function refreshCameraBase() {
    baseRadius = cameraRig.baseRadius;
    basePhi = cameraRig.basePhi;
  }

  function trigger() {
    if (state.act !== 'sealed') return false;
    refreshCameraBase();
    state.act = 'igniting';
    state.clock = 0;
    state.cascade = 0;
    state.waveStrength = 0;

    star.flash(1.25);
    chime?.star?.();
    // 音乐由状态机驱动，而不是另起一个 setTimeout：点击星星的同一个手势
    // 内开始交叉淡化，动画中断或快速重复点击时仍然只有这一条状态链。
    audio?.setScene('igniting', { fade: 2.6 });
    magic?.trigger();
    ribbon.setRevealed(true);

    // 镜头只轻轻退后半步，让螺旋完整入画；不锁定用户拖动。
    cameraRig.radiusGoal = Math.min(19.5, baseRadius * 1.07);
    cameraRig.phiGoal = clamp(basePhi + 0.015, 1.13, 1.62);
    ui.setHint('金色光流正在经过 · 回忆会一张一张亮起');
    return true;
  }

  function close() {
    if (state.act === 'sealed' || state.act === 'closing') return false;
    state.act = 'closing';
    state.clock = 0;
    audio?.setScene('closing', { fade: 2.2 });
    ribbon.setRevealed(false);
    magic?.stop();
    ui.closeEgg();
    ui.setHint('拖动旋转 · 轻触照片 · 再次点亮树顶的星');
    refreshCameraBase();
    cameraRig.radiusGoal = baseRadius;
    cameraRig.phiGoal = basePhi;
    return true;
  }

  function forceClosed() {
    state.act = 'sealed';
    state.clock = 0;
    state.cascade = 0;
    state.waveStrength = 0;
    tree.setWave(-20, 0);
    decor.setWave(-20, 0);
    tree.setWarm(0);
    audio?.setScene('sealed', { fade: 1.8 });
  }

  function update(dt, elapsed, viewScale) {
    magic?.update(dt, elapsed, viewScale);

    if (state.act === 'sealed') {
      tree.setWave(-20, 0);
      decor.setWave(-20, 0);
      tree.setWarm(0);
      return;
    }

    state.clock += dt;

    if (state.act === 'igniting' || state.act === 'revealing') {
      const p = clamp(
        (state.clock - timeline.cascadeStart) / timeline.cascadeLength,
        0,
        1,
      );
      state.cascade = p;
      const waveY = lerp(topY, baseY, p);
      const strength = Math.sin(Math.PI * clamp(p, 0, 1)) * 1.15;
      state.waveStrength = strength;
      tree.setWave(waveY, strength);
      decor.setWave(waveY, strength * 0.9);
      tree.setWarm(smoothstep(p * 0.9));

      if (state.clock >= timeline.eggPanelAt && state.act === 'igniting') {
        state.act = 'revealing';
        audio?.setScene('open', { fade: 0.8 });
        if (!reducedMotion) ui.openEgg(config.star);
        ui.setHint('轻触照片 · 再次点亮树顶的星收起回忆');
      }
      if (state.clock >= timeline.done) {
        state.act = 'open';
        state.waveStrength = 0;
        tree.setWave(-20, 0);
        decor.setWave(-20, 0);
        tree.setWarm(1);
        star.setEgg(1);
        audio?.setScene('open', { fade: 0.8 });
        ui.setHint('轻触照片 · 再次点亮树顶的星收起回忆');
      }
      return;
    }

    if (state.act === 'open') {
      // 星保持微亮，树叶保留一层被点亮后的暖意
      tree.setWarm(1);
      star.setEgg(1);
      return;
    }

    if (state.act === 'closing') {
      const p = clamp(state.clock / timeline.closeLength, 0, 1);
      tree.setWarm(1 - p);
      decor.setWave(-20, 0);
      tree.setWave(-20, 0);
      star.setEgg(1 - p);
      if (p >= 1) {
        forceClosed();
      }
    }
  }

  return {
    get act() {
      return state.act;
    },
    get clock() {
      return state.clock;
    },
    get cascade() {
      return state.cascade;
    },
    get open() {
      return state.act === 'open' || state.act === 'revealing';
    },
    get busy() {
      return state.act === 'igniting' || state.act === 'closing';
    },
    trigger,
    close,
    update,
    forceClosed,
    timeline,
  };
}
