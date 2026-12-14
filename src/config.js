/**
 * 长夜常青 · V9 个性化配置
 * ------------------------------------------------------------
 * 换照片：把合照放进 src/assets/photos/，推荐用 tools/import-photos.mjs
 *         批量压缩、生成缩略图并去除 EXIF/GPS。
 * 改文字：直接修改下面的字段。照片文案按 file 映射，不再按数组下标猜测。
 * 每一张照片都建议写 file，照片换名时只改这一处，不会造成文案错位。
 */

export const config = {
  title: '长夜常青',
  eyebrow: 'EVERGREEN · NOCTURNE',
  subtitle: '一棵属于你的圣诞树',
  recipient: '给亲爱的你',
  blessing: '愿这一夜的光，留到很远的以后。',
  year: '2026',
  footer: 'MERRY CHRISTMAS · 2026',
  // 纪念日留空就不显示，避免替用户编造日期。
  anniversary: '',

  // 照片标题 / 日期 / 地点 / 一句话。file 必须与 src/assets/photos 里的文件名一致。
  // V9.3：photos 数量不再固定为 12；month 为 1–12，按月分组后按 order 排序。
  // 当前这 12 张是明确的美术占位素材，正式年度照片待替换，不能当作真实回忆。
  photos: [
    { file: '01-winter-window.jpg', id: 'winter-window', order: 1, month: 12, aspect: 0.8, title: '十二月的窗', date: '2026 · 12 · 03', place: '窗边', note: '窗上起了雾，屋里刚好有一盏灯。' },
    { file: '02-first-snow.jpg', id: 'first-snow', order: 2, month: 12, aspect: 0.8, title: '第一场雪', date: '2026 · 12 · 08', place: '雪街', note: '雪落下来的时候，整条街都安静了。' },
    { file: '03-hot-cocoa.jpg', id: 'hot-cocoa', order: 3, month: 12, aspect: 0.8, title: '热可可', date: '2026 · 12 · 12', place: '家里', note: '你说冬天最适合捧着一杯热的东西。' },
    { file: '04-old-record.jpg', id: 'old-record', order: 4, month: 12, aspect: 0.8, title: '旧唱片', date: '2026 · 12 · 16', place: '客厅', note: '同一首歌，今年听起来不太一样。' },
    { file: '10-snow-tram.jpg', id: 'snow-tram', order: 5, month: 12, aspect: 1.5, title: '雪夜电车', date: '2026 · 12 · 18', place: '街角', note: '末班车从雪里开过来，像一小段暖色的梦。' },
    { file: '05-walk-home.jpg', id: 'walk-home', order: 6, month: 12, aspect: 0.8, title: '晚归的路', date: '2026 · 12 · 19', place: '回家的路', note: '灯把影子拉得很长，像一条回家的丝带。' },
    { file: '06-gifts.jpg', id: 'gifts', order: 7, month: 12, aspect: 0.8, title: '树下的礼物', date: '2026 · 12 · 21', place: '圣诞树下', note: '包装纸有点皱，但心意是平整的。' },
    { file: '11-fire-cat.jpg', id: 'fire-cat', order: 8, month: 12, aspect: 0.8, title: '炉边猫', date: '2026 · 12 · 22', place: '炉边', note: '它把整个冬天，蜷成了一个温暖的圆。' },
    { file: '07-kitchen-light.jpg', id: 'kitchen-light', order: 9, month: 12, aspect: 0.8, title: '厨房里的光', date: '2026 · 12 · 23', place: '厨房', note: '烤箱亮着，冬天就有了具体的形状。' },
    { file: '08-christmas-eve.jpg', id: 'christmas-eve', order: 10, month: 12, aspect: 0.8, title: '平安夜', date: '2026 · 12 · 24', place: '窗边', note: '愿这一夜的光，留到很远的以后。' },
    { file: '09-eve-table.jpg', id: 'eve-table', order: 11, month: 12, aspect: 0.8, title: '平安夜桌', date: '2026 · 12 · 24', place: '餐桌', note: '两只杯子，一束松枝，窗外正好落雪。' },
    { file: '12-park-bench.jpg', id: 'park-bench', order: 12, month: 12, aspect: 1.0, title: '雪停之后', date: '2026 · 12 · 24', place: '公园', note: '长椅空着，雪替谁坐了一会儿。' },
  ],
  defaultPhotoTitle: '被记住的一瞬',

  star: {
    hint: '轻触树顶的星',
    lines: ['这些微光，', '都是与你有关的夜晚。'],
    signature: '愿你的每一个愿望，都有回音',
  },

  // 隐藏的私人信件。enabled 改为 false 即可完全关闭入口。
  letter: {
    enabled: true,
    hint: '还有一封信，想交给你',
    theme: 'evergreen', // evergreen | midnight | keepsake
    kicker: 'A LETTER FOR YOU',
    envelopeKicker: 'EVERGREEN · NOCTURNE',
    title: '写在这个圣诞夜',
    recipientName: '亲爱的你',
    envelopeNote: '这一封信，想在圣诞夜交给你',
    envelopeHint: '轻触火漆 · 拆开这封信',
    salutation: '给亲爱的你：',
    paragraphs: [
      '这一年里，我们一起看过雪，也一起等过灯亮。很多瞬间很小，小到当时没有拍照，却在后来反复想起。',
      '如果这棵树能替我说一句话，我想说的是：愿以后每一个冬天，我们都能这样坐在一起，慢慢看完一整个夜晚。',
      '谢谢你愿意和我一起，把普通的日子过成值得记住的夜晚。',
    ],
    closing: '圣诞快乐。',
    signatureLatin: 'Ever yours',
    signature: '一直站在你身边的人',
    date: '2026 · 圣诞夜',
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
    musicVolume: 1,
    snow: 1,
    photoFocus: true,
    easterEgg: true,
  },

  performance: {
    maxPixelRatioDesktop: 1.75,
    maxPixelRatioMobile: 2.0,
    minPixelRatioMobile: 1.5,
    bloomScaleDesktop: 0.5,
    bloomScaleMobile: 0.34,
    targetFps: 55,
  },
};
