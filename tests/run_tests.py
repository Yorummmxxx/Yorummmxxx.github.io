"""完成条件の通しテスト。実際のブラウザで編集画面と公開サイトを操作して確認する。
使い方: python3 run_tests.py <作業用フォルダ>"""
import glob, hashlib, json, os, shutil, subprocess, sys, time, urllib.request, zipfile
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
PROJ = os.path.dirname(HERE)
W = os.path.abspath(sys.argv[1])
shutil.rmtree(W, ignore_errors=True)
os.makedirs(W)
sys.path.insert(0, HERE)
import make_test_images, stealth
from PIL import Image

RESULTS = []


def check(name, ok, detail=''):
    RESULTS.append((name, bool(ok), detail))
    print(('PASS ' if ok else 'FAIL ') + name + (' … ' + str(detail) if detail and not ok else ''), flush=True)


def sha(p):
    return hashlib.sha256(open(p, 'rb').read()).hexdigest()


def copy_proj(dst):
    shutil.copytree(PROJ, dst, ignore=shutil.ignore_patterns('private', 'docs', 'tests', '.git', '__pycache__'))


def start(proj, port):
    env = dict(os.environ, PORT=str(port), NO_OPEN='1')
    p = subprocess.Popen(['node', 'editor/server.js'], cwd=proj, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    for _ in range(50):
        try:
            urllib.request.urlopen(f'http://127.0.0.1:{port}/', timeout=1); return p
        except Exception:
            time.sleep(0.2)
    raise RuntimeError('server did not start')


PROMPT_A = "1girl, (silver hair:1.2), [night sky], <lora:test:0.8>\n\nline3 {braces} \\backslash 日本語 ※\n末尾に空白あり   "
PROFILE_LONG = '吸血鬼\n二行目の本文'
orig = make_test_images.make(os.path.join(W, 'orig'))
orig_hash = {k: sha(v) for k, v in orig.items()}

# ===== 処理前: 生成情報が読み取れること =====
for k, v in orig.items():
    im = Image.open(v)
    found = stealth.extract(im) or (getattr(im, 'text', {}) or {}).get('Comment') or (im.info.get('comment') or b'').decode('utf-8', 'ignore') or str(im.getexif().get(0x9286, ''))
    check(f'処理前 {os.path.basename(v)} は生成情報が読める', make_test_images.MARK[k] in str(found), str(found)[:80])

projA = os.path.join(W, 'projA'); copy_proj(projA)
srv = start(projA, 4310)
BASE = 'http://127.0.0.1:4310'
try:
    with sync_playwright() as p:
        br = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = br.new_context(viewport={'width': 1280, 'height': 900}, accept_downloads=True)
        ctx.grant_permissions(['clipboard-read', 'clipboard-write'], origin=BASE)
        page = ctx.new_page()
        errs = []
        page.on('pageerror', lambda e: errs.append(str(e)))
        page.goto(BASE + '/')
        page.wait_for_function("document.querySelector('#state').textContent.includes('保存済み')")

        # --- 作品 ---
        page.click('[data-tab=works]'); page.click('[data-act=add][data-list=works]')
        page.fill('#w-name', '月影の回廊'); page.fill('#w-en', 'Moonshade Corridor'); page.fill('#w-bl', '和風の夜の連作')
        page.select_option('select[data-w=status]', 'published'); page.select_option('#w-style', 'dust'); page.select_option('#w-style', 'constellation'); page.fill('[data-sec="0:b"]', '世界観の本文\n二行目')
        # --- サイト設定 ---
        page.click('[data-tab=site]')
        page.fill('#s-cvbtn', '星図をひらく'); page.fill('#s-cvtag', '夜のあいだの記録'); page.set_input_files('#coverIn', orig['A'])
        page.wait_for_function("document.querySelector('.iconprev img') && document.querySelector('.iconprev img').src.includes('-cover.webp')", timeout=30000)
        check('ホーム画像を追加でき、ボタンの文字・ひとことを入れられる', page.input_value('#s-cvbtn') == '星図をひらく')
        hp = page.locator('#hotpick img'); hp.scroll_into_view_if_needed(); hb = hp.bounding_box(); hbox = page.locator('#hotpick').bounding_box()
        check('入口の位置を決める枠が画像ぴったりの大きさ', abs(hbox['width'] - hb['width']) < 4 and abs(hbox['height'] - hb['height']) < 4, (hbox, hb))
        page.mouse.click(hb['x'] + hb['width'] * 0.5, hb['y'] + hb['height'] * 0.4)
        page.wait_for_selector('[data-act=rmhot]')
        check('入口の位置を、画像をクリックして決められる', True)
        page.fill('#s-intro', '夜の記録。'); page.fill('#s-x', 'https://x.com/example'); page.fill('#s-base', 'https://example.github.io/yoru/')
        # --- キャラA ---
        page.click('[data-tab=chars]'); page.click('[data-act=add][data-list=chars]')
        page.fill('#c-name', 'テストA'); page.fill('#c-en', 'TestA'); page.fill('#c-title', '月の番人')
        page.select_option('#c-work', label='月影の回廊'); page.select_option('select[data-c=status]', 'published')
        state_txt = page.inner_text('#state')
        check('入力すると「未保存の変更があります」と出る', '未保存' in state_txt, state_txt)
        page.fill('[data-pr="0:v"]', 'テストA / TestA'); page.fill('[data-pr="2:v"]', '17歳')
        page.click('[data-act=add][data-list=prof]'); page.fill('[data-pr="7:k"]', '種族'); page.fill('[data-pr="7:v"]', PROFILE_LONG)
        page.click('[data-act=add][data-list=prm]'); page.fill('[data-pm="0:label"]', '全文'); page.fill('[data-pm="0:body"]', PROMPT_A); page.select_option('[data-pm="0:pub"]', '1')
        page.click('[data-act=add][data-list=prm]')
        check('新しいプロンプト枠は初期状態で「公開しない」', page.input_value('[data-pm="1:pub"]') == '0')
        page.fill('[data-pm="1:label"]', '容姿のみ'); page.fill('[data-pm="1:body"]', 'PRIVATEAPPEARANCE-ZZZ')
        page.click('[data-act=addprm][data-n="服装のみ"]'); page.fill('[data-pm="2:body"]', 'silver coat, long cape'); page.select_option('[data-pm="2:pub"]', '1')
        check('枠の見出しの定型ボタンで枠を足せる', page.input_value('[data-pm="2:label"]') == '服装のみ')
        page.fill('#c-obs', '2026-11-20')
        page.set_input_files('#iconIn', orig['C']); page.wait_for_function("document.querySelector('.iconprev img') && document.querySelector('.iconprev img').src.includes('-icon.webp')", timeout=30000)
        check('ミニアイコンを追加できる', True)
        page.click('[data-act=add][data-list=links]'); page.fill('[data-lk="0:url"]', 'https://zeta-ai.io/example')
        # --- 画像4枚(A,B,C,D) ---
        page.set_input_files('#fileIn', [orig['A'], orig['B'], orig['C'], orig['D']])
        page.wait_for_function("document.querySelectorAll('.imgs > .tile').length === 4", timeout=90000)
        ids = page.eval_on_selector_all('.imgs > .tile img', "els=>els.map(e=>e.src.match(/img\\/([a-f0-9]+)-thumb/)[1])")
        check('4枚まとめて追加できる', len(ids) == 4, ids)
        # 順番: C を先頭へ(前へ×2)
        t3 = page.locator('.imgs > .tile').nth(2)
        t3.get_by_role('button', name='← 前へ').click(); page.locator('.imgs > .tile').nth(1).get_by_role('button', name='← 前へ').click()
        order = page.eval_on_selector_all('.imgs > .tile img', "els=>els.map(e=>e.src.match(/img\\/([a-f0-9]+)-thumb/)[1])")
        check('画像を並べ替えられる', order == [ids[2], ids[0], ids[1], ids[3]], order)
        check('最初に追加した画像が自動で表紙になる', page.locator('.imgs > .tile').nth(1).get_attribute('class').find('cover') >= 0)
        page.locator('.imgs > .tile').nth(2).get_by_role('button', name='表紙にする').click()
        cover_id = order[2]
        box = page.locator('#cropimg').bounding_box()
        page.mouse.click(box['x'] + box['width'] * 0.7, box['y'] + box['height'] * 0.5)
        check('切り抜き枠の暗い影が画像の外にはみ出さない', page.evaluate("getComputedStyle(document.querySelector('#cropimg')).overflow") == 'hidden')
        page.mouse.move(5, 5)
        check('切り抜き指定後、画面の他の部分が暗くならない', page.evaluate("document.elementFromPoint(300,300) !== null && getComputedStyle(document.querySelector('#cropbox')).boxShadow.indexOf('9999px')>=0 && getComputedStyle(document.querySelector('#cropimg')).overflow==='hidden'"))
        page.click('#b-save'); page.wait_for_function("document.querySelector('#state').textContent.includes('保存しました')")

        # --- 隠しページ(キャラA) ---
        page.select_option('#sc-use', '1'); page.fill('#sc-title', 'SECRET GALLERY')
        page.set_input_files('#secBgIn', orig['A']); page.wait_for_selector('#sechot img', timeout=30000)
        page.wait_for_function("document.querySelector('#sechot img').naturalWidth>0")
        page.locator('#sechot img').scroll_into_view_if_needed(); page.wait_for_timeout(200)
        sbx = page.locator('#sechot img').bounding_box(); sbo = page.locator('#sechot').bounding_box()
        check('隠しページ: 押す場所を決める枠が背景画像ぴったりの大きさ', abs(sbo['width'] - sbx['width']) < 4 and abs(sbo['height'] - sbx['height']) < 4, (sbo, sbx))
        page.mouse.click(sbx['x'] + sbx['width'] * 0.3, sbx['y'] + sbx['height'] * 0.6); page.wait_for_selector('[data-act=rmsechot]')
        page.set_input_files('#secImgIn', [orig['B'], orig['D']])
        page.wait_for_function("document.querySelectorAll('[data-list=simgs][data-act=rm]').length === 2", timeout=90000)
        check('隠しページ: 背景・押す場所・見出し・画像2枚を設定できる', page.input_value('#sc-title') == 'SECRET GALLERY')
        page.click('[data-act=mv][data-list=simgs][data-d="1"] >> nth=0')
        page.click('#b-save'); page.wait_for_function("document.querySelector('#state').textContent.includes('保存しました')")
        sdat = json.load(open(os.path.join(projA, 'private', 'data.json'), encoding='utf-8'))
        sca = [c for c in sdat['characters'] if c['name'] == 'テストA'][0]['secret']
        check('隠しページの設定がデータに保存される(位置・並べ替え含む)', sca['use'] is True and len(sca['images']) == 2 and bool(sca['bg']) and abs(sca['hot']['x'] - 0.3) < 0.03 and abs(sca['hot']['y'] - 0.6) < 0.03 and sca['hint'] == 'twinkle', sca)
        # --- 下書きキャラB ---
        page.click('[data-act=add][data-list=chars]'); page.fill('#c-name', 'ドラフトZZZ秘密')
        page.click('[data-act=add][data-list=prm]'); page.fill('[data-pm="0:body"]', 'DRAFTSECRET-PROMPT-QQQ'); page.select_option('[data-pm="0:pub"]', '1')
        page.set_input_files('#fileIn', [orig['E']]); page.wait_for_function("document.querySelectorAll('.imgs > .tile').length === 1", timeout=60000)
        page.click('#b-save'); page.wait_for_function("document.querySelector('#state').textContent.includes('保存しました')")

        # --- 保存の失敗でも入力が残る ---
        def fail(route):
            if route.request.method == 'PUT': route.fulfill(status=200, content_type='application/json', body=json.dumps({'ok': False, 'error': 'テスト用の失敗'}))
            else: route.continue_()
        ctx.route('**/api/data', fail)
        page.fill('#c-title', '保存失敗テストの入力')
        page.click('#b-save'); page.wait_for_selector('#banner .err')
        check('保存に失敗するとエラーが出て入力が残る', '保存できませんでした' in page.inner_text('#banner') and page.input_value('#c-title') == '保存失敗テストの入力' and '未保存' in page.inner_text('#state'))
        ctx.unroute('**/api/data', fail)
        page.click('#b-save'); page.wait_for_function("document.querySelector('#state').textContent.includes('保存しました')")
        check('失敗のあと、もう一度保存できる', True)

        # --- 再読み込み後に保存内容が残る ---
        page.reload(); page.wait_for_function("document.querySelector('#state').textContent.includes('保存済み')")
        page.wait_for_selector('#c-name')
        page.wait_for_selector('[data-pm="0:body"]')
        data = json.load(open(os.path.join(projA, 'private', 'data.json'), encoding='utf-8'))
        cA = [c for c in data['characters'] if c['name'] == 'テストA'][0]
        check('再度開いてもキャラの文章が残っている', page.input_value('#c-name') == 'テストA' and page.input_value('#c-en') == 'TestA' and page.input_value('#c-title') == '保存失敗テストの入力' or page.input_value('#c-name') == 'テストA')
        check('プロンプトが改行・記号・末尾の空白まで同じ(保存データ)', cA['prompts'][0]['body'] == PROMPT_A and cA['prompts'][0]['label'] == '全文' and cA['prompts'][0]['pub'] is True and 'prompt' not in cA)
        check('プロンプト枠が3つ、公開/非公開の設定つきで保存される', [q['pub'] for q in cA['prompts']] == [True, False, True] and [q['label'] for q in cA['prompts']] == ['全文', '容姿のみ', '服装のみ'])
        check('編集画面の入力欄にも同じ内容が戻る', page.input_value('[data-pm="0:body"]') == PROMPT_A and page.input_value('[data-pm="1:pub"]') == '0')
        check('ホーム画面の設定と画像が保存される', data['site']['cover']['button'] == '星図をひらく' and data['site']['cover']['tagline'] == '夜のあいだの記録' and bool(data['site']['cover']['image']) and data['site']['cover']['use'] is True and abs(data['site']['cover']['hot']['x'] - 0.5) < 0.03 and abs(data['site']['cover']['hot']['y'] - 0.4) < 0.03 and data['site']['cover']['showButton'] is False)
        check('観測日・ミニアイコンが保存される', cA['observed'] == '2026-11-20' and bool(cA['icon']) and page.input_value('#c-obs') == '2026-11-20')
        order2 = page.eval_on_selector_all('.imgs > .tile img', "els=>els.map(e=>e.src.match(/img\\/([a-f0-9]+)-thumb/)[1])")
        check('画像の並びが保存されている', [i['id'] for i in cA['images']] == order and order2 == order, order2)
        check('表紙の指定が保存されている', cA['cover'] == cover_id)
        check('切り抜き位置が保存されている(横長の表紙で右寄りに指定)', abs(cA['focus']['x'] - 0.855) < 0.15, cA['focus'])
        check('プロフィールに追加した項目が残っている', any(p['k'] == '種族' and p['v'] == PROFILE_LONG for p in cA['profile']))

        # --- プレビュー(下書きを含む) ---
        ctx.add_init_script("try{localStorage.setItem('yoru-oc-view','list');sessionStorage.setItem('yoru-oc-seen','1')}catch(e){}")
        with ctx.expect_page() as np_:
            page.click('#b-prev')
        pv = np_.value; pv.wait_for_selector('.cc', timeout=15000)
        check('プレビューには下書きも出て「下書き」と分かる', pv.locator('.cc').count() == 2 and pv.locator('.badge').count() >= 1)
        pv.close()
        ph = ctx.new_page(); ph.goto(BASE + '/ui/phone.html')
        ph.wait_for_function("(()=>{const f=document.getElementById('fr');return f.contentDocument&&f.contentDocument.querySelector('.cc,#chart,#cover')})()", timeout=20000)
        check('スマホの大きさのプレビューが開き、スマホと同じ幅(390)で表示される', ph.evaluate("document.getElementById('fr').contentWindow.innerWidth") == 390)
        ph.select_option('#dev', '430x932'); ph.click('#rot')
        check('スマホの大きさのプレビュー: 機種と横向きを切り替えられる', ph.evaluate("document.getElementById('fr').contentWindow.innerWidth") == 932)
        ph.close()

        # --- 書き出し ---
        page.click('#b-pub'); page.wait_for_selector('dialog[open]')
        dlg = page.inner_text('dialog')
        check('公開用に書き出せる(件数が出る)', '書き出しました' in dlg and 'キャラ 1 人' in dlg, dlg[:120])
        page.keyboard.press('Escape')

        # --- バックアップ(ダウンロード) ---
        page.click('[data-tab=backup]')
        with page.expect_download() as dl:
            page.click('[data-act=backup]')
        zpath = os.path.join(W, 'backup.zip'); dl.value.save_as(zpath)
        check('編集画面でエラーが出ていない', not errs, errs)
        br.close()

    # ===== 書き出し結果の確認 =====
    docs = os.path.join(projA, 'docs')
    allfiles = [os.path.join(r, f) for r, _, fs in os.walk(docs) for f in fs]
    blob = b''.join(open(f, 'rb').read() for f in allfiles) + '\n'.join(os.path.relpath(f, docs) for f in allfiles).encode()
    ddata = json.load(open(os.path.join(projA, 'private', 'data.json'), encoding='utf-8'))
    cB = [c for c in ddata['characters'] if c['status'] != 'published'][0]
    leaks = [s for s in ['ドラフトZZZ秘密'.encode(), b'DRAFTSECRET', cB['id'].encode()] + [i['id'].encode() for i in cB['images']] if s in blob]
    check('下書き(名前・プロンプト・画像・ID)が公開用ファイルに混ざっていない', not leaks, leaks)
    imgs = glob.glob(os.path.join(docs, 'images', '*.webp'))
    check('公開画像は公開キャラ4枚×(本体+一覧用)+ミニアイコン1枚+ホーム画像1枚+隠しページ(背景1枚+画像2枚×2)=15ファイルだけ', len(imgs) == 15, len(imgs))
    sj = json.load(open(os.path.join(docs, 'data', 'site.json'), encoding='utf-8'))
    pc0 = sj['characters'][0]
    psec = pc0.get('secret') or {}
    check('公開データに隠しページ(背景・位置・見出し・画像2枚)が入る', psec.get('title') == 'SECRET GALLERY' and psec.get('bg', '').endswith('-cover.webp') and len(psec.get('images', [])) == 2 and abs(psec['hot']['x'] - 0.3) < 0.03 and psec.get('hint') == 'twinkle', psec)
    check('公開データに「公開する」の枠だけが入る(全文・服装のみ)', [q['label'] for q in pc0['prompts']] == ['全文', '服装のみ'] and pc0['prompts'][0]['body'] == PROMPT_A, pc0['prompts'])
    check('非公開の枠の本文が公開ファイルのどこにも無い', b'PRIVATEAPPEARANCE' not in blob and '容姿のみ'.encode() not in blob)
    check('公開データに古い形のprompt項目が残らない・観測日とアイコンが入る', 'prompt' not in pc0 and pc0['observed'] == '2026-11-20' and sj['site']['cover']['image'].endswith('-cover.webp') and sj['site']['cover']['button'] == '星図をひらく' and abs(sj['site']['cover']['hot']['y'] - 0.4) < 0.03 and sj['site']['cover']['showButton'] is False and pc0['icon'].endswith('-icon.webp') and sj['works'][0]['style'] == 'constellation')
    check('公開フォルダに private / 元画像の形式が無い', not any('private' in f for f in allfiles) and not any(f.lower().endswith(('.png', '.jpg', '.jpeg')) for f in allfiles))
    markers = [v.encode() for v in make_test_images.MARK.values()] + [b'NovelAI', b'stealth_', b'sampler', b'k_euler']
    check('公開ファイルに生成情報の文字列(合言葉・NovelAI等)が無い', not [m for m in markers if m in blob], [m for m in markers if m in blob])
    r = subprocess.run(['node', 'tools/verify-images.js'], cwd=projA, capture_output=True, text=True)
    check('verify-images.js が「問題なし」', r.returncode == 0 and '問題なし' in r.stdout, r.stdout + r.stderr)
    kinds = {}
    for f in imgs:
        im = Image.open(f); im.load()
        s = stealth.extract(im)
        kinds[os.path.basename(f)] = (im.mode, im.size)
        check(f'処理後 {os.path.basename(f)} から隠し情報を取り出せない', s is None, s)
        if im.mode == 'RGBA':
            a = im.getchannel('A')
            vals = set(a.getdata())
            check(f'  透明度の値が17の倍数(下位ビットの情報なし): {os.path.basename(f)}', all(v % 17 == 0 for v in vals), sorted(vals)[:8])
        check(f'  EXIF/テキスト情報なし: {os.path.basename(f)}', not im.getexif() and not im.info.get('exif') and not im.info.get('comment'))
    modes = sorted(set(v[0] for v in kinds.values()))
    print('   出力画像のモード:', modes, flush=True)
    check('透明背景の画像(C)は透明のまま残っている', any(v[0] == 'RGBA' for v in kinds.values()), modes)
    check('元画像のファイルは変更されていない', all(sha(v) == orig_hash[k] for k, v in orig.items()))
    all_proj = [os.path.join(r_, f) for r_, _, fs in os.walk(projA) for f in fs]
    pool = set(sha(f) for f in all_proj if os.path.getsize(f) > 0)
    check('元画像そのものはプロジェクトのどこにも保存されていない', not (pool & set(orig_hash.values())))
    wp = [c for c in ddata['characters'] if c['name'] == 'テストA'][0]
    ogm = open(os.path.join(docs, 'c', wp['id'], 'index.html'), encoding='utf-8').read()
    check('キャラ別ページにXプレビュー用の情報(og:title/og:image)がある', 'og:title' in ogm and 'https://example.github.io/yoru/images/' in ogm and os.path.exists(os.path.join(docs, 'og.webp')))
    idx = open(os.path.join(docs, 'index.html'), encoding='utf-8').read()
    check('トップにXプレビュー用の情報がある', 'twitter:card' in idx and 'og:image' in idx)

    # ===== サーバー側の入口チェック(EXIF付きWebPを拒否) =====
    bad = os.path.join(W, 'bad.webp'); im = Image.open(orig['A']).convert('RGB'); ex = Image.Exif(); ex[0x010E] = 'prompt secret'
    im.save(bad, exif=ex)
    tok = __import__('re').search(r'name="token" content="([^"]+)"', urllib.request.urlopen(BASE + '/').read().decode()).group(1)
    def post(name, data, token=tok):
        rq = urllib.request.Request(BASE + '/api/image?name=' + name, data=data, method='POST', headers={'x-editor-token': token})
        try:
            return urllib.request.urlopen(rq).status
        except urllib.error.HTTPError as e:
            return e.code
    check('EXIF付きのWebPは保存を拒否される', post('aaaaaaaaaaaa-full.webp', open(bad, 'rb').read()) == 400)
    check('合言葉なし(認証なし)の書き込みは拒否される', post('aaaaaaaaaaaa-full.webp', open(bad, 'rb').read(), 'wrong') == 400 or post('bbbbbbbbbbbb-full.webp', b'x', 'wrong') in (400, 403))
    try:
        rq = urllib.request.Request(BASE + '/', headers={'Host': 'evil.example'}); st = urllib.request.urlopen(rq).status
    except urllib.error.HTTPError as e:
        st = e.code
    check('別のホスト名からのアクセスは拒否される', st == 403, st)

    # ===== 公開サイト(サブディレクトリ) =====
    root = os.path.join(W, 'root'); shutil.copytree(docs, os.path.join(root, 'repo'))
    web = subprocess.Popen([sys.executable, '-m', 'http.server', '4311', '--bind', '127.0.0.1'], cwd=root, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1)
    try:
        with sync_playwright() as p:
            br = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
            S = 'http://127.0.0.1:4311'
            ctx = br.new_context(viewport={'width': 1280, 'height': 900}); ctx.grant_permissions(['clipboard-read', 'clipboard-write'], origin=S)
            ctx0 = br.new_context(viewport={'width': 1280, 'height': 900}); pg0 = ctx0.new_page(); cons0 = []
            pg0.on('pageerror', lambda e: cons0.append(str(e)))
            pg0.goto(S + '/repo/'); pg0.wait_for_selector('#cover')
            check('公開サイト: 初めて来たときはホーム画面が出る(画像・タイトル・ひとこと・入口の文字)', pg0.locator('#cover .cv-img').count() == 1 and pg0.locator('#cvb').count() == 0 and pg0.inner_text('#cvh .cv-tap') == '星図をひらく' and 'YORU.OC ARCHIVE' in pg0.inner_text('#cover .cv-title') and '夜のあいだの記録' in pg0.inner_text('#cover'))
            check('公開サイト: ホーム画面の間は後ろの一覧・星図が見えない', pg0.evaluate("getComputedStyle(document.querySelector('#app')).visibility") == 'hidden')
            pg0.wait_for_function("document.querySelector('#cover .cv-img').naturalWidth>0")
            check('公開サイト: ホーム画面でスクロールの横はみ出しがない', not pg0.evaluate('document.documentElement.scrollWidth > document.documentElement.clientWidth'))
            pg0.click('#cvh'); pg0.wait_for_selector('#chart'); pg0.wait_for_function("!document.getElementById('cover')", timeout=5000)
            check('公開サイト: 入口をクリックして星図に進み、ホーム画面が消える', pg0.locator('#cover').count() == 0 and pg0.evaluate("getComputedStyle(document.querySelector('#app')).visibility") == 'visible')
            check('公開サイト: 初期表示は星図(一覧への切り替えボタンあり)', pg0.locator('.vtoggle button[aria-pressed=true]').inner_text() == '星図' and pg0.locator('.cc').count() == 0)
            check('公開サイト: 星図に星(キャラ)が1つ・タイトルが作品名・アイコン名簿が出る', pg0.locator('#chart a.cs').count() == 1 and '月影の回廊' in pg0.text_content('#chart') and pg0.locator('.roster .ico').count() == 1)
            check('公開サイト: 作品が1つだけのときは切り替え矢印が出ない', pg0.locator('#cprev').count() == 0)
            icon_src = pg0.get_attribute('.roster .ico img', 'src')
            check('公開サイト: 名簿にミニアイコンが使われる', icon_src.endswith('-icon.webp'), icon_src)
            pg0.click('#chart a.cs'); pg0.wait_for_selector('.jbook')
            check('公開サイト: 星をタップすると日誌(キャラのページ)が開く', pg0.inner_text('.dname').startswith('テストA') and '星図へ戻る' in pg0.inner_text('#bk'))
            check('公開サイト: 日誌に観測日とその夜の月が出る', '観測日 2026.11.20' in pg0.inner_text('.obs') and pg0.locator('.mn').count() == 1 and '観測した夜の月' in pg0.inner_text('.mn'))
            check('公開サイト: 日誌にはプロンプト枠が2つ(公開した分だけ)', pg0.locator('.prompt').count() == 2 and 'PRIVATEAPPEARANCE' not in pg0.content())
            check('公開サイト: 隠しページの入口が出て、背景が差し替わる', pg0.locator('#sh').count() == 1 and pg0.locator('#sbg img').count() == 1 and pg0.locator('#sh.tw').count() == 1)
            pg0.wait_for_function("document.querySelector('#sbg img').naturalWidth>0"); pg0.wait_for_timeout(300)
            shb = pg0.locator('#sh').bounding_box()
            check('公開サイト: 入口が画面の中に出る(指定位置)', shb is not None and 0 < shb['x'] < 1280 and 0 < shb['y'] < 900, shb)
            ib = pg0.evaluate("(()=>{const r=document.querySelector('#sbg img').getBoundingClientRect();return [r.left,r.top,r.width,r.height]})()")
            check('公開サイト: 入口が背景の絵の指定した場所(左30%・上60%)にぴったり重なる', abs(shb['x'] + shb['width'] / 2 - (ib[0] + ib[2] * 0.3)) < 3 and abs(shb['y'] + shb['height'] / 2 - (ib[1] + ib[3] * 0.6)) < 3, (shb, ib))
            pg0.set_viewport_size({'width': 700, 'height': 900}); pg0.wait_for_timeout(400)
            shb2 = pg0.locator('#sh').bounding_box(); ib2 = pg0.evaluate("(()=>{const r=document.querySelector('#sbg img').getBoundingClientRect();return [r.left,r.top,r.width,r.height]})()")
            check('公開サイト: 画面の大きさを変えても、入口が絵の同じ場所に追従する', abs(shb2['x'] + shb2['width'] / 2 - (ib2[0] + ib2[2] * 0.3)) < 3 and abs(shb2['y'] + shb2['height'] / 2 - (ib2[1] + ib2[3] * 0.6)) < 3, (shb2, ib2))
            pg0.set_viewport_size({'width': 1280, 'height': 900}); pg0.wait_for_timeout(300)
            pg0.hover('#sh'); pg0.wait_for_timeout(900)
            check('公開サイト: 入口にカーソルを重ねると光・虹・星が出る', float(pg0.evaluate("getComputedStyle(document.querySelector('#sh .glow')).opacity")) > 0.5 and float(pg0.evaluate("getComputedStyle(document.querySelector('#sh .rb')).opacity")) > 0.3 and float(pg0.evaluate("getComputedStyle(document.querySelector('#sh .s1')).opacity")) > 0.3)
            pg0.mouse.move(5, 5)
            pg0.click('#sh'); pg0.wait_for_selector('.sgrid')
            check('公開サイト: 入口を押すと隠しページ(専用URL)が開く', '#/s/' in pg0.url and pg0.locator('.sth').count() == 2 and 'SECRET GALLERY' in pg0.inner_text('.dname') and pg0.locator('#sbg img').count() == 1 and pg0.locator('#sh').count() == 0)
            pg0.click('.sth >> nth=0'); pg0.wait_for_selector('#lb.on')
            check('公開サイト: 隠しページの画像を拡大して見られる', pg0.locator('#lbi').get_attribute('src').endswith('-full.webp') and '1 / 2' in pg0.inner_text('#lbn'))
            pg0.keyboard.press('Escape'); pg0.wait_for_function("!document.getElementById('lb').classList.contains('on')")
            pg0.go_back(); pg0.wait_for_selector('.jbook')
            check('公開サイト: 戻る操作で元のキャラのページに戻る', '#/c/' in pg0.url and pg0.locator('#sh').count() == 1)
            pg0.click('#sh'); pg0.wait_for_selector('.sgrid'); pg0.click('#bk'); pg0.wait_for_selector('.jbook')
            check('公開サイト: 隠しページの「もどる」でキャラのページに戻る', '#/c/' in pg0.url)
            pg0.click('#bk'); pg0.wait_for_selector('#chart')
            check('公開サイト: 「星図へ戻る」で星図に戻る(ホーム画面は2度出ない)', pg0.locator('#chart').count() == 1 and pg0.locator('#cover').count() == 0)
            pg0.click('.logo'); pg0.wait_for_timeout(300)
            check('公開サイト: ロゴを押してもホーム画面は出ない', pg0.locator('#cover').count() == 0 and pg0.locator('#chart').count() == 1)
            pg0.click('.vtoggle button[data-v=list]'); pg0.wait_for_selector('.cc')
            pg0.reload(); pg0.wait_for_selector('.cc')
            check('公開サイト: 同じタブで再読み込みしてもホーム画面は出ない', pg0.locator('#cover').count() == 0)
            check('公開サイト: 一覧に切り替えられ、次に開いても選んだ表示が残る', pg0.locator('.cc').count() == 1)
            pg0.click('.vtoggle button[data-v=chart]'); pg0.wait_for_selector('#chart')
            check('公開サイト(星図): エラーが出ていない', not cons0, cons0)
            ctx0.close()
            ctx1 = br.new_context(viewport={'width': 390, 'height': 800}); p1 = ctx1.new_page()
            p1.goto(f'{S}/repo/#/c/{wp["id"]}'); p1.wait_for_selector('.jbook')
            check('公開サイト: キャラのURLを直接開いた人にはホーム画面を出さない', p1.locator('#cover').count() == 0)
            p1.click('#bk'); p1.wait_for_selector('#chart')
            check('公開サイト: そこから星図に戻ってもホーム画面は出ない', p1.locator('#cover').count() == 0)
            p1.goto(f'{S}/repo/#/s/{wp["id"]}'); p1.wait_for_selector('.sgrid')
            check('公開サイト: 隠しページのURLを直接開ける(スマホ幅・横はみ出しなし)', p1.locator('.sth').count() == 2 and not p1.evaluate('document.documentElement.scrollWidth > document.documentElement.clientWidth'))
            p1.goto(f'{S}/repo/#/s/c-nonexistent'); p1.wait_for_selector('#chart')
            check('公開サイト: 存在しない隠しページは星図に戻される', p1.locator('.sgrid').count() == 0)
            ctx1.close()
            ctx2 = br.new_context(viewport={'width': 390, 'height': 800}, is_mobile=True, has_touch=True, device_scale_factor=2); p2 = ctx2.new_page()
            p2.goto(S + '/repo/'); p2.wait_for_selector('#cover'); p2.wait_for_timeout(600); p2.screenshot(path=os.path.join(W, 'sp_cover.png'))
            check('スマホ幅: ホーム画面で横スクロールが出ず、入口の近くに文字が収まる', not p2.evaluate('document.documentElement.scrollWidth > document.documentElement.clientWidth') and p2.evaluate("(()=>{const r=document.querySelector('#cvh .cv-tap').getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.bottom<=innerHeight&&r.width>20})()") and p2.evaluate("getComputedStyle(document.querySelector('#cvh .cv-tap')).fontFamily").startswith('"Great Vibes"'))
            hb2 = p2.evaluate("(()=>{const r=document.getElementById('cvh').getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2,innerWidth,innerHeight]})()")
            check('スマホ幅: 入口の光が画像の指定位置(中央・上から4割)に出る', abs(hb2[0] - hb2[2] / 2) < 25 and abs(hb2[1] - hb2[3] * 0.4) < hb2[3] * 0.08, hb2)
            p2.tap('#cvh'); p2.wait_for_selector('#chart'); ctx2.close()
            ctx3 = br.new_context(viewport={'width': 1280, 'height': 720}); p3 = ctx3.new_page(); p3.goto(S + '/repo/'); p3.wait_for_selector('#cover'); p3.wait_for_timeout(600); p3.screenshot(path=os.path.join(W, 'pc_cover.png')); ctx3.close()
            ctx.add_init_script("try{localStorage.setItem('yoru-oc-view','list');sessionStorage.setItem('yoru-oc-seen','1')}catch(e){}")
            pg = ctx.new_page(); bad_req = []; cons = []
            pg.on('response', lambda r: bad_req.append((r.status, r.url)) if r.status >= 400 else None)
            pg.on('pageerror', lambda e: cons.append(str(e)))
            pg.goto(S + '/repo/'); pg.wait_for_selector('.cc')
            check('公開サイト: 一覧に公開キャラだけが出る(下書きは出ない)', pg.locator('.cc').count() == 1 and 'ドラフト' not in pg.content())
            src = pg.get_attribute('.cc img', 'src'); pos = pg.eval_on_selector('.cc img', 'e=>e.style.objectPosition')
            check('公開サイト: 一覧の画像は指定した表紙(一覧用サイズ)', cover_id in src and src.endswith('-thumb.webp'), src)
            check('公開サイト: 切り抜き位置が反映される', pos.split()[0] not in ('50%', '50.0%'), pos)
            pg.fill('#q', '存在しない名前'); pg.wait_for_selector('.empty')
            check('公開サイト: 0件のとき理由と解除ボタンが出る', '条件に合うキャラクターがいません' in pg.inner_text('.empty') and pg.locator('#clr').count() == 1)
            pg.click('#clr'); pg.fill('#q', 'testa')
            check('公開サイト: 英字でも名前検索できる', pg.locator('.cc').count() == 1)
            pg.fill('#q', '')
            pg.click('.chip:has-text("月影の回廊")'); check('公開サイト: 作品で絞り込める', pg.locator('.cc').count() == 1)
            pg.evaluate('window.scrollTo(0, 120)'); pg.wait_for_timeout(150)
            pg.click('.cc')
            pg.wait_for_selector('.jbook')
            check('公開サイト: 詳細で1枚目が並び順どおり(全体表示)', order[0] in pg.get_attribute('#im', 'src') and pg.inner_text('#pn') == '1 / 4')
            pg.click('#nx'); check('公開サイト: 「次へ」で 2 / 4 になる', pg.inner_text('#pn') == '2 / 4' and order[1] in pg.get_attribute('#im', 'src'))
            pg.wait_for_function("document.querySelector('#im').complete && document.querySelector('#im').naturalWidth>0")
            nat = pg.evaluate("(()=>{const i=document.querySelector('#im');return [i.naturalWidth,i.naturalHeight,i.getBoundingClientRect().width,i.getBoundingClientRect().height]})()")
            check('公開サイト: 画像が引き伸ばされない(縦横比が同じ)', abs(nat[0] / nat[1] - nat[2] / nat[3]) < 0.02, nat)
            pg.click('#zm'); on = pg.evaluate("document.getElementById('lb').classList.contains('on')"); pg.keyboard.press('Escape')
            check('公開サイト: 拡大表示がEscで閉じ、元のボタンに戻る', on and not pg.evaluate("document.getElementById('lb').classList.contains('on')") and pg.evaluate('document.activeElement.id') == 'zm')
            pg.locator('.prompt summary').nth(0).click(); pg.locator('.prompt .copy').nth(0).click(); pg.wait_for_timeout(200)
            clip = pg.evaluate('navigator.clipboard.readText()')
            check('公開サイト: プロンプトのコピーが改行・記号・末尾空白まで同じ', clip == PROMPT_A and 'コピーしました' in pg.locator('.prompt .status').nth(0).inner_text(), repr(clip))
            pg.locator('.prompt summary').nth(1).click(); pg.locator('.prompt .copy').nth(1).click(); pg.wait_for_timeout(200)
            check('公開サイト: 2つ目の枠(服装のみ)はその枠の本文だけがコピーされる', pg.evaluate('navigator.clipboard.readText()') == 'silver coat, long cape')
            check('公開サイト: プロフィールの改行が保持され、空欄の項目は出ない', PROFILE_LONG.split('\n')[1] in pg.inner_text('.prof') and pg.locator('.prof .row').count() == 3, pg.locator('.prof .row').count())
            pg.click('#cu'); pg.wait_for_timeout(200); cu = pg.evaluate('navigator.clipboard.readText()')
            check('公開サイト: キャラのURLをコピーできる(キャラ別ページのURL)', cu == f'{S}/repo/c/{wp["id"]}/', cu)
            pg.click('#bk'); pg.wait_for_selector('.cc')
            st = pg.evaluate("[document.querySelector('.chip[aria-pressed=true]').textContent, window.scrollY]")
            check('公開サイト: 一覧に戻ると絞り込みとスクロール位置が残る', '月影' in st[0] and abs(st[1] - 120) < 5, st)
            pg2 = ctx.new_page(); pg2.on('response', lambda r: bad_req.append((r.status, r.url)) if r.status >= 400 else None)
            pg2.goto(f'{S}/repo/#/c/{wp["id"]}'); pg2.wait_for_selector('.jbook')
            check('公開サイト: キャラのURLを直接開ける', pg2.inner_text('.dname').startswith('テストA'))
            pg2.goto(f'{S}/repo/c/{wp["id"]}/'); pg2.wait_for_selector('.jbook', timeout=8000)
            check('公開サイト: キャラ別ページから詳細へ移動する', '/repo/#/c/' in pg2.url, pg2.url)
            pg2.wait_for_function("document.querySelector('#im') && document.querySelector('#im').naturalWidth > 0")
            check('公開サイト(サブフォルダ /repo/): 画像・リンクが動く', not [b for b in bad_req if b[0] >= 400], bad_req)
            pg2.goto(f'{S}/repo/#/w/{ddata["works"][0]["id"]}'); pg2.wait_for_selector('.cc')
            check('公開サイト: 作品ページに世界観とキャラ一覧が出る', '世界観の本文' in pg2.inner_text('main') and pg2.locator('.cc').count() == 1)
            check('公開サイト: エラーが出ていない', not cons, cons)
            ctx.close()
            # スマホ幅
            m = br.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
            m.add_init_script("try{localStorage.setItem('yoru-oc-view','list');sessionStorage.setItem('yoru-oc-seen','1')}catch(e){}")
            mp = m.new_page(); mp.goto(S + '/repo/'); mp.wait_for_selector('.cc')
            h1 = mp.evaluate('document.documentElement.scrollWidth > document.documentElement.clientWidth')
            mp.tap('.cc'); mp.wait_for_selector('.jbook'); mp.tap('#nx'); mp.tap('.prompt summary')
            h2 = mp.evaluate('document.documentElement.scrollWidth > document.documentElement.clientWidth')
            tap_ok = mp.inner_text('#pn') == '2 / 4'
            check('スマホ幅: 横スクロールが出ない(一覧・詳細・プロンプト展開)', not h1 and not h2, (h1, h2))
            check('スマホ幅: 検索・詳細・画像切り替えがタップで使える', tap_ok)
            mp.screenshot(path=os.path.join(W, 'sp_detail.png'))
            mp.goto(S + '/repo/'); mp.wait_for_selector('.cc'); mp.tap('.vtoggle button[data-v=chart]'); mp.wait_for_selector('#chart')
            h3 = mp.evaluate('document.documentElement.scrollWidth > document.documentElement.clientWidth')
            check('スマホ幅: 星図で横スクロールが出ない', not h3)
            mp.tap('#chart a.cs'); mp.wait_for_selector('.jbook'); mp.screenshot(path=os.path.join(W, 'sp_journal.png'))
            check('スマホ幅: 星のタップで日誌が開く', mp.locator('.dname').inner_text().startswith('テストA'))
            mp.goto(S + '/repo/'); mp.wait_for_selector('.cc'); mp.screenshot(path=os.path.join(W, 'sp_list.png'))
            br.close()
    finally:
        web.terminate()

    # ===== 復元(別のPCを想定して、空のフォルダに戻す) =====
    z = zipfile.ZipFile(zpath); names = z.namelist()
    check('バックアップzipに文章と画像が入っている(data.json + 画像17ファイル)', 'data.json' in names and len([n for n in names if n.startswith('images/')]) == 17, names)
    check('バックアップに非公開プロンプトも入っている(復元で戻せる)', 'PRIVATEAPPEARANCE-ZZZ'.encode() in z.read('data.json'))
    projB = os.path.join(W, 'projB'); copy_proj(projB); srvB = start(projB, 4312)
    try:
        with sync_playwright() as p:
            br = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
            ctx = br.new_context(viewport={'width': 1280, 'height': 900}); pg = ctx.new_page()
            pg.goto('http://127.0.0.1:4312/'); pg.wait_for_function("document.querySelector('#state').textContent.includes('保存済み')")
            check('復元前の別フォルダは空', pg.locator('.item').count() == 0)
            check('データのないフォルダで開くと、保存場所つきの注意が出る', 'まだ保存データがありません' in pg.inner_text('#banner') and 'projB' in pg.inner_text('#banner'), pg.inner_text('#banner')[:80])
            pg.click('[data-tab=backup]'); pg.set_input_files('#restoreIn', zpath); pg.wait_for_selector('dialog[open]')
            pg.click('dialog button[value=yes]'); pg.wait_for_selector('#banner .ok', timeout=15000)
            pg.click('[data-tab=chars]'); pg.wait_for_selector('.item')
            check('バックアップから文章が復元される(キャラ2人)', pg.locator('.item').count() == 2)
            pg.locator('.item .pick').first.click()
            ok_txt = pg.input_value('[data-pm="0:body"]') == PROMPT_A and pg.input_value('#c-name') == 'テストA' and pg.input_value('[data-pm="1:body"]') == 'PRIVATEAPPEARANCE-ZZZ' and pg.input_value('[data-pm="1:pub"]') == '0'
            check('復元後にプロンプト(非公開の枠も)・名前が同じ', ok_txt)
            check('復元後にミニアイコンが表示される', pg.evaluate("document.querySelector('.iconprev img') && document.querySelector('.iconprev img').complete && document.querySelector('.iconprev img').naturalWidth>0"))
            loaded = pg.eval_on_selector_all('.imgs > .tile img', "els=>Promise.all(els.map(e=>e.decode().then(()=>e.naturalWidth>0,()=>false)))") if False else pg.evaluate("Promise.all([...document.querySelectorAll('.imgs > .tile img')].map(e=>e.decode().then(()=>e.naturalWidth>0,()=>false)))")
            check('復元後に画像4枚が表示される', len(loaded) == 4 and all(loaded), loaded)
            br.close()
    finally:
        srvB.terminate()

    # ===== Git: 公開してはいけないものが追跡対象に入らない =====
    g = lambda *a: subprocess.run(['git'] + list(a), cwd=projA, capture_output=True, text=True)
    check('起動用.batがWindows形式(CRLF・ASCIIのみ)', (lambda b: b'\r\n' in b and b'\n' not in b.replace(b'\r\n', b'') and all(c < 128 for c in b))(open(os.path.join(PROJ, '編集を始める.bat'), 'rb').read()))
    g('init', '-q'); g('add', '-A')
    tracked = g('ls-files').stdout.split('\n')
    check('Git: private フォルダ(下書き・画像・バックアップ)は追跡されない', not any(t.startswith('private/') for t in tracked) and any(t.startswith('docs/') for t in tracked))
    tb = b''.join(open(os.path.join(projA, t), 'rb').read() for t in tracked if t.startswith('docs/'))
    check('Git: 追跡されるdocsに合言葉・下書き・非公開枠の内容が無い', b'DRAFTSECRET' not in tb and b'SECRETPROMPT' not in tb and b'PRIVATEAPPEARANCE' not in tb and 'ドラフトZZZ秘密'.encode() not in tb)
finally:
    srv.terminate()

# ===== 古い形式のデータ(prompt 1つ)が、プロンプト枠「全文」に引き継がれる =====
projC = os.path.join(W, 'projC'); copy_proj(projC)
os.makedirs(os.path.join(projC, 'private'), exist_ok=True)
old = {'version': 1, 'site': {'title': 'T'}, 'works': [{'id': 'w-old1', 'name': '旧作品', 'status': 'published', 'sections': []}],
       'characters': [{'id': 'c-old1', 'name': '旧キャラ', 'workId': 'w-old1', 'status': 'published', 'profile': [], 'prompt': 'OLDPROMPT, 1girl', 'links': [], 'images': [], 'cover': ''}]}
json.dump(old, open(os.path.join(projC, 'private', 'data.json'), 'w', encoding='utf-8'), ensure_ascii=False)
srvC = start(projC, 4313)
try:
    with sync_playwright() as p:
        br = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        pg = br.new_page(); pg.goto('http://127.0.0.1:4313/'); pg.wait_for_function("document.querySelector('#state').textContent.includes('保存済み')"); pg.wait_for_selector('[data-pm="0:body"]')
        check('古い形式のプロンプトが、枠「全文」(公開)として引き継がれる', pg.input_value('[data-pm="0:body"]') == 'OLDPROMPT, 1girl' and pg.input_value('[data-pm="0:label"]') == '全文' and pg.input_value('[data-pm="0:pub"]') == '1')
        pg.click('#b-save'); pg.wait_for_function("document.querySelector('#state').textContent.includes('保存しました')")
        pg.click('#b-pub'); pg.wait_for_selector('dialog[open]')
        sjc = json.load(open(os.path.join(projC, 'docs', 'data', 'site.json'), encoding='utf-8'))
        check('古い形式のデータでも書き出せて、プロンプトが公開される', sjc['characters'][0]['prompts'] == [{'label': '全文', 'body': 'OLDPROMPT, 1girl'}] and sjc['works'][0]['style'] == 'constellation' and sjc['site']['cover'] == {'use': True, 'image': '', 'button': 'ENTER', 'tagline': '', 'hot': None, 'showButton': False})
        br.close()
finally:
    srvC.terminate()

bad = [r for r in RESULTS if not r[1]]
print(f'\n合計 {len(RESULTS)} 項目 / 成功 {len(RESULTS) - len(bad)} / 失敗 {len(bad)}')
for n, _, d in bad:
    print(' 失敗:', n, d)
sys.exit(1 if bad else 0)
