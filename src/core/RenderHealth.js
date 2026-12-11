/**
 * V7 渲染健康记录
 * ---------------------------------------------------------------------------
 * 只记录可以复述的事实：纹理失败/回退、Shader 错误、WebGL 上下文丢失、
 * 首帧和恢复帧。测试和真机诊断都读同一份快照，不再用“对象已经创建”
 * 代表“用户已经看到”。
 */
export class RenderHealth {
  constructor() {
    this.startedAt = performance.now();
    this.events = [];
    this.firstFrameAt = null;
    this.contextLostCount = 0;
    this.contextRestoredCount = 0;
    this.textureFallbacks = 0;
    this.shaderErrors = 0;
    this.photoErrors = 0;
  }

  record(type, detail = {}) {
    const event = {
      type,
      at: Math.round(performance.now() - this.startedAt),
      ...detail,
    };
    this.events.push(event);
    if (event.type === 'texture-fallback') this.textureFallbacks += 1;
    if (event.type === 'shader-error') this.shaderErrors += 1;
    if (event.type === 'context-lost') this.contextLostCount += 1;
    if (event.type === 'context-restored') this.contextRestoredCount += 1;
    if (event.type === 'photo-error') this.photoErrors += 1;
    if (event.type === 'first-frame' && this.firstFrameAt == null) this.firstFrameAt = event.at;
    if (this.events.length > 160) this.events.splice(0, this.events.length - 160);
    return event;
  }

  snapshot() {
    return {
      firstFrameAt: this.firstFrameAt,
      contextLostCount: this.contextLostCount,
      contextRestoredCount: this.contextRestoredCount,
      textureFallbacks: this.textureFallbacks,
      shaderErrors: this.shaderErrors,
      photoErrors: this.photoErrors,
      events: this.events.slice(-60),
    };
  }
}
