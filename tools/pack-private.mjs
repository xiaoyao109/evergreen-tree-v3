import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { config as defaultConfig } from '../src/config.js';
import { monthLabelOf, monthOf, safeId } from '../src/content/photoModel.js';
import {
  DEFAULT_ITERATIONS,
  MIN_PASSPHRASE_LENGTH,
  derivePackKey,
  encryptBuffer,
  encryptJson,
  generatePassphrase,
  generateSalt,
  normalizePassphrase,
  randomName,
  toBase64,
} from './private-pack-lib.mjs';

/**
 * 把本地私有素材打包成加密的公开可部署内容包。
 *
 * 目录约定（private/ 已被 .gitignore 忽略，不会进入公开仓库）：
 *   private/gift.json      照片标题、月份、配文与信件
 *   private/photos/*       原始照片
 *   private/passphrase.txt 解锁暗号（可用 --new-passphrase 重新生成）
 * 输出：
 *   public/private/vault.json + manifest.enc + photos/<random>.enc
 *   public/private/ 同样被 .gitignore 忽略；npm run build 时才会复制进 dist。
 */

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function parseArgs(argv) {
  const args = {
    config: join(root, 'private', 'gift.json'),
    out: join(root, 'public', 'private'),
    passphrase: '',
    passphraseFile: '',
    newPassphrase: false,
    passphraseStore: join(root, 'private', 'passphrase.txt'),
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = () => {
      const value = argv[i + 1];
      if (!value || value.startsWith('--')) throw new Error(`${arg} 需要一个值`);
      i += 1;
      return value;
    };
    if (arg === '--config') args.config = resolve(next());
    else if (arg === '--out') args.out = resolve(next());
    else if (arg === '--passphrase') args.passphrase = next();
    else if (arg === '--passphrase-file') args.passphraseFile = resolve(next());
    else if (arg === '--passphrase-store') args.passphraseStore = resolve(next());
    else if (arg === '--new-passphrase') args.newPassphrase = true;
    else if (arg === '--help' || arg === '-h') args.help = true;
    else throw new Error(`未知参数：${arg}`);
  }
  return args;
}

function printHelp() {
  console.log(`用法：node tools/pack-private.mjs [选项]
  --config <path>            私密内容配置，默认 private/gift.json
  --out <dir>                加密包输出目录，默认 public/private
  --passphrase <text>        本次直接使用指定暗号（不推荐写入 shell 历史）
  --passphrase-file <path>   从文件读取暗号
  --passphrase-store <path>  默认暗号文件位置，默认 private/passphrase.txt
  --new-passphrase           重新生成强随机暗号并写入 private/passphrase.txt
  --help                     显示帮助`);
}

function resolvePassphrase(args) {
  if (args.passphrase && args.passphraseFile) {
    throw new Error('--passphrase 与 --passphrase-file 只能二选一');
  }
  if (args.newPassphrase) {
    const generated = generatePassphrase();
    mkdirSync(dirname(args.passphraseStore), { recursive: true });
    writeFileSync(args.passphraseStore, `${generated}\n`, 'utf8');
    console.log(`已生成新的解锁暗号并写入 ${args.passphraseStore}`);
    console.log(`本次暗号：${generated}`);
    return generated;
  }
  if (args.passphrase) return args.passphrase;
  if (args.passphraseFile) {
    if (!existsSync(args.passphraseFile)) throw new Error(`暗号文件不存在：${args.passphraseFile}`);
    return readFileSync(args.passphraseFile, 'utf8').replace(/^\uFEFF/, '').trim();
  }
  if (existsSync(args.passphraseStore)) {
    const value = readFileSync(args.passphraseStore, 'utf8').replace(/^\uFEFF/, '').trim();
    if (value) return value;
  }
  const generated = generatePassphrase();
  mkdirSync(dirname(args.passphraseStore), { recursive: true });
  writeFileSync(args.passphraseStore, `${generated}\n`, 'utf8');
  console.log(`首次使用：已生成解锁暗号并保存到 ${args.passphraseStore}`);
  console.log(`本次暗号：${generated}`);
  console.log('请把它单独告诉收礼人；忘记后只能重新打包并更换暗号。');
  return generated;
}

function readGiftConfig(path) {
  if (!existsSync(path)) {
    throw new Error(`找不到私密内容配置：${path}\n请先把 examples/private/gift.example.json 复制为 private/gift.json，并放入真实照片。`);
  }
  let parsed;
  try {
    parsed = JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''));
  } catch (error) {
    throw new Error(`无法解析 ${path}：${error.message}`);
  }
  if (!Array.isArray(parsed.photos) || parsed.photos.length === 0) {
    throw new Error('private/gift.json 里的 photos 必须是非空数组');
  }
  return parsed;
}

function resolvePhotoPath(configDir, file) {
  if (!file) throw new Error('photos 里每一项都需要 file 字段');
  const path = isAbsolute(file) ? file : resolve(configDir, file);
  if (!existsSync(path) || !statSync(path).isFile()) {
    throw new Error(`找不到照片：${path}`);
  }
  return path;
}

async function encodePhoto(sourcePath) {
  // sharp 的 rotate() 会按 EXIF 方向自动转正；默认不会保留元数据。
  const full = await sharp(sourcePath)
    .rotate()
    .resize({ width: 2000, height: 2000, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 84, mozjpeg: true })
    .toBuffer({ resolveWithObject: true });
  const thumb = await sharp(full.data)
    .resize({ width: 480, height: 480, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 76, mozjpeg: true })
    .toBuffer();
  return {
    full: full.data,
    thumb,
    width: full.info.width,
    height: full.info.height,
    aspect: Number((full.info.width / full.info.height).toFixed(4)),
  };
}

