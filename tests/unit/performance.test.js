import test from 'node:test';
import assert from 'node:assert/strict';
import { FpsMonitor } from '../../src/core/QualityManager.js';

function feedFor(monitor, fps, seconds) {
  const frame = 1 / fps;
  const frames = Math.round(seconds * fps);
  for (let i = 0; i < frames; i += 1) monitor.feed(frame);
}

for (const fps of [60, 30, 20, 15, 10, 5]) {
  test(`FpsMonitor reports real ${fps} FPS without clamping`, () => {
    const monitor = new FpsMonitor(2.0);
    feedFor(monitor, fps, 8);
    assert.ok(Math.abs(monitor.average - fps) < 0.35, `expected ~${fps}, got ${monitor.average}`);
    assert.ok(Math.abs(monitor.percentileMs(0.5) - 1000 / fps) < 2);
  });
}

test('a 5 FPS stream is never reported as 20 FPS', () => {
  const monitor = new FpsMonitor(1.0);
  feedFor(monitor, 5, 3);
  assert.ok(monitor.average < 6, `5 FPS must stay near 5, got ${monitor.average}`);
  assert.notEqual(Math.round(monitor.average), 20);
});

test('one 800 ms burst is retained as a long frame, not hidden by a 50 ms cap', () => {
  const monitor = new FpsMonitor(10);
  monitor.feed(1 / 60);
  monitor.feed(0.8);
  assert.ok(monitor.percentileMs(0.95) >= 700, `p95=${monitor.percentileMs(0.95)}`);
  assert.ok(monitor.longFrames >= 1);
  assert.ok(monitor.severeFrames >= 1);
  assert.ok(monitor.severeMs >= 799);
});

test('background resume gaps are excluded from speed samples', () => {
  const monitor = new FpsMonitor(1);
  feedFor(monitor, 60, 1);
  const before = monitor.average;
  monitor.feed(12);
  assert.equal(monitor.ignored, 1);
  assert.equal(monitor.average, before);
  assert.equal(monitor.frameTimes.some((ms) => ms > 1500), false);
});

test('percentiles use individual frame durations, not window averages', () => {
  const monitor = new FpsMonitor(10);
  for (let i = 0; i < 60; i += 1) monitor.feed(i === 20 ? 0.2 : 1 / 60);
  assert.ok(monitor.percentileMs(0.99) >= 190);
  assert.ok(monitor.percentileMs(0.5) < 20);
});
