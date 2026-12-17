'use strict';
// 自分のPCだけで動く編集サーバー。Node.js標準機能だけで動きます(追加のインストール不要)。
// 127.0.0.1(このPC自身)でだけ待ち受け、他の端末や他のサイトからは使えません。
const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { build } = require('./build.js');
const { checkWebp } = require('./webp-check.js');

const ROOT = path.resolve(__dirname, '..');
const PRIV = path.join(ROOT, 'private');
const IMGS = path.join(PRIV, 'images');
const BAK = path.join(PRIV, 'backups');
const PREV = path.join(PRIV, 'preview');
const DOCS = path.join(ROOT, 'docs');
const UI = path.join(__dirname, 'ui');
const TEMPLATE = path.join(ROOT, 'site-template');
const DATA = path.join(PRIV, 'data.json');
const START_PORT = Number(process.env.PORT) || 4173;
const TOKEN = crypto.randomBytes(16).toString('hex');
let port = START_PORT;

for (const d of [PRIV, IMGS, BAK]) fs.mkdirSync(d, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webp': 'image/webp', '.txt': 'text/plain; charset=utf-8',
};

function defaultData() {
  return {
    version: 1,
    site: { title: 'YORU.OC ARCHIVE', intro: '', authorName: 'ヨル / Yoru', authorBio: '', xUrl: '', baseUrl: '', shareCharId: '' },
    works: [],
    characters: [],
  };
}
function readData() {
  if (!fs.existsSync(DATA)) return defaultData();
  return JSON.parse(fs.readFileSync(DATA, 'utf8'));
}
function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds());
}
function validateData(d) {
  if (!d || typeof d !== 'object' || !Array.isArray(d.works) || !Array.isArray(d.characters) || typeof d.site !== 'object') {
    throw new Error('データの形が正しくありません');
  }
  const cv = d.site && d.site.cover;
  if (cv && cv.image && !/^[a-f0-9]{8,32}$/.test(cv.image)) throw new Error('ホーム画像のIDが正しくありません');
  if (d.site && d.site.shareImage && !/^[a-f0-9]{8,32}$/.test(d.site.shareImage)) throw new Error('共有画像のIDが正しくありません');
  if (d.site && d.site.icon && !/^[a-f0-9]{8,32}$/.test(d.site.icon)) throw new Error('タブのアイコンのIDが正しくありません');
  for (const c of d.characters) {
    if (!c.id || !/^[a-z0-9-]+$/i.test(c.id)) throw new Error('キャラのIDが正しくありません');
    if ((c.images || []).length > 20) throw new Error('「' + c.name + '」の画像が20枚を超えています');
    for (const im of c.images || []) if (!/^[a-f0-9]{8,32}$/.test(im.id)) throw new Error('画像のIDが正しくありません');
    if (c.icon && !/^[a-f0-9]{8,32}$/.test(c.icon)) throw new Error('ミニアイコンのIDが正しくありません');
    if (c.prompts !== undefined && !Array.isArray(c.prompts)) throw new Error('プロンプトの形が正しくありません');
    if (c.secret) {
      if (typeof c.secret !== 'object') throw new Error('隠しページの形が正しくありません');
      if (c.secret.bg && !/^[a-f0-9]{8,32}$/.test(c.secret.bg)) throw new Error('隠しページの背景画像のIDが正しくありません');
      if (c.secret.bgSp && !/^[a-f0-9]{8,32}$/.test(c.secret.bgSp)) throw new Error('隠しページのスマホ用背景画像のIDが正しくありません');
      if (c.secret.images !== undefined && !Array.isArray(c.secret.images)) throw new Error('隠しページの画像の形が正しくありません');
      if ((c.secret.images || []).length > 20) throw new Error('「' + c.name + '」の隠しページの画像が20枚を超えています');
      for (const im of c.secret.images || []) if (!/^[a-f0-9]{8,32}$/.test(im.id)) throw new Error('隠しページの画像のIDが正しくありません');
    }
  }
  for (const w of d.works) if (!w.id || !/^[a-z0-9-]+$/i.test(w.id)) throw new Error('作品のIDが正しくありません');
  if (d.scenes !== undefined) {
    if (!Array.isArray(d.scenes)) throw new Error('シーンプロンプトの形が正しくありません');
    if (d.scenes.length > 300) throw new Error('シーンプロンプトが300個を超えています');
    for (const sc of d.scenes) {
      if (!sc || typeof sc !== 'object' || !sc.id || !/^[a-z0-9-]+$/i.test(sc.id)) throw new Error('シーンプロンプトのIDが正しくありません');
      if (sc.items !== undefined && !Array.isArray(sc.items)) throw new Error('シーンプロンプトの項目の形が正しくありません');
      if (sc.images !== undefined && !Array.isArray(sc.images)) throw new Error('シーンの見本画像の形が正しくありません');
      if ((sc.images || []).length > 12) throw new Error('「' + (sc.title || '') + '」の見本画像が12枚を超えています');
      for (const im of sc.images || []) if (!im || !/^[a-f0-9]{8,32}$/.test(im.id)) throw new Error('シーンの見本画像のIDが正しくありません');
      if ((sc.items || []).length > 100) throw new Error('「' + (sc.title || '') + '」の項目が100個を超えています');
    }
  }
}
function saveData(d) {
  validateData(d);
  if (fs.existsSync(DATA)) {
    fs.copyFileSync(DATA, path.join(BAK, 'data-' + stamp() + '.json'));
    const olds = fs.readdirSync(BAK).filter((f) => /^data-.*\.json$/.test(f)).sort();
    while (olds.length > 30) fs.rmSync(path.join(BAK, olds.shift()), { force: true });
  }
  const tmp = DATA + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(d, null, 2));
  fs.renameSync(tmp, DATA);
}

