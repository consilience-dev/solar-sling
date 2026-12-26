"""The set at the sealed door: a stretch of hallway that repeats, its end with the door, and the room without air."""

import numpy as np
from parts import FLOOR, TOP, TOP_Y, WAIST, WAIST_Y, Mesh, glow, inward, on, panel, turn, unit, v

BAY = 240.0
PERIOD = 3
HALF = 18.0
# The door stands where his hands expect it. The bulkhead is this thick, and hers begins at `far`.
DOOR, THICK, FAR = 47.0, 34.0, 600.0
ROOM = {"wide": 260.0, "high": 300.0}
# The window in both doors: half its width, from, to, and its cut corners.
PANE = (56.0, 106.0, 194.0, 14.0)
# The doorway: half its width, its height, its cut corners.
WAY = (104.0, 226.0, 34.0)


def hexagon(k, z, mid=125.0):
    pts = [(FLOOR, 0), (WAIST, WAIST_Y), (TOP, TOP_Y), (-TOP, TOP_Y), (-WAIST, WAIST_Y), (-FLOOR, 0)]
    return [v(x * k, mid + (y - mid) * k, z) for x, y in pts]


def octagon(w, y0, y1, c, z, c0=None):
    d = c if c0 is None else c0
    pts = [(-w + d, y0), (w - d, y0), (w, y0 + d), (w, y1 - c), (w - c, y1), (-w + c, y1), (-w, y1 - c), (-w, y0 + d)]
    return [v(x, y, z) for x, y in pts]


def ring(m, outer, inner, n, paint):
    """The flat between two outlines that face each other point by point."""
    for i in range(len(outer)):
        j = (i + 1) % len(outer)
        m.face([outer[i], outer[j], inner[j], inner[i]], paint, n)


def frame(m, lights, z):
    for side in (-1, 1):
        for wall, s0, s1 in (("low", 0, 1.02), ("high", -0.02, 1.02), ("roof", 0, 1.04)):
            panel(m, wall, side, (z - HALF, z + HALF), (s0, s1), 15, "frame", chamfer=3.5)
            panel(m, wall, side, (z - 5.5, z + 5.5), (s0, s1), 1.2, "dark", lift=15, chamfer=0.4)
        glow(lights["strip"], "high", side, (z - 1.8, z + 1.8), (0.1, 0.99), 16.6, "light")
        glow(lights["strip"], "roof", side, (z - 1.8, z + 1.8), (0, 0.83), 16.6, "light")
        panel(m, "low", side, (z - 15, z - 8.5), (0.3, 0.7), 0.4, "orange", lift=15, chamfer=0.2)
        for s in (0.09, 0.47, 0.85):
            for dz in (-12, 12):
                panel(m, "low", side, (z + dz - 1.2, z + dz + 1.2), (s - 0.01, s + 0.01), 0.7, "steel", lift=15)


