'use strict';
// 編集データ(private/data.json)から、公開用のサイトを書き出す。
// 下書きは includeDrafts が true のとき(プレビュー)だけ含める。公開用(docs)には絶対に入れない。
const fs = require('fs');
const path = require('path');
const { checkWebp } = require('./webp-check.js');

const GENERATED = ['index.html', 'style.css', 'app.js', 'stars.js', 'data', 'images', 'c', 'og.webp', '.nojekyll'];

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}
function rmrf(p) {
  fs.rmSync(p, { recursive: true, force: true });
}
function normBase(u) {
  u = String(u || '').trim();
  if (!/^https?:\/\//i.test(u)) return '';
  return u.endsWith('/') ? u : u + '/';
}
function httpUrl(u) {
  u = String(u || '').trim();
  return /^https?:\/\//i.test(u) ? u : '';
}
function oneLine(s, n) {
  s = String(s || '').replace(/\s+/g, ' ').trim();
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}

function build({ data, imagesDir, outDir, templateDir, includeDrafts }) {
  const warnings = [];
  const isPub = (x) => includeDrafts || x.status === 'published';
  const site = data.site || {};
  const base = normBase(site.baseUrl);
  if (!base) warnings.push('公開サイトのURL(サイト設定)が未入力のため、Xで共有したときの画像は付きません。');

  fs.mkdirSync(outDir, { recursive: true });
  for (const name of GENERATED) rmrf(path.join(outDir, name));
  fs.mkdirSync(path.join(outDir, 'data'), { recursive: true });
  fs.mkdirSync(path.join(outDir, 'images'), { recursive: true });
  fs.mkdirSync(path.join(outDir, 'c'), { recursive: true });

  const works = (data.works || []).filter(isPub);
  const workIds = new Set(works.map((w) => w.id));
  const chars = (data.characters || []).filter(isPub);
  let skippedChars = (data.characters || []).length - chars.length;
  let skippedWorks = (data.works || []).length - works.length;
  let imageCount = 0;
  let hiddenPrompts = 0, hiddenChars = 0;

  const outChars = [];
  for (const c of chars) {
    const imgs = [];
    for (const im of (c.images || []).slice(0, 20)) {
      const full = im.id + '-full.webp';
      const thumb = im.id + '-thumb.webp';
      const fp = path.join(imagesDir, full);
      const tp = path.join(imagesDir, thumb);
      if (!fs.existsSync(fp) || !fs.existsSync(tp)) {
        warnings.push('「' + c.name + '」の画像が見つからないため、その1枚は書き出しませんでした。');
        continue;
      }
      checkWebp(fs.readFileSync(fp));
      checkWebp(fs.readFileSync(tp));
      fs.copyFileSync(fp, path.join(outDir, 'images', full));
      fs.copyFileSync(tp, path.join(outDir, 'images', thumb));
      imgs.push({ id: im.id, full: 'images/' + full, thumb: 'images/' + thumb, w: im.w || 0, h: im.h || 0 });
      imageCount++;
    }
    // ミニアイコン(任意)。無ければ公開側が表紙画像から丸く切り抜いて使う。
    let icon = '';
    if (c.icon && /^[a-f0-9]{8,32}$/.test(c.icon)) {
      const ip = path.join(imagesDir, c.icon + '-icon.webp');
      if (fs.existsSync(ip)) {
        checkWebp(fs.readFileSync(ip));
        fs.copyFileSync(ip, path.join(outDir, 'images', c.icon + '-icon.webp'));
        icon = 'images/' + c.icon + '-icon.webp';
        imageCount++;
      } else warnings.push('「' + c.name + '」のミニアイコンが見つからないため、表紙画像から自動で切り抜きます。');
    }
    // プロンプト枠: 「公開する」にした枠だけを書き出す。非公開の枠の中身は一切出力しない。
    const srcPrompts = Array.isArray(c.prompts) ? c.prompts : (String(c.prompt || '').trim() !== '' ? [{ label: '全文', body: String(c.prompt), pub: true }] : []);
    const prompts = srcPrompts
      .filter((q) => q && q.pub === true && String(q.body || '').trim() !== '')
      .slice(0, 30)
      .map((q) => ({ label: String(q.label || '').trim() || 'プロンプト', body: String(q.body) }));
    const hidden = srcPrompts.filter((q) => q && q.pub !== true && String(q.body || '').trim() !== '').length;
    if (hidden) { hiddenPrompts += hidden; hiddenChars++; }
    // 隠しページ(任意): 画像と背景を書き出す。公開サイトの一覧・星図・OGには出ない。
    let secret = null;
    const sc = c.secret;
    if (sc && typeof sc === 'object') {
      const useSec = sc.use === true, simgs = [];
      for (const im of (useSec ? (sc.images || []) : []).slice(0, 20)) {
        if (!im || !/^[a-f0-9]{8,32}$/.test(String(im.id))) continue;
        const sf = im.id + '-full.webp', st = im.id + '-thumb.webp';
        const sfp = path.join(imagesDir, sf), stp = path.join(imagesDir, st);
        if (!fs.existsSync(sfp) || !fs.existsSync(stp)) { warnings.push('「' + c.name + '」の隠しページの画像が見つからないため、その1枚は書き出しませんでした。'); continue; }
        checkWebp(fs.readFileSync(sfp)); checkWebp(fs.readFileSync(stp));
        fs.copyFileSync(sfp, path.join(outDir, 'images', sf)); fs.copyFileSync(stp, path.join(outDir, 'images', st));
        simgs.push({ id: im.id, full: 'images/' + sf, thumb: 'images/' + st, w: im.w || 0, h: im.h || 0 });
        imageCount++;
      }
      let sbg = '';
      if (sc.bg && /^[a-f0-9]{8,32}$/.test(String(sc.bg))) {
        const bp = path.join(imagesDir, sc.bg + '-cover.webp');
        if (fs.existsSync(bp)) {
          checkWebp(fs.readFileSync(bp));
          fs.copyFileSync(bp, path.join(outDir, 'images', sc.bg + '-cover.webp'));
          sbg = 'images/' + sc.bg + '-cover.webp';
          imageCount++;
        } else warnings.push('「' + c.name + '」の背景画像が見つからないため、背景は変えません。');
      }
      let sbgSp = '';
      if (sc.bgSp && /^[a-f0-9]{8,32}$/.test(String(sc.bgSp))) {
        const bsp = path.join(imagesDir, sc.bgSp + '-cover.webp');
        if (fs.existsSync(bsp)) {
          checkWebp(fs.readFileSync(bsp));
          fs.copyFileSync(bsp, path.join(outDir, 'images', sc.bgSp + '-cover.webp'));
          sbgSp = 'images/' + sc.bgSp + '-cover.webp';
          imageCount++;
        } else warnings.push('「' + c.name + '」のスマホ用の背景画像が見つからないため、スマホでもPC用の背景を使います。');
      }
      const okHot = (h) => h && Number.isFinite(h.x) && Number.isFinite(h.y);
      const shot = simgs.length && sbg && okHot(sc.hot) ? { x: clamp01(sc.hot.x, 0.5), y: clamp01(sc.hot.y, 0.5) } : null;
      const shotSp = simgs.length && sbgSp && okHot(sc.hotSp) ? { x: clamp01(sc.hotSp.x, 0.5), y: clamp01(sc.hotSp.y, 0.5) } : null;
      if (useSec) {
        if (!simgs.length) warnings.push('「' + c.name + '」の隠しページに画像がないため、隠しページは出していません。');
        else if (!shot && !shotSp) warnings.push('「' + c.name + '」の隠しページは、背景画像と「押す場所」が決まっていないため、入口がありません(直接のURLでだけ開けます)。');
        else if (sbgSp && !shotSp) warnings.push('「' + c.name + '」の隠しページは、スマホ用の背景はありますが、スマホ用の「押す場所」が決まっていないため、スマホでは入口がありません。');
      }
      if (simgs.length || sbg || sbgSp) {
      secret = { bg: sbg, hot: shot, bgSp: sbgSp, hotSp: shotSp, focusSp: okHot(sc.focusSp) ? { x: clamp01(sc.focusSp.x, 0.5), y: clamp01(sc.focusSp.y, 0.5) } : null, zoomSp: Number.isFinite(Number(sc.zoomSp)) ? Math.min(3, Math.max(1, Math.round(Number(sc.zoomSp) * 10) / 10)) : 1, title: oneLine(sc.title, 40), hint: sc.hint === 'none' ? 'none' : 'twinkle', hotFx: sc.hotFx === 'noring' || sc.hotFx === 'glow' || sc.hotFx === 'tap' ? sc.hotFx : '', drawer: sc.drawer === 'closed' || sc.drawer === 'open' ? sc.drawer : '', images: simgs };
      }
    }
    const observed = validDate(c.observed) ? c.observed : '';
    let work = c.workId && workIds.has(c.workId) ? c.workId : '';
    if (c.workId && !work) warnings.push('「' + c.name + '」の所属作品が下書きか未設定のため、作品なしで表示されます。');
    const cover = imgs.findIndex((i) => i.id === c.cover);
    const links = [];
    for (const l of c.links || []) {
      const u = httpUrl(l.url);
      if (u) links.push({ label: String(l.label || 'LINK'), url: u });
      else if (String(l.url || '').trim()) warnings.push('「' + c.name + '」のリンクはhttp(s)ではないため除きました。');
    }
    outChars.push({
      id: c.id,
      name: c.name || '',
      en: c.en || '',
      work,
      title: c.title || '',
      profile: (c.profile || []).filter((p) => String(p.v || '').trim() !== '').map((p) => ({ k: String(p.k || ''), v: String(p.v) })),
      prompts,
      observed,
      icon,
      secret: secret || undefined,
      links,
      images: imgs,
      cover: cover >= 0 ? cover : 0,
      focus: { x: clamp01(c.focus && c.focus.x, 0.5), y: clamp01(c.focus && c.focus.y, 0.25) },
      draft: includeDrafts && c.status !== 'published' ? true : undefined,
    });
  }

  if (hiddenPrompts) warnings.push('非公開のプロンプト ' + hiddenPrompts + ' 枠(' + hiddenChars + ' 人分)は書き出していません(意図どおりです)。');
  // 星の手動配置。書き出すキャラの分だけを、0〜1の数値だけで出す
  const cleanLayout = (w) => {
    if (!w.layout || typeof w.layout !== 'object' || Array.isArray(w.layout)) return undefined;
    const o = {};
    for (const c of outChars) {
      if (c.work !== w.id) continue;
      const p = w.layout[c.id];
      if (Array.isArray(p) && Number.isFinite(Number(p[0])) && Number.isFinite(Number(p[1]))) o[c.id] = [clamp01(p[0], 0.5), clamp01(p[1], 0.5)];
    }
    return Object.keys(o).length ? o : undefined;
  };
  // シーンプロンプト(配布ページ)。公開のものだけ。本文が空の項目は出さない
  const str = (v, max) => String(v == null ? '' : v).slice(0, max);
  const outScenes = (data.scenes || [])
    .filter((sc) => sc && (includeDrafts || sc.status === 'published'))
    .map((sc) => ({
      id: String(sc.id),
      title: str(sc.title, 200),
      summary: str(sc.summary, 500),
      note: str(sc.note, 3000),
      images: (Array.isArray(sc.images) ? sc.images : []).slice(0, 12).map((im) => {
        if (!im || !/^[a-f0-9]{8,32}$/.test(String(im.id))) return null;
        const full = im.id + '-full.webp', thumb = im.id + '-thumb.webp';
        const fp = path.join(imagesDir, full), tp = path.join(imagesDir, thumb);
        if (!fs.existsSync(fp) || !fs.existsSync(tp)) { warnings.push('シーン「' + str(sc.title, 60) + '」の見本画像が見つからないため、その1枚は書き出しませんでした。'); return null; }
        checkWebp(fs.readFileSync(fp)); checkWebp(fs.readFileSync(tp));
        fs.copyFileSync(fp, path.join(outDir, 'images', full)); fs.copyFileSync(tp, path.join(outDir, 'images', thumb));
        imageCount++;
        return { full: 'images/' + full, thumb: 'images/' + thumb, w: Number(im.w) || 0, h: Number(im.h) || 0 };
      }).filter(Boolean),
      items: (Array.isArray(sc.items) ? sc.items : [])
        .filter((it) => it && String(it.body || '').trim())
        .map((it) => ({ label: str(it.label, 200), body: str(it.body, 20000), note: str(it.note, 1000), opt: it.opt === true })),
      draft: includeDrafts && sc.status !== 'published' ? true : undefined,
    }))
    .filter((sc) => sc.items.length);
  const outWorks = works.map((w) => ({
    id: w.id,
    name: w.name || '',
    en: w.en || '',
    blurb: w.blurb || '',
    style: w.style === 'dust' ? 'dust' : 'constellation',
    sections: (w.sections || []).filter((s) => String(s.h || '').trim() || String(s.b || '').trim()),
    layout: cleanLayout(w),
    draft: includeDrafts && w.status !== 'published' ? true : undefined,
  }));

  // ホーム画面(表紙)。画像は任意。
  const cvIn = site.cover || {};
  let coverImg = '';
  if (cvIn.image && /^[a-f0-9]{8,32}$/.test(cvIn.image)) {
    const cp = path.join(imagesDir, cvIn.image + '-cover.webp');
    if (fs.existsSync(cp)) {
      checkWebp(fs.readFileSync(cp));
      fs.copyFileSync(cp, path.join(outDir, 'images', cvIn.image + '-cover.webp'));
      coverImg = 'images/' + cvIn.image + '-cover.webp';
      imageCount++;
    } else warnings.push('ホーム画像が見つからないため、画像なしの表紙になります。');
  }
  // タブのアイコン(任意)。WebPの小さな画像(256px)を使う。
  let siteIcon = '';
  if (site.icon && /^[a-f0-9]{8,32}$/.test(String(site.icon))) {
    const ip = path.join(imagesDir, site.icon + '-icon.webp');
    if (fs.existsSync(ip)) {
      checkWebp(fs.readFileSync(ip));
      fs.copyFileSync(ip, path.join(outDir, 'images', site.icon + '-icon.webp'));
      siteIcon = 'images/' + site.icon + '-icon.webp';
    } else warnings.push('タブのアイコンの画像が見つからないため、アイコンなしになります。');
  }
  const siteOut = {
    cover: { use: cvIn.use !== false, image: coverImg, button: oneLine(cvIn.button, 24) || 'ENTER', tagline: oneLine(cvIn.tagline, 80),
      hot: coverImg && cvIn.hot && Number.isFinite(cvIn.hot.x) && Number.isFinite(cvIn.hot.y) ? { x: clamp01(cvIn.hot.x, 0.5), y: clamp01(cvIn.hot.y, 0.5) } : null,
      hotSp: coverImg && cvIn.hotSp && Number.isFinite(cvIn.hotSp.x) && Number.isFinite(cvIn.hotSp.y) ? { x: clamp01(cvIn.hotSp.x, 0.5), y: clamp01(cvIn.hotSp.y, 0.5) } : null,
      focusSp: coverImg && cvIn.focusSp && Number.isFinite(cvIn.focusSp.x) && Number.isFinite(cvIn.focusSp.y) ? { x: clamp01(cvIn.focusSp.x, 0.5), y: clamp01(cvIn.focusSp.y, 0.5) } : null,
      zoomSp: Number.isFinite(Number(cvIn.zoomSp)) ? Math.min(3, Math.max(1, Math.round(Number(cvIn.zoomSp) * 10) / 10)) : 1,
      textPos: cvIn.textPos === 'middle' || cvIn.textPos === 'top' ? cvIn.textPos : 'bottom',
      showButton: cvIn.showButton === true },
    title: site.title || 'YORU.OC ARCHIVE',
    intro: site.intro || '',
    authorName: site.authorName || '',
    authorBio: site.authorBio || '',
    promptsIntro: str(site.promptsIntro, 1000),
    xUrl: httpUrl(site.xUrl),
    draft: includeDrafts ? true : undefined,
  };
  fs.writeFileSync(path.join(outDir, 'data', 'site.json'), JSON.stringify({ site: siteOut, works: outWorks, characters: outChars, scenes: outScenes }));

  // 共有画像
  let ogFile = '';
  const ogUp = site.shareImage && /^[a-f0-9]{8,32}$/.test(String(site.shareImage)) ? path.join(imagesDir, site.shareImage + '-og.webp') : '';
  if (base && ogUp && fs.existsSync(ogUp)) {
    checkWebp(fs.readFileSync(ogUp));
    fs.copyFileSync(ogUp, path.join(outDir, 'og.webp'));
    ogFile = 'og.webp';
  } else if (base && outChars.length) {
    const pick = outChars.find((c) => c.id === site.shareCharId && c.images.length) || outChars.find((c) => c.images.length);
    if (pick) {
      const im = pick.images[pick.cover] || pick.images[0];
      ogFile = im.full;
      fs.copyFileSync(path.join(outDir, im.full), path.join(outDir, 'og.webp'));
    }
  }

  const tpl = fs.readFileSync(path.join(templateDir, 'index.html'), 'utf8');
  const metaFor = (title, desc, url, img, iconHref) =>
    [
      iconHref ? '<link rel="icon" type="image/webp" href="' + esc(iconHref) + '">' : '',
      '<title>' + esc(title) + '</title>',
      '<meta name="description" content="' + esc(desc) + '">',
      '<meta property="og:type" content="website">',
      '<meta property="og:site_name" content="' + esc(siteOut.title) + '">',
      '<meta property="og:title" content="' + esc(title) + '">',
      '<meta property="og:description" content="' + esc(desc) + '">',
      url ? '<meta property="og:url" content="' + esc(url) + '">' : '',
      img ? '<meta property="og:image" content="' + esc(img) + '">' : '',
      '<meta name="twitter:card" content="' + (img ? 'summary_large_image' : 'summary') + '">',
      '<meta name="twitter:title" content="' + esc(title) + '">',
      '<meta name="twitter:description" content="' + esc(desc) + '">',
      img ? '<meta name="twitter:image" content="' + esc(img) + '">' : '',
    ].filter(Boolean).join('\n');

  const indexMeta = metaFor(siteOut.title, oneLine(siteOut.intro, 120) || siteOut.title, base, base && ogFile ? base + 'og.webp' : '', siteIcon);
  fs.writeFileSync(path.join(outDir, 'index.html'), tpl.replace('<!--META-->', indexMeta));
  fs.copyFileSync(path.join(templateDir, 'style.css'), path.join(outDir, 'style.css'));
  fs.copyFileSync(path.join(templateDir, 'app.js'), path.join(outDir, 'app.js'));
  fs.copyFileSync(path.join(templateDir, 'stars.js'), path.join(outDir, 'stars.js'));
  fs.writeFileSync(path.join(outDir, '.nojekyll'), '');

  // キャラ別ページ(Xのプレビュー用)。開くとすぐ本体のキャラ詳細へ移動する。
  for (const c of outChars) {
    const dir = path.join(outDir, 'c', c.id);
    fs.mkdirSync(dir, { recursive: true });
    const first = c.profile.length ? oneLine(c.profile[0].v, 100) : '';
    const desc = oneLine(c.title || first || siteOut.intro, 120) || siteOut.title;
    const img = base && c.images.length ? base + (c.images[c.cover] || c.images[0]).full : '';
    const meta = metaFor((c.name || 'キャラクター') + ' | ' + siteOut.title, desc, base ? base + 'c/' + c.id + '/' : '', img, siteIcon ? '../../' + siteIcon : '');
    const to = '../../#/c/' + c.id;
    const html =
      '<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">\n' +
      meta + '\n<meta http-equiv="refresh" content="0;url=' + to + '">\n' +
      '<script>location.replace(' + JSON.stringify(to) + ');</script></head><body><p><a href="' + to + '">' + esc(c.name) + 'のページへ</a></p></body></html>';
    fs.writeFileSync(path.join(dir, 'index.html'), html);
  }

  verifyOutput(outDir);
  return {
    characters: outChars.length,
    works: outWorks.length,
    scenes: outScenes.length,
    images: imageCount,
    skippedDrafts: { characters: skippedChars, works: skippedWorks },
    warnings,
  };
}

function validDate(v) {
  v = String(v || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(v + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}
function clamp01(v, d) {
  v = Number(v);
  return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : d;
}

// 書き出し結果の最終チェック。画像以外の形式や、画像の中の不審なデータがあれば失敗にする。
function verifyOutput(outDir) {
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
  for (const f of walk(outDir)) {
    const rel = path.relative(outDir, f).split(path.sep).join('/');
    if (/\.(png|jpe?g|gif|bmp|tiff?|avif|heic)$/i.test(rel)) throw new Error('書き出し結果に元の形式の画像が混ざっています: ' + rel);
    if (rel.startsWith('images/') || rel === 'og.webp') {
      if (!rel.endsWith('.webp')) throw new Error('画像フォルダにWebP以外があります: ' + rel);
      checkWebp(fs.readFileSync(f));
    }
  }
}

module.exports = { build, verifyOutput };