// ---------- zip(バックアップ) ----------
function zipWrite(files) {
  const parts = [], central = [];
  let off = 0;
  for (const f of files) {
    const nameB = Buffer.from(f.name, 'utf8');
    const crc = zlib.crc32(f.data) >>> 0;
    const comp = zlib.deflateRawSync(f.data);
    const useDef = comp.length < f.data.length;
    const body = useDef ? comp : f.data;
    const method = useDef ? 8 : 0;
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt16LE(method, 8);
    lh.writeUInt16LE(0, 10); lh.writeUInt16LE(0x21, 12); lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(body.length, 18);
    lh.writeUInt32LE(f.data.length, 22); lh.writeUInt16LE(nameB.length, 26); lh.writeUInt16LE(0, 28);
    parts.push(lh, nameB, body);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8);
    ch.writeUInt16LE(method, 10); ch.writeUInt16LE(0, 12); ch.writeUInt16LE(0x21, 14); ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(body.length, 20); ch.writeUInt32LE(f.data.length, 24); ch.writeUInt16LE(nameB.length, 28);
    ch.writeUInt32LE(off, 42);
    central.push(ch, nameB);
    off += 30 + nameB.length + body.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, cd, end]);
}
function zipRead(buf) {
  let e = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 70000); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { e = i; break; }
  }
  if (e < 0) throw new Error('zipファイルとして読めません');
  const n = buf.readUInt16LE(e + 10);
  let p = buf.readUInt32LE(e + 16);
  const out = [];
  let total = 0;
  for (let i = 0; i < n; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('zipの構造が壊れています');
    const method = buf.readUInt16LE(p + 10), crc = buf.readUInt32LE(p + 16), csize = buf.readUInt32LE(p + 20), usize = buf.readUInt32LE(p + 24);
    const nl = buf.readUInt16LE(p + 28), el = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), lho = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nl);
    p += 46 + nl + el + cl;
    if (usize > 60 * 1024 * 1024) throw new Error('大きすぎるファイルが含まれています');
    total += usize;
    if (total > 800 * 1024 * 1024) throw new Error('バックアップが大きすぎます');
    const lnl = buf.readUInt16LE(lho + 26), lel = buf.readUInt16LE(lho + 28);
    const start = lho + 30 + lnl + lel;
    const raw = buf.subarray(start, start + csize);
    const data = method === 8 ? zlib.inflateRawSync(raw) : method === 0 ? Buffer.from(raw) : null;
    if (!data) throw new Error('対応していない圧縮方式です');
    if (data.length !== usize || (zlib.crc32(data) >>> 0) !== crc) throw new Error('「' + name + '」が壊れています');
    out.push({ name, data });
  }
  return out;
}
function backupZip() {
  const files = [{ name: 'data.json', data: fs.readFileSync(DATA) }];
  const d = readData();
  const used = new Set();
  if (d.site && /^[a-f0-9]{8,32}$/.test(d.site.icon || '')) used.add(d.site.icon + '-icon.webp');
  if (d.site && /^[a-f0-9]{8,32}$/.test(d.site.shareImage || '')) used.add(d.site.shareImage + '-og.webp');
  if (d.site && d.site.cover && /^[a-f0-9]{8,32}$/.test(d.site.cover.image || '')) used.add(d.site.cover.image + '-cover.webp');
  for (const sc of d.scenes || []) for (const im of sc.images || []) { if (im && /^[a-f0-9]{8,32}$/.test(im.id)) { used.add(im.id + '-full.webp'); used.add(im.id + '-thumb.webp'); } }
  for (const c of d.characters) {
    for (const im of c.images || []) { used.add(im.id + '-full.webp'); used.add(im.id + '-thumb.webp'); }
    if (c.icon && /^[a-f0-9]{8,32}$/.test(c.icon)) used.add(c.icon + '-icon.webp');
    if (c.secret) {
      if (/^[a-f0-9]{8,32}$/.test(c.secret.bg || '')) used.add(c.secret.bg + '-cover.webp');
      if (/^[a-f0-9]{8,32}$/.test(c.secret.bgSp || '')) used.add(c.secret.bgSp + '-cover.webp');
      for (const im of c.secret.images || []) { used.add(im.id + '-full.webp'); used.add(im.id + '-thumb.webp'); }
    }
  }
  for (const f of used) {
    const p = path.join(IMGS, f);
    if (fs.existsSync(p)) files.push({ name: 'images/' + f, data: fs.readFileSync(p) });
  }
  return zipWrite(files);
}

