(function () {
  'use strict';
  var app = document.getElementById('app');
  var D = null;
  var state = { work: 'all', q: '', view: 'chart', cp: 0, flip: 0 };
  try { var sv = localStorage.getItem('yoru-oc-view'); if (sv === 'list' || sv === 'chart') state.view = sv; } catch (e) { /* 保存できなくても続行 */ }
  var PGS = null;
  var onList = false, listScroll = 0, route0 = '', cameFrom = '';
  var cur = null, idx = 0, lastFocus = null;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; });
  }
  function safeUrl(u) { return /^https?:\/\//i.test(u || '') ? u : ''; }
  function wname(id) { for (var i = 0; i < D.works.length; i++) if (D.works[i].id === id) return D.works[i].name; return ''; }
  function setNav(k) {
    ['all', 'works', 'prompts', 'about'].forEach(function (x) {
      var e = document.getElementById('n-' + x);
      if (k === x) e.setAttribute('aria-current', 'page'); else e.removeAttribute('aria-current');
    });
  }
  function setTitle(t) { document.title = t ? t + ' | ' + D.site.title : D.site.title; }

  fetch('data/site.json', { cache: 'no-cache' })
    .then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })
    .then(function (j) { D = j; init(); })
    .catch(function () { app.innerHTML = '<p class="loading">データを読み込めませんでした。時間をおいて開き直してください。</p>'; });

  function init() {
    D.scenes = Array.isArray(D.scenes) ? D.scenes : [];
    if (D.scenes.length) document.getElementById('n-prompts').hidden = false;
    document.getElementById('logo').textContent = D.site.title;
    var cvOn = !!(D.site.cover && D.site.cover.use);
    document.getElementById('foot').innerHTML = '<span>© ' + esc(D.site.authorName || D.site.title) + '</span>' + (cvOn ? '<a href="#/" class="foot-top" id="foot-top">↑ TOP</a>' : '');
    if (cvOn) {
      var nt = document.getElementById('n-top'); nt.hidden = false;
      [nt, document.getElementById('foot-top')].forEach(function (a) {
        a.addEventListener('click', function (e) { e.preventDefault(); goTop(); });
      });
    }
    if (D.site.draft) {
      var n = document.createElement('div');
      n.className = 'draft-note';
      n.textContent = 'プレビュー(下書きを含む)';
      document.body.appendChild(n);
    }
    window.addEventListener('hashchange', route);
    window.addEventListener('scroll', function () { if (onList) listScroll = window.scrollY; }, { passive: true });
    route();
  }

  function cardHTML(c) {
    var im = c.images[c.cover] || c.images[0];
    var f = c.focus || { x: 0.5, y: 0.25 };
    var pos = (f.x * 100).toFixed(1) + '% ' + (f.y * 100).toFixed(1) + '%';
    var ph = im
      ? '<img loading="lazy" decoding="async" src="' + esc(im.thumb) + '" style="object-position:' + pos + '" alt="' + esc(c.name) + '">'
      : '<div class="noimg">画像なし</div>';
    var wn = c.work ? wname(c.work) : '';
    return '<a class="cc" href="#/c/' + esc(c.id) + '"><div class="ph">' + ph + '</div><div class="meta"><div class="nm">' + esc(c.name) +
      (c.draft ? '<span class="badge">下書き</span>' : '') + '</div>' +
      (c.en ? '<div class="en">' + esc(c.en) + '</div>' : '') +
      (c.title ? '<div class="tt">' + esc(c.title) + '</div>' : '') +
      (wn ? '<div class="work">' + esc(wn) + '</div>' : '') + '</div></a>';
  }
  function worksHTML() {
    return D.works.map(function (w) {
      return '<a class="wk" href="#/w/' + esc(w.id) + '"><b>' + esc(w.name) + (w.draft ? '<span class="badge">下書き</span>' : '') + '</b>' + (w.blurb ? '<span>' + esc(w.blurb) + '</span>' : '') + '</a>';
    }).join('');
  }
  /* ===== シーンプロンプト(配布ページ) ===== */
  function scenesHTML() {
    var intro = D.site.promptsIntro || 'シーンごとのプロンプトです。コピーして、そのまま使えます。';
    return '<h2 class="sec-title">PROMPTS</h2><p class="pintro">' + esc(intro) + '</p>' +
      (D.scenes.length ? '<div class="works scenes">' + D.scenes.map(function (sc) {
        var n = sc.items.length, o = sc.items.filter(function (i) { return i.opt; }).length;
        var im0 = sc.images && sc.images[0];
        return '<a class="wk' + (im0 ? ' hasimg' : '') + '" href="#/p/' + esc(sc.id) + '">' + (im0 ? '<img class="sthumb" src="' + esc(im0.thumb) + '" alt="" loading="lazy">' : '') + '<b>' + esc(sc.title || '(無題)') + (sc.draft ? '<span class="badge">下書き</span>' : '') + '</b>' + (sc.summary ? '<span>' + esc(sc.summary) + '</span>' : '') + '<span class="cnt">' + n + ' 項目' + (o ? '(オプション ' + o + ')' : '') + '</span></a>';
      }).join('') + '</div>' : '<div class="empty"><p>シーンプロンプトはまだありません。</p></div>');
  }
  function renderScene(id) {
    var sc = null;
    D.scenes.forEach(function (x) { if (x.id === id) sc = x; });
    if (!sc) { location.replace('#/prompts'); return; }
    setNav('prompts'); setTitle(sc.title);
    var items = sc.items.map(function (q, i) {
      return '<details class="prompt" open><summary>' + (q.opt ? '<span class="optb">オプション</span>' : '') + esc(q.label || '項目 ' + (i + 1)) + ' <span class="pl">/ PROMPT</span></summary><div class="body">' +
        (q.note ? '<p class="note" style="margin:0 0 8px">' + esc(q.note) + '</p>' : '') + '<pre>' + esc(q.body) + '</pre>' +
        '<button class="copy" type="button" data-pi="' + i + '">コピー</button><span class="status" role="status" aria-live="polite"></span></div></details>';
    }).join('');
    app.innerHTML = '<button class="back" id="bk" type="button">‹ シーン一覧へ</button><div class="dwork">SCENE PROMPT</div><h2 class="dname">' + esc(sc.title || '(無題)') + '</h2>' +
      (sc.summary ? '<p class="pintro">' + esc(sc.summary) + '</p>' : '') +
      (sc.images && sc.images.length ? '<div class="sgal">' + sc.images.map(function (m, i) { return '<button type="button" class="sg" data-i="' + i + '" aria-label="見本画像' + (i + 1) + 'を拡大"><img src="' + esc(m.thumb) + '" alt="見本画像' + (i + 1) + '"' + (m.w && m.h ? ' width="' + m.w + '" height="' + m.h + '"' : '') + ' loading="lazy"></button>'; }).join('') + '</div>' : '') + (sc.note ? '<div class="pnote">' + esc(sc.note) + '</div>' : '') + items;
    document.getElementById('bk').onclick = function () { location.hash = '#/prompts'; };
    Array.prototype.forEach.call(document.querySelectorAll('.sgal .sg'), function (b) { b.onclick = function () { cur = { name: sc.title || 'シーン', images: sc.images }; idx = Number(b.getAttribute('data-i')); openLb(b); }; });
    Array.prototype.forEach.call(document.querySelectorAll('.prompt .copy'), function (b) {
      b.onclick = function () { copyText(sc.items[Number(b.getAttribute('data-pi'))].body, b.nextElementSibling, 'コピーしました', 'コピーできません。長押しで選んでコピーしてください'); };
    });
    window.scrollTo(0, 0);
  }
  function aboutHTML() {
    var x = safeUrl(D.site.xUrl);
    return '<div class="author">' + (D.site.authorName ? '<p><b>' + esc(D.site.authorName) + '</b></p>' : '') +
      (D.site.authorBio ? '<p>' + esc(D.site.authorBio) + '</p>' : '') +
      (x ? '<p><a href="' + esc(x) + '" target="_blank" rel="noopener noreferrer">Xはこちら</a></p>' : '') + '</div>';
  }


  /* ===== 月(日付から計算。通信なし) ===== */
  var SYN = 29.530588853, REF = Date.UTC(2000, 0, 6, 18, 14);
  var MN = ['新月', '三日月', '上弦の月', '十三夜ごろ', '満月', '十八夜ごろ', '下弦の月', '有明の月'];
  function moonAt(ms) {
    var a = ((ms - REF) / 86400000) % SYN; if (a < 0) a += SYN;
    var p = a / SYN, R = 9, c = 10, k = Math.cos(2 * Math.PI * p), rx = Math.abs(k) * R, wax = p < 0.5;
    var s1 = wax ? 1 : 0, s2 = wax ? (k > 0 ? 0 : 1) : (k > 0 ? 1 : 0);
    var lit = 'M' + c + ' ' + (c - R) + 'A' + R + ' ' + R + ' 0 0 ' + s1 + ' ' + c + ' ' + (c + R) + 'A' + rx.toFixed(2) + ' ' + R + ' 0 0 ' + s2 + ' ' + c + ' ' + (c - R) + 'Z';
    return { age: a, name: MN[Math.floor(((p + 1 / 16) % 1) * 8)],
      svg: '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="9" fill="#1b1830" stroke="rgba(201,185,138,.55)" stroke-width=".8"/><path d="' + lit + '" fill="#EEEAF4" opacity=".92"/></svg>' };
  }
  function dayMs(s) { var p = s.split('-').map(Number); return Date.UTC(p[0], p[1] - 1, p[2], 12); }

  /* ===== 星図 ===== */
  function hash(str) { var h = 2166136261; str = String(str); for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h >>> 0; }
  function rnd(seed) { var q = seed >>> 0; return function () { q = (q * 1664525 + 1013904223) % 4294967296; return q / 4294967296; }; }
  function pages() {
    if (PGS) return PGS;
    var out = [];
    D.works.forEach(function (w) {
      var cs = D.characters.filter(function (c) { return c.work === w.id; });
      if (cs.length) out.push({ id: w.id, name: w.name, en: w.en || '', style: w.style === 'dust' ? 'dust' : 'constellation', layout: w.layout || null, chars: cs });
    });
    var none = D.characters.filter(function (c) { return !c.work; });
    if (none.length) out.push({ id: '_none', name: D.works.length ? 'その他' : 'キャラクター', en: 'STARDUST', style: 'dust', chars: none });
    PGS = out; return out;
  }
  function flat() { var a = []; pages().forEach(function (p) { p.chars.forEach(function (c) { a.push(c); }); }); return a; }
  function pageOf(c) { var P = pages(); for (var i = 0; i < P.length; i++) if (P[i].chars.indexOf(c) >= 0) return i; return 0; }
  function layoutPage(pi) { var P = pages(); return window.YoruStars.manual(P[pi], window.YoruStars.auto(P, pi)); }
  function faceHTML(c) {
    var f = c.focus || { x: 0.5, y: 0.25 };
    if (c.icon) return '<img loading="lazy" decoding="async" src="' + esc(c.icon) + '" alt="">';
    var im = c.images[c.cover] || c.images[0];
    return im ? '<img loading="lazy" decoding="async" src="' + esc(im.thumb) + '" style="object-position:' + (f.x * 100).toFixed(1) + '% ' + (f.y * 100).toFixed(1) + '%" alt="">' : '';
  }
  function chartHTML() {
    var P = pages();
    if (!P.length) return '<div class="empty"><p>まだキャラクターがいません。</p></div>';
    if (state.cp >= P.length || state.cp < 0) state.cp = 0;
    var pg = P[state.cp], L = layoutPage(state.cp), s = '';
    s += '<defs><radialGradient id="gl"><stop offset="0" stop-color="#F2E7BC" stop-opacity=".85"/><stop offset="1" stop-color="#F2E7BC" stop-opacity="0"/></radialGradient></defs>';
    s += '<circle cx="400" cy="400" r="390" fill="rgba(11,13,23,.5)" stroke="rgba(201,185,138,.5)"/><circle cx="400" cy="400" r="352" fill="none" stroke="rgba(188,165,216,.16)"/>';
    for (var i = 0; i < 72; i++) {
      var a = i * 5 * Math.PI / 180, len = i % 6 === 0 ? 16 : (i % 2 === 0 ? 9 : 5);
      s += '<line x1="' + (400 + Math.sin(a) * 390).toFixed(1) + '" y1="' + (400 - Math.cos(a) * 390).toFixed(1) + '" x2="' + (400 + Math.sin(a) * (390 - len)).toFixed(1) + '" y2="' + (400 - Math.cos(a) * (390 - len)).toFixed(1) + '" stroke="rgba(201,185,138,.5)"/>';
    }
    ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'].forEach(function (t, k) {
      var b = k * 30 * Math.PI / 180;
      s += '<text class="num" x="' + (400 + Math.sin(b) * 369).toFixed(1) + '" y="' + (400 - Math.cos(b) * 369 + 4).toFixed(1) + '" text-anchor="middle">' + t + '</text>';
    });
    var q = 20261115, r = function () { q = (q * 1664525 + 1013904223) % 4294967296; return q / 4294967296; };
    for (var m = 0; m < 110; m++) {
      var aa = r() * 6.283, dd = Math.sqrt(r()) * 335;
      s += '<circle cx="' + (400 + Math.cos(aa) * dd).toFixed(1) + '" cy="' + (400 + Math.sin(aa) * dd).toFixed(1) + '" r="' + (.5 + r() * .9).toFixed(2) + '" fill="#EEEAF4" opacity="' + (.25 + r() * .4).toFixed(2) + '"' + (r() < .3 ? ' class="twk" style="animation-duration:' + (3 + r() * 5).toFixed(1) + 's;animation-delay:-' + (r() * 6).toFixed(1) + 's"' : '') + '/>';
    }
    L.l.forEach(function (ln) {
      var A = L.c[ln[0]], B = L.c[ln[1]];
      s += '<line x1="' + A[0].toFixed(1) + '" y1="' + A[1].toFixed(1) + '" x2="' + B[0].toFixed(1) + '" y2="' + B[1].toFixed(1) + '" stroke="rgba(201,185,138,.42)" stroke-width="1"/>';
    });
    L.e.forEach(function (o) { s += '<circle cx="' + o[0].toFixed(1) + '" cy="' + o[1].toFixed(1) + '" r="2.6" fill="#cfc6e6" opacity=".85"/>'; });
    s += '<text class="wl" x="' + L.lab[0] + '" y="' + L.lab[1] + '" text-anchor="middle">' + esc(pg.name) + '</text>' +
      (pg.en ? '<text class="we" x="' + L.lab[0] + '" y="' + (L.lab[1] + 16) + '" text-anchor="middle">' + esc(String(pg.en).toUpperCase()) + '</text>' : '');
    pg.chars.forEach(function (c, k) {
      var pt = L.c[k];
      s += '<a class="cs" href="#/c/' + esc(c.id) + '" data-id="' + esc(c.id) + '" aria-label="' + esc(c.name) + '(' + esc(pg.name) + ')の観測日誌を開く" transform="translate(' + pt[0].toFixed(1) + ' ' + pt[1].toFixed(1) + ')">' +
        '<circle r="30" fill="transparent"/><circle r="24" fill="url(#gl)"/><circle class="ring" r="15"/><circle r="6.5" fill="#F2E7BC"/><path d="M0-13V13M-13 0H13" stroke="#F2E7BC" stroke-width=".8" opacity=".7"/><text y="34" text-anchor="middle">' + esc(c.name) + '</text></a>';
    });
    var many = P.length > 1;
    var nav = many ? '<div class="cnav"><button type="button" id="cprev" aria-label="前の星図">‹</button><div class="ctitle"><small>CHART ' + (state.cp + 1) + ' / ' + P.length + '</small><b>' + esc(pg.name) + '</b></div><button type="button" id="cnext" aria-label="次の星図">›</button></div>' : '';
    var dots = many ? '<div class="cdots" role="group" aria-label="星図の切り替え">' + P.map(function (_, k) { return '<button type="button" class="cdot' + (k === state.cp ? ' on' : '') + '" data-c="' + k + '" aria-label="' + (k + 1) + '枚目の星図(' + esc(P[k].name) + ')"></button>'; }).join('') + '</div>' : '';
    var fl = state.flip ? ' cflip" style="--dx:' + (state.flip * 30) + 'px' : '';
    state.flip = 0;
    var roster = '<section class="roster" aria-label="キャラクター一覧"><h3 class="rh">RESIDENTS<span>星をタップするか、アイコンを選ぶと日誌が開きます</span></h3><div class="rwrap">' +
      P.map(function (g, k) {
        return '<div class="rgrp' + (k === state.cp ? '' : ' off') + '"><div class="rl">' + esc(g.name) + '</div><div class="rrow">' +
          g.chars.map(function (c) { return '<a class="ico" href="#/c/' + esc(c.id) + '" data-id="' + esc(c.id) + '" aria-label="' + esc(c.name) + '(' + esc(g.name) + ')"><span class="face">' + faceHTML(c) + '</span><span class="nmx">' + esc(c.name) + '</span></a>'; }).join('') + '</div></div>';
      }).join('') + '</div></section>';
    return nav + '<div class="chartwrap' + fl + '"><svg id="chart" viewBox="0 0 800 800" role="group" aria-label="星図(' + esc(pg.name) + ')">' + s + '</svg></div>' + dots + roster;
  }
  function goChart(n, dir) {
    var N = pages().length; if (N < 2) return;
    state.cp = (n + N) % N; state.flip = dir || 1; listScroll = window.scrollY; renderList(); onList = true;
  }
  function bindChart() {
    var pv = document.getElementById('cprev'), nx = document.getElementById('cnext');
    if (pv) {
      pv.onclick = function () { goChart(state.cp - 1, -1); };
      nx.onclick = function () { goChart(state.cp + 1, 1); };
      Array.prototype.forEach.call(document.querySelectorAll('.cdot'), function (b) { b.onclick = function () { var t = Number(b.getAttribute('data-c')); if (t !== state.cp) goChart(t, t > state.cp ? 1 : -1); }; });
      var cw = document.querySelector('.chartwrap'), x0 = null;
      cw.onpointerdown = function (e) { x0 = e.clientX; };
      cw.onpointerup = function (e) { if (x0 === null) return; var dx = e.clientX - x0; x0 = null; if (Math.abs(dx) > 70) goChart(state.cp + (dx < 0 ? 1 : -1), dx < 0 ? 1 : -1); };
    }
    Array.prototype.forEach.call(document.querySelectorAll('.ico'), function (b) {
      var g = function () { return document.querySelector('.cs[data-id="' + b.getAttribute('data-id') + '"]'); };
      b.onpointerenter = function () { var x = g(); if (x) x.classList.add('hl'); };
      b.onpointerleave = function () { var x = g(); if (x) x.classList.remove('hl'); };
      b.onfocus = b.onpointerenter; b.onblur = b.onpointerleave;
    });
  }
  document.addEventListener('keydown', function (e) {
    if (!onList || state.view !== 'chart' || !D || document.getElementById('lb').classList.contains('on')) return;
    var t = e.target && e.target.tagName; if (t === 'INPUT' || t === 'TEXTAREA' || t === 'SELECT') return;
    if (e.key === 'ArrowRight') goChart(state.cp + 1, 1);
    if (e.key === 'ArrowLeft') goChart(state.cp - 1, -1);
  });

  function renderList() {
    setNav('all'); setTitle('');
    var hasNone = D.characters.some(function (c) { return !c.work; });
    var chips = '<button class="chip" data-w="all">すべて</button>' +
      D.works.map(function (w) { return '<button class="chip" data-w="' + esc(w.id) + '">' + esc(w.name) + '</button>'; }).join('') +
      (hasNone && D.works.length ? '<button class="chip" data-w="none">その他</button>' : '');
    var vt = '<div class="vtoggle" role="group" aria-label="表示の切り替え"><button type="button" data-v="chart" aria-pressed="' + (state.view === 'chart') + '">星図</button><button type="button" data-v="list" aria-pressed="' + (state.view === 'list') + '">一覧</button></div>';
    var tail = (D.works.length ? '<h2 class="sec-title">WORLDS</h2><div class="works">' + worksHTML() + '</div>' : '') + '<h2 class="sec-title">ABOUT</h2>' + aboutHTML();
    var intro = D.site.intro ? '<p class="intro">' + esc(D.site.intro) + '</p>' : '';
    var setView = function () {
      Array.prototype.forEach.call(document.querySelectorAll('.vtoggle button'), function (b) {
        b.onclick = function () { state.view = b.getAttribute('data-v'); try { localStorage.setItem('yoru-oc-view', state.view); } catch (e) { /* 無視 */ } listScroll = 0; renderList(); onList = true; };
      });
    };
    if (state.view === 'chart') {
      app.innerHTML = intro + vt + '<div class="chartarea">' + chartHTML() + '</div>' + tail;
      setView(); bindChart(); window.scrollTo(0, listScroll);
      return;
    }
    app.innerHTML = intro + vt +
      '<div class="controls"><div class="chips" role="group" aria-label="作品で絞り込み">' + chips + '</div>' +
      '<div class="search"><input id="q" type="search" placeholder="キャラ名で検索" aria-label="キャラ名で検索" value="' + esc(state.q) + '"><span class="count" id="cnt"></span></div></div>' +
      '<div id="res"></div>' + tail;
    setView();
    var apply = function () {
      Array.prototype.forEach.call(document.querySelectorAll('.chip'), function (c) { c.setAttribute('aria-pressed', c.getAttribute('data-w') === state.work); });
      var q = state.q.trim().toLowerCase();
      var list = D.characters.filter(function (c) {
        var okW = state.work === 'all' || (state.work === 'none' ? !c.work : c.work === state.work);
        return okW && (!q || (c.name + ' ' + c.en).toLowerCase().indexOf(q) >= 0);
      });
      document.getElementById('cnt').textContent = list.length + ' 件';
      var res = document.getElementById('res');
      if (list.length) res.innerHTML = '<div class="grid">' + list.map(cardHTML).join('') + '</div>';
      else if (!D.characters.length) res.innerHTML = '<div class="empty"><p>まだキャラクターがいません。</p></div>';
      else {
        res.innerHTML = '<div class="empty"><p>条件に合うキャラクターがいません。</p><p>検索語や作品の絞り込みを解除してください。</p><button id="clr" type="button">条件をすべて解除</button></div>';
        document.getElementById('clr').onclick = function () { state.work = 'all'; state.q = ''; document.getElementById('q').value = ''; apply(); };
      }
    };
    Array.prototype.forEach.call(document.querySelectorAll('.chip'), function (c) { c.onclick = function () { state.work = c.getAttribute('data-w'); apply(); }; });
    document.getElementById('q').oninput = function (e) { state.q = e.target.value; apply(); };
    apply();
    window.scrollTo(0, listScroll);
  }

  function goBack() {
    if (cameFrom === 'list' && history.length > 1) history.back(); else location.hash = '#/';
  }

  function renderWork(id) {
    var w = null;
    D.works.forEach(function (x) { if (x.id === id) w = x; });
    if (!w) { location.replace('#/'); return; }
    setNav('works'); setTitle(w.name);
    var cs = D.characters.filter(function (c) { return c.work === id; });
    app.innerHTML = '<button class="back" id="bk" type="button">‹ 一覧へ</button><div class="dwork">WORLD</div><h2 class="dname">' + esc(w.name) + '</h2>' +
      (w.en ? '<div class="den">' + esc(w.en) + '</div>' : '') +
      (w.sections.length ? '<dl class="prof">' + w.sections.map(function (s) { return '<div class="row"><dt>' + esc(s.h) + '</dt><dd>' + esc(s.b) + '</dd></div>'; }).join('') + '</dl>' : '') +
      '<h2 class="sec-title">CHARACTERS</h2>' + (cs.length ? '<div class="grid">' + cs.map(cardHTML).join('') + '</div>' : '<div class="empty"><p>この作品のキャラクターはまだいません。</p></div>');
    document.getElementById('bk').onclick = goBack;
    window.scrollTo(0, 0);
  }

  function renderDetail(id) {
    var c = null;
    D.characters.forEach(function (x) { if (x.id === id) c = x; });
    if (!c) { location.replace('#/'); return; }
    setNav('all'); setTitle(c.name);
    cur = c; idx = 0;
    var all = flat(), pos = all.indexOf(c), P = pages(), pgi = pageOf(c);
    state.cp = pgi;
    var many = c.images.length > 1;
    var wn = c.work ? wname(c.work) : '';
    var no = String(pos + 1).padStart(2, '0');
    var m = c.observed ? moonAt(dayMs(c.observed)) : null;
    var prompts = (c.prompts || []).map(function (q, i) {
      return '<details class="prompt"><summary>' + esc(q.label) + ' <span class="pl">/ PROMPT</span></summary><div class="body"><pre>' + esc(q.body) + '</pre>' +
        '<button class="copy" type="button" data-pi="' + i + '">コピー</button><span class="status" role="status" aria-live="polite"></span></div></details>';
    }).join('');
    var prevC = pos > 0 ? all[pos - 1] : null, nextC = pos < all.length - 1 ? all[pos + 1] : null;
    var jnav = all.length > 1 ? '<div class="jnav"><a class="jb' + (prevC ? '' : ' dis') + '"' + (prevC ? ' href="#/c/' + esc(prevC.id) + '"' : ' aria-disabled="true"') + '>‹ 前のページ</a><span>' + (pos + 1) + ' / ' + all.length + '</span>' +
      '<a class="jb' + (nextC ? '' : ' dis') + '"' + (nextC ? ' href="#/c/' + esc(nextC.id) + '"' : ' aria-disabled="true"') + '>次のページ ›</a></div>' : '';
    var topNext = all.length > 1 ? '<span class="tnav"><a class="jb jtop' + (prevC ? '' : ' dis') + '" id="jtp" aria-label="前のページ"' + (prevC ? ' href="#/c/' + esc(prevC.id) + '"' : ' aria-disabled="true"') + '>‹ 前</a>' +
      '<a class="jb jtop' + (nextC ? '' : ' dis') + '" id="jtn" aria-label="次のページ"' + (nextC ? ' href="#/c/' + esc(nextC.id) + '"' : ' aria-disabled="true"') + '>次 ›</a></span>' : '';
    app.innerHTML = '<div class="toprow"><button class="back" id="bk" type="button">‹ ' + (state.view === 'chart' ? '星図へ戻る' : '一覧へ戻る') + '</button>' + topNext + '</div>' +
      '<div class="jbook"><div class="gal"><div class="stage">' +
      (c.images.length ? '<button class="zoom" id="zm" type="button" aria-label="画像を拡大"><img id="im" alt=""></button>' : '<span class="count">画像はまだありません</span>') + '</div>' +
      (many ? '<div class="pager"><button id="pv" type="button" aria-label="前の画像">‹ 前へ</button><span id="pn"></span><button id="nx" type="button" aria-label="次の画像">次へ ›</button></div>' : (c.images.length ? '<div class="pager"><span id="pn"></span></div>' : '')) +
      '<div class="cap">FIG.' + no + (wn ? ' ・ ' + esc(wn) : '') + '</div></div>' +
      '<div class="jr"><div class="obs">OBS. No.' + no + (c.observed ? ' ・ 観測日 ' + esc(c.observed.replace(/-/g, '.')) : '') + '</div>' +
      '<div class="crumb"><a href="#/">ARCHIVE</a>' + (wn ? ' <span aria-hidden="true">›</span> <a href="#/w/' + esc(c.work) + '">' + esc(wn) + '</a>' : '') + '</div>' +
      '<h2 class="dname">' + esc(c.name) + (c.draft ? '<span class="badge">下書き</span>' : '') + '</h2>' +
      (c.en ? '<div class="den">' + esc(c.en) + '</div>' : '') + (c.title ? '<p class="dtitle">' + esc(c.title) + '</p>' : '') +
      (m ? '<div class="mn">' + m.svg + '<span>観測した夜の月 <b>' + m.name + '</b> ・ 月齢 ' + m.age.toFixed(1) + '</span></div>' : '') +
      (c.profile.length ? '<dl class="prof">' + c.profile.map(function (p) { return '<div class="row">' + (p.k ? '<dt>' + esc(p.k) + '</dt>' : '') + '<dd>' + esc(p.v) + '</dd></div>'; }).join('') + '</dl>' : '') +
      prompts +
      '<div class="links">' + c.links.map(function (l) { return '<a href="' + esc(safeUrl(l.url)) + '" target="_blank" rel="noopener noreferrer">' + esc(l.label) + ' ↗</a>'; }).join('') +
      '</div></div></div>' + jnav;
    var show = function () {
      var im = document.getElementById('im');
      if (im) { im.src = c.images[idx].full; im.alt = c.name + ' ' + (idx + 1); }
      var pn = document.getElementById('pn');
      if (pn) pn.textContent = (idx + 1) + ' / ' + c.images.length;
    };
    show();
    var pv = document.getElementById('pv'), nx = document.getElementById('nx');
    if (pv) pv.onclick = function () { idx = (idx - 1 + c.images.length) % c.images.length; show(); };
    if (nx) nx.onclick = function () { idx = (idx + 1) % c.images.length; show(); };
    document.getElementById('bk').onclick = goBack;
    var zm = document.getElementById('zm');
    if (zm) zm.onclick = function (e) { openLb(e.currentTarget); };
    Array.prototype.forEach.call(document.querySelectorAll('.prompt .copy'), function (b) {
      b.onclick = function () { copyText(c.prompts[Number(b.getAttribute('data-pi'))].body, b.nextElementSibling, 'コピーしました', 'コピーできませんでした。本文を長押しして選択してください'); };
    });
    applySecretLayer(c, true);
    window.scrollTo(0, 0);
  }

  /* ===== 隠しページ: 背景の差し替え・光る入口・専用ページ ===== */
  var secPlace = null, secRO = null, secCtx = null;
  function removeSecretNodes() {
    ['sbg', 'shl', 'sdr'].forEach(function (k) { var x = document.getElementById(k); if (x && x.parentNode) x.parentNode.removeChild(x); });
    if (secPlace) { window.removeEventListener('resize', secPlace); secPlace = null; }
    if (secRO) { secRO.disconnect(); secRO = null; }
    document.body.classList.remove('sbg-on', 'sdr-closed', 'sdr-open');
  }
  function clearSecretLayer() { removeSecretNodes(); secCtx = null; }
  function applySecretLayer(c, withHot) { secCtx = { c: c, withHot: withHot }; buildSecretLayer(); }
  // 画面が縦長(スマホ)のときは、スマホ用の背景と「押す場所」を使う。無ければPC用を使う。
  if (window.matchMedia) {
    var mqp = window.matchMedia('(orientation: portrait)');
    var onOri = function () { if (secCtx) buildSecretLayer(); };
    if (mqp.addEventListener) mqp.addEventListener('change', onOri); else if (mqp.addListener) mqp.addListener(onOri);
  }
  function buildSecretLayer() {
    removeSecretNodes();
    if (!secCtx) return;
    var c = secCtx.c, withHot = secCtx.withHot, s = c.secret; if (!s) return;
    var sp = window.innerHeight > window.innerWidth && s.bgSp;
    var bgUrl = sp ? s.bgSp : s.bg, hot = sp ? s.hotSp : s.hot;
    // スマホ(縦長)でPC用の背景を使うとき、画面の真ん中に来る場所。決めていなければ「押す場所」を真ん中にする。
    var focus = null, zoom = 1;
    if (window.innerHeight > window.innerWidth) { focus = s.focusSp || hot || null; zoom = s.zoomSp > 1 ? Math.min(3, s.zoomSp) : 1; }
    if (!bgUrl) return;
    var bg = document.createElement('div'); bg.id = 'sbg'; bg.className = 'sbg';
    bg.innerHTML = '<div class="sbi"><img src="' + esc(bgUrl) + '" alt=""></div>';
    document.body.appendChild(bg); document.body.classList.add('sbg-on');
    var im = bg.querySelector('img'), box1 = bg.querySelector('.sbi'), box2 = null, layer = null, portrait = window.innerHeight > window.innerWidth;
    if (withHot && hot) {
      layer = document.createElement('div'); layer.id = 'shl'; layer.className = 'shl';
      layer.innerHTML = '<div class="sbi"><a id="sh" class="sh' + (s.hint === 'none' || s.hotFx === 'tap' ? '' : ' tw') + (s.hotFx === 'noring' ? ' fx-noring' : s.hotFx === 'glow' ? ' fx-glow' : s.hotFx === 'tap' ? ' fx-tap' : '') + '" href="#/s/' + encodeURIComponent(c.id) + '" aria-label="もうひとつのページ" style="left:' + (hot.x * 100) + '%;top:' + (hot.y * 100) + '%">' +
        '<i class="glow"></i><i class="rb"></i><i class="st s1"></i><i class="st s2"></i><i class="st s3"></i><i class="st s4"></i></a></div>';
      document.body.appendChild(layer); box2 = layer.querySelector('.sbi');
      if (s.hotFx === 'tap') {
        var ta = layer.querySelector('#sh');
        ta.addEventListener('click', function (ev) {
          ev.preventDefault();
          if (ta.classList.contains('pop')) return;
          ta.classList.add('pop');
          setTimeout(function () { location.hash = '#/s/' + encodeURIComponent(c.id); }, 800);
        });
      }
    }
    // スマホ(縦長)では、最初は絵だけを全面で見せる。カードは、「▼」で開閉する。入口があるときは自動で閉じ、無いときは「閉じる」を選んだときだけ閉じる。
    if (withHot && portrait && s.drawer !== 'open' && (hot || s.drawer === 'closed')) addDrawer();
    function addDrawer() {
      var jb = app.querySelector('.jbook'), gal = jb && jb.querySelector('.gal'); if (!gal) return;
      document.body.classList.add('sdr-closed');
      var tab = document.createElement('button'); tab.type = 'button'; tab.id = 'sdr'; tab.className = 'sdr-tab';
      tab.setAttribute('aria-expanded', 'false'); tab.setAttribute('aria-label', '詳しく見る'); tab.innerHTML = '<span aria-hidden="true">▼</span>';
      gal.appendChild(tab);
      var set = function (open) {
        document.body.classList.toggle('sdr-closed', !open); document.body.classList.toggle('sdr-open', open);
        tab.setAttribute('aria-expanded', open ? 'true' : 'false'); tab.setAttribute('aria-label', open ? '閉じて、絵を見る' : '詳しく見る');
        tab.firstChild.textContent = open ? '▲' : '▼';
        window.scrollTo(0, 0);
      };
      tab.onclick = function () { set(!document.body.classList.contains('sdr-open')); };
      // 閉じているときは、小さなカードのどこを押しても下に開く
      jb.addEventListener('click', function (e) { if (document.body.classList.contains('sdr-closed') && e.target !== tab && !tab.contains(e.target)) set(true); });
      var y0 = null;
      jb.addEventListener('touchstart', function (e) { y0 = e.touches[0].clientY; }, { passive: true });
      jb.addEventListener('touchend', function (e) {
        if (y0 === null) return; var dy = e.changedTouches[0].clientY - y0; y0 = null;
        var open = document.body.classList.contains('sdr-open');
        if (!open && dy > 30) set(true); else if (open && dy < -60 && window.pageYOffset < 5) set(false);
      });
    }
    // 画像は「画面いっぱいに、はみ出す分は切る」大きさ。入口は同じ大きさの箱の中に置くので、画面の大きさが変わっても絵の同じ場所に重なる。
    secPlace = function () {
      if (!im.naturalWidth) return;
      var r = bg.getBoundingClientRect(), sc = Math.max(r.width / im.naturalWidth, r.height / im.naturalHeight) * zoom;
      var dw = im.naturalWidth * sc, dh = im.naturalHeight * sc, fx = focus ? focus.x : 0.5, fy = focus ? focus.y : 0.5;
      var ox = Math.min(0, Math.max(r.width - dw, r.width / 2 - fx * dw)), oy = Math.min(0, Math.max(r.height - dh, r.height / 2 - fy * dh));
      [box1, box2].forEach(function (b) { if (b) { b.style.width = dw + 'px'; b.style.height = dh + 'px'; b.style.left = ox + 'px'; b.style.top = oy + 'px'; b.style.transform = 'none'; } });
    };
    if (im.complete) secPlace(); else im.addEventListener('load', secPlace);
    window.addEventListener('resize', secPlace);
    if (window.ResizeObserver) { secRO = new ResizeObserver(secPlace); secRO.observe(bg); }
  }
  function renderSecret(id) {
    var c = null;
    D.characters.forEach(function (x) { if (x.id === id) c = x; });
    if (!c || !c.secret || !c.secret.images.length) { location.replace('#/'); return; }
    var s = c.secret;
    setNav('all'); setTitle(s.title || c.name);
    cur = { name: c.name, images: s.images }; idx = 0;
    app.innerHTML = '<button class="back" id="bk" type="button">‹ もどる</button>' +
      '<div class="sec-head"><div class="dwork">SECRET</div><h2 class="dname">' + esc(s.title || c.name) + '</h2></div>' +
      '<div class="sgrid">' + s.images.map(function (m, i) {
        return '<button type="button" class="sth" data-i="' + i + '" aria-label="画像' + (i + 1) + 'を拡大"><img src="' + esc(m.thumb) + '" alt="" loading="lazy"></button>';
      }).join('') + '</div>';
    document.getElementById('bk').onclick = function () {
      if (cameFrom === 'c' && history.length > 1) history.back(); else location.hash = '#/c/' + encodeURIComponent(c.id);
    };
    Array.prototype.forEach.call(document.querySelectorAll('.sth'), function (b) {
      b.onclick = function () { idx = Number(b.getAttribute('data-i')); openLb(b); };
    });
    applySecretLayer(c, false);
    window.scrollTo(0, 0);
  }

  function copyText(text, el, ok, ng) {
    var done = function (good) { el.textContent = good ? ok : ng; el.style.color = good ? '#9fd8b0' : '#e8a0a0'; };
    var fallback = function () {
      try {
        var ta = document.createElement('textarea');
        ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.select();
        var r = document.execCommand('copy'); ta.remove(); done(r);
      } catch (e) { done(false); }
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(function () { done(true); }, fallback);
    else fallback();
  }

  var lb = document.getElementById('lb'), lbi = document.getElementById('lbi');
  function lbShow() {
    lbi.src = cur.images[idx].full; lbi.alt = cur.name + ' ' + (idx + 1);
    document.getElementById('lbn').textContent = (idx + 1) + ' / ' + cur.images.length;
    var one = cur.images.length < 2;
    document.getElementById('lbp').style.display = one ? 'none' : '';
    document.getElementById('lbnx').style.display = one ? 'none' : '';
  }
  function openLb(from) { lastFocus = from; lb.classList.add('on'); lbShow(); document.getElementById('lbx').focus(); document.body.style.overflow = 'hidden'; }
  function closeLb() {
    lb.classList.remove('on'); document.body.style.overflow = '';
    var im = document.getElementById('im');
    if (im && cur) { im.src = cur.images[idx].full; document.getElementById('pn').textContent = (idx + 1) + ' / ' + cur.images.length; }
    if (lastFocus) lastFocus.focus();
  }
  document.getElementById('lbx').onclick = closeLb;
  lb.onclick = function (e) { if (e.target === lb) closeLb(); };
  document.getElementById('lbp').onclick = function () { idx = (idx - 1 + cur.images.length) % cur.images.length; lbShow(); };
  document.getElementById('lbnx').onclick = function () { idx = (idx + 1) % cur.images.length; lbShow(); };
  document.addEventListener('keydown', function (e) {
    if (!lb.classList.contains('on')) return;
    if (e.key === 'Escape') closeLb();
    if (cur.images.length > 1 && e.key === 'ArrowLeft') document.getElementById('lbp').click();
    if (cur.images.length > 1 && e.key === 'ArrowRight') document.getElementById('lbnx').click();
  });

  /* ===== ホーム画面(表紙): 最初の1回だけ ===== */
  var seenMem = false;
  function getSeen() { try { return seenMem || sessionStorage.getItem('yoru-oc-seen') === '1'; } catch (e) { return seenMem; } }
  function setSeen() { seenMem = true; try { sessionStorage.setItem('yoru-oc-seen', '1'); } catch (e) { /* 無視 */ } }
  function hideCover(fade) {
    var el = document.getElementById('cover'); document.body.classList.remove('cover-on');
    if (!el) return;
    if (el._unplace) el._unplace();
    if (fade) { el.classList.add('out'); setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 650); }
    else el.parentNode.removeChild(el);
  }
  function goTop() {
    if (lb.classList.contains('on')) { lb.classList.remove('on'); document.body.style.overflow = ''; }
    clearSecretLayer();
    showCover(true);
  }
  function showCover(fromTop) {
    if (document.getElementById('cover')) return;
    var cv = D.site.cover || {};
    var el = document.createElement('div');
    el.id = 'cover'; el.className = 'cover'; el.setAttribute('role', 'region'); el.setAttribute('aria-label', 'ホーム');
    var hot = cv.image && (cv.hot || cv.hotSp), showBtn = !hot || cv.showButton === true;
    var tp = cv.textPos === 'middle' || cv.textPos === 'top' ? cv.textPos : '';
    if (tp) el.classList.add('cv-tp-' + tp);
    var label = hot ? ((cv.button && cv.button !== 'ENTER') ? cv.button : 'Tap Here') : (cv.button || 'ENTER');
    el.innerHTML = (cv.image ? '<img class="cv-img" src="' + esc(cv.image) + '" alt="">' : '') +
      (hot ? '<button type="button" class="cv-hot" id="cvh" aria-label="' + esc(label) + '"><span></span><em class="cv-tap" aria-hidden="true">' + esc(label) + '</em></button>' : '') +
      '<div class="cv-in"><div class="cv-title">' + esc(D.site.title) + '</div>' + (cv.tagline ? '<p class="cv-tag">' + esc(cv.tagline) + '</p>' : '') +
      (showBtn ? '<button type="button" class="cv-btn" id="cvb">' + esc(label) + '</button>' : '') + '</div>';
    document.body.appendChild(el); document.body.classList.add('cover-on');
    var go = function () {
      window.removeEventListener('resize', place); setSeen(); hideCover(true);
      if (fromTop === true && (location.hash || '#/') !== '#/') location.hash = '#/'; else route();
      window.scrollTo(0, 0);
    };
    var place = function () {
      var im = el.querySelector('.cv-img'), h = document.getElementById('cvh');
      if (!im || !im.naturalWidth) return;
      var nw = im.naturalWidth, nh = im.naturalHeight, portrait = window.innerHeight > window.innerWidth;
      var hp = portrait ? (cv.hotSp || cv.hot) : (cv.hot || cv.hotSp);
      // スマホ(縦長)は、決めた場所が画面の真ん中に来るように、絵を動かして、近づける。
      if (portrait) {
        var cr = el.getBoundingClientRect(), z = cv.zoomSp > 1 ? Math.min(3, cv.zoomSp) : 1, sc0 = Math.max(cr.width / nw, cr.height / nh) * z;
        var dw0 = nw * sc0, dh0 = nh * sc0, f = cv.focusSp || (z > 1 ? hp : null) || { x: 0.5, y: 0.5 };
        var ox = Math.min(0, Math.max(cr.width - dw0, cr.width / 2 - f.x * dw0)), oy = Math.min(0, Math.max(cr.height - dh0, cr.height / 2 - f.y * dh0));
        im.style.cssText = 'inset:auto;left:' + ox + 'px;top:' + oy + 'px;width:' + dw0 + 'px;height:' + dh0 + 'px;max-width:none;transform:none;object-fit:fill';
      } else im.style.cssText = '';
      if (!h || !hp) return;
      var r = im.getBoundingClientRect();
      var fit = getComputedStyle(im).objectFit, sc = fit === 'contain' ? Math.min(r.width / nw, r.height / nh) : Math.max(r.width / nw, r.height / nh);
      var dw = nw * sc, dh = nh * sc;
      h.style.left = (r.left + (r.width - dw) / 2 + hp.x * dw) + 'px';
      h.style.top = (r.top + (r.height - dh) / 2 + hp.y * dh) + 'px';
      h.style.visibility = 'visible';
    };
    if (hot) {
      // 押すと、星がきらきらと広がってから、先へ進む。
      var hb = document.getElementById('cvh'), going = false;
      hb.onclick = function () {
        if (going) return; going = true;
        var calm = window.matchMedia && matchMedia('(prefers-reduced-motion:reduce)').matches;
        if (calm) { go(); return; }
        hb.classList.add('pop');
        var n = 9, html = '';
        for (var i = 0; i < n; i++) {
          var a = (i / n) * Math.PI * 2 + (i % 2 ? 0.25 : -0.15), r = 46 + (i % 3) * 16;
          html += '<i class="cvs" style="--dx:' + Math.round(Math.cos(a) * r) + 'px;--dy:' + Math.round(Math.sin(a) * r) + 'px;--sz:' + (9 + (i % 4) * 4) + 'px;animation-delay:' + (i * 40) + 'ms"></i>';
        }
        hb.insertAdjacentHTML('beforeend', html);
        setTimeout(go, 950);
      };
    }
    var im0 = el.querySelector('.cv-img');
    if (im0) {
      if (im0.complete) place(); else im0.addEventListener('load', place);
      window.addEventListener('resize', place);
      if (window.ResizeObserver) { el._ro = new ResizeObserver(place); el._ro.observe(el); }
    }
    var b = document.getElementById('cvb');
    if (b) { b.onclick = go; b.focus(); } else if (hot) document.getElementById('cvh').focus();
    el._unplace = function () { window.removeEventListener('resize', place); if (el._ro) el._ro.disconnect(); };
  }

  function route() {
    if (!D) return;
    var h0 = location.hash || '#/';
    if (h0 === '#/' || h0 === '#') {
      if (!getSeen() && D.site.cover && D.site.cover.use) { showCover(); return; }
    }
    setSeen(); if (document.getElementById('cover')) hideCover();
    clearSecretLayer();
    if (lb.classList.contains('on')) { lb.classList.remove('on'); document.body.style.overflow = ''; }
    var h = location.hash || '#/';
    var m = h.match(/^#\/(c|w|s|p)\/([^/]+)$/);
    var name = m ? m[1] : h === '#/works' ? 'works' : h === '#/prompts' ? 'prompts' : h === '#/about' ? 'about' : 'list';
    cameFrom = route0;
    route0 = name;
    onList = false;
    if (m && m[1] === 'c') renderDetail(decodeURIComponent(m[2]));
    else if (m && m[1] === 's') renderSecret(decodeURIComponent(m[2]));
    else if (m && m[1] === 'w') renderWork(decodeURIComponent(m[2]));
    else if (m && m[1] === 'p') renderScene(decodeURIComponent(m[2]));
    else if (name === 'prompts') {
      setNav('prompts'); setTitle('PROMPTS'); app.innerHTML = scenesHTML(); window.scrollTo(0, 0);
    }
    else if (name === 'works') {
      setNav('works'); setTitle('WORLDS');
      app.innerHTML = '<h2 class="sec-title">WORLDS</h2>' + (D.works.length ? '<div class="works">' + worksHTML() + '</div>' : '<div class="empty"><p>作品はまだありません。</p></div>');
      window.scrollTo(0, 0);
    } else if (name === 'about') {
      setNav('about'); setTitle('ABOUT');
      app.innerHTML = '<h2 class="sec-title">ABOUT</h2>' + aboutHTML();
      window.scrollTo(0, 0);
    } else { renderList(); onList = true; }
  }

  /* ===== 星(まばら・ゆっくり瞬く・まれに流れ星) ===== */
  (function stars() {
    var cv = document.getElementById('stars'), ctx = cv.getContext('2d');
    var mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    var stars = [], W = 0, H = 0, shoot = null, nextShoot = 0, last = 0;
    function build() {
      var dpr = window.devicePixelRatio || 1; W = innerWidth; H = innerHeight;
      cv.width = W * dpr; cv.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      var s = 20261115, r = function () { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
      var n = Math.round(W * H / 9000); stars = [];
      for (var i = 0; i < n; i++) {
        var big = r() > 0.93;
        stars.push({ x: r() * W, y: r() * H, rad: big ? 1.1 + r() * 0.5 : 0.4 + r() * 0.5, a: big ? 0.55 + r() * 0.3 : 0.2 + r() * 0.4, gold: r() > 0.85,
          tw: r() < 0.4, ph: r() * 6.283, sp: 6.283 / (6 + r() * 9), amp: 0.45 + r() * 0.35 });
      }
    }
    function frame(t) {
      ctx.clearRect(0, 0, W, H);
      for (var i = 0; i < stars.length; i++) {
        var o = stars[i], a = o.a;
        if (o.tw && !mq.matches) a = o.a * (1 - o.amp + o.amp * (0.5 + 0.5 * Math.sin(t / 1000 * o.sp + o.ph)));
        ctx.beginPath(); ctx.arc(o.x, o.y, o.rad, 0, 7);
        ctx.fillStyle = (o.gold ? 'rgba(201,185,138,' : 'rgba(238,234,244,') + a.toFixed(3) + ')'; ctx.fill();
      }
      if (shoot) {
        var p = (t - shoot.t0) / shoot.dur;
        if (p >= 1) { shoot = null; return; }
        var e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2, d = shoot.len * e;
        var x = shoot.x - Math.cos(shoot.ang) * d, y = shoot.y + Math.sin(shoot.ang) * d;
        var tail = shoot.tail * (1 - Math.abs(p - 0.5) * 1.2), fade = Math.sin(Math.PI * p);
        var tx = x + Math.cos(shoot.ang) * tail, ty = y - Math.sin(shoot.ang) * tail;
        var g = ctx.createLinearGradient(x, y, tx, ty);
        g.addColorStop(0, 'rgba(238,234,244,' + (0.9 * fade) + ')'); g.addColorStop(1, 'rgba(238,234,244,0)');
        ctx.strokeStyle = g; ctx.lineWidth = 1.4; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(tx, ty); ctx.stroke();
        ctx.beginPath(); ctx.arc(x, y, 1.5, 0, 7); ctx.fillStyle = 'rgba(255,252,240,' + fade + ')'; ctx.fill();
      }
    }
    function launch(t) {
      shoot = { t0: t, dur: 1300, x: W * (0.55 + Math.random() * 0.4), y: H * (0.05 + Math.random() * 0.3), ang: (18 + Math.random() * 14) * Math.PI / 180,
        len: Math.min(W, 520) * (0.45 + Math.random() * 0.2), tail: 90 + Math.random() * 50 };
    }
    function loop(t) {
      if (!document.hidden && t - last > 38) {
        last = t;
        if (!mq.matches && !shoot && t > nextShoot) { launch(t); nextShoot = t + 45000 + Math.random() * 60000; }
        frame(t);
      }
      requestAnimationFrame(loop);
    }
    build(); nextShoot = performance.now() + 12000; frame(0); requestAnimationFrame(loop);
    addEventListener('resize', function () { build(); frame(performance.now()); });
  })();

  /* ===== 今日の月 ===== */
  (function moon() {
    var el = document.getElementById('moonbar'); if (!el) return;
    var m = moonAt(Date.now());
    el.innerHTML = m.svg + '<span>MOON <b>' + m.name + '</b> ・ 月齢 ' + m.age.toFixed(1) + '</span>';
  })();
})();
