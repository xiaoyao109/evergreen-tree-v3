import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { config as defaultConfig } from '../src/config.js';

/**
 * 私密版发布前检查（npm run verify:private）
 * ---------------------------------------------------------------------------
 * 在 npm run build 之后运行，确认：
 * 1. 公开 dist 里没有真实原图（按 SHA-256 比对）与私有文件名；
 * 2. dist 的 HTML / JS / CSS / JSON 等明文文件里没有私有标题、配文、信件文字；
 * 3. dist/private 只包含 vault.json、manifest.enc 与随机命名的 .enc 文件，
 *    且密文都以 EGV1 开头；
 * 4. 构建产物包含解锁门；
 * 5. private/ 与 public/private/ 没有被 git 跟踪。
 */

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const distDir = resolve(root, 'dist');
const configArgIndex = process.argv.indexOf('--config');
const configPath = configArgIndex >= 0 && process.argv[configArgIndex + 1]
  ? resolve(process.cwd(), process.argv[configArgIndex + 1])
  : resolve(root, 'private', 'gift.json');
const configDir = dirname(configPath);

const failures = [];
const warnings = [];
const fail = (message) => failures.push(message);
const warn = (message) => warnings.push(message);

function walk(dir, out = []) {
  if (!existsSync(dir) || !statSync(dir).isDirectory()) return out;
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

function sha256(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''));
}

if (!existsSync(distDir)) {
  console.error('找不到 dist/，请先运行 npm run build。');
  process.exit(1);
}
if (!existsSync(configPath)) {
  console.error(`找不到私密配置 ${configPath}，无法核对私密内容。请先放入私密素材并运行 npm run pack:private。`);
  process.exit(1);
}

const gift = readJson(configPath);
const vaultPath = join(distDir, 'private', 'vault.json');
if (!existsSync(vaultPath)) {
  console.error('dist/private/vault.json 不存在：这是一次普通公开构建，不是私密版。请运行 npm run pack:private 后重新 npm run build。');
  process.exit(1);
}

// ---- 收集私有明文标记（排除与公开模板完全相同的通用句子） --------------------
const publicTemplateText = JSON.stringify({
  photos: defaultConfig.photos,
  letter: defaultConfig.letter,
  defaultPhotoTitle: defaultConfig.defaultPhotoTitle,
});
const markers = new Map(); // text -> 来源说明
function addMarker(text, source, { min = 4 } = {}) {
  const value = String(text ?? '').trim();
  if (value.length < min) return;
  if (publicTemplateText.includes(JSON.stringify(value).slice(1, -1))) return;
  if (!markers.has(value)) markers.set(value, source);
}
for (const photo of gift.photos || []) {
  addMarker(photo.title, `照片标题 ${photo.file}`);
  addMarker(photo.place, `照片地点 ${photo.file}`, { min: 3 });
  addMarker(photo.note, `照片配文 ${photo.file}`, { min: 6 });
  addMarker(photo.date, `照片日期 ${photo.file}`, { min: 6 });
  addMarker(photo.id, `照片 id ${photo.file}`, { min: 4 });
}
if (gift.letter) {
  for (const key of ['title', 'recipientName', 'envelopeNote', 'envelopeHint', 'salutation', 'closing', 'signature', 'signatureLatin', 'date', 'kicker', 'envelopeKicker']) {
    addMarker(gift.letter[key], `信件字段 ${key}`, { min: 3 });
  }
  for (const paragraph of gift.letter.paragraphs || []) addMarker(paragraph, '信件段落', { min: 6 });
}

// 原图文件名若与公开占位素材重名（例如测试复用 01-winter-window.jpg），不把它当泄露标记。
const publicAssetNames = new Set((defaultConfig.photos || []).map((photo) => String(photo.file || '').toLowerCase()));
const sourceFiles = (gift.photos || []).map((photo) => resolve(configDir, String(photo.file || '')));
const sourceHashes = new Map();
for (const source of sourceFiles) {
  if (!existsSync(source)) {
    fail(`private/gift.json 引用的原图不存在：${relative(root, source)}`);
    continue;
  }
  sourceHashes.set(sha256(source), relative(root, source));
  const base = source.split(/[\\/]/).pop().toLowerCase();
  if (!publicAssetNames.has(base)) addMarker(base, `原图文件名 ${base}`, { min: 5 });
}