def bay(m, lights, z, kind, rng, deck, open_end=False):
    """One bay from z - BAY to z, between two frames. The hull is on the side of -x: there are the windows."""
    a, b = z - BAY + HALF, z - (0 if open_end else HALF)
    mid = (a + b) / 2
    for side in (-1, 1):
        panel(deck, "ground", side, (z - BAY + 0.4, z - 0.4), (0, 0.74), 3, "floor", lift=-3, chamfer=0.3)
        panel(m, "ground", side, (z - BAY, z), (0.75, 1.02), 3, "dark", lift=-4.5)
        glow(lights["strip"], "ground", side, (z - BAY + 6, z - 6), (0.762, 0.776), 0.2, "light")
        window = side < 0 and kind != 2 and not open_end
        panel(m, "low", side, (a, b), (0, 1), 1, "dark", lift=-2)
        if window:
            panel(m, "high", side, (a, b), (0, 0.14), 3, "dark", lift=-3)
            panel(m, "high", side, (a, b), (0.86, 1), 3, "dark", lift=-3)
        else:
            panel(m, "high", side, (a, b), (0, 1), 1, "dark", lift=-2)
        panel(m, "roof", side, (a, b), (0, 1), 1, "dark", lift=-2)
        # Below the waist: a kick plate, two clean panels, a rail.
        panel(m, "low", side, (a + 1, b - 1), (0.03, 0.17), 4.5, "dark")
        cut = a + (b - a) * rng.uniform(0.38, 0.62)
        for z0, z1 in ((a + 1.2, cut - 0.6), (cut + 0.6, b - 1.2)):
            panel(m, "low", side, (z0, z1), (0.19, 0.84), 3.5, "wall", cut=3.5)
            for q in (z0 + 7, z1 - 7):
                for s in (0.25, 0.78):
                    panel(m, "low", side, (q - 1, q + 1), (s - 0.009, s + 0.009), 0.6, "steel", lift=3.5, chamfer=0.2)
        if (kind + (side > 0)) % 2 == 0:
            z0, z1 = cut + 12, min(b - 12, cut + 80)
            panel(m, "low", side, (z0, z1), (0.36, 0.66), 0.6, "dark", lift=3.5, cut=2)
            for k in range(9):
                s = 0.385 + k * 0.029
                panel(m, "low", side, (z0 + 3, z1 - 3), (s, s + 0.015), 1.4, "frame", lift=4)
        panel(m, "low", side, (a, b), (0.87, 0.985), 6, "frame", chamfer=1.2)
        n = inward("low", side)
        rail = lambda q: on("low", side, 0.93, q) + n * 13
        m.bar(rail(a + 12), rail(b - 12), 1.7, "steel", 12)
        for q in (a + 20, mid, b - 20):
            m.bar(rail(q), rail(q) - n * 9, 1, "steel", 6)
        # Above the waist.
        if window:
            for z0, z1 in ((a, a + 9), (b - 9, b)):
                panel(m, "high", side, (z0, z1), (0.1, 0.9), 7, "frame", chamfer=2)
            for s0, s1 in ((0.03, 0.15), (0.85, 0.97)):
                panel(m, "high", side, (a, b), (s0, s1), 7.5, "frame", chamfer=2)
            panel(m, "high", side, (mid - 2, mid + 2), (0.12, 0.88), 5, "frame", lift=-3, chamfer=1.2)
            glow(lights["sky"], "high", side, (a + 9, b - 9), (0.15, 0.85), -4, "light")
        elif kind == 1 or side < 0:
            panel(m, "high", side, (a + 2, b - 2), (0.03, 0.97), 3, "dark", cut=5)
            panel(m, "high", side, (a + 10, b - 10), (0.14, 0.86), 3, "frame", lift=3, cut=5, chamfer=1)
            w = (b - a - 30) / 3
            for k in range(3):
                z0 = a + 15 + k * w
                glow(lights["screen"], "high", side, (z0 + 1.5, z0 + w - 1.5), (0.28, 0.76), 6.2, "light")
                for q in range(6):
                    ink = "orange" if q == 4 else "pale" if q == 1 else "dark"
                    z2 = z0 + 4 + q * 8.5
                    panel(m, "high", side, (z2, z2 + 6), (0.185, 0.22), 1.2, ink, lift=6)
        else:
            for k in range(3):
                w = (b - a - 4) / 3
                z0, z1 = a + 2 + k * w + 0.6, a + 2 + (k + 1) * w - 0.6
                panel(m, "high", side, (z0, z1), (0.03, 0.97), 4, "wall", cut=5)
                panel(m, "high", side, (z0 + 7, z1 - 7), (0.1, 0.9), 0.4, "orange", lift=4, cut=6, chamfer=0.2)
                panel(m, "high", side, (z0 + 8, z1 - 8), (0.106, 0.894), 1.1, "wall", lift=4, cut=5.6)
                n2 = inward("high", side)
                grip = lambda s: on("high", side, s, z0 + 15) + n2 * 10
                m.bar(grip(0.36), grip(0.6), 1.1, "steel", 8)
                for s in (0.37, 0.59):
                    m.bar(grip(s), grip(s) - n2 * 5, 0.8, "steel", 6)
        # The roof: plates between two runs of pipe.
        panel(m, "roof", side, (a + 1.2, b - 1.2), (0, 0.4), 3, "wall")
        for s, r, ink in ((0.56, 3.5, "steel"), (0.68, 2.2, "rubber"), (0.77, 2.2, "rubber")):
            m.bar(on("roof", side, s, a - 10) + v(0, -6, 0), on("roof", side, s, b + 10) + v(0, -6, 0), r, ink, 10)
        for q in (a + 30, mid, b - 30):
            panel(m, "roof", side, (q - 2.5, q + 2.5), (0.48, 0.84), 10, "frame", chamfer=1.2)
        if kind == 0:
            glow(lights["lamp"], "roof", side, (a + 35, b - 35), (0, 0.16), 3.4, "light")
    if kind == 1 and not open_end:
        # A turning alarm lamp under the roof.
        lights["beacon"].ball((0, TOP_Y - 9, mid), (6, 8, 6), "light", 6)
        m.bar((0, TOP_Y, mid), (0, TOP_Y - 5, mid), 9, "rubber", 16)


def hallway(first, bays, rng_of):
    m, deck = Mesh(), Mesh()
    lights = {k: Mesh() for k in ("strip", "lamp", "beacon", "sky", "screen")}
    for i in range(bays):
        frame(m, lights, first - i * BAY)
        bay(m, lights, first - i * BAY, i % PERIOD, rng_of(i % PERIOD), deck)
    return m, deck, lights


