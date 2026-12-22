# ชุดคริสต์มาสทั้งทีม (22 Dec 2026). Writes public/cast-xmas-v2/<id>/<pose>.webp and never
# touches public/cast, so everyone's own look comes back by itself after 25 Dec
# (src/lib/monitor/cast.ts picks the folder by date). แข keeps the Christmas look she
# chose on 27 Nov (public/cast), so she has no folder here.
# Everyone is a different character with their own thing in hand (owner, 22 Dec: "ไม่ซ้ำกัน").
# The TV keeps these files for days: after changing a drawing, use a new folder name (-v3).
#   python3 xmas_team.py [person ...] [--poses stand,sit]     (needs numpy, pillow, scipy)
#
# All team sprites share one Blender body, so the outfit is built once per pose from two
# clean bodies (แข's plain shirt below the collar, พี่เอิร์ธ's shoulders above it) and each
# person's own head goes on top. แป้ง (gown) and คุณสมัชชา (own body) are recoloured instead.
import os, sys, glob, math
from functools import lru_cache
from multiprocessing import Pool
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as ndi

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
CAST = os.path.join(ROOT, 'public', 'cast')
SRC = os.path.join(ROOT, 'scripts', 'looks', 'src')
OUT = os.path.join(ROOT, 'public', 'cast-xmas-v2')
Z = '00000000-0000-0000-0000-0000000005'
KAE, EARTH = os.path.join(SRC, Z + '06'), os.path.join(CAST, Z + '02')
W, H, S = 230, 410, 4      # sprite size, supersampling for drawn pieces
NECK = 222                 # below: แข's body, above: พี่เอิร์ธ's shoulders

RED, DEEP, GREEN, BROWN = (208, 30, 42), (150, 22, 48), (28, 132, 74), (150, 98, 58)
WHITE, GOLD, BLACK, CREAM = (255, 255, 255), (242, 194, 68), (44, 40, 46), (246, 226, 196)

ICE, PINK, BLUE = (126, 188, 232), (240, 96, 150), (38, 78, 178)
LOOKS = {
    # ราชินีหิมะ
    'pai':  dict(id=Z + '01', dir=CAST, top=ICE, pants=(206, 228, 246), boots=(96, 150, 206), fur=WHITE, belt=(206, 216, 232), buckle=ICE, hat='crown', held='flake'),
    # ซานต้า
    'earth': dict(id=Z + '02', dir=CAST, top=RED, pants=RED, boots=BLACK, fur=WHITE, belt=BLACK, placket=True, hat='santa', hatc=RED, held='bell'),
    # เอลฟ์
    'kook': dict(id=Z + '03', dir=CAST, top=GREEN, pants=(WHITE, RED), boots=GREEN, fur=RED, belt=BLACK, collar='elf', hat='elf', hatc=GREEN, held='gift'),
    # สาวลูกกวาด
    'nat':  dict(id=Z + '04', dir=SRC, top=WHITE, stripe=PINK, pants=WHITE, boots=PINK, fur=WHITE, skirt=PINK, candy=True, hat='pepper', held='cane'),
    # ต้นคริสต์มาส
    'pat':  dict(id='dd5a7eb4-d62a-45bc-b11b-33dae93d6b49', dir=SRC, top=GREEN, pants=WHITE, boots=RED, fur=GOLD, skirt=GREEN, tree=True, hat='star', held='bauble'),
    # สโนว์แมน
    'ae':   dict(id='1b378ad3-73a3-461c-985e-b1d52189dbee', dir=CAST, top=(240, 246, 255), pants=(240, 246, 255), boots=(70, 74, 92), fur=(214, 228, 246), belly=True, coal=True, collar='scarf', scarf=(26, 128, 150), hat='tophat', held='broom'),
    # นางฟ้า
    'pang': dict(id=Z + '05', dir=CAST, gown=(255, 241, 212), held='wand'),
    # หัวหน้าวงโยธวาทิต (ทหารของเล่น) — keeps the megaphone
    'head': dict(id='774174ff-e0cc-4bc5-922e-13fd1b05750d', dir=CAST, coat=BLUE),
}
# where the right-hand glove is, per pose (same table as thai.py)
HAND = {'stand': (169, 276), 'wave': (192, 166), 'up': (181, 161), 'walkA': (171, 268), 'walkB': (176, 274),
        'runA': (173, 262), 'runB': (185, 259), 'sit': (185, 271)}

# ---------- helpers ----------
def load(d, pose): return np.asarray(Image.open(os.path.join(d, pose + '.webp')).convert('RGBA')).astype(np.float32)
def step(x, a, b): return np.clip((x - a) / (b - a), 0, 1)
def lum(a): return a[..., :3] @ np.array([.3, .59, .11], np.float32)
def layer(): return Image.new('RGBA', (W * S, H * S), (0, 0, 0, 0))
def down(g): return np.asarray(g.resize((W, H), Image.LANCZOS)).astype(np.float32)
def over(dst, src):
    a = src[..., 3:] / 255; b = dst[..., 3:] / 255; o = a + b * (1 - a)
    rgb = (src[..., :3] * a + dst[..., :3] * b * (1 - a)) / np.maximum(o, 1e-4)
    return np.concatenate([rgb, o * 255], -1)
