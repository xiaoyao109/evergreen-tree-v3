import test from 'node:test';
import assert from 'node:assert/strict';
import {
  baseName,
  buildCaptionIndex,
  fileName,
  matchCaption,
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