def door(m, lights, face, way):
    """The slab with its window. `face` is where its front is, `way` which way that looks (-1: down the hallway)."""
    w, h, c = WAY
    pw, p0, p1, pc = PANE
    n = v(0, 0, way)
    back = face - way * 16
    line = octagon(w + 3, 0, h + 3, c, 0, 2)
    hole = octagon(pw, p0, p1, pc, 0)
    at = lambda pts, z: [p + v(0, 0, z) for p in pts]
    # Both faces lie a little back, so that no plate on them comes past the glass.
    front = face - way * 2.2
    ring(m, at(line, front), at(hole, front), n, "wall")
    ring(m, at(line, back), at(hole, back), -n, "wall")
    for i in range(8):
        j = (i + 1) % 8
        m.face([at(hole, front)[i], at(hole, front)[j], at(hole, back)[j], at(hole, back)[i]], "dark", v(0, 150, 0) - hole[i])
        m.face([at(line, front)[i], at(line, front)[j], at(line, back)[j], at(line, back)[i]], "frame", line[i] - v(0, 113, 0))
    for z, way2 in ((front, way), (back, -way)):
        q = v(0, 0, way2)
        big = octagon(pw + 9, p0 - 9, p1 + 9, pc + 3, z)
        for i in range(8):
            j = (i + 1) % 8
            m.slab([big[i], big[j], at(hole, z)[j], at(hole, z)[i]], q, 2.0, "frame", 0.6)
            for p in ((big[i] + big[j] + at(hole, z)[i] + at(hole, z)[j]) / 4,):
                m.slab([p + v(x, y, 0) + q * 2 for x, y in ((-1.3, -1.3), (1.3, -1.3), (1.3, 1.3), (-1.3, 1.3))], q, 0.2, "steel", 0.1)
        # Below: two pressed plates and a bar of hazard stripes.
        for x0, x1 in ((-96, -3), (3, 96)):
            m.slab(octagon_box(x0, x1, 34, 91, 5, z), q, 1.6, "pale", 0.8)
        m.slab([v(x, y, z) for x, y in ((-99, 7), (99, 7), (99, 28), (-99, 28))], q, 0.8, "rubber", 0.3)
        for k in range(-7, 8):
            x = k * 13.0
            m.slab([v(x + a, y, z) + q * 0.8 for a, y in ((-6.5, 8.5), (0, 8.5), (6.5, 26.5), (0, 26.5))], q, 0.3, "yellow", 0.1)
        for side in (-1, 1):
            m.slab([v(side * x, y, z) for x, y in ((70, 104), (99, 104), (99, 186), (70, 186))], q, 1.6, "pale", 0.8)
            m.bar(v(side * 85, 118, z) + q * 1, v(side * 85, 172, z) + q * 1, 1.0, "steel", 8)


def sign_backs(m, face, way):
    """A dark plate behind the lit sign over the window, on both faces of a door."""
    for z, q in ((face - way * 2.2, way), (face - way * 16, -way)):
        m.slab([v(x, y, z) for x, y in ((-55, 197.5), (55, 197.5), (55, 222.5), (-55, 222.5))], (0, 0, q), 0.6, "rubber", 0.2)


def octagon_box(x0, x1, y0, y1, c, z):
    mid, w = (x0 + x1) / 2, abs(x1 - x0) / 2
    return [p + v(mid, 0, 0) for p in octagon(w, y0, y1, c, z)]


def bulkhead(m, lights, z, way, outer):
    """The wall round a doorway, seen from the side that `way` looks to."""
    w, h, c = WAY
    n = v(0, 0, way)
    line = octagon(w, 0, h, c, z, 1.5)
    ring_uneven(m, outer, line, n, "wall")
    edge = octagon(w + 11, -3, h + 9, c + 4, z, 1.5)
    for i in range(1, 8):
        j = (i + 1) % 8
        m.slab([edge[i], edge[j], line[j], line[i]], n, 5, "frame", 1.5)
    # The bolts that hold the door.
    for side in (-1, 1):
        for y in (40, 104, 168):
            m.slab([v(side * x, y + dy, z) for x, dy in ((106, -9), (124, -9), (124, 9), (106, 9))], n, 9, "frame", 1.5)
            m.slab([v(side * x, y + dy, z) + n * 9 for x, dy in ((109, -5), (121, -5), (121, 5), (109, 5))], n, 0.6, "yellow", 0.2)


def ring_uneven(m, outer, inner, n, paint):
    """The flat between any outline and a convex hole in it, both round the same middle."""
    mid = sum(inner) / len(inner)
    ang = lambda p: np.arctan2(p[1] - mid[1], p[0] - mid[0])

    def cast(line, a):
        d = v(np.cos(a), np.sin(a), 0)
        best = None
        for i in range(len(line)):
            p, q = line[i] - mid, line[(i + 1) % len(line)] - mid
            e = q - p
            den = d[0] * e[1] - d[1] * e[0]
            if abs(den) < 1e-9:
                continue
            t = (p[0] * e[1] - p[1] * e[0]) / den
            u = (p[0] * d[1] - p[1] * d[0]) / den
            if t > 0 and -1e-6 <= u <= 1 + 1e-6:
                best = t if best is None else max(best, t)
        return mid + d * best

    angles = sorted({round(ang(p), 6) for p in list(outer) + list(inner)})
    for i, a in enumerate(angles):
        b = angles[(i + 1) % len(angles)] + (2 * np.pi if i == len(angles) - 1 else 0)
        m.face([cast(outer, a), cast(outer, b), cast(inner, b), cast(inner, a)], paint, n)