def paint(col, k):
    """Colour × shading; above 1 it lifts towards white (the soft 3D highlight)."""
    c = np.array(col, np.float32); k = k[..., None]
    return np.where(k <= 1, c * k, c + (255 - c) * np.clip(k - 1, 0, 1) * .55)
def mixin(rgb, col, k, w): return rgb * (1 - w[..., None]) + paint(col, k) * w[..., None]
def solid(g, light=(-.45, -.6), r=7):
    """Round a flat drawn piece: light from the upper left, dark on the far edge."""
    a = np.asarray(g).astype(np.float32); al = a[..., 3] / 255
    small = al[::S, ::S]
    b = ndi.gaussian_filter(small, r / 1.6); gy, gx = np.gradient(b)
    k = np.clip(1 + (gx * -light[0] + gy * -light[1]) * r * 1.1, .62, 1.32)
    k = ndi.zoom(k, S, order=1)[:a.shape[0], :a.shape[1]]
    a[..., :3] = np.where(k[..., None] <= 1, a[..., :3] * k[..., None], a[..., :3] + (255 - a[..., :3]) * (k[..., None] - 1))
    return Image.fromarray(a.clip(0, 255).astype('uint8'))
def sc(p): return [(x * S, y * S) for x, y in p]
def blob(d, x, y, r, c): d.ellipse([(x - r) * S, (y - r) * S, (x + r) * S, (y + r) * S], fill=tuple(c) + (255,))
def bez(p, n=24):
    out = []
    for t in np.linspace(0, 1, n):
        q = [np.array(v, float) for v in p]
        while len(q) > 1: q = [a * (1 - t) + b * t for a, b in zip(q, q[1:])]
        out.append(tuple(q[0]))
    return out
def fur(d, pts, r, c=WHITE):
    """A fluffy band: overlapping soft balls along a line."""
    pts = np.array(pts, float); seg = np.r_[0, np.cumsum(np.hypot(*np.diff(pts, axis=0).T))]
    n = max(3, int(seg[-1] / (r * .75)))
    for i, t in enumerate(np.linspace(0, seg[-1], n)):
        blob(d, np.interp(t, seg, pts[:, 0]), np.interp(t, seg, pts[:, 1]), r * (1 + .1 * ((i * 7) % 3 - 1)), c)

# ---------- the shared body ----------
@lru_cache(None)
def head_mask(d, pose):
    """The head picture sits still in every pose: what matches the others above the collar."""
    base = pose.split('-')[0]; cur = load(d, base); votes = np.zeros((H, W))
    for p in ('stand', 'walkA', 'runA', 'runB', 'up'):
        if p != base: votes += np.abs(cur - load(d, p)).max(-1) < 26
    m = (votes >= 3) & (cur[..., 3] > 30); m[NECK:] = False
    m = ndi.binary_opening(m, iterations=1); lab, n = ndi.label(m)
    if n: m = lab == 1 + np.argmax(ndi.sum(m, lab, range(1, n + 1)))
    return ndi.binary_fill_holes(m)

@lru_cache(None)
def body(pose):
    k, e = load(KAE, pose), load(EARTH, pose)
    mx = np.maximum(k[..., 0], k[..., 2]) + 1
    sk = step(((k[..., 0] + k[..., 2]) / 2 - k[..., 1]) / mx, .11, .19) * (k[..., 3] / 255)
    se = step((e[..., 2] - e[..., 0]) / (e[..., 2] + 1), .12, .26) * (e[..., 3] / 255) * (lum(e) > 45)
    yy = np.arange(H)[:, None]; low = yy >= NECK
    img = np.where(low[..., None], k, e)
    shirt = np.where(low, sk, se)
    # shading, each body against its own middle tone
    kk, ke = lum(k) / 176, lum(e) / 112
    both = low & (sk > .9) & (se > .9)  # same cloth, two colours: match one shading to the other
    m, c = np.polyfit(ke[both], kk[both], 1)
    t = step(yy, NECK - 6, NECK + 12); t = np.where((sk > .6) & (se > .6), t, low)
    shade = kk * t + (c + ke * m) * (1 - t)
    # the badge and collar tab are not cloth: fill them from around
    core = shirt > .6
    torso = np.zeros((H, W), bool); torso[NECK:296, 74:158] = True
    solid_shirt = ndi.binary_closing(np.pad(core, 30), iterations=14)[30:-30, 30:-30] & torso
    r_b = (k[..., 0] - k[..., 2]) / (k[..., 0] + 1); L = lum(img)
    hand = (r_b > .025) & (r_b < .3) & (L > 150) & (k[..., 3] > 250) & (k[..., 0] < 254)
    hand_e = (e[..., 0] - e[..., 2] > 6) & (lum(e) > 165) & (e[..., 3] > 250)
    hand = np.where(low, hand, hand_e); hand = ndi.binary_opening(hand, iterations=2)
    badge = (k[..., 0] - k[..., 2] > 50) & (L > 120) & low & torso
    hole = solid_shirt & (ndi.binary_dilation(badge, iterations=2) | ~core) & ~ndi.binary_dilation(hand & ~badge, iterations=2)
    tab = np.zeros_like(hole); tab[224:240, 96:146] = True; hole |= tab & solid_shirt & (kk > 1.08)
    hole = ndi.binary_dilation(hole, iterations=1) & solid_shirt
    good = (core & ~hole).astype(np.float32)
    fill = ndi.gaussian_filter(shade * good, 7) / np.maximum(ndi.gaussian_filter(good, 7), 1e-3)
    shade = np.where(hole, fill, shade); shirt = np.where(hole, 1, shirt); hand &= ~hole
    leg = (yy > 284) & (k[..., 3] > 200)
    shoe = step(r_b, .17, .27) * leg * (L < 200)
    shoe = shoe * (ndi.gaussian_filter((shoe > .5).astype(np.float32), 2) > .25)
    pants = step(228 - L, 0, 60) * leg * (1 - shoe) * (1 - shirt) * ~ndi.binary_dilation(hand, iterations=1)
    return dict(img=img, shirt=shirt, shade=shade, hand=hand, pants=pants, shoe=shoe, L=L)

