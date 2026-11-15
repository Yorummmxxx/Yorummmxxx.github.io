'use strict';
// 公開してよいWebPかどうかを調べる。
// 画像データ(VP8 / VP8L / VP8X / ALPH)以外のチャンク(EXIF・XMP・ICC・不明なもの)があれば拒否する。
// 生成情報によく出てくる文字列が見つかった場合も拒否する。

const ALLOWED = ['VP8 ', 'VP8L', 'VP8X', 'ALPH'];
const SUSPICIOUS = [
  'novelai', 'stealth_pnginfo', 'stealth_pngcomp', 'stealth_rgbinfo', 'stealth_rgbcomp',
  '"prompt"', 'negative prompt', '"uc"', 'sampler', 'steps:', 'cfg scale', 'parameters',
];

function listChunks(buf) {
  if (buf.length < 20 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WEBP') {
    throw new Error('WebP画像ではありません');
  }
  const riffSize = buf.readUInt32LE(4);
  if (riffSize + 8 !== buf.length) {
    throw new Error('ファイルの後ろに余分なデータがあります');
  }
  const chunks = [];
  let p = 12;
  while (p + 8 <= buf.length) {
    const id = buf.toString('ascii', p, p + 4);
    const len = buf.readUInt32LE(p + 4);
    if (p + 8 + len > buf.length) throw new Error('WebPの構造が壊れています');
    chunks.push({ id, len });
    p += 8 + len + (len & 1);
  }
  if (p !== buf.length) throw new Error('WebPの構造が壊れています');
  return chunks;
}

function checkWebp(buf) {
  const chunks = listChunks(buf);
  for (const c of chunks) {
    if (!ALLOWED.includes(c.id)) {
      throw new Error('公開できないデータ(' + c.id.trim() + ')が含まれています');
    }
  }
  const text = buf.toString('latin1').toLowerCase();
  for (const s of SUSPICIOUS) {
    if (text.includes(s)) throw new Error('生成情報らしい文字列(' + s + ')が見つかりました');
  }
  return { chunks: chunks.map((c) => c.id), hasAlpha: chunks.some((c) => c.id === 'ALPH') };
}

module.exports = { checkWebp, listChunks, ALLOWED };