def way_through(m, z0, z1):
    """The inside of a doorway through its bulkhead."""
    w, h, c = WAY
    a, b = octagon(w + 3, 0, h + 3, c, z0, 1.5), octagon(w + 3, 0, h + 3, c, z1, 1.5)
    for i in range(8):
        j = (i + 1) % 8
        m.face([a[i], a[j], b[j], b[i]], "frame" if i else "steel", v(0, 113, 0) - (a[i] + a[j]) / 2)


# The hole in the hull: its outline on the side wall (z, y), torn.
HOLE = [(182, 96), (214, 44), (262, 58), (300, 22), (352, 40), (404, 16), (452, 50), (500, 38), (538, 92), (524, 146), (552, 190)]
HOLE += [(516, 236), (470, 226), (438, 272), (386, 254), (338, 282), (296, 246), (250, 258), (226, 208), (190, 192), (204, 142)]


def inside(p, line):
    x, y = p
    c = False
    for i in range(len(line)):
        (x0, y0), (x1, y1) = line[i], line[i - 1]
        if (y0 > y) != (y1 > y) and x < (x1 - x0) * (y - y0) / (y1 - y0) + x0:
            c = not c
    return c


def torn_wall(m, x, z0, z1, y0, y1, n, paint, rng, step=20.0):
    """A wall with the hole in it, laid as strips from the hole's edge to the wall's."""
    mid = v(x, 145, 368)
    hole = [v(x, y, z) for z, y in HOLE]
    outer = [v(x, y0, z0), v(x, y0, z1), v(x, y1, z1), v(x, y1, z0)]
    swap = lambda p: v(p[2], p[1], x)
    flat = Mesh()
    fan(flat, [swap(p) for p in outer], [swap(p) for p in hole], paint)
    for f in flat.faces:
        m.face([v(x, flat.points[i][1], flat.points[i][0]) for i in f], paint, n)
    return mid


def fan(m, outer, hole, paint):
    mid = sum(hole) / len(hole)
    ang = lambda p: np.arctan2(p[1] - mid[1], p[0] - mid[0])

    def cast(line, a, pick):
        d = v(np.cos(a), np.sin(a), 0)
        hits = []
        for i in range(len(line)):
            p, q = line[i] - mid, line[(i + 1) % len(line)] - mid
            e = q - p
            den = d[0] * e[1] - d[1] * e[0]
            if abs(den) < 1e-9:
                continue
            t = (p[0] * e[1] - p[1] * e[0]) / den
            u = (p[0] * d[1] - p[1] * d[0]) / den
            if t > 0 and -1e-6 <= u <= 1 + 1e-6:
                hits.append(t)
        return mid + v(d[0], d[1], 0) * pick(hits) + v(0, 0, 0)

    angles = sorted({round(ang(p), 6) for p in outer + hole})
    for i, a in enumerate(angles):
        b = angles[(i + 1) % len(angles)] + (2 * np.pi if i == len(angles) - 1 else 0)
        m.face([cast(outer, a, max), cast(outer, b, max), cast(hole, b, max), cast(hole, a, max)], paint)


def tatters(m, rng):
    """Metal bent outwards round the hole, with ribs and pipes broken off."""
    count = len(HOLE)
    for i in range(count):
        (z0, y0), (z1, y1) = HOLE[i], HOLE[(i + 1) % count]
        a, b = v(-ROOM["wide"], y0, z0), v(-ROOM["wide"], y1, z1)
        mid = v(-ROOM["wide"], 145, 368)
        # The layers of the hull: inner skin, a dark gap, outer skin.
        for k in range(2):
            x0, x1 = -ROOM["wide"] - 2 - k * 20, -ROOM["wide"] - 12 - k * 20
            grow = 1.0 + 0.05 * k
            p = [mid + (q - mid) * grow for q in (a, b)]
            m.face([v(x0, *p[0][1:]), v(x0, *p[1][1:]), v(x1, *p[1][1:]), v(x1, *p[0][1:])], "burnt" if k else "torn", mid - (a + b) / 2)
        parts = rng.integers(1, 4)
        for q in range(parts):
            s0, s1 = q / parts, (q + rng.uniform(0.75, 1.0)) / parts
            p0, p1 = a + (b - a) * s0, a + (b - a) * s1
            out = rng.uniform(12, 46)
            curl = rng.uniform(-0.5, 0.55)
            inn = unit(mid - (p0 + p1) / 2)
            tip = (p0 + p1) / 2 + v(-out, 0, 0) + inn * out * curl + v(0, rng.uniform(-5, 5), rng.uniform(-8, 8))
            half = (p0 * 0.55 + (p0 + p1) * 0.225) + v(-out * 0.45, 0, 0) + inn * out * 0.32
            half2 = (p1 * 0.55 + (p0 + p1) * 0.225) + v(-out * 0.45, 0, 0) + inn * out * 0.32
            for back in (1, -1):
                push = inn * 0.4 * back
                m.face([p0 + push, p1 + push, half2 + push, half + push], "torn", inn * back)
                m.face([half + push, half2 + push, tip + push], "torn", inn * back)
    for z, lo, hi in ((262, 58, 96), (386, 200, 254), (470, 60, 20), (338, 282, 246)):
        x = -ROOM["wide"] - 14
        m.box((x, (lo + hi) / 2, z), (9, abs(hi - lo) + 20, 5), "torn", 0.8, turn((1, 0, 0), rng.uniform(-0.2, 0.2)))
    for y, z0, z1, bend in ((214, 170, 262, -14), (206, 170, 236, 10), (120, 560, 512, 16)):
        x = -ROOM["wide"] - 9
        m.bar((x, y, z0), (x, y, z1 - np.sign(z1 - z0) * 18), 2.6, "steel", 8)
        m.bar((x, y, z1 - np.sign(z1 - z0) * 18), (x - 12, y + bend, z1), 2.6, "torn", 8)


