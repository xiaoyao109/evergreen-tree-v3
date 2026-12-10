/**
 * 长夜常青 · 个性化配置
 * ------------------------------------------------------------
 * 换照片：把 jpg / png / webp 放进 src/assets/photos/
 *          文件名按 01-、02- 开头排序，树上会自动排成丝带。
 * 改文字：直接修改下面 config 中的字段即可。
 * 每一张照片的标题按顺序写在 photos 数组里，多出来的照片会用默认标题。
 */

export const config = {
  title: '长夜常青',
  eyebrow: 'EVERGREEN · NOCTURNE',
  subtitle: '一棵属于你的圣诞树',
  year: '2026',
  footer: 'MERRY CHRISTMAS · 2026',

  // 照片标题 / 日期 / 一句话。按片名顺序对应 src/assets/photos 里的照片。
  photos: [
    { id: 'winter-window', aspect: 0.8, title: '十二月的窗', date: '2026 · 12 · 03', note: '窗上起了雾，屋里刚好有一盏灯。' },
    { id: 'first-snow', aspect: 0.8, title: '第一场雪', date: '2026 · 12 · 08', note: '雪落下来的时候，整条街都安静了。' },
    { id: 'hot-cocoa', aspect: 0.8, title: '热可可', date: '2026 · 12 · 12', note: '你说冬天最适合捧着一杯热的东西。' },
    { id: 'old-record', aspect: 0.8, title: '旧唱片', date: '2026 · 12 · 16', note: '同一首歌，今年听起来不太一样。' },
    { id: 'snow-tram', aspect: 1.5, title: '雪夜电车', date: '2026 · 12 · 18', note: '末班车从雪里开过来，像一小段暖色的梦。' },
    { id: 'walk-home', aspect: 0.8, title: '晚归的路', date: '2026 · 12 · 19', note: '灯把影子拉得很长，像一条回家的丝带。' },
    { id: 'eve-table', aspect: 0.8, title: '平安夜桌', date: '2026 · 12 · 20', note: '两只杯子，一束松枝，窗外正好落雪。' },
    { id: 'gifts', aspect: 0.8, title: '树下的礼物', date: '2026 · 12 · 21', note: '包装纸有点皱，但心意是平整的。' },
    { id: 'fire-cat', aspect: 0.8, title: '炉边猫', date: '2026 · 12 · 22', note: '它把整个冬天，蜷成了一个温暖的圆。' },
    { id: 'kitchen-light', aspect: 0.8, title: '厨房里的光', date: '2026 · 12 · 23', note: '烤箱亮着，冬天就有了具体的形状。' },
    { id: 'christmas-eve', aspect: 0.8, title: '平安夜', date: '2026 · 12 · 24', note: '愿这一夜的光，留到很远的以后。' },
    { id: 'park-bench', aspect: 1.0, title: '雪停之后', date: '2026 · 12 · 24', note: '长椅空着，雪替谁坐了一会儿。' },
  ],
  defaultPhotoTitle: '被记住的一瞬',

  star: {
    hint: '轻触树顶的星',
    lines: ['这些微光，', '都是与你有关的夜晚。'],
    signature: '愿你的每一个愿望，都有回音',
  },

  theme: {
    ink: '#04121a',
    skyTop: '#01060b',
    skyHorizon: '#0b2027',
    haze: '#14373b',
    treeDeep: '#14503f',
    treeMid: '#2b7a5f',
    treeLight: '#68aa80',
    frost: '#d7e7e7',
    gold: '#d9b776',
    warm: '#ffb877',
    ember: '#ff8f4d',
    cool: '#8fd9d0',
  },

  options: {
    autoRotate: true,
    idleSpeed: 0.022,
    sound: true,
    snow: 1,
    photoFocus: true,
    easterEgg: true,
  },

  performance: {
    maxPixelRatioDesktop: 1.75,
    maxPixelRatioMobile: 1.5,
    bloomScaleDesktop: 0.5,
    bloomScaleMobile: 0.34,
    targetFps: 55,
  },
};
