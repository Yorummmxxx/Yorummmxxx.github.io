"""NovelAI形式の「透明度チャンネルに隠された生成情報」を作る・読む(検証用)。
sd-webui系の stealth_pnginfo / stealth_pngcomp / stealth_rgbinfo / stealth_rgbcomp と同じ並び
(列ごとに上から下、最下位ビットを使う)で実装。"""
import gzip
from PIL import Image

SIGS_A = {'stealth_pnginfo': False, 'stealth_pngcomp': True}
SIGS_RGB = {'stealth_rgbinfo': False, 'stealth_rgbcomp': True}


def _bits(data: bytes) -> str:
    return ''.join(f'{b:08b}' for b in data)


def embed_alpha(im: Image.Image, text: str, compressed=True) -> Image.Image:
    """RGBA画像の透明度の最下位ビットへ text を埋め込む。元の透明度の上位7ビットは保つ。"""
    im = im.convert('RGBA')
    sig = 'stealth_pngcomp' if compressed else 'stealth_pnginfo'
    raw = text.encode('utf-8')
    payload = gzip.compress(raw) if compressed else raw
    bits = _bits(sig.encode()) + f'{len(payload) * 8:032b}' + _bits(payload)
    w, h = im.size
    if len(bits) > w * h:
        raise ValueError('画像が小さすぎます')
    px = im.load()
    i = 0
    for x in range(w):
        for y in range(h):
            r, g, b, a = px[x, y]
            if i < len(bits):
                a = (a & ~1) | int(bits[i])
                i += 1
            else:
                a = (a & ~1) | (hash((x, y)) & 1)  # 残りもビットを揃えて痕跡を均一にする
            px[x, y] = (r, g, b, a)
    return im


def embed_rgb(im: Image.Image, text: str, compressed=True) -> Image.Image:
    """RGB画像のRGB各チャンネルの最下位ビットへ text を埋め込む。"""
    im = im.convert('RGB')
    sig = 'stealth_rgbcomp' if compressed else 'stealth_rgbinfo'
    raw = text.encode('utf-8')
    payload = gzip.compress(raw) if compressed else raw
    bits = _bits(sig.encode()) + f'{len(payload) * 8:032b}' + _bits(payload)
    w, h = im.size
    if len(bits) > w * h * 3:
        raise ValueError('画像が小さすぎます')
    px = im.load()
    i = 0
    for x in range(w):
        for y in range(h):
            c = list(px[x, y])
            for k in range(3):
                if i < len(bits):
                    c[k] = (c[k] & ~1) | int(bits[i])
                    i += 1
            px[x, y] = tuple(c)
    return im


def extract(im: Image.Image):
    """画像から隠された生成情報を取り出す。見つからなければ None。"""
    w, h = im.size
    has_alpha = im.mode in ('RGBA', 'LA') or (im.mode == 'P' and 'transparency' in im.info)
    im = im.convert('RGBA')
    px = im.load()
    buf_a, buf_rgb = '', ''
    for x in range(min(w, 64 * 8)):  # 署名と長さを読める分だけ先頭の列を見る
        for y in range(h):
            r, g, b, a = px[x, y]
            if has_alpha:
                buf_a += str(a & 1)
            buf_rgb += f'{r & 1}{g & 1}{b & 1}'
        if len(buf_a) >= 15 * 8 + 32 or len(buf_rgb) >= 15 * 8 + 32:
            break
    for buf, sigs, name in ((buf_a, SIGS_A, 'alpha'), (buf_rgb, SIGS_RGB, 'rgb')):
        if len(buf) < 15 * 8:
            continue
        sig = bytes(int(buf[i:i + 8], 2) for i in range(0, 15 * 8, 8)).decode('utf-8', errors='ignore')
        if sig in sigs:
            return _read_all(im, has_alpha, name, sigs[sig])
    return None


def _read_all(im, has_alpha, mode, compressed):
    w, h = im.size
    px = im.load()
    stream = ''
    for x in range(w):
        for y in range(h):
            r, g, b, a = px[x, y]
            stream += str(a & 1) if mode == 'alpha' else f'{r & 1}{g & 1}{b & 1}'
        if len(stream) > 15 * 8 + 32 and len(stream) >= 15 * 8 + 32 + int(stream[15 * 8:15 * 8 + 32], 2):
            break
    n = int(stream[15 * 8:15 * 8 + 32], 2)
    data = stream[15 * 8 + 32:15 * 8 + 32 + n]
    raw = bytes(int(data[i:i + 8], 2) for i in range(0, len(data), 8))
    if compressed:
        raw = gzip.decompress(raw)
    return raw.decode('utf-8', errors='replace')
