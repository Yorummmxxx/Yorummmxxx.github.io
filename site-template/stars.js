/* 星図の星の位置を決める部分。公開サイトと編集画面で同じものを使います */
(function () {
  'use strict';
  function hash(str) { var h = 2166136261; str = String(str); for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h >>> 0; }
  function rnd(seed) { var q = seed >>> 0; return function () { q = (q * 1664525 + 1013904223) % 4294967296; return q / 4294967296; }; }
  var SHAPES = {
    1: [{ p: [[0, 0]], l: [] }],
    2: [{ p: [[-.6, .3], [.55, -.3]], l: [[0, 1]] }, { p: [[-.45, -.45], [.4, .5]], l: [[0, 1]] }, { p: [[-.1, -.55], [.1, .5]], l: [[0, 1]] }],
    3: [{ p: [[-.55, .4], [.55, .4], [0, -.5]], l: [[0, 1], [1, 2], [2, 0]] }, { p: [[-.65, -.3], [0, .35], [.65, -.5]], l: [[0, 1], [1, 2]] }, { p: [[-.5, -.5], [-.5, .4], [.55, .5]], l: [[0, 1], [1, 2]] }, { p: [[-.6, .05], [.05, -.15], [.6, .45]], l: [[0, 1], [1, 2]] }],
    4: [{ p: [[-.7, -.2], [-.35, .35], [.1, -.3], [.6, .3]], l: [[0, 1], [1, 2], [2, 3]] }, { p: [[0, -.6], [.55, 0], [0, .6], [-.55, 0]], l: [[0, 1], [1, 2], [2, 3], [3, 0]] }, { p: [[-.55, -.4], [.55, -.4], [0, -.05], [0, .55]], l: [[0, 2], [1, 2], [2, 3]] }, { p: [[-.6, .3], [-.1, .15], [.15, -.5], [.6, -.1]], l: [[0, 1], [1, 2], [2, 3], [3, 1]] }],
    5: [{ p: [[-.7, .1], [-.3, -.2], [.1, .05], [.4, -.4], [.7, .3]], l: [[0, 1], [1, 2], [2, 3], [3, 4]] }, { p: [[0, -.6], [.6, -.1], [.35, .55], [-.35, .55], [-.6, -.1]], l: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 0]] }, { p: [[0, .5], [0, 0], [-.5, -.45], [.5, -.45], [.05, -.6]], l: [[0, 1], [1, 2], [1, 3], [1, 4]] }, { p: [[-.6, .45], [-.2, .1], [.2, .3], [.5, -.1], [.1, -.5]], l: [[0, 1], [1, 2], [2, 3], [3, 4], [1, 4]] }]
  };
  // 手動で決めた星の位置を重ねる(決めていないキャラは自動の位置のまま)
  function manual(pg, res) {
    var m = pg.layout; if (!m || typeof m !== 'object') return res;
    var c = pg.chars.map(function (ch, k) {
      var p = m[ch.id]; if (!Array.isArray(p)) return res.c[k];
      var dx = Number(p[0]) - 0.5, dy = Number(p[1]) - 0.5; if (!isFinite(dx) || !isFinite(dy)) return res.c[k];
      var dd = Math.hypot(dx, dy); if (dd > 0.42) { dx *= 0.42 / dd; dy *= 0.42 / dd; }
      return [400 + dx * 800, 400 + dy * 800];
    });
    var n = c.length, l = [], e = [];
    if (!res.dust) {
      var inn = [0];
      while (inn.length < n) {
        var b = null;
        for (var a = 0; a < inn.length; a++) for (var j = 0; j < n; j++) if (inn.indexOf(j) < 0) { var d = Math.hypot(c[inn[a]][0] - c[j][0], c[inn[a]][1] - c[j][1]); if (!b || d < b[0]) b = [d, inn[a], j]; }
        l.push([b[1], b[2]]); inn.push(b[2]);
      }
      var r = rnd(hash(pg.id) + 77), t = 0;
      while (e.length < 4 && t++ < 300) {
        var aa = r() * 6.283, dd2 = 150 + r() * 190, qq = [400 + Math.cos(aa) * dd2, 400 + Math.sin(aa) * dd2];
        if (c.every(function (o) { return Math.hypot(o[0] - qq[0], o[1] - qq[1]) > 110; })) e.push(qq);
      }
    }
    return { c: c, l: l, e: e, lab: res.lab, dust: res.dust };
  }
  function auto(P, pi) {
    var pg = P[pi], n = pg.chars.length, r = rnd(hash(pg.id) + n * 31), c = [], lines = [], e = [], lab = [400, 150];
    if (pg.style === 'dust') {
      var sc = n > 6 ? 205 : 150;
      for (var k = 0; k < n; k++) { var rr = 64 + Math.sqrt((k + .5) / n) * sc, th = k * 2.39996 + r() * .6; c.push([400 + Math.cos(th) * rr, 400 + Math.sin(th) * rr]); }
      if (n > 5) lab = [400, 92];
      return { c: c, l: [], e: [], lab: lab, dust: true };
    }
    var occ = 0; for (var i = 0; i < pi; i++) if (P[i].style !== 'dust' && P[i].chars.length === n) occ++;
    var pts, Ls, S = n <= 2 ? 230 : 250;
    if (SHAPES[n]) { var T = SHAPES[n][occ % SHAPES[n].length]; pts = T.p; Ls = T.l; }
    else {
      pts = []; var t = 0;
      while (pts.length < n && t++ < 4000) { var q = [(r() * 2 - 1) * .85, (r() * 2 - 1) * .7]; if (pts.every(function (o) { return Math.hypot(o[0] - q[0], o[1] - q[1]) > (n > 7 ? .36 : .45); })) pts.push(q); }
      while (pts.length < n) pts.push([(r() * 2 - 1) * .85, (r() * 2 - 1) * .7]);
      Ls = []; var inn = [0];
      while (inn.length < n) {
        var b = null;
        for (var a = 0; a < inn.length; a++) for (var j = 0; j < n; j++) if (inn.indexOf(j) < 0) { var d = Math.hypot(pts[inn[a]][0] - pts[j][0], pts[inn[a]][1] - pts[j][1]); if (!b || d < b[0]) b = [d, inn[a], j]; }
        Ls.push([b[1], b[2]]); inn.push(b[2]);
      }
    }
    var mx = r() < .5 ? -1 : 1, ang = (r() * 2 - 1) * (n >= 6 ? 0 : .28), co = Math.cos(ang), si = Math.sin(ang);
    c = pts.map(function (p) { var x = p[0] * mx; return [400 + (x * co - p[1] * si) * S, 400 + (x * si + p[1] * co) * S * .95]; });
    var tries = 0;
    while (e.length < 4 && tries++ < 300) {
      var aa = r() * 6.283, dd = 150 + r() * 190, qq = [400 + Math.cos(aa) * dd, 400 + Math.sin(aa) * dd];
      if (c.every(function (o) { return Math.hypot(o[0] - qq[0], o[1] - qq[1]) > 110; })) e.push(qq);
    }
    return { c: c, l: Ls, e: e, lab: lab, dust: false };
  }
  window.YoruStars = { auto: auto, manual: manual };
})();
