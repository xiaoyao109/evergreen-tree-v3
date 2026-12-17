import christmasSrc from '../assets/audio/christmas-nocturne.m4a';
import memorySrc from '../assets/audio/memory-nocturne.m4a';

/**
 * 双场景音乐配置
 * ---------------------------------------------------------------------------
 * 换音乐时只需要改这里：
 *   1. 把 m4a / mp3 放进 src/assets/audio/；
 *   2. 修改下面的 import 与 src；
 *   3. 保留 title / author / license / sourceUrl，方便交付时核对授权。
 *
 * 两首音乐均为 SeedMusic 生成的原创纯音乐，无第三方商业录音。
 * 为了让网页循环没有突然的段落转折，交付版从原始生成音频中截取稳定段落，
 * 并用等功率交叉淡化做成 52-53 秒无缝循环；原始文件在 docs/audio-source/。
 */
export const audioConfig = {
  tracks: {
    christmas: {
      id: 'christmas',
      title: '长夜常青 · 圣诞夜',
      author: 'SeedMusic 原创生成',
      src: christmasSrc,
      license: 'AI 原创纯音乐，随本项目分发；不含第三方商业录音',
      sourceUrl: 'https://aka.doubaocdn.com/s/E7lHe3YE1X',
      generatedAt: '2026-12-11',
      volume: 0.62,
      fadeIn: 2.4,
      fadeOut: 2.4,
      loop: true,
    },
    memory: {
      id: 'memory',
      title: '长夜常青 · 给你的回忆',
      author: 'SeedMusic 原创生成',
      src: memorySrc,
      license: 'AI 原创纯音乐，随本项目分发；不含第三方商业录音',
      sourceUrl: 'https://aka.doubaocdn.com/s/e9pV3aAvxB',
      generatedAt: '2026-12-11',
      volume: 0.56,
      fadeIn: 2.8,
      fadeOut: 2.4,
      loop: true,
    },
  },

  // 场景到音轨的映射，和 EasterEgg 的状态机同名。
  sceneTracks: {
    sealed: 'christmas',
    igniting: 'memory',
    revealing: 'memory',
    open: 'memory',
    focus: 'memory',
    closing: 'christmas',
    hidden: null,
    disposed: null,
  },

  masterVolume: 0.9,
  sfxVolume: 0.55,
  crossfade: 2.4,
  // 当前音轨开始播放后，只按这个顺序预取“下一首”，不再两首同时抢带宽。
  prefetchOrder: ['christmas', 'memory'],
  prefetchDelay: 2400,
  autoplayPrompt: '开启声音，聆听这个圣诞夜',
  storageKey: 'evergreen-nocturne-v6-sound',
  volumeStorageKey: 'evergreen-nocturne-v6-volume',
};
