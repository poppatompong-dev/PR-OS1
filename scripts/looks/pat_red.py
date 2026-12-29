# ภัส: ลุคแซนตี้ กระโปรงแดง โบว์แดงที่ผม (her request of 23 Dec 2026). Two samples to choose from.
#   python3 pat_red.py <out dir> [--poses stand,wave]     (needs numpy, pillow, scipy)
import os, sys, glob
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi
import xmas_team as x

BASE = dict(x.LOOKS['pat'], top=x.RED, skirt=x.RED, boots=x.RED, held='gift')
BASE.pop('tree')
STYLES = {'santy': dict(BASE, fur=x.WHITE), 'gold': dict(BASE, fur=x.GOLD)}

def bow(hd, knot):
    """A big ribbon bow on the hair, tails hanging behind it."""
    cx, top, _ = x.head_box(hd); g = x.layer(); d = ImageDraw.Draw(g); px, py = cx + 10, top + 1
    dark = (170, 20, 34)
    for q in (-1, 1):
        d.polygon(x.sc([(px, py), (px + q * 9, py + 24), (px + q * 17, py + 19), (px + q * 22, py + 23), (px + q * 8, py)]), fill=dark + (255,))
        loop = x.bez([(px, py), (px + q * 14, py - 30), (px + q * 44, py - 28), (px + q * 38, py - 2)], 24) + x.bez([(px + q * 38, py - 2), (px + q * 34, py + 16), (px + q * 14, py + 12), (px, py)], 24)
        d.polygon(x.sc(loop), fill=x.RED + (255,))
        inner = x.bez([(px + q * 7, py - 3), (px + q * 18, py - 15), (px + q * 30, py - 14), (px + q * 27, py - 4)], 16) + x.bez([(px + q * 27, py - 4), (px + q * 20, py + 4), (px + q * 7, py)], 12)
        d.polygon(x.sc(inner), fill=dark + (255,))
    x.blob(d, px, py - 1, 8, knot)
    return x.down(x.solid(g, r=5))

def draw(style, pose):
    lk = STYLES[style]; d = os.path.join(lk['dir'], lk['id'])
    img, b = x.dress(lk, pose); img, sk = x.draw_skirt(img, b, lk, pose)
    hd = x.load(d, pose).copy(); m = ndi.binary_erosion(x.head_mask(d, pose), iterations=1)
    hd[..., 3] *= ndi.gaussian_filter(m.astype(np.float32), .7) * np.clip((x.NECK - np.arange(x.H)) / 10, 0, 1)[:, None]
    hat, neck = bow(hd, x.RED if style == 'santy' else x.GOLD), x.neck_piece(lk)
    out = x.sticker([hat, neck, hd, sk])
    for p in (img, neck, hd, hat): out = x.over(out, p)
    return x.with_held(lk, pose, out, b['hand'])

if __name__ == '__main__':
    args = sys.argv[1:]; only = None
    if '--poses' in args: i = args.index('--poses'); only = args[i + 1].split(','); del args[i:i + 2]
    for s in STYLES:
        os.makedirs(os.path.join(args[0], s), exist_ok=True)
        lk = STYLES[s]
        for p in only or sorted(os.path.basename(f)[:-5] for f in glob.glob(os.path.join(lk['dir'], lk['id'], '*.webp'))):
            Image.fromarray(draw(s, p).clip(0, 255).astype('uint8')).save(os.path.join(args[0], s, p + '.webp'), quality=88, method=6)
