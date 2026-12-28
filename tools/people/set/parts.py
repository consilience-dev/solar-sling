"""The pieces the set is made of: flat plates with a chamfer, bars, and cloths of small faces. Centimetres, y is up."""

import numpy as np

# name: colour (as light, 0 to 1), roughness, metal
PAINTS = {
    "wall": ((0.20, 0.23, 0.27), 0.40, 0.35),
    "pale": ((0.42, 0.45, 0.48), 0.42, 0.20),
    "dark": ((0.026, 0.029, 0.035), 0.46, 0.35),
    "frame": ((0.085, 0.098, 0.118), 0.33, 0.70),
    "floor": ((0.035, 0.040, 0.048), 0.26, 0.40),
    "steel": ((0.40, 0.43, 0.46), 0.28, 0.90),
    "rubber": ((0.010, 0.011, 0.013), 0.65, 0.00),
    "orange": ((0.50, 0.115, 0.018), 0.45, 0.10),
    "yellow": ((0.46, 0.27, 0.030), 0.45, 0.10),
    "white": ((0.62, 0.64, 0.66), 0.50, 0.00),
    "cloth": ((0.46, 0.135, 0.030), 0.85, 0.00),
    "leaf": ((0.028, 0.058, 0.018), 0.55, 0.00),
    "wood": ((0.23, 0.12, 0.055), 0.60, 0.00),
    "blue": ((0.040, 0.075, 0.115), 0.50, 0.10),
    "torn": ((0.105, 0.10, 0.098), 0.36, 0.85),
    "burnt": ((0.012, 0.010, 0.010), 0.80, 0.10),
    "hull": ((0.27, 0.29, 0.32), 0.42, 0.55),
    "foil": ((0.55, 0.36, 0.12), 0.30, 0.90),
    "lagging": ((0.36, 0.34, 0.30), 0.90, 0.00),
    "paper": ((0.62, 0.60, 0.55), 0.85, 0.00),
    "linen": ((0.40, 0.42, 0.44), 0.95, 0.00),
    "navy": ((0.030, 0.045, 0.085), 0.95, 0.00),
    "soil": ((0.045, 0.028, 0.018), 0.95, 0.00),
    "leather": ((0.10, 0.050, 0.026), 0.50, 0.00),
    "screen": ((0.008, 0.010, 0.014), 0.12, 0.00),
    # What the laser melted: it glows as long as it is hot. Below 0 the last number marks a light.
    "molten": ((1.0, 0.45, 0.16), 0.50, -1.0),
    # A lamp or a lit window among the floors.
    "lit": ((0.95, 0.80, 0.58), 0.50, -0.5),
}


def v(*a):
    return np.array(a, float)


def unit(a):
    return a / max(1e-9, np.linalg.norm(a))