def dist(mask): return ndi.distance_transform_edt(~mask)

def dress(lk, pose):
    b = body(pose); img = b['img'].copy(); rgb = img[..., :3]
    # clear the two donors' own heads
    for d, sel in ((EARTH, slice(0, NECK)), (KAE, slice(NECK, H))):
        m = head_mask(d, pose); m2 = np.zeros_like(m); m2[sel] = m[sel]; img[m2] = 0
    # soft leftovers of แข's hair under the collar line are covered by the collar pieces
    n = np.random.default_rng(5).normal(0, 1, (H, W)); n = ndi.gaussian_filter(n, 1.1); n /= n.std()
    sh, shd = b['shirt'], b['shade']
    rgb = mixin(rgb, lk['top'], shd, sh)
    if lk.get('stripe'):
        yy, xx = np.mgrid[:H, :W]
        rgb = mixin(rgb, lk['stripe'], shd, sh * step(np.sin((xx * .8 + yy) * math.pi / 9), -.15, .15))
    pant = b['pants'] > .5; shoe = b['shoe'] > .5
    ps = .45 + b['L'] / 128 * .55
    yy, xx = np.mgrid[:H, :W]
    if isinstance(lk['pants'][0], tuple):
        c1, c2 = lk['pants']; s = step(np.sin((yy + (xx % 40) * .06) * math.pi / 6), -.25, .25)
        rgb = mixin(rgb, c1, np.minimum(ps * 1.0, 1), b['pants'] * (1 - s)); rgb = mixin(rgb, c2, ps, b['pants'] * s)
    else: rgb = mixin(rgb, lk['pants'], np.minimum(ps, 1.02) if lk['pants'] == WHITE else ps, b['pants'])
    rgb = mixin(rgb, lk['boots'], .5 + b['L'] / 128 * .5, b['shoe'])
    fshade = np.clip(.93 + n * .045, .8, 1.02) * np.clip(.72 + shd * .3, .7, 1.03)
    feather = n * 1.1
    # boot shafts with a fluffy top
    ds = dist(shoe) + feather * .5
    if shoe.any() and pose.split('-')[0] != 'sit':
        rgb = mixin(rgb, lk['boots'], .5 + b['L'] / 128 * .5, step(12 - ds, 0, 1.4) * b['pants'])
        rgb = mixin(rgb, lk['fur'], fshade, step(ds, 11, 12.4) * step(18 - ds, 0, 1.4) * b['pants'])
    # cuffs, hem, belt: measured from the hands and the trousers, so they follow any pose
    dh = dist(b['hand']) + feather * .6
    tor = (xx > 86) & (xx < 156)
    near = pant & (yy < 312) & (xx > 78) & (xx < 158)
    dp = dist(near) + feather * .6 if near.any() else np.full((H, W), 99.)
    if lk.get('belly'):
        e = ((xx - 121) / 24) ** 2 + ((yy - 264) / 27) ** 2
        rgb = mixin(rgb, lk['fur'], np.clip(shd, .7, 1.05), step(1 - e, 0, .12) * sh)
    if lk.get('coal'):
        for y0 in (243, 262, 281): rgb = mixin(rgb, (40, 42, 54), np.clip(1.25 - np.hypot(xx - 119, yy - y0 + 2) * .06, .8, 1.3), step(5.4 - np.hypot(xx - 121, yy - y0), 0, 1) * sh)
    if lk.get('placket'):
        rgb = mixin(rgb, lk['fur'], fshade, step(7 - np.abs(xx - 121) + feather * .5, 0, 1.4) * sh * (yy > 214) * (yy < 300))
    if not lk.get('skirt') and not lk.get('belly'):
        rgb = mixin(rgb, lk['fur'], fshade, step(9 - dp, 0, 1.4) * sh * tor)
        if lk.get('belt'):
            dq = dist(near); w = step(dq, 12, 13) * step(23 - dq, 0, 1) * sh * tor
            rgb = mixin(rgb, lk['belt'], np.clip(shd, .7, 1.25), w)
            on = (w > .5) & (np.abs(xx - 121) < 8)
            if on.sum() > 60:
                cy = yy[on].mean(); q = np.maximum(np.abs(xx - 121) / 9, np.abs(yy - cy) / 7.5)
                rgb = mixin(rgb, lk.get('buckle', GOLD), np.clip(1.15 - (yy - cy) * .03, .8, 1.3), ((q < 1) & (q > .58)).astype(np.float32) * (sh > .3))
    rgb = mixin(rgb, lk['fur'], fshade, step(8 - dh, 0, 1.4) * sh)
    img[..., :3] = rgb
    return img, b

