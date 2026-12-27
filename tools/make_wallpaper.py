# HA Wall Panel by @lakshayHL - https://github.com/lakshayHL/ha-wall-panel - MIT licence
"""Generates the soft abstract wallpapers in backgrounds/ (pure Python; writes a BMP, convert it to JPG afterwards).

Usage: W=1600 H=1000 python3 tools/make_wallpaper.py silk silk.bmp"""
import math, os, random, struct, sys

W, H = int(os.environ.get('W', 1280)), int(os.environ.get('H', 800))


def write_bmp(path, px):
    row = (W * 3 + 3) & ~3
    data = bytearray()
    for y in range(H - 1, -1, -1):
        line = px[y]
        for r, g, b in line:
            data += bytes((b, g, r))
        data += b"\0" * (row - W * 3)
    hdr = b"BM" + struct.pack("<IHHI", 54 + len(data), 0, 0, 54) + struct.pack(
        "<IiiHHIIiiII", 40, W, H, 1, 24, 0, len(data), 2835, 2835, 0, 0)
    open(path, "wb").write(hdr + data)


def clamp(v):
    return 0 if v < 0 else 255 if v > 255 else int(v)


def smooth(e0, e1, x):
    t = min(1, max(0, (x - e0) / (e1 - e0)))
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))


def glow(base_top, base_bot, blobs, seed):
    """Soft gradient with blurred colour glows (like macOS default gradients)."""
    rnd = random.Random(seed)
    px = []
    for y in range(H):
        v = y / H
        base = mix(base_top, base_bot, v)
        line = []
        for x in range(W):
            u = x / W
            r, g, b = base
            for (cx, cy, rad, col, k) in blobs:
                d2 = ((u - cx) * 1.6) ** 2 + (v - cy) ** 2
                w = k * math.exp(-d2 / (rad * rad))
                r += (col[0] - r) * w; g += (col[1] - g) * w; b += (col[2] - b) * w
            n = rnd.uniform(-2.2, 2.2)
            line.append((clamp(r + n), clamp(g + n), clamp(b + n)))
        px.append(line)
    return px


def waves(bg, bands, seed, sheen=(255, 255, 255)):
    """Layered silky ribbons. bands: list of (base_y, amp, freq, phase, top_col, bot_col)."""
    rnd = random.Random(seed)
    px = []
    for y in range(H):
        v = y / H
        line = []
        for x in range(W):
            u = x / W
            col = bg
            for (by, amp, fr, ph, ctop, cbot) in bands:
                edge = by + amp * math.sin(fr * u * 2 * math.pi + ph) + amp * 0.35 * math.sin(fr * 2.3 * u * 2 * math.pi + ph * 1.7)
                if v > edge - 0.01:
                    t = smooth(edge - 0.004, edge + 0.006, v)
                    depth = min(1, max(0, (v - edge) / 0.35))
                    band = mix(ctop, cbot, depth ** 0.7)
                    # sheen just under the edge
                    s = math.exp(-((v - edge - 0.012) / 0.012) ** 2) * 0.10
                    band = mix(band, sheen, s)
                    col = mix(col, band, t)
            n = rnd.uniform(-2.0, 2.0)
            line.append((clamp(col[0] + n), clamp(col[1] + n), clamp(col[2] + n)))
        px.append(line)
    return px


name = sys.argv[1]
out = sys.argv[2]
if name == "graphite":
    px = glow((30, 31, 34), (14, 14, 16),
              [(0.18, 0.15, 0.42, (118, 122, 132), 0.55), (0.85, 0.95, 0.45, (52, 56, 66), 0.6),
               (0.6, 0.45, 0.30, (70, 70, 76), 0.25)], 1)
elif name == "slate":
    px = glow((24, 28, 36), (10, 12, 16),
              [(0.8, 0.2, 0.40, (88, 104, 128), 0.55), (0.2, 0.85, 0.45, (60, 58, 80), 0.5),
               (0.45, 0.5, 0.28, (40, 48, 60), 0.35)], 2)
