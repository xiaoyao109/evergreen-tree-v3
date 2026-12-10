import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clamp,
  lerp,
  smoothstep,
  easeInOutCubic,
  easeOutCubic,
  easeOutQuint,
  easeOutExpo,
  easeOutBack,
  damp,
  mulberry32,
  makeRandom,
  Animator,
  formatIndex,
} from '../../src/utils/math.js';

test('clamp keeps values inside the range', () => {
  assert.equal(clamp(-2, 0, 1), 0);
  assert.equal(clamp(2, 0, 1), 1);
  assert.equal(clamp(0.4, 0, 1), 0.4);
});

test('lerp and smoothstep have stable endpoints', () => {
  assert.equal(lerp(2, 10, 0), 2);
  assert.equal(lerp(2, 10, 1), 10);
  assert.equal(lerp(2, 10, 0.5), 6);
  assert.equal(smoothstep(0), 0);
  assert.equal(smoothstep(1), 1);
  assert.ok(smoothstep(0.5) > 0.49 && smoothstep(0.5) < 0.51);
});

test('easings preserve their endpoints and monotonic character', () => {
  for (const ease of [easeInOutCubic, easeOutCubic, easeOutQuint, easeOutExpo, easeOutBack]) {
    assert.ok(Math.abs(ease(0)) < 1e-9, `${ease.name}(0)`);
    assert.equal(ease(1), 1, `${ease.name}(1)`);
  }
  assert.ok(easeInOutCubic(0.5) > 0.499 && easeInOutCubic(0.5) < 0.501);
});

test('damp converges toward its target', () => {
  let value = 0;
  for (let i = 0; i < 120; i += 1) value = damp(value, 1, 5, 1 / 60);
  assert.ok(value > 0.999, value);
});

test('seeded random is reproducible and stays in range', () => {
  const a = mulberry32(7);
  const b = mulberry32(7);
  const first = a();
  assert.equal(first, b());
  assert.ok(first >= 0 && first < 1);
  const random = makeRandom(9);
  for (let i = 0; i < 20; i += 1) {
    const value = random.range(-3, 5);
    assert.ok(value >= -3 && value <= 5);
  }
  assert.ok(random.int(1, 3) >= 1 && random.int(1, 3) <= 3);
});

test('Animator completes, calls onComplete once and removes the item', () => {
  const target = { x: 0 };
  let complete = 0;
  let updates = 0;
  const animator = new Animator();
  animator.add({
    target,
    props: { x: 10 },
    duration: 0.2,
    onUpdate: () => { updates += 1; },
    onComplete: () => { complete += 1; },
  });
  assert.equal(animator.busy, true);
  animator.update(0.1);
  assert.ok(target.x > 0 && target.x < 10);
  animator.update(0.2);
  assert.equal(target.x, 10);
  assert.equal(complete, 1);
  assert.equal(animator.items.length, 0);
  assert.equal(animator.busy, false);
  assert.ok(updates >= 2);
});

test('Animator cancelTag removes only the matching tween', () => {
  const a = { x: 0 };
  const b = { x: 0 };
  const animator = new Animator();
  animator.add({ target: a, props: { x: 1 }, duration: 0.1, tag: 'a' });
  animator.add({ target: b, props: { x: 1 }, duration: 0.1, tag: 'b' });
  animator.cancelTag('a');
  assert.equal(animator.items.length, 1);
  animator.update(0.2);
  assert.equal(a.x, 0);
  assert.equal(b.x, 1);
});

test('formatIndex keeps two-digit numbering', () => {
  assert.equal(formatIndex(0, 8), '01 / 08');
  assert.equal(formatIndex(7, 8), '08 / 08');
});
