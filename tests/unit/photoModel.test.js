import test from 'node:test';
import assert from 'node:assert/strict';
import {
  baseName,
  buildCaptionIndex,
  fileName,
  groupPhotosByMonth,
  matchCaption,
  monthLabelOf,
  monthOf,
  normalizePhotoEntries,
  safeId,
} from '../../src/content/photoModel.js';

const captions = [
  { file: '02-second.jpg', id: 'second', order: 2, title: '第二张', note: 'B' },
  { file: '01-first.jpg', id: 'first', order: 1, title: '第一张', note: 'A' },
  { file: '03-third.jpg', id: 'third', order: 3, title: '第三张', note: 'C' },
];

test('caption matching never depends on array position', () => {
  const index = buildCaptionIndex(captions);
  assert.equal(matchCaption('/photos/01-first.jpg', index).title, '第一张');
  assert.equal(matchCaption('/photos/02-second.jpg', index).title, '第二张');
  assert.equal(matchCaption('photos\\03-third.jpg', index).title, '第三张');
});

test('renaming extension keeps the same caption by basename', () => {
  const index = buildCaptionIndex(captions);
  assert.equal(matchCaption('/photos/01-first.webp', index).title, '第一张');
  assert.equal(matchCaption('/photos/02-second.jpeg', index).note, 'B');
});

test('stable id can match when the physical file name changes', () => {
  const index = buildCaptionIndex([{ id: 'our-trip', title: '旅行', order: 1 }]);
  assert.equal(matchCaption('/photos/2026-12-24-trip.webp', index), null);
  assert.equal(matchCaption('/photos/our-trip.webp', index).title, '旅行');
});

test('normalize keeps real aspect and thumb, sorts by configured order', () => {
  const entries = [
    { path: '/src/assets/photos/03-third.jpg', src: 'full-3' },
    { path: '/src/assets/photos/02-second.jpg', src: 'full-2' },
    { path: '/src/assets/photos/01-first.jpg', src: 'full-1' },
    { path: '/src/assets/photos/thumbs/03-third.jpg', src: 'thumb-3' },
    { path: '/src/assets/photos/thumbs/02-second.jpg', src: 'thumb-2' },
    { path: '/src/assets/photos/thumbs/01-first.jpg', src: 'thumb-1' },
  ];
  const aspects = new Map([
    ['/src/assets/photos/01-first.jpg', 0.75],
    ['/src/assets/photos/02-second.jpg', 1.5],
    ['/src/assets/photos/03-third.jpg', 1],
  ]);
  const result = normalizePhotoEntries(entries, captions, aspects);
  assert.deepEqual(result.map((photo) => photo.file), ['01-first.jpg', '02-second.jpg', '03-third.jpg']);
  assert.deepEqual(result.map((photo) => photo.aspect), [0.75, 1.5, 1]);
  assert.deepEqual(result.map((photo) => photo.thumb), ['thumb-1', 'thumb-2', 'thumb-3']);
  assert.deepEqual(result.map((photo) => photo.index), [0, 1, 2]);
});

test('file helpers handle windows and unix paths', () => {
  assert.equal(fileName('C:\\photos\\01-a.jpg'), '01-a.jpg');
  assert.equal(fileName('/photos/01-a.jpg'), '01-a.jpg');
  assert.equal(baseName('01-a.webp'), '01-a');
  assert.equal(safeId('  Our Trip 2026! '), 'our-trip-2026');
});

test('month parsing accepts explicit values and the three real date formats', () => {
  assert.equal(monthOf(3), 3);
  assert.equal(monthOf('12'), 12);
  assert.equal(monthOf('2026 · 02 · 14'), 2);
  assert.equal(monthOf('2026-07-09'), 7);
  assert.equal(monthOf('2026年11月3日'), 11);
  assert.equal(monthOf(''), null);
  assert.equal(monthOf('不是日期'), null);
  assert.equal(monthOf(13), null);
  assert.equal(monthLabelOf(1), '一月');
  assert.equal(monthLabelOf(12), '十二月');
});

test('annual photos group by month before their explicit order', () => {
  const entries = [
    { path: '/photos/03-march.jpg', src: 'march' },
    { path: '/photos/01-january.jpg', src: 'january' },
    { path: '/photos/02-february.jpg', src: 'february' },
    { path: '/photos/04-december.jpg', src: 'december' },
  ];
  const annual = [
    { file: '01-january.jpg', id: 'january', order: 8, month: 1, title: '一月' },
    { file: '02-february.jpg', id: 'february', order: 5, month: 2, title: '二月' },
    { file: '03-march.jpg', id: 'march', order: 3, month: 3, title: '三月' },
    { file: '04-december.jpg', id: 'december', order: 1, date: '2026 · 12 · 24', title: '十二月' },
  ];
  const result = normalizePhotoEntries(entries, annual, new Map());
  assert.deepEqual(result.map((photo) => photo.month), [1, 2, 3, 12]);
  assert.deepEqual(result.map((photo) => photo.monthLabel), ['一月', '二月', '三月', '十二月']);
  assert.deepEqual(result.map((photo) => photo.year), ['', '', '', '2026']);
  const groups = groupPhotosByMonth(result);
  assert.deepEqual(groups.map((group) => group.photos.length), [1, 1, 1, 1]);
  assert.deepEqual(groups.map((group) => group.label), ['一月', '二月', '三月', '十二月']);
});

test('a short annual album is not padded to twelve and does not get lost', () => {
  const entries = [
    { path: '/photos/a.jpg', src: 'a' },
    { path: '/photos/b.jpg', src: 'b' },
    { path: '/photos/c.jpg', src: 'c' },
  ];
  const result = normalizePhotoEntries(entries, [
    { file: 'a.jpg', id: 'a', order: 1, month: 5, title: 'A' },
    { file: 'b.jpg', id: 'b', order: 2, month: 5, title: 'B' },
    { file: 'c.jpg', id: 'c', order: 3, month: 6, title: 'C' },
  ], new Map());
  assert.equal(result.length, 3);
  assert.deepEqual(groupPhotosByMonth(result).map((group) => group.photos.length), [2, 1]);
  assert.deepEqual(result.map((photo) => photo.index), [0, 1, 2]);
});

