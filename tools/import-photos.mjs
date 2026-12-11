#!/usr/bin/env node
/**
 * 双人合照批量导入（V6）
 * ---------------------------------------------------------------------------
 * 用法：
 *   node tools/import-photos.mjs <原图文件夹> [--out src/assets/photos] [--clean]
 *
 * 作用：
 *   1. 自动按文件名排序；
 *   2. 按真实宽高比缩放，绝不拉伸；
 *   3. 输出 1800px 长边的 WebP 主图与 480px 缩略图；
 *   4. 不写入 EXIF / GPS / 相机信息（sharp 默认丢弃元数据）；
 *   5. 生成 photos.manifest.json 和可直接粘贴的 photos.config.example.js。
 *
 * --clean 会删除输出目录中旧的 jpg/jpeg/png/webp 图片（不会碰原图文件夹），
 * 适合用一组新合照整体替换占位图。第一次运行建议先不加 --clean 检查结果。
 *
 * 隐私：本脚本只在本机处理照片，不上传任何第三方服务。GitHub Pages 没有
 * 访问权限保护，彩蛋隐藏不是隐私保护机制，详见 docs/PHOTO-GUIDE.md。
 */
import { readdir, mkdir, writeFile, unlink, stat } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const args = process.argv.slice(2);
const sourceDir = args.find((arg) => !arg.startsWith('--')) || 'photos-source';
const outIndex = args.indexOf('--out');
const outDir = outIndex >= 0 && args[outIndex + 1] ? args[outIndex + 1] : 'src/assets/photos';
const clean = args.includes('--clean');
const thumbDir = path.join(outDir, 'thumbs');
const extensions = new Set(['.jpg', '.jpeg', '.png', '.webp', '.heic', '.heif', '.tif', '.tiff']);

function slugify(name) {
  return name
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .toLowerCase();
}

async function listImages(dir) {
  const names = await readdir(dir);
  return names
    .filter((name) => extensions.has(path.extname(name).toLowerCase()))
    .sort((a, b) => a.localeCompare(b, 'zh-CN', { numeric: true }));
}

async function main() {
  const sourceStat = await stat(sourceDir).catch(() => null);
  if (!sourceStat || !sourceStat.isDirectory()) {
    throw new Error(`找不到原图文件夹：${sourceDir}\n请把合照放进该文件夹，或传入正确的路径。`);
  }
  await mkdir(thumbDir, { recursive: true });

  if (clean) {
    for (const dir of [outDir, thumbDir]) {
      const files = await readdir(dir);
      for (const file of files) {
        if (extensions.has(path.extname(file).toLowerCase())) {
          await unlink(path.join(dir, file));
        }
      }
    }
    console.log('已清理输出目录中的旧图片。');
  }

  const files = await listImages(sourceDir);
  if (files.length === 0) throw new Error(`原图文件夹里没有可用图片：${sourceDir}`);

  const manifest = [];
  for (let index = 0; index < files.length; index += 1) {
    const input = path.join(sourceDir, files[index]);
    const rawBase = slugify(path.parse(files[index]).name) || `photo-${String(index + 1).padStart(2, '0')}`;
    const base = rawBase.replace(/^\d+[-_]?/, '') || `photo-${String(index + 1).padStart(2, '0')}`;
    const file = `${String(index + 1).padStart(2, '0')}-${base}.webp`;
    const thumbFile = `thumbs/${file}`;
    const outPath = path.join(outDir, file);
    const thumbPath = path.join(thumbDir, file);

    const pipeline = sharp(input, { failOn: 'error' }).rotate();
    const meta = await pipeline.metadata();
    if (!meta.width || !meta.height) throw new Error(`无法读取图片尺寸：${files[index]}`);

    await pipeline
      .clone()
      .resize({ width: 1800, height: 1800, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 82, effort: 4 })
      .toFile(outPath);

    await pipeline
      .clone()
      .resize({ width: 480, height: 480, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 76, effort: 4 })
      .toFile(thumbPath);

    const outputMeta = await sharp(outPath).metadata();
    const width = outputMeta.width;
    const height = outputMeta.height;
    manifest.push({
      file,
      id: base,
      order: index + 1,
      aspect: Number((width / height).toFixed(4)),
      width,
      height,
      thumb: thumbFile,
      originalName: files[index],
    });
    console.log(`  ${String(index + 1).padStart(2, '0')}  ${files[index]}  →  ${file}  ${width}×${height}`);
  }

  await writeFile(path.join(outDir, 'photos.manifest.json'), `${JSON.stringify({ photos: manifest }, null, 2)}\n`, 'utf8');
  const example = manifest
    .map(
      (item) =>
        `    { file: '${item.file}', id: '${item.id}', order: ${item.order}, aspect: ${item.aspect}, title: '${item.id.replace(/-/g, ' ')}', date: '2026 · 12 · 24', place: '在这里写地点', note: '在这里写一句只属于你们的回忆。' },`,
    )
    .join('\n');
  await writeFile(
    path.join(outDir, 'photos.config.example.js'),
    `/** 由 tools/import-photos.mjs 生成，可粘贴到 src/config.js 的 photos 数组。 */\nexport const photos = [\n${example}\n];\n`,
    'utf8',
  );

  console.log(`\n完成：${manifest.length} 张照片，已去除 EXIF/GPS 等元数据。`);
  console.log(`清单：${path.join(outDir, 'photos.manifest.json')}`);
  console.log(`配置示例：${path.join(outDir, 'photos.config.example.js')}`);
  console.log('下一步：编辑 src/config.js 的 photos 标题、日期、地点和回忆文案。');
}

main().catch((error) => {
  console.error(`\n导入失败：${error.message}`);
  process.exitCode = 1;
});
