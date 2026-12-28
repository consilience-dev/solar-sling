"""The Main Hall as it is before the laser: five storeys of galleries on both sides, the bridge between the two doors, trees below."""

import numpy as np
from forms import fine, girder, lathe, sheet, soft, tube
from parts import Mesh, unit, v
from shapes import DOOR, FAR, THICK, WAY, octagon, ring_uneven, way_through

TUNING = {
    "pitch": 430.0,
    # Storeys under the bridge's own, and over it. The roof lies on the last.
    "floors": (-2, 3),
    # One shop front or wall panel, and how many stand left (seen from his door) and right of the door's own wall.
    "module": 340.0,
    "bays": (9, 8),
    "gallery": 190.0,
    "deep": 300.0,
    # The strip of glass along the middle of the roof: half its width.
    "skylight": 190.0,
    "bridge": 300.0,
    # Bridges on other floors: floor, middle, half their width. They stand where wreck.py has their torn ends.
    "others": ((1, -1400.0, 110.0), (-1, 1150.0, 110.0), (2, 1700.0, 110.0), (-1, -3000.0, 110.0), (1, 2900.0, 110.0)),
    # So close to the bridge everything is cut finely for the light (cm), and how finely: near, middle, far.
    "near": 900.0,
    "steps": (34, 62, 130),
}
A, B = DOOR + THICK, FAR
MID = (A + B) / 2
PITCH, MODULE = TUNING["pitch"], TUNING["module"]
FRONT = 330.0
X0, X1 = -FRONT - TUNING["bays"][0] * MODULE, FRONT + TUNING["bays"][1] * MODULE
BASE, ROOF = TUNING["floors"][0] * PITCH, TUNING["floors"][1] * PITCH - 20
INKS = ("navy", "leather", "orange", "blue", "paper", "white", "wood", "yellow")


def blade(m, root, way, up, long, wide, rng, nu=2, nv=6):
    """One leaf that arches over."""
    way, up = unit(np.asarray(way, float)), unit(np.asarray(up, float))
    side = unit(np.cross(way, up))
    droop = rng.uniform(0.6, 1.3)
    at = lambda a, b: (
        root
        + way * long * (b - 0.12 * b * b)
        + up * long * (0.85 * b - droop * b * b * 0.75)
        + side * (a - 0.5) * 2 * wide * np.sin(np.pi * min(1, b * 0.94 + 0.05) ** 0.72) ** 0.9
        + up * abs(a - 0.5) * wide * 0.7
    )
    sheet(m, at, nu, nv, "leaf")


def bush(m, at, size, rng, leaves=16):
    for k in range(leaves):
        a = k * 2.4 + rng.uniform(-0.3, 0.3)
        lift = rng.uniform(0.5, 1.6)
        blade(m, v(*at) + v(np.cos(a), 0, np.sin(a)) * size * 0.06, (np.cos(a), 0.1, np.sin(a)), (0, lift, 0), size * rng.uniform(0.6, 1.1), size * 0.12, rng)


def tree(m, at, high, rng):
    """A slim trunk that forks, with a wide crown of long leaves."""
    at = v(*at)
    lean = v(rng.uniform(-0.1, 0.1), 1, rng.uniform(-0.1, 0.1))
    top = at + lean * high
    tube(m, [at, at + lean * high * 0.4 + v(4, 0, -3), at + lean * high * 0.75, top], [13, 10, 8, 5], "wood", 9)
    for _ in range(9):
        a = rng.uniform(0, 6.28)
        d = v(np.cos(a), rng.uniform(0.5, 1.4), np.sin(a))
        p = at + lean * high * rng.uniform(0.55, 0.95)
        q = p + unit(d) * high * rng.uniform(0.25, 0.42)
        tube(m, [p, (p + q) / 2 + v(0, 8, 0), q], [5, 3.6, 2], "wood", 6)
        for _ in range(15):
            b = rng.uniform(0, 6.28)
            s = p + (q - p) * rng.uniform(0.45, 1.05)
            blade(m, s, (np.cos(b), rng.uniform(-0.2, 0.5), np.sin(b)), (0, 1, 0), high * rng.uniform(0.13, 0.22), high * 0.034, rng)
    lathe(m, [(0, 0), (92, 0), (98, 4), (98, 52), (90, 56), (84, 52), (84, 44), (0, 44)], "pale", at, 36)
    lathe(m, [(84, 45), (0, 47)], "soil", at, 30)
    for _ in range(3):
        a = rng.uniform(0, 6.28)
        bush(m, at + v(np.cos(a) * 52, 44, np.sin(a) * 52), 62, rng, 13)