elif name == "sandstone":
    px = glow((40, 36, 33), (16, 14, 13),
              [(0.25, 0.25, 0.42, (128, 116, 104), 0.45), (0.85, 0.8, 0.45, (74, 64, 58), 0.55)], 3)
elif name == "silk":
    px = waves((22, 23, 26), [
        (0.30, 0.06, 0.8, 0.4, (78, 80, 86), (34, 35, 39)),
        (0.48, 0.07, 0.6, 2.0, (98, 100, 106), (40, 41, 46)),
        (0.66, 0.05, 0.9, 4.1, (64, 66, 72), (24, 25, 28)),
        (0.82, 0.04, 0.7, 1.2, (44, 45, 50), (16, 16, 18))], 4)
elif name == "dune":
    px = waves((30, 27, 25), [
        (0.34, 0.05, 0.7, 1.0, (112, 102, 94), (52, 47, 43)),
        (0.52, 0.06, 0.55, 3.0, (92, 84, 77), (40, 36, 33)),
        (0.70, 0.05, 0.8, 5.2, (70, 64, 59), (28, 25, 23)),
        (0.86, 0.03, 0.6, 0.3, (48, 44, 41), (18, 16, 15))], 5, sheen=(240, 228, 214))
elif name == "tide":
    px = waves((16, 20, 26), [
        (0.36, 0.06, 0.65, 0.9, (70, 86, 104), (26, 32, 40)),
        (0.55, 0.05, 0.85, 2.6, (54, 66, 82), (20, 24, 30)),
        (0.74, 0.04, 0.6, 4.4, (38, 46, 58), (14, 16, 20))], 6, sheen=(200, 220, 240))
elif name == "mist":
    px = glow((236, 237, 242), (212, 215, 224),
              [(0.22, 0.25, 0.42, (206, 200, 236), 0.55), (0.82, 0.30, 0.40, (194, 214, 240), 0.55),
               (0.55, 0.85, 0.45, (250, 250, 252), 0.6)], 11)
elif name == "linen":
    px = glow((242, 236, 228), (222, 211, 198),
              [(0.20, 0.30, 0.42, (248, 214, 190), 0.55), (0.80, 0.75, 0.42, (236, 206, 204), 0.5),
               (0.60, 0.15, 0.35, (252, 248, 240), 0.6)], 12)
elif name == "sage":
    px = glow((230, 235, 229), (204, 214, 206),
              [(0.25, 0.70, 0.45, (196, 222, 204), 0.55), (0.78, 0.25, 0.40, (226, 232, 206), 0.5),
               (0.50, 0.45, 0.30, (246, 248, 244), 0.5)], 13)
elif name == "sky":
    px = waves((232, 238, 246), [
        (0.34, 0.06, 0.7, 0.8, (214, 226, 242), (196, 212, 234)),
        (0.52, 0.06, 0.55, 2.4, (198, 214, 238), (180, 198, 226)),
        (0.70, 0.05, 0.85, 4.6, (186, 204, 232), (166, 186, 218)),
        (0.86, 0.03, 0.6, 0.9, (172, 192, 224), (156, 176, 210))], 14)
elif name == "blush":
    px = waves((246, 236, 232), [
        (0.32, 0.06, 0.75, 1.3, (244, 222, 214), (236, 206, 198)),
        (0.50, 0.06, 0.6, 3.1, (238, 210, 204), (228, 194, 188)),
        (0.68, 0.05, 0.8, 5.0, (230, 200, 198), (220, 184, 182)),
        (0.85, 0.03, 0.6, 0.4, (222, 190, 190), (210, 176, 178))], 15)
elif name == "pearl":
    px = waves((238, 238, 240), [
        (0.30, 0.06, 0.8, 0.4, (226, 226, 230), (212, 213, 218)),
        (0.48, 0.07, 0.6, 2.0, (216, 217, 222), (200, 201, 208)),
        (0.66, 0.05, 0.9, 4.1, (206, 207, 213), (190, 191, 199)),
        (0.82, 0.04, 0.7, 1.2, (196, 197, 204), (182, 183, 191))], 16)
write_bmp(out, px)
print("ok", name)
