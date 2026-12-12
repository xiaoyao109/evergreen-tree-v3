import sharp from 'sharp';
import path from 'node:path';

const dir = path.join(process.cwd(), 'shots', 'v8', 'audit');
for (const name of ['desktop-v8', 'mobile-v8']) {
  await sharp(path.join(dir, `${name}.png`))
    .resize({ width: name.startsWith('desktop') ? 1200 : 720 })
    .jpeg({ quality: 88 })
    .toFile(path.join(dir, `${name}-latest.jpg`));
}
console.log('views updated');
