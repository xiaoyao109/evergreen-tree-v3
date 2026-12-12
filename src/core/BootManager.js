/**
 * V7 首屏阶段管理
 * ---------------------------------------------------------------------------
 * 加载遮罩只在“关键资源已就绪或明确回退 + 主场景完成首帧绘制”之后移除。
 * 这里不是用固定 setTimeout 假装资源好了；每一步都必须有一个可完成的
 * Promise，超时只影响等待上限，不影响状态记录。
 */
export class BootManager {
  constructor({ ui = null, health = null, marks = null } = {}) {
    this.ui = ui;
    this.health = health;
    this.marks = marks;
    this.progress = 0;
    this.detail = '';
    this.state = 'BOOT';
    this.history = [];
    this.lastWait = null;
  }

  transition(state, detail = '') {
    this.state = state;
    const event = { state, detail, at: Math.round(performance.now()) };
    this.history.push(event);
    if (this.history.length > 40) this.history.shift();
    this.health?.record('boot-state', event);
    return state;
  }

  mark(key) {
    this.marks?.(key);
  }

  set(progress, detail = '') {
    const next = Math.max(this.progress, Math.min(1, Number(progress) || 0));
    this.progress = next;
    this.detail = detail;
    this.ui?.setLoading(next);
    this.ui?.setLoadingDetail?.(detail);
    return next;
  }

  async wait(promise, { timeout = 9000, fallback = null, label = '', weight = 0.2 } = {}) {
    const start = this.progress;
    this.set(start, label);
    let timer = 0;
    let timedOut = false;
    let rejected = false;
    const result = await Promise.race([
      Promise.resolve(promise).catch((error) => {
        rejected = true;
        this.health?.record('boot-wait-error', { label, error: String(error?.message || error) });
        return fallback;
      }),
      new Promise((resolve) => {
        timer = setTimeout(() => {
          timedOut = true;
          this.health?.record('boot-wait-timeout', { label, timeout });
          resolve(fallback);
        }, timeout);
      }),
    ]);
    clearTimeout(timer);
    this.lastWait = {
      label,
      timedOut,
      rejected,
      value: result,
      ok: result !== fallback || (fallback !== null && result === fallback),
    };
    this.set(this.progress + weight, label);
    return result;
  }

  finish(detail = '') {
    this.set(1, detail);
  }
}