def shards(rng):
    """The pieces of the wall that fly out: together they close the hole."""
    mid = np.array([368.0, 145.0])
    line = [np.array(p, float) for p in HOLE]
    inner = [mid + (p - mid) * rng.uniform(0.42, 0.6) + rng.uniform(-9, 9, 2) for p in line[::2]]
    cells = []
    count = len(line)
    for i in range(0, count - 1, 2):
        k = i // 2
        cells.append([line[i], line[i + 1], line[(i + 2) % count], inner[(k + 1) % len(inner)], inner[k]])
    cells.append([line[-1], line[0], inner[0], inner[-1]])
    core = mid + rng.uniform(-14, 14, 2)
    for k in range(len(inner)):
        cells.append([inner[k], inner[(k + 1) % len(inner)], core])
    out = []
    for c in cells:
        m = Mesh()
        at = sum(c) / len(c)
        x = -ROOM["wide"]
        pts = [v(0, p[1] - at[1], p[0] - at[0]) for p in c]
        m.face([p for p in pts], "wall", (1, 0, 0))
        m.face([p + v(-5, 0, 0) for p in pts], "torn", (-1, 0, 0))
        for i in range(len(pts)):
            a, b = pts[i], pts[(i + 1) % len(pts)]
            m.face([a, b, b + v(-5, 0, 0), a + v(-5, 0, 0)], "torn", (a + b) / 2)
        out.append((m, v(x, at[1], at[0])))
    return out


