// 量測使用者實際會打包進去的大小：把 src/index.ts 打包、壓縮後計算 gzip 與 brotli。
import { build } from 'esbuild';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { brotliCompressSync, gzipSync } from 'node:zlib';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const LIMIT_GZIP_KIB = 60;
const kib = (n) => (n / 1024).toFixed(1) + ' KiB';

async function measure(label, contents) {
  const result = await build({
    stdin: { contents, resolveDir: root, loader: 'ts' },
    bundle: true,
    minify: true,
    format: 'esm',
    target: 'es2020',
    legalComments: 'none',
    write: false,
  });
  const code = result.outputFiles[0].contents;
  const gzip = gzipSync(code, { level: 9 }).length;
  console.log(`${label}: 壓縮前 ${kib(code.length)} · gzip ${kib(gzip)} · brotli ${kib(brotliCompressSync(code).length)}`);
  return gzip;
}

const full = await measure('全部匯出', "export * from './src/index.ts'");
await measure('match + search', "export { match, search } from './src/index.ts'");
await measure('只用 match', "export { match } from './src/index.ts'");
if (full > LIMIT_GZIP_KIB * 1024) {
  console.error(`超過上限 ${LIMIT_GZIP_KIB} KiB（gzip）`);
  process.exit(1);
}
