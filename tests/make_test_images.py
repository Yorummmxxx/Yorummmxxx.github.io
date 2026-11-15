"""生成情報入りのテスト画像を作る。
- A: 縦長PNG(透明度チャンネルに stealth_pngcomp + PNGの文字情報)
- B: 横長JPEG(EXIFとJPEGコメントに生成情報)
- C: 透明背景PNG(本物の透明部分 + 透明度チャンネルの隠し情報 + PNGの文字情報)
- D: RGB PNG(RGBの最下位ビットに stealth_rgbcomp)
- E: 下書き用PNG(別の合言葉入り)
"""
import json, os, random, sys
from PIL import Image, ImageDraw, ImageFilter
from PIL.PngImagePlugin import PngInfo

sys.path.insert(0, os.path.dirname(__file__))
import stealth

MARK = {'A': 'SECRETPROMPT-ALPHA-A1', 'B': 'SECRETPROMPT-EXIF-B2', 'C': 'SECRETPROMPT-TRANSP-C3', 'D': 'SECRETPROMPT-RGB-D4', 'E': 'DRAFTSECRET-IMG-E5'}


def art(w, h, seed, hue):
    rnd = random.Random(seed)
    im = Image.new('RGB', (w, h))
    px = im.load()
    for y in range(h):
        for x in range(w):
            t = y / h
            n = rnd.randint(-6, 6)  # 細かいノイズ(最下位ビットの情報が意味を持つように)
            px[x, y] = (max(0, min(255, int(30 + 90 * t + hue[0] + n))), max(0, min(255, int(28 + 60 * t + hue[1] + n))), max(0, min(255, int(60 + 110 * (1 - t) + hue[2] + n))))
    d = ImageDraw.Draw(im)
    d.ellipse((w * .3, h * .15, w * .7, h * .15 + w * .4), fill=(225, 215, 235))
    d.polygon([(w * .15, h), (w * .5, h * .5), (w * .85, h)], fill=(120, 110, 160))
    return im.filter(ImageFilter.GaussianBlur(0.6))


def info(key):
    return json.dumps({'prompt': '1boy, silver hair, ' + MARK[key], 'uc': 'lowres, bad anatomy', 'steps': 28, 'sampler': 'k_euler_ancestral', 'seed': 1234567 + ord(key), 'Software': 'NovelAI'}, ensure_ascii=False)


def text_chunks(key):
    meta = PngInfo()
    meta.add_text('Title', 'AI generated image')
    meta.add_text('Description', '1boy, silver hair, ' + MARK[key])
    meta.add_text('Software', 'NovelAI')
    meta.add_text('Source', 'NovelAI Diffusion V4')
    meta.add_text('Comment', info(key))
    return meta


def make(outdir):
    os.makedirs(outdir, exist_ok=True)
    paths = {}
    # A
    a = stealth.embed_alpha(art(720, 1080, 1, (0, 0, 10)), info('A'))
    paths['A'] = os.path.join(outdir, 'A_portrait_alpha.png'); a.save(paths['A'], pnginfo=text_chunks('A'))
    # B
    b = art(1200, 700, 2, (20, 0, 0))
    ex = Image.Exif(); ex[0x010E] = '1boy ' + MARK['B']; ex[0x0131] = 'NovelAI'; ex[0x9286] = info('B')
    paths['B'] = os.path.join(outdir, 'B_landscape_exif.jpg'); b.save(paths['B'], quality=92, exif=ex, comment=info('B').encode('utf-8'))
    # C 透明背景(円の内側だけ不透明)
    c = art(800, 800, 3, (0, 20, 0)).convert('RGBA')
    mask = Image.new('L', c.size, 0); ImageDraw.Draw(mask).ellipse((60, 60, 740, 740), fill=255)
    c.putalpha(mask)
    c = stealth.embed_alpha(c, info('C'))
    paths['C'] = os.path.join(outdir, 'C_transparent_alpha.png'); c.save(paths['C'], pnginfo=text_chunks('C'))
    # D
    d = stealth.embed_rgb(art(600, 800, 4, (0, 0, 0)), info('D'))
    paths['D'] = os.path.join(outdir, 'D_rgb_lsb.png'); d.save(paths['D'], pnginfo=text_chunks('D'))
    # E 下書き用
    e = stealth.embed_alpha(art(640, 900, 5, (30, 30, 0)), info('E'))
    paths['E'] = os.path.join(outdir, 'E_draft_alpha.png'); e.save(paths['E'], pnginfo=text_chunks('E'))
    return paths


if __name__ == '__main__':
    p = make(sys.argv[1] if len(sys.argv) > 1 else 'testimgs')
    for k, v in p.items():
        print(k, v)