function normalizePrivateLetter(rawLetter) {
  const base = defaultConfig.letter || {};
  const incoming = rawLetter && typeof rawLetter === 'object' ? rawLetter : {};
  const merged = { ...base, ...incoming, enabled: incoming.enabled !== false };
  if (!Array.isArray(merged.paragraphs) || merged.paragraphs.length === 0) {
    throw new Error('信件 letter.paragraphs 必须是非空数组');
  }
  merged.paragraphs = merged.paragraphs.map((paragraph) => String(paragraph));
  for (const [key, value] of Object.entries(merged)) {
    if (typeof value === 'string') merged[key] = value;
  }
  return merged;
}

function removeDirSafe(path) {
  if (existsSync(path)) rmSync(path, { recursive: true, force: true });
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printHelp();
    return;
  }
  const configPath = resolve(args.config);
  const configDir = dirname(configPath);
  const gift = readGiftConfig(configPath);
  const passphrase = normalizePassphrase(resolvePassphrase(args));
  if (passphrase.length < MIN_PASSPHRASE_LENGTH) {
    throw new Error(`暗号至少需要 ${MIN_PASSPHRASE_LENGTH} 个字符，建议使用 4 个以上不相关的词或 npm run pack:private -- --new-passphrase 生成随机暗号。`);
  }

  const photos = gift.photos
    .map((entry, position) => {
      const month = monthOf(entry.month) ?? monthOf(entry.date);
      const file = String(entry.file || '').trim();
      const source = resolvePhotoPath(configDir, file);
      return {
        entry,
        file,
        source,
        month,
        order: Number.isFinite(Number(entry.order)) ? Number(entry.order) : position + 1,
        base: String(entry.id || safeId(file.replace(/\.[a-z0-9]+$/i, '')) || `memory-${position + 1}`),
      };
    })
    .sort((a, b) => (a.month ?? 99) - (b.month ?? 99) || a.order - b.order || a.file.localeCompare(b.file, 'en'));

  const letter = normalizePrivateLetter(gift.letter);
  const salt = generateSalt(16);
  const iterations = DEFAULT_ITERATIONS;
  const key = derivePackKey(passphrase, salt, iterations);

  const outDir = resolve(args.out);
  const tmpDir = `${outDir}.tmp-${Date.now().toString(36)}`;
  removeDirSafe(tmpDir);
  mkdirSync(join(tmpDir, 'photos'), { recursive: true });

  try {
    const manifestPhotos = [];
    let totalSourceBytes = 0;
    let totalEncryptedBytes = 0;
    console.log(`开始处理 ${photos.length} 张照片…`);
    for (let index = 0; index < photos.length; index += 1) {
      const item = photos[index];
      const encoded = await encodePhoto(item.source);
      totalSourceBytes += statSync(item.source).size;
      const fullName = `photos/${randomName('p-')}.enc`;
      const thumbName = `photos/${randomName('t-')}.enc`;
      const fullPayload = encryptBuffer(key, encoded.full);
      const thumbPayload = encryptBuffer(key, encoded.thumb);
      writeFileSync(join(tmpDir, fullName), fullPayload);
      writeFileSync(join(tmpDir, thumbName), thumbPayload);
      totalEncryptedBytes += fullPayload.length + thumbPayload.length;
      manifestPhotos.push({
        id: item.base,
        title: String(item.entry.title || defaultConfig.defaultPhotoTitle || '被记住的一瞬'),
        month: item.month,
        monthLabel: monthLabelOf(item.month),
        order: item.order,
        date: String(item.entry.date || ''),
        place: String(item.entry.place || ''),
        note: String(item.entry.note || ''),
        aspect: encoded.aspect,
        width: encoded.width,
        height: encoded.height,
        mime: 'image/jpeg',
        thumb: thumbName,
        full: fullName,
      });
      console.log(`  [${String(index + 1).padStart(2, '0')}/${photos.length}] ${item.file} -> ${encoded.width}x${encoded.height}，缩略图 ${Math.round(encoded.thumb.length / 1024)} KB`);
    }

    const manifest = {
      v: 1,
      photos: manifestPhotos,
      letter,
    };
    const manifestPayload = encryptJson(key, manifest);
    writeFileSync(join(tmpDir, 'manifest.enc'), manifestPayload);
    totalEncryptedBytes += manifestPayload.length;

    const vault = {
      v: 1,
      kdf: 'PBKDF2-SHA256',
      iterations,
      salt: toBase64(salt),
      cipher: 'AES-256-GCM',
      manifest: 'manifest.enc',
    };
    writeFileSync(join(tmpDir, 'vault.json'), `${JSON.stringify(vault, null, 2)}\n`, 'utf8');

    removeDirSafe(outDir);
    mkdirSync(dirname(outDir), { recursive: true });
    renameSync(tmpDir, outDir);

    console.log(`\n加密内容包已生成：${outDir}`);
    console.log(`照片 ${photos.length} 张，原图合计 ${(totalSourceBytes / 1048576).toFixed(2)} MiB，加密包合计 ${(totalEncryptedBytes / 1048576).toFixed(2)} MiB`);
    console.log('清单、标题配文、信件和缩略图都已加密；vault.json 不包含任何照片信息。');
    console.log('下一步：运行 npm run build:private（或 npm run build）生成私密版，再运行 npm run verify:private 检查是否残留明文。');
    console.log('提醒：public/private 与 private/ 已被 .gitignore 忽略；暗号只保存在本地，不要提交或发在公开地方。');
  } catch (error) {
    removeDirSafe(tmpDir);
    throw error;
  }
}

main().catch((error) => {
  console.error(`打包失败：${error.message}`);
  process.exitCode = 1;
});