class Mesh:
    """Polygons with a paint each."""

    def __init__(self):
        self.points, self.faces, self.paints = [], [], []

    def face(self, pts, paint, towards=None):
        pts = [np.asarray(p, float) for p in pts]
        if towards is not None:
            n = sum(np.cross(pts[i] - pts[0], pts[i + 1] - pts[0]) for i in range(1, len(pts) - 1))
            if np.dot(n, towards) < 0:
                pts = pts[::-1]
        at = len(self.points)
        self.points += pts
        self.faces.append(list(range(at, at + len(pts))))
        self.paints.append(paint)

    def add(self, other, turn=None, move=(0, 0, 0)):
        at = len(self.points)
        turn = np.eye(3) if turn is None else turn
        self.points += [turn @ p + np.asarray(move) for p in other.points]
        self.faces += [[i + at for i in f] for f in other.faces]
        self.paints += other.paints

    def slab(self, line, n, thick, paint, chamfer=0.5, back=False):
        """A plate on the convex outline `line`, raised along `n`."""
        line = [np.asarray(p, float) for p in line]
        n = unit(np.asarray(n, float))
        mid = sum(line) / len(line)
        size = min(np.linalg.norm(p - mid) for p in line)
        c = min(chamfer, thick * 0.8, size * 0.45)
        count = len(line)
        inner = []
        for i, p in enumerate(line):
            a, b = unit(line[i - 1] - p), unit(line[(i + 1) % count] - p)
            half = np.sqrt(max(1e-4, (1 - np.dot(a, b)) / 2))
            inner.append(p + unit(a + b) * min(c / half, size * 0.6))
        low = line
        high = [p + n * (thick - c) for p in line]
        top = [p + n * thick for p in inner]
        for i in range(count):
            j = (i + 1) % count
            out = (line[i] + line[j]) / 2 - mid
            self.face([low[i], low[j], high[j], high[i]], paint, out)
            self.face([high[i], high[j], top[j], top[i]], paint, out + n)
        self.face(top, paint, n)
        if back:
            self.face(low, paint, -n)

    def box(self, at, size, paint, chamfer=0.5, turn=None):
        x, y, z = (np.asarray(size, float) / 2)
        m = Mesh()
        m.slab([(-x, -y, -z), (x, -y, -z), (x, -y, z), (-x, -y, z)], (0, 1, 0), 2 * y, paint, chamfer, True)
        self.add(m, turn, at)

    def bar(self, a, b, r, paint, sides=10, r2=None):
        a, b = np.asarray(a, float), np.asarray(b, float)
        d = unit(b - a)
        s = unit(np.cross(d, (0, 1, 0) if abs(d[1]) < 0.9 else (1, 0, 0)))
        t = np.cross(d, s)
        r2 = r if r2 is None else r2
        ring = lambda p, q: [p + (s * np.cos(k) + t * np.sin(k)) * q for k in np.linspace(0, 2 * np.pi, sides, False)]
        lo, hi = ring(a, r), ring(b, r2)
        for i in range(sides):
            j = (i + 1) % sides
            self.face([lo[i], lo[j], hi[j], hi[i]], paint, (lo[i] + lo[j]) / 2 - a)
        self.face(lo, paint, -d)
        self.face(hi, paint, d)

    def ball(self, at, r, paint, rows=8):
        at = np.asarray(at, float)
        r = np.asarray(r, float) * np.ones(3)
        p = lambda i, j: at + r * (
            np.sin(np.pi * i / rows) * np.cos(np.pi * j / rows),
            np.cos(np.pi * i / rows),
            np.sin(np.pi * i / rows) * np.sin(np.pi * j / rows),
        )
        for i in range(rows):
            for j in range(rows * 2):
                q = [p(i, j), p(i, j + 1), p(i + 1, j + 1), p(i + 1, j)]
                if i == 0:
                    q = q[1:]
                if i == rows - 1:
                    q = q[:3]
                self.face(q, paint, sum(q) / len(q) - at)


def turn(axis, angle):
    a = unit(np.asarray(axis, float))
    k = np.array([[0, -a[2], a[1]], [a[2], 0, -a[0]], [-a[1], a[0], 0]])
    return np.eye(3) + np.sin(angle) * k + (1 - np.cos(angle)) * (k @ k)


# The hallway's cross-section: six-sided.
FLOOR, WAIST, WAIST_Y, TOP, TOP_Y = 235.0, 292.0, 150.0, 200.0, 410.0


def on(wall, side, s, z):
    """A point on a wall. `s` runs up it from 0 to 1; across, for roof and ground, from the middle out."""
    if wall == "low":
        return v(side * (FLOOR + (WAIST - FLOOR) * s), WAIST_Y * s, z)
    if wall == "high":
        return v(side * (WAIST + (TOP - WAIST) * s), WAIST_Y + (TOP_Y - WAIST_Y) * s, z)
    return v(side * s * (TOP if wall == "roof" else FLOOR), TOP_Y if wall == "roof" else 0, z)


def inward(wall, side):
    if wall == "roof":
        return v(0, -1, 0)
    if wall == "ground":
        return v(0, 1, 0)
    up = on(wall, side, 1, 0) - on(wall, side, 0, 0)
    return unit(v(-side * up[1], side * up[0], 0))


def panel(m, wall, side, z, s, thick, paint, cut=0.0, lift=0.0, chamfer=0.5):
    """A thin plate on a wall of the hallway, its corners cut by `cut`."""
    (z0, z1), (s0, s1) = z, s
    n = inward(wall, side)
    high = np.linalg.norm(on(wall, side, 1, 0) - on(wall, side, 0, 0))
    q = cut / high
    if cut:
        line = [(z0 + cut, s0), (z1 - cut, s0), (z1, s0 + q), (z1, s1 - q)]
        line += [(z1 - cut, s1), (z0 + cut, s1), (z0, s1 - q), (z0, s0 + q)]
    else:
        line = [(z0, s0), (z1, s0), (z1, s1), (z0, s1)]
    m.slab([on(wall, side, b, a) + n * lift for a, b in line], n, thick, paint, chamfer)


def glow(m, wall, side, z, s, lift, paint):
    """A flat light on a wall."""
    n = inward(wall, side)
    (z0, z1), (s0, s1) = z, s
    m.face([on(wall, side, b, a) + n * lift for a, b in ((z0, s0), (z1, s0), (z1, s1), (z0, s1))], paint, n)
