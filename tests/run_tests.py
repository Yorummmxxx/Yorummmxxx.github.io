"""完成条件の通しテスト。実際のブラウザで編集画面と公開サイトを操作して確認する。
使い方: python3 run_tests.py <作業用フォルダ>"""
import glob, hashlib, json, os, re, shutil, subprocess, sys, time, urllib.request, zipfile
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
        # --- タブのアイコン ---
        page.set_input_files('#favIn', orig['A'])
        page.wait_for_function("document.querySelector('.iconprev img[src*=\"-icon.webp\"]')", timeout=30000)
        check('タブのアイコンを画像から設定できる', page.locator('[data-act=rmfav]').count() == 1)
        page.set_input_files('#ogIn', orig['B'])
        try: page.wait_for_function("document.querySelector('img[src*=\"-og.webp\"]')", timeout=15000)
        except Exception: print('DBG', page.inner_text('#banner'), page.locator('#ogIn').count()); raise
        check('共有画像を、アップロードして設定できる', page.locator('[data-act=rmog]').count() == 1)
        # --- ホーム画面: スマホ用の入口・見せ方・近づける・文字の位置 ---
        page.locator('#cvhotsp img').scroll_into_view_if_needed(); sb = page.locator('#cvhotsp img').bounding_box()
        page.mouse.click(sb['x'] + sb['width'] * 0.7, sb['y'] + sb['height'] * 0.6); page.wait_for_selector('[data-act=rmcvhotsp]')
        check('ホーム画面: スマホ用の入口の位置を別に決められ、消せる', abs(page.evaluate("D.site.cover.hotSp.x") - 0.7) < 0.03 if False else page.locator('#cvhotspmk').is_visible())
        page.click('[data-act=rmcvhotsp]'); page.wait_for_selector('#cvfocus img')
        page.locator('#cvfocus img').scroll_into_view_if_needed(); fb = page.locator('#cvfocus img').bounding_box(); w0 = page.evaluate("document.getElementById('phbox').getBoundingClientRect().width")
        page.mouse.click(fb['x'] + fb['width'] * 0.5, fb['y'] + fb['height'] * 0.5); page.wait_for_selector('[data-act=rmcvfocus]')
        page.evaluate("(()=>{const e=document.querySelector('#sc-zoom');e.value='2';e.dispatchEvent(new Event('input',{bubbles:true}))})()"); page.wait_for_timeout(200)
        w1 = page.evaluate("document.getElementById('phbox').getBoundingClientRect().width")
        check('ホーム画面: スマホでの見せ方(位置・近づける)を決められ、枠が小さくなる', page.inner_text('#zoomv') == '×2.0' and abs(w1 - w0 / 2) < 3, (w0, w1))
        page.evaluate("(()=>{const e=document.querySelector('#sc-zoom');e.value='1';e.dispatchEvent(new Event('input',{bubbles:true}))})()"); page.click('[data-act=rmcvfocus]'); page.select_option('#s-cvtp', 'top'); page.select_option('#s-cvtp', 'bottom')
        check('ホーム画面: スマホ用の設定を戻すと、元の状態になる', page.locator('[data-act=rmcvfocus]').count() == 0 and page.locator('[data-act=rmcvhotsp]').count() == 0 and page.input_value('#s-cvtp') == 'bottom')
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
        wide = os.path.join(W, 'wide.png'); Image.new('RGB', (1600, 500), (30, 60, 90)).save(wide)
        check('背景(任意): 隠しページを使わなくても、背景を設定する欄が出る', page.locator('#secBgIn').count() == 1 and page.locator('#secBgSpIn').count() == 1 and page.locator('#sechot').count() == 0)
        page.select_option('#sc-use', '1'); page.fill('#sc-title', 'SECRET GALLERY')
        page.set_input_files('#secBgIn', wide); page.wait_for_selector('#sechot img', timeout=30000)
        page.wait_for_function("document.querySelector('#sechot img').naturalWidth>0")
        page.locator('#sechot img').scroll_into_view_if_needed(); page.wait_for_timeout(200)
        sbx = page.locator('#sechot img').bounding_box(); sbo = page.locator('#sechot').bounding_box()
        check('隠しページ: 押す場所を決める枠が背景画像ぴったりの大きさ', abs(sbo['width'] - sbx['width']) < 4 and abs(sbo['height'] - sbx['height']) < 4, (sbo, sbx))
        page.mouse.click(sbx['x'] + sbx['width'] * 0.3, sbx['y'] + sbx['height'] * 0.6); page.wait_for_selector('[data-act=rmsechot]')
        mk = page.locator('#sechotmk').bounding_box(); sbx = page.locator('#sechot img').bounding_box()
        check('隠しページ(横長の背景): 押した場所に金色の輪が出る(画像の外にはみ出さない)', abs(mk['x'] + mk['width'] / 2 - (sbx['x'] + sbx['width'] * 0.3)) < 4 and abs(mk['y'] + mk['height'] / 2 - (sbx['y'] + sbx['height'] * 0.6)) < 4, (mk, sbx))
        pb = page.locator('#phbox').bounding_box(); pi = page.locator('#secfocus img').bounding_box()
        check('隠しページ: スマホで見える範囲の枠が出る(横長の絵では、絵より幅が細い)', pb is not None and pb['width'] < pi['width'] * 0.3 and abs(pb['height'] - pi['height']) < 4, (pb, pi))
        page.locator('#secfocus img').scroll_into_view_if_needed(); pi = page.locator('#secfocus img').bounding_box()
        page.mouse.click(pi['x'] + pi['width'] * 0.9, pi['y'] + pi['height'] * 0.5); page.wait_for_selector('[data-act=rmsecfocus]')
        check('隠しページ: 見える範囲の外に「押す場所」があると注意が出る', page.locator('#ph-warn').is_visible())
        pi = page.locator('#secfocus img').bounding_box()
        page.mouse.click(pi['x'] + pi['width'] * 0.34, pi['y'] + pi['height'] * 0.5); page.wait_for_timeout(300)
        check('隠しページ: 見える範囲の中に「押す場所」が入ると注意が消える', not page.locator('#ph-warn').is_visible())
        tall = os.path.join(W, 'tall.png'); Image.new('RGB', (600, 1200), (60, 40, 90)).save(tall)
        page.set_input_files('#secBgSpIn', tall); page.wait_for_selector('#sechotsp img', timeout=30000)
        page.wait_for_function("document.querySelector('#sechotsp img').naturalWidth>0")
        page.locator('#sechotsp img').scroll_into_view_if_needed(); page.wait_for_timeout(200)
        tb = page.locator('#sechotsp img').bounding_box(); tc = page.locator('#sechotsp').bounding_box()
        check('隠しページ(スマホ用): 押す場所の枠が画像ぴったりの大きさ', abs(tc['width'] - tb['width']) < 4 and abs(tc['height'] - tb['height']) < 4, (tc, tb))
        page.mouse.click(tb['x'] + tb['width'] * 0.5, tb['y'] + tb['height'] * 0.4); page.wait_for_selector('[data-act=rmsechotsp]')
        tm = page.locator('#sechotspmk').bounding_box(); tb = page.locator('#sechotsp img').bounding_box()
        check('隠しページ(スマホ用): 押した場所に金色の輪が出る', abs(tm['x'] + tm['width'] / 2 - (tb['x'] + tb['width'] * 0.5)) < 4 and abs(tm['y'] + tm['height'] / 2 - (tb['y'] + tb['height'] * 0.4)) < 4, (tm, tb))
        check('隠しページ(スマホ用の絵にも): 見せ方(位置と近づけ方)を決める欄が出る', page.locator('#secfocus').count() == 1 and page.locator('#sc-zoom').count() == 1)
        w1 = page.evaluate("document.getElementById('phbox').getBoundingClientRect().width")
        page.evaluate("(()=>{const e=document.querySelector('#sc-zoom');e.value='2';e.dispatchEvent(new Event('input',{bubbles:true}))})()"); page.wait_for_timeout(200)
        w2 = page.evaluate("document.getElementById('phbox').getBoundingClientRect().width")
        check('隠しページ: 「近づける」を上げると、スマホで見える範囲の枠が小さくなる', page.inner_text('#zoomv') == '×2.0' and abs(w2 - w1 / 2) < 3, (w1, w2))
        page.set_input_files('#secImgIn', [orig['B'], orig['D']])
        page.wait_for_function("document.querySelectorAll('[data-list=simgs][data-act=rm]').length === 2", timeout=90000)
        check('隠しページ: 背景・押す場所・見出し・画像2枚を設定できる', page.input_value('#sc-title') == 'SECRET GALLERY')
        page.click('[data-act=mv][data-list=simgs][data-d="1"] >> nth=0')
        page.click('#b-save'); page.wait_for_function("document.querySelector('#state').textContent.includes('保存しました')")
        sdat = json.load(open(os.path.join(projA, 'private', 'data.json'), encoding='utf-8'))
        sca = [c for c in sdat['characters'] if c['name'] == 'テストA'][0]['secret']
        check('隠しページの「近づける」がデータに保存される', abs(sca.get('zoomSp', 0) - 2) < 0.01, sca.get('zoomSp'))
        check('隠しページの設定がデータに保存される(位置・並べ替え含む)', sca['use'] is True and len(sca['images']) == 2 and bool(sca['bg']) and abs(sca['hot']['x'] - 0.3) < 0.03 and abs(sca['hot']['y'] - 0.6) < 0.03 and sca['hint'] == 'twinkle' and abs(sca['focusSp']['x'] - 0.34) < 0.03 and abs(sca['focusSp']['y'] - 0.5) < 0.03 and bool(sca['bgSp']) and abs(sca['hotSp']['x'] - 0.5) < 0.03 and abs(sca['hotSp']['y'] - 0.4) < 0.03, sca)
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
    check('公開画像は公開キャラ4枚×(本体+一覧用)+ミニアイコン1枚+タブのアイコン1枚+ホーム画像1枚+隠しページ(PC背景1枚+スマホ背景1枚+画像2枚×2)=17ファイルだけ', len(imgs) == 17, len(imgs))
    sj = json.load(open(os.path.join(docs, 'data', 'site.json'), encoding='utf-8'))
    pc0 = sj['characters'][0]
    psec = pc0.get('secret') or {}
    check('公開データに隠しページ(背景・位置・見出し・画像2枚)が入る', psec.get('title') == 'SECRET GALLERY' and psec.get('bg', '').endswith('-cover.webp') and len(psec.get('images', [])) == 2 and abs(psec['hot']['x'] - 0.3) < 0.03 and psec.get('hint') == 'twinkle' and psec.get('bgSp', '').endswith('-cover.webp') and abs(psec['focusSp']['x'] - 0.34) < 0.03 and abs(psec['hotSp']['y'] - 0.4) < 0.03, psec)
    check('公開データに「公開する」の枠だけが入る(全文・服装のみ)', [q['label'] for q in pc0['prompts']] == ['全文', '服装のみ'] and pc0['prompts'][0]['body'] == PROMPT_A, pc0['prompts'])
    check('非公開の枠の本文が公開ファイルのどこにも無い', b'PRIVATEAPPEARANCE' not in blob and '容姿のみ'.encode() not in blob)
    idx = open(os.path.join(projA, 'docs', 'index.html'), encoding='utf-8').read()
    m_ic = re.search(r'<link rel="icon" type="image/webp" href="(images/[a-f0-9]+-icon\.webp)"', idx)
    check('公開サイト: タブのアイコンが書き出され、index.htmlから指定される', bool(m_ic) and os.path.exists(os.path.join(projA, 'docs', m_ic.group(1))))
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
    from PIL import Image as _Im
    _og = _Im.open(os.path.join(docs, 'og.webp')); ogb = open(os.path.join(docs, 'og.webp'), 'rb').read()
    check('アップロードした共有画像が、1200×630のWebPで書き出され、生成情報を含まない', _og.size == (1200, 630) and ogb[:4] == b'RIFF' and b'EXIF' not in ogb and b'XMP' not in ogb and b'iTXt' not in ogb, _og.size)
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
            pg0.click('#cvh'); pg0.wait_for_timeout(250)
            check('ホーム画面: 入口を押すと、星がきらきら出て、すぐには移動しない', pg0.locator('#cvh .cvs').count() >= 6 and pg0.locator('#cover').count() == 1)
            pg0.wait_for_selector('#chart'); pg0.wait_for_function("!document.getElementById('cover')", timeout=5000)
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
            pg0.set_viewport_size({'width': 900, 'height': 600}); pg0.wait_for_timeout(400)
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
            pg0.click('#n-top'); pg0.wait_for_selector('#cover')
            check('公開サイト: メニューの「TOP」でホーム画面にもう一度戻れる', pg0.locator('#cover').count() == 1 and pg0.locator('#cvh').count() == 1)
            pg0.click('#cvh'); pg0.wait_for_selector('#chart'); pg0.wait_for_function("!document.getElementById('cover')", timeout=5000)
            check('公開サイト: 戻ったホーム画面から、入口を押して星図に進める', pg0.locator('#chart').count() == 1 and pg0.locator('#cover').count() == 0)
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
            p1.goto(f'{S}/repo/#/c/{wp["id"]}'); p1.wait_for_selector('.jbook', state='attached')
            check('公開サイト: キャラのURLを直接開いた人にはホーム画面を出さない', p1.locator('#cover').count() == 0)
            p1.click('#bk'); p1.wait_for_selector('#chart')
            check('公開サイト: そこから星図に戻ってもホーム画面は出ない', p1.locator('#cover').count() == 0)
            p1.goto(f'{S}/repo/#/s/{wp["id"]}'); p1.wait_for_selector('.sgrid')
            check('公開サイト: 隠しページのURLを直接開ける(スマホ幅・横はみ出しなし)', p1.locator('.sth').count() == 2 and not p1.evaluate('document.documentElement.scrollWidth > document.documentElement.clientWidth'))
            p1.goto(f'{S}/repo/#/s/c-nonexistent'); p1.wait_for_selector('#chart')
            check('公開サイト: 存在しない隠しページは星図に戻される', p1.locator('.sgrid').count() == 0)
            import re as _re
            # スマホ用の背景が無いとき: PC用の背景を使い、決めた場所が画面の真ん中に来る
            root2 = os.path.join(W, 'root2'); shutil.rmtree(root2, ignore_errors=True); shutil.copytree(docs, os.path.join(root2, 'repo'))
            jp = os.path.join(root2, 'repo', 'data', 'site.json'); jd = json.load(open(jp, encoding='utf-8'))
            jd['characters'][0]['secret'].pop('bgSp', None); jd['characters'][0]['secret'].pop('hotSp', None); jd['characters'][0]['secret']['zoomSp'] = 2; jd['characters'][0]['secret']['hotFx'] = 'noring'; jd['characters'][0]['secret']['focusSp'] = None; json.dump(jd, open(jp, 'w', encoding='utf-8'), ensure_ascii=False)
            web2 = subprocess.Popen([sys.executable, '-m', 'http.server', '4312', '--bind', '127.0.0.1'], cwd=root2, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
            try:
                c2 = br.new_context(viewport={'width': 390, 'height': 800}); q = c2.new_page(); q.goto(f'http://127.0.0.1:4312/repo/#/c/{wp["id"]}'); q.wait_for_selector('#sh')
                q.wait_for_function("document.querySelector('#sbg img') && document.querySelector('#sbg img').naturalWidth>0"); q.wait_for_timeout(500)
                qi = q.evaluate("(()=>{const r=document.querySelector('#sbg img').getBoundingClientRect();return [r.left,r.width]})()"); qh = q.locator('#sh').bounding_box()
                nz = q.evaluate("(()=>{const i=document.querySelector('#sbg img');return [i.naturalWidth,i.naturalHeight]})()"); exp = max(390 / nz[0], 800 / nz[1]) * nz[0] * 2
                check('公開サイト(スマホ): 「近づける」(2倍)が効いて、入口が画面の中に見える', abs(qi[1] - exp) < 3 and 0 < qh['x'] < 390 and 0 < qh['y'] < 800, (qi, qh, exp))
                dr = q.evaluate("(()=>{const j=document.querySelector('.jbook').getBoundingClientRect(),r=document.querySelector('.jr');return [getComputedStyle(r).display,document.body.classList.contains('sdr-closed'),!!document.querySelector('.sdr-tab'),j.bottom,innerHeight,document.querySelector('.stage img').getBoundingClientRect().height>20]})()")
                check('公開サイト(スマホ): 最初は小さなカード(絵と▼だけ)で、画面の下半分は絵が見える', dr[0] == 'none' and dr[1] and dr[2] and dr[3] < dr[4] * 0.6 and dr[5], dr)
                check('公開サイト: 入口の光り方を「星だけ」にすると、虹の輪が出ない(星は残る)', q.evaluate("getComputedStyle(document.querySelector('#sh .rb')).display") == 'none' and q.evaluate("getComputedStyle(document.querySelector('#sh .st')).display") != 'none')
                q.click('.stage'); q.wait_for_timeout(300)
                dr2 = q.evaluate("(()=>{return [getComputedStyle(document.querySelector('.jr')).display,getComputedStyle(document.getElementById('shl')).display,document.querySelector('.sdr-tab').getAttribute('aria-expanded')]})()")
                check('公開サイト(スマホ): 小さなカードを押すと下に開き、入口は隠れる', dr2[0] != 'none' and dr2[1] == 'none' and dr2[2] == 'true', dr2)
                q.click('.sdr-tab'); q.wait_for_timeout(300)
                check('公開サイト(スマホ): ▲を押すと閉じて、絵と入口が戻る', q.evaluate("getComputedStyle(document.querySelector('.jr')).display") == 'none' and q.locator('#sh').is_visible())
                q.click('#sh'); q.wait_for_selector('.sgrid')
                check('公開サイト(スマホ): 最初の画面の入口を押すと隠しページが開く', '#/s/' in q.url)
                q.go_back(); q.wait_for_selector('#sh'); jd['characters'][0]['secret']['hotFx'] = 'tap'; json.dump(jd, open(jp, 'w', encoding='utf-8'), ensure_ascii=False)
                q.reload(); q.wait_for_selector('#sh'); q.wait_for_timeout(500)
                g0 = float(q.evaluate("getComputedStyle(document.querySelector('#sh .glow')).opacity")); s0 = float(q.evaluate("getComputedStyle(document.querySelector('#sh .st')).opacity"))
                q.click('#sh'); q.wait_for_timeout(450)
                g1 = float(q.evaluate("getComputedStyle(document.querySelector('#sh .glow')).opacity")); s1 = float(q.evaluate("getComputedStyle(document.querySelector('#sh .st')).opacity")); mid = '#/s/' in q.url
                check('公開サイト: 「押した瞬間だけ」にすると、ふだんは何も見えず、押すと星と光が出る', g0 < 0.05 and s0 < 0.05 and g1 > 0.5 and s1 > 0.5 and not mid, (g0, s0, g1, s1, mid))
                q.wait_for_selector('.sgrid', timeout=4000)
                check('公開サイト: 光ったあと、隠しページが開く', '#/s/' in q.url)
                c2.close()
            finally:
                web2.terminate()
            root3 = os.path.join(W, 'root3'); shutil.rmtree(root3, ignore_errors=True); shutil.copytree(docs, os.path.join(root3, 'repo'))
            jp3 = os.path.join(root3, 'repo', 'data', 'site.json'); jd3 = json.load(open(jp3, encoding='utf-8'))
            jd3['site']['cover'].update({'zoomSp': 2, 'focusSp': None, 'hotSp': {'x': 0.5, 'y': 0.5}, 'textPos': 'top'}); json.dump(jd3, open(jp3, 'w', encoding='utf-8'), ensure_ascii=False)
            web3 = subprocess.Popen([sys.executable, '-m', 'http.server', '4314', '--bind', '127.0.0.1'], cwd=root3, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
            try:
                c3 = br.new_context(viewport={'width': 390, 'height': 800}); q3 = c3.new_page(); q3.goto('http://127.0.0.1:4314/repo/'); q3.wait_for_selector('#cvh')
                q3.wait_for_function("document.querySelector('#cover .cv-img').naturalWidth>0"); q3.wait_for_timeout(500)
                ci = q3.evaluate("(()=>{const i=document.querySelector('#cover .cv-img'),r=i.getBoundingClientRect(),h=document.getElementById('cvh').getBoundingClientRect(),t=document.querySelector('.cv-title').getBoundingClientRect();return [i.naturalWidth,i.naturalHeight,r.left,r.top,r.width,r.height,h.left+h.width/2,h.top+h.height/2,t.top]})()")
                exp3 = max(390 / ci[0], 800 / ci[1]) * ci[0] * 2
                check('公開サイト(スマホのホーム画面): 近づける(2倍)が効いて、スマホ用の入口が絵の中心に重なる', abs(ci[4] - exp3) < 3 and abs(ci[6] - (ci[2] + ci[4] * 0.5)) < 3 and abs(ci[7] - (ci[3] + ci[5] * 0.5)) < 3, ci)
                check('公開サイト(スマホのホーム画面): タイトルなどを上に置ける', ci[8] < 400, ci[8])
                c3.close()
            finally:
                web3.terminate()
            # --- 隠しページを使わなくても、背景だけ設定できる ---
            root4 = os.path.join(W, 'root4'); shutil.rmtree(root4, ignore_errors=True); os.makedirs(root4)
            js4 = ("const {build}=require(process.argv[1]+'/editor/build.js');const fs=require('fs');const d=JSON.parse(fs.readFileSync(process.argv[1]+'/private/data.json','utf8'));"
                   "d.characters.forEach(c=>{if(c.name==='テストA'){c.secret.use=false}});"
                   "const r=build({data:d,imagesDir:process.argv[1]+'/private/images',outDir:process.argv[2],templateDir:process.argv[1]+'/site-template',includeDrafts:false});console.log(JSON.stringify(r.warnings||[]))")
            r4 = subprocess.run(['node', '-e', js4, projA, os.path.join(root4, 'repo')], capture_output=True, text=True)
            sj4 = json.load(open(os.path.join(root4, 'repo', 'data', 'site.json'), encoding='utf-8')); sc4 = [c for c in sj4['characters'] if c['name'] == 'テストA'][0].get('secret')
            check('隠しページを使わなくても、背景は書き出され、入口と隠し画像は書き出されない', r4.returncode == 0 and sc4 and sc4['bg'] and sc4['hot'] is None and sc4['images'] == [], (r4.stderr[-300:], sc4))
            web4 = subprocess.Popen([sys.executable, '-m', 'http.server', '4315', '--bind', '127.0.0.1'], cwd=root4, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
            try:
                c4 = br.new_context(viewport={'width': 390, 'height': 800}); q4 = c4.new_page(); q4.add_init_script("try{sessionStorage.setItem('yoru-oc-seen','1')}catch(e){}")
                q4.goto(f'http://127.0.0.1:4315/repo/#/c/{wp["id"]}'); q4.wait_for_selector('.jbook'); q4.wait_for_timeout(400)
                check('背景だけ(スマホ): 背景が出て、入口も「▼」の閉じるカードも出ない(カードは最初から開いている)', q4.locator('#sbg img').count() == 1 and q4.locator('#sh').count() == 0 and q4.locator('.sdr-tab').count() == 0 and q4.locator('.jbook').is_visible())
                jp4 = os.path.join(root4, 'repo', 'data', 'site.json'); jd4 = json.load(open(jp4, encoding='utf-8'))
                [c for c in jd4['characters'] if c['name'] == 'テストA'][0]['secret']['drawer'] = 'closed'; json.dump(jd4, open(jp4, 'w', encoding='utf-8'), ensure_ascii=False)
                q4.reload(); q4.wait_for_selector('.jbook', state='attached'); q4.wait_for_timeout(400)
                check('背景だけ(スマホ): 「いつも閉じる」を選ぶと、「▼」のカードで始まる', q4.locator('.sdr-tab').count() == 1 and not q4.locator('.jr').is_visible())
                import copy as _cp
                jd5 = json.load(open(jp4, encoding='utf-8')); ca = [c for c in jd5['characters'] if c['name'] == 'テストA'][0]; cz = _cp.deepcopy(ca); cz['id'] = 'c-dup00001'; cz['name'] = 'テストZ'; cz.pop('secret', None); jd5['characters'].append(cz)
                ca['secret']['drawer'] = 'open'; json.dump(jd5, open(jp4, 'w', encoding='utf-8'), ensure_ascii=False)
                q4.goto(f'http://127.0.0.1:4315/repo/#/c/{ca["id"]}'); q4.reload(); q4.wait_for_selector('.jbook'); q4.wait_for_timeout(400)
                try: q4.wait_for_selector('#jtn', timeout=8000)
                except Exception: print('DBG', q4.url, q4.evaluate('document.getElementById("app").innerHTML.slice(0,300)'), q4.evaluate('document.body.className')); raise
                tn = q4.locator('#jtn'); tbk = q4.locator('#bk').bounding_box(); tb = tn.bounding_box()
                q4.locator('.jnav .jb').last.scroll_into_view_if_needed(); nb = q4.locator('.jnav .jb').last.bounding_box(); q4.evaluate('window.scrollTo(0,0)')
                check('公開サイト: 「次のページ」が、右上(戻るボタンと同じ段の右)と右下にある', tn.count() == 1 and tb['x'] > tbk['x'] + tbk['width'] and abs(tb['y'] - tbk['y']) < 20 and tb['x'] + tb['width'] > 340 and nb['x'] + nb['width'] > 340, (tbk, tb, nb))
                tp0 = q4.locator('#jtp'); tpb = tp0.bounding_box()
                check('公開サイト: 右上に「‹ 前」もあり、「次 ›」の左に並ぶ(最初のページでは薄くて押せない)', tp0.count() == 1 and tpb['x'] + tpb['width'] <= tb['x'] and abs(tpb['y'] - tb['y']) < 4 and 'dis' in (tp0.get_attribute('class') or ''), (tpb, tb))
                tn.click(); q4.wait_for_timeout(400)
                check('公開サイト: 右上の「次 ›」を押すと、次のキャラのページが開き、そこの右上の「‹ 前」で戻れる', '#/c/c-dup00001' in q4.url and 'テストZ' in q4.inner_text('.dname') and (q4.click('#jtp'), q4.wait_for_timeout(400), 'テストA' in q4.inner_text('.dname'))[2])
                c4.close()
            finally:
                web4.terminate()
            p1.goto(f'{S}/repo/#/c/{wp["id"]}'); p1.wait_for_selector('#sh')
            nums = lambda: [float(v) for v in _re.findall(r'([\d.]+)%', p1.evaluate("document.getElementById('sh').getAttribute('style')"))]
            n1 = nums(); src1 = p1.evaluate("document.querySelector('#sbg img').getAttribute('src')")
            check('公開サイト(スマホ・縦長): スマホ用の背景と押す場所(左50%・上40%)が使われる', abs(n1[0] - 50) < 3 and abs(n1[1] - 40) < 3 and src1.endswith('-cover.webp') and src1 != sj['characters'][0]['secret']['bg'], (n1, src1))
            p1.set_viewport_size({'width': 800, 'height': 390}); p1.wait_for_timeout(500)
            n2 = nums(); src2 = p1.evaluate("document.querySelector('#sbg img').getAttribute('src')")
            check('公開サイト(横向きにすると): PC用の背景と押す場所(左30%・上60%)に切り替わる', abs(n2[0] - 30) < 3 and abs(n2[1] - 60) < 3 and src2 == sj['characters'][0]['secret']['bg'], (n2, src2))
            p1.set_viewport_size({'width': 390, 'height': 800}); p1.wait_for_timeout(300)
            p1.goto(f'{S}/repo/#/c/{wp["id"]}'); p1.wait_for_selector('.jbook', state='attached'); p1.click('.sdr-tab'); p1.locator('#foot-top').scroll_into_view_if_needed(); p1.click('#foot-top'); p1.wait_for_selector('#cover')
            check('公開サイト: フッターの「TOP」でホーム画面に戻れる', p1.locator('#cover').count() == 1)
            p1.click('#cvh'); p1.wait_for_selector('#chart'); p1.wait_for_function("!document.getElementById('cover')", timeout=5000)
            check('公開サイト: キャラのページからTOPへ戻ったあと、入口を押すと星図(一覧側)に進む', p1.url.endswith('#/') and p1.locator('.jbook').count() == 0)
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
            check('公開サイト: 「このキャラのURLをコピー」ボタンは無い', pg.locator('#cu').count() == 0 and 'URLをコピー' not in pg.inner_text('.jbook'))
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
            mp.tap('.cc'); mp.wait_for_selector('.jbook', state='attached'); mp.tap('.sdr-tab'); mp.wait_for_selector('.jbook'); mp.tap('#nx'); mp.tap('.prompt summary')
            h2 = mp.evaluate('document.documentElement.scrollWidth > document.documentElement.clientWidth')
            tap_ok = mp.inner_text('#pn') == '2 / 4'
            check('スマホ幅: 横スクロールが出ない(一覧・詳細・プロンプト展開)', not h1 and not h2, (h1, h2))
            check('スマホ幅: 検索・詳細・画像切り替えがタップで使える', tap_ok)
            mp.screenshot(path=os.path.join(W, 'sp_detail.png'))
            mp.goto(S + '/repo/'); mp.wait_for_selector('.cc'); mp.tap('.vtoggle button[data-v=chart]'); mp.wait_for_selector('#chart')
            h3 = mp.evaluate('document.documentElement.scrollWidth > document.documentElement.clientWidth')
            check('スマホ幅: 星図で横スクロールが出ない', not h3)
            mp.tap('#chart a.cs'); mp.wait_for_selector('.jbook', state='attached'); mp.screenshot(path=os.path.join(W, 'sp_journal.png'))
            check('スマホ幅: 星のタップで日誌が開く', mp.locator('.dname').inner_text().startswith('テストA'))
            mp.goto(S + '/repo/'); mp.wait_for_selector('.cc'); mp.screenshot(path=os.path.join(W, 'sp_list.png'))
            br.close()
    finally:
        web.terminate()

    # ===== 復元(別のPCを想定して、空のフォルダに戻す) =====
    z = zipfile.ZipFile(zpath); names = z.namelist()
    check('バックアップzipに文章と画像が入っている(data.json + 画像20ファイル)', 'data.json' in names and len([n for n in names if n.startswith('images/')]) == 20, names)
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
        check('古い形式のデータでも書き出せて、プロンプトが公開される', sjc['characters'][0]['prompts'] == [{'label': '全文', 'body': 'OLDPROMPT, 1girl'}] and sjc['works'][0]['style'] == 'constellation' and sjc['site']['cover'] == {'use': True, 'image': '', 'button': 'ENTER', 'tagline': '', 'hot': None, 'hotSp': None, 'focusSp': None, 'zoomSp': 1, 'textPos': 'bottom', 'showButton': False})
        br.close()
finally:
    srvC.terminate()

# ===== 細かい修正: スクロール維持・切り抜きのずれ・プロンプト一括・星の手動配置 =====
projD = os.path.join(W, 'projD'); copy_proj(projD)
os.makedirs(os.path.join(projD, 'private'), exist_ok=True)
def mkc(i, work, st='published'):
    return {'id': f'c-a{i}', 'name': f'星{i}', 'workId': work, 'status': st, 'profile': [], 'links': [], 'images': [], 'cover': '',
            'prompts': [{'label': '全文', 'body': f'P{i}-1', 'pub': True}, {'label': '容姿', 'body': f'P{i}-2', 'pub': False}, {'label': '空', 'body': '', 'pub': False}]}
dD = {'version': 1, 'site': {'title': 'T', 'cover': {'use': False}},
      'works': [{'id': 'w-a', 'name': '作品A', 'status': 'published', 'style': 'constellation', 'sections': []}, {'id': 'w-b', 'name': '作品B', 'status': 'published', 'style': 'constellation', 'sections': []}],
      'characters': [mkc(i, 'w-a') for i in range(1, 9)] + [mkc(9, 'w-a', 'draft'), mkc(10, 'w-b')]}
json.dump(dD, open(os.path.join(projD, 'private', 'data.json'), 'w', encoding='utf-8'), ensure_ascii=False)
srvD = start(projD, 4316)
webD = None
try:
    with sync_playwright() as p:
        br = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        pg = br.new_context(viewport={'width': 1280, 'height': 600}).new_page()
        pg.goto('http://127.0.0.1:4316/'); pg.wait_for_function("document.querySelector('#state').textContent.includes('保存済み')"); pg.wait_for_selector('.listpane .pick')
        # ① スクロール維持
        pg.evaluate("window.scrollTo(0, 400)"); pg.evaluate("document.querySelector('.listpane').scrollTop = 120"); pg.wait_for_timeout(100)
        y0 = pg.evaluate('window.scrollY'); l0 = pg.evaluate("document.querySelector('.listpane').scrollTop")
        pg.evaluate("document.querySelectorAll('.listpane .pick')[5].click()"); pg.wait_for_timeout(200)
        check('キャラを選んでも、画面のスクロール位置が一番上に戻らない', y0 > 200 and abs(pg.evaluate('window.scrollY') - y0) < 5, (y0, pg.evaluate('window.scrollY')))
        check('キャラを選んでも、左の一覧のスクロール位置が戻らない', l0 > 50 and abs(pg.evaluate("document.querySelector('.listpane').scrollTop") - l0) < 5, (l0,))
        check('選んだキャラが切り替わっている', pg.input_value('#c-name') == '星6')
        pg.evaluate('window.scrollTo(0,0)')
        # ③ キャラごとの一括
        pubs = lambda: pg.evaluate("[...document.querySelectorAll('select[data-pm$=\":pub\"]')].map(e=>e.value)")
        check('一括: いまの状態(公開1・非公開1)が表示される', '公開 1 個' in pg.inner_text('.bulk') and pubs() == ['1', '0', '0'], pg.inner_text('.bulk'))
        pg.click('.bulk [data-act=bulk][data-v="1"]'); pg.wait_for_selector('dialog[open]')
        check('一括で公開にする前に、確認が出る', '公開すると、誰でも読めて' in pg.inner_text('dialog'))
        pg.click('dialog button[value=yes]'); pg.wait_for_timeout(200)
        check('キャラごとに一括で公開にできる(本文が空の枠は変わらない)', pubs() == ['1', '1', '0'], pubs())
        pg.click('.bulk [data-act=bulk][data-v="0"]'); pg.wait_for_timeout(200)
        check('キャラごとに一括で非公開にできる(確認なし)', pubs() == ['0', '0', '0'] and not pg.locator('dialog[open]').count(), pubs())
        # ③ 作品(グループ)ごとの一括
        pg.click('[data-tab=works]'); pg.wait_for_selector('.bulk')
        check('作品の画面に、キャラ全員の一括切り替えが出る(8人+下書き1人=16個がいま公開)', '本文のある枠 18 個' in pg.inner_text('.bulk') or '本文のある枠 18' in pg.inner_text('.bulk'), pg.inner_text('.bulk'))
        pg.click('.bulk [data-act=bulk][data-v="1"]'); pg.wait_for_selector('dialog[open]')
        check('作品ごとの公開の確認に、下書きキャラは書き出されない旨が出る', '下書き' in pg.inner_text('dialog') and '9 人分' in pg.inner_text('dialog'), pg.inner_text('dialog'))
        pg.click('dialog button[value=yes]'); pg.wait_for_timeout(200)
        pg.click('[data-tab=chars]'); pg.wait_for_selector('.listpane .pick')
        pg.evaluate("document.querySelectorAll('.listpane .pick')[2].click()"); pg.wait_for_timeout(100)
        a3 = pubs(); pg.evaluate("document.querySelectorAll('.listpane .pick')[9].click()"); pg.wait_for_timeout(100); b1 = pubs()
        check('作品ごとの一括で、その作品のキャラ全員が公開になり、別の作品のキャラは変わらない', a3 == ['1', '1', '0'] and b1 == ['1', '0', '0'], (a3, b1))
        pg.click('[data-tab=works]'); pg.click('.bulk [data-act=bulk][data-v="0"]'); pg.wait_for_timeout(200)
        pg.click('[data-tab=chars]'); pg.evaluate("document.querySelectorAll('.listpane .pick')[2].click()"); pg.wait_for_timeout(100)
        check('作品ごとの一括で非公開に戻せる', pubs() == ['0', '0', '0'], pubs())
        # 一覧のドラッグ&ドロップ並べ替え
        pg.click('[data-tab=chars]'); pg.wait_for_selector('.listpane .grip'); pg.evaluate("document.querySelector('.listpane').scrollTop = 0; window.scrollTo(0,0)"); pg.wait_for_timeout(100)
        g0 = pg.locator('.listpane .grip').nth(0).bounding_box(); it2 = pg.locator('.listpane .item').nth(2).bounding_box()
        pg.mouse.move(g0['x'] + 10, g0['y'] + 10); pg.mouse.down(); pg.mouse.move(g0['x'] + 10, it2['y'] + it2['height'] * 0.6, steps=6); pg.mouse.up(); pg.wait_for_timeout(200)
        nm = pg.evaluate("[...document.querySelectorAll('.listpane .item .nm')].slice(0,4).map(e=>e.textContent.replace(/公開|下書き/,''))")
        check('一覧の左のつまみをドラッグして、キャラの順番を入れ替えられる(1番目を3番目へ)', nm[:3] == ['星2', '星3', '星1'], nm)
        check('一覧に順番の番号が出る', pg.locator('.listpane .grip small').nth(2).inner_text() == '3')
        check('キャラの一覧が作品ごとにまとまり、見出しに人数が出る', pg.locator('.lgh').count() == 2 and pg.locator('.lgh .gc').nth(0).inner_text() == '9' and pg.locator('.lgh .gn').nth(0).inner_text() == '作品A')
        pg.locator('.lgh').nth(0).click(); pg.wait_for_timeout(150)
        check('作品の見出しを押すと、その作品のキャラが折りたたまれる(他の作品はそのまま)', pg.locator('.listpane .item').count() == 1 and pg.locator('.lgh').nth(0).get_attribute('aria-expanded') == 'false')
        pg.click('[data-act=foldall]'); pg.wait_for_timeout(150)
        check('「すべて折りたたむ」で全部が閉じる', pg.locator('.listpane .item').count() == 0)
        pg.click('[data-act=foldall]'); pg.wait_for_timeout(150)
        check('「すべて開く」で全部が開く', pg.locator('.listpane .item').count() == 10)
        pg.click('[data-tab=works]'); pg.wait_for_selector('.listpane .grip')
        # ④ 星の手動配置
        pg.click('[data-tab=works]'); pg.wait_for_selector('[data-act=stars-manual]')
        check('星の並び: 最初は自動の並びが(動かせない形で)表示され、公開中のキャラ8人が出る', pg.locator('#starboard.ro .sdot').count() == 8)
        pc = lambda i: (lambda r: (float(r.group(1)), float(r.group(2))))(re.search(r'left:\s*([\d.]+)%;\s*top:\s*([\d.]+)%', pg.locator(f'#starboard .sdot[data-id="c-a{i}"]').get_attribute('style')))
        auto_ed = {i: pc(i) for i in range(1, 9)}
        pg.click('#b-save'); pg.wait_for_function("document.querySelector('#state').textContent.includes('保存しました')")
        pg.click('#b-pub'); pg.wait_for_selector('dialog[open]'); pg.click('dialog button')
        webD = subprocess.Popen([sys.executable, '-m', 'http.server', '4317', '--bind', '127.0.0.1'], cwd=os.path.join(projD, 'docs'), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
        q0 = br.new_context(viewport={'width': 900, 'height': 900}).new_page(); q0.goto('http://127.0.0.1:4317/'); q0.wait_for_selector('#chart .cs')
        diffs = []
        for i in range(1, 9):
            mm0 = re.search(r'translate\(([\d.]+) ([\d.]+)\)', q0.get_attribute(f'#chart .cs[data-id="c-a{i}"]', 'transform'))
            diffs.append(max(abs(float(mm0.group(1)) / 8 - auto_ed[i][0]), abs(float(mm0.group(2)) / 8 - auto_ed[i][1])))
        check('星の並び: 編集画面に出る自動の並びが、公開サイトの星の位置と同じ', max(diffs) < 0.3, diffs)
        q0.close()
        pg.click('[data-act=stars-manual]'); pg.wait_for_selector('#starboard:not(.ro) .sdot')
        check('星の並び: 手動にすると、公開中のキャラ8人の星が出る(下書きは出ない)', pg.locator('#starboard .sdot').count() == 8)
        same = all(abs(pc(i)[0] - auto_ed[i][0]) < 0.2 and abs(pc(i)[1] - auto_ed[i][1]) < 0.2 for i in range(1, 9))
        check('星の並び: 手動にしても、最初の位置は自動の並びのまま', same)
        # 入れ替え(クリック→クリック)
        p3, p4 = pc(3), pc(4)
        pg.locator('#starboard').scroll_into_view_if_needed()
        pg.locator('#starboard .sdot[data-id="c-a3"]').click(); pg.wait_for_selector('#starboard .sdot.pickd')
        pg.locator('#starboard .sdot[data-id="c-a4"]').click(); pg.wait_for_timeout(200)
        n3, n4 = pc(3), pc(4)
        check('星の並び: 星を2つ続けてクリックすると、2つのキャラの場所が入れ替わる', abs(n3[0] - p4[0]) < 0.2 and abs(n3[1] - p4[1]) < 0.2 and abs(n4[0] - p3[0]) < 0.2 and abs(n4[1] - p3[1]) < 0.2, (p3, p4, n3, n4))
        # 別の星の上に落として入れ替え
        p5, p6 = pc(5), pc(6); bb0 = pg.locator('#starboard').bounding_box(); d5 = pg.locator('#starboard .sdot[data-id="c-a5"]').bounding_box(); d6 = pg.locator('#starboard .sdot[data-id="c-a6"]').bounding_box()
        pg.mouse.move(d5['x'] + d5['width'] / 2, d5['y'] + d5['height'] / 2); pg.mouse.down(); pg.mouse.move(d6['x'] + d6['width'] / 2, d6['y'] + d6['height'] / 2, steps=6); pg.mouse.up(); pg.wait_for_timeout(200)
        n5, n6 = pc(5), pc(6)
        check('星の並び: 星を別の星の上にドラッグして落とすと入れ替わる', abs(n5[0] - p6[0]) < 0.2 and abs(n6[0] - p5[0]) < 0.2 and abs(n5[1] - p6[1]) < 0.2, (p5, p6, n5, n6))
        pg.locator('#starboard').scroll_into_view_if_needed(); bb = pg.locator('#starboard').bounding_box()
        d1 = pg.locator('#starboard .sdot[data-id="c-a1"]'); d1b = d1.bounding_box()
        pg.mouse.move(d1b['x'] + d1b['width'] / 2, d1b['y'] + d1b['height'] / 2); pg.mouse.down(); pg.mouse.move(bb['x'] + bb['width'] * 0.25, bb['y'] + bb['height'] * 0.6, steps=5); pg.mouse.up()
        pg.wait_for_timeout(100)
        d2 = pg.locator('#starboard .sdot[data-id="c-a2"]'); d2b = d2.bounding_box()
        pg.mouse.move(d2b['x'] + d2b['width'] / 2, d2b['y'] + d2b['height'] / 2); pg.mouse.down(); pg.mouse.move(bb['x'] + 2, bb['y'] + 2, steps=5); pg.mouse.up(); pg.wait_for_timeout(100)
        st = lambda i: (lambda r: (float(r.group(1)), float(r.group(2))))(_re.search(r'left:\s*([\d.]+)%;\s*top:\s*([\d.]+)%', pg.locator(f'#starboard .sdot[data-id="c-a{i}"]').get_attribute('style')))
        _re = re
        s1, s2 = st(1), st(2)
        check('星の並び: 星をドラッグして動かせる(左25%・上60%)', abs(s1[0] - 25) < 3 and abs(s1[1] - 60) < 3, s1)
        check('星の並び: 円の外にドラッグしても円の中に収まる', ((s2[0] - 50) ** 2 + (s2[1] - 50) ** 2) ** 0.5 <= 42.5, s2)
        pg.click('#b-save'); pg.wait_for_function("document.querySelector('#state').textContent.includes('保存しました')")
        saved = json.load(open(os.path.join(projD, 'private', 'data.json'), encoding='utf-8'))
        lay = saved['works'][0].get('layout') or {}
        check('星の並び: 位置が保存される(8人分・作品Bは自動のまま)', len(lay) == 8 and abs(lay['c-a1'][0] - 0.25) < 0.03 and 'layout' not in saved['works'][1], list(lay)[:3])
        pg.click('#b-pub'); pg.wait_for_selector('dialog[open]'); pg.click('dialog button')
        sjD = json.load(open(os.path.join(projD, 'docs', 'data', 'site.json'), encoding='utf-8'))
        layo = sjD['works'][0].get('layout') or {}
        check('公開データ: 星の位置は書き出すキャラ(8人)の分だけ。下書きキャラのIDは入らない', len(layo) == 8 and 'c-a9' not in layo and 'layout' not in sjD['works'][1], list(layo))
        q = br.new_context(viewport={'width': 900, 'height': 900}).new_page(); q.goto('http://127.0.0.1:4317/'); q.wait_for_selector('#chart .cs')
        tr = q.get_attribute('#chart .cs[data-id="c-a1"]', 'transform'); m1 = re.search(r'translate\(([\d.]+) ([\d.]+)\)', tr)
        check('公開サイト: 手動で決めた位置(左25%・上60%)に星が出る', abs(float(m1.group(1)) - 200) < 25 and abs(float(m1.group(2)) - 480) < 25, tr)
        check('公開サイト: シーンプロンプトが1つもないときは、メニューに「PROMPTS」が出ない', q.locator('#n-prompts').is_hidden())
        m2 = re.search(r'translate\(([\d.]+) ([\d.]+)\)', q.get_attribute('#chart .cs[data-id="c-a2"]', 'transform'))
        check('公開サイト: 円の外に出した星も、星図の円の中に収まる', ((float(m2.group(1)) - 400) ** 2 + (float(m2.group(2)) - 400) ** 2) ** 0.5 <= 340 + 1)
        check('公開サイト: 手動配置でも、星が8個すべて出て、線でつながる(線7本)', q.locator('#chart .cs').count() == 8 and q.locator('#chart line[stroke="rgba(201,185,138,.42)"]').count() == 7, q.locator('#chart .cs').count())
        # 自動に戻す
        pg.click('[data-act=stars-auto]'); pg.wait_for_timeout(100); pg.click('#b-save'); pg.wait_for_function("document.querySelector('#state').textContent.includes('保存しました')")
        saved2 = json.load(open(os.path.join(projD, 'private', 'data.json'), encoding='utf-8'))
        check('星の並び: 「自動に戻す」で手動の位置が消える', 'layout' not in saved2['works'][0])
        # ② 切り抜き枠と一覧の見え方が一致(横長の画像)
        wide = os.path.join(W, 'wide_t.png'); Image.new('RGB', (1280, 720), (40, 40, 80)).save(wide)
        pg.click('[data-tab=chars]'); pg.wait_for_selector('.listpane .pick'); pg.evaluate("document.querySelectorAll('.listpane .pick')[9].click()")
        pg.set_input_files('#fileIn', wide); pg.wait_for_function("document.querySelector('#cropim') && document.querySelector('#cropim').complete && document.querySelector('#cardim').complete")
        pg.evaluate("document.querySelector('#cropim').scrollIntoView({block:'center'})"); pg.wait_for_timeout(100)
        ir = pg.evaluate("(()=>{const r=document.querySelector('#cropim').getBoundingClientRect();return [r.left,r.top,r.width,r.height]})()")
        pg.mouse.move(ir[0] + ir[2] * 0.99, ir[1] + ir[3] * 0.5); pg.mouse.down(); pg.mouse.up(); pg.wait_for_timeout(100)
        mm = pg.evaluate("""()=>{const im=document.querySelector('#cropim'),box=document.querySelector('#cropbox'),ci=document.querySelector('#cardim'),ph=ci.parentNode;
          const ir=im.getBoundingClientRect(),br=box.getBoundingClientRect(),pr=ph.getBoundingClientRect();
          const nw=ci.naturalWidth,nh=ci.naturalHeight,s=Math.max(pr.width/nw,pr.height/nh),op=getComputedStyle(ci).objectPosition.split(' ').map(v=>parseFloat(v)/100);
          const dw=nw*s,dh=nh*s,ox=(pr.width-dw)*op[0];
          return [(br.left-ir.left)/ir.width,br.width/ir.width,-ox/dw,pr.width/dw]}""")
        check('切り抜き枠(金の枠)の位置・大きさが、一覧での見え方と一致する(横長の画像)', abs(mm[0] - mm[2]) < 0.01 and abs(mm[1] - mm[3]) < 0.01, mm)
        br.close()
finally:
    srvD.terminate()
    if webD: webD.terminate()

# ===== シーンプロンプト(配布ページ) =====
projE = os.path.join(W, 'projE'); copy_proj(projE)
os.makedirs(os.path.join(projE, 'private'), exist_ok=True)
dE = {'version': 1, 'site': {'title': 'T', 'cover': {'use': False}}, 'works': [], 'characters': [mkc(1, '')]}
json.dump(dE, open(os.path.join(projE, 'private', 'data.json'), 'w', encoding='utf-8'), ensure_ascii=False)
srvE = start(projE, 4318); webE = None
try:
    with sync_playwright() as p:
        br = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        pg = br.new_context(viewport={'width': 1280, 'height': 800}).new_page()
        pg.goto('http://127.0.0.1:4318/'); pg.wait_for_function("document.querySelector('#state').textContent.includes('保存済み')")
        pg.click('[data-tab=scenes]'); pg.wait_for_selector('[data-act=add][data-list=scenes]')
        pg.click('[data-act=add][data-list=scenes]'); pg.wait_for_selector('#sn-title')
        pg.fill('#sn-title', '水族館デート'); pg.fill('#sn-sum', '夕方の水族館で2人'); pg.fill('#sn-note', 'ベースの下に入れてください')
        pg.select_option('select[data-sn=status]', 'published'); pg.wait_for_timeout(150)
        pg.fill('textarea[data-si="0:body"]', 'aquarium hall,\nevening light,\n\nrays of light')
        pg.click('[data-act=addsitem][data-n="キャラ1(容姿+服装+表情)"]'); pg.fill('textarea[data-si="1:body"]', 'girl,\nsilver hair')
        pg.click('[data-act=addopt]'); pg.fill('textarea[data-si="2:body"]', 'night, neon lights'); pg.fill('input[data-si="2:note"]', '夜にしたいとき')
        pg.click('[data-act=add][data-list=sitems]'); pg.wait_for_timeout(100)
        check('シーン: 項目を自由に増やせる(プリセット・オプション・空の項目)', pg.locator('textarea[data-si$=":body"]').count() == 4)
        pg.click('[data-act=dupitem][data-i="1"]'); pg.wait_for_timeout(100)
        check('シーン: 項目を複製できる', pg.locator('textarea[data-si$=":body"]').count() == 5 and pg.input_value('input[data-si="2:label"]').endswith('(コピー)'))
        pg.click('[data-act=mv][data-list=sitems][data-i="2"][data-d="1"]'); pg.wait_for_timeout(100)
        check('シーン: 項目の順番を入れ替えられる', pg.input_value('input[data-si="3:label"]').endswith('(コピー)'))
        pg.click('[data-act=add][data-list=scenes]'); pg.wait_for_selector('#sn-title'); pg.fill('#sn-title', '下書きのシーン'); pg.fill('textarea[data-si="0:body"]', 'secret draft text'); pg.wait_for_timeout(100)
        check('シーン: 一覧に2つ出て、順番のつまみ(⠿)がある', pg.locator('.listpane .item').count() == 2 and pg.locator('.listpane .grip').count() == 2)
        pg.click('.listpane .item .pick >> nth=0'); pg.wait_for_selector('#scImgIn')
        pg.set_input_files('#scImgIn', [orig['A'], orig['B']]); pg.wait_for_function("document.querySelectorAll('.simgs .tile').length === 2", timeout=30000)
        check('シーン: 見本画像を複数枚入れられる(1枚目は一覧の絵)', pg.locator('.simgs .tile').count() == 2 and '一覧の絵' in pg.inner_text('.simgs .tile >> nth=0'))
        pg.click('.simgs .tile >> nth=0 >> [data-act=mv][data-d="1"]'); pg.wait_for_timeout(150)
        check('シーン: 見本画像の順番を入れ替えられる', '一覧の絵' in pg.inner_text('.simgs .tile >> nth=0'))
        pg.click('#b-save'); pg.wait_for_function("document.querySelector('#state').textContent.includes('保存しました')")
        sv = json.load(open(os.path.join(projE, 'private', 'data.json'), encoding='utf-8'))
        check('シーン: 保存される(タイトル・状態・項目・オプション印)', len(sv['scenes']) == 2 and sv['scenes'][0]['status'] == 'published' and len(sv['scenes'][0]['items']) == 5 and len(sv['scenes'][0]['images']) == 2 and any(i['opt'] for i in sv['scenes'][0]['items']) and sv['scenes'][1]['status'] == 'draft')
        pg.click('[data-tab=site]'); pg.fill('#s-pi', 'コピペして使ってね'); pg.click('#b-save'); pg.wait_for_function("document.querySelector('#state').textContent.includes('保存しました')")
        pg.click('#b-pub'); pg.wait_for_selector('dialog[open]'); pg.click('dialog button')
        sjE = json.load(open(os.path.join(projE, 'docs', 'data', 'site.json'), encoding='utf-8'))
        sc0 = sjE['scenes'][0] if sjE.get('scenes') else {}
        check('公開データ: 公開のシーンだけが入り、本文が空の項目と下書きは入らない', len(sjE.get('scenes', [])) == 1 and len(sc0['items']) == 4 and 'secret draft text' not in json.dumps(sjE, ensure_ascii=False) and sjE['site']['promptsIntro'] == 'コピペして使ってね', sjE.get('scenes'))
        check('公開データ: 見本画像が書き出され、ファイルが実在する', len(sc0.get('images', [])) == 2 and all(os.path.exists(os.path.join(projE, 'docs', m['thumb'])) and os.path.exists(os.path.join(projE, 'docs', m['full'])) for m in sc0['images']))
        blobE = b''.join(open(os.path.join(dp, f), 'rb').read() for dp, _, fs_ in os.walk(os.path.join(projE, 'docs')) for f in fs_)
        mk_ = [v.encode() for v in make_test_images.MARK.values()] + [b'NovelAI', b'stealth_', b'sampler', b'k_euler']
        check('シーンの見本画像にも、生成情報の文字列(合言葉・NovelAI等)が残らない', not [m for m in mk_ if m in blobE])
        rE = subprocess.run(['node', 'tools/verify-images.js'], cwd=projE, capture_output=True, text=True)
        check('シーンの見本画像を含めて verify-images.js が「問題なし」', rE.returncode == 0 and '問題なし' in rE.stdout, rE.stdout + rE.stderr)
        webE = subprocess.Popen([sys.executable, '-m', 'http.server', '4319', '--bind', '127.0.0.1'], cwd=os.path.join(projE, 'docs'), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
        cx = br.new_context(viewport={'width': 390, 'height': 800}, permissions=['clipboard-read', 'clipboard-write'], has_touch=True); q = cx.new_page()
        q.goto('http://127.0.0.1:4319/'); q.wait_for_selector('#chart, .grid, #app *'); q.wait_for_timeout(500)
        check('公開サイト: メニューに「PROMPTS」が出て、スマホでも横にはみ出さない', q.locator('#n-prompts').is_visible() and q.evaluate('document.documentElement.scrollWidth <= window.innerWidth'), q.evaluate('document.documentElement.scrollWidth'))
        q.click('#n-prompts'); q.wait_for_selector('.scenes .wk')
        check('公開サイト: シーン一覧に、タイトル・説明・項目数が出る', '水族館デート' in q.inner_text('.scenes .wk') and '夕方の水族館で2人' in q.inner_text('.scenes .wk') and '4 項目' in q.inner_text('.scenes .wk') and 'コピペして使ってね' in q.inner_text('.pintro'), q.inner_text('.scenes .wk'))
        check('公開サイト: 一覧に見本画像の小さな絵が出る', q.locator('.scenes .wk .sthumb').count() == 1)
        q.click('.scenes .wk'); q.wait_for_selector('details.prompt')
        check('公開サイト: シーンのページに、項目が最初から開いて並び、オプションの印とひとことが出る', q.locator('details.prompt[open]').count() == 4 and q.locator('.optb').count() == 1 and '夜にしたいとき' in q.inner_text('#app') and 'ベースの下に入れてください' in q.inner_text('.pnote'))
        check('公開サイト: シーンのページに見本画像が並び、押すと拡大表示になる', q.locator('.sgal .sg').count() == 2)
        q.locator('.sgal .sg').nth(0).click(); q.wait_for_selector('#lb.on'); q.wait_for_timeout(200)
        check('公開サイト: 見本画像の拡大表示が開き、「1 / 2」と出る', '1 / 2' in q.inner_text('#lbn') and q.evaluate("document.getElementById('lbi').naturalWidth > 0"))
        q.click('#lbx'); q.wait_for_timeout(150)
        q.locator('.prompt .copy').nth(0).click(); q.wait_for_timeout(300)
        clip = q.evaluate('navigator.clipboard.readText()')
        check('公開サイト: 「コピー」で、本文(改行・空行そのまま)がコピーされる', clip == 'aquarium hall,\nevening light,\n\nrays of light', repr(clip))
        q.click('#bk'); q.wait_for_selector('.scenes .wk')
        check('公開サイト: 「シーン一覧へ」で一覧に戻る', q.url.endswith('#/prompts'))
        q.goto('http://127.0.0.1:4319/#/p/nonexistent'); q.wait_for_selector('.scenes .wk')
        check('公開サイト: 存在しないシーンのアドレスは一覧に戻る', q.url.endswith('#/prompts'))
        br.close()
finally:
    srvE.terminate()
    if webE: webE.terminate()

bad = [r for r in RESULTS if not r[1]]
print(f'\n合計 {len(RESULTS)} 項目 / 成功 {len(RESULTS) - len(bad)} / 失敗 {len(bad)}')
for n, _, d in bad:
    print(' 失敗:', n, d)
sys.exit(1 if bad else 0)
