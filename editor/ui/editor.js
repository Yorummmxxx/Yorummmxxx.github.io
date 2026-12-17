(function () {
  'use strict';
  var TOKEN = document.querySelector('meta[name=token]').content;
  var LS = 'yoru-oc-unsaved-v1';
  var TEMPLATE = ['NAME / 名前', 'GENDER / 性別', 'AGE / 年齢', 'HEIGHT / 身長', 'APPEARANCE / 外見', 'PERSONALITY / 性格', 'DETAIL / 詳細'];
  var PROMPT_PRESETS = ['全文', '容姿のみ', '服装のみ', '表情', 'ミニアイコン用'];
  var D = null, WHERE = '', dirty = false, tab = 'chars', selWork = '', selChar = '', selScene = '', working = false, lsOffer = null;
  var main = document.getElementById('main');

  function $(s, r) { return (r || document).querySelector(s); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function rid(n) { var a = new Uint8Array(n); crypto.getRandomValues(a); return Array.prototype.map.call(a, function (b) { return b.toString(16).padStart(2, '0'); }).join('').slice(0, n); }
  // textareaは先頭の改行が消えるため、1行余分に入れて内容を正確に保つ
  function ta(attrs, v, rows, cls) { return '<textarea ' + attrs + ' rows="' + (rows || 3) + '" class="' + (cls || '') + '" spellcheck="false">\n' + esc(v) + '</textarea>'; }
  function curScene() { return (D.scenes || []).filter(function (x) { return x.id === selScene; })[0]; }
  function curWork() { return D.works.filter(function (w) { return w.id === selWork; })[0]; }
  function curChar() {
    var c = D.characters.filter(function (x) { return x.id === selChar; })[0];
    if (c && (!c.secret || typeof c.secret !== 'object')) c.secret = { use: false, bg: '', hot: null, bgSp: '', hotSp: null, focusSp: null, zoomSp: 1, drawer: '', hotFx: '', title: '', hint: 'twinkle', images: [] };
    if (c && !Array.isArray(c.secret.images)) c.secret.images = [];
    return c;
  }
  function workName(id) { var w = D.works.filter(function (x) { return x.id === id; })[0]; return w ? w.name || '(名前未入力)' : ''; }

  // ---------- 通信 ----------
  function api(path, opt) {
    opt = opt || {};
    opt.headers = Object.assign({ 'x-editor-token': TOKEN }, opt.headers || {});
    return fetch(path, opt).then(function (r) {
      if (opt.raw) return r;
      return r.json().catch(function () { throw new Error('サーバーから正しい返事がありません。編集ツールの黒い画面が開いているか確認してください'); }).then(function (j) {
        if (!j.ok) throw new Error(j.error || '失敗しました');
        return j;
      });
    }, function () { throw new Error('編集ツールに接続できません。黒い画面(編集を始める)が開いているか確認してください'); });
  }

  // ---------- 表示補助 ----------
  function banner(msg, kind, extraHtml) {
    $('#banner').innerHTML = msg ? '<div class="msg ' + (kind || 'ok') + '"><span>' + esc(msg) + '</span>' + (extraHtml || '') + '<button type="button" class="small" data-act="closeBanner">閉じる</button></div>' : '';
  }
  function progress(t) { $('#progress').textContent = t || ''; }
  function updateState(text) {
    var s = $('#state');
    if (dirty) { s.textContent = '未保存の変更があります'; s.className = 'state dirty'; }
    else { s.textContent = text || '保存済み'; s.className = 'state'; }
  }
  function markDirty() {
    dirty = true; updateState();
    try { localStorage.setItem(LS, JSON.stringify({ t: Date.now(), data: D })); } catch (e) { /* 保存できなくても続行 */ }
  }
  function ask(msg, okLabel) {
    return new Promise(function (res) {
      var d = $('#dlg');
      d.innerHTML = '<form method="dialog"><p>' + esc(msg) + '</p><div class="row"><button value="no">やめる</button><button value="yes" class="danger">' + esc(okLabel) + '</button></div></form>';
      d.returnValue = '';
      d.onclose = function () { res(d.returnValue === 'yes'); };
      d.showModal();
    });
  }
  function tell(html) {
    var d = $('#dlg');
    d.innerHTML = '<form method="dialog">' + html + '<div class="row"><button value="ok" class="primary">閉じる</button></div></form>';
    d.onclose = null;
    d.showModal();
  }

  // ---------- 読み込み・保存 ----------
  function fill(d) {
    d.site = Object.assign({ title: 'YORU.OC ARCHIVE', intro: '', authorName: '', authorBio: '', xUrl: '', baseUrl: '', shareCharId: '', shareImage: '' }, d.site || {});
    d.site.cover = Object.assign({ use: true, image: '', button: 'ENTER', tagline: '', hot: null, hotSp: null, focusSp: null, zoomSp: 1, textPos: 'bottom', showButton: false }, d.site.cover || {});
    d.works = d.works || []; d.characters = d.characters || [];
    d.site.promptsIntro = d.site.promptsIntro || '';
    d.scenes = Array.isArray(d.scenes) ? d.scenes : [];
    d.scenes.forEach(function (sc) { sc.title = sc.title || ''; sc.summary = sc.summary || ''; sc.note = sc.note || ''; sc.status = sc.status === 'published' ? 'published' : 'draft'; sc.items = Array.isArray(sc.items) ? sc.items : []; sc.images = Array.isArray(sc.images) ? sc.images : []; sc.items.forEach(function (it) { it.label = it.label || ''; it.body = it.body || ''; it.note = it.note || ''; it.opt = it.opt === true; }); });
    d.works.forEach(function (w) { w.sections = w.sections || []; w.status = w.status || 'draft'; w.style = w.style === 'dust' ? 'dust' : 'constellation'; if (!w.layout || typeof w.layout !== 'object' || Array.isArray(w.layout)) delete w.layout; });
    d.characters.forEach(function (c) { c.secret = Object.assign({ use: false, bg: '', hot: null, bgSp: '', hotSp: null, focusSp: null, zoomSp: 1, drawer: '', hotFx: '', title: '', hint: 'twinkle', images: [] }, c.secret || {}); c.secret.images = c.secret.images || []; c.profile = c.profile || []; c.links = c.links || []; c.images = c.images || []; c.focus = c.focus || { x: 0.5, y: 0.25 }; c.status = c.status || 'draft';
      // 以前の「キャラプロンプト」は、1つ目の枠(見出し「全文」・公開)として引き継ぐ
      if (!Array.isArray(c.prompts)) c.prompts = String(c.prompt || '').trim() ? [{ label: '全文', body: String(c.prompt), pub: true }] : [];
      delete c.prompt;
      c.prompts.forEach(function (q) { q.label = q.label || ''; q.body = q.body || ''; q.pub = q.pub === true; });
      c.observed = c.observed || ''; c.icon = c.icon || '';
    });
    return d;
  }
  function load() {
    return api('/api/data').then(function (j) {
      D = fill(j.data); dirty = false; WHERE = j.where || '';
      selChar = D.characters[0] ? D.characters[0].id : ''; selWork = D.works[0] ? D.works[0].id : ''; selScene = D.scenes[0] ? D.scenes[0].id : '';
      updateState(); render();
      if (j.fresh) banner('このフォルダにはまだ保存データがありません(保存場所: ' + WHERE + ')。以前のデータがある場合は、別のフォルダを開いている可能性があります。古いフォルダの private フォルダをここへコピーするか、「バックアップ・公開」タブの「バックアップから復元」で戻してください。', 'warn');
      try {
        var raw = localStorage.getItem(LS);
        if (raw) {
          var o = JSON.parse(raw);
          if (o && o.data && JSON.stringify(fill(o.data)) !== JSON.stringify(D)) {
            lsOffer = o;
            banner('前回、保存されないまま閉じた内容が見つかりました(' + new Date(o.t).toLocaleString('ja-JP') + ')。', 'warn', '<button type="button" class="small" data-act="lsRestore">その内容を復元する</button><button type="button" class="small" data-act="lsDrop">破棄する</button>');
          } else localStorage.removeItem(LS);
        }
      } catch (e) { /* 無視 */ }
    }).catch(function (e) { banner(e.message, 'err'); updateState('接続できません'); });
  }
  function save() {
    if (working) return Promise.resolve(false);
    working = true; $('#b-save').disabled = true;
    return api('/api/data', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(D) }).then(function () {
      dirty = false; try { localStorage.removeItem(LS); } catch (e) { /* 無視 */ }
      updateState('保存しました(' + new Date().toLocaleTimeString('ja-JP') + ')'); banner('');
      return true;
    }, function (e) {
      banner('保存できませんでした: ' + e.message + '。入力した内容はこの画面に残っています。もう一度「保存する」を押してください。', 'err');
      return false;
    }).then(function (r) { working = false; $('#b-save').disabled = false; return r; });
  }

  // ---------- 画像の無害化(ブラウザ内で作り直し、生成情報を持ち越さない) ----------
  function readChunks(buf) {
    var dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    var tag = function (o) { return String.fromCharCode(buf[o], buf[o + 1], buf[o + 2], buf[o + 3]); };
    if (buf.length < 20 || tag(0) !== 'RIFF' || tag(8) !== 'WEBP' || dv.getUint32(4, true) + 8 !== buf.length) throw new Error('WebPの構造が正しくありません');
    var out = [], p = 12;
    while (p + 8 <= buf.length) { var len = dv.getUint32(p + 4, true); out.push(tag(p)); p += 8 + len + (len & 1); }
    return out;
  }
  // 書き出されたWebPから、画像データ以外の部品(色設定・EXIF・XMPなど)をすべて取り除く
  function keepImageChunksOnly(u8) {
    var dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    var tag = function (o) { return String.fromCharCode(u8[o], u8[o + 1], u8[o + 2], u8[o + 3]); };
    var KEEP = ['VP8X', 'ALPH', 'VP8 ', 'VP8L'], parts = [], p = 12, total = 12;
    while (p + 8 <= u8.length) {
      var id = tag(p), len = dv.getUint32(p + 4, true), end = p + 8 + len + (len & 1);
      if (KEEP.indexOf(id) >= 0) {
        var c = u8.slice(p, Math.min(end, u8.length));
        if (id === 'VP8X') c[8] = c[8] & ~(0x20 | 0x08 | 0x04); // 色設定・EXIF・XMPの印を消す
        parts.push(c); total += c.length;
      }
      p = end;
    }
    var out = new Uint8Array(total);
    out.set(u8.slice(0, 12), 0);
    new DataView(out.buffer).setUint32(4, total - 8, true);
    var o = 12; parts.forEach(function (c) { out.set(c, o); o += c.length; });
    return out;
  }
  function verifyBlob(blob, hasAlpha) {
    return blob.arrayBuffer().then(function (ab) {
      var kinds = readChunks(new Uint8Array(ab));
      kinds.forEach(function (k) { if (['VP8 ', 'VP8L', 'VP8X', 'ALPH'].indexOf(k) < 0) throw new Error('作り直した画像に余計なデータ(' + k + ')が残りました'); });
      return createImageBitmap(blob);
    }).then(function (bm) {
      var c = document.createElement('canvas'); c.width = bm.width; c.height = bm.height;
      var x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(bm, 0, 0);
      var d = x.getImageData(0, 0, c.width, c.height).data;
      for (var i = 3; i < d.length; i += 4) {
        if (hasAlpha ? d[i] % 17 !== 0 : d[i] !== 255) throw new Error('透明度の確認に失敗しました。この画像は追加しません');
      }
    });
  }
  function makeVariant(bmp, maxSide, q, mode) {
    var s = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
    var w = Math.max(1, Math.round(bmp.width * s)), h = Math.max(1, Math.round(bmp.height * s));
    var c = document.createElement('canvas'); c.width = w; c.height = h;
    var x = c.getContext('2d', { willReadFrequently: true });
    x.imageSmoothingQuality = 'high'; x.drawImage(bmp, 0, 0, w, h);
    var id = x.getImageData(0, 0, w, h), d = id.data, hasAlpha = false;
    for (var i = 0; i < d.length; i += 4) {
      // 透明度を16段階に丸める。透明度の最下位ビットに隠された情報はここで消える
      var a = Math.round(d[i + 3] / 17) * 17;
      if (a !== 255 && mode === 'fill') {
        var f = a / 255;
        d[i] = Math.round(d[i] * f + 11 * (1 - f)); d[i + 1] = Math.round(d[i + 1] * f + 13 * (1 - f)); d[i + 2] = Math.round(d[i + 2] * f + 23 * (1 - f));
        a = 255;
      }
      d[i + 3] = a; if (a !== 255) hasAlpha = true;
    }
    var t = document.createElement('canvas'); t.width = w; t.height = h;
    t.getContext('2d', hasAlpha ? {} : { alpha: false }).putImageData(id, 0, 0);
    return new Promise(function (res) { t.toBlob(res, 'image/webp', q); }).then(function (raw) {
      if (!raw || raw.type !== 'image/webp') throw new Error('このブラウザはWebPの書き出しに対応していません。ChromeかEdgeで開いてください');
      return raw.arrayBuffer();
    }).then(function (ab) {
      var blob = new Blob([keepImageChunksOnly(new Uint8Array(ab))], { type: 'image/webp' });
      return verifyBlob(blob, hasAlpha).then(function () { return { blob: blob, w: w, h: h, hasAlpha: hasAlpha }; });
    });
  }
  function processImage(file, mode) {
    return createImageBitmap(file).then(function (bmp) {
      return makeVariant(bmp, 2000, 0.9, mode).then(function (full) {
        return makeVariant(bmp, 1100, 0.82, mode).then(function (thumb) { return { full: full, thumb: thumb }; });
      });
    }, function () { throw new Error('画像として読み込めません'); });
  }
  function addImages(fileList) {
    var c = curChar(); if (!c) return;
    var room = 20 - c.images.length;
    if (room <= 0) { banner('画像は1キャラにつき20枚までです。', 'err'); return; }
    var files = Array.prototype.filter.call(fileList, function (f) { return /^image\//.test(f.type) || /\.(png|jpe?g|webp|gif|avif|bmp)$/i.test(f.name); });
    if (!files.length) { banner('画像ファイルが選ばれていません。', 'err'); return; }
    if (files.length > room) { banner('あと' + room + '枚まで追加できます。先頭の' + room + '枚だけ処理します。', 'warn'); files = files.slice(0, room); }
    var mode = $('#alphaMode') ? $('#alphaMode').value : 'keep';
    var ok = 0, ng = [], chain = Promise.resolve();
    files.forEach(function (f, i) {
      chain = chain.then(function () {
        progress((i + 1) + ' / ' + files.length + ' 枚目を処理中…(' + f.name + ')');
        return processImage(f, mode).then(function (r) {
          var id = rid(12);
          return api('/api/image?name=' + id + '-full.webp', { method: 'POST', body: r.full.blob })
            .then(function () { return api('/api/image?name=' + id + '-thumb.webp', { method: 'POST', body: r.thumb.blob }); })
            .then(function () { c.images.push({ id: id, w: r.full.w, h: r.full.h }); if (!c.cover) c.cover = id; ok++; markDirty(); });
        }).catch(function (e) { ng.push(f.name + ' … ' + e.message); });
      });
    });
    chain.then(function () {
      progress('');
      if (ng.length) banner(ok + '枚を追加しました。追加できなかった画像: ' + ng.join(' / '), 'err');
      else banner(ok + '枚を追加しました。「保存する」を押すと内容が残ります。', 'ok');
      render();
    });
  }

  function favChars() { return (D.characters || []).filter(function (c) { return c.icon && /^[a-f0-9]{8,32}$/.test(c.icon); }); }
  function addOg(file) {
    if (!file) return;
    progress('共有画像を処理中…(' + file.name + ')');
    createImageBitmap(file).then(function (bmp) {
      var W = 1200, H = 630, k = Math.max(W / bmp.width, H / bmp.height), sw = W / k, sh = H / k;
      var cv = document.createElement('canvas'); cv.width = W; cv.height = H;
      var x = cv.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(bmp, (bmp.width - sw) / 2, (bmp.height - sh) / 2, sw, sh, 0, 0, W, H);
      return createImageBitmap(cv);
    }, function () { throw new Error('画像として読み込めません'); })
      .then(function (b2) { return makeVariant(b2, 1200, 0.9, 'keep'); })
      .then(function (r) {
        var id = rid(12);
        return api('/api/image?name=' + id + '-og.webp', { method: 'POST', body: r.blob }).then(function () { D.site.shareImage = id; markDirty(); banner('共有画像を設定しました。公開サイトのURLが入っていると、「公開用に書き出す」で反映されます。', 'ok'); });
      }).catch(function (e) { banner('共有画像を設定できませんでした: ' + e.message, 'err'); })
      .then(function () { progress(''); render(); });
  }
  function addFav(file) {
    if (!file) return;
    progress('タブのアイコンを処理中…(' + file.name + ')');
    createImageBitmap(file).then(function (bmp) {
      var m = Math.min(bmp.width, bmp.height), cv = document.createElement('canvas'); cv.width = cv.height = 256;
      var x = cv.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(bmp, (bmp.width - m) / 2, (bmp.height - m) / 2, m, m, 0, 0, 256, 256);
      return createImageBitmap(cv);
    }, function () { throw new Error('画像として読み込めません'); })
      .then(function (b2) { return makeVariant(b2, 256, 0.92, 'keep'); })
      .then(function (r) {
        var id = rid(12);
        return api('/api/image?name=' + id + '-icon.webp', { method: 'POST', body: r.blob }).then(function () { D.site.icon = id; markDirty(); banner('タブのアイコンを設定しました。「公開用に書き出す」で、サイトに反映されます。', 'ok'); });
      }).catch(function (e) { banner('アイコンを設定できませんでした: ' + e.message, 'err'); })
      .then(function () { progress(''); render(); });
  }
  function addCover(file) {
    if (!file) return;
    progress('ホーム画像を処理中…(' + file.name + ')');
    createImageBitmap(file).then(function (bmp) { return makeVariant(bmp, 1920, 0.88, 'keep'); }, function () { throw new Error('画像として読み込めません'); })
      .then(function (r) {
        var id = rid(12);
        return api('/api/image?name=' + id + '-cover.webp', { method: 'POST', body: r.blob }).then(function () { D.site.cover.image = id; D.site.cover.hot = null; D.site.cover.hotSp = null; D.site.cover.focusSp = null; markDirty(); banner('ホーム画像を設定しました。「保存する」を押すと内容が残ります。', 'ok'); });
      }).catch(function (e) { banner('ホーム画像を追加できませんでした: ' + e.message, 'err'); })
      .then(function () { progress(''); render(); });
  }
  function addIcon(file) {
    var c = curChar(); if (!c || !file) return;
    progress('ミニアイコンを処理中…(' + file.name + ')');
    createImageBitmap(file).then(function (bmp) { return makeVariant(bmp, 320, 0.9, 'keep'); }, function () { throw new Error('画像として読み込めません'); })
      .then(function (r) {
        var id = rid(12);
        return api('/api/image?name=' + id + '-icon.webp', { method: 'POST', body: r.blob }).then(function () { c.icon = id; markDirty(); banner('ミニアイコンを設定しました。「保存する」を押すと内容が残ります。', 'ok'); });
      }).catch(function (e) { banner('ミニアイコンを追加できませんでした: ' + e.message, 'err'); })
      .then(function () { progress(''); render(); });
  }

  function addSecBg(file, sp) {
    var c = curChar(); if (!c || !file) return;
    progress('隠しページの背景を処理中…(' + file.name + ')');
    createImageBitmap(file).then(function (bmp) { return makeVariant(bmp, 1920, 0.88, 'keep'); }, function () { throw new Error('画像として読み込めません'); })
      .then(function (r) {
        var id = rid(12);
        return api('/api/image?name=' + id + '-cover.webp', { method: 'POST', body: r.blob }).then(function () { if (sp) { c.secret.bgSp = id; c.secret.hotSp = null; } else { c.secret.bg = id; c.secret.hot = null; } markDirty(); banner((sp ? 'スマホ用の' : 'PC用の') + '背景を設定しました。' + (c.secret.use ? '次に、押す場所を画像の上でクリックして決めてください。' : ''), 'ok'); });
      }).catch(function (e) { banner('背景を追加できませんでした: ' + e.message, 'err'); })
      .then(function () { progress(''); render(); });
  }
  function addSecImages(fileList) {
    var c = curChar(); if (!c) return;
    var room = 20 - c.secret.images.length;
    if (room <= 0) { banner('隠しページの画像は20枚までです。', 'err'); return; }
    var files = Array.prototype.filter.call(fileList, function (f) { return /^image\//.test(f.type) || /\.(png|jpe?g|webp|gif|avif|bmp)$/i.test(f.name); });
    if (!files.length) { banner('画像ファイルが選ばれていません。', 'err'); return; }
    if (files.length > room) { banner('あと' + room + '枚まで追加できます。先頭の' + room + '枚だけ処理します。', 'warn'); files = files.slice(0, room); }
    var mode = $('#alphaMode') ? $('#alphaMode').value : 'keep';
    var ok = 0, ng = [], chain = Promise.resolve();
    files.forEach(function (f, i) {
      chain = chain.then(function () {
        progress((i + 1) + ' / ' + files.length + ' 枚目を処理中…(' + f.name + ')');
        return processImage(f, mode).then(function (r) {
          var id = rid(12);
          return api('/api/image?name=' + id + '-full.webp', { method: 'POST', body: r.full.blob })
            .then(function () { return api('/api/image?name=' + id + '-thumb.webp', { method: 'POST', body: r.thumb.blob }); })
            .then(function () { c.secret.images.push({ id: id, w: r.full.w, h: r.full.h }); ok++; markDirty(); });
        }).catch(function (e) { ng.push(f.name + ' … ' + e.message); });
      });
    });
    chain.then(function () {
      progress('');
      if (ng.length) banner(ok + '枚を追加しました。追加できなかった画像: ' + ng.join(' / '), 'err');
      else banner(ok + '枚を追加しました。「保存する」を押すと内容が残ります。', 'ok');
      render();
    });
  }
  // スマホでの見せ方(絵のどこを画面の真ん中にするか+近づけ方)。枠が、スマホで見える範囲。
  function phoneViewHTML(o, hot, pickId, dk, rmAct) {
    var id = dk === 'cv' ? o.image : (o.bgSp || o.bg), fc = o.focusSp || hot, z = o.zoomSp || 1;
    var attr = dk === 'cv' ? 'data-cv="zoomSp"' : 'data-sc="zoomSp"';
    return '<label>スマホでの見せ方(任意)</label><p class="hint">絵のどこを、スマホの画面の真ん中にするか(画像をクリック)と、どれくらい近づけるかを決めます。枠が、スマホで見える範囲です。入口(押す場所)は、枠の中に入れてください。決めないと、中央(近づけたときは入口の場所)が真ん中に来ます。</p>' +
      '<div class="crop"><div class="cropimg" id="' + pickId + '"><img src="/img/' + id + '-cover.webp" alt="画像" style="max-height:420px"><div class="phbox" id="phbox" data-z="' + z + '" data-fx="' + (fc ? fc.x : 0.5) + '" data-fy="' + (fc ? fc.y : 0.5) + '"' + (hot ? ' data-hx="' + hot.x + '" data-hy="' + hot.y + '"' : '') + '></div></div>' +
      (o.focusSp ? '<div><button type="button" class="small" data-act="' + rmAct + '">位置を決め直す</button></div>' : '') + '</div>' +
      '<label for="sc-zoom">近づける(クローズアップ): <b id="zoomv">×' + Number(z).toFixed(1) + '</b></label><input type="range" id="sc-zoom" ' + attr + ' min="1" max="3" step="0.1" value="' + z + '" style="max-width:360px">' +
      '<p class="warnbox" id="ph-warn" style="display:none">いまの枠の外に「押す場所」があるため、スマホでは入口が画面の外に出て、見えません。枠の中に「押す場所」が入るように、位置か近づけ方を決め直してください。</p>';
  }
  function bgBlock(s, sp) {
    var id = sp ? s.bgSp : s.bg, hot = sp ? s.hotSp : s.hot, pick = sp ? 'sechotsp' : 'sechot', mk = sp ? 'sechotspmk' : 'sechotmk';
    var h = '<div class="secbg"><label>' + (sp ? 'スマホ用の背景(縦長・任意)' : 'PC用の背景(このキャラのページ全面の背景になります)') + '</label><div class="iconrow"><span class="iconprev" style="border-radius:3px;width:90px;height:160px">' + (id ? '<img src="/img/' + id + '-cover.webp" alt="">' : '未設定') + '</span>' +
      '<div><p class="hint" style="margin-top:0">' + (id ? '設定済みです。' : '未設定です。') + (sp ? '縦長 9:16(1080×1920くらい)がおすすめです。画面が縦長のとき(スマホ)は、この背景と、この背景の「押す場所」が使われます。未設定なら、スマホでもPC用の背景を使います。' : '横長でも縦長でも使えます。画面が横長のとき(PC)は、この背景と「押す場所」が使われます。') + '</p>' +
      '<input type="file" id="' + (sp ? 'secBgSpIn' : 'secBgIn') + '" accept="image/*"> ' + (id ? '<button type="button" class="small danger" data-act="' + (sp ? 'rmsecbgsp' : 'rmsecbg') + '">背景を外す</button>' : '') + '</div></div>';
    if (id && s.use) {
      h += '<label>押す場所(' + (sp ? 'スマホ用' : 'PC用') + ')</label><p class="hint">背景の画像をクリックして、押すと隠しページに進む場所を決めます。マウスを重ねると、ほのかに光って、星と虹がうっすら見えます。' + (hot ? '' : ' 未設定です。') + '</p>' +
        '<div class="crop"><div class="cropimg" id="' + pick + '"><img src="/img/' + id + '-cover.webp" alt="背景画像" style="max-height:420px"><span class="hotmk" id="' + mk + '" style="' + (hot ? 'left:' + hot.x * 100 + '%;top:' + hot.y * 100 + '%' : 'display:none') + '"></span></div>' +
        (hot ? '<div><button type="button" class="small" data-act="' + (sp ? 'rmsechotsp' : 'rmsechot') + '">押す場所を消す</button></div>' : '') + '</div>';
    }
    if (id && (sp || !s.bgSp)) h += phoneViewHTML(s, s.use ? hot : null, 'secfocus', 'sc', 'rmsecfocus');
    return h + '</div>';
  }
  // スマホで見える範囲の枠(画面の縦横比 390:844)。中心(fx, fy)に合わせ、絵の外にはみ出さないようにする。
  function placePhBox(f) {
    var b = $('#phbox'), im = b && b.parentNode.querySelector('img'); if (!b || !im) return;
    var go = function () {
      var iw = im.naturalWidth || im.clientWidth, ih = im.naturalHeight || im.clientHeight; if (!iw || !ih) return;
      var a = 390 / 844, zz = Math.max(1, Number(b.dataset.z) || 1), fw = Math.min(1, a * ih / iw) / zz, fh = Math.min(1, (iw / ih) / a) / zz;
      var fx = f ? f.x : Number(b.dataset.fx), fy = f ? f.y : Number(b.dataset.fy);
      var l = Math.min(1 - fw, Math.max(0, fx - fw / 2)), t = Math.min(1 - fh, Math.max(0, fy - fh / 2));
      b.style.width = fw * 100 + '%'; b.style.height = fh * 100 + '%'; b.style.left = l * 100 + '%'; b.style.top = t * 100 + '%';
      var pw = $('#ph-warn');
      if (pw) {
        var hx = b.dataset.hx, hy = b.dataset.hy, out = false;
        if (hx !== undefined) { hx = Number(hx); hy = Number(hy); out = hx < l - 0.002 || hx > l + fw + 0.002 || hy < t - 0.002 || hy > t + fh + 0.002; }
        pw.style.display = out ? '' : 'none';
      }
    };
    if (im.complete) go(); else im.addEventListener('load', go);
  }
  function secWarn() { placePhBox(null); }
  function secretHTML(c) {
    var s = c.secret;
    var h = '<h2>背景(任意)</h2><p class="hint">このキャラのページだけ、背景の絵を変えられます(隠しページを使わなくても使えます)。PCは全面の背景になります。</p>' +
      bgBlock(s, false) + bgBlock(s, true);
    if (s.bg || s.bgSp) {
      h += '<label for="sc-drawer">スマホで、最初にカードを閉じて、絵だけを見せる</label><select id="sc-drawer" data-sc="drawer" style="max-width:420px"><option value=""' + (!s.drawer ? ' selected' : '') + '>自動(隠しページの入口があるときだけ閉じる)</option><option value="closed"' + (s.drawer === 'closed' ? ' selected' : '') + '>いつも閉じる(「▼」を押すと開く)</option><option value="open"' + (s.drawer === 'open' ? ' selected' : '') + '>閉じない(最初から開いている)</option></select>';
    }
    h += '<h2>隠しページ(任意)</h2><p class="hint">このキャラのページだけに、見つけた人だけが開ける、専用のページを足せます。上の背景の、決めた場所を押すと、別のページ(画像のギャラリー)に進みます。戻る操作で元のページに戻れます。</p>' +
      '<div class="warnbox">隠しページは「見えない」だけで、画像は公開されています。ページのURLや画像のURLを知っている人には見えてしまいます。人に見せたくない画像は入れないでください。</div>' +
      '<label for="sc-use">隠しページ</label><select id="sc-use" data-sc="use" data-rerender="1" style="max-width:260px"><option value="0"' + (s.use ? '' : ' selected') + '>使わない</option><option value="1"' + (s.use ? ' selected' : '') + '>使う</option></select>';
    if (!s.use) return h;
    h += '<label for="sc-title">隠しページの見出し(任意)</label><input type="text" id="sc-title" data-sc="title" value="' + esc(s.title || '') + '" placeholder="例: SECRET GALLERY" style="max-width:360px">';
    if (!(s.bg || s.bgSp)) h += '<p class="hint">入口(押す場所)を作るには、上の「背景」を設定してください。</p>';
    else h += '<label for="sc-fx">入口の光り方</label><select id="sc-fx" data-sc="hotFx" style="max-width:360px"><option value=""' + (!s.hotFx ? ' selected' : '') + '>星と、虹の輪(いつもの)</option><option value="noring"' + (s.hotFx === 'noring' ? ' selected' : '') + '>星だけ(虹の輪なし)</option><option value="glow"' + (s.hotFx === 'glow' ? ' selected' : '') + '>ほのかな光だけ</option><option value="tap"' + (s.hotFx === 'tap' ? ' selected' : '') + '>ふだんは何も見えず、押した瞬間だけ、星と光が出る</option></select>' +
      '<label for="sc-hint">スマホでのヒント</label><select id="sc-hint" data-sc="hint" style="max-width:360px"><option value="twinkle"' + (s.hint === 'none' ? '' : ' selected') + '>押す場所が、ほのかにまたたく(見つけやすい)</option><option value="none"' + (s.hint === 'none' ? ' selected' : '') + '>何も出さない(触ったときだけ光る)</option></select>';
    h += '<label>隠しページの画像(' + s.images.length + ' / 20枚)</label><input type="file" id="secImgIn" accept="image/*" multiple> <span class="hint">元の画像は変更されません。生成情報はほかの画像と同じように取り除かれます。</span>' +
      '<div class="simgs">' + s.images.map(function (m, i) {
        return '<div class="tile"><img src="/img/' + m.id + '-thumb.webp" alt="隠し画像' + (i + 1) + '"><div class="t"><span>' + (i + 1) + ' 枚目</span></div><div class="b">' +
          '<button type="button" class="small" data-act="mv" data-list="simgs" data-i="' + i + '" data-d="-1"' + (i === 0 ? ' disabled' : '') + '>← 前へ</button>' +
          '<button type="button" class="small" data-act="mv" data-list="simgs" data-i="' + i + '" data-d="1"' + (i === s.images.length - 1 ? ' disabled' : '') + '>次へ →</button>' +
          '<button type="button" class="small danger" data-act="rm" data-list="simgs" data-i="' + i + '">取り外す</button></div></div>';
      }).join('') + '</div>';
    return h;
  }

  // ---------- 画面 ----------
  var lastTab = '';
  function render() {
    var keepY = window.scrollY, oldLp = $('.listpane'), keepLp = oldLp ? oldLp.scrollTop : 0, same = lastTab === tab; lastTab = tab;
    Array.prototype.forEach.call(document.querySelectorAll('#tabs button'), function (b) { if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    if (!D) return;
    main.innerHTML = tab === 'site' ? siteHTML() : tab === 'works' ? worksHTML() : tab === 'scenes' ? scenesHTML() : tab === 'chars' ? charsHTML() : backupHTML();
    if (tab === 'chars') { updateCrop(); secWarn(); } else if (tab === 'site') placePhBox(null);
    if (same) { var nlp = $('.listpane'); if (nlp) nlp.scrollTop = keepLp; window.scrollTo(0, keepY); }
  }
  function siteHTML() {
    var s = D.site;
    var opts = '<option value="">自動(最初のキャラ)</option>' + D.characters.map(function (c) { return '<option value="' + esc(c.id) + '"' + (s.shareCharId === c.id ? ' selected' : '') + '>' + esc(c.name || '(名前未入力)') + '</option>'; }).join('');
    var cv = s.cover;
    var coverHTML = '<h2>ホーム画面(最初に来た人にだけ出る表紙)</h2>' +
      '<label for="s-cvuse">ホーム画面</label><select id="s-cvuse" data-cv="use" data-rerender="1"><option value="1"' + (cv.use ? ' selected' : '') + '>使う</option><option value="0"' + (cv.use ? '' : ' selected') + '>使わない</option></select>' +
      '<p class="hint">サイトを開いた最初の1回だけ表示されます。ボタンを押すと星図に進み、そのあとキャラのページや星図に戻っても、もう出ません(タブを閉じると、次に開いたときにまた1回出ます)。キャラのURLを直接開いた人には出ません。</p>' +
      '<label for="s-cvbtn">ボタン/入口の文字</label><input type="text" id="s-cvbtn" data-cv="button" value="' + esc(cv.button) + '" style="max-width:300px">' +
      '<label for="s-cvtag">ひとこと(任意・タイトルの下に出ます)</label><input type="text" id="s-cvtag" data-cv="tagline" value="' + esc(cv.tagline) + '">' +
      '<label for="s-cvbs">画面下のボタン(入口の位置を決めたとき)</label><select id="s-cvbs" data-cv="showButton" data-rerender="1"><option value="0"' + (cv.showButton !== true ? ' selected' : '') + '>出さない(入口の近くに文字だけ浮かべる)</option><option value="1"' + (cv.showButton === true ? ' selected' : '') + '>下にもボタンを出す</option></select>' +
      '<label>タブのアイコン(任意・ブラウザのタブや、ブックマークに出る小さな絵)</label><div class="iconrow"><span class="iconprev" style="border-radius:6px;width:64px;height:64px">' + (D.site.icon ? '<img src="/img/' + D.site.icon + '-icon.webp" alt="タブのアイコン">' : '') + '</span>' +
      '<div><p class="hint" style="margin-top:0">' + (D.site.icon ? '設定済みです。' : '未設定です(ブラウザの標準の地球のマークになります)。') + '正方形の中央が使われます。小さく表示されるので、顔や、はっきりした形の絵がおすすめです。</p>' +
      '<input type="file" id="favIn" accept="image/*"> ' + (D.site.icon ? '<button type="button" class="small danger" data-act="rmfav">アイコンを外す</button>' : '') +
      (favChars().length ? '<div style="margin-top:6px"><label for="favChar" style="display:inline">キャラのミニアイコンから選ぶ: </label><select id="favChar"><option value="">選ぶ</option>' + favChars().map(function (c) { return '<option value="' + c.icon + '"' + (D.site.icon === c.icon ? ' selected' : '') + '>' + esc(c.name || '(名前なし)') + '</option>'; }).join('') + '</select></div>' : '') + '</div></div>' +
      '<label>ホーム画像(任意)</label><div class="iconrow"><span class="iconprev" style="border-radius:3px;width:90px;height:160px">' + (cv.image ? '<img src="/img/' + cv.image + '-cover.webp" alt="ホーム画像">' : '<span class="ph0"></span>') + '</span>' +
      '<div><p class="hint" style="margin-top:0">' + (cv.image ? '設定済みです。' : '未設定です(夜空にタイトルとボタンだけの表紙になります)。') + '縦長 9:16(1080×1920くらい)がおすすめです。背景が透明なPNGなら、夜空が後ろに見えます。大事な部分は中央に、下の4分の1は文字とボタンが載るので空けてください。</p>' +
      '<input type="file" id="coverIn" accept="image/*"> ' + (cv.image ? '<button type="button" class="small danger" data-act="rmcover">画像を外す</button>' : '') + '</div></div>' +
      (cv.image ? '<label>入口の位置(任意)</label><p class="hint">画像の中の「ここを押すと入れる場所」を、画像をクリックして決めます(例: 抱えている球体の銀河の真ん中)。そこが小さくやさしく光って、押すと星図に進みます。' + (cv.hot ? '' : ' 未設定です。') + '</p>' +
        '<div class="crop"><div class="cropimg" id="hotpick"><img src="/img/' + cv.image + '-cover.webp" alt="ホーム画像" style="max-height:420px"><span class="hotmk" id="hotmk" style="' + (cv.hot ? 'left:' + cv.hot.x * 100 + '%;top:' + cv.hot.y * 100 + '%' : 'display:none') + '"></span></div>' +
        (cv.hot ? '<div><button type="button" class="small" data-act="rmhot">入口の位置を消す</button></div>' : '') + '</div>' +
        '<label>スマホ用の入口の位置(任意)</label><p class="hint">スマホで、入口を別の場所にしたいときだけ決めます。決めないと、上の入口の位置を使います。' + (cv.hotSp ? '' : ' 未設定です。') + '</p>' +
        '<div class="crop"><div class="cropimg" id="cvhotsp"><img src="/img/' + cv.image + '-cover.webp" alt="ホーム画像" style="max-height:420px"><span class="hotmk" id="cvhotspmk" style="' + (cv.hotSp ? 'left:' + cv.hotSp.x * 100 + '%;top:' + cv.hotSp.y * 100 + '%' : 'display:none') + '"></span></div>' +
        (cv.hotSp ? '<div><button type="button" class="small" data-act="rmcvhotsp">スマホ用の入口の位置を消す</button></div>' : '') + '</div>' +
        phoneViewHTML(cv, cv.hotSp || cv.hot, 'cvfocus', 'cv', 'rmcvfocus') +
        '<label for="s-cvtp">スマホでの、タイトル・ひとこと・ボタンの位置</label><select id="s-cvtp" data-cv="textPos" style="max-width:320px"><option value="bottom"' + (cv.textPos === 'bottom' || !cv.textPos ? ' selected' : '') + '>下(いつもの位置)</option><option value="middle"' + (cv.textPos === 'middle' ? ' selected' : '') + '>真ん中</option><option value="top"' + (cv.textPos === 'top' ? ' selected' : '') + '>上</option></select>' : '');
    return '<div class="editpane">' + coverHTML + '<h2>サイト全体</h2>' +
      '<label for="s-title">サイト名</label><input type="text" id="s-title" data-s="title" value="' + esc(s.title) + '">' +
      '<label for="s-intro">短い紹介文(トップに表示)</label>' + ta('id="s-intro" data-s="intro"', s.intro, 3) +
      '<label for="s-pi">シーンプロンプトのページの説明(任意・空欄なら標準の文)</label>' + ta('id="s-pi" data-s="promptsIntro"', s.promptsIntro, 2) +
      '<h2>作者</h2><label for="s-an">作者名</label><input type="text" id="s-an" data-s="authorName" value="' + esc(s.authorName) + '">' +
      '<label for="s-ab">作者紹介</label>' + ta('id="s-ab" data-s="authorBio"', s.authorBio, 3) +
      '<label for="s-x">Xのリンク(https://x.com/ユーザー名)</label><input type="url" id="s-x" data-s="xUrl" value="' + esc(s.xUrl) + '">' +
      '<h2>Xで共有したときの表示</h2>' +
      '<label for="s-base">公開サイトのURL(例: https://ユーザー名.github.io/リポジトリ名/)</label><input type="url" id="s-base" data-s="baseUrl" value="' + esc(s.baseUrl) + '">' +
      '<p class="hint">GitHub Pagesの公開URLを入れると、XにURLを貼ったときに画像と説明が付きます。空欄でも公開はできます。</p>' +
      '<label for="s-share">サイト共通の共有画像に使うキャラ(表紙画像が使われます)</label><select id="s-share" data-s="shareCharId">' + opts + '</select>' +
      '<label>共有画像をアップロードする(任意・これを使うと、上のキャラの設定より優先されます)</label>' +
      '<div class="iconrow"><span class="iconprev" style="border-radius:4px;width:190px;height:100px">' + (s.shareImage ? '<img src="/img/' + s.shareImage + '-og.webp" alt="共有画像" style="width:100%;height:100%;object-fit:cover">' : '') + '</span>' +
      '<div><p class="hint" style="margin-top:0">' + (s.shareImage ? 'アップロードした画像を使っています。' : '未設定です(上のキャラの画像を使います)。') + '横長(1200×630が目安)の画像がおすすめです。違う形の画像は、中央が使われます。元の画像は変更されず、生成情報は取り除かれます。</p>' +
      '<input type="file" id="ogIn" accept="image/*"> ' + (s.shareImage ? '<button type="button" class="small danger" data-act="rmog">アップロードした画像を外す</button>' : '') + '</div></div></div>';
  }
  function statusSel(attr, v, what) {
    return '<label>公開の状態</label><select ' + attr + ' data-rerender="1"><option value="draft"' + (v !== 'published' ? ' selected' : '') + '>下書き(公開されません)</option><option value="published"' + (v === 'published' ? ' selected' : '') + '>公開する</option></select>' +
      (v !== 'published' ? '<p class="hint">この' + what + 'は「公開用に書き出す」に含まれません。プレビューでは確認できます。</p>' : '');
  }
  // nb: 同じグループ内の前後(全体の番号)と、グループ内の順番。作品の一覧など、グループのない一覧では省略
  function listItem(kind, i, arr, sel, inner, nb) {
    nb = nb || { p: i > 0 ? i - 1 : -1, n: i < arr.length - 1 ? i + 1 : -1, no: i + 1 };
    return '<div class="item' + (sel ? ' sel' : '') + '" data-kind="' + kind + '" data-i="' + i + '"><span class="grip" data-kind="' + kind + '" data-i="' + i + '" title="つかんで上下に動かすと、順番を変えられます" aria-hidden="true">⠿<small>' + nb.no + '</small></span><button type="button" class="pick" data-act="pick" data-list="' + kind + '" data-i="' + i + '">' + inner + '</button>' +
      '<div class="mv"><button type="button" class="small" data-act="mv" data-list="' + kind + '" data-i="' + i + '" data-j="' + nb.p + '" aria-label="上へ"' + (nb.p < 0 ? ' disabled' : '') + '>↑</button>' +
      '<button type="button" class="small" data-act="mv" data-list="' + kind + '" data-i="' + i + '" data-j="' + nb.n + '" aria-label="下へ"' + (nb.n < 0 ? ' disabled' : '') + '>↓</button></div></div>';
  }
  function pill(st) { return '<span class="pill ' + (st === 'published' ? 'pub">公開' : 'drf">下書き') + '</span>'; }
  function worksHTML() {
    var w = curWork();
    var list = D.works.map(function (x, i) { return listItem('works', i, D.works, x.id === selWork, '<span><span class="nm">' + esc(x.name || '(名前未入力)') + pill(x.status) + '</span></span>'); }).join('');
    var edit = !w ? '<div class="editpane"><p class="hint">左の「作品を追加」から始めます。</p></div>' :
      '<div class="editpane">' + statusSel('data-w="status"', w.status, '作品') +
      '<label for="w-name">作品名</label><input type="text" id="w-name" data-w="name" value="' + esc(w.name) + '">' +
      '<label for="w-en">英字表記(任意)</label><input type="text" id="w-en" data-w="en" value="' + esc(w.en || '') + '">' +
      '<label for="w-style">星図での見え方</label><select id="w-style" data-w="style"><option value="constellation"' + (w.style !== 'dust' ? ' selected' : '') + '>星座にする(星を線でつなぐ)</option><option value="dust"' + (w.style === 'dust' ? ' selected' : '') + '>星屑にする(線なしでちらばらせる)</option></select>' +
      '<p class="hint">人数の多い作品や、一人ひとりが別々のお話の作品は「星屑」が向いています。</p>' +
      starsHTML(w) +
      '<label for="w-bl">一覧に出る短い紹介</label><input type="text" id="w-bl" data-w="blurb" value="' + esc(w.blurb || '') + '">' +
      '<h2>世界観の紹介(見出しと本文を自由に追加)</h2>' +
      w.sections.map(function (s, i) {
        return '<div class="prow"><input type="text" data-sec="' + i + ':h" value="' + esc(s.h) + '" placeholder="見出し(例: 世界観)" aria-label="見出し">' + ta('data-sec="' + i + ':b" aria-label="本文"', s.b, 3) +
          '<div class="btns"><button type="button" class="small" data-act="mv" data-list="secs" data-i="' + i + '" data-d="-1">↑</button><button type="button" class="small" data-act="mv" data-list="secs" data-i="' + i + '" data-d="1">↓</button><button type="button" class="small danger" data-act="rm" data-list="secs" data-i="' + i + '">削除</button></div></div>';
      }).join('') + '<button type="button" data-act="add" data-list="secs">見出しと本文を追加</button>' +
      '<h2>プロンプトの一括切り替え</h2><p class="hint">この作品に入っているキャラ全員の、プロンプトの公開/非公開をまとめて切り替えます。本文が空の枠は変わりません。</p>' + bulkHTML(workChars(w), 'この作品のキャラ全員') +
      '<div class="dangerzone"><button type="button" class="danger" data-act="rm" data-list="works" data-i="' + D.works.indexOf(w) + '">この作品を削除</button></div></div>';
    return '<div class="cols"><div class="listpane"><div class="head"><b>作品</b><button type="button" class="primary small" data-act="add" data-list="works">作品を追加</button></div>' + list + '</div>' + edit + '</div>';
  }
  // ---------- シーンプロンプト(配布ページ) ----------
  function addSceneImages(fileList) {
    var sc = curScene(); if (!sc) return;
    var room = 12 - sc.images.length;
    if (room <= 0) { banner('見本画像は1シーンにつき12枚までです。', 'err'); return; }
    var files = Array.prototype.filter.call(fileList, function (f) { return /^image\//.test(f.type) || /\.(png|jpe?g|webp|gif|avif|bmp)$/i.test(f.name); });
    if (!files.length) { banner('画像ファイルが選ばれていません。', 'err'); return; }
    if (files.length > room) { banner('あと' + room + '枚まで追加できます。先頭の' + room + '枚だけ処理します。', 'warn'); files = files.slice(0, room); }
    var ok = 0, ng = [], chain = Promise.resolve();
    files.forEach(function (f, i) {
      chain = chain.then(function () {
        progress((i + 1) + ' / ' + files.length + ' 枚目を処理中…(' + f.name + ')');
        return processImage(f, 'keep').then(function (r) {
          var id = rid(12);
          return api('/api/image?name=' + id + '-full.webp', { method: 'POST', body: r.full.blob })
            .then(function () { return api('/api/image?name=' + id + '-thumb.webp', { method: 'POST', body: r.thumb.blob }); })
            .then(function () { sc.images.push({ id: id, w: r.full.w, h: r.full.h }); ok++; markDirty(); });
        }).catch(function (e) { ng.push(f.name + ' … ' + e.message); });
      });
    });
    chain.then(function () {
      progress('');
      if (ng.length) banner(ok + '枚を追加しました。追加できなかった画像: ' + ng.join(' / '), 'err');
      else banner(ok + '枚を追加しました。「保存する」を押すと内容が残ります。', 'ok');
      render();
    });
  }
  var SCENE_PRESETS = ['ベースの下に追加する欄', 'キャラ1(容姿+服装+表情)', 'キャラ2(容姿+服装+表情)', 'キャラ3(容姿+服装+表情)'];
  function scenesHTML() {
    var sc = curScene();
    var list = D.scenes.map(function (x, i) { return listItem('scenes', i, D.scenes, x.id === selScene, '<span style="min-width:0"><span class="nm">' + esc(x.title || '(タイトル未入力)') + pill(x.status) + '</span><span class="sub">' + x.items.length + ' 項目' + (x.images.length ? ' ・ 画像' + x.images.length : '') + '</span></span>'); }).join('');
    var edit = !sc ? '<div class="editpane"><p class="hint">左の「シーンを追加」から始めます。シーンごとに、プロンプトを項目として入れておけます。</p></div>' :
      '<div class="editpane">' + statusSel('data-sn="status"', sc.status, 'シーン') +
      '<label for="sn-title">シーンのタイトル</label><input type="text" id="sn-title" data-sn="title" value="' + esc(sc.title) + '">' +
      '<label for="sn-sum">一覧に出る短い説明(任意)</label><input type="text" id="sn-sum" data-sn="summary" value="' + esc(sc.summary) + '">' +
      '<label for="sn-note">使い方のメモ(任意・ページの上に出ます)</label>' + ta('id="sn-note" data-sn="note"', sc.note, 3) +
      '<h2>見本画像(任意・12枚まで)</h2><input type="file" id="scImgIn" accept="image/*" multiple> <span class="hint">元の画像は変更されません。生成情報(プロンプトなど)は、ほかの画像と同じように取り除いて公開されます。1枚目が、一覧の小さな絵になります。</span>' +
      '<div class="simgs">' + sc.images.map(function (m, i) {
        return '<div class="tile"><img src="/img/' + m.id + '-thumb.webp" alt="見本画像' + (i + 1) + '"><div class="t"><span>' + (i + 1) + ' 枚目' + (i === 0 ? '(一覧の絵)' : '') + '</span></div><div class="b">' +
          '<button type="button" class="small" data-act="mv" data-list="scimgs" data-i="' + i + '" data-d="-1"' + (i === 0 ? ' disabled' : '') + '>← 前へ</button>' +
          '<button type="button" class="small" data-act="mv" data-list="scimgs" data-i="' + i + '" data-d="1"' + (i === sc.images.length - 1 ? ' disabled' : '') + '>次へ →</button>' +
          '<button type="button" class="small danger" data-act="rm" data-list="scimgs" data-i="' + i + '">取り外す</button></div></div>';
      }).join('') + '</div>' +
      '<h2>項目(プロンプトを自由に増やせます)</h2><div class="warnbox">公開にしたシーンの項目は、誰でも読めてコピーできます。本文が空の項目は公開ページに出ません。「オプション」にした項目には、公開ページで「オプション」の印が付きます。</div>' +
      sc.items.map(function (q, i) {
        return '<div class="prow pm' + (q.opt ? ' pubon' : '') + '"><div><input type="text" data-si="' + i + ':label" value="' + esc(q.label) + '" placeholder="見出し(例: ベースの下に追加する欄 / キャラ1 / 夜バージョン)" aria-label="見出し">' +
          '<select data-si="' + i + ':opt" data-rerender="1" aria-label="種類" style="margin-top:6px"><option value="0"' + (q.opt ? '' : ' selected') + '>ふつうの項目</option><option value="1"' + (q.opt ? ' selected' : '') + '>オプション</option></select>' +
          '<input type="text" data-si="' + i + ':note" value="' + esc(q.note) + '" placeholder="ひとこと(任意。例: 追加欄の一番下に入れてね)" aria-label="ひとこと" style="margin-top:6px"></div>' +
          ta('data-si="' + i + ':body" aria-label="本文"', q.body, 5, 'mono') +
          '<div class="btns"><button type="button" class="small" data-act="mv" data-list="sitems" data-i="' + i + '" data-d="-1">↑</button><button type="button" class="small" data-act="mv" data-list="sitems" data-i="' + i + '" data-d="1">↓</button><button type="button" class="small" data-act="dupitem" data-i="' + i + '">複製</button><button type="button" class="small danger" data-act="rm" data-list="sitems" data-i="' + i + '">削除</button></div></div>';
      }).join('') + '<div class="addrow"><button type="button" data-act="add" data-list="sitems">項目を追加</button><button type="button" class="small" data-act="addopt">+ オプション</button>' +
      SCENE_PRESETS.map(function (n) { return '<button type="button" class="small" data-act="addsitem" data-n="' + esc(n) + '">+ ' + esc(n) + '</button>'; }).join('') + '</div>' +
      '<div class="dangerzone"><button type="button" class="danger" data-act="rm" data-list="scenes" data-i="' + D.scenes.indexOf(sc) + '">このシーンを削除</button></div></div>';
    return '<div class="cols"><div class="listpane"><div class="head"><b>シーン</b><button type="button" class="primary small" data-act="add" data-list="scenes">シーンを追加</button></div>' + list + '</div>' + edit + '</div>';
  }
  // ---------- 一覧のドラッグ&ドロップ並べ替え ----------
  var rdrag = null;
  document.addEventListener('pointerdown', function (e) {
    var g = e.target.closest && e.target.closest('.grip'); if (!g) return;
    var lp = g.closest('.listpane'); if (!lp) return;
    var box = g.closest('.lgroup') || lp, items = Array.prototype.slice.call(box.querySelectorAll('.item')), from = items.indexOf(g.closest('.item'));
    rdrag = { kind: g.dataset.kind, items: items, from: from, to: from, lp: lp };
    try { g.setPointerCapture(e.pointerId); } catch (x) { /* 無視 */ }
    g.closest('.item').classList.add('dragging'); e.preventDefault();
  });
  function dragMove(e) {
    if (!rdrag) return;
    var items = rdrag.items, to = rdrag.from;
    items.forEach(function (it) { it.classList.remove('dropbefore', 'dropafter'); });
    for (var k = 0; k < items.length; k++) { var r = items[k].getBoundingClientRect(); if (e.clientY >= r.top && e.clientY < r.bottom) { to = k; break; } if (k === items.length - 1 && e.clientY >= r.bottom) to = k; if (k === 0 && e.clientY < r.top) { to = 0; break; } }
    rdrag.to = to;
    if (to !== rdrag.from) items[to].classList.add(to > rdrag.from ? 'dropafter' : 'dropbefore');
    var lr = rdrag.lp.getBoundingClientRect();
    if (e.clientY < lr.top + 40) rdrag.lp.scrollTop -= 14; else if (e.clientY > lr.bottom - 40) rdrag.lp.scrollTop += 14;
    if (e.clientY < 50) window.scrollBy(0, -12); else if (e.clientY > window.innerHeight - 50) window.scrollBy(0, 12);
  }
  document.addEventListener('pointermove', dragMove);
  function dragEnd(e) {
    if (!rdrag) return;
    var d = rdrag; rdrag = null;
    d.items.forEach(function (it) { it.classList.remove('dragging', 'dropbefore', 'dropafter'); });
    if (e && e.type === 'pointercancel') return;
    if (d.to !== d.from) {
      var arr = arrOf(d.kind), A = Number(d.items[d.from].dataset.i), B = Number(d.items[d.to].dataset.i);
      if (arr) { var x = arr.splice(A, 1)[0]; arr.splice(B, 0, x); markDirty(); render(); }
    }
  }
  document.addEventListener('pointerup', dragEnd); document.addEventListener('pointercancel', dragEnd);

  // ---------- 星の並び(手動) ----------
  var SB_R = 0.42, selDot = '';
  function r3(v) { return Math.round(v * 1000) / 1000; }
  function slotPos(i, n) { var a = -Math.PI / 2 + i * 2 * Math.PI / Math.max(1, n); return n === 1 ? [0.5, 0.5] : [r3(0.5 + Math.cos(a) * 0.3), r3(0.5 + Math.sin(a) * 0.3)]; }
  // 公開サイトが星図に出すキャラ(公開中のキャラ)だけが対象
  function workChars(w) { return D.characters.filter(function (c) { return c.workId === w.id; }); }
  function starChars(w) { return workChars(w).filter(function (c) { return c.status === 'published'; }); }
  function sitePages() {
    var pw = D.works.filter(function (w) { return w.status === 'published'; }), ids = {}, out = [];
    pw.forEach(function (w) { ids[w.id] = 1; var cs = D.characters.filter(function (c) { return c.status === 'published' && c.workId === w.id; }); if (cs.length) out.push({ id: w.id, style: w.style === 'dust' ? 'dust' : 'constellation', chars: cs }); });
    var none = D.characters.filter(function (c) { return c.status === 'published' && !ids[c.workId]; });
    if (none.length) out.push({ id: '_none', style: 'dust', chars: none });
    return out;
  }
  // 自動のときの星の位置(公開サイトと同じ計算)。作品が下書きなどで星図に出ないときは null
  function autoPos(w) {
    if (!window.YoruStars) return null;
    var P = sitePages(), pi = -1; P.forEach(function (x, k) { if (x.id === w.id) pi = k; }); if (pi < 0) return null;
    var r = window.YoruStars.auto(P, pi);
    return { pts: r.c.map(function (q) { return [r3(q[0] / 800), r3(q[1] / 800)]; }), lab: r.lab[1] / 800 };
  }
  function syncLayout(w) {
    if (!w.layout) return;
    var cs = starChars(w), ap = autoPos(w), keep = {};
    cs.forEach(function (c, i) { var p = w.layout[c.id]; keep[c.id] = (Array.isArray(p) && isFinite(p[0]) && isFinite(p[1])) ? p : (ap && ap.pts[i]) || slotPos(i, cs.length); });
    w.layout = keep;
  }
  function starsHTML(w) {
    var cs = starChars(w), h = '<h2>星図での星の並び</h2>';
    if (!cs.length) return h + '<p class="hint">この作品に「公開」のキャラがいると、ここで星の位置を決められます(星図に出るのは公開中のキャラだけです)。</p>';
    var ap = autoPos(w), manual = !!w.layout; if (manual) syncLayout(w);
    var lab = manual || !ap ? (w.style === 'dust' && cs.length > 5 ? 0.115 : 0.1875) : ap.lab / 1;
    var pos = function (c, i) { return manual ? w.layout[c.id] : (ap && ap.pts[i]) || slotPos(i, cs.length); };
    return h + (manual
      ? '<p class="hint">星をドラッグして動かせます。<b>星をクリックして、もう1つの星をクリックすると、2つの星の場所を入れ替えられます</b>(別の星の上にドラッグして落としても入れ替わります)。点線の円の外には出せません。作品名は上のほうに出るので、「作品名」の印を避けると見やすくなります。' + (w.style === 'dust' ? '' : ' 線は近い星どうしが自動でつながります。') + '</p>'
      : '<p class="hint">いまの並び(自動)です。好きな場所に動かしたり、キャラどうしの場所を入れ替えたいときは「手動で並べる」を押してください(いまの並びがそのまま出発点になります。あとから「自動に戻す」で戻せます)。</p>') +
      '<div class="starboard' + (manual ? '' : ' ro') + '" id="starboard" data-w="' + esc(w.id) + '"><span class="sblab" style="top:' + lab * 100 + '%">作品名</span>' +
      cs.map(function (c, i) {
        var p = pos(c, i);
        return '<span class="sdot' + (selDot === c.id ? ' pickd' : '') + '" data-id="' + esc(c.id) + '"' + (manual ? ' tabindex="0" role="slider"' : '') + ' aria-label="' + esc(c.name || '名前なし') + 'の星" style="left:' + p[0] * 100 + '%;top:' + p[1] * 100 + '%"><i></i><b>' + esc(c.name || '(名前なし)') + '</b></span>';
      }).join('') + '</div>' +
      (manual ? '<div class="addrow"><button type="button" class="small" data-act="stars-reset">自動の並びに戻して出発点にする</button><button type="button" class="small" data-act="stars-circle">円形に並べなおす</button><button type="button" class="small danger" data-act="stars-auto">自動に戻す</button></div>'
        : '<div class="addrow"><button type="button" data-act="stars-manual">手動で並べる</button></div>') +
      (workChars(w).length > cs.length ? '<p class="hint">下書きのキャラ ' + (workChars(w).length - cs.length) + ' 人は、公開するまで星図に出ないので、ここにも出ません。</p>' : '');
  }
  var sdrag = null;
  document.addEventListener('pointerdown', function (e) {
    var d = e.target.closest && e.target.closest('.sdot'); if (!d || d.parentNode.classList.contains('ro')) return;
    var w = curWork(); if (!w || !w.layout) return;
    sdrag = { el: d, bd: d.parentNode, sx: e.clientX, sy: e.clientY, moved: false, start: w.layout[d.dataset.id].slice() }; try { d.setPointerCapture(e.pointerId); } catch (x) { /* 無視 */ }
    e.preventDefault();
  });
  function stonePoint(e) {
    if (!sdrag) return;
    if (!sdrag.moved && Math.hypot(e.clientX - sdrag.sx, e.clientY - sdrag.sy) < 5) return;
    sdrag.moved = true;
    var w = curWork(); if (!w || !w.layout) return;
    var r = sdrag.bd.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    var dx = x - 0.5, dy = y - 0.5, dd = Math.hypot(dx, dy); if (dd > SB_R) { dx *= SB_R / dd; dy *= SB_R / dd; }
    x = r3(0.5 + dx); y = r3(0.5 + dy);
    w.layout[sdrag.el.dataset.id] = [x, y]; sdrag.el.style.left = x * 100 + '%'; sdrag.el.style.top = y * 100 + '%'; markDirty();
  }
  function swapStars(w, a, b, aPos, bPos) { w.layout[a] = bPos.slice(); w.layout[b] = aPos.slice(); selDot = ''; markDirty(); render(); }
  function stonesEnd() {
    if (!sdrag) return;
    var d = sdrag; sdrag = null; var w = curWork(); if (!w || !w.layout) return; var id = d.el.dataset.id;
    if (!d.moved) {
      if (selDot && selDot !== id && w.layout[selDot]) swapStars(w, selDot, id, w.layout[selDot], w.layout[id]);
      else { selDot = selDot === id ? '' : id; render(); }
      return;
    }
    var me = w.layout[id], best = null;
    Object.keys(w.layout).forEach(function (k) { if (k === id) return; var dd = Math.hypot(w.layout[k][0] - me[0], w.layout[k][1] - me[1]); if (dd < 0.06 && (!best || dd < best[0])) best = [dd, k]; });
    if (best) swapStars(w, id, best[1], d.start, w.layout[best[1]]); else { selDot = ''; render(); }
  }
  document.addEventListener('pointermove', function (e) { if (sdrag) stonePoint(e); });
  document.addEventListener('pointerup', stonesEnd); document.addEventListener('pointercancel', function () { sdrag = null; });
  document.addEventListener('keydown', function (e) {
    var d = e.target.closest && e.target.closest('.sdot'); if (!d || e.key.indexOf('Arrow') !== 0 || d.parentNode.classList.contains('ro')) return;
    var w = curWork(); if (!w || !w.layout) return; e.preventDefault();
    var p = w.layout[d.dataset.id], st = 0.02, nx = p[0] + (e.key === 'ArrowRight' ? st : e.key === 'ArrowLeft' ? -st : 0), ny = p[1] + (e.key === 'ArrowDown' ? st : e.key === 'ArrowUp' ? -st : 0);
    var dx = nx - 0.5, dy = ny - 0.5, dd = Math.hypot(dx, dy); if (dd > SB_R) { dx *= SB_R / dd; dy *= SB_R / dd; }
    w.layout[d.dataset.id] = [r3(0.5 + dx), r3(0.5 + dy)];
    d.style.left = w.layout[d.dataset.id][0] * 100 + '%'; d.style.top = w.layout[d.dataset.id][1] * 100 + '%'; markDirty();
  });

  // ---------- プロンプトの一括公開/非公開 ----------
  function promptCount(cs) {
    var n = 0, chars = 0, pub = 0, draftChars = 0;
    cs.forEach(function (c) { var k = c.prompts.filter(function (q) { return String(q.body || '').trim(); }); if (k.length) { chars++; n += k.length; pub += k.filter(function (q) { return q.pub; }).length; if (c.status !== 'published') draftChars++; } });
    return { n: n, chars: chars, pub: pub, draftChars: draftChars };
  }
  function bulkHTML(cs, label) {
    var k = promptCount(cs);
    return '<div class="bulk"><p class="hint" style="margin:0 0 6px">' + label + ': 本文のある枠 ' + k.n + ' 個(いま公開 ' + k.pub + ' 個 / 非公開 ' + (k.n - k.pub) + ' 個)</p>' +
      '<button type="button" class="small" data-act="bulk" data-v="1"' + (k.n ? '' : ' disabled') + '>すべて公開にする</button> <button type="button" class="small" data-act="bulk" data-v="0"' + (k.n ? '' : ' disabled') + '>すべて非公開にする</button></div>';
  }
  function doBulk(cs, v, label) {
    var k = promptCount(cs);
    var apply = function () { cs.forEach(function (c) { c.prompts.forEach(function (q) { if (String(q.body || '').trim()) q.pub = v; }); }); markDirty(); render(); banner(label + 'のプロンプト ' + k.n + ' 個を' + (v ? '公開' : '非公開') + 'にしました。「保存する」を押してください。' + (v ? '(下書きのキャラのプロンプトは、キャラを公開するまで書き出されません)' : ''), 'ok'); };
    if (!v) { apply(); return; }
    ask(label + 'のプロンプト ' + k.n + ' 個(' + k.chars + ' 人分)を「公開する」にします。公開すると、誰でも読めてコピーできます。' + (k.draftChars ? '(うち ' + k.draftChars + ' 人は下書きなので、キャラを公開するまで書き出されません)' : ''), '公開にする').then(function (y) { if (y) apply(); });
  }
  var folded = {};
  function charGroups() {
    var gs = D.works.map(function (w) { return { key: w.id, name: w.name || '(名前未入力)', draft: w.status !== 'published', idx: [] }; });
    var none = { key: '', name: '作品なし', draft: false, idx: [] };
    D.characters.forEach(function (c, i) { var g = gs.filter(function (x) { return x.key === c.workId; })[0] || none; g.idx.push(i); });
    if (none.idx.length) gs.push(none);
    return gs.filter(function (g) { return g.idx.length; });
  }
  function charsHTML() {
    var c = curChar(), gs = charGroups();
    var list = gs.map(function (g) {
      var closed = !!folded[g.key];
      var items = closed ? '' : g.idx.map(function (i, k) {
        var x = D.characters[i];
        var im = x.images.filter(function (m) { return m.id === x.cover; })[0] || x.images[0];
        var th = im ? '<img src="/img/' + im.id + '-thumb.webp" alt="">' : '<span class="ph0"></span>';
        return listItem('chars', i, D.characters, x.id === selChar, th + '<span style="min-width:0"><span class="nm">' + esc(x.name || '(名前未入力)') + pill(x.status) + '</span></span>', { p: k > 0 ? g.idx[k - 1] : -1, n: k < g.idx.length - 1 ? g.idx[k + 1] : -1, no: k + 1 });
      }).join('');
      return '<div class="lgroup' + (closed ? ' closed' : '') + '" data-g="' + esc(g.key) + '"><button type="button" class="lgh" data-act="fold" data-g="' + esc(g.key) + '" aria-expanded="' + (closed ? 'false' : 'true') + '"><span class="car">' + (closed ? '▶' : '▼') + '</span><span class="gn">' + esc(g.name) + (g.draft && g.key ? '(下書き)' : '') + '</span><span class="gc">' + g.idx.length + '</span></button>' + items + '</div>';
    }).join('');
    var allClosed = gs.length && gs.every(function (g) { return folded[g.key]; });
    return '<div class="cols"><div class="listpane"><div class="head"><b>キャラクター</b><button type="button" class="primary small" data-act="add" data-list="chars">キャラを追加</button></div>' +
      (gs.length > 1 ? '<div class="foldall"><button type="button" class="small" data-act="foldall" data-v="' + (allClosed ? '0' : '1') + '">' + (allClosed ? 'すべて開く' : 'すべて折りたたむ') + '</button></div>' : '') + list + '</div>' + (c ? charEdit(c) : '<div class="editpane"><p class="hint">左の「キャラを追加」から始めます。</p></div>') + '</div>';
  }
  function iconHTML(c) {
    var has = !!c.icon, cov = c.images.filter(function (m) { return m.id === c.cover; })[0] || c.images[0];
    var f = c.focus || { x: 0.5, y: 0.25 };
    var prev = has ? '<img src="/img/' + c.icon + '-icon.webp" alt="ミニアイコン">' : (cov ? '<img src="/img/' + cov.id + '-thumb.webp" alt="" style="object-position:' + (f.x * 100) + '% ' + (f.y * 100) + '%">' : '<span class="ph0"></span>');
    return '<div class="iconrow"><span class="iconprev">' + prev + '</span><div><p class="hint" style="margin-top:0">' + (has ? '設定済みのミニアイコンです。' : '未設定です。表紙画像から自動で丸く切り抜いて使います。') + '「一覧(カード)での切り抜き位置」の設定が反映されます。</p>' +
      '<input type="file" id="iconIn" accept="image/*"> ' + (has ? '<button type="button" class="small danger" data-act="rmicon">アイコンを外す</button>' : '') + '<p class="hint">丸く切り抜いた画像を選ぶと、そのまま丸い枠に入ります(元の画像は変更されません)。</p></div></div>';
  }
  function charEdit(c) {
    var workOpts = '<option value="">作品なし</option>' + D.works.map(function (w) { return '<option value="' + esc(w.id) + '"' + (c.workId === w.id ? ' selected' : '') + '>' + esc(w.name || '(名前未入力)') + (w.status === 'published' ? '' : '(下書き)') + '</option>'; }).join('');
    var warn = c.status === 'published' && c.workId && (D.works.filter(function (w) { return w.id === c.workId; })[0] || {}).status !== 'published' ? '<div class="warnbox">所属作品が下書きです。公開すると、このキャラは「作品なし」として表示されます。</div>' : '';
    var h = '<div class="editpane">' + statusSel('data-c="status"', c.status, 'キャラ') + warn +
      '<label for="c-name">キャラ名</label><input type="text" id="c-name" data-c="name" value="' + esc(c.name) + '">' +
      '<label for="c-en">英字表記(任意)</label><input type="text" id="c-en" data-c="en" value="' + esc(c.en || '') + '">' +
      '<label for="c-work">所属作品</label><select id="c-work" data-c="workId" data-rerender="1">' + workOpts + '</select>' +
      '<label for="c-title">短い肩書き・紹介(任意)</label><input type="text" id="c-title" data-c="title" value="' + esc(c.title || '') + '">' +
      '<label for="c-obs">観測日(任意)</label><input type="date" id="c-obs" data-c="observed" value="' + esc(c.observed || '') + '" style="max-width:220px">' +
      '<p class="hint">その子を見つけた日です。入れると、日誌のページにその夜の月が出ます。空欄なら月は出ません。</p>' +
      '<h2>ミニアイコン(任意)</h2>' + iconHTML(c) +
      '<h2>画像(' + c.images.length + ' / 20枚)</h2>' +
      '<div id="drop"><label style="display:inline;margin:0">透明な部分のある画像: <select id="alphaMode" style="width:auto"><option value="keep">透明のまま残す(おすすめ)</option><option value="fill">夜色で塗りつぶす</option></select></label><br>' +
      '<input type="file" id="fileIn" accept="image/*" multiple style="margin-top:8px"> <span class="hint">ここに画像をドラッグしても追加できます(元の画像は変更されません)</span></div>';
    h += '<div class="imgs">' + c.images.map(function (m, i) {
      var isCover = m.id === c.cover;
      return '<div class="tile' + (isCover ? ' cover' : '') + '"><img src="/img/' + m.id + '-thumb.webp" alt="画像' + (i + 1) + '"><div class="t"><span>' + (i + 1) + ' 枚目' + (isCover ? ' ・表紙' : '') + '</span></div><div class="b">' +
        '<button type="button" class="small" data-act="mv" data-list="imgs" data-i="' + i + '" data-d="-1"' + (i === 0 ? ' disabled' : '') + '>← 前へ</button>' +
        '<button type="button" class="small" data-act="mv" data-list="imgs" data-i="' + i + '" data-d="1"' + (i === c.images.length - 1 ? ' disabled' : '') + '>次へ →</button>' +
        (isCover ? '' : '<button type="button" class="small" data-act="cover" data-i="' + i + '">表紙にする</button>') +
        '<button type="button" class="small danger" data-act="rm" data-list="imgs" data-i="' + i + '">取り外す</button></div></div>';
    }).join('') + '</div>';
    var cov = c.images.filter(function (m) { return m.id === c.cover; })[0] || c.images[0];
    if (cov) {
      h += '<h2>一覧(カード)での切り抜き位置</h2><p class="hint">画像の上をクリック(またはなぞる)と、枠の中心がそこになります。枠が一覧に表示される範囲です。</p>' +
        '<div class="crop"><div class="cropimg" id="cropimg"><img id="cropim" src="/img/' + cov.id + '-thumb.webp" alt="表紙画像"><div class="cropbox" id="cropbox"></div></div>' +
        '<div class="cardprev"><div class="ph"><img id="cardim" src="/img/' + cov.id + '-thumb.webp" alt=""></div><small>一覧での見え方</small></div></div>';
    }
    h += '<h2>プロフィール</h2><p class="hint">項目名・本文・順番は自由です。本文が空の項目は公開ページに表示されません。</p>' +
      c.profile.map(function (p, i) {
        return '<div class="prow"><input type="text" data-pr="' + i + ':k" value="' + esc(p.k) + '" placeholder="項目名(例: 種族)" aria-label="項目名">' + ta('data-pr="' + i + ':v" aria-label="本文"', p.v, 2) +
          '<div class="btns"><button type="button" class="small" data-act="mv" data-list="prof" data-i="' + i + '" data-d="-1">↑</button><button type="button" class="small" data-act="mv" data-list="prof" data-i="' + i + '" data-d="1">↓</button><button type="button" class="small danger" data-act="rm" data-list="prof" data-i="' + i + '">削除</button></div></div>';
      }).join('') + '<button type="button" data-act="add" data-list="prof">項目を追加</button> <button type="button" data-act="tpl">標準の項目を足す</button>' +
      '<h2>プロンプト(枠を自由に増やせます)</h2>' + bulkHTML([c], 'このキャラ') + '<div class="warnbox">「公開する」にした枠だけが公開されます(誰でも読めてコピーできます)。「公開しない」の枠は、このPCの中だけに残り、書き出しには含まれません。絵柄のベースやUCは入れなくて大丈夫です。</div>' +
      c.prompts.map(function (q, i) {
        return '<div class="prow pm' + (q.pub ? ' pubon' : '') + '"><div><input type="text" data-pm="' + i + ':label" value="' + esc(q.label) + '" placeholder="見出し(例: 全文 / 容姿のみ / 服装のみ)" aria-label="見出し">' +
          '<select data-pm="' + i + ':pub" data-rerender="1" aria-label="公開の設定" style="margin-top:6px"><option value="0"' + (q.pub ? '' : ' selected') + '>公開しない(このPCだけ)</option><option value="1"' + (q.pub ? ' selected' : '') + '>公開する</option></select></div>' +
          ta('data-pm="' + i + ':body" aria-label="本文"', q.body, 5, 'mono') +
          '<div class="btns"><button type="button" class="small" data-act="mv" data-list="prm" data-i="' + i + '" data-d="-1">↑</button><button type="button" class="small" data-act="mv" data-list="prm" data-i="' + i + '" data-d="1">↓</button><button type="button" class="small danger" data-act="rm" data-list="prm" data-i="' + i + '">削除</button></div></div>';
      }).join('') + '<div class="addrow"><button type="button" data-act="add" data-list="prm">枠を追加</button>' +
      PROMPT_PRESETS.map(function (n) { return '<button type="button" class="small" data-act="addprm" data-n="' + esc(n) + '">+ ' + esc(n) + '</button>'; }).join('') + '</div>' +
      '<h2>リンク(ZETAなど)</h2>' +
      c.links.map(function (l, i) {
        return '<div class="lrow"><input type="text" data-lk="' + i + ':label" value="' + esc(l.label) + '" placeholder="表示名(例: ZETA)" aria-label="表示名"><input type="url" data-lk="' + i + ':url" value="' + esc(l.url) + '" placeholder="https://…" aria-label="URL"><button type="button" class="small danger" data-act="rm" data-list="links" data-i="' + i + '">削除</button></div>';
      }).join('') + '<button type="button" data-act="add" data-list="links">リンクを追加</button>' +
      secretHTML(c) +
      '<div class="dangerzone"><button type="button" class="danger" data-act="rm" data-list="chars" data-i="' + D.characters.indexOf(c) + '">このキャラを削除</button></div></div>';
    return h;
  }
  function backupHTML() {
    var pubC = D.characters.filter(function (c) { return c.status === 'published'; }).length;
    return '<div class="card"><h2>公開する(いちばん大事な手順)</h2><ol><li>「保存する」を押す</li><li>「プレビューを開く」で見た目を確認する</li><li>「公開用に書き出す」を押す</li><li>GitHub Desktop を開き、「Commit to main」→「Push origin」を押す</li></ol>' +
      '<p class="hint">データの保存場所: <code>' + esc(WHERE) + '</code></p><p class="hint">いま公開対象: キャラ ' + pubC + ' 人 / 下書き ' + (D.characters.length - pubC) + ' 人(下書きは書き出されません)。公開済みの内容はGitHubの履歴に残ります。</p></div>' +
      '<div class="card"><h2>バックアップ</h2><p class="hint">文章と画像をまとめた1つのzipファイルを書き出します。別のPCに移すときや、念のための保管に使います。このツールは別の端末と自動では同期されません。</p>' +
      '<button type="button" class="primary" data-act="backup">バックアップを書き出す</button></div>' +
      '<div class="card"><h2>バックアップから復元</h2><p class="hint">書き出したzipファイルを選ぶと、文章と画像が戻ります。復元の直前の状態は自動で別に保管されます。</p>' +
      '<input type="file" id="restoreIn" accept=".zip,application/zip"></div>';
  }

  // ---------- 切り抜き位置 ----------
  function cropGeom(c) {
    var cov = c.images.filter(function (m) { return m.id === c.cover; })[0] || c.images[0];
    if (!cov) return null;
    var a = (cov.w || 3) / (cov.h || 4), t = 0.75;
    return a > t ? { fw: t / a, fh: 1 } : { fw: 1, fh: a / t };
  }
  function updateCrop() {
    var c = curChar(), box = $('#cropbox'); if (!c || !box) return;
    var g = cropGeom(c); if (!g) return;
    box.style.width = g.fw * 100 + '%'; box.style.height = g.fh * 100 + '%';
    box.style.left = c.focus.x * (1 - g.fw) * 100 + '%'; box.style.top = c.focus.y * (1 - g.fh) * 100 + '%';
    var ci = $('#cardim'); if (ci) ci.style.objectPosition = c.focus.x * 100 + '% ' + c.focus.y * 100 + '%';
  }
  function cropPoint(e) {
    var c = curChar(), g = cropGeom(c), r = $('#cropimg').getBoundingClientRect();
    var x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
    var fx = g.fw < 1 ? Math.min(1, Math.max(0, (x - g.fw / 2) / (1 - g.fw))) : c.focus.x;
    var fy = g.fh < 1 ? Math.min(1, Math.max(0, (y - g.fh / 2) / (1 - g.fh))) : c.focus.y;
    c.focus = { x: Math.round(fx * 1000) / 1000, y: Math.round(fy * 1000) / 1000 };
    updateCrop(); markDirty();
  }
  var hotting = false, hotHolder = null;
  function zoomUI(o) { var zb = $('#phbox'), zv = $('#zoomv'); if (zb) zb.dataset.z = o.zoomSp; if (zv) zv.textContent = '×' + o.zoomSp.toFixed(1); placePhBox(o.focusSp || null); }
  var HOTMAP = {
    hotpick: { o: 'cv', k: 'hot', mk: '#hotmk' }, cvhotsp: { o: 'cv', k: 'hotSp', mk: '#cvhotspmk' }, cvfocus: { o: 'cv', k: 'focusSp' },
    sechot: { o: 'sec', k: 'hot', mk: '#sechotmk' }, sechotsp: { o: 'sec', k: 'hotSp', mk: '#sechotspmk' }, secfocus: { o: 'sec', k: 'focusSp' }
  };
  function hotPoint(e) {
    var m = hotHolder && HOTMAP[hotHolder.id]; if (!m) return;
    var cc = curChar(), o = m.o === 'sec' ? (cc && cc.secret) : D.site.cover; if (!o) return;
    var im = hotHolder.querySelector('img'), r = (im || hotHolder).getBoundingClientRect();
    o[m.k] = { x: Math.round(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * 1000) / 1000, y: Math.round(Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) * 1000) / 1000 };
    if (m.mk) { var mk = $(m.mk); mk.style.display = ''; mk.style.left = o[m.k].x * 100 + '%'; mk.style.top = o[m.k].y * 100 + '%'; }
    var pb = $('#phbox');
    if (pb) {
      var ph = m.o === 'cv' ? (o.hotSp || o.hot) : (o.bgSp ? o.hotSp : o.hot);
      if (ph) { pb.dataset.hx = ph.x; pb.dataset.hy = ph.y; } else { delete pb.dataset.hx; delete pb.dataset.hy; }
      placePhBox(o.focusSp || null);
    }
    markDirty();
  }
  var cropping = false;
  document.addEventListener('pointerdown', function (e) {
    var h = e.target.closest ? e.target.closest('#hotpick,#cvhotsp,#cvfocus,#sechot,#sechotsp,#secfocus') : null;
    if (h) { hotting = true; hotHolder = h; try { h.setPointerCapture(e.pointerId); } catch (x) { /* 無視 */ } hotPoint(e); return; }
    var t = e.target.closest ? e.target.closest('#cropimg') : null;
    if (!t) return; cropping = true; try { t.setPointerCapture(e.pointerId); } catch (x) { /* 無視 */ } cropPoint(e);
  });
  document.addEventListener('pointermove', function (e) { if (cropping) cropPoint(e); if (hotting) hotPoint(e); });
  document.addEventListener('pointerup', function () { cropping = false; if (hotting) { hotting = false; render(); } });

  // ---------- 入力の反映 ----------
  function parseIdx(v) { var p = v.split(':'); return [Number(p[0]), p[1]]; }
  function onInput(e) {
    var t = e.target, d = t.dataset, c, w, r;
    if (d.s !== undefined) D.site[d.s] = t.value;
    else if (d.cv !== undefined) { D.site.cover[d.cv] = (d.cv === 'use' || d.cv === 'showButton') ? t.value === '1' : d.cv === 'zoomSp' ? Math.min(3, Math.max(1, Number(t.value) || 1)) : t.value; if (d.cv === 'zoomSp') zoomUI(D.site.cover); }
    else if (d.w !== undefined && (w = curWork())) w[d.w] = t.value;
    else if (d.c !== undefined && (c = curChar())) c[d.c] = t.value;
    else if (d.sn !== undefined && (w = curScene())) w[d.sn] = t.value;
    else if (d.si !== undefined && (w = curScene())) { r = parseIdx(d.si); w.items[r[0]][r[1]] = r[1] === 'opt' ? t.value === '1' : t.value; }
    else if (d.sec !== undefined && (w = curWork())) { r = parseIdx(d.sec); w.sections[r[0]][r[1]] = t.value; }
    else if (d.pr !== undefined && (c = curChar())) { r = parseIdx(d.pr); c.profile[r[0]][r[1]] = t.value; }
    else if (d.lk !== undefined && (c = curChar())) { r = parseIdx(d.lk); c.links[r[0]][r[1]] = t.value; }
    else if (d.sc !== undefined && (c = curChar())) { c.secret[d.sc] = d.sc === 'use' ? t.value === '1' : d.sc === 'zoomSp' ? Math.min(3, Math.max(1, Number(t.value) || 1)) : t.value; if (d.sc === 'zoomSp') zoomUI(c.secret); }
    else if (d.pm !== undefined && (c = curChar())) { r = parseIdx(d.pm); c.prompts[r[0]][r[1]] = r[1] === 'pub' ? t.value === '1' : t.value; }
    else return;
    markDirty();
    if (d.rerender) render();
    else if (d.w === 'name' || d.c === 'name' || d.sn === 'title' || d.sn === 'status') refreshList();
  }
  function refreshList() {
    var lp = $('.listpane'); if (!lp) return;
    var st = lp.scrollTop; var tmp = document.createElement('div');
    tmp.innerHTML = tab === 'works' ? worksHTML() : tab === 'scenes' ? scenesHTML() : charsHTML();
    lp.innerHTML = tmp.querySelector('.listpane').innerHTML; lp.scrollTop = st;
  }
  main.addEventListener('input', onInput);
  main.addEventListener('change', function (e) {
    if (e.target.id === 'fileIn') { addImages(e.target.files); e.target.value = ''; }
    if (e.target.id === 'ogIn') { addOg(e.target.files[0]); e.target.value = ''; return; }
    if (e.target.id === 'favIn') { addFav(e.target.files[0]); e.target.value = ''; return; }
    if (e.target.id === 'favChar') { D.site.icon = e.target.value; markDirty(); render(); return; }
    if (e.target.id === 'coverIn') { addCover(e.target.files[0]); e.target.value = ''; }
    if (e.target.id === 'secBgIn') { addSecBg(e.target.files[0], false); e.target.value = ''; }
    if (e.target.id === 'secBgSpIn') { addSecBg(e.target.files[0], true); e.target.value = ''; }
    if (e.target.id === 'scImgIn') { addSceneImages(e.target.files); e.target.value = ''; }
    if (e.target.id === 'secImgIn') { addSecImages(e.target.files); e.target.value = ''; }
    if (e.target.id === 'iconIn') { addIcon(e.target.files[0]); e.target.value = ''; }
    if (e.target.id === 'restoreIn') restoreFrom(e.target.files[0], e.target);
    if (e.target.dataset && e.target.dataset.rerender) onInput(e);
  });

  // ---------- ボタン ----------
  function arrOf(kind) {
    var c = curChar(), w = curWork(), sn = curScene();
    return kind === 'scenes' ? D.scenes : kind === 'sitems' ? sn && sn.items : kind === 'scimgs' ? sn && sn.images : kind === 'works' ? D.works : kind === 'chars' ? D.characters : kind === 'prof' ? c && c.profile : kind === 'secs' ? w && w.sections : kind === 'links' ? c && c.links : kind === 'simgs' ? c && c.secret.images : kind === 'prm' ? c && c.prompts : kind === 'imgs' ? c && c.images : null;
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-act],[data-tab]'); if (!b) return;
    if (b.dataset.tab) { tab = b.dataset.tab; render(); return; }
    var act = b.dataset.act, kind = b.dataset.list, i = Number(b.dataset.i), arr = kind ? arrOf(kind) : null, c = curChar();
    if (act === 'closeBanner') banner('');
    else if (act === 'lsRestore') { D = fill(lsOffer.data); dirty = true; updateState(); banner('前回の内容を復元しました。「保存する」を押してください。', 'ok'); selChar = D.characters[0] ? D.characters[0].id : ''; selWork = D.works[0] ? D.works[0].id : ''; selScene = D.scenes[0] ? D.scenes[0].id : ''; render(); }
    else if (act === 'lsDrop') { try { localStorage.removeItem(LS); } catch (x) { /* 無視 */ } banner(''); }
    else if (act === 'pick') { if (kind === 'works') selWork = D.works[i].id; else if (kind === 'scenes') selScene = D.scenes[i].id; else selChar = D.characters[i].id; render(); }
    else if (act === 'mv') {
      var j = b.dataset.j !== undefined ? Number(b.dataset.j) : i + Number(b.dataset.d); if (!arr || j < 0 || j >= arr.length) return;
      var x = arr[i]; arr[i] = arr[j]; arr[j] = x; markDirty(); render();
    } else if (act === 'add') {
      if (kind === 'works') { var nw = { id: 'w-' + rid(8), name: '', en: '', blurb: '', style: 'constellation', status: 'draft', sections: [{ h: '世界観', b: '' }] }; D.works.push(nw); selWork = nw.id; }
      else if (kind === 'chars') { var nc = { id: 'c-' + rid(8), name: '', en: '', workId: selWork || '', title: '', status: 'draft', profile: TEMPLATE.map(function (k) { return { k: k, v: '' }; }), prompts: [], observed: '', icon: '', links: [], images: [], cover: '', focus: { x: 0.5, y: 0.25 } }; D.characters.push(nc); selChar = nc.id; folded[nc.workId || ''] = false; }
      else if (kind === 'scenes') { var ns = { id: 'p-' + rid(8), title: '', summary: '', note: '', status: 'draft', images: [], items: [{ label: SCENE_PRESETS[0], body: '', note: '', opt: false }] }; D.scenes.push(ns); selScene = ns.id; }
      else if (kind === 'sitems') arr.push({ label: '', body: '', note: '', opt: false });
      else if (kind === 'prof') arr.push({ k: '', v: '' });
      else if (kind === 'secs') arr.push({ h: '', b: '' });
      else if (kind === 'links') arr.push({ label: arr.length ? '' : 'ZETA', url: '' });
      else if (kind === 'prm') arr.push({ label: '', body: '', pub: false });
      markDirty(); render();
    } else if (act === 'addsitem' || act === 'addopt') {
      var cs0 = curScene(); if (cs0) { cs0.items.push({ label: act === 'addopt' ? 'オプション' : b.dataset.n, body: '', note: '', opt: act === 'addopt' }); markDirty(); render(); }
    } else if (act === 'dupitem') {
      var cs1 = curScene(); if (cs1 && cs1.items[i]) { var cp = JSON.parse(JSON.stringify(cs1.items[i])); cp.label = cp.label ? cp.label + '(コピー)' : ''; cs1.items.splice(i + 1, 0, cp); markDirty(); render(); }
    } else if (act === 'addprm') {
      c.prompts.push({ label: b.dataset.n, body: '', pub: false }); markDirty(); render();
    } else if (act === 'rmsecfocus') {
      c.secret.focusSp = null; markDirty(); render();
    } else if (act === 'rmsecbgsp') {
      c.secret.bgSp = ''; c.secret.hotSp = null; markDirty(); render();
    } else if (act === 'rmsechotsp') {
      c.secret.hotSp = null; markDirty(); render();
    } else if (act === 'rmsecbg') {
      c.secret.bg = ''; c.secret.hot = null; markDirty(); render();
    } else if (act === 'rmsechot') {
      c.secret.hot = null; markDirty(); render();
    } else if (act === 'rmcvhotsp') {
      D.site.cover.hotSp = null; markDirty(); render();
    } else if (act === 'rmcvfocus') {
      D.site.cover.focusSp = null; markDirty(); render();
    } else if (act === 'rmhot') {
      D.site.cover.hot = null; markDirty(); render();
    } else if (act === 'rmog') {
      D.site.shareImage = ''; markDirty(); render();
    } else if (act === 'rmfav') {
      D.site.icon = ''; markDirty(); render();
    } else if (act === 'rmcover') {
      D.site.cover.image = ''; D.site.cover.hot = null; D.site.cover.hotSp = null; D.site.cover.focusSp = null; markDirty(); render();
    } else if (act === 'rmicon') {
      c.icon = ''; markDirty(); render();
    } else if (act === 'fold') {
      var fk = b.dataset.g; folded[fk] = !folded[fk]; render();
    } else if (act === 'foldall') {
      var fv = b.dataset.v === '1'; charGroups().forEach(function (g) { folded[g.key] = fv; }); render();
    } else if (act === 'bulk') {
      var bw = tab === 'works' ? curWork() : null;
      if (bw) doBulk(workChars(bw), b.dataset.v === '1', 'この作品のキャラ全員'); else if (c) doBulk([c], b.dataset.v === '1', 'このキャラ');
    } else if (act === 'stars-manual' || act === 'stars-reset') {
      var sw = curWork(); if (sw) { delete sw.layout; var sap = autoPos(sw), scs = starChars(sw); sw.layout = {}; scs.forEach(function (q, k) { sw.layout[q.id] = (sap && sap.pts[k]) || slotPos(k, scs.length); }); selDot = ''; markDirty(); render(); }
    } else if (act === 'stars-circle') {
      var cw = curWork(); if (cw) { var ccs = starChars(cw); cw.layout = {}; ccs.forEach(function (q, k) { cw.layout[q.id] = slotPos(k, ccs.length); }); selDot = ''; markDirty(); render(); }
    } else if (act === 'stars-auto') {
      var aw = curWork(); if (aw) { delete aw.layout; markDirty(); render(); }
    } else if (act === 'tpl') {
      TEMPLATE.forEach(function (k) { if (!c.profile.some(function (p) { return p.k === k; })) c.profile.push({ k: k, v: '' }); });
      markDirty(); render();
    } else if (act === 'cover') { c.cover = c.images[i].id; c.focus = { x: 0.5, y: 0.25 }; markDirty(); render(); }
    else if (act === 'rm') {
      var go = function () {
        var removed = arr.splice(i, 1)[0];
        if (kind === 'works') { D.characters.forEach(function (q) { if (q.workId === removed.id) q.workId = ''; }); selWork = D.works[0] ? D.works[0].id : ''; }
        if (kind === 'chars') selChar = D.characters[0] ? D.characters[0].id : '';
        if (kind === 'scenes') selScene = D.scenes[0] ? D.scenes[0].id : '';
        if (kind === 'imgs' && c.cover === removed.id) c.cover = c.images[0] ? c.images[0].id : '';
        markDirty(); render();
      };
      if (kind === 'works') ask('作品「' + (arr[i].name || '名前未入力') + '」を削除します。所属していたキャラは「作品なし」になります。', '削除する').then(function (y) { if (y) go(); });
      else if (kind === 'chars') ask('キャラ「' + (arr[i].name || '名前未入力') + '」を削除します。保存すると元に戻せません(バックアップから復元はできます)。', '削除する').then(function (y) { if (y) go(); });
      else if (kind === 'scenes') ask('シーン「' + (arr[i].title || 'タイトル未入力') + '」を削除します。中の項目もすべて消えます。', '削除する').then(function (y) { if (y) go(); });
      else if (kind === 'sitems' && String(arr[i].body || '').trim()) ask('項目「' + (arr[i].label || '見出しなし') + '」を削除します。本文も消えます。', '削除する').then(function (y) { if (y) go(); });
      else if (kind === 'prm' && String(arr[i].body || '').trim()) ask('プロンプト枠「' + (arr[i].label || '見出しなし') + '」を削除します。本文も消えます。', '削除する').then(function (y) { if (y) go(); });
      else go();
    } else if (act === 'backup') doBackup();
  });
  ['dragover', 'dragleave', 'drop'].forEach(function (n) {
    document.addEventListener(n, function (e) {
      var z = e.target.closest && e.target.closest('#drop'); if (!z) return;
      e.preventDefault();
      if (n === 'dragover') z.classList.add('over'); else z.classList.remove('over');
      if (n === 'drop' && e.dataTransfer) addImages(e.dataTransfer.files);
    });
  });

  // ---------- バックアップ・復元 ----------
  function doBackup() {
    api('/api/backup', { raw: true }).then(function (r) {
      if (!r.ok) throw new Error('書き出せませんでした');
      var name = (r.headers.get('content-disposition') || '').match(/filename="([^"]+)"/);
      return r.blob().then(function (b) { return [b, name ? name[1] : 'yoru-oc-backup.zip']; });
    }).then(function (p) {
      var a = document.createElement('a'); a.href = URL.createObjectURL(p[0]); a.download = p[1]; document.body.appendChild(a); a.click(); a.remove();
      banner('バックアップ(' + p[1] + ')を書き出しました。ダウンロードフォルダを確認してください。', 'ok');
    }).catch(function (e) { banner(e.message, 'err'); });
  }
  function restoreFrom(file, input) {
    if (!file) return;
    ask('「' + file.name + '」から復元します。いまの内容は、復元の直前に自動で別に保管されます。', '復元する').then(function (y) {
      if (!y) { input.value = ''; return; }
      return file.arrayBuffer().then(function (ab) { return api('/api/restore', { method: 'POST', body: ab }); }).then(function (j) {
        input.value = '';
        return load().then(function () { banner('復元しました: キャラ' + j.characters + '人 / 作品' + j.works + '件 / 画像' + j.images + '枚' + (j.missing ? '(画像が' + j.missing + '枚足りません)' : ''), j.missing ? 'warn' : 'ok'); });
      });
    }).catch(function (e) { banner('復元できませんでした: ' + e.message, 'err'); });
  }

  // ---------- プレビュー・公開 ----------
  $('#b-save').onclick = function () { save(); };
  $('#b-prev').onclick = function () { openPreview('/preview/'); };
  $('#b-prevsp').onclick = function () { openPreview('/ui/phone.html'); };
  function openPreview(target) {
    var w = window.open('about:blank', '_blank');
    (dirty ? save() : Promise.resolve(true)).then(function (ok) {
      if (!ok) { if (w) w.close(); return; }
      return api('/api/preview', { method: 'POST' }).then(function (j) {
        if (w) w.location = target; else banner('ポップアップがブロックされました。', 'warn', '<a href="' + target + '" target="_blank">ここを押してプレビューを開く</a>');
        if (j.report.warnings.length) banner(j.report.warnings.join(' / '), 'warn');
      }, function (e) { if (w) w.close(); banner('プレビューを作れませんでした: ' + e.message, 'err'); });
    });
  };
  $('#b-pub').onclick = function () {
    (dirty ? save() : Promise.resolve(true)).then(function (ok) {
      if (!ok) return;
      return api('/api/export', { method: 'POST' }).then(function (j) {
        var r = j.report;
        tell('<h2 style="margin-top:0">書き出しました</h2><p>キャラ ' + r.characters + ' 人 / 作品 ' + r.works + ' 件 / 画像 ' + r.images + ' 枚を <code>docs</code> フォルダに書き出しました。</p>' +
          '<p>下書き(キャラ ' + r.skippedDrafts.characters + ' 人・作品 ' + r.skippedDrafts.works + ' 件)は含まれていません。</p>' +
          (r.warnings.length ? '<p>確認してください:</p><ul>' + r.warnings.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' : '') +
          '<p><b>次にやること</b>: GitHub Desktop を開き、「Commit to main」→「Push origin」を押すと公開されます。</p>');
      }, function (e) { banner('書き出せませんでした: ' + e.message, 'err'); });
    });
  };
  document.addEventListener('keydown', function (e) { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save(); } });
  window.addEventListener('beforeunload', function (e) { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

  load();
})();