class Hall:
    def __init__(self, rng):
        self.rng = rng
        self.m = Mesh()
        # Roof and bridge; the rooms; the alarm.
        self.cool, self.warm, self.red = Mesh(), Mesh(), Mesh()

    def box(self, x0, x1, y0, y1, z0, z1, ink, chamfer=1.0, m=None):
        (m or self.m).box(((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), (abs(x1 - x0), abs(y1 - y0), abs(z1 - z0)), ink, chamfer)

    def rail(self, a, b, posts, light=True):
        """A railing from a to b (on the floor): posts, a wide top rail, three wires, and a line of light under the rail."""
        a, b = np.asarray(a, float), np.asarray(b, float)
        d = unit(b - a)
        s = np.cross(d, (0, 1, 0))
        up = lambda h: v(0, h, 0)
        turn = np.stack([s, v(0, 1, 0), d], 1)
        self.m.box((a + b) / 2 + up(103), (11, 5, np.linalg.norm(b - a)), "steel", 1.6, turn)
        for h in (26, 50, 74):
            self.m.bar(a + up(h), b + up(h), 0.9, "steel", 6)
        n = max(1, round(np.linalg.norm(b - a) / posts))
        for k in range(n + 1):
            p = a + (b - a) * k / n
            self.m.box(p + up(51), (9, 102, 3), "frame", 0.8, turn)
        if light:
            for q in (-1, 1):
                e = s * q * 3
                self.cool.face([a + up(100.2) + e + s, b + up(100.2) + e + s, b + up(100.2) + e - s, a + up(100.2) + e - s], "light", (0, -1, 0))

    def bridge(self, k, x, half, main):
        """A way across: plates, a light along both edges, its railings, and the arches that carry it."""
        m, y = self.m, k * PITCH
        rows = [(-half, -104), (-103, 103), (104, half)] if main else [(-half, half)]
        n = 8 if main else 6
        a, b = (A, B) if main else (A + TUNING["gallery"], B - TUNING["gallery"])
        long = (b - a) / n
        for q in range(n):
            z0, z1 = a + q * long, a + (q + 1) * long
            for i, (p0, p1) in enumerate(rows):
                m.slab([v(x + p, y - 7, z) for p, z in ((p0, z0 + 0.5), (p1, z0 + 0.5), (p1, z1 - 0.5), (p0, z1 - 0.5))], (0, 1, 0), 7, "pale" if main and i == 1 else "floor", 0.6)
        for s in (-1, 1):
            # A clean pale edge with a line of light in it, so that the bridge is drawn from every side.
            self.box(x + s * half, x + s * (half + 16), y - 46, y + 3, a, b, "pale", 2.5)
            e = x + s * (half + 16.4)
            self.cool.face([v(e, y - 26, a + 4), v(e, y - 26, b - 4), v(e, y - 20, b - 4), v(e, y - 20, a + 4)], "light", (s, 0, 0))
            c = x + s * (half - 12)
            self.cool.face([v(c - 2, y + 0.5, a + 8), v(c + 2, y + 0.5, a + 8), v(c + 2, y + 0.5, b - 8), v(c - 2, y + 0.5, b - 8)], "light", (0, 1, 0))
            side = x + s * (half + 5)
            ends = (a, b) if not main else (a + TUNING["gallery"], b - TUNING["gallery"])
            self.rail((side, y + 2, ends[0]), (side, y + 2, ends[1]), 108)
            # The arch under it, with posts up to the deck.
            low = 230 if main else 120
            arch = lambda t: v(x + s * (half - 24), y - 62 - low * (2 * t - 1) ** 2, A + (B - A) * t)
            girder(m, [arch(t) for t in np.linspace(0, 1, 25)], 42 if main else 26, 20, "frame")
            for t in np.linspace(0.06, 0.94, 12):
                p = arch(t)
                if p[1] < y - 78:
                    m.bar(p, v(p[0], y - 8, p[2]), 3.4, "steel", 10)
        self.box(x - half, x + half, y - 34, y - 8, a, b, "frame", 1)
        for q in np.arange(a + 60, b, 120):
            self.box(x - half + 10, x + half - 10, y - 50, y - 34, q - 6, q + 6, "frame", 1)

    def side(self, way):
        """One side of the hall: `way` 1 is his, -1 hers."""
        z = A if way > 0 else B
        lo, hi = TUNING["floors"]
        for k in range(lo, hi):
            y = k * PITCH
            if k > lo:
                self.gallery(k, z, way)
            for q in range(sum(TUNING["bays"]) + 2):
                # The two in the middle are the wall round the door, on that floor.
                left = TUNING["bays"][0]
                if q < left:
                    x = X0 + q * MODULE
                elif q < left + 2:
                    if k == 0:
                        continue
                    x = -FRONT + (q - left) * FRONT
                else:
                    x = FRONT + (q - left - 2) * MODULE
                self.module(x, x + (FRONT if left <= q < left + 2 else MODULE), y, z, way, k)
        self.front(z, way)

    def gallery(self, k, z, way):
        m, y, g = self.m, k * PITCH, TUNING["gallery"]
        at = lambda o: z + way * o
        spans = [(X0, X1)] if k else [(X0, -TUNING["bridge"] - 16), (TUNING["bridge"] + 16, X1)]
        for a, b in spans:
            n = max(1, round((b - a) / MODULE))
            for q in range(n):
                p0, p1 = a + (b - a) * q / n, a + (b - a) * (q + 1) / n
                self.box(p0 + 0.6, p1 - 0.6, y - 7, y, at(0), at(g), "floor", 0.8)
                self.box(p0, p1, y - 40, y - 7, at(0), at(g - 10), "wall", 1)
                self.box(p0 + 0.6, p1 - 0.6, y - 44, y + 4, at(g - 10), at(g + 8), "pale", 3)
                # Two lamps let into its underside, a line of light under its lip, and a rib.
                for c in (0.27, 0.73):
                    p = p0 + (p1 - p0) * c
                    self.cool.face([v(p + s, y - 40.6, at(o)) for s, o in ((-44, 80), (44, 80), (44, 96), (-44, 96))], "light", (0, -1, 0))
                self.warm.face([v(p, y - 44.6, at(o)) for p, o in ((p0, g - 6), (p1, g - 6), (p1, g - 1), (p0, g - 1))], "light", (0, -1, 0))
                m.slab([v(p0 - 8, h, at(o)) for h, o in ((y - 40, 0), (y - 40, g - 14), (y - 58, g - 20), (y - 118, 0))], (1, 0, 0), 16, "frame", 1.5, True)
        edge = at(g + 1)
        gaps = [(x - w, x + w) for f, x, w in TUNING["others"] if f == k]
        for a, b in spans:
            cuts = sorted([a, b, *[p for gap in gaps for p in gap if a < p < b]])
            for p, q in zip(cuts, cuts[1:]):
                if any(abs((p + q) / 2 - (g0 + g1) / 2) < 5 for g0, g1 in gaps):
                    continue
                self.rail((p, y + 2, edge), (q, y + 2, edge), 113)
        # Long boxes with green along the railing.
        rng = self.rng
        x = X0 + 140
        while x < X1 - 260:
            long = rng.uniform(150, 230)
            clear = (k == 0 and abs(x + long / 2) < TUNING["bridge"] + 170) or any(g0 - long < x < g1 for g0, g1 in gaps)
            if not clear and rng.random() < 0.72:
                self.planter(x, x + long, y, at(g - 52), at(g - 16), 46)
            x += long + rng.uniform(140, 420)

    def planter(self, x0, x1, y, z0, z1, high):
        z0, z1 = min(z0, z1), max(z0, z1)
        self.box(x0, x1, y, y + high, z0, z1, "pale", 3)
        self.box(x0 + 5, x1 - 5, y + high - 2, y + high + 0.8, z0 + 5, z1 - 5, "soil", 0.3)
        near = abs((x0 + x1) / 2) < TUNING["near"]
        long = max(x1 - x0, z1 - z0)
        for q in np.arange(26, long - 12, 34 if near else 52):
            p = (x0 + q, (z0 + z1) / 2) if x1 - x0 > z1 - z0 else ((x0 + x1) / 2, z0 + q)
            bush(self.m, (p[0], y + high, p[1]), self.rng.uniform(48, 82), self.rng, 15 if near else 8)

    def module(self, x0, x1, y, z, way, k):
        """One front: a lit room behind tall glass, a wall with leaves, or a door."""
        rng, m = self.rng, self.m
        at = lambda o: z + way * o
        n = v(0, 0, way)
        top = y + PITCH - 40
        kind = rng.choice(["room", "wall", "door", "green"], p=[0.56, 0.2, 0.12, 0.12])
        # Posts, the band over the front with its line of light, and a kick plate.
        self.box(x0 - 11, x0 + 11, y, top, at(0), at(17), "frame", 2.5)
        self.box(x0 + 11, x1 - 11, y + 296, top, at(-10), at(9), "wall", 2)
        self.box(x0 + 16, x1 - 16, y + 304, top - 16, at(9), at(12), rng.choice(["pale", "wall", "blue"]), 1.5)
        self.box(x0 + 11, x1 - 11, y, y + 13, at(-8), at(6), "dark", 1)
        w = x1 - x0
        if kind == "room":
            deep = TUNING["deep"]
            tone = rng.choice(["wood", "pale", "wall", "lagging", "blue"])
            m.face([v(x0, y, at(-deep)), v(x1, y, at(-deep)), v(x1, top, at(-deep)), v(x0, top, at(-deep))], tone, n)
            for x, s in ((x0 + 3, 1), (x1 - 3, -1)):
                m.face([v(x, y, at(-deep)), v(x, y, at(0)), v(x, top, at(0)), v(x, top, at(-deep))], tone, (s, 0, 0))
            m.face([v(x0, y + 0.4, at(-deep)), v(x1, y + 0.4, at(-deep)), v(x1, y + 0.4, at(0)), v(x0, y + 0.4, at(0))], "wood" if tone != "wood" else "floor", (0, 1, 0))
            m.face([v(x0, y + 300, at(-deep)), v(x1, y + 300, at(-deep)), v(x1, y + 300, at(0)), v(x0, y + 300, at(0))], "pale", (0, -1, 0))
            for o in (-deep * 0.32, -deep * 0.74):
                self.warm.face([v(x, y + 299, at(o + q)) for x, q in ((x0 + 40, -9), (x1 - 40, -9), (x1 - 40, 9), (x0 + 40, 9))], "light", (0, -1, 0))
            # Slim bars that divide the glass.
            for q in (1 / 3, 2 / 3):
                self.box(x0 + w * q - 2.5, x0 + w * q + 2.5, y + 13, y + 296, at(-3), at(4), "frame", 0.8)
            self.furnish(x0, x1, y, at, deep, tone)
        else:
            self.box(x0 + 11, x1 - 11, y + 13, y + 296, at(-12), at(-1), "wall", 1)
            if kind == "wall":
                for q in range(4):
                    a = x0 + 16 + q * (w - 32) / 4
                    self.box(a + 1, a + (w - 32) / 4 - 1, y + 18, y + 176, at(-1), at(3), "pale", 1.6)
                    self.box(a + 1, a + (w - 32) / 4 - 1, y + 180, y + 291, at(-1), at(3), rng.choice(["wall", "pale", "wood"]), 1.6)
                self.warm.face([v(x, y + h, at(3.6)) for x, h in ((x0 + 24, 176.5), (x1 - 24, 176.5), (x1 - 24, 179.5), (x0 + 24, 179.5))], "light", n)
            elif kind == "door":
                c = (x0 + x1) / 2
                for s in (-1, 1):
                    self.box(c + s * 74, c + s * 92, y, y + 252, at(-1), at(12), "frame", 2)
                    self.box(c + s * 0.6, c + s * 73, y + 2, y + 236, at(-1), at(4), "blue", 2)
                    self.box(c + s * 12, c + s * 60, y + 112, y + 214, at(4), at(5.6), "screen", 0.6)
                    self.box(c + s * 100, x0 + 14 if s < 0 else x1 - 14, y + 18, y + 291, at(-1), at(3), "pale", 1.6)
                    self.warm.face([v(c + s * q, y + h, at(12.6)) for q, h in ((81, 8), (85, 8), (85, 246), (81, 246))], "light", n)
                self.box(c - 92, c + 92, y + 237, y + 256, at(-1), at(12), "frame", 2)
            else:
                # A wall that is grown over.
                self.box(x0 + 22, x1 - 22, y + 24, y + 288, at(-1), at(8), "soil", 1)
                near = abs((x0 + x1) / 2) < TUNING["near"]
                for _ in range(150 if near else 70):
                    p = v(rng.uniform(x0 + 30, x1 - 30), y + rng.uniform(34, 282), at(8))
                    long = rng.uniform(26, 50) * (1 if near else 1.4)
                    blade(m, p, (rng.normal() * 0.6, -0.35, way), (0, 1, 0), long, long * 0.2, rng, 2, 4)

    def furnish(self, x0, x1, y, at, deep, tone):
        rng, m = self.rng, self.m
        near = abs((x0 + x1) / 2) < TUNING["near"] * 1.6
        what = rng.choice(["shelves", "tables", "desks"], p=[0.4, 0.4, 0.2])
        if what == "shelves":
            for h in range(5):
                self.box(x0 + 26, x1 - 26, y + 40 + h * 50, y + 43 + h * 50, at(-deep), at(-deep + 40), "wood" if tone != "wood" else "pale", 0.6)
                q = x0 + 32
                while q < x1 - 60:
                    t = rng.uniform(5, 13) if near else rng.uniform(16, 44)
                    if rng.random() < 0.72:
                        self.box(q, q + t, y + 43 + h * 50, y + 43 + h * 50 + rng.uniform(18, 38), at(-deep + 4), at(-deep + 32), rng.choice(INKS), 0.5)
                    q += t + 0.6 + (rng.uniform(5, 40) if rng.random() < 0.25 else 0)
            self.box(x0 + 60, x1 - 60, y, y + 92, at(-150), at(-96), "pale", 3)
            self.box(x0 + 54, x1 - 54, y + 92, y + 97, at(-156), at(-90), "wood", 1)
        elif what == "tables":
            for c, o in ((x0 + 92, -80), (x1 - 92, -190), (x0 + 110, -230)):
                lathe(m, [(0, 72), (44, 72), (46, 74), (44, 76), (0, 76)], "wood" if tone != "wood" else "white", (c, y, at(o)), 24)
                m.bar((c, y, at(o)), (c, y + 72, at(o)), 3, "steel", 10)
                for a in (0.4, 2.6, 4.6):
                    p = v(c + np.cos(a) * 66, y, at(o) + np.sin(a) * 66)
                    lathe(m, [(0, 40), (19, 40), (21, 43), (19, 47), (0, 48)], rng.choice(["orange", "navy", "leather"]), p, 18)
                    m.bar(p, p + v(0, 40, 0), 2.2, "steel", 8)
                # A round lamp over each table.
                m.bar((c, y + 176, at(o)), (c, y + 300, at(o)), 0.6, "rubber", 5)
                self.warm.ball((c, y + 170, at(o)), (13, 8, 13), "light", 8)
            soft(m, ((x0 + x1) / 2, y + 28, at(-deep + 34)), (x1 - x0 - 90, 56, 62), "leather", rng, 0.3, 0.02, 9)
        else:
            for q in range(2):
                a = x0 + 30 + q * 145
                self.box(a, a + 130, y + 70, y + 75, at(-deep), at(-deep + 76), "pale", 1.5)
                self.box(a + 8, a + 122, y + 98, y + 172, at(-deep + 3), at(-deep + 9), "screen", 2)
                self.cool.face([v(a + s, y + h, at(-deep + 9.6)) for s, h in ((14, 104), (116, 104), (116, 166), (14, 166))], "light", v(0, 0, np.sign(at(1) - at(0))))
        if rng.random() < 0.6:
            c = x1 - 40 if what != "tables" else x0 + 38
            lathe(m, [(0, 0), (17, 0), (21, 36), (18, 37), (17, 32), (0, 32)], "lagging", (c, y, at(-44)), 22)
            bush(m, (c, y + 32, at(-44)), 78, rng, 14)

    def front(self, z, way):
        """The wall round the door on the bridge's floor, whole and clean: the same plates as in wreck.py."""
        m, n = self.m, v(0, 0, way)
        ww, h, c = WAY
        y0, y1 = -16.0, PITCH - 40
        line = octagon(ww, 0, h, c, z, 1.5)
        ring_uneven(m, [v(-FRONT, y0, z), v(FRONT, y0, z), v(FRONT, y1, z), v(-FRONT, y1, z)], line, n, "wall")
        edge = octagon(ww + 14, -3, h + 12, c + 5, z, 1.5)
        for i in range(1, 8):
            j = (i + 1) % 8
            m.slab([edge[i], edge[j], line[j], line[i]], n, 9, "frame", 3)
            for t in (0.2, 0.5, 0.8):
                p = (edge[i] * (1 - t) + edge[j] * t) * 0.5 + (line[i] * (1 - t) + line[j] * t) * 0.5
                m.bar(p + n * 9, p + n * 10.4, 1.9, "steel", 10)
        for s in (-1, 1):
            for a, b, y, hh, ink in ((212, 318, 8, 128, "wall"), (212, 318, 142, 100, "pale"), (212, 318, 248, 62, "wall"), (60, 200, 326, 54, "wall"), (206, 318, 326, 54, "frame")):
                m.slab([v(s * q, r, z) for q, r in ((a, y), (b, y), (b, y + hh), (a, y + hh))], n, 5, ink, 1.8)
            self.box(s * 262 - 15, s * 262 + 15, 262, 296, z + way * 5, z + way * 17, "rubber", 3)
            self.red.box((s * 262, 279, z + way * 18), (20, 24, 6), "light", 2)
        # The light over the door.
        self.cool.face([v(x, y, z + way * 9.8) for x, y in ((-54, 318), (54, 318), (54, 322), (-54, 322))], "light", n)
        way_through(m, *((DOOR + 14, z) if way > 0 else (z, z + THICK - 14)))

    def roof(self):
        """Ribs from side to side, light between them, and glass along the middle."""
        m, half = self.m, TUNING["skylight"]
        x = X0
        while x < X1 - 1:
            b = min(x + MODULE, X1)
            for z0, z1, s in ((A, MID - half, 1), (MID + half, B, -1)):
                self.box(x + 12, b - 12, ROOF, ROOF + 12, z0, z1, "pale", 1)
                self.box(x + 60, b - 60, ROOF - 9, ROOF, (z0 + z1) / 2 - 96, (z0 + z1) / 2 + 96, "wall", 2)
                c = (z0 + z1) / 2
                self.cool.face([v(p, ROOF - 9.6, q) for p, q in ((x + 76, c - 78), (b - 76, c - 78), (b - 76, c + 78), (x + 76, c + 78))], "light", (0, -1, 0))
            for z in (MID - half, MID + half):
                self.box(x, b, ROOF - 24, ROOF + 14, z - 9, z + 9, "frame", 2)
            for q in (1, 2, 3):
                p = x + (b - x) * q / 4
                self.box(p - 3, p + 3, ROOF + 2, ROOF + 12, MID - half, MID + half, "frame", 0.8)
            line = [v(x, ROOF - 34 - 190 * abs(2 * t - 1) ** 3.4, A + (B - A) * t) for t in np.linspace(0, 1, 27)]
            girder(m, line, 58, 28, "pale")
            x = b

    def ends(self):
        """To the front a window as high as the hall; behind, a wall with small lights."""
        m = self.m
        for q in np.linspace(A, B, 8):
            self.box(X0 - 16, X0 + 16, BASE, ROOF, q - 7, q + 7, "frame", 2.5)
        for y in np.arange(BASE, ROOF + 1, PITCH / 2):
            self.box(X0 - 10, X0 + 10, y - 5, y + 5, A, B, "frame", 1.5)
        for k in range(*TUNING["floors"]):
            for q in range(4):
                z0, z1 = A + (B - A) * q / 4, A + (B - A) * (q + 1) / 4
                self.box(X1, X1 + 14, k * PITCH + 2, (k + 1) * PITCH - 2, z0 + 2, z1 - 2, "wall", 2)
                self.box(X1 - 4, X1, k * PITCH + 120, k * PITCH + 330, z0 + 40, z1 - 40, "pale", 2)
                self.warm.face([v(X1 - 4.6, k * PITCH + h, z) for h, z in ((60, z0 + 60), (60, z1 - 60), (68, z1 - 60), (68, z0 + 60))], "light", (-1, 0, 0))

    def ground(self):
        """The square under the bridges: plates, lines of light, trees and benches."""
        rng, m = self.rng, self.m
        nx, nz = 36, 7
        for i in range(nx):
            for j in range(nz):
                a, b = X0 + (X1 - X0) * i / nx, X0 + (X1 - X0) * (i + 1) / nx
                c, d = A + (B - A) * j / nz, A + (B - A) * (j + 1) / nz
                self.box(a + 0.6, b - 0.6, BASE - 6, BASE, c + 0.6, d - 0.6, "pale" if j in (0, 6) else "floor", 0.8)
        for z in (A + 180, B - 180):
            self.cool.face([v(x, BASE + 0.5, q) for x, q in ((X0 + 20, z - 3), (X1 - 20, z - 3), (X1 - 20, z + 3), (X0 + 20, z + 3))], "light", (0, 1, 0))
        for k, x in enumerate(np.arange(X0 + 420, X1 - 200, 560)):
            if abs(x) < 210:
                x += 420
            tree(m, (x + rng.uniform(-40, 40), BASE, MID + (170 if k % 2 else -170)), rng.uniform(400, 560), rng)
            c = x + 280
            self.box(c - 90, c + 90, BASE + 34, BASE + 42, MID - 24, MID + 24, "wood", 1.5)
            for s in (-1, 1):
                self.box(c + s * 66 - 5, c + s * 66 + 5, BASE, BASE + 34, MID - 20, MID + 20, "steel", 1)

    def build(self):
        self.side(1)
        self.side(-1)
        self.bridge(0, 0.0, TUNING["bridge"], True)
        for k, x, w in TUNING["others"]:
            self.bridge(k, x, w, False)
        # Green on the bridge too, along its railings and out of the way of those who run.
        for s in (-1, 1):
            for z in (A + 330, MID, B - 330):
                x = s * (TUNING["bridge"] - 24)
                self.planter(min(x, x - s * 34), max(x, x - s * 34), 0, z - 82, z + 82, 44)
        self.roof()
        self.ends()
        self.ground()
        near, mid, far = TUNING["steps"]

        def step(p):
            if abs(p[0]) < 420 and -90 < p[1] < 460:
                return near
            return mid if abs(p[0]) < TUNING["near"] else far

        return fine(self.m, step), self.cool, self.warm, self.red


def hall():
    return Hall(np.random.default_rng(12)).build()