def room():
    """The room between them, after. Returns it with its lights."""
    rng = np.random.default_rng(5)
    m = Mesh()
    lights = {k: Mesh() for k in ("lamp", "red", "her")}
    w, h = ROOM["wide"], ROOM["high"]
    z0, z1 = DOOR + THICK, FAR
    # Floor, with grooves.
    for x0 in range(-260, 260, 104):
        for q in range(5):
            a = z0 + (z1 - z0) * q / 5
            b = z0 + (z1 - z0) * (q + 1) / 5
            m.slab([v(x, 0 - 2, z) for x, z in ((x0 + 0.6, a + 0.6), (x0 + 103.4, a + 0.6), (x0 + 103.4, b - 0.6), (x0 + 0.6, b - 0.6))], (0, 1, 0), 2, "wall" if x0 in (-52,) else "floor", 0.4)
    m.face([(-w, -2, z0), (w, -2, z0), (w, -2, z1), (-w, -2, z1)], "dark", (0, 1, 0))
    # Roof with beams and two long lamps.
    m.face([(-w, h, z0), (w, h, z0), (w, h, z1), (-w, h, z1)], "dark", (0, -1, 0))
    for q in range(6):
        z = z0 + 20 + (z1 - z0 - 40) * q / 5
        m.slab([v(x, h, z + dz) for x, dz in ((-w, -8), (w, -8), (w, 8), (-w, 8))], (0, -1, 0), 14, "frame", 2)
    for x in (-110, 110):
        m.slab([v(x + dx, h, z) for dx, z in ((-26, z0 + 30), (26, z0 + 30), (26, z1 - 30), (-26, z1 - 30))], (0, -1, 0), 17, "pale", 2)
        lights["lamp"].face([v(x + dx, h - 17.3, z) for dx, z in ((-13, z0 + 45), (13, z0 + 45), (13, z1 - 45), (-13, z1 - 45))], "light", (0, -1, 0))
    for x, r in ((-200, 6), (-184, 4), (40, 5), (52, 5)):
        m.bar((x, h - 22, z0), (x, h - 22, z1), r, "steel" if r > 4 else "rubber", 10)
    # The side with the hole.
    torn_wall(m, -w, z0, z1, 0, h, v(1, 0, 0), "wall", rng)
    tatters(m, rng)
    # Scorch marks are a paint of their own, drawn by the page. Ribs beside the hole.
    for z in (106, 160, 574):
        m.slab([v(-w, y, z + dz) for y, dz in ((0, -9), (h, -9), (h, 9), (0, 9))], (1, 0, 0), 12, "frame", 2.5)
    # The other side: three lockers for suits, open and empty but for one strap; shelves beyond.
    m.face([(w, 0, z0), (w, 0, z1), (w, h, z1), (w, h, z0)], "dark", (-1, 0, 0))
    for k in range(3):
        a = 120 + k * 92
        for q in (a, a + 88):
            m.slab([v(w, y, q + dz) for y, dz in ((0, -4), (236, -4), (236, 4), (0, 4))], (-1, 0, 0), 46, "pale", 1.2)
        m.slab([v(w, y, z) for y, z in ((228, a), (228, a + 88), (240, a + 88), (240, a))], (-1, 0, 0), 46, "pale", 1.2)
        m.slab([v(w, y, z) for y, z in ((12, a + 6), (12, a + 82), (222, a + 82), (222, a + 6))], (-1, 0, 0), 2, "orange", 0.6)
        m.bar((w - 24, 214, a + 6), (w - 24, 214, a + 82), 1.6, "steel", 8)
        m.box((w - 24, 6, a + 44), (44, 12, 80), "frame", 1)
        # Its door hangs open.
        m.box((w - 46 - 20, 118, a + 88 + 14), (52, 218, 3), "wall", 1, turn((0, 1, 0), 0.5 + 0.35 * k))
    for y in (60, 118, 176, 234):
        m.slab([v(w, y + dy, z) for dy, z in ((0, 408), (4, 408), (4, 566), (0, 566))], (-1, 0, 0), 52, "frame", 0.8)
    for z in (408, 487, 566):
        m.box((w - 27, 118, z), (52, 238, 4), "frame", 0.8)
    # A bench that is bolted down, and a table with its legs bent.
    m.box((120, 44, 250), (52, 6, 170), "pale", 1.5)
    for z in (180, 320):
        m.box((120, 20, z), (40, 42, 7), "frame", 1)
    # Both ends: his door behind the wall at z0, hers at z1.
    box = lambda z: [v(-w, 0, z), v(w, 0, z), v(w, h, z), v(-w, h, z)]
    bulkhead(m, lights, z0, 1, box(z0))
    bulkhead(m, lights, z1, -1, box(z1))
    way_through(m, DOOR + 14, z0)
    way_through(m, z1, z1 + THICK - 14)
    for z, way in ((z0, 1), (z1, -1)):
        for side in (-1, 1):
            m.box((side * 160, 262, z + way * 5), (26, 16, 10), "rubber", 2)
            lights["red"].box((side * 160, 262, z + way * 12), (20, 10, 5), "light", 1)
            m.slab([v(side * x, y, z) for x, y in ((140, 30), (232, 30), (232, 210), (140, 210))], (0, 0, way), 3, "pale", 1)
    return m, lights


def her_side():
    """What is seen behind her window: a small bright room."""
    m = Mesh()
    lights = {"her": Mesh()}
    w, h = 190.0, 262.0
    z0, z1 = FAR + THICK, FAR + 330
    m.face([(-w, 0, z0), (w, 0, z0), (w, 0, z1), (-w, 0, z1)], "wall", (0, 1, 0))
    m.face([(-w, h, z0), (w, h, z0), (w, h, z1), (-w, h, z1)], "pale", (0, -1, 0))
    for s in (-1, 1):
        m.face([(s * w, 0, z0), (s * w, 0, z1), (s * w, h, z1), (s * w, h, z0)], "pale", (-s, 0, 0))
        for q in range(4):
            z = z0 + 40 + q * 72
            m.box((s * (w - 5), h / 2, z), (12, h, 12), "frame", 2)
    m.face([(-w, 0, z1), (w, 0, z1), (w, h, z1), (-w, h, z1)], "pale", (0, 0, -1))
    # Behind her: shut lockers with a light over them.
    for k in range(5):
        m.box((-148 + k * 74, 92, z1 - 14), (70, 184, 26), "wall", 2)
        m.box((-148 + k * 74 + 24, 100, z1 - 28.5), (3, 30, 3), "steel", 1)
    m.box((0, 200, z1 - 14), (370, 14, 28), "frame", 2)
    lights["her"].face([(-150, 214, z1 - 3), (150, 214, z1 - 3), (150, 234, z1 - 3), (-150, 234, z1 - 3)], "light", (0, 0, -1))
    lights["her"].face([(-70, h - 1, z0 + 50), (70, h - 1, z0 + 50), (70, h - 1, z1 - 90), (-70, h - 1, z1 - 90)], "light", (0, -1, 0))
    box = [v(-w, 0, z0), v(w, 0, z0), v(w, h, z0), v(-w, h, z0)]
    ring_uneven(m, box, octagon(WAY[0], 0, WAY[1], WAY[2], z0, 1.5), v(0, 0, 1), "wall")
    return m, lights


