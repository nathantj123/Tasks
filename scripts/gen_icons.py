#!/usr/bin/env python3
"""Generate PWA PNG icons with no third-party deps (stdlib zlib/struct only).
Draws an indigo gradient tile with a white checkmark. Run: python3 scripts/gen_icons.py
"""
import zlib, struct, math, os

OUT = os.path.join(os.path.dirname(__file__), '..', 'icons')

def lerp(a, b, t): return a + (b - a) * t
def mix(c1, c2, t): return tuple(int(round(lerp(c1[i], c2[i], t))) for i in range(3))

def write_png(path, w, h, px):
    raw = bytearray()
    stride = w * 4
    for y in range(h):
        raw.append(0)
        raw.extend(px[y * stride:(y + 1) * stride])
    def chunk(typ, data):
        return (struct.pack(">I", len(data)) + typ + data +
                struct.pack(">I", zlib.crc32(typ + data) & 0xffffffff))
    with open(path, 'wb') as f:
        f.write(b'\x89PNG\r\n\x1a\n')
        f.write(chunk(b'IHDR', struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0)))
        f.write(chunk(b'IDAT', zlib.compress(bytes(raw), 9)))
        f.write(chunk(b'IEND', b''))

def dist_seg(px, py, ax, ay, bx, by):
    dx, dy = bx - ax, by - ay
    if dx == 0 and dy == 0:
        return math.hypot(px - ax, py - ay)
    t = max(0, min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
    return math.hypot(px - (ax + t * dx), py - (ay + t * dy))

def rounded_alpha(x, y, w, h, r):
    # Signed distance to a centered rounded box, then 1px anti-aliased coverage.
    px, py = abs(x - (w - 1) / 2), abs(y - (h - 1) / 2)
    qx, qy = px - (w / 2 - r), py - (h / 2 - r)
    outside = math.hypot(max(qx, 0.0), max(qy, 0.0))
    inside = min(max(qx, qy), 0.0)
    d = outside + inside - r
    return max(0.0, min(1.0, 0.5 - d))

def gen(path, size, maskable=False):
    w = h = size
    px = bytearray(w * h * 4)
    c1, c2 = (79, 70, 229), (99, 102, 241)
    r = 0 if maskable else int(size * 0.22)
    if maskable:
        pts, lw = [(0.34, 0.53), (0.45, 0.64), (0.66, 0.40)], 0.05
    else:
        pts, lw = [(0.29, 0.52), (0.44, 0.67), (0.72, 0.35)], 0.058
    P = [(x * size, y * size) for x, y in pts]
    halfw = lw * size
    for y in range(h):
        bg = mix(c1, c2, y / (h - 1))
        for x in range(w):
            i = (y * w + x) * 4
            A = 1.0 if maskable else rounded_alpha(x, y, w, h, r)
            d = min(dist_seg(x, y, *P[0], *P[1]), dist_seg(x, y, *P[1], *P[2]))
            ca = max(0.0, min(1.0, (halfw - d) + 0.5))
            R, G, B = bg
            if ca > 0 and A > 0:
                R = int(lerp(R, 255, ca)); G = int(lerp(G, 255, ca)); B = int(lerp(B, 255, ca))
            px[i], px[i + 1], px[i + 2], px[i + 3] = R, G, B, int(round(A * 255))
    write_png(path, w, h, px)
    print('wrote', os.path.relpath(path), size, 'maskable' if maskable else '')

if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    gen(os.path.join(OUT, 'icon-192.png'), 192)
    gen(os.path.join(OUT, 'icon-512.png'), 512)
    gen(os.path.join(OUT, 'icon-512-maskable.png'), 512, maskable=True)
    gen(os.path.join(OUT, 'apple-touch-icon.png'), 180, maskable=True)