// ---------- HTTP ----------
function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let n = 0;
    req.on('data', (c) => {
      n += c.length;
      if (n > limit) { reject(new Error('大きすぎます')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}
function send(res, code, body, type, extra) {
  res.writeHead(code, Object.assign({ 'Content-Type': type || 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }, extra || {}));
  res.end(body);
}
function json(res, code, obj) { send(res, code, JSON.stringify(obj), MIME['.json']); }
function serveFile(res, file) {
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return send(res, 404, 'Not found');
  send(res, 200, fs.readFileSync(file), MIME[path.extname(file)] || 'application/octet-stream');
}
function within(base, rel) {
  const p = path.resolve(base, '.' + path.sep + rel);
  return p === base || p.startsWith(base + path.sep) ? p : null;
}

const server = http.createServer(async (req, res) => {
  try {
    const host = String(req.headers.host || '').split(':')[0];
    if (host !== '127.0.0.1' && host !== 'localhost') return send(res, 403, 'forbidden');
    const url = new URL(req.url, 'http://127.0.0.1');
    const p = decodeURIComponent(url.pathname);
    if (req.method !== 'GET') {
      const origin = req.headers.origin;
      if (origin && origin !== 'http://127.0.0.1:' + port && origin !== 'http://localhost:' + port) return send(res, 403, 'forbidden');
    }

    if (p === '/' || p === '/index.html') {
      return send(res, 200, fs.readFileSync(path.join(UI, 'index.html'), 'utf8').replace('__TOKEN__', TOKEN), MIME['.html']);
    }
    if (p === '/stars.js') return serveFile(res, path.join(TEMPLATE, 'stars.js'));
    if (p.startsWith('/ui/')) {
      const f = within(UI, p.slice(4));
      return f ? serveFile(res, f) : send(res, 404, 'Not found');
    }
    if (p.startsWith('/img/')) {
      const name = p.slice(5);
      if (!/^[a-f0-9]{8,32}-(full|thumb|icon|cover|og)\.webp$/.test(name)) return send(res, 404, 'Not found');
      return serveFile(res, path.join(IMGS, name));
    }
    if (p.startsWith('/preview')) {
      let rel = p.slice('/preview'.length);
      if (rel === '' ) { res.writeHead(302, { Location: '/preview/' }); return res.end(); }
      if (rel.endsWith('/')) rel += 'index.html';
      const f = within(PREV, rel);
      return f ? serveFile(res, f) : send(res, 404, 'Not found');
    }

    if (p.startsWith('/api/')) {
      if (req.headers['x-editor-token'] !== TOKEN) return json(res, 403, { ok: false, error: '認証に失敗しました。編集画面を開き直してください' });

      if (p === '/api/data' && req.method === 'GET') return json(res, 200, { ok: true, data: readData(), where: PRIV, fresh: !fs.existsSync(DATA) });
      if (p === '/api/data' && req.method === 'PUT') {
        const d = JSON.parse((await readBody(req, 8 * 1024 * 1024)).toString('utf8'));
        saveData(d);
        return json(res, 200, { ok: true });
      }
      if (p === '/api/image' && req.method === 'POST') {
        const name = url.searchParams.get('name') || '';
        if (!/^[a-f0-9]{8,32}-(full|thumb|icon|cover|og)\.webp$/.test(name)) return json(res, 400, { ok: false, error: '画像名が正しくありません' });
        const buf = await readBody(req, 25 * 1024 * 1024);
        const info = checkWebp(buf);
        fs.writeFileSync(path.join(IMGS, name), buf);
        return json(res, 200, { ok: true, bytes: buf.length, chunks: info.chunks });
      }
      if (p === '/api/preview' && req.method === 'POST') {
        const r = build({ data: readData(), imagesDir: IMGS, outDir: PREV, templateDir: TEMPLATE, includeDrafts: true });
        return json(res, 200, { ok: true, report: r });
      }
      if (p === '/api/export' && req.method === 'POST') {
        const r = build({ data: readData(), imagesDir: IMGS, outDir: DOCS, templateDir: TEMPLATE, includeDrafts: false });
        return json(res, 200, { ok: true, report: r });
      }
      if (p === '/api/backup' && req.method === 'GET') {
        if (!fs.existsSync(DATA)) saveData(defaultData());
        return send(res, 200, backupZip(), 'application/zip', { 'Content-Disposition': 'attachment; filename="yoru-oc-backup-' + stamp() + '.zip"' });
      }
      if (p === '/api/restore' && req.method === 'POST') {
        const files = zipRead(await readBody(req, 400 * 1024 * 1024));
        const dj = files.find((f) => f.name === 'data.json');
        if (!dj) throw new Error('data.json が入っていません');
        const d = JSON.parse(dj.data.toString('utf8'));
        validateData(d);
        const imgs = [];
        for (const f of files) {
          if (f.name === 'data.json') continue;
          const m = /^images\/([a-f0-9]{8,32}-(full|thumb|icon|cover|og)\.webp)$/.exec(f.name);
          if (!m) throw new Error('想定外のファイルが入っています: ' + f.name);
          checkWebp(f.data);
          imgs.push({ name: m[1], data: f.data });
        }
        if (fs.existsSync(DATA)) fs.writeFileSync(path.join(BAK, 'before-restore-' + stamp() + '.zip'), backupZip());
        for (const i of imgs) fs.writeFileSync(path.join(IMGS, i.name), i.data);
        saveData(d);
        const have = new Set(imgs.map((i) => i.name));
        let missing = 0;
        for (const c of d.characters) for (const im of c.images || []) {
          if (!have.has(im.id + '-full.webp') && !fs.existsSync(path.join(IMGS, im.id + '-full.webp'))) missing++;
        }
        return json(res, 200, { ok: true, characters: d.characters.length, works: d.works.length, images: imgs.length / 2, missing });
      }
      return json(res, 404, { ok: false, error: 'Not found' });
    }
    send(res, 404, 'Not found');
  } catch (e) {
    json(res, 400, { ok: false, error: e.message || String(e) });
  }
});

function listen(n, tries) {
  server.once('error', (e) => {
    if (e.code === 'EADDRINUSE' && tries > 0) listen(n + 1, tries - 1);
    else { console.error('起動できませんでした: ' + e.message); process.exit(1); }
  });
  server.listen(n, '127.0.0.1', () => {
    port = n;
    const u = 'http://127.0.0.1:' + port + '/';
    console.log('');
    console.log('  YORU.OC ARCHIVE 編集ツールを起動しました');
    console.log('  ブラウザで開く: ' + u);
    console.log('  データの保存場所: ' + PRIV + (fs.existsSync(DATA) ? '' : '  (まだデータがありません)'));
    console.log('  (このウィンドウを閉じると編集ツールが終わります)');
    console.log('');
    if (!process.env.NO_OPEN) {
      const cmd = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', u]] : process.platform === 'darwin' ? ['open', [u]] : ['xdg-open', [u]];
      try { spawn(cmd[0], cmd[1], { detached: true, stdio: 'ignore' }).on('error', () => {}).unref(); } catch (e) { /* 手動で開く */ }
    }
  });
}
listen(START_PORT, 10);
