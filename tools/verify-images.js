'use strict';
// docs/images の画像を調べる。画像データ以外のチャンクや、生成情報らしい文字列があれば失敗にする。
const fs = require('fs');
const path = require('path');
const { checkWebp } = require('../editor/webp-check.js');

const dir = process.argv[2] ? path.resolve(process.argv[2]) : path.join(__dirname, '..', 'docs');
let bad = 0, n = 0, alpha = 0;
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
if (!fs.existsSync(dir)) { console.log('フォルダがありません: ' + dir); process.exit(1); }
for (const f of walk(dir)) {
  const rel = path.relative(dir, f);
  if (/\.(png|jpe?g|gif|bmp|tiff?|avif|heic)$/i.test(f)) { console.log('NG  元の形式の画像があります: ' + rel); bad++; continue; }
  if (!/\.webp$/i.test(f)) continue;
  n++;
  try { const r = checkWebp(fs.readFileSync(f)); if (r.hasAlpha) alpha++; }
  catch (e) { console.log('NG  ' + rel + ' : ' + e.message); bad++; }
}
console.log((bad ? '問題あり' : '問題なし') + ': WebP ' + n + ' 枚を確認(うち透明度あり ' + alpha + ' 枚)');
process.exit(bad ? 1 : 0);