def draw_skirt(img, b, lk, pose):
    sit = pose.split('-')[0] == 'sit'
    top, hem = (284, 306) if sit else (284, 330)
    cx, ht, hh = 120, 36, (46 if sit else 57)
    g = layer(); d = ImageDraw.Draw(g)
    curve = lambda half, y, sag: [(cx + half * t, y + sag * (1 - t * t)) for t in np.linspace(-1, 1, 30)]
    d.polygon(sc(curve(ht, top, 3) + curve(hh, hem, 7)[::-1]), fill=lk['skirt'] + (255,))
    a = np.asarray(g).astype(np.float32); yy, xx = np.mgrid[:H * S, :W * S] / S
    t = np.clip((yy - top) / (hem - top), 0, 1); u = (xx - cx) / (ht + (hh - ht) * t)
    if lk.get('candy'):
        st = (step(np.sin(u * math.pi * 6), -.12, .12) * a[..., 3] / 255)[..., None]; a[..., :3] = a[..., :3] * (1 - st) + 255 * st
    k = 1.08 - .34 * np.abs(u + .18) ** 2.2 + .10 * np.cos(u * math.pi * 5.5) * (.35 + t) - .12 * (t < .12)
    a[..., :3] = np.where(k[..., None] <= 1, a[..., :3] * k[..., None], a[..., :3] + (255 - a[..., :3]) * (k[..., None] - 1))
    g = Image.fromarray(a.clip(0, 255).astype('uint8')); f = layer(); fd = ImageDraw.Draw(f)
    if lk.get('tree'):
        if not sit: fur(fd, curve(ht + 10, (top + hem) / 2 - 1, 5), 2.2, lk['fur'])
        fur(fd, curve(hh, hem, 7), 3.4, lk['fur'])
        cols = [RED, GOLD, (70, 150, 230), (240, 110, 170)]
        spots = [(-26, .3), (-6, .24), (17, .3), (-38, .74), (-17, .8), (6, .78), (30, .74)]
        for i, (x, ty) in enumerate(spots[:3] if sit else spots): blob(fd, cx + x, top + 6 + (hem - top) * ty, 4.1, cols[i % 4])
    else: fur(fd, curve(hh, hem, 7), 5.4, lk['fur'])
    if not lk.get('tree'): fur(fd, curve(ht + 1, top, 3), 4.6, lk['fur'])
    else: fur(fd, curve(ht + 1, top, 3), 2.8, lk['fur'])
    sk = over(down(g), down(solid(f, r=4)))
    # hands and sleeves that hang in front of the skirt stay in front
    arm = ndi.binary_dilation(b['hand'], iterations=1)
    arm |= (b['shirt'] > .5) & (dist(b['hand']) < 10) & (np.arange(H)[:, None] > 262)
    front = img.copy(); front[..., 3] *= ndi.gaussian_filter(arm.astype(np.float32), .6)
    return over(over(img, sk), front), sk

# ---------- things for the head and neck ----------
def head_box(hd):
    a = (hd[..., 3] > 200) & (hd[..., :3].min(-1) < 215); a[175:] = False
    ys = np.where(a.sum(1) > 14)[0]; top = ys[0]; xs = np.where(a[top + 24])[0]
    return (xs[0] + xs[-1]) / 2, top, (xs[-1] - xs[0]) / 2