def hull():
    """The ship's side round the hole, for the view from outside."""
    rng = np.random.default_rng(11)
    m = Mesh()
    x = -ROOM["wide"] - 36
    z0, z1, y0, y1 = -900.0, 1500.0, -620.0, 900.0
    grow = [(368 + (z - 368) * 1.08, 145 + (y - 145) * 1.1) for z, y in HOLE]
    box = (110.0, 640.0, -60.0, 340.0)
    flat = Mesh()
    fan(flat, [v(box[0], box[2], 0), v(box[1], box[2], 0), v(box[1], box[3], 0), v(box[0], box[3], 0)], [v(z, y, 0) for z, y in grow], "hull")
    for f in flat.faces:
        m.face([v(x, flat.points[i][1], flat.points[i][0]) for i in f], "hull", (-1, 0, 0))
    m.face([(x + 30, y0, z0), (x + 30, y0, z1), (x + 30, box[2], z1), (x + 30, box[2], z0)], "dark", (-1, 0, 0))
    m.face([(x + 30, box[3], z0), (x + 30, box[3], z1), (x + 30, y1, z1), (x + 30, y1, z0)], "dark", (-1, 0, 0))
    m.face([(x + 30, box[2], z0), (x + 30, box[2], box[0]), (x + 30, box[3], box[0]), (x + 30, box[3], z0)], "dark", (-1, 0, 0))
    m.face([(x + 30, box[2], box[1]), (x + 30, box[2], z1), (x + 30, box[3], z1), (x + 30, box[3], box[1])], "dark", (-1, 0, 0))
    lines = Mesh()

    def split(a, b, c, d, depth):
        """A stretch of hull (z from a to b, y from c to d), cut into plates of unlike size."""
        if a >= box[0] - 1 and b <= box[1] + 1 and c >= box[2] - 1 and d <= box[3] + 1:
            return
        wide, tall = b - a, d - c
        if depth > 0 and (wide > 330 or tall > 230 or (rng.random() < 0.55 and max(wide, tall) > 120)):
            s = rng.uniform(0.32, 0.68)
            if wide > tall * 1.3:
                split(a, a + wide * s, c, d, depth - 1)
                split(a + wide * s, b, c, d, depth - 1)
            else:
                split(a, b, c, c + tall * s, depth - 1)
                split(a, b, c + tall * s, d, depth - 1)
            return
        g = 1.6
        t = 30 + rng.choice([0, 0, 0, 5, 9, -8])
        ink = rng.choice(["hull", "hull", "hull", "wall", "pale", "frame"])
        cut = min(wide, tall) * rng.choice([0, 0, 0.12, 0.22])
        line = octagon((wide - 2 * g) / 2, c + g, d - g, max(0.5, cut), 0)
        m.slab([v(x + 30, p[1], (a + b) / 2 + p[0]) for p in line], (-1, 0, 0), t, ink, 1.6)
        if rng.random() < 0.4 and min(wide, tall) > 60:
            for _ in range(rng.integers(1, 4)):
                bw, bt = rng.uniform(10, wide * 0.3), rng.uniform(8, tall * 0.25)
                bz, by = rng.uniform(a + bw, b - bw), rng.uniform(c + bt, d - bt)
                m.box((x + 30 - t - 4, by, bz), (rng.uniform(8, 18), bt, bw), rng.choice(["frame", "wall", "dark"]), 1.5)
        elif rng.random() < 0.3 and wide > 90:
            y = (c + d) / 2
            lines.face([v(x + 30 - t - 0.6, y + dy, z) for dy, z in ((-5, a + 20), (5, a + 20), (5, b - 20), (-5, b - 20))], "light", (-1, 0, 0))

    zs = [z0, -420, box[0], box[1], 1050, z1]
    ys = [y0, -340, box[2], box[3], 610, y1]
    for i in range(5):
        for j in range(5):
            split(zs[i], zs[i + 1], ys[j], ys[j + 1], 4)
    return m, {"ports": lines}


def suit():
    """An empty space suit without its helmet, about 150 high, its middle at 0. Nobody is in it: it hangs limp."""
    m = Mesh()
    limb = lambda a, b, r, r2: (m.bar(a, b, r, "cloth", 18, r2), m.ball(b, r2 * 1.03, "cloth", 9))
    m.ball((0, 20, 0), (20, 29, 13), "cloth", 14)
    m.ball((0, -8, 0), (18, 17, 12), "cloth", 12)
    m.box((0, 24, -16), (32, 44, 15), "white", 4)
    m.box((0, 24, 12), (19, 13, 5), "white", 1.5)
    m.box((-4, 24, 15), (6, 5, 1.5), "blue", 0.5)
    # The open neck ring.
    m.bar((0, 43, 0), (0, 51, 0), 13, "steel", 24)
    m.bar((0, 51, 0), (0, 51.3, 0), 11, "rubber", 24)
    for s, lift in ((-1, 0), (1, 1)):
        elbow = (s * 36, 20 + 9 * lift, 9)
        hand = (s * (47 - 9 * lift), -2 + 40 * lift, 20 + 6 * lift)
        limb((s * 18, 36, 0), elbow, 8, 6.6)
        limb(elbow, hand, 6.6, 5.6)
        e, h = np.array(elbow, float), np.array(hand, float)
        d = unit(h - e)
        m.bar(h - d * 2, h + d * 2.5, 6.5, "steel", 18)
        m.ball(h + d * 9, (5, 7, 5), "white", 9)
        knee = (s * 15, -46 + 5 * lift, 14 + 6 * lift)
        foot = (s * 14, -78 + 2 * lift, -2 - 10 * lift)
        limb((s * 9, -16, 0), knee, 10, 8.2)
        limb(knee, foot, 8.2, 7)
        k = np.array(knee, float)
        m.ball(k + v(0, 0, 3), (8, 8, 7.4), "white", 9)
        m.box(np.array(foot, float) + v(0, -8, 5), (12, 11, 26), "white", 3.5)
    m.bar((9, 8, 11), (18, -24, 17), 1.6, "rubber", 8)
    return m


