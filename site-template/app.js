(function () {
  'use strict';
  var app = document.getElementById('app');
  var D = null;
  var state = { work: 'all', q: '' };
  var onList = false, listScroll = 0, route0 = '', cameFrom = '';
  var cur = null, idx = 0, lastFocus = null;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; });
  }
  function safeUrl(u) { return /^https?:\/\//i.test(u || '') ? u : ''; }
  function wname(id) { for (var i = 0; i < D.works.length; i++) if (D.works[i].id === id) return D.works[i].name; return ''; }
  function setNav(k) {
    ['all', 'works', 'about'].forEach(function (x) {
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
    document.getElementById('logo').textContent = D.site.title;
    document.getElementById('foot').textContent = '© ' + (D.site.authorName || D.site.title);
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
  function aboutHTML() {
    var x = safeUrl(D.site.xUrl);
    return '<div class="author">' + (D.site.authorName ? '<p><b>' + esc(D.site.authorName) + '</b></p>' : '') +
      (D.site.authorBio ? '<p>' + esc(D.site.authorBio) + '</p>' : '') +
      (x ? '<p><a href="' + esc(x) + '" target="_blank" rel="noopener noreferrer">Xはこちら</a></p>' : '') + '</div>';
  }

  function renderList() {
    setNav('all'); setTitle('');
    var hasNone = D.characters.some(function (c) { return !c.work; });
    var chips = '<button class="chip" data-w="all">すべて</button>' +
      D.works.map(function (w) { return '<button class="chip" data-w="' + esc(w.id) + '">' + esc(w.name) + '</button>'; }).join('') +
      (hasNone && D.works.length ? '<button class="chip" data-w="none">その他</button>' : '');
    app.innerHTML = (D.site.intro ? '<p class="intro">' + esc(D.site.intro) + '</p>' : '') +
      '<div class="controls"><div class="chips" role="group" aria-label="作品で絞り込み">' + chips + '</div>' +
      '<div class="search"><input id="q" type="search" placeholder="キャラ名で検索" aria-label="キャラ名で検索" value="' + esc(state.q) + '"><span class="count" id="cnt"></span></div></div>' +
      '<div id="res"></div>' +
      (D.works.length ? '<h2 class="sec-title">WORLDS</h2><div class="works">' + worksHTML() + '</div>' : '') +
      '<h2 class="sec-title">ABOUT</h2>' + aboutHTML();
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
    var many = c.images.length > 1;
    var wn = c.work ? wname(c.work) : '';
    app.innerHTML = '<button class="back" id="bk" type="button">‹ 一覧へ</button>' +
      '<div class="detail"><div class="gal"><div class="stage">' +
      (c.images.length ? '<button class="zoom" id="zm" type="button" aria-label="画像を拡大"><img id="im" alt=""></button>' : '<span class="count">画像はまだありません</span>') + '</div>' +
      (many ? '<div class="pager"><button id="pv" type="button" aria-label="前の画像">‹ 前へ</button><span id="pn"></span><button id="nx" type="button" aria-label="次の画像">次へ ›</button></div>' : (c.images.length ? '<div class="pager"><span id="pn"></span></div>' : '')) + '</div>' +
      '<div><div class="crumb"><a href="#/">ARCHIVE</a>' + (wn ? ' <span aria-hidden="true">›</span> <a href="#/w/' + esc(c.work) + '">' + esc(wn) + '</a>' : '') + '</div>' +
      '<h2 class="dname">' + esc(c.name) + (c.draft ? '<span class="badge">下書き</span>' : '') + '</h2>' +
      (c.en ? '<div class="den">' + esc(c.en) + '</div>' : '') + (c.title ? '<p class="dtitle">' + esc(c.title) + '</p>' : '') +
      (c.profile.length ? '<dl class="prof">' + c.profile.map(function (p) { return '<div class="row">' + (p.k ? '<dt>' + esc(p.k) + '</dt>' : '') + '<dd>' + esc(p.v) + '</dd></div>'; }).join('') + '</dl>' : '') +
      (c.prompt ? '<details class="prompt"><summary>CHARACTER PROMPT / キャラプロンプト</summary><div class="body"><pre id="pt">' + esc(c.prompt) + '</pre><button class="copy" id="cp" type="button">コピー</button><span class="status" id="st" role="status" aria-live="polite"></span></div></details>' : '') +
      '<div class="links">' + c.links.map(function (l) { return '<a href="' + esc(safeUrl(l.url)) + '" target="_blank" rel="noopener noreferrer">' + esc(l.label) + ' ↗</a>'; }).join('') +
      '<button id="cu" type="button">このキャラのURLをコピー</button><span class="status" id="cus" role="status" aria-live="polite"></span></div></div></div>';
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
    var cp = document.getElementById('cp');
    if (cp) cp.onclick = function () { copyText(c.prompt, document.getElementById('st'), 'コピーしました', 'コピーできませんでした。本文を長押しして選択してください'); };
    document.getElementById('cu').onclick = function () {
      var u = new URL('c/' + c.id + '/', document.baseURI).href;
      copyText(u, document.getElementById('cus'), 'URLをコピーしました', 'コピーできませんでした: ' + u);
    };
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

  function route() {
    if (!D) return;
    if (lb.classList.contains('on')) { lb.classList.remove('on'); document.body.style.overflow = ''; }
    var h = location.hash || '#/';
    var m = h.match(/^#\/(c|w)\/([^/]+)$/);
    var name = m ? m[1] : h === '#/works' ? 'works' : h === '#/about' ? 'about' : 'list';
    cameFrom = route0;
    route0 = name;
    onList = false;
    if (m && m[1] === 'c') renderDetail(decodeURIComponent(m[2]));
    else if (m && m[1] === 'w') renderWork(decodeURIComponent(m[2]));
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

  /* ===== 月の満ち欠け(日付から計算。通信なし) ===== */
  (function moon() {
    var el = document.getElementById('moonbar'); if (!el) return;
    var SYN = 29.530588853, REF = Date.UTC(2000, 0, 6, 18, 14);
    var names = ['新月', '三日月', '上弦の月', '十三夜ごろ', '満月', '十八夜ごろ', '下弦の月', '有明の月'];
    var age = ((Date.now() - REF) / 86400000) % SYN; if (age < 0) age += SYN;
    var p = age / SYN, R = 9, c = 10, k = Math.cos(2 * Math.PI * p), rx = Math.abs(k) * R, wax = p < 0.5;
    var s1 = wax ? 1 : 0, s2 = wax ? (k > 0 ? 0 : 1) : (k > 0 ? 1 : 0);
    var lit = 'M' + c + ' ' + (c - R) + 'A' + R + ' ' + R + ' 0 0 ' + s1 + ' ' + c + ' ' + (c + R) + 'A' + rx.toFixed(2) + ' ' + R + ' 0 0 ' + s2 + ' ' + c + ' ' + (c - R) + 'Z';
    var nm = names[Math.floor(((p + 1 / 16) % 1) * 8)];
    el.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="9" fill="#1b1830" stroke="rgba(201,185,138,.55)" stroke-width=".8"/><path d="' + lit + '" fill="#EEEAF4" opacity=".92"/></svg>' +
      '<span>MOON <b>' + nm + '</b> ・ 月齢 ' + age.toFixed(1) + '</span>';
  })();
})();
