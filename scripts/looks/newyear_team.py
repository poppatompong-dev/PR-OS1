# ชุดปีใหม่ทั้งทีม (28 Dec 2026). Writes public/cast-newyear/<id>/<pose>.webp and never
# touches public/cast (src/lib/monitor/cast.ts picks the folder by date, 26 Dec – 3 Jan).
# Nobody is dressed alike, and nobody repeats their Christmas part. Next year: swap the parts.
#   พี่ไป๋ ราตรีดวงดาว · พี่เอิร์ธ คุณเที่ยงคืน · กุ๊ก จรวดพลุ · นัท สาวปาร์ตี้ · แป้ง เจ้าหญิงดอกไม้ไฟ
#   แข น้องแพะปีมะแม · ภัส เค้กปีใหม่ · พี่เอ๋ เชฟปาร์ตี้ · คุณสมัชชา พิธีกรนับถอยหลัง
# The TV keeps these files for days: after changing a drawing, use a new folder name (-v2).
#   python3 newyear_team.py [person ...] [--poses stand,sit]     (needs numpy, pillow, scipy)
#
# The body, shading and sticker edge come from xmas_team.py; only the drawn pieces are new.
import os, sys, glob, math
from functools import lru_cache
from multiprocessing import Pool
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi
import xmas_team as x
from xmas_team import CAST, SRC, Z, W, H, S, NECK, HAND, WHITE, GOLD, BLACK, layer, down, over, solid, sc, blob, bez, fur, step, mixin, lum, load, head_mask, head_box, sticker, star_pts, dist

OUT = os.path.join(x.ROOT, 'public', 'cast-newyear')
NAVY, INK, RED, TEAL, CORAL, WOOL, PINK, CHOC, ORANGE, GREEN = (40, 52, 128), (46, 44, 58), (224, 52, 48), (34, 178, 186), (255, 122, 92), (250, 240, 222), (250, 138, 176), (122, 74, 50), (246, 138, 40), (16, 134, 96)
PARTY = [(255, 93, 138), (255, 200, 60), (70, 170, 240), (120, 210, 130), (160, 120, 240)]
LOOKS = {
    'pai':   dict(id=Z + '01', dir=CAST, top=NAVY, pants=NAVY, boots=GOLD, fur=GOLD, belt=(26, 34, 92), pattern='stars', neck='collar', hat='moon', held='sparkler', back='cape'),
    'earth': dict(id=Z + '02', dir=CAST, top=INK, pants=INK, boots=(30, 28, 36), fur=(70, 66, 84), pattern='tuxedo', neck='bowtie', hat='clock', held='watch'),
    'kook':  dict(id=Z + '03', dir=CAST, top=RED, pants=RED, boots=(120, 126, 146), fur=(255, 206, 70), pattern='rocket', neck='ring', hat='nose', held='firework'),
    'nat':   dict(id=Z + '04', dir=SRC, top=WHITE, pants=WHITE, boots=TEAL, fur=TEAL, pattern='confetti', skirt='party', neck='collar', hat='cone', held='popper'),
    'pang':  dict(id=Z + '05', dir=CAST, gown=CORAL, held='balloon', back='burst'),
    'kae':   dict(id=Z + '06', dir=SRC, top=WOOL, pants=WOOL, boots=CHOC, fur=(255, 250, 240), pattern='wool', neck='bell', hat='goat', held='flowers'),
    'pat':   dict(id='dd5a7eb4-d62a-45bc-b11b-33dae93d6b49', dir=SRC, top=PINK, pants=WHITE, boots=CHOC, fur=(255, 244, 226), skirt='cake', neck='cream', hat='candles', held='cupcake'),
    'ae':    dict(id='1b378ad3-73a3-461c-985e-b1d52189dbee', dir=CAST, top=(248, 248, 250), pants=(88, 92, 108), boots=BLACK, fur=(226, 228, 236), pattern='chef', neck='kerchief', hat='toque', held='skewer'),
    'head':  dict(id='774174ff-e0cc-4bc5-922e-13fd1b05750d', dir=CAST, coat=GREEN, hat='sparks'),
}
YY, XX = np.mgrid[:H, :W]
CX = 121