// ---- 检查 dist/private 结构 ------------------------------------------------
const privateOutputDir = join(distDir, 'private');
const vault = readJson(vaultPath);
if (vault.v !== 1 || vault.kdf !== 'PBKDF2-SHA256' || vault.cipher !== 'AES-256-GCM' || Number(vault.iterations) < 100000 || !vault.salt || !vault.manifest) {
  fail('dist/private/vault.json 缺少必要的加密参数');
}
if (/title|note|paragraph|letter|photo|recipient/i.test(JSON.stringify(vault))) {
  fail('dist/private/vault.json 似乎包含不该出现的照片或信件字段');
}
const allowedTop = new Set(['vault.json', vault.manifest || 'manifest.enc', 'photos']);
for (const entry of readdirSync(privateOutputDir)) {
  if (!allowedTop.has(entry)) fail(`dist/private 中出现未预期的文件或目录：${entry}`);
}
const encFiles = walk(privateOutputDir).filter((file) => file.endsWith('.enc'));
if (!encFiles.includes(join(privateOutputDir, vault.manifest || 'manifest.enc'))) {
  fail('加密清单文件缺失');
}
for (const file of encFiles) {
  const buffer = readFileSync(file);
  if (buffer.length < 32 || buffer.subarray(0, 4).toString('ascii') !== 'EGV1') {
    fail(`密文格式不正确：${relative(root, file)}`);
  }
}
const encryptedPhotoCount = encFiles.filter((file) => /[\\/]photos[\\/]/.test(file)).length;
if (encryptedPhotoCount !== sourceFiles.length * 2) {
  fail(`加密照片文件数量不对：期望 ${sourceFiles.length * 2}（每张含原图与缩略图），实际 ${encryptedPhotoCount}`);
}
if (/photos|\.enc/i.test(JSON.stringify(vault)) && !vault.manifest) {
  fail('vault.json 缺少清单路径');
}

// ---- 扫描 dist 明文与文件哈希 ------------------------------------------------
const distFiles = walk(distDir);
let scannedPlainFiles = 0;
for (const file of distFiles) {
  const buffer = readFileSync(file);
  const rel = relative(root, file).split(/[\\/]/).join('/');
  const hash = sha256(file);
  if (sourceHashes.has(hash)) {
    fail(`dist 中出现与私密原图字节完全一致的文件：${rel}（来源 ${sourceHashes.get(hash)}）`);
  }
  if (rel.startsWith(`dist/private/`)) continue;
  scannedPlainFiles += 1;
  for (const [marker, source] of markers) {
    if (buffer.includes(Buffer.from(marker, 'utf8'))) {
      fail(`dist 明文文件 ${rel} 中出现私密内容标记（${source}）：${marker.slice(0, 30)}${marker.length > 30 ? '…' : ''}`);
    }
  }
}

// ---- 检查私密构建确实带了解锁门 ----------------------------------------------
const builtAssets = distFiles.filter((file) => /[\\/]dist[\\/]assets[\\/].*\.js$/.test(file));
const gateFound = builtAssets.some((file) => readFileSync(file, 'utf8').includes('vault-gate'));
if (!gateFound) fail('dist/assets 中没有找到解锁门代码，可能用了普通 build 或旧产物');

// ---- git 跟踪检查 -----------------------------------------------------------
const gitDir = join(root, '.git');
if (existsSync(gitDir)) {
  const result = spawnSync('git', ['ls-files', '--', 'private', 'public/private'], { cwd: root, encoding: 'utf8' });
  if (result.status === 0 && result.stdout.trim()) {
    fail(`private/ 或 public/private/ 被 git 跟踪，请立刻从提交历史中移除：\n${result.stdout.trim()}`);
  }
}
const gitignore = existsSync(join(root, '.gitignore')) ? readFileSync(join(root, '.gitignore'), 'utf8') : '';
for (const rule of ['private/', 'public/private/']) {
  if (!gitignore.split(/\r?\n/).some((line) => line.trim() === rule)) {
    warn(`.gitignore 中建议加入 ${rule}`);
  }
}

if (!markers.size) warn('没有收集到可与公开模板区分的私有明文标记；请确认 private/gift.json 使用了真实的标题、配文和信件。');

console.log(`私密版检查：扫描 ${scannedPlainFiles} 个明文文件、${encFiles.length} 个密文文件；照片 ${sourceFiles.length} 张；敏感标记 ${markers.size} 条。`);
if (warnings.length) {
  console.log('\n提醒：');
  for (const message of warnings) console.log(`  - ${message}`);
}
if (failures.length) {
  console.error('\n发现私密内容泄露或构建问题：');
  for (const message of failures) console.error(`  - ${message}`);
  process.exit(1);
}
console.log('\n通过：dist 中没有发现真实原图、私有标题、配文或信件明文；加密包结构正确，解锁门已包含。');