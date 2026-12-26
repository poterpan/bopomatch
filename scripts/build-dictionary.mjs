// 由釘選的上游資料產生內建詞庫 src/data.generated.ts。
// 用法：npm run build:dict
// 上游檔案依 data/sources.json 下載到 data/upstream/（不進版控）並驗證 SHA-256。
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { isToneKey, keyOfSymbol } from '../src/keyboard.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { sources } = JSON.parse(readFileSync(join(root, 'data/sources.json'), 'utf8'));
const src = sources.find((s) => s.id === 'mcbopomofo');

async function load(file) {
  const name = file.path.split('/').pop();
  const local = join(root, 'data/upstream', src.id, name);
  if (!existsSync(local)) {
    const url = `https://raw.githubusercontent.com/openvanilla/McBopomofo/${src.commit}/${file.path}`;
    console.log('下載', url);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`下載失敗 ${res.status}: ${url}`);
    mkdirSync(dirname(local), { recursive: true });
    writeFileSync(local, Buffer.from(await res.arrayBuffer()));
  }
  const buf = readFileSync(local);
  const sha = createHash('sha256').update(buf).digest('hex');
  if (sha !== file.sha256) {
    throw new Error(`${name} 的 SHA-256 不符：預期 ${file.sha256}，實際 ${sha}`);
  }
  return buf.toString('utf8');
}

const isHan = (s) => /^\p{Script=Han}$/u.test(s);

/** 注音字串（聲調記號可在前或後）→ 「鍵位 + 聲調鍵」；無法轉換時回傳 null。 */
function zhuyinToKeys(zhuyin) {
  let base = '';
  let tone = '';
  for (const ch of zhuyin) {
    const key = keyOfSymbol(ch);
    if (!key) return null;
    if (isToneKey(key)) tone = key;
    else base += key;
  }
  return base ? base + tone : null;
}

const [baseText, mappingsText] = await Promise.all(src.files.map(load));

// 1. 單字表：只取 Big5 範圍（分類欄不是 utf8）的漢字
/** @type {Map<string, Set<string>>} 字 → 讀音鍵位集合 */
const readings = new Map();
let baseRows = 0;
let skippedCns = 0;
const keyColumnMismatches = [];
for (const line of baseText.split('\n')) {
  if (!line || line.startsWith('#')) continue;
  const [ch, zhuyin, , keysColumn, category] = line.split(' ');
  if (!isHan(ch)) continue;
  if (category === 'utf8') {
    skippedCns++;
    continue;
  }
  const keys = zhuyinToKeys(zhuyin);
  if (!keys) throw new Error(`無法轉換讀音：${line}`);
  // 上游的鍵位欄有少數錯誤（例如輕聲寫成 5），一律以注音欄換算的結果為準
  if (keys !== keysColumn) keyColumnMismatches.push(`${ch}${zhuyin} 上游 ${keysColumn} → 採用 ${keys}`);
  baseRows++;
  if (!readings.has(ch)) readings.set(ch, new Set());
  readings.get(ch).add(keys);
}

// 2. 由詞組表補上單字表缺少的讀音（多為口語讀音，例如 咖 ㄍㄚ）
let supplemented = 0;
const supplementSamples = [];
for (const line of mappingsText.split('\n')) {
  if (!line || line.startsWith('#')) continue;
  const parts = line.split(' ');
  const chars = [...parts[0]];
  if (chars.length < 2 || chars.length !== parts.length - 1) continue;
  for (let i = 0; i < chars.length; i++) {
    const set = readings.get(chars[i]);
    if (!set) continue;
    const keys = zhuyinToKeys(parts[i + 1]);
    if (!keys || set.has(keys)) continue;
    set.add(keys);
    supplemented++;
    if (supplementSamples.length < 12) supplementSamples.push(chars[i] + parts[i + 1]);
  }
}

// 3. 依讀音分組輸出：每行「鍵位 字字字…」
/** @type {Map<string, string[]>} */
const bySyllable = new Map();
let readingCount = 0;
for (const [ch, set] of readings) {
  for (const keys of set) {
    readingCount++;
    if (!bySyllable.has(keys)) bySyllable.set(keys, []);
    bySyllable.get(keys).push(ch);
  }
}
const data = [...bySyllable.keys()]
  .sort()
  .map((keys) => `${keys} ${bySyllable.get(keys).sort().join('')}`)
  .join('\n');

// 4. 把來源與授權條款全文放在資料開頭（以 # 起始的行，解碼時略過）。
//    打包工具會移除程式註解，放在資料裡才能確保聲明跟著每一份副本。
const license = (file) => readFileSync(join(root, file), 'utf8').trimEnd().split('\n');
const notice = [
  `Readings derived from McBopomofo (${src.homepage}), commit ${src.commit}.`,
  'Some readings come from its phrase table, whose entries originate in part from libtabe.',
  'The license texts below apply to this data.',
  '',
  '--- McBopomofo ---',
  ...license(src.licenseFile),
  '',
  '--- libtabe ---',
  ...license(src.files[1].additionalLicenseFile),
]
  .map((line) => `# ${line}`.trimEnd())
  .join('\n');
const packed = `${notice}\n${data}`;

const version = `mcbopomofo-${src.commit.slice(0, 7)}-big5`;
const out = `/*!
 * BopoMatch 內建讀音資料（自動產生，請勿手動修改；以 npm run build:dict 重建）
 * 來源：McBopomofo 小麥注音 ${src.homepage} @ ${src.commit}
 *   Copyright (c) 2011-2026 Mengjuei Hsieh et al. — MIT License
 *   部分讀音取自其詞組表，詞條上游含 libtabe
 *   Copyright (c) 1999 TaBE Project; Copyright (c) 1999 Pai-Hsiang Hsiao;
 *   Copyright (c) 1999 Computer Systems and Communication Lab, Institute of
 *   Information Science, Academia Sinica — BSD 3-Clause License
 * 完整授權條款見套件內的 THIRD_PARTY_NOTICES.md
 */
export const DICT_VERSION = ${JSON.stringify(version)};

/** 以 # 起始的行是來源與授權聲明；其餘每行一個讀音：「大千鍵位（含聲調鍵） 字字字…」 */
export const DICT_DATA: string = ${JSON.stringify(packed)};
`;
writeFileSync(join(root, 'src/data.generated.ts'), out);

const kib = (n) => (n / 1024).toFixed(1) + ' KiB';
console.log(`版本 ${version}`);
console.log(`單字表採用 ${baseRows} 列（略過全字庫來源 ${skippedCns} 列）`);
console.log(`漢字 ${readings.size} 個、讀音 ${readingCount} 筆、音節 ${bySyllable.size} 種`);
console.log(`上游鍵位欄與注音欄不一致 ${keyColumnMismatches.length} 列：${keyColumnMismatches.slice(0, 6).join('；')}`);
console.log(`由詞組表補入 ${supplemented} 筆讀音，例如 ${supplementSamples.join(' ')}`);
console.log(`資料大小（含授權聲明）raw ${kib(Buffer.byteLength(packed))}、gzip ${kib(gzipSync(packed, { level: 9 }).length)}`);
