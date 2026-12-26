"""The hallway that crosses the ship: a stretch that repeats, and its end with the sealed door."""

import numpy as np
from parts import FLOOR, TOP, TOP_Y, WAIST, WAIST_Y, Mesh, glow, inward, on, panel, v

BAY = 240.0
PERIOD = 3
HALF = 18.0
# The door stands where his hands expect it. The bulkhead is this thick, and hers begins at `far`.
DOOR, THICK, FAR = 47.0, 34.0, 1320.0
# The window in both doors: half its width, from, to, and its cut corners.
PANE = (92.0, 100.0, 210.0, 18.0)
# The doorway: half its width, its height, its cut corners.
WAY = (190.0, 300.0, 46.0)


def hexagon(k, z, mid=205.0):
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
    """A rib of the hallway, with the red light that runs round it."""
    for side in (-1, 1):
        for wall, s0, s1 in (("low", 0, 1.02), ("high", -0.02, 1.02), ("roof", 0, 1.04)):
            panel(m, wall, side, (z - HALF, z + HALF), (s0, s1), 16, "frame", chamfer=3.5)
            panel(m, wall, side, (z - 11, z + 11), (s0, s1), 5, "dark", lift=16, chamfer=1.5)
            panel(m, wall, side, (z - 4.5, z + 4.5), (s0, s1), 1.0, "dark", lift=21, chamfer=0.4)
        glow(lights["strip"], "high", side, (z - 1.5, z + 1.5), (0.06, 0.99), 22.2, "light")
        glow(lights["strip"], "roof", side, (z - 1.5, z + 1.5), (0.16, 0.9), 22.2, "light")
        for wall, at in (("low", (0.12, 0.4, 0.68, 0.94)), ("high", (0.08, 0.28, 0.48, 0.68, 0.88))):
            for s in at:
                for dz in (-14.5, 14.5):
                    panel(m, wall, side, (z + dz - 0.9, z + dz + 0.9), (s - 0.005, s + 0.005), 0.8, "steel", lift=16, chamfer=0.3)


def side_door(m, lights, side, z, rng):
    """A door to another part of the ship, shut like all the others: an upright frame that stands out of the wall."""
    n = v(-side, 0, 0)
    face = side * 243.0
    at = lambda dz, y, out=0.0: v(face, y, z + dz) + n * out
    plate = lambda pts, out, t, ink, c=0.6: m.slab([at(a, b, out) for a, b in pts], n, t, ink, c)
    box = lambda a0, a1, y0, y1: [(a0, y0), (a1, y0), (a1, y1), (a0, y1)]
    cut = lambda w, h, c: [(-w, 0), (w, 0), (w, h - c), (w - c, h), (-w + c, h), (-w, h - c)]
    # The block of the frame, from the leaning wall to its upright face.
    outer, inner = cut(98, 262, 22), cut(66, 222, 16)
    for i in range(6):
        j = (i + 1) % 6
        if i:
            m.face([at(*outer[i]), at(*outer[j]), at(*inner[j]), at(*inner[i])], "frame", n)
            m.face([at(*inner[i]), at(*inner[j]), at(*inner[j], -16), at(*inner[i], -16)], "dark", v(0, 110 - inner[i][1], -inner[i][0]))
        m.face([at(*outer[i]), at(*outer[j]), at(*outer[j], -80), at(*outer[i], -80)], "frame", v(0, outer[i][1] - 110, outer[i][0] + 1e-3))
    plate(box(-92, -72, 6, 236), 0, 2, "dark")
    plate(box(72, 92, 6, 236), 0, 2, "dark")
    # Two leaves, their seam in steps, each with pressed fields.
    for q in (-1, 1):
        plate([(q * a, b) for a, b in ((0.5, 0), (66, 0), (66, 222), (0.5, 222))], -15, 3, "wall", 0.8)
        for y0, y1 in ((10, 62), (68, 112), (176, 214)):
            plate([(q * a, b) for a, b in ((7, y0), (60, y0), (60, y1), (7, y1))], -12, 1.4, "wall", 1.2)
        plate([(q * a, b) for a, b in ((12, 122), (54, 122), (54, 168), (12, 168))], -12, 1.8, "frame", 1.0)
        plate([(q * a, b) for a, b in ((16, 126), (50, 126), (50, 164), (16, 164))], -10.6, 0.5, "screen", 0.2)
        m.bar(at(q * 5, 84, -8), at(q * 5, 108, -8), 1.1, "steel", 10)
    # The light over it says that it is shut, and so does the small one beside it.
    lights["strip"].face([at(a, b, 1) for a, b in ((-40, 238), (40, 238), (40, 243), (-40, 243))], "light", n)
    plate(box(76, 88, 112, 142), 2, 1.6, "rubber", 0.6)
    lights["strip"].face([at(a, b, 3.9) for a, b in ((79, 131), (85, 131), (85, 137), (79, 137))], "light", n)
    for k in range(4):
        plate(box(78, 86, 115 + k * 3.6, 117.4 + k * 3.6), 3.6, 0.5, "steel", 0.15)