def line(d, pts, c, w): d.line(sc(pts), fill=tuple(c) + (255,), width=int(w * S), joint='curve')
def poly(d, pts, c): d.polygon(sc(pts), fill=tuple(c) + (255,))
def oval(d, cx, cy, rx, ry, c): d.ellipse([(cx - rx) * S, (cy - ry) * S, (cx + rx) * S, (cy + ry) * S], fill=tuple(c) + (255,))
def flat(draw_fn):
    """Draw on a big canvas, return it at sprite size without shading (for prints on cloth)."""
    g = layer(); draw_fn(ImageDraw.Draw(g)); return down(g)

# ---------- prints on the shirt ----------
@lru_cache(None)
def spots():
    """An even scatter over the body, always the same."""
    r = np.random.default_rng(2570); out = []
    for y in range(206, 310, 13):
        for k in range(10): out.append((28 + k * 21 + (y // 13 % 2) * 10 + r.uniform(-4, 4), y + r.uniform(-3, 3)))
    return out

def printed(img, b, kind):
    sh, shd = b['shirt'], b['shade']; rgb = img[..., :3]
    def put(p):  # a flat print, kept inside the cloth and shaded with it
        nonlocal rgb
        w = (p[..., 3] / 255 * sh)[..., None]; k = np.clip(shd, .7, 1.15)[..., None]
        rgb = rgb * (1 - w) + np.clip(p[..., :3] * k, 0, 255) * w
    if kind == 'stars': put(flat(lambda d: [poly(d, star_pts(a, c, 4.6 if i % 3 else 7), (255, 222, 120)) for i, (a, c) in enumerate(spots())]))
    if kind == 'confetti': put(flat(lambda d: [blob(d, a, c, 4 if i % 2 else 3, PARTY[i % 5]) for i, (a, c) in enumerate(spots())]))
    if kind == 'tuxedo':
        def f(d):
            poly(d, [(CX - 19, 214), (CX + 19, 214), (CX, 268)], WHITE)
            for q in (-1, 1): poly(d, [(CX + q * 17, 212), (CX + q * 32, 214), (CX + q * 24, 238), (CX + q * 1, 272)], GOLD)
            for y0 in (238, 250): blob(d, CX, y0, 1.9, INK)
            blob(d, CX, 281, 2.8, GOLD)
        put(flat(f))
    if kind == 'rocket':
        def f(d):
            d.rectangle([0, 283 * S, W * S, 291 * S], fill=(255, 255, 255, 255))
            blob(d, CX, 254, 20, (236, 240, 248)); blob(d, CX, 254, 14.5, (62, 140, 220)); oval(d, CX - 5, 248, 5, 3.6, (176, 220, 255))
            for a in range(0, 360, 60): blob(d, CX + 17.3 * math.cos(math.radians(a)), 254 + 17.3 * math.sin(math.radians(a)), 1.4, (120, 126, 146))
        put(flat(f))
    if kind == 'chef':
        def f(d):
            line(d, [(CX - 1, 216), (CX - 1, 300)], (206, 208, 220), 1.4)
            for y0 in (240, 256, 272):
                for q in (-11, 9): blob(d, CX + q, y0, 3, INK)
        put(flat(f))
    img[..., :3] = rgb
    return img

def wool(img, b):
    """Little curls over every cream part."""
    r = np.random.default_rng(12); pts = np.zeros((H, W), bool)
    for y in range(190, 380, 9):
        for k in range(24): pts[min(H - 1, int(y + r.uniform(-2, 2))), min(W - 1, max(0, int(k * 10 + (y // 9 % 2) * 5 + r.uniform(-2, 2))))] = True
    curl = 1.08 - np.clip(dist(pts) / 7, 0, 1) ** 2 * .26
    w = np.clip(b['shirt'] + b['pants'], 0, 1)[..., None]
    img[..., :3] = img[..., :3] * (1 - w) + np.clip(img[..., :3] * curl[..., None], 0, 255) * w
    return img

def flames(img, b):
    """Rocket trousers: yellow at the waist burning down to red."""
    t = np.clip((YY - 292 + 6 * np.sin(XX * .55)) / 46, 0, 1)[..., None]
    c = np.where(t < .5, np.array((255, 214, 70.)) * (1 - 2 * t) + np.array((255, 140, 40.)) * 2 * t, np.array((255, 140, 40.)) * (2 - 2 * t) + np.array((226, 48, 44.)) * (2 * t - 1))
    k = (.5 + b['L'] / 128 * .5)[..., None]; w = b['pants'][..., None] * (dist(b['shoe'] > .5) > 17)[..., None]
    img[..., :3] = img[..., :3] * (1 - w) + np.clip(c * k, 0, 255) * w
    return img

# ---------- skirts ----------
def skirt(img, b, kind, pose):
    sit = pose.split('-')[0] == 'sit'; top, hem = 284, 306 if sit else 330
    cx, ht, hh = 120, 36, 46 if sit else 57
    curve = lambda half, y, sag: [(cx + half * t, y + sag * (1 - t * t)) for t in np.linspace(-1, 1, 40)]
    g = layer(); d = ImageDraw.Draw(g)
    if kind == 'party':  # bright panels like a paper fan
        for i in range(10):
            a, e = -1 + i / 5, -1 + (i + 1) / 5
            q = lambda half, y, sag, t: (cx + half * t, y + sag * (1 - t * t))
            poly(d, [q(ht, top, 3, a), q(ht, top, 3, e), q(hh, hem, 7, e), q(hh, hem, 7, (a + e) / 2), q(hh, hem, 7, a)], PARTY[i % 5])
    else:  # two cake layers
        mid = (top + hem) / 2 + 1
        poly(d, curve(hh - 8, mid - 6, 5) + curve(hh, hem, 7)[::-1], (255, 226, 178)); poly(d, curve(hh - 2, (mid + hem) / 2 - 1, 6) + curve(hh - 1, (mid + hem) / 2 + 4, 6)[::-1], (246, 108, 150))
        poly(d, curve(ht, top, 3) + curve(ht + 7, mid, 5)[::-1], (255, 226, 178))
    a = np.asarray(g).astype(np.float32); xs = np.mgrid[:H * S, :W * S][1] / S; ys = np.mgrid[:H * S, :W * S][0] / S
    t = np.clip((ys - top) / (hem - top), 0, 1); q = (xs - cx) / (ht + (hh - ht) * t)
    k = 1.06 - .3 * np.abs(q + .18) ** 2.2 - .12 * (t < .12)
    a[..., :3] = np.clip(a[..., :3] * k[..., None], 0, 255)
    f = layer(); fd = ImageDraw.Draw(f)
    if kind == 'party':
        fur(fd, curve(hh, hem, 7), 3.6, TEAL); fur(fd, curve(ht + 1, top, 3), 3.2, TEAL)
    else:
        for half, y, sag, n in ((ht + 7, top + 1, 3, 8), (hh, mid + 1, 5, 11)):  # icing that drips
            c = curve(half - 5, y, sag); fur(fd, c, 4.4, (255, 250, 244))
            for i in range(n):
                px, py = c[int((i + .5) / n * 39)]; drop = 6 + (i * 5) % 7 if not sit else 4
                line(fd, [(px, py), (px, py + drop)], (255, 250, 244), 5); blob(fd, px, py + drop, 2.6, (255, 250, 244))
        for i, px in enumerate((-30, -10, 10, 30)):
            blob(fd, cx + px, mid - 1 + (0 if sit else 2), 4.4, (216, 34, 56)); blob(fd, cx + px - 1.4, mid - 2.4, 1.2, (255, 190, 196))
    sk = over(down(Image.fromarray(a.astype('uint8'))), down(solid(f, r=4)))
    arm = ndi.binary_dilation(b['hand'], iterations=1); arm |= (b['shirt'] > .5) & (dist(b['hand']) < 10) & (YY > 262)
    front = img.copy(); front[..., 3] *= ndi.gaussian_filter(arm.astype(np.float32), .6)
    return over(over(img, sk), front), sk

# ---------- behind the shoulders ----------
def back_piece(kind, pose):
    g = layer(); d = ImageDraw.Draw(g)
    if kind == 'cape' and pose.split('-')[0] == 'sit':  # short, so it does not hang over the card she sits on
        poly(d, bez([(84, 216), (52, 236), (34, 280), (32, 314)]) + bez([(206, 314), (204, 280), (188, 240), (154, 216)]), (92, 70, 176))
        return down(solid(g, r=9))
    if kind == 'cape':
        poly(d, bez([(84, 216), (52, 250), (30, 300), (26, 356)]) + [(26 + 188 * t, 356 + 8 * math.sin(t * math.pi * 5)) for t in np.linspace(0, 1, 40)] + bez([(214, 356), (210, 300), (188, 250), (154, 216)]), (92, 70, 176))
        for i, (a, c) in enumerate(((44, 318), (200, 312), (36, 344), (206, 342), (56, 290), (188, 286), (120, 352), (90, 350), (152, 350))): poly(d, star_pts(a, c, 6 if i % 2 else 4.4), (255, 222, 120))
        return down(solid(g, r=9))
    for i in range(20):  # a firework going off behind her
        a = i / 20 * 2 * math.pi
        if math.sin(a) > .45: continue  # hidden by the gown anyway
        r1 = 104 if i % 2 == 0 else 84; c = [(255, 214, 84), (255, 120, 170), (120, 200, 255)][i % 3]
        p = lambda r: (119 + r * math.cos(a), 138 + r * math.sin(a))
        line(d, [p(50), p(r1 - 10)], c, 6); blob(d, *p(r1), 6.4, c)
    return down(solid(g, r=3))

# ---------- head and neck ----------
def band(cx, top, hw, y=17, rise=15): return [(cx + hw * t, top + y - rise * math.sqrt(max(0, 1 - t * t * .9))) for t in np.linspace(-1, 1, 30)]

def hat(kind, hd):
    g = layer(); d = ImageDraw.Draw(g)
    if kind == 'sparks':  # คุณสมัชชา: her head is bigger, and always in the same place
        cx, top, hw = 121, 86, 50; line(d, band(cx, top, hw, 20, 18), GOLD, 5)
        # no digits here: the TV mirrors a sprite to face the way it walks, and "2570" would read backwards
        for i, (dx, up, r) in enumerate(((-36, 24, 13), (0, 42, 17), (36, 24, 13))):
            px, py = cx + dx, top - up
            line(d, [(px + (2.4 if k % 2 else -2.4), py + 10 + k * (up - 6) / 7) for k in range(8)], (190, 194, 206), 2)
            for k in range(12):
                q = k / 12 * 2 * math.pi; c = PARTY[(i * 2 + k % 2) % 5]; line(d, [(px, py), (px + r * math.cos(q), py + r * math.sin(q))], c, 3.4); blob(d, px + r * math.cos(q), py + r * math.sin(q), 2.8, c)
            blob(d, px, py, 5, (255, 250, 226))
        return down(solid(g, r=4))
    cx, top, hw = head_box(hd); hw = min(hw, 42); y = top + 13; bn = band(cx, top, hw)
    if kind == 'moon':
        line(d, bn, GOLD, 4.6)
        m = Image.new('L', g.size, 0); md = ImageDraw.Draw(m); mx, my = cx, top - 17
        md.ellipse([(mx - 20) * S, (my - 20) * S, (mx + 20) * S, (my + 20) * S], fill=255); md.ellipse([(mx - 17) * S, (my - 29) * S, (mx + 17) * S, (my + 7) * S], fill=0)
        g.paste((255, 216, 100, 255), (0, 0), m); poly(d, star_pts(mx, my - 6, 9.5), (255, 240, 170))
        for q in (-1, 1): poly(d, star_pts(cx + q * 31, top - 4, 7.5), (255, 226, 130))
    if kind == 'clock':
        w = hw * .76
        poly(d, [(cx - w, y - 2), (cx - w - 4, y - 48), (cx + w + 4, y - 48), (cx + w, y - 2)], INK); oval(d, cx, y - 48, w + 4, 6, (74, 70, 92))
        poly(d, [(cx - w, y - 14), (cx + w, y - 14), (cx + w, y - 3), (cx - w, y - 3)], GOLD); oval(d, cx, y - 2, hw + 7, 7, INK)
        poly(d, [(cx - w, y - 13), (cx + w, y - 13), (cx + w, y - 4)] + [(cx + w * t, y - 4 + 3 * (1 - t * t)) for t in np.linspace(1, -1, 14)], GOLD)
        blob(d, cx, y - 27, 18, GOLD); blob(d, cx, y - 27, 15, (255, 252, 240))
        for i in range(12): a = i * math.pi / 6; blob(d, cx + 12 * math.sin(a), y - 27 - 12 * math.cos(a), 1.5 if i % 3 == 0 else .9, INK)
        line(d, [(cx, y - 26), (cx, y - 38)], INK, 2.2); line(d, [(cx, y - 26), (cx - 3, y - 35)], (224, 52, 48), 2.4); blob(d, cx, y - 27, 2, INK)
    if kind == 'nose':
        c = bez([(cx - hw + 2, y + 2), (cx - hw + 4, top - 28), (cx - 12, top - 48), (cx, top - 62)]) + bez([(cx, top - 62), (cx + 12, top - 48), (cx + hw - 4, top - 28), (cx + hw - 2, y + 2)])
        low = lambda half, yy: [(cx + half * t, yy - 6 * (1 - t * t)) for t in np.linspace(-1, 1, 20)]
        poly(d, c + low(hw - 2, y + 2)[::-1], (232, 236, 246))  # white rocket nose, red tip, porthole
        tip = [p for p in c if p[1] < top - 32]; poly(d, tip, RED); poly(d, low(hw, y - 6) + low(hw, y + 4)[::-1], (62, 130, 226))
        blob(d, cx, top - 12, 11, (255, 206, 70)); blob(d, cx, top - 12, 7.6, (62, 140, 220)); blob(d, cx - 2.6, top - 15, 2.4, (196, 230, 255)); blob(d, cx, top - 62, 4, (255, 206, 70))
    if kind == 'cone':
        tip = (cx + 5, top - 56); a, e = (cx - 24, top + 7), (cx + 26, top + 6); poly(d, [a, tip, e] + bez([e, (cx, top + 13), a], 12), TEAL)
        lerp = lambda p, q, t: (p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t)
        for i, t in enumerate((.12, .4, .66)): poly(d, [lerp(a, tip, t), lerp(e, tip, t + .1), lerp(e, tip, t + .22), lerp(a, tip, t + .12)], PARTY[(i * 2 + 1) % 5])
        fur(d, bez([a, (cx, top + 13), e], 16), 3.6, WHITE)
        for i in range(9): q = i / 9 * 2 * math.pi; line(d, [tip, (tip[0] + 11 * math.cos(q), tip[1] + 11 * math.sin(q))], PARTY[i % 5], 3)
    if kind == 'goat':
        line(d, bn, CHOC, 4.4)
        for q in (-1, 1):
            for i, (a, c) in enumerate(bez([(cx + q * 15, top + 2), (cx + q * 18, top - 34), (cx + q * 42, top - 44), (cx + q * 46, top - 16)], 60)): blob(d, a, c, 7.4 - i * .085, (200, 160, 104) if (i // 5) % 2 else (176, 134, 82))
            poly(d, bez([(cx + q * 34, top + 6), (cx + q * 50, top - 8), (cx + q * 66, top + 4), (cx + q * 62, top + 18)], 14) + bez([(cx + q * 62, top + 18), (cx + q * 48, top + 20), (cx + q * 34, top + 12)], 10), WOOL)
            oval(d, cx + q * 52, top + 7, 7, 3.6, (244, 176, 170))
        for dx, dy, r in ((-10, 1, 7), (0, -4, 8.4), (10, 1, 7), (0, 4, 7)): blob(d, cx + dx, top + dy, r, (255, 250, 238))
    if kind == 'candles':
        line(d, bn, (255, 250, 244), 6)
        for i, dx in enumerate((-25, 0, 25)):
            b0 = top + (6 if dx else 1); c = PARTY[(0, 2, 3)[i]]; d.rectangle([(cx + dx - 4.4) * S, (b0 - 30) * S, (cx + dx + 4.4) * S, b0 * S], fill=c + (255,))
            for k in range(3): line(d, [(cx + dx - 4.4, b0 - 6 - k * 8), (cx + dx + 4.4, b0 - 11 - k * 8)], WHITE, 2.4)
            f = lambda r: bez([(cx + dx, b0 - 30 - 18 * r), (cx + dx + 9 * r, b0 - 34), (cx + dx, b0 - 29)], 12) + bez([(cx + dx, b0 - 29), (cx + dx - 9 * r, b0 - 34), (cx + dx, b0 - 30 - 18 * r)], 12)
            poly(d, f(1), (255, 160, 40)); poly(d, f(.55), (255, 236, 130))
        for i in range(3, 27, 4): blob(d, *bn[i], 3, (216, 34, 56))
    if kind == 'toque':
        w = hw * .84
        for dx, dy, r in ((-24, -32, 19), (24, -32, 19), (-9, -42, 20), (11, -42, 20), (0, -28, 22)): blob(d, cx + dx, top + dy, r, (252, 252, 255))
        poly(d, [(cx - w + 3, y - 24), (cx + w - 3, y - 24), (cx + w, y)] + [(cx + w * t, y + 4 * (1 - t * t)) for t in np.linspace(1, -1, 14)], (240, 242, 248))
        for q in np.linspace(-.8, .8, 7): line(d, [(cx + w * q * .95, y - 24), (cx + w * q, y + 1)], (216, 220, 232), 1.3)
        poly(d, [(cx - w, y - 6), (cx + w, y - 6), (cx + w, y)] + [(cx + w * t, y + 4 * (1 - t * t)) for t in np.linspace(1, -1, 14)], ORANGE)
    return down(solid(g, r=5))

def neck_piece(kind):
    g = layer(); d = ImageDraw.Draw(g); cx = 119
    arc = lambda hw, y, sag: [(cx + hw * t, y + sag * (1 - t * t)) for t in np.linspace(-1, 1, 24)]
    if kind == 'collar': fur(d, arc(33, 211, 9), 4.4, GOLD)
    if kind == 'cream': fur(d, arc(33, 211, 9), 6, (255, 250, 244)); [blob(d, *arc(33, 212, 9)[i], 3.2, (216, 34, 56)) for i in (4, 9, 14, 19)]
    if kind == 'ring': fur(d, arc(34, 211, 8), 5.4, (196, 202, 218))
    if kind == 'bowtie':
        fur(d, arc(30, 210, 8), 4, WHITE)
        for q in (-1, 1): poly(d, [(cx, 219), (cx + q * 19, 210), (cx + q * 19, 230)], GOLD)
        blob(d, cx, 219, 4.6, (206, 150, 36))
    if kind == 'bell':
        fur(d, arc(33, 211, 8), 4.6, RED); blob(d, cx, 227, 8.4, GOLD); line(d, [(cx - 7, 228), (cx + 7, 228)], (170, 118, 24), 1.8); blob(d, cx, 231, 2, (110, 70, 20))
    if kind == 'kerchief':
        fur(d, arc(32, 211, 8), 6, ORANGE)
        for q in (-1, 1): poly(d, [(cx, 219), (cx + q * 5, 240), (cx + q * 18, 234)], ORANGE)
        blob(d, cx, 220, 5, (222, 112, 20))
    return down(solid(g, r=4))

# ---------- the thing in the right hand ----------
@lru_cache(None)
def held(kind, pose):
    px, py = HAND[pose.split('-')[0]]; g = layer(); d = ImageDraw.Draw(g); glow = None
    if kind == 'sparkler':
        line(d, [(px - 2, py + 14), (px + 9, py - 34)], (150, 152, 166), 2.6); cx, cy = px + 10, py - 40
        for i in range(14):
            a = i / 14 * 2 * math.pi; r = 21 if i % 2 else 14; line(d, [(cx, cy), (cx + r * math.cos(a), cy + r * math.sin(a))], (255, 206, 70) if i % 2 else (255, 240, 170), 2.6)
            if i % 2: blob(d, cx + r * math.cos(a), cy + r * math.sin(a), 2.4, (255, 236, 150))
        blob(d, cx, cy, 6, (255, 252, 226))
    if kind == 'watch':
        cx, cy = px + 6, py + 15
        for i, (a, c) in enumerate(bez([(px - 4, py - 8), (px + 14, py - 14), (px + 12, py)], 9)): blob(d, a, c, 2, GOLD)
        blob(d, cx, cy - 15, 3.8, (206, 150, 36)); blob(d, cx, cy, 15, GOLD); blob(d, cx, cy, 12, (255, 252, 240))
        for i in range(12): a = i * math.pi / 6; blob(d, cx + 9.6 * math.sin(a), cy - 9.6 * math.cos(a), 1.1, INK)
        line(d, [(cx, cy), (cx, cy - 9)], INK, 2); line(d, [(cx, cy), (cx - 3, cy - 6)], RED, 2)
    if kind == 'firework':
        line(d, [(px - 3, py + 26), (px + 7, py - 26)], (170, 118, 66), 3); u = np.array((.19, -.98)); v = np.array((.98, .19)); o = np.array((px + 7, py - 24.))
        q = lambda a, c: tuple(o + v * a + u * c)
        poly(d, [q(-8, 0), q(8, 0), q(8, 26), q(-8, 26)], (62, 130, 226)); poly(d, [q(-11, 26), q(11, 26), q(0, 43)], (255, 206, 70))
        for c in (5, 15): poly(d, [q(-8, c), q(8, c + 4), q(8, c + 8), q(-8, c + 4)], WHITE)
    if kind == 'popper':
        poly(d, [(px - 4, py + 12), (px + 4, py + 14), (px + 21, py - 18), (px + 1, py - 26)], (255, 200, 60)); oval(d, px + 11, py - 22, 11, 5, (214, 150, 30))
        for i, (e, c) in enumerate(((-14, -34), (0, -46), (14, -48), (26, -38), (32, -24))):
            line(d, bez([(px + 10, py - 22), (px + 10 + e * .2 - 6, py + c * .8), (px + 8 + e * .7, py + c - 10), (px + 8 + e, py + c)], 14), PARTY[i], 3); blob(d, px + 8 + e, py + c, 3.6, PARTY[(i + 2) % 5])
    if kind == 'balloon':
        cx, cy = min(px + 24, 200), max(py - 82, 32); line(d, bez([(px, py), (px + 6, py - 30), (cx - 6, cy + 40), (cx, cy + 20)], 20), (255, 250, 244), 2)
        pts = [(cx + 1.45 * 16 * math.sin(t) ** 3, cy - 1.45 * (13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t))) for t in np.linspace(0, 2 * math.pi, 60)]
        poly(d, pts, (236, 52, 100)); oval(d, cx - 10, cy - 8, 4, 5.6, (255, 176, 200))
    if kind == 'flowers':
        for i, (e, c) in enumerate(((-14, -28), (0, -36), (15, -30), (-6, -20), (8, -20))):
            line(d, [(px + 1, py + 4), (px + e, py + c)], (70, 160, 90), 2.4)
        poly(d, [(px - 13, py - 18), (px + 15, py - 18), (px + 4, py + 16), (px - 2, py + 16)], (255, 226, 178))
        for i, (e, c) in enumerate(((-14, -28), (15, -30), (0, -37), (-6, -21), (8, -21))):
            for a in range(5): q = a / 5 * 2 * math.pi; blob(d, px + e + 5 * math.cos(q), py + c + 5 * math.sin(q), 4, PARTY[i])
            blob(d, px + e, py + c, 3, (255, 246, 200))
        line(d, [(px - 7, py - 2), (px + 9, py - 2)], RED, 4)
    if kind == 'cupcake':
        cx, cy = px + 5, py - 12; poly(d, [(cx - 14, cy), (cx + 14, cy), (cx + 10, cy + 20), (cx - 10, cy + 20)], (96, 190, 200))
        for q in (-7, 0, 7): line(d, [(cx + q * 1.3, cy), (cx + q, cy + 20)], (150, 222, 228), 2)
        for i, (r, c) in enumerate(((15, -3), (11, -11), (6.6, -18))): oval(d, cx, cy + c, r, 7, (255, 250, 244) if i % 2 == 0 else (255, 214, 226))
        blob(d, cx, cy - 26, 5, (216, 34, 56))
    if kind == 'skewer':
        line(d, [(px - 5, py + 26), (px + 13, py - 58)], (214, 170, 100), 2.6)
        for i, (c, r) in enumerate((((196, 92, 48), 8), ((96, 176, 80), 6.4), ((250, 196, 60), 7), ((196, 92, 48), 8), ((226, 56, 50), 6.4))):
            t = .42 + i * .125; blob(d, px - 5 + 18 * t, py + 26 - 84 * t, r, c)
    return down(solid(g, r=4))

THIN = ('sparkler', 'firework', 'skewer', 'flowers', 'balloon')  # fingers stay in front of these

def with_held(lk, pose, out, glove):
    if 'held' not in lk: return out
    it = held(lk['held'], pose); res = over(over(out, sticker([it])), it)
    if lk['held'] in THIN and glove is not None:
        px, py = HAND[pose.split('-')[0]]; front = out.copy()
        front[..., 3] *= ndi.gaussian_filter((glove & (np.hypot(XX - px, YY - py) < 24)).astype(np.float32), .6); res = over(res, front)
    return res

# ---------- one sprite ----------
def draw(name, pose):
    lk = LOOKS[name]; d = os.path.join(lk['dir'], lk['id'])
    if 'coat' in lk:
        im = load(d, pose); L = lum(im)
        w = step((im[..., 2] - im[..., 0]) / (im[..., 2] + 1), .12, .3) * (L < 130) * (YY > 150) * (YY < 296) * (im[..., 3] > 120)
        im[..., :3] = mixin(im[..., :3], lk['coat'], .62 + L / 60 * .38, w)
        for q in (-1, 1):  # gold lapels
            im[..., :3] = mixin(im[..., :3], GOLD, .8 + L / 60 * .3, step(4 - np.abs((XX - 120) * q - 10 - (268 - YY) * .28), 0, 1) * (YY > 222) * (YY < 270) * w)
        h = hat(lk['hat'], None); return over(over(sticker([h]), im), h)
    if 'gown' in lk:
        im = load(d, pose); mx = np.maximum(im[..., 0], im[..., 2]) + 1
        w = step((im[..., 2] - im[..., 1]) / mx, .015, .06) * (im[..., 0] > im[..., 1] - 4) * ((YY > 196) | (XX < 84) | (XX > 149)) * (YY > 100)
        im[..., :3] = mixin(im[..., :3], lk['gown'], np.minimum(.36 + lum(im) / 232 * .72, 1.1), w)
        bk = back_piece(lk['back'], pose); return with_held(lk, pose, over(over(sticker([bk]), bk), im), None)
    img, b = x.dress(lk, pose); extra = []
    if lk.get('pattern') == 'wool': img = wool(img, b)
    elif lk.get('pattern'): img = printed(img, b, lk['pattern'])
    if lk.get('pattern') == 'rocket': img = flames(img, b)
    if lk.get('skirt'): img, s = skirt(img, b, lk['skirt'], pose); extra.append(s)
    hd = load(d, pose).copy(); m = ndi.binary_erosion(head_mask(d, pose), iterations=1)
    hd[..., 3] *= ndi.gaussian_filter(m.astype(np.float32), .7) * np.clip((NECK - np.arange(H)) / 10, 0, 1)[:, None]
    h, nk = hat(lk['hat'], hd), neck_piece(lk['neck']); under = []
    if lk.get('back'): under = [back_piece(lk['back'], pose)]; extra += under
    out = sticker([h, nk, hd] + extra)
    for p in under + [img, nk, hd, h]: out = over(out, p)
    return with_held(lk, pose, out, b['hand'])

def save(name, pose):
    im = Image.fromarray(draw(name, pose).clip(0, 255).astype('uint8'))
    im.save(os.path.join(OUT, LOOKS[name]['id'], pose + '.webp'), quality=88, method=6)

if __name__ == '__main__':
    args = sys.argv[1:]; only = None
    if '--poses' in args: i = args.index('--poses'); only = args[i + 1].split(','); del args[i:i + 2]
    jobs = []
    for name in args or LOOKS:
        d = os.path.join(LOOKS[name]['dir'], LOOKS[name]['id']); os.makedirs(os.path.join(OUT, LOOKS[name]['id']), exist_ok=True)
        jobs += [(name, p) for p in only or sorted(os.path.basename(f)[:-5] for f in glob.glob(d + '/*.webp'))]
    with Pool() as pool: pool.starmap(save, jobs, chunksize=4)
    print(len(jobs), 'sprites')