def hat_santa(hd, col, elf=False):
    cx, top, hw = head_box(hd); hw = min(hw, 46); y = top + 17
    g = layer(); d = ImageDraw.Draw(g)
    tip = (cx + hw + 13, y + 4) if not elf else (cx + hw * .5, top - 36)
    left = bez([(cx - hw + 1, y), (cx - hw * .85, top - 26), (cx - 2, top - 40), (cx + hw * .75, top - 26), tip]) if not elf else bez([(cx - hw + 1, y), (cx - hw * .6, top - 14), (cx - 2, top - 30), tip])
    right = bez([tip, (cx + hw * .7, top - 8), (cx + hw - 2, top + 4), (cx + hw - 1, y)]) if not elf else bez([tip, (cx + hw * .5, top - 10), (cx + hw * .9, top + 2), (cx + hw - 1, y)])
    brim = [(cx + (hw + 1) * t, y + 1 - 7 * (1 - t * t)) for t in np.linspace(-1, 1, 24)]
    d.polygon(sc(left + right + [(cx + (hw - 1) * t, y - 5 * (1 - t * t)) for t in np.linspace(1, -1, 20)]), fill=tuple(col) + (255,))
    g = solid(g, r=9); f = layer(); fd = ImageDraw.Draw(f)
    if elf:
        zig = []
        for i in range(9):
            t = -1 + i / 4; yb = y - 6 * (1 - t * t); zig += [(cx + (hw + 2) * t, yb + (7 if i % 2 else -1))]
        fd.polygon(sc(zig + [(cx + (hw + 1) * t, y - 7 - 6 * (1 - t * t)) for t in np.linspace(1, -1, 20)]), fill=RED + (255,))
        blob(fd, *tip, 6, GOLD)
    else:
        fur(fd, brim, 6.6); blob(fd, tip[0], tip[1] + 3, 8.2, WHITE)
    return over(down(g), down(solid(f, r=4)))

def hat_antler(hd):
    cx, top, hw = head_box(hd); hw = min(hw, 42); g = layer(); d = ImageDraw.Draw(g)
    c = (138, 88, 48)
    d.line(sc([(cx + hw * .96 * t, top + 15 - 14 * math.sqrt(max(0, 1 - t * t * .9))) for t in np.linspace(-1, 1, 30)]), fill=(96, 58, 36, 255), width=5 * S, joint='curve')
    for s in (-1, 1):
        for pts, w in (([(20, 2), (24, -18), (34, -36)], 6), ([(23, -12), (34, -16), (42, -26)], 5), ([(27, -24), (22, -32), (20, -40)], 4.6)):
            for x, y in bez(pts, 40): blob(d, cx + s * x, top + y, w / 2, c)
        ear = [(hw * .72, 6), (hw * .72 + 20, -4), (hw * .72 + 24, 5), (hw * .72 + 8, 14)]
        d.polygon(sc([(cx + s * x, top + y) for x, y in bez(ear[:3], 12) + [ear[3]]]), fill=BROWN + (255,))
        blob(d, cx + s * (hw * .72 + 12), top + 4, 3.2, (240, 178, 160))
    return down(solid(g, r=4))

def hat_star(hd):
    cx, top, hw = head_box(hd); hw = min(hw, 42); g = layer(); d = ImageDraw.Draw(g)
    band = [(cx + hw * t, top + 17 - 15 * math.sqrt(max(0, 1 - t * t * .9))) for t in np.linspace(-1, 1, 30)]
    d.line(sc(band), fill=GREEN + (255,), width=5 * S, joint='curve')
    for i in range(3, 27, 4): blob(d, *band[i], 2.6, RED if i % 8 == 3 else GOLD)
    cy = top - 16
    d.polygon(sc([(cx + (17 if i % 2 == 0 else 7.4) * math.sin(i * math.pi / 5), cy - (17 if i % 2 == 0 else 7.4) * math.cos(i * math.pi / 5)) for i in range(10)]), fill=GOLD + (255,))
    return down(solid(g, r=5))

def hat_crown(hd):
    """Ice crown: tall crystals with a snow band."""
    cx, top, hw = head_box(hd); hw = min(hw, 42); g = layer(); d = ImageDraw.Draw(g)
    y = lambda t: top + 14 - 11 * math.sqrt(max(0, 1 - t * t * .9))
    for t, h in ((-.86, 13), (-.52, 21), (.52, 21), (.86, 13), (-.22, 28), (.22, 28), (0, 38)):
        x = cx + hw * .82 * t; w = 6.4
        d.polygon(sc([(x - w, y(t) + 2), (x - w * .8 + t * 5, y(t) - h * .6), (x + t * 8, y(t) - h), (x + w * .8 + t * 5, y(t) - h * .6), (x + w, y(t) + 2)]), fill=(150, 208, 246, 255))
        d.polygon(sc([(x - 1, y(t) + 2), (x + t * 8, y(t) - h), (x + w * .8 + t * 5, y(t) - h * .6), (x + w, y(t) + 2)]), fill=(214, 238, 255, 255))
    fur(d, [(cx + hw * .95 * t, y(t) + 2) for t in np.linspace(-1, 1, 24)], 4.2)
    blob(d, cx, y(0) - 9, 4, (70, 130, 220))
    return down(solid(g, r=4))

def swirl(d, x, y, r, c):
    d.ellipse([(x - r) * S, (y - r) * S, (x + r) * S, (y + r) * S], fill=WHITE + (255,))
    for i in range(6):
        a = i * math.pi / 3
        d.polygon(sc([(x, y)] + [(x + r * q * math.cos(a + q * .9 + e), y + r * q * math.sin(a + q * .9 + e)) for e, qs in ((0, np.linspace(0, 1, 9)), (.52, np.linspace(1, 0, 9))) for q in qs]), fill=tuple(c) + (255,))