def things():
    """What stood in the room: (name, shape, where it stood, how much of the air it catches)."""
    rng = np.random.default_rng(3)
    out = []
    put = lambda name, m, at, light=1.0: out.append((name, m, v(*at), light))
    put("suit", suit(), (212, 116, 256), 0.95)
    for k, (at, size, ink) in enumerate(
        [((-150, 26, 210), (56, 52, 70), "blue"), ((-160, 24, 300), (50, 48, 50), "wall"), ((-152, 66, 296), (38, 32, 38), "orange"),
         ((-140, 28, 470), (60, 56, 60), "yellow"), ((-196, 22, 400), (44, 44, 64), "white"), ((228, 80, 440), (34, 30, 40), "orange"),
         ((228, 138, 440), (30, 30, 34), "white")]):
        m = Mesh()
        m.box((0, 0, 0), size, ink, 2.2)
        x, y, z = size
        for s in (-1, 1):
            m.box((0, 0, s * z * 0.3), (x + 1.6, y + 1.6, 3.4), "frame", 0.6)
        m.box((x / 2 + 0.6, y * 0.18, 0), (1.2, y * 0.3, z * 0.26), "white", 0.3)
        m.box((-x / 2 - 0.6, y * 0.18, 0), (1.2, y * 0.3, z * 0.26), "white", 0.3)
        put("crate", m, at)
    for at in ((-40, 46, 430), (60, 46, 470), (-96, 46, 360)):
        m = Mesh()
        m.box((0, 0, 0), (42, 5, 42), "blue", 1.6)
        m.box((0, 27, -20), (40, 34, 4), "blue", 1.6)
        for x in (-17, 17):
            for z in (-17, 17):
                m.bar((x, -2, z), (x * 1.15, -46, z * 1.15), 1.3, "steel", 6)
            m.bar((x, 0, -20), (x, 22, -20), 1.2, "steel", 6)
        put("chair", m, at, 1.2)
    m = Mesh()
    m.box((0, 0, 0), (90, 4, 130), "wood", 1.2)
    for x in (-36, 36):
        for z in (-56, 56):
            m.box((x, -37, z), (5, 72, 5), "frame", 0.8)
    put("table", m, (-20, 76, 390), 0.9)
    for at in ((-220, 0, 120), (120, 47, 300)):
        m = Mesh()
        m.bar((0, 0, 0), (0, 24, 0), 11, "white", 24, 14)
        for k in range(15):
            a, s = k * 2.4, rng.uniform(0.7, 1.2)
            root, tip = v(0, 24, 0), v(np.cos(a) * 26 * s, 24 + 34 * s, np.sin(a) * 26 * s)
            side = v(-np.sin(a), 0, np.cos(a)) * 5 * s
            mid = (root + tip) / 2 + v(0, 8, 0)
            for up in (1, -1):
                m.face([root, mid + side, tip, mid - side], "leaf", (0, up, 0))
        put("plant", m, at, 1.3)
    small = [((-20, 82, 350), "mug"), ((-44, 80, 420), "pad"), ((8, 81, 440), "mug"), ((120, 52, 200), "helmet"), ((120, 54, 236), "bag"), ((-30, 82, 392), "tool"), ((226, 246, 430), "helmet"), ((-150, 58, 214), "tool"), ((-140, 62, 474), "helmet")]
    for at, kind in small:
        m = Mesh()
        if kind == "mug":
            m.bar((0, 0, 0), (0, 10, 0), 4.4, "white", 24)
            m.box((6, 5, 0), (4, 6, 1.4), "white", 0.4)
        elif kind == "pad":
            m.box((0, 0, 0), (18, 1.4, 26), "rubber", 0.4)
        elif kind == "helmet":
            m.ball((0, 14, 0), (15, 16, 15.5), "white", 16)
            m.ball((0, 14, 4.5), (12, 11.5, 12.8), "rubber", 14)
        elif kind == "bag":
            m.box((0, 10, 0), (26, 22, 40), "cloth", 6)
            m.box((0, 10, 0), (27, 23, 4), "rubber", 1)
        else:
            m.box((0, 0, 0), (3, 3, 26), "steel", 0.6)
            m.box((0, 0, 14), (9, 4, 6), "orange", 0.8)
        put(kind, m, at, 1.5)
    return out
