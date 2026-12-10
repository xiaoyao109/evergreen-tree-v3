import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRibbonLayout, presetFor } from '../../src/world/ribbonLayout.js';

const COUNTS = [1, 8, 12, 16, 20, 24];

test('ribbon layout supports 1/8/12/16/20/24 photos without collapsing spacing', () => {
  for (const count of COUNTS) {
    for (const preset of ['desktop', 'compact', 'landscape']) {
      const layout = buildRibbonLayout({
        count,
        aspects: Array.from({ length: count }, (_, i) => (i % 3 === 0 ? 1.5 : i % 3 === 1 ? 1.0 : 0.8)),
        preset,
      });
      assert.equal(layout.items.length, count, `${preset}/${count} count`);
      for (const item of layout.items) {
        assert.ok(Number.isFinite(item.position.x));
        assert.ok(Number.isFinite(item.position.y));
        assert.ok(Number.isFinite(item.position.z));
        assert.ok(item.width > 0.4 && item.width < 1.3, `${preset}/${count} width ${item.width}`);
        assert.ok(item.height > 0.5 && item.height < 1.7, `${preset}/${count} height ${item.height}`);
      }
      for (let i = 1; i < layout.items.length; i += 1) {
        const a = layout.items[i - 1];
        const b = layout.items[i];
        const distance = Math.hypot(
          b.position.x - a.position.x,
          b.position.y - a.position.y,
          b.position.z - a.position.z,
        );
        assert.ok(distance > 0.24, `${preset}/${count} spacing ${distance.toFixed(2)} at ${i}`);
      }
    }
  }
});

test('twelve photos use a longer spiral than V3 and more cards shrink gracefully', () => {
  const eight = buildRibbonLayout({ count: 8, preset: 'desktop' });
  const twelve = buildRibbonLayout({ count: 12, preset: 'desktop' });
  const twentyFour = buildRibbonLayout({ count: 24, preset: 'desktop' });
  assert.ok(twelve.turns > 1.5, `turns ${twelve.turns}`);
  assert.ok(twentyFour.turns > twelve.turns);
  assert.ok(twentyFour.cardWidth < twelve.cardWidth);
  assert.ok(twelve.revealStep < eight.revealStep);
  assert.ok(twelve.revealTiming.done >= 4.0, `12 done ${twelve.revealTiming.done}`);
  assert.ok(twentyFour.revealTiming.done >= twelve.revealTiming.done);
  assert.ok(
    twentyFour.revealTiming.done <=
      twentyFour.revealTiming.leadIn +
        twentyFour.revealTiming.count * twentyFour.revealTiming.step +
        twentyFour.revealTiming.duration +
        2.0,
  );
});

test('every count reveals the final card before open', () => {
  for (const count of COUNTS) {
    const layout = buildRibbonLayout({ count, preset: 'desktop' });
    const timing = layout.revealTiming;
    const finalCardEnd = timing.leadIn + (count - 1) * timing.step + timing.duration;
    assert.ok(timing.panelAt > finalCardEnd, `${count}: panel ${timing.panelAt} <= ${finalCardEnd}`);
    assert.ok(timing.done > timing.panelAt + 0.3, `${count}: done ${timing.done}`);
  }
});

test('presetFor keeps portrait phones compact and wide screens landscape', () => {
  assert.equal(presetFor(390, 844), 'compact');
  assert.equal(presetFor(1440, 900), 'desktop');
  assert.equal(presetFor(2560, 900), 'landscape');
});
