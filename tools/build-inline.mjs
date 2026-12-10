import { build } from 'vite';

/**
 * Standalone bytes need the photos inside the JS, otherwise file:// would try
 * to fetch hashed asset URLs that do not exist next to the HTML file.
 * Set the flag before Vite loads the config so `virtual:photo-sources` emits
 * the ?inline variant.
 */
process.env.INLINE_PHOTOS = '1';

await build({ logLevel: 'info' });
console.log('[evergreen] inline photo build complete');
