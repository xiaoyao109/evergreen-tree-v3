/**
 * Stationery is a second act: never let its fonts or paper textures compete
 * with the tree's first paint. Call this once the app has mounted; the browser
 * runs it in idle time and simply warms the cache for the hidden letter.
 */
export function preloadStationery() {
  const run = () => {
    // SVG outlines do not need a font, but the paper's English title and the
    // Latin signature do. Loading them now avoids a swap when the seal breaks.
    for (const font of ['400 16px "EN Pinyon"', '400 16px "EN Great Vibes"', '400 16px "EN Cormorant"', '400 16px "EN Garamond"']) {
      document.fonts?.load?.(font).catch?.(() => {});
    }
    for (const asset of [
      './assets/stationery/paper-fibre.svg',
      './assets/stationery/liner-botanical.svg',
      './assets/stationery/wax-seal.svg',
    ]) {
      const image = new Image();
      image.decoding = 'async';
      image.src = asset;
    }
  };
  if ('requestIdleCallback' in window) {
    window.requestIdleCallback(run, { timeout: 2500 });
  } else {
    window.setTimeout(run, 1200);
  }
}