def hat_pepper(hd):
    """A peppermint with candy-wrapper ends, as a big bow on the hair."""
    cx, top, hw = head_box(hd); g = layer(); d = ImageDraw.Draw(g); x, y = cx + 8, top - 5
    for q in (-1, 1):
        d.polygon(sc([(x + q * 12, y), (x + q * 35, y - 15), (x + q * 31, y - 4), (x + q * 38, y + 3), (x + q * 30, y + 6), (x + q * 33, y + 15)]), fill=PINK + (255,))
        d.line(sc([(x + q * 14, y - 2), (x + q * 31, y - 9)]), fill=WHITE + (255,), width=2 * S)
        d.line(sc([(x + q * 14, y + 2), (x + q * 29, y + 8)]), fill=WHITE + (255,), width=2 * S)
    swirl(d, x, y, 17, PINK)
    return down(solid(g, r=4))

def hat_top(hd):
    cx, top, hw = head_box(hd); hw = min(hw, 42); g = layer(); d = ImageDraw.Draw(g); c = (46, 48, 62); y = top + 13
    w = hw * .74
    d.polygon(sc([(cx - w, y - 4), (cx - w - 3, y - 44), (cx + w + 3, y - 44), (cx + w, y - 4)]), fill=c + (255,))
    d.ellipse([(cx - w - 3) * S, (y - 50) * S, (cx + w + 3) * S, (y - 38) * S], fill=(66, 68, 86, 255))
    d.polygon(sc([(cx - w - .4, y - 17), (cx + w + .4, y - 17), (cx + w, y - 5), (cx - w, y - 5)]), fill=RED + (255,))
    d.ellipse([(cx - hw - 7) * S, (y - 9) * S, (cx + hw + 7) * S, (y + 6) * S], fill=c + (255,))
    d.polygon(sc([(cx - w, y - 12), (cx + w, y - 12), (cx + w, y - 5)] + [(cx + w * t, y - 5 + 3 * (1 - t * t)) for t in np.linspace(1, -1, 14)]), fill=RED + (255,))
    for q in (-1, 1):  # holly
        d.polygon(sc(bez([(cx + 16, y - 11), (cx + 16 + q * 8, y - 25), (cx + 16 + q * 19, y - 18)], 10) + bez([(cx + 16 + q * 19, y - 18), (cx + 16 + q * 11, y - 7), (cx + 16, y - 11)], 10)), fill=GREEN + (255,))
    for dx, dy in ((-3, 0), (3, 0), (0, -5)): blob(d, cx + 16 + dx, y - 10 + dy, 3.4, (226, 44, 54))
    return down(solid(g, r=5))

def hat_shako():
    """Toy-soldier cap with a gold badge and a red plume, sized for คุณสมัชชา's bigger head."""
    cx, y = 121, 88; g = layer(); d = ImageDraw.Draw(g)
    d.ellipse([(cx - 8) * S, (y - 80) * S, (cx + 8) * S, (y - 44) * S], fill=RED + (255,))
    d.polygon(sc([(cx - 40, y), (cx - 45, y - 48), (cx + 45, y - 48), (cx + 40, y)]), fill=BLUE + (255,))
    d.ellipse([(cx - 45) * S, (y - 54) * S, (cx + 45) * S, (y - 42) * S], fill=(66, 110, 214, 255))
    d.line(sc([(cx + 44 * t, y - 40 + 5 * (1 - t * t)) for t in np.linspace(-1, 1, 24)]), fill=GOLD + (255,), width=4 * S)
    d.line(sc([(cx + 41 * t, y - 32 + 17 * (1 - t * t)) for t in np.linspace(-1, 1, 24)]), fill=GOLD + (255,), width=3 * S)
    d.polygon(sc([(cx + 42 * t, y - 2 + 6 * (1 - t * t)) for t in np.linspace(-1, 1, 24)] + [(cx + 45 * t, y + 5 + 10 * (1 - t * t)) for t in np.linspace(1, -1, 24)]), fill=(34, 34, 48, 255))
    d.polygon(sc([(cx + (11 if i % 2 == 0 else 5) * math.sin(i * math.pi / 5), y - 24 - (11 if i % 2 == 0 else 5) * math.cos(i * math.pi / 5)) for i in range(10)]), fill=(255, 222, 110, 255))
    return down(solid(g, r=5))

def star_pts(x, y, r, k=.44): return [(x + (r if i % 2 == 0 else r * k) * math.sin(i * math.pi / 5), y - (r if i % 2 == 0 else r * k) * math.cos(i * math.pi / 5)) for i in range(10)]

