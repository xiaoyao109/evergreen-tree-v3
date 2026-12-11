import { config } from '../config.js';
import { clamp, lerp, smoothstep } from '../utils/math.js';
import { TREE } from './treeShape.js';

/**
 * 五幕导演（V7）
 * ---------------------------------------------------------------------
 * 第一幕 星光觉醒：0—0.6 秒，星尘向星星汇聚，星星呼吸式收紧。
 * 第二幕 魔法绽放：0.55—1.5 秒，星芒、光环、带空间深度的爆发。
 * 第三幕 光带流动：1.35—3.1 秒，三条光带沿树冠螺旋向下，灯饰随高度亮起。
 * 第四幕 回忆显形：2.15 秒起，照片由丝带按真实数量依次展开。
 * 第五幕 余韵：照片完成后进入 open，保留暖树、回忆 BGM 和少量星尘。
 *
 * 时间不是写死的 7 秒：最后一幕的结束时间跟着照片数量和 Ribbon 的
 * 实际 revealTiming 走，最后一张没有显现之前不会提前进入 open。
 */

const TIMELINE = {
  chargeEnd: 0.62,
  burstAt: 0.55,
  cascadeStart: 1.32,
  cascadeLength: 1.82,
  revealDelay: 2.15,
  eggPanelAt: 4.05,
  done: 5.8,
  closeLength: 1.15,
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
  const ribbonTiming = ribbon.revealTiming ?? {};
  const timeline = {
    ...TIMELINE,
    revealDelay: TIMELINE.revealDelay,
    eggPanelAt: Math.max(TIMELINE.eggPanelAt, TIMELINE.revealDelay + (ribbonTiming.panelAt ?? 0)),
    done: Math.max(
      TIMELINE.done,
      TIMELINE.revealDelay + (ribbonTiming.done ?? 0) + 0.35,
    ),
  };
  const state = {
    act: 'sealed',
    clock: 0,
    cascade: 0,
    waveStrength: 0,
  };
  const sounds = {
    burst: false,
    flow: false,
    reveal: false,
    finale: false,
  };

  let baseRadius = cameraRig.baseRadius;
  let basePhi = cameraRig.basePhi;

  function refreshCameraBase() {
    baseRadius = cameraRig.baseRadius;
    basePhi = cameraRig.basePhi;
  }

  function resetSounds() {
    sounds.burst = false;
    sounds.flow = false;
    sounds.reveal = false;
    sounds.finale = false;
  }

  function trigger() {
    if (state.act !== 'sealed') return false;
    refreshCameraBase();
    state.act = 'igniting';
    state.clock = 0;
    state.cascade = 0;
    state.waveStrength = 0;
    resetSounds();

    // 点击瞬间必须有反馈：星星先收一下，闪一下，钟声和音乐同帧发生。
    star.setCharge(0.001);
    star.flash(1.35);
    chime?.star?.();
    // 音乐从点击这个手势开始交叉淡化；回忆音轨尚未准备好时，
    // MusicManager 会保留圣诞音轨，不会突然静音。
    audio?.setScene('igniting', { fade: 2.6 });
    magic?.trigger();
    // 照片不和星芒同时弹出：等光带真正沿树体走下来再开始。
    ribbon.setRevealed(true, { delay: timeline.revealDelay });

    // 镜头只轻轻退后半步，让螺旋完整入画；不锁定用户拖动。
    cameraRig.radiusGoal = Math.min(19.5, baseRadius * 1.07);
    cameraRig.phiGoal = clamp(basePhi + 0.015, 1.13, 1.62);
    ui.setHint('星光正在醒来 · 让金色光流经过树冠');
    return true;
  }

  function close() {
    if (state.act === 'sealed' || state.act === 'closing') return false;
    state.act = 'closing';
    state.clock = 0;
    audio?.setScene('closing', { fade: 2.2 });
    ribbon.setRevealed(false);
    magic?.stop();
    star.setCharge(0);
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
    star.setCharge(0);
    star.setEgg(0);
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
    const clock = state.clock;

    if (state.act === 'igniting' || state.act === 'revealing') {
      // 第一幕：星星呼吸式收紧。不是无意义的抖动，而是“把周围的星光吸进来”。
      const charge = clamp(clock / TIMELINE.chargeEnd, 0, 1);
      star.setCharge(clock < TIMELINE.chargeEnd ? charge : 0);

      // 第二幕的音效只在越过阈值时触发一次，重复触发也不会叠音。
      if (!sounds.burst && clock >= TIMELINE.burstAt) {
        sounds.burst = true;
        chime?.magicBurst?.();
      }

      // 第三幕：光带从星星出发，沿树冠真实高度向下走。
      const p = clamp((clock - timeline.cascadeStart) / timeline.cascadeLength, 0, 1);
      state.cascade = p;
      if (clock >= timeline.cascadeStart && p < 1) {
        if (!sounds.flow) {
          sounds.flow = true;
          chime?.magicFlow?.();
        }
        const waveY = lerp(topY, baseY, p);
        const strength = Math.sin(Math.PI * p) * 1.35;
        state.waveStrength = strength;
        tree.setWave(waveY, strength);
        decor.setWave(waveY, strength * 0.92);
      } else if (p >= 1) {
        state.waveStrength = 0;
        tree.setWave(-20, 0);
        decor.setWave(-20, 0);
      }

      tree.setWarm(smoothstep(clamp((clock - 0.8) / 3.2, 0, 1)));

      if (!sounds.reveal && clock >= timeline.revealDelay) {
        sounds.reveal = true;
        chime?.photoReveal?.();
      }

      if (clock >= timeline.eggPanelAt && state.act === 'igniting') {
        state.act = 'revealing';
        audio?.setScene('open', { fade: 0.9 });
        if (!reducedMotion) ui.openEgg(config.star);
        ui.setHint('光流经过的地方 · 回忆正在一张一张亮起');
      }

      if (clock >= timeline.done) {
        state.act = 'open';
        state.waveStrength = 0;
        tree.setWave(-20, 0);
        decor.setWave(-20, 0);
        tree.setWarm(1);
        star.setCharge(0);
        star.setEgg(1);
        if (!sounds.finale) {
          sounds.finale = true;
          chime?.finale?.();
        }
        audio?.setScene('open', { fade: 0.9 });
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
      const p = clamp(clock / timeline.closeLength, 0, 1);
      tree.setWarm(1 - p);
      decor.setWave(-20, 0);
      tree.setWave(-20, 0);
      star.setEgg(1 - p);
      star.setCharge(0);
      if (p >= 1) forceClosed();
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
    get waveStrength() {
      return state.waveStrength;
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
    magic,
  };
}