def bay(m, lights, z, kind, rng, deck, open_end=False):
    """One bay from z - BAY to z, between two ribs."""
    a, b = z - BAY + HALF, z - (0 if open_end else HALF)
    mid = (a + b) / 2
    # The floor: plates in four rows, and a grating that runs along each side.
    for side in (-1, 1):
        for s0, s1 in ((0.003, 0.3), (0.306, 0.62)):
            for z0, z1 in ((z - BAY + 0.4, z - BAY / 2 - 0.4), (z - BAY / 2 + 0.4, z - 0.4)):
                panel(deck, "ground", side, (z0, z1), (s0, s1), 3, "floor", lift=-3, chamfer=0.3)
        panel(m, "ground", side, (z - BAY, z), (0.62, 1.02), 3, "dark", lift=-9)
        for k in range(24):
            q = z - BAY + 5 + k * 10
            panel(m, "ground", side, (q - 1, q + 1), (0.64, 0.76), 4, "steel", lift=-4.5, chamfer=0.2)
        for s in (0.635, 0.765):
            panel(m, "ground", side, (z - BAY, z), (s - 0.006, s + 0.006), 5, "frame", lift=-5, chamfer=0.4)
        panel(deck, "ground", side, (z - BAY + 0.4, z - 0.4), (0.775, 1.0), 3, "floor", lift=-3, chamfer=0.3)
        glow(lights["strip"], "ground", side, (z - BAY + 6, z - 6), (0.7, 0.708), -4, "light")
    for side in (-1, 1):
        for wall in ("low", "high", "roof"):
            panel(m, wall, side, (a, b), (0, 1), 1, "dark", lift=-3)
        door_here = not open_end and (kind, side) in ((1, 1), (2, -1), (0, 1))
        gap = (mid - 98, mid + 98) if door_here else None
        if door_here:
            side_door(m, lights, side, mid, rng)
        free = lambda z0, z1: not gap or z1 < gap[0] or z0 > gap[1]
        # Below: a kick plate, panels of unlike width, vents, a rail for the hand.
        if not gap:
            panel(m, "low", side, (a + 1, b - 1), (0.02, 0.13), 5, "dark", chamfer=1.5)
            cuts = np.cumsum([0, *(rng.dirichlet((6, 9, 5)) * (b - a - 2))]) + a + 1
            for i in range(3):
                z0, z1 = cuts[i] + 0.5, cuts[i + 1] - 0.5
                panel(m, "low", side, (z0, z1), (0.15, 0.56), 3.5, "wall", cut=3.5, chamfer=1.2)
                panel(m, "low", side, (z0, z1), (0.575, 0.78), 3.5, "pale" if i == 1 else "wall", cut=2.5, chamfer=1.2)
                for q in (z0 + 5, z1 - 5):
                    for s in (0.19, 0.52, 0.61, 0.745):
                        panel(m, "low", side, (q - 0.8, q + 0.8), (s - 0.005, s + 0.005), 0.5, "steel", lift=3.5, chamfer=0.2)
                if i == kind % 3 and z1 - z0 > 40:
                    panel(m, "low", side, (z0 + 10, z1 - 10), (0.24, 0.47), 0.6, "dark", lift=3.5, cut=2)
                    for k in range(10):
                        s = 0.255 + k * 0.0215
                        panel(m, "low", side, (z0 + 12, z1 - 12), (s, s + 0.011), 1.8, "frame", lift=4, chamfer=0.6)
                elif z1 - z0 > 50:
                    panel(m, "low", side, (z0 + 9, z0 + 27), (0.62, 0.72), 1.6, "rubber", lift=3.5, chamfer=0.6)
                    panel(m, "low", side, (z0 + 30, z0 + 44), (0.64, 0.7), 0.7, "orange", lift=3.5, chamfer=0.2)
            panel(m, "low", side, (a, b), (0.8, 0.985), 7, "frame", chamfer=2)
            n = inward("low", side)
            rail = lambda q: on("low", side, 0.66, q) + n * 12
            m.bar(rail(a + 6), rail(b - 6), 1.9, "steel", 14)
            for q in (a + 14, mid, b - 14):
                m.bar(rail(q), rail(q) - n * 9, 0.9, "steel", 8)
                panel(m, "low", side, (q - 3, q + 3), (0.63, 0.69), 1, "steel", lift=3.5, chamfer=0.4)
        # Above: a dark band with screens, then two rows of lockers or plates, then a run of pipes.
        if not gap:
            if (kind + (side > 0)) % 2 == 0:
                panel(m, "high", side, (a + 4, b - 4), (0.03, 0.36), 4, "dark", cut=5, chamfer=1.5)
                w = (b - a - 22) / 3
                for k in range(3):
                    z0 = a + 11 + k * w
                    panel(m, "high", side, (z0 + 1, z0 + w - 1), (0.07, 0.32), 2.4, "frame", lift=4, cut=3, chamfer=1)
                    glow(lights["screen"], "high", side, (z0 + 4, z0 + w - 4), (0.095, 0.295), 6.6, "light")
            else:
                w = (b - a - 2) / 3
                for k in range(3):
                    z0, z1 = a + 1 + k * w + 0.5, a + 1 + (k + 1) * w - 0.5
                    panel(m, "high", side, (z0, z1), (0.02, 0.36), 4.5, "wall", cut=4, chamfer=1.4)
                    panel(m, "high", side, (z0 + 6, z1 - 6), (0.05, 0.33), 1.2, "wall", lift=4.5, cut=5, chamfer=1)
                    n2 = inward("high", side)
                    grip = lambda s: on("high", side, s, z0 + 12) + n2 * 9.5
                    m.bar(grip(0.13), grip(0.24), 1.0, "steel", 10)
                    for s in (0.135, 0.235):
                        m.bar(grip(s), grip(s) - n2 * 4.5, 0.7, "steel", 8)
        top = 0.39 if not gap else 0.44
        cuts = np.cumsum([0, *(rng.dirichlet((7, 5, 8, 6)) * (b - a - 2))]) + a + 1
        for i in range(4):
            z0, z1 = cuts[i] + 0.5, cuts[i + 1] - 0.5
            lo = rng.uniform(0.54, 0.62)
            panel(m, "high", side, (z0, z1), (top, lo - 0.004), 4, rng.choice(["wall", "wall", "pale"]), cut=3.5, chamfer=1.2)
            panel(m, "high", side, (z0, z1), (lo + 0.004, 0.76), 3, "wall", cut=3.5, chamfer=1.2)
        for s, r, ink in ((0.81, 4.4, "steel"), (0.87, 2.4, "rubber"), (0.91, 2.4, "rubber"), (0.955, 3.2, "wall")):
            n3 = inward("high", side)
            m.bar(on("high", side, s, a - 8) + n3 * 8, on("high", side, s, b + 8) + n3 * 8, r, ink, 14)
        for q in (a + 26, mid + 8, b - 30):
            panel(m, "high", side, (q - 2.5, q + 2.5), (0.785, 0.985), 13, "frame", chamfer=1.5)
        # The roof: a wide duct, trays with cables, and the lamps between.
        panel(m, "roof", side, (a + 1, b - 1), (0, 0.24), 4, "wall", chamfer=1.2)
        panel(m, "roof", side, (a - 6, b + 6), (0.4, 0.68), 24, "frame", chamfer=6)
        for q in (a + 40, b - 52):
            panel(m, "roof", side, (q, q + 6), (0.38, 0.7), 26, "dark", chamfer=6)
        for k in range(7):
            s = 0.76 + 0.027 * k
            r = 1.0 + 0.8 * rng.random()
            wave = rng.uniform(-3, 3)
            m.bar(on("roof", side, s, a - 8) + v(wave, -9, 0), on("roof", side, s, mid) + v(-wave, -12, 0), r, "rubber", 8)
            m.bar(on("roof", side, s, mid) + v(-wave, -12, 0), on("roof", side, s, b + 8) + v(wave, -9, 0), r, "rubber", 8)
        for q in (a + 30, mid, b - 30):
            panel(m, "roof", side, (q - 2, q + 2), (0.73, 0.98), 5, "frame", lift=12, chamfer=0.8)
        if kind != 1:
            glow(lights["lamp"], "roof", side, (a + 30, b - 30), (0.02, 0.13), 4.6, "light")
    if kind == 1 and not open_end:
        # A turning alarm lamp under the roof.
        lights["beacon"].ball((0, TOP_Y - 18, mid), (8, 10, 8), "light", 8)
        m.bar((0, TOP_Y, mid), (0, TOP_Y - 10, mid), 12, "rubber", 18)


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
    front = face - way * 3.4
    rear = back + way * 1.2
    ring(m, at(line, front), at(hole, front), n, "wall")
    ring(m, at(line, rear), at(hole, rear), -n, "wall")
    for i in range(8):
        j = (i + 1) % 8
        m.face([at(hole, front)[i], at(hole, front)[j], at(hole, rear)[j], at(hole, rear)[i]], "dark", v(0, (p0 + p1) / 2, 0) - hole[i])
        m.face([at(line, front)[i], at(line, front)[j], at(line, rear)[j], at(line, rear)[i]], "frame", line[i] - v(0, 113, 0))
    for z, way2 in ((front, way), (rear, -way)):
        q = v(0, 0, way2)
        plate = lambda pts, t, ink, ch=0.8, lift=0.0: m.slab([v(x, y, z) + q * lift for x, y in pts], q, t, ink, ch)
        big = octagon(pw + 11, p0 - 11, p1 + 11, pc + 4, z)
        slim = octagon(pw + 3, p0 - 3, p1 + 3, pc + 1, z)
        for i in range(8):
            j = (i + 1) % 8
            m.slab([big[i], big[j], at(hole, z)[j], at(hole, z)[i]], q, 2.2, "frame", 0.9)
            m.slab([p + q * 2.2 for p in (slim[i], slim[j], at(hole, z)[j], at(hole, z)[i])], q, 0.9, "rubber", 0.4)
            for t in (0.12, 0.5, 0.88):
                p = (big[i] * (1 - t) + big[j] * t) * 0.62 + (at(hole, z)[i] * (1 - t) + at(hole, z)[j] * t) * 0.38
                m.bar(p + q * 2.2, p + q * 2.9, 1.1, "steel", 10)
        for s in (-1, 1):
            # Heavy fields beside the window, and the arms that lock the slab.
            plate([(s * x, y) for x, y in ((106, 118), (182, 118), (182, 226), (106, 226))], 1.6, "wall", 1.2)
            plate([(s * x, y) for x, y in ((112, 126), (176, 126), (176, 160), (112, 160))], 1.0, "frame", 0.9, 1.6)
            for y in (134, 143, 152):
                m.bar(v(s * 116, y, z) + q * 2, v(s * 172, y, z) + q * 2, 1.7, "steel", 12)
            plate([(s * x, y) for x, y in ((116, 170), (172, 170), (172, 218), (116, 218))], 0.9, "wall", 0.8, 1.6)
            plate([(s * x, y) for x, y in ((3, 30), (92, 30), (92, 82), (3, 82))], 1.7, "wall", 1.2)
            plate([(s * x, y) for x, y in ((98, 30), (182, 30), (182, 110), (98, 110))], 1.7, "wall", 1.2)
            plate([(s * x, y) for x, y in ((106, 40), (174, 40), (174, 100), (106, 100))], 1.0, "wall", 0.9, 1.7)
            plate([(s * x, y) for x, y in ((3, 236), (100, 236), (100, 290), (3, 290))], 1.7, "wall", 1.2)
            for x, y in ((112, 46), (168, 46), (112, 94), (168, 94), (10, 243), (93, 243), (10, 283), (93, 283), (10, 37), (86, 37), (10, 75), (86, 75)):
                m.bar(v(s * x, y, z) + q * 1.6, v(s * x, y, z) + q * 3.0, 1.2, "steel", 8)
        plate(((-186, 6), (186, 6), (186, 22), (-186, 22)), 1.6, "rubber", 0.6)
        # A thin, worn warning line at its foot, not the whole door.
        for k in range(-26, 26):
            x = k * 7.0
            m.slab([v(x + a, y, z) + q * 1.6 for a, y in ((0, 11), (3.5, 11), (7, 17), (3.5, 17))], q, 0.15, "yellow", 0.05)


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
        for y in (46, 136, 226):
            m.slab([v(side * x, y + dy, z) for x, dy in ((192, -13), (214, -13), (214, 13), (192, 13))], n, 9, "frame", 1.5)
            m.slab([v(side * x, y + dy, z) + n * 9 for x, dy in ((196, -8), (210, -8), (210, 8), (196, 8))], n, 1.4, "steel", 0.5)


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