@lru_cache(None)
def held(kind, pose):
    """The thing in the right hand, drawn around the glove."""
    x, y = HAND[pose.split('-')[0]]; g = layer(); d = ImageDraw.Draw(g)
    stick = lambda x0, y0, x1, y1, w, c: d.line(sc([(x0, y0), (x1, y1)]), fill=tuple(c) + (255,), width=int(w * S))
    if kind == 'flake':
        stick(x, y + 14, x + 8, y - 26, 4, (206, 216, 232)); cx, cy = x + 11, y - 40
        for i in range(6):
            a = i * math.pi / 3 + .2; ex, ey = cx + 18 * math.cos(a), cy + 18 * math.sin(a); stick(cx, cy, ex, ey, 4, (160, 214, 250))
            for q in (-.7, .7): stick(cx + 10 * math.cos(a), cy + 10 * math.sin(a), cx + 10 * math.cos(a) + 7 * math.cos(a + q), cy + 10 * math.sin(a) + 7 * math.sin(a + q), 3, (160, 214, 250))
        blob(d, cx, cy, 4.5, (90, 150, 230))
    if kind == 'bell':
        cx, cy = x + 5, y - 13
        d.polygon(sc(bez([(cx - 17, cy + 10), (cx - 13, cy - 4), (cx - 12, cy - 18), (cx, cy - 20)]) + bez([(cx, cy - 20), (cx + 12, cy - 18), (cx + 13, cy - 4), (cx + 17, cy + 10)])), fill=GOLD + (255,))
        d.ellipse([(cx - 18) * S, (cy + 6) * S, (cx + 18) * S, (cy + 14) * S], fill=(222, 166, 44, 255)); blob(d, cx, cy + 15, 4.4, (190, 130, 30))
        for q in (-1, 1): d.polygon(sc([(cx, cy - 20), (cx + q * 14, cy - 28), (cx + q * 13, cy - 13)]), fill=RED + (255,))
        blob(d, cx, cy - 20, 3.6, DEEP)
    if kind == 'gift':
        a, b = x - 14, y - 32
        d.rectangle([a * S, b * S, (a + 36) * S, (b + 31) * S], fill=(214, 40, 52, 255)); d.rectangle([(a - 2) * S, b * S, (a + 38) * S, (b + 9) * S], fill=(232, 62, 72, 255))
        d.rectangle([(a + 14) * S, b * S, (a + 21) * S, (b + 31) * S], fill=GOLD + (255,))
        for q in (-1, 1): d.polygon(sc(bez([(a + 18, b), (a + 18 + q * 6, b - 16), (a + 18 + q * 18, b - 10), (a + 18, b)], 16)), fill=GOLD + (255,))
        blob(d, a + 18, b - 1, 3.4, (214, 160, 40))
    if kind == 'cane':
        p = [(x + 1, y + 20), (x + 1, y - 26)] ; p = [(x + 1, y + 20 - 46 * t) for t in np.linspace(0, 1, 30)] + [(x + 12 - 11 * math.cos(t), y - 26 - 12 * math.sin(t)) for t in np.linspace(0, math.pi, 24)] + [(x + 23, y - 24), (x + 23, y - 20)]
        for i, (a, b) in enumerate(p): blob(d, a, b, 4.6, WHITE if (i // 5) % 2 else (222, 36, 60))
    if kind == 'bauble':
        cx, cy = x + 3, y + 14; stick(x, y - 6, cx, cy - 14, 2, GOLD)
        blob(d, cx, cy, 15, (196, 40, 130)); d.rectangle([(cx - 4) * S, (cy - 19) * S, (cx + 4) * S, (cy - 13) * S], fill=GOLD + (255,))
        d.line(sc([(cx + 14 * t, cy + 5 * (1 - t * t) - 2) for t in np.linspace(-1, 1, 20)]), fill=GOLD + (255,), width=3 * S); blob(d, cx - 5, cy - 6, 3, (255, 190, 226))
    if kind == 'broom':
        stick(x - 3, y + 26, x + 9, y - 40, 4.4, (150, 100, 56))
        d.polygon(sc([(x + 4, y - 38), (x + 14, y - 36), (x + 26, y - 68), (x + 15, y - 72), (x + 3, y - 72)]), fill=(232, 186, 92, 255))
        for q in (0, 6, 12): stick(x + 8 + q * .2, y - 42, x + 8 + q, y - 68, 1.4, (190, 140, 56))
        stick(x + 3, y - 44, x + 17, y - 41, 4, RED)
    if kind == 'wand':
        stick(x - 2, y + 16, x + 8, y - 26, 3.6, (232, 190, 90)); d.polygon(sc(star_pts(x + 11, y - 38, 17)), fill=(255, 214, 84, 255))
    return down(solid(g, r=4))

def with_held(lk, pose, out, glove=None):
    if not lk.get('held'): return out
    it = held(lk['held'], pose); res = over(over(out, sticker([it])), it)
    if glove is not None:  # fingers stay in front of a thin handle
        x, y = HAND[pose.split('-')[0]]; yy, xx = np.mgrid[:H, :W]
        front = out.copy(); front[..., 3] *= ndi.gaussian_filter((glove & (np.hypot(xx - x, yy - y) < 24)).astype(np.float32), .6)
        if lk['held'] in ('flake', 'cane', 'broom'): res = over(res, front)
    return res

def wings():
    """Feathered angel wings behind the shoulders."""
    g = layer(); d = ImageDraw.Draw(g)
    for q in (-1, 1):
        for i, (dx, dy, r) in enumerate(((88, -44, 13), (92, -20, 12), (86, 2, 12), (76, 20, 11), (64, 34, 10))):
            pts = [(119 + q * 30, 226 + i * 4), (119 + q * (dx * .7), 212 + dy * .9 + i * 3), (119 + q * dx, 226 + dy)]
            for t, (x, y) in zip(np.linspace(.6, 1, 46), bez(pts, 46)): blob(d, x, y, r * t, (250, 246, 238) if i % 2 else (232, 236, 250))
    return down(solid(g, r=5))

def halo():
    g = layer(); d = ImageDraw.Draw(g)
    d.ellipse([84 * S, 56 * S, 152 * S, 82 * S], outline=(255, 214, 84, 255), width=int(5.5 * S))
    return down(solid(g, r=3))

def neck_piece(lk):
    g = layer(); d = ImageDraw.Draw(g); cx = 119; kind = lk.get('collar', 'fur')
    arc = lambda hw, y, sag: [(cx + hw * t, y + sag * (1 - t * t)) for t in np.linspace(-1, 1, 24)]
    if kind == 'elf':
        d.polygon(sc(arc(35, 209, 4) + [(cx + 35 - 70 * i / 8, 214 + (18 if i % 2 else 5)) for i in range(9)]), fill=RED + (255,))
        for i in (1, 3, 5, 7): blob(d, cx + 35 - 70 * i / 8, 233, 3, GOLD)
    elif kind == 'scarf':
        fur(d, arc(32, 211, 9), 7.5, lk['scarf'])
        d.polygon(sc([(cx + 10, 217), (cx + 25, 215), (cx + 30, 250), (cx + 15, 252)]), fill=lk['scarf'] + (255,))
        for y in (232, 242): d.line(sc([(cx + 13, y), (cx + 28, y - 1)]), fill=WHITE + (255,), width=3 * S)
    else: fur(d, arc(33, 211, 9), 6.4 if lk['fur'] == WHITE else 4.6, lk['fur'])
    return down(solid(g, r=4))

def sticker(parts):
    """White die-cut edge under everything that sticks out."""
    a = np.max([p[..., 3] for p in parts], 0) > 90
    ring = np.zeros((H, W, 4), np.float32); ring[..., :3] = 255
    ring[..., 3] = 255 * step(5.2 - ndi.distance_transform_edt(~a), 0, 1.2)
    return ring

# ---------- one sprite ----------
def draw(name, pose):
    lk = LOOKS[name]; d = os.path.join(lk['dir'], lk['id'])
    if 'gown' in lk: return recolour_gown(lk, load(d, pose), pose)
    if 'coat' in lk: return recolour_coat(lk, load(d, pose))
    img, b = dress(lk, pose); extra = []
    if lk.get('skirt'): img, s = draw_skirt(img, b, lk, pose); extra.append(s)
    hd = load(d, pose).copy(); m = ndi.binary_erosion(head_mask(d, pose), iterations=1)
    fade = np.clip((NECK - np.arange(H)) / 10, 0, 1)[:, None]
    hd[..., 3] *= ndi.gaussian_filter(m.astype(np.float32), .7) * fade
    kind = lk['hat']
    hat = hat_antler(hd) if kind == 'antler' else hat_star(hd) if kind == 'star' else hat_crown(hd) if kind == 'crown' else hat_pepper(hd) if kind == 'pepper' else hat_top(hd) if kind == 'tophat' else hat_santa(hd, lk['hatc'], kind == 'elf')
    neck = neck_piece(lk)
    out = sticker([hat, neck, hd] + extra)
    for p in (img, neck, hd, hat): out = over(out, p)
    return with_held(lk, pose, out, b['hand'])

def recolour_gown(lk, im, pose):
    yy, xx = np.mgrid[:H, :W]; mx = np.maximum(im[..., 0], im[..., 2]) + 1
    w = step((im[..., 2] - im[..., 1]) / mx, .015, .06) * (im[..., 0] > im[..., 1] - 4)
    w = w * ((yy > 196) | (xx < 84) | (xx > 149)) * (yy > 100)
    k = np.minimum(.36 + lum(im) / 232 * .72, 1.1)
    im[..., :3] = mixin(im[..., :3], lk['gown'], k, w)
    wg, ha = wings(), halo(); out = sticker([wg, ha])
    for p in (wg, im, ha): out = over(out, p)
    return with_held(lk, pose, out)

def recolour_coat(lk, im):
    yy, xx = np.mgrid[:H, :W]; L = lum(im)
    w = step((im[..., 2] - im[..., 0]) / (im[..., 2] + 1), .12, .3) * (L < 130) * (yy > 150) * (yy < 296) * (im[..., 3] > 120)
    im[..., :3] = mixin(im[..., :3], lk['coat'], .62 + L / 60 * .38, w)
    # gold braid across the chest, only where the coat is
    for y0 in (238, 254, 270):
        im[..., :3] = mixin(im[..., :3], GOLD, .8 + L / 60 * .3, step(2.6 - np.abs(yy - y0 - np.abs(xx - 120) * .12), 0, 1) * w * (np.abs(xx - 120) < 27))
    hat = hat_shako()
    return over(over(sticker([hat]), im), hat)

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
