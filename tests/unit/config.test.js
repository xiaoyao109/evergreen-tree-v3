import test from 'node:test';
import assert from 'node:assert/strict';
import { config } from '../../src/config.js';
import { TREE, profileRadius, yAt, radiusAtY } from '../../src/world/treeShape.js';

test('config exposes the public content and the eight memories', () => {
  assert.equal(config.title, '长夜常青');
  assert.equal(config.photos.length, 8);
  assert.equal(config.star.lines.length, 2);
  assert.ok(config.photos.every((photo) => photo.title && photo.note));
});

test('config options define the four interactive switches', () => {
  assert.equal(typeof config.options.autoRotate, 'boolean');
  assert.equal(typeof config.options.sound, 'boolean');
  assert.equal(typeof config.options.photoFocus, 'boolean');
  assert.equal(typeof config.options.easterEgg, 'boolean');
});

test('tree profile stays inside the designed envelope', () => {
  assert.ok(Math.abs(profileRadius(0) - TREE.baseRadius) < 0.12);
  assert.ok(profileRadius(1) <= TREE.topRadius + 1e-9);
  for (let i = 0; i <= 100; i += 1) {
    const radius = profileRadius(i / 100);
    assert.ok(radius >= TREE.topRadius - 1e-9 && radius <= TREE.baseRadius * 1.05, `${i}: ${radius}`);
  }
});

test('tree height mapping is monotonic and anchored at baseY', () => {
  assert.equal(yAt(0), TREE.baseY);
  assert.ok(yAt(1) <= TREE.baseY + TREE.height);
  assert.ok(yAt(1) > yAt(0));
  assert.ok(radiusAtY(TREE.baseY) > radiusAtY(TREE.baseY + TREE.height) - 1e-9);
});
