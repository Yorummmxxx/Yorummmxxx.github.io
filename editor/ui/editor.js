(function () {
  'use strict';
  var TOKEN = document.querySelector('meta[name=token]').content;
  var LS = 'yoru-oc-unsaved-v1';
  var TEMPLATE = ['NAME / 名前', 'GENDER / 性別', 'AGE / 年齢', 'HEIGHT / 身長', 'APPEARANCE / 外見', 'PERSONALITY / 性格', 'DETAIL / 詳細'];
  var D = null, WHERE = '', dirty = false, tab = 'chars', selWork = '', selChar = '', working = false, lsOffer = null;
  var main = document.getElementById('main');

  function $(s, r) { return (r || document).querySelector(s); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function rid(n) { var a = new Uint8Array(n); crypto.getRandomValues(a); return Array.prototype.map.call(a, function (b) { return b.toString(16).padStart(2, '0'); }).join('').slice(0, n); }
  // textareaは先頭の改行が消えるため、1行余分に入れて内容を正確に保つ
  function ta(attrs, v, rows, cls) { return '<textarea ' + attrs + ' rows="' + (rows || 3) + '" class="' + (cls || '') + '" spellcheck="false">\n' + esc(v) + '</textarea>'; }
  function curWork() { return D.works.filter(function (w) { return w.id === selWork; })[0]; }
  function curChar() { return D.characters.filter(function (c) { return c.id === selChar; })[0]; }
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
    d.site = Object.assign({ title: 'YORU.OC ARCHIVE', intro: '', authorName: '', authorBio: '', xUrl: '', baseUrl: '', shareCharId: '' }, d.site || {});
    d.works = d.works || []; d.characters = d.characters || [];
    d.works.forEach(function (w) { w.sections = w.sections || []; w.status = w.status || 'draft'; });
    d.characters.forEach(function (c) { c.profile = c.profile || []; c.links = c.links || []; c.images = c.images || []; c.focus = c.focus || { x: 0.5, y: 0.25 }; c.status = c.status || 'draft'; c.prompt = c.prompt || ''; });
    return d;
  }
  function load() {
    return api('/api/data').then(function (j) {
      D = fill(j.data); dirty = false; WHERE = j.where || '';
      selChar = D.characters[0] ? D.characters[0].id : ''; selWork = D.works[0] ? D.works[0].id : '';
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

  // ---------- 画面 ----------
  function render() {
    Array.prototype.forEach.call(document.querySelectorAll('#tabs button'), function (b) { if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    if (!D) return;
    main.innerHTML = tab === 'site' ? siteHTML() : tab === 'works' ? worksHTML() : tab === 'chars' ? charsHTML() : backupHTML();
    if (tab === 'chars') updateCrop();
  }
  function siteHTML() {
    var s = D.site;
    var opts = '<option value="">自動(最初のキャラ)</option>' + D.characters.map(function (c) { return '<option value="' + esc(c.id) + '"' + (s.shareCharId === c.id ? ' selected' : '') + '>' + esc(c.name || '(名前未入力)') + '</option>'; }).join('');
    return '<div class="editpane"><h2>サイト全体</h2>' +
      '<label for="s-title">サイト名</label><input type="text" id="s-title" data-s="title" value="' + esc(s.title) + '">' +
      '<label for="s-intro">短い紹介文(トップに表示)</label>' + ta('id="s-intro" data-s="intro"', s.intro, 3) +
      '<h2>作者</h2><label for="s-an">作者名</label><input type="text" id="s-an" data-s="authorName" value="' + esc(s.authorName) + '">' +
      '<label for="s-ab">作者紹介</label>' + ta('id="s-ab" data-s="authorBio"', s.authorBio, 3) +
      '<label for="s-x">Xのリンク(https://x.com/ユーザー名)</label><input type="url" id="s-x" data-s="xUrl" value="' + esc(s.xUrl) + '">' +
      '<h2>Xで共有したときの表示</h2>' +
      '<label for="s-base">公開サイトのURL(例: https://ユーザー名.github.io/リポジトリ名/)</label><input type="url" id="s-base" data-s="baseUrl" value="' + esc(s.baseUrl) + '">' +
      '<p class="hint">GitHub Pagesの公開URLを入れると、XにURLを貼ったときに画像と説明が付きます。空欄でも公開はできます。</p>' +
      '<label for="s-share">サイト共通の共有画像に使うキャラ(表紙画像が使われます)</label><select id="s-share" data-s="shareCharId">' + opts + '</select></div>';
  }
  function statusSel(attr, v, what) {
    return '<label>公開の状態</label><select ' + attr + ' data-rerender="1"><option value="draft"' + (v !== 'published' ? ' selected' : '') + '>下書き(公開されません)</option><option value="published"' + (v === 'published' ? ' selected' : '') + '>公開する</option></select>' +
      (v !== 'published' ? '<p class="hint">この' + what + 'は「公開用に書き出す」に含まれません。プレビューでは確認できます。</p>' : '');
  }
  function listItem(kind, i, arr, sel, inner) {
    return '<div class="item' + (sel ? ' sel' : '') + '"><button type="button" class="pick" data-act="pick" data-list="' + kind + '" data-i="' + i + '">' + inner + '</button>' +
      '<div class="mv"><button type="button" class="small" data-act="mv" data-list="' + kind + '" data-i="' + i + '" data-d="-1" aria-label="上へ"' + (i === 0 ? ' disabled' : '') + '>↑</button>' +
      '<button type="button" class="small" data-act="mv" data-list="' + kind + '" data-i="' + i + '" data-d="1" aria-label="下へ"' + (i === arr.length - 1 ? ' disabled' : '') + '>↓</button></div></div>';
  }
  function pill(st) { return '<span class="pill ' + (st === 'published' ? 'pub">公開' : 'drf">下書き') + '</span>'; }
  function worksHTML() {
    var w = curWork();
    var list = D.works.map(function (x, i) { return listItem('works', i, D.works, x.id === selWork, '<span><span class="nm">' + esc(x.name || '(名前未入力)') + pill(x.status) + '</span></span>'); }).join('');
    var edit = !w ? '<div class="editpane"><p class="hint">左の「作品を追加」から始めます。</p></div>' :
      '<div class="editpane">' + statusSel('data-w="status"', w.status, '作品') +
      '<label for="w-name">作品名</label><input type="text" id="w-name" data-w="name" value="' + esc(w.name) + '">' +
      '<label for="w-en">英字表記(任意)</label><input type="text" id="w-en" data-w="en" value="' + esc(w.en || '') + '">' +
      '<label for="w-bl">一覧に出る短い紹介</label><input type="text" id="w-bl" data-w="blurb" value="' + esc(w.blurb || '') + '">' +
      '<h2>世界観の紹介(見出しと本文を自由に追加)</h2>' +
      w.sections.map(function (s, i) {
        return '<div class="prow"><input type="text" data-sec="' + i + ':h" value="' + esc(s.h) + '" placeholder="見出し(例: 世界観)" aria-label="見出し">' + ta('data-sec="' + i + ':b" aria-label="本文"', s.b, 3) +
          '<div class="btns"><button type="button" class="small" data-act="mv" data-list="secs" data-i="' + i + '" data-d="-1">↑</button><button type="button" class="small" data-act="mv" data-list="secs" data-i="' + i + '" data-d="1">↓</button><button type="button" class="small danger" data-act="rm" data-list="secs" data-i="' + i + '">削除</button></div></div>';
      }).join('') + '<button type="button" data-act="add" data-list="secs">見出しと本文を追加</button>' +
      '<div class="dangerzone"><button type="button" class="danger" data-act="rm" data-list="works" data-i="' + D.works.indexOf(w) + '">この作品を削除</button></div></div>';
    return '<div class="cols"><div class="listpane"><div class="head"><b>作品</b><button type="button" class="primary small" data-act="add" data-list="works">作品を追加</button></div>' + list + '</div>' + edit + '</div>';
  }
  function charsHTML() {
    var c = curChar();
    var list = D.characters.map(function (x, i) {
      var im = x.images.filter(function (m) { return m.id === x.cover; })[0] || x.images[0];
      var th = im ? '<img src="/img/' + im.id + '-thumb.webp" alt="">' : '<span class="ph0"></span>';
      return listItem('chars', i, D.characters, x.id === selChar, th + '<span style="min-width:0"><span class="nm">' + esc(x.name || '(名前未入力)') + pill(x.status) + '</span><span class="sub">' + esc(workName(x.workId) || '作品なし') + '</span></span>');
    }).join('');
    return '<div class="cols"><div class="listpane"><div class="head"><b>キャラクター</b><button type="button" class="primary small" data-act="add" data-list="chars">キャラを追加</button></div>' + list + '</div>' + (c ? charEdit(c) : '<div class="editpane"><p class="hint">左の「キャラを追加」から始めます。</p></div>') + '</div>';
  }
  function charEdit(c) {
    var workOpts = '<option value="">作品なし</option>' + D.works.map(function (w) { return '<option value="' + esc(w.id) + '"' + (c.workId === w.id ? ' selected' : '') + '>' + esc(w.name || '(名前未入力)') + (w.status === 'published' ? '' : '(下書き)') + '</option>'; }).join('');
    var warn = c.status === 'published' && c.workId && (D.works.filter(function (w) { return w.id === c.workId; })[0] || {}).status !== 'published' ? '<div class="warnbox">所属作品が下書きです。公開すると、このキャラは「作品なし」として表示されます。</div>' : '';
    var h = '<div class="editpane">' + statusSel('data-c="status"', c.status, 'キャラ') + warn +
      '<label for="c-name">キャラ名</label><input type="text" id="c-name" data-c="name" value="' + esc(c.name) + '">' +
      '<label for="c-en">英字表記(任意)</label><input type="text" id="c-en" data-c="en" value="' + esc(c.en || '') + '">' +
      '<label for="c-work">所属作品</label><select id="c-work" data-c="workId" data-rerender="1">' + workOpts + '</select>' +
      '<label for="c-title">短い肩書き・紹介(任意)</label><input type="text" id="c-title" data-c="title" value="' + esc(c.title || '') + '">' +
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
      '<h2>キャラプロンプト</h2><div class="warnbox">ここに入力した内容は、公開すると誰でも読めます。コピー対象はこの本文だけです。絵柄のベースやUCは入れなくて大丈夫です。</div>' +
      ta('data-c="prompt" aria-label="キャラプロンプト"', c.prompt, 8, 'mono') +
      '<h2>リンク(ZETAなど)</h2>' +
      c.links.map(function (l, i) {
        return '<div class="lrow"><input type="text" data-lk="' + i + ':label" value="' + esc(l.label) + '" placeholder="表示名(例: ZETA)" aria-label="表示名"><input type="url" data-lk="' + i + ':url" value="' + esc(l.url) + '" placeholder="https://…" aria-label="URL"><button type="button" class="small danger" data-act="rm" data-list="links" data-i="' + i + '">削除</button></div>';
      }).join('') + '<button type="button" data-act="add" data-list="links">リンクを追加</button>' +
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
  var cropping = false;
  document.addEventListener('pointerdown', function (e) {
    var t = e.target.closest ? e.target.closest('#cropimg') : null;
    if (!t) return; cropping = true; try { t.setPointerCapture(e.pointerId); } catch (x) { /* 無視 */ } cropPoint(e);
  });
  document.addEventListener('pointermove', function (e) { if (cropping) cropPoint(e); });
  document.addEventListener('pointerup', function () { cropping = false; });

  // ---------- 入力の反映 ----------
  function parseIdx(v) { var p = v.split(':'); return [Number(p[0]), p[1]]; }
  function onInput(e) {
    var t = e.target, d = t.dataset, c, w, r;
    if (d.s !== undefined) D.site[d.s] = t.value;
    else if (d.w !== undefined && (w = curWork())) w[d.w] = t.value;
    else if (d.c !== undefined && (c = curChar())) c[d.c] = t.value;
    else if (d.sec !== undefined && (w = curWork())) { r = parseIdx(d.sec); w.sections[r[0]][r[1]] = t.value; }
    else if (d.pr !== undefined && (c = curChar())) { r = parseIdx(d.pr); c.profile[r[0]][r[1]] = t.value; }
    else if (d.lk !== undefined && (c = curChar())) { r = parseIdx(d.lk); c.links[r[0]][r[1]] = t.value; }
    else return;
    markDirty();
    if (d.rerender) render();
    else if (d.w === 'name' || d.c === 'name') refreshList();
  }
  function refreshList() {
    var lp = $('.listpane'); if (!lp) return;
    var st = lp.scrollTop; var tmp = document.createElement('div');
    tmp.innerHTML = tab === 'works' ? worksHTML() : charsHTML();
    lp.innerHTML = tmp.querySelector('.listpane').innerHTML; lp.scrollTop = st;
  }
  main.addEventListener('input', onInput);
  main.addEventListener('change', function (e) {
    if (e.target.id === 'fileIn') { addImages(e.target.files); e.target.value = ''; }
    if (e.target.id === 'restoreIn') restoreFrom(e.target.files[0], e.target);
    if (e.target.dataset && e.target.dataset.rerender) onInput(e);
  });

  // ---------- ボタン ----------
  function arrOf(kind) {
    var c = curChar(), w = curWork();
    return kind === 'works' ? D.works : kind === 'chars' ? D.characters : kind === 'prof' ? c && c.profile : kind === 'secs' ? w && w.sections : kind === 'links' ? c && c.links : kind === 'imgs' ? c && c.images : null;
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-act],[data-tab]'); if (!b) return;
    if (b.dataset.tab) { tab = b.dataset.tab; render(); return; }
    var act = b.dataset.act, kind = b.dataset.list, i = Number(b.dataset.i), arr = kind ? arrOf(kind) : null, c = curChar();
    if (act === 'closeBanner') banner('');
    else if (act === 'lsRestore') { D = fill(lsOffer.data); dirty = true; updateState(); banner('前回の内容を復元しました。「保存する」を押してください。', 'ok'); selChar = D.characters[0] ? D.characters[0].id : ''; selWork = D.works[0] ? D.works[0].id : ''; render(); }
    else if (act === 'lsDrop') { try { localStorage.removeItem(LS); } catch (x) { /* 無視 */ } banner(''); }
    else if (act === 'pick') { if (kind === 'works') selWork = D.works[i].id; else selChar = D.characters[i].id; render(); }
    else if (act === 'mv') {
      var j = i + Number(b.dataset.d); if (!arr || j < 0 || j >= arr.length) return;
      var x = arr[i]; arr[i] = arr[j]; arr[j] = x; markDirty(); render();
    } else if (act === 'add') {
      if (kind === 'works') { var nw = { id: 'w-' + rid(8), name: '', en: '', blurb: '', status: 'draft', sections: [{ h: '世界観', b: '' }] }; D.works.push(nw); selWork = nw.id; }
      else if (kind === 'chars') { var nc = { id: 'c-' + rid(8), name: '', en: '', workId: selWork || '', title: '', status: 'draft', profile: TEMPLATE.map(function (k) { return { k: k, v: '' }; }), prompt: '', links: [], images: [], cover: '', focus: { x: 0.5, y: 0.25 } }; D.characters.push(nc); selChar = nc.id; }
      else if (kind === 'prof') arr.push({ k: '', v: '' });
      else if (kind === 'secs') arr.push({ h: '', b: '' });
      else if (kind === 'links') arr.push({ label: arr.length ? '' : 'ZETA', url: '' });
      markDirty(); render();
    } else if (act === 'tpl') {
      TEMPLATE.forEach(function (k) { if (!c.profile.some(function (p) { return p.k === k; })) c.profile.push({ k: k, v: '' }); });
      markDirty(); render();
    } else if (act === 'cover') { c.cover = c.images[i].id; c.focus = { x: 0.5, y: 0.25 }; markDirty(); render(); }
    else if (act === 'rm') {
      var go = function () {
        var removed = arr.splice(i, 1)[0];
        if (kind === 'works') { D.characters.forEach(function (q) { if (q.workId === removed.id) q.workId = ''; }); selWork = D.works[0] ? D.works[0].id : ''; }
        if (kind === 'chars') selChar = D.characters[0] ? D.characters[0].id : '';
        if (kind === 'imgs' && c.cover === removed.id) c.cover = c.images[0] ? c.images[0].id : '';
        markDirty(); render();
      };
      if (kind === 'works') ask('作品「' + (arr[i].name || '名前未入力') + '」を削除します。所属していたキャラは「作品なし」になります。', '削除する').then(function (y) { if (y) go(); });
      else if (kind === 'chars') ask('キャラ「' + (arr[i].name || '名前未入力') + '」を削除します。保存すると元に戻せません(バックアップから復元はできます)。', '削除する').then(function (y) { if (y) go(); });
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
  $('#b-prev').onclick = function () {
    var w = window.open('about:blank', '_blank');
    (dirty ? save() : Promise.resolve(true)).then(function (ok) {
      if (!ok) { if (w) w.close(); return; }
      return api('/api/preview', { method: 'POST' }).then(function (j) {
        if (w) w.location = '/preview/'; else banner('ポップアップがブロックされました。', 'warn', '<a href="/preview/" target="_blank">ここを押してプレビューを開く</a>');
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
