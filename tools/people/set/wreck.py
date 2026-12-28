"""The great hall in the middle of the ship, sliced open from end to end: two cliffs of cut floors that face each other."""

import numpy as np
from forms import cable, fine, girder, lathe, rip, sheet, soft, swell, tube
from parts import Mesh, turn, unit, v
from shapes import DOOR, FAR, THICK, WAY, octagon, ring_uneven, way_through

TUNING = {
    "pitch": 430.0,
    # Floors below and above his, on his side and hers. Hers is lower, so that the sun reaches his window.
    "floors": {1: (-6, 5), -1: (-6, 3)},
    # The cliffs run this far each way.
    "reach": (-4600.0, 3600.0),
    # What stands near the two windows is made with care; what is far is plain.
    "near": 1250.0,
}
A, B = DOOR + THICK, FAR
PITCH = TUNING["pitch"]
# The wall with the door: half its width, from, to.
FRONT = (330.0, -16.0, 414.0)


class Cliff:
    """One side. `way` is where it looks along z: 1 is his side, -1 hers. `out` counts from its face into the open."""

    def __init__(self, way, rng):
        self.way, self.rng = way, rng
        self.face = A if way > 0 else B
        self.m, self.lamps, self.red, self.hot = Mesh(), Mesh(), Mesh(), Mesh()
        f, g = swell(rng, 520, 7), swell(rng, 120, 7)
        self.edge = lambda x, y: float(np.clip(40 + 150 * f((x, y * 1.4, 0)) + 34 * g((x, y, 0)) - 90 * max(0, abs(x) - 900) / 3000, -330, 170))

    def at(self, x, y, out):
        return v(x, y, self.face + self.way * out)

    def box(self, x0, x1, y0, y1, o0, o1, paint, chamfer=1.0, m=None):
        p = self.at((x0 + x1) / 2, (y0 + y1) / 2, (o0 + o1) / 2)
        (m or self.m).box(p, (abs(x1 - x0), abs(y1 - y0), abs(o1 - o0)), paint, chamfer)

    def near(self, x, y):
        return abs(x) < TUNING["near"] and abs(y - 200) < 720

    def floor(self, k):
        """The cut edge of one floor: plate, beams, pipes and ducts between, ceiling below, all torn to different lengths."""
        rng, way = self.rng, self.way
        top = k * PITCH
        x0, x1 = TUNING["reach"]
        x = x0
        while x < x1:
            fine_ = self.near(x, top)
            w = rng.uniform(55, 95) if fine_ else rng.uniform(190, 280) * (1 if abs(x) < 2600 else 1.7)
            e0, e1 = self.edge(x, top), self.edge(x + w, top)
            if k == 0 and abs(x + w / 2) < FRONT[0]:
                # The stub of the bridge that led across.
                e0, e1 = (150 + 60 * np.sin(q * 0.013) + rng.uniform(-14, 14) for q in (x, x + w))
            deep = -780
            slab = lambda y0, y1, back, ink, c=0.8: self.m.slab(
                [self.at(x + 0.4, y0, deep), self.at(x + w - 0.4, y0, deep), self.at(x + w - 0.4, y0, e1 - back), self.at(x + 0.4, y0, e0 - back)], (0, 1, 0), y1 - y0, ink, c, True)
            slab(top - 7, top, 0, "floor" if fine_ else "wall")
            cut_ = rng.uniform(8, 70)
            slab(top - 48, top - 43, cut_, "wall")
            self.m.face([self.at(x, top - 43, -60), self.at(x + w, top - 43, -60), self.at(x + w, top - 7, -60), self.at(x, top - 7, -60)], "dark", (0, 0, way))
            # What runs between the plate and the ceiling under it.
            if fine_:
                e = min(e0, e1) - rng.uniform(0, 40)
                self.m.box(self.at(x + 6, top - 25, (e - 120) / 2 - 20), (3, 34, abs(e + 80)), "frame", 0.5)
                self.m.box(self.at(x + 6, top - 9, (e - 120) / 2 - 20), (13, 3, abs(e + 80)), "frame", 0.5)
                self.m.box(self.at(x + 6, top - 41, (e - 120) / 2 - 20), (13, 3, abs(e + 80)), "frame", 0.5)
                q = x + 18
                while q < x + w - 8:
                    r = rng.choice([2.2, 3.4, 5.5, 9.0], p=[0.35, 0.3, 0.2, 0.15])
                    y = top - 25 + rng.uniform(-9, 9)
                    end = min(e0, e1) - rng.uniform(-30, 60)
                    self.m.bar(self.at(q, y, -60), self.at(q, y, end), r, rng.choice(["steel", "rubber", "lagging", "wall"]), 12)
                    # The hollow of the pipe.
                    if r > 3:
                        self.m.bar(self.at(q, y, end), self.at(q, y, end + 0.3), r * 0.8, "rubber", 12)
                    q += r * 2 + rng.uniform(4, 13)
                if rng.random() < 0.55:
                    c = self.at(x + rng.uniform(0, w), top - rng.uniform(12, 40), min(e0, e1) - 10)
                    for _ in range(rng.integers(2, 6)):
                        cable(self.m, c + rng.normal(size=3) * 4, v(rng.normal() * 0.5, rng.normal() * 0.5 - 0.1, way), rng.uniform(50, 230), rng.uniform(0.7, 2.0), rng.choice(["rubber", "rubber", "orange", "steel"]), rng, True)
                if rng.random() < 0.35:
                    f = swell(rng, 14, 7)
                    o, lw = self.at(x + w / 2, top - 30, min(e0, e1) - 20), rng.uniform(30, 60)
                    lean = rng.uniform(-0.8, 0.8)
                    sheet(self.m, lambda a, b: o + v((a - 0.5) * lw + lean * b * 40, -b * 40 * lean + 9 * f((a * 40, b * 60, 3)), way * b * 80 + 9 * f((a * 40, 9, b * 60))), 9, 12, "foil", 0, "lagging")
            elif rng.random() < 0.5:
                self.m.bar(self.at(x + w / 2, top - 25, -60), self.at(x + w / 2, top - 25, min(e0, e1) - 10), rng.uniform(4, 11), "steel", 8)
            # The torn lip of the plate, and of the ceiling below.
            out = (0, 0, way)
            hot = 0.75 if rng.random() < 0.7 else 0.0
            long = min(150, (22 if fine_ else 40) * float(np.exp(rng.normal(0, 0.65))))
            rip(self.m, self.at(x + 0.4, top - 3.5, e0 - 1), self.at(x + w - 0.4, top - 3.5, e1 - 1), out, (0, rng.choice([-1, 1]), 0), rng, long, "torn", "dark", hot, None if fine_ else 5, 5 if fine_ else 3)
            if fine_:
                rip(self.m, self.at(x + 0.4, top - 45, e0 - cut_), self.at(x + w - 0.4, top - 45, e1 - cut_), out, (0, -1, 0), rng, rng.uniform(20, 60), "wall", "torn", hot * 0.5)
            # Here and there the railing still stands.
            if e0 > 30 and e1 > 30 and rng.random() < 0.3 and not (k == 0 and abs(x) < FRONT[0] + 100):
                p, q = self.at(x, top, e0 - 22), self.at(x + w, top, e1 - 22)
                for y in (104, 72, 40):
                    self.m.bar(p + v(0, y, 0), q + v(0, y, 0), 2.4 if y == 104 else 1.1, "steel", 8)
                for s in (0.02, 0.5, 0.98):
                    self.m.bar(p + (q - p) * s, p + (q - p) * s + v(0, 104, 0), 1.7, "steel", 8)
            x += w

    def rooms(self, k):
        """What was behind the wall on one floor, now open like a doll's house."""
        rng = self.rng
        y0, y1 = k * PITCH, (k + 1) * PITCH - 48
        x, end = TUNING["reach"]
        while x < end:
            if y0 == 0 and x < FRONT[0] and x + 900 > -FRONT[0]:
                if x >= -FRONT[0] - 1:
                    x = FRONT[0]
                    continue
                w = min(rng.choice([420, 620]), -FRONT[0] - x)
                if -FRONT[0] - x - w < 200:
                    w = -FRONT[0] - x
            else:
                w = float(rng.choice([250, 420, 560, 780], p=[0.3, 0.3, 0.25, 0.15]))
            kind = "passage" if w < 300 else rng.choice(["cabin", "work", "store", "lost"], p=[0.38, 0.27, 0.2, 0.15])
            deep = {"passage": 700, "cabin": 420, "work": 560, "store": 460, "lost": 330}[kind]
            self.room(x, x + w, y0, y1, deep, kind)
            x += w

    def room(self, x0, x1, y0, y1, deep, kind):
        rng, m = self.rng, self.m
        way = self.way
        near = self.near((x0 + x1) / 2, y0)
        tone = {"passage": "wall", "cabin": rng.choice(["pale", "wall", "linen", "lagging", "blue"]), "work": rng.choice(["wall", "blue"]), "store": "frame", "lost": "burnt"}[kind]
        n = v(0, 0, way)
        # Back, and the wall on the left; the next room brings the one on the right.
        m.face([self.at(x0, y0, -deep), self.at(x1, y0, -deep), self.at(x1, y1, -deep), self.at(x0, y1, -deep)], tone, n)
        e = min(self.edge(x0, y0), self.edge(x0, y1)) - rng.uniform(10, 120)
        for q, s in ((x0 + 7, 1), (x0 - 7, -1)):
            m.face([self.at(q, y0, -deep - 400), self.at(q, y0, e), self.at(q, y1, e - 30), self.at(q, y1, -deep - 400)], tone, (s, 0, 0))
        m.face([self.at(x0 - 7, y0, e), self.at(x0 + 7, y0, e), self.at(x0 + 7, y1, e - 30), self.at(x0 - 7, y1, e - 30)], "torn", n)
        for s, a, b in ((-1, y0, (y0 + y1) / 2), (1, (y0 + y1) / 2, y1)):
            o = lambda y: e - 30 * (y - y0) / (y1 - y0)
            rip(m, self.at(x0 + s * 5, a, o(a)), self.at(x0 + s * 5, b, o(b)), n, (s, 0, 0), rng, rng.uniform(20, 70), tone, "torn", 0.5 if rng.random() < 0.6 else 0, 14 if near else 5, 5 if near else 2)
        # A post at its end.
        self.box(x0 - 12, x0 + 12, y0, y1, -30, -6, "frame", 2)
        w = x1 - x0
        if near and w > 60:
            self.dress(x0, x1, y0, y1, deep, tone, e - 40)
        alive = kind != "lost" and rng.random() < (0.42 if kind != "passage" else 0.25)
        lit = self.lamps if alive else None
        # A strip of light under the ceiling, alive or dead.
        lamp = [self.at(x0 + w * 0.2, y1 - 6, -deep * 0.55), self.at(x1 - w * 0.2, y1 - 6, -deep * 0.55), self.at(x1 - w * 0.2, y1 - 6, -deep * 0.4), self.at(x0 + w * 0.2, y1 - 6, -deep * 0.4)]
        self.box(x0 + w * 0.17, x1 - w * 0.17, y1 - 5, y1, -deep * 0.58, -deep * 0.37, "frame", 1)
        if lit is not None:
            lit.face(lamp, "lit", (0, -1, 0))
        if kind == "passage":
            # It ends at a door that has shut, like his. A red light stands over it.
            mid = (x0 + x1) / 2
            for s in (-1, 1):
                self.box(mid + s * 88, mid + s * 66, y0, y0 + 236, -deep, -deep + 26, "frame", 3)
                self.box(mid + s * 1, mid + s * 64, y0 + 2, y0 + 220, -deep, -deep + 9, "wall", 2)
                self.box(mid + s * 10, mid + s * 54, y0 + 120, y0 + 170, -deep + 9, -deep + 11, "screen", 0.5)
            self.box(mid - 88, mid + 88, y0 + 222, y0 + 250, -deep, -deep + 26, "frame", 3)
            self.red.face([self.at(mid - 46, y0 + 230, -deep + 27), self.at(mid + 46, y0 + 230, -deep + 27), self.at(mid + 46, y0 + 240, -deep + 27), self.at(mid - 46, y0 + 240, -deep + 27)], "light", n)
            for q in (-deep * 0.35, -deep * 0.7):
                for s in (-1, 1):
                    self.box((x0 if s < 0 else x1) - s * 7, (x0 if s < 0 else x1) - s * 19, y0, y1, q - 9, q + 9, "frame", 2)
        elif kind == "cabin":
            # Beds in the wall, their covers pulled askew; a shelf; a picture.
            for h in (48, 190):
                self.box(x0 + 20, x0 + 230, y0 + h - 14, y0 + h, -deep, -deep + 105, "pale", 3)
                if near:
                    soft(m, self.at(x0 + 125, y0 + h + 9, -deep + 52), (196, 20, 92), "linen", rng, 0.25, 0.03, 10)
                    f = swell(rng, 40, 7)
                    ink = rng.choice(["navy", "linen", "leather"])
                    a0 = self.at(x0 + 60, y0 + h + 22, -deep + 40)
                    sheet(m, lambda a, b: a0 + v(a * 150, 10 * f((a * 150, b * 160, h)) - 60 * max(0, b - 0.5) ** 1.2, way * (b * 150)) + v(0, 40 * b * b, 0), 14, 14, ink, 0.6)
                    soft(m, self.at(x0 + 48, y0 + h + 24, -deep + 48), (38, 14, 62), "white", rng, 0.6, 0.06, 9)
                else:
                    self.box(x0 + 24, x0 + 226, y0 + h, y0 + h + 16, -deep + 5, -deep + 100, "linen", 5)
            self.box(x0 + 238, x0 + 250, y0, y1, -deep, -deep + 110, "pale", 2)
            for q in range(3):
                self.box(x0 + 270, x1 - 22, y0 + 90 + q * 62, y0 + 94 + q * 62, -deep, -deep + 42, "wood", 0.8)
                if near:
                    z = x0 + 275
                    while z < x1 - 40:
                        t, hh = rng.uniform(2.5, 7), rng.uniform(18, 30)
                        if rng.random() < 0.6:
                            self.box(z, z + t, y0 + 94 + q * 62, y0 + 94 + q * 62 + hh, -deep + 4, -deep + 26, rng.choice(["navy", "leather", "paper", "orange", "blue"]), 0.4)
                        z += t + (rng.uniform(8, 50) if rng.random() < 0.3 else 0.4)
            if near:
                self.chair(self.at(x1 - 90, y0 + 60, -deep + 150), rng)
        elif kind == "work":
            for q in range(int(w // 180)):
                a = x0 + 34 + q * 175
                self.box(a, a + 150, y0 + 70, y0 + 75, -deep, -deep + 80, "pale", 1.5)
                self.box(a + 4, a + 40, y0, y0 + 70, -deep + 4, -deep + 72, "wall", 2)
                self.box(a + 6, a + 144, y0 + 98, y0 + 176, -deep + 2, -deep + 8, "screen", 2)
                if alive:
                    self.lamps.face([self.at(a + 14, y0 + 106, -deep + 8.6), self.at(a + 100, y0 + 106, -deep + 8.6), self.at(a + 100, y0 + 168, -deep + 8.6), self.at(a + 14, y0 + 168, -deep + 8.6)], "light", n)
                self.box(a - 8, a + 158, y0 + 208, y0 + 290, -deep, -deep + 44, "wall", 2.5)
                if near:
                    self.chair(self.at(a + 80, y0 + rng.uniform(50, 120), -deep + 140), rng)
            for q in range(4):
                p = self.at(rng.uniform(x0 + 20, x1 - 20), y1 - 14, -deep)
                m.bar(p, p + v(0, 0, way * (deep - 40)), rng.uniform(3, 9), "steel", 10)
        elif kind == "store":
            for q in range(int(w // 130)):
                a = x0 + 24 + q * 130
                for h in range(4):
                    self.box(a, a + 118, y0 + 14 + h * 84, y0 + 18 + h * 84, -deep, -deep + 90, "steel", 0.8)
                    for s in (0.05, 0.52):
                        if rng.random() < 0.55:
                            self.box(a + 118 * s + 2, a + 118 * s + 50, y0 + 18 + h * 84, y0 + 18 + h * 84 + rng.uniform(30, 60), -deep + 8, -deep + 76, rng.choice(["wall", "blue", "yellow", "pale", "white"]), 3)
                for s in (0, 118):
                    self.box(a + s - 2, a + s + 2, y0, y0 + 330, -deep + 84, -deep + 90, "frame", 0.6)
        else:
            for _ in range(5):
                p = self.at(rng.uniform(x0, x1), rng.choice([y0, y1]), -rng.uniform(40, deep))
                girder(m, [p, p + v(*(rng.normal(size=2) * 90), way * 90), p + v(*(rng.normal(size=2) * 170), way * 210)], 20, 12, "burnt")

    def dress(self, x0, x1, y0, y1, deep, tone, front):
        """Panels, frames, pipes and boxes on the walls and the ceiling of a room, so that nothing large is bare."""
        rng, m, way = self.rng, self.m, self.way
        n = v(0, 0, way)
        x = x0 + 12
        while x < x1 - 30:
            w = min(rng.uniform(46, 130), x1 - 12 - x)
            cuts = [y0 + 4, y0 + 16, y0 + rng.uniform(96, 122), y0 + rng.uniform(205, 240), y1 - 34, y1 - 4]
            for k in range(5):
                a, b = cuts[k] + 0.7, cuts[k + 1] - 0.7
                ink = "dark" if k == 0 else rng.choice([tone, tone, tone, "wall", "frame"])
                m.slab([self.at(q, r, -deep) for q, r in ((x + 0.7, a), (x + w - 0.7, a), (x + w - 0.7, b), (x + 0.7, b))], n, rng.uniform(2, 6), ink, 1.2)
                if k in (1, 2, 3) and w > 60 and rng.random() < 0.45:
                    self.box(x + 8, x + w - 8, a + 8, b - 8, -deep + 5, -deep + 7.5, rng.choice([tone, "frame", "dark"]), 1)
                    if rng.random() < 0.5:
                        for q in range(5):
                            self.box(x + 13, x + w - 13, a + 14 + q * 7, a + 17 + q * 7, -deep + 7, -deep + 9.5, "frame", 0.6)
            if rng.random() < 0.6:
                p = x + rng.uniform(6, w - 6)
                m.bar(self.at(p, y0, -deep + 11), self.at(p, y1, -deep + 11), rng.uniform(1.5, 4.5), rng.choice(["steel", "rubber", "lagging", "orange"]), 9)
            x += w
        for side, q in ((1, x0 + 7), (-1, x1 - 7)):
            o = -deep
            while o < front - 30:
                w = min(rng.uniform(70, 130), front - o)
                for a, b in ((y0 + 5, y0 + 98), (y0 + 100, y0 + 232), (y0 + 234, y1 - 6)):
                    pts = [v(q, h, self.face + way * d) for h, d in ((a, o + 1), (a, o + w - 1), (b, o + w - 1), (b, o + 1))]
                    m.slab(pts, (side, 0, 0), rng.uniform(2, 5), rng.choice([tone, tone, "wall", "frame"]), 1.2)
                o += w
            for h in (y1 - 26, y1 - 40):
                m.bar(v(q + side * 9, h, self.face - way * deep), v(q + side * 9, h, self.face - way * rng.uniform(-30, 60)), rng.uniform(2, 5), rng.choice(["steel", "rubber"]), 9)
        # Overhead: beams, a square duct, a bundle of cables.
        for o in np.arange(-deep + 50, -30, 110):
            self.box(x0 + 8, x1 - 8, y1 - 13, y1, o - 5, o + 5, "frame", 1)
        d = rng.uniform(x0 + 70, max(x0 + 71, x1 - 70))
        self.box(d - 24, d + 24, y1 - 44, y1 - 14, -deep, rng.uniform(-60, 10), "wall", 4)
        for q in range(5):
            cable(m, self.at(d + 40 + q * 4, y1 - 16, -60), (rng.normal() * 0.3, -0.5, way), rng.uniform(90, 300), rng.uniform(0.8, 1.9), rng.choice(["rubber", "orange", "steel"]), rng)

    def chair(self, at, rng):
        self.m.add(seat(rng), turn(rng.normal(size=3), rng.uniform(0, 3)), at)

    def crust(self, k):
        """Over the last floor: the ship's armour in layers, sliced, and the roof's great beams broken off."""
        rng, m, way = self.rng, self.m, self.way
        y = k * PITCH
        x, end = TUNING["reach"]
        while x < end:
            w = rng.uniform(150, 420)
            e = self.edge(x, y) + rng.uniform(-60, 60)
            for t0, t1, back, ink in ((0, 34, 60, "dark"), (34, 58, 20, "wall"), (66, 118, -10, rng.choice(["hull", "hull", "orange", "blue"]))):
                rise = rng.uniform(-8, 8)
                self.box(x + 1, x + w - 1, y + t0 + rise, y + t1 + rise, -900, e - back, ink, 3)
            rip(m, self.at(x + 1, y + 100, e + 8), self.at(x + w - 1, y + 100, e + 8), (0, 0, way), (0, rng.choice([-1, 1]), 0), rng, rng.uniform(40, 150), "hull", "torn", 0.8, 8, 3)
            x += w
        for x in np.arange(-4300, 3500, 700):
            p = self.at(x + rng.uniform(-60, 60), y - 60, -80)
            long = rng.uniform(260, 760)
            side, sag = rng.uniform(-0.35, 0.35), rng.uniform(-0.6, 0.35)
            line = [p + v(side * long * s * s, sag * long * s ** 2.2, way * (80 + long * s)) for s in np.linspace(0, 1, 9)]
            girder(m, line, 62, 30, "frame")
            for q in range(3):
                cable(m, line[-1] + rng.normal(size=3) * 14, (rng.normal() * 0.5, -0.4, way), rng.uniform(120, 420), rng.uniform(1.5, 4), "rubber", rng)

    def bridges(self):
        """Other ways across, on other floors: every one of them is broken."""
        rng, m, way = self.rng, self.m, self.way
        for k, x in ((1, -1400), (-1, 1150), (-2, -900), (2, 1700), (-1, -3000), (1, 2900), (-3, 2300)):
            if k > TUNING["floors"][way][1]:
                continue
            long = rng.uniform(170, 420)
            sag = rng.uniform(-0.55, 0.12)
            tilt = rng.uniform(-0.2, 0.2)
            y = k * PITCH
            f = lambda s: self.at(x, y, 60) + v(tilt * long * s * s, sag * long * s ** 1.8, way * long * s)
            for q in (-110, 110):
                girder(m, [f(s) + v(q, -16, 0) for s in np.linspace(0, 1, 7)], 34, 16, "frame")
                for h in (56, 104):
                    tube(m, [f(s) + v(q, h, 0) for s in np.linspace(0, 1, 9)], 2.6, "steel", 8)
                for s in np.linspace(0.05, 0.95, 5):
                    m.bar(f(s) + v(q, 0, 0), f(s) + v(q, 104, 0), 2.2, "steel", 8)
            sheet(m, lambda a, b: f(b) + v((a - 0.5) * 214, 0, 0), 6, 14, "floor", 5)
            rip(m, f(1) + v(-107, 0, 0), f(1) + v(107, 0, 0), (0, sag * 0.6, way), (0, 1, 0), rng, 90, "torn", "dark", 0.9, 22)
            for _ in range(7):
                cable(m, f(1) + v(rng.uniform(-100, 100), -14, 0), (rng.normal() * 0.4, -0.2, way), rng.uniform(90, 300), rng.uniform(1, 2.6), "rubber", rng, True)

    def front(self):
        """The wall round the door on his floor and hers, with what tore off beside it."""
        rng, m, way = self.rng, self.m, self.way
        z = self.face
        w, y0, y1 = FRONT[0], 0.0, PITCH - 48
        n = v(0, 0, way)
        ww, h, c = WAY
        line = octagon(ww, 0, h, c, z, 1.5)
        ring_uneven(m, [v(-w, y0, z), v(w, y0, z), v(w, y1, z), v(-w, y1, z)], line, n, "wall")
        edge = octagon(ww + 14, -3, h + 12, c + 5, z, 1.5)
        for i in range(1, 8):
            j = (i + 1) % 8
            m.slab([edge[i], edge[j], line[j], line[i]], n, 9, "frame", 3)
            for t in (0.2, 0.5, 0.8):
                p = (edge[i] * (1 - t) + edge[j] * t) * 0.5 + (line[i] * (1 - t) + line[j] * t) * 0.5
                m.bar(p + n * 9, p + n * 10.4, 1.9, "steel", 10)
        for s in (-1, 1):
            for a, b, y, hh, ink in ((212, 322, 8, 128, "wall"), (212, 322, 142, 100, "pale"), (212, 322, 248, 62, "wall"), (60, 200, 318, 56, "wall"), (206, 322, 318, 56, "frame")):
                m.slab([v(s * q, r, z) for q, r in ((a, y), (b, y), (b, y + hh), (a, y + hh))], n, 5, ink, 1.8)
            m.slab([v(s * q, r, z) for q, r in ((228, 160), (306, 160), (306, 226), (228, 226))], n, 7.5, "frame", 1.5)
            for q in range(6):
                m.slab([v(s * r, 170 + q * 9 + t, z) for r, t in ((236, 0), (298, 0), (298, 4), (236, 4))], n, 9, "dark", 0.8)
            # Lamps in cages on both sides.
            self.box(s * 262 - 15, s * 262 + 15, 262, 296, 5, 17, "rubber", 3)
            self.red.box(self.at(s * 262, 279, 18), (20, 24, 6), "light", 2)
            # A strip of the old wall that peels off.
            rip(m, v(s * w, y0 + 10, z), v(s * w, y1 - 120, z), (s * 0.25, 0, way), (s, 0, 0), rng, 120, "wall", "torn", 0.5, 24)
            tube(m, [v(s * 340, y0, z + way * 12), v(s * 340, 200, z + way * 12), v(s * 344, 290, z + way * 20), v(s * 372, 350, z + way * 70), v(s * 420, 372, z + way * 130)], 6, "steel", 12)
        way_through(m, *((DOOR + 14, z) if way > 0 else (z, z + THICK - 14)))
        self.stub()

    def stub(self):
        """The railings of the bridge, bent where it broke."""
        rng, way = self.rng, self.way
        for s in (-1, 1):
            f = lambda q: self.at(s * (300 + 46 * q ** 3), 0, 20 + 170 * q) + v(0, -30 * q ** 3, 0)
            for h, r in ((104, 3), (70, 1.3), (38, 1.3)):
                tube(self.m, [f(q) + v(0, h, 0) for q in np.linspace(0, 1, 12)], r, "steel", 10)
            for q in (0.02, 0.34, 0.66, 0.98):
                self.m.bar(f(q), f(q) + v(0, 104, 0), 2.1, "steel", 10)
        for x in (-210, -60, 90, 230):
            for _ in range(3):
                cable(self.m, self.at(x + rng.uniform(-20, 20), -16, 130), (rng.normal() * 0.5, rng.normal() * 0.4, way), rng.uniform(80, 280), rng.uniform(0.9, 2.2), "rubber", rng, True)

    def trim(self):
        """Takes away what looks into the ship: nobody ever stands there."""
        m, keep = self.m, Mesh()
        for f, ink in zip(m.faces, m.paints):
            q = [m.points[i] for i in f]
            n = unit(np.cross(q[1] - q[0], q[2] - q[0]) + (np.cross(q[2] - q[0], q[3] - q[0]) if len(q) > 3 else 0))
            deep = (q[0][2] - self.face) * self.way
            far = not self.near(q[0][0], q[0][1])
            # From far off, the underside of what is low is not seen either, nor the top of what is high.
            if n[2] * self.way < -0.15 and (deep < 0 or far):
                continue
            keep.face(q, ink)
        self.m = keep

    def build(self):
        lo, hi = TUNING["floors"][self.way]
        for k in range(lo, hi + 1):
            self.floor(k)
            if k < hi:
                self.rooms(k)
        self.crust(hi)
        self.bridges()
        self.front()
        self.trim()
        near = lambda p: 24 if abs(p[0]) < 420 and -90 < p[1] < 460 else 90 if self.near(p[0], p[1]) else 500
        return fine(self.m, near), self.lamps, self.red


def seat(rng):
    """A chair with a moulded shell on a foot, about its middle."""
    m = Mesh()

    def shell(a, b):
        # `b` runs from the front of the seat up the back.
        x = (a - 0.5) * 2
        wide = 23 - 4 * max(0, b - 0.6) * 2
        if b < 0.45:
            y, z = 1.5 * np.cos(b * 7), 22 - 44 * b / 0.45
        else:
            q = (b - 0.45) / 0.55
            y, z = 50 * q ** 1.15 + 1.5 * np.cos(0.45 * 7), -22 - 9 * np.sin(q * 1.6)
        lift = 6.5 * abs(x) ** 2.6
        return v(x * wide, y + (lift if b < 0.5 else 0), z + (lift * 1.4 if b >= 0.42 else 0))

    sheet(m, shell, 14, 22, "navy", 2.4)
    m.bar((0, -2, 0), (0, -36, 0), 2.4, "steel", 14)
    m.bar((0, -3, 0), (0, -6, 0), 9, "rubber", 18)
    for k in range(5):
        d = v(np.cos(k * 1.2566), 0, np.sin(k * 1.2566))
        tube(m, [v(0, -34, 0), v(0, -36, 0) + d * 12, v(0, -40, 0) + d * 27], [2.6, 2.2, 1.6], "steel", 8)
        m.ball(v(0, -42.5, 0) + d * 27, 2.9, "rubber", 6)
    return m


def cliffs():
    his, hers = Cliff(1, np.random.default_rng(21)), Cliff(-1, np.random.default_rng(34))
    return his.build(), hers.build()


def before():
    """What filled the hall until the laser came: the bridge between the doors, and the roof with its lamps."""
    m, lamps = Mesh(), Mesh()
    for q in range(6):
        z0, z1 = A + 150 + q * 157, A + 150 + (q + 1) * 157
        for x0, x1 in ((-300, -104), (-102, 102), (104, 300)):
            m.slab([v(x, -7, z) for x, z in ((x0, z0 + 0.5), (x1, z0 + 0.5), (x1, z1 - 0.5), (x0, z1 - 0.5))], (0, 1, 0), 7, "floor", 0.6)
    for s in (-1, 1):
        for h, r in ((104, 3), (70, 1.3), (38, 1.3)):
            m.bar((s * 300, h, A + 20), (s * 300, h, B - 20), r, "steel", 10)
        for q in range(12):
            m.bar((s * 300, 0, A + 60 + q * 100), (s * 300, 104, A + 60 + q * 100), 2.1, "steel", 8)
    top = 3 * PITCH - 20
    m.face([v(x, top, z) for x, z in ((-5200, A - 200), (4600, A - 200), (4600, B + 200), (-5200, B + 200))], "pale", (0, -1, 0))
    for x in np.arange(-5000, 4600, 380):
        girder(m, [v(x, top - 40, A - 100), v(x, top - 40, B + 100)], 70, 34, "frame")
        lamps.face([v(x + a, top - 4, z) for a, z in ((100, A + 100), (280, A + 100), (280, B - 100), (100, B - 100))], "light", (0, -1, 0))
    # Until then every floor has a whole edge, with a rail and a line of light under it.
    for s, edge in ((-1, A), (1, B)):
        for k in range(-1, 3):
            y, z = k * PITCH, edge - s * 38
            for x in np.arange(-2470, 2600, 260):
                if k == 0 and abs(x) < 390:
                    m.box((x, y - 28, z), (258, 50, 100), "pale", 2)
                    continue
                m.box((x, y - 24, z), (258, 58, 100), "pale", 2)
                m.box((x, y - 24, z - s * 51), (240, 30, 4), "wall", 1)
                lamps.face([v(x + a, y - 54, z - s * b) for a, b in ((-120, 20), (120, 20), (120, 32), (-120, 32))], "light", (0, -1, 0))
                for h, r in ((104, 3), (70, 1.3), (38, 1.3)):
                    m.bar((x - 130, y + h, z - s * 40), (x + 130, y + h, z - s * 40), r, "steel", 8)
                m.bar((x, y, z - s * 40), (x, y + 104, z - s * 40), 2.1, "steel", 8)
    base = -2 * PITCH
    m.face([v(x, base, z) for x, z in ((-5200, A - 200), (4600, A - 200), (4600, B + 200), (-5200, B + 200))], "wall", (0, 1, 0))
    return fine(m, 70), lamps


def leaf(m, root, way, up, long, wide, rng):
    """One leaf: a stalk, then a blade that arches over, with a fold along its middle and a waving edge."""
    way, up = unit(np.asarray(way, float)), unit(np.asarray(up, float))
    side = unit(np.cross(way, up))
    droop, twist, ph = rng.uniform(0.6, 1.5), rng.uniform(-0.6, 0.6), rng.uniform(0, 6)

    def spine(b):
        return root + way * long * (b - 0.12 * b * b) + up * long * (0.85 * b - droop * b * b * 0.75)

    def blade(a, b):
        x = (a - 0.5) * 2
        q = 0.22 + 0.78 * b
        w = wide * np.sin(np.pi * min(1, b * 0.97 + 0.03) ** 0.72) ** 0.9
        s = side * np.cos(twist * b) + up * np.sin(twist * b)
        return spine(q) + s * x * w + up * (abs(x) * w * 0.42 + 0.05 * w * np.sin(b * 17 + ph + x * 2))

    tube(m, [spine(q) for q in np.linspace(0, 0.25, 4)], [0.55, 0.5, 0.42, 0.35], "leaf", 5)
    sheet(m, blade, 6, 12, "leaf")


def plant(rng, bare):
    """A plant torn out of its bed or pot: leaves above, roots with soil below. Its middle is at its foot."""
    m = Mesh()
    for k in range(19):
        a = k * 2.4 + rng.uniform(-0.2, 0.2)
        # Some were snapped short, and one side was stripped nearly bare.
        s = rng.uniform(0.6, 1.1) * (rng.uniform(0.15, 0.5) if rng.random() < (0.75 if np.cos(a) > 0.2 else 0.25) else 1)
        leaf(m, v(np.cos(a) * 2, 2, np.sin(a) * 2), (np.cos(a), 0, np.sin(a)), (0, 1, 0), 46 * s * (0.7 + 0.03 * k), 5.6 * s, rng)
    if bare:
        soft(m, (0, -9, 0), (25, 22, 24), "soil", rng, 0.8, 0.16, 14)
        for _ in range(16):
            cable(m, v(*(rng.normal(size=3) * 5)) + v(0, -13, 0), (rng.normal() * 0.8, -1, rng.normal() * 0.8), rng.uniform(12, 30), 0.35, "soil", rng)
        # The soil comes off in crumbs that trail behind.
        for _ in range(150):
            far = 16 + 95 * rng.random() ** 1.7
            at = v(rng.normal() * (5 + far * 0.13), -9 - far, rng.normal() * (5 + far * 0.13))
            soft(m, at, rng.uniform(0.7, 1.3, 3) * rng.uniform(0.6, 3.4) * (1 - far / 160), "soil", rng, 0.8, 0.25, 3)
    else:
        lathe(m, [(10, -26), (13.5, -8), (15, 0), (15.6, 1.5), (14.2, 1.5), (13.6, -2), (0, -3)], "lagging", n=30)
        lathe(m, [(0, -26), (10, -26)][::-1], "lagging", n=30)
    return m


def garment(rng, paint, wide, long):
    """A piece of cloth caught by the wind: folds that run across it, a hem that curls."""
    m = Mesh()
    f, g = swell(rng, 34, 7), swell(rng, 13, 7)
    p, q, bend = rng.uniform(0, 6), rng.uniform(2.2, 3.6), rng.uniform(0.7, 1.7)

    def at(a, b):
        x, y = (a - 0.5) * wide * (0.62 + 0.38 * b), (b - 0.5) * long
        fold = 7.5 * np.sin(a * q * 6.28 + p + 1.4 * f((x, y, 0))) * (0.35 + 0.65 * b)
        far = b * bend
        return v(x + 9 * f((x, y, 50)), long / bend * np.sin(far) * 0.8 - long * 0.3, fold + long / bend * (1 - np.cos(far)) * 0.8 + 3 * g((x, y, 9)))

    sheet(m, at, 40, 34, paint, 0.35)
    return m


def chunk(rng, size, paint):
    """A piece broken out of a floor or a wall: its plate, the ribs under it, its layers, pipes and cables."""
    m = Mesh()
    f, g = swell(rng, size * 0.8, 7), swell(rng, size * 0.12, 9)
    n = 34
    stretch, lean = rng.uniform(1.3, 2.3), rng.uniform(-0.5, 0.5)
    line = []
    for k in range(n):
        a = 2 * np.pi * k / n
        # Straight along the old joints here and there, ragged elsewhere.
        r = size * 0.55 * min(1.25, 0.8 / max(abs(np.cos(a)), abs(np.sin(a))))
        r *= 1 + 0.32 * f((np.cos(a) * size, 9, np.sin(a) * size)) + 0.2 * g((np.cos(a) * size, 0, np.sin(a) * size)) + rng.uniform(-0.06, 0.06)
        line.append(v(r * np.cos(a) * stretch + lean * r * np.sin(a), 0, r * np.sin(a)))
    warp = lambda p: v(0, size * 0.09 * f((p[0], 40, p[2])), 0)
    rows = 5
    q = lambda i, s: line[i % n] * s
    for y0, y1, k, ink in ((0, 2.5, 1.0, paint), (-12, -11, 0.93, "wall")):
        for i in range(n):
            for r in range(rows):
                s0, s1 = k * r / rows, k * (r + 1) / rows
                for y, up, c in ((y1, 1, ink), (y0, -1, "torn")):
                    pts = [q(i, s0), q(i, s1), q(i + 1, s1), q(i + 1, s0)]
                    m.face([p + warp(p) + v(0, y, 0) for p in (pts if r else pts[1:])], c, (0, up, 0))
            a, b = q(i, k), q(i + 1, k)
            m.face([a + warp(a) + v(0, y0, 0), b + warp(b) + v(0, y0, 0), b + warp(b) + v(0, y1, 0), a + warp(a) + v(0, y1, 0)], "torn", (a + b) / 2)
    # Ribs between the two skins stick out past the edge.
    for z in np.arange(-size * 0.4, size * 0.41, size * 0.27):
        a, b = -size * rng.uniform(0.5, 0.95), size * rng.uniform(0.5, 0.95)
        m.box(((a + b) / 2, -6, z), (b - a, 8, 2), "frame", 0.4)
        m.box(((a + b) / 2, -10, z), (b - a, 1.2, 7), "frame", 0.3)
    for _ in range(3):
        z, a = rng.uniform(-0.4, 0.4) * size, rng.uniform(0.6, 1.1) * size
        tube(m, [v(-a, -6, z), v(0, -6, z + 3), v(a * 0.8, -7, z), v(a, -14 + rng.uniform(-8, 12), z + rng.uniform(-9, 9))], rng.uniform(1.4, 3.2), rng.choice(["steel", "lagging", "rubber"]), 9)
    for i in range(0, n, 2):
        if rng.random() < 0.5:
            a, b = line[i], line[(i + 2) % n]
            rip(m, a + warp(a) + v(0, 1, 0), b + warp(b) + v(0, 1, 0), unit(a + b), (0, rng.choice([-1, 1]), 0), rng, size * rng.uniform(0.1, 0.3), paint, "torn", 0.35, 7, 4)
    for _ in range(6):
        cable(m, line[rng.integers(n)] * 0.85 + v(0, -7, 0), rng.normal(size=3), size * rng.uniform(0.4, 1.0), rng.uniform(0.5, 1.2), rng.choice(["rubber", "rubber", "orange"]), rng, True)
    f2 = swell(rng, 12, 7)
    o = line[3] * 0.7 + v(0, -8, 0)
    sheet(m, lambda a, b: o + unit(line[3]) * b * size * 0.6 + v((a - 0.5) * size * 0.4, 7 * f2((a * 40, b * 50, 0)) - b * 9, 7 * f2((9, a * 40, b * 50))), 9, 11, "foil", 0, "lagging")
    return m


def splinter(rng, long):
    """A long twisted piece of sheet metal."""
    m = Mesh()
    f = swell(rng, long * 0.3, 7)
    tw, w = rng.uniform(0.6, 2.4), long * rng.uniform(0.09, 0.2)

    def at(a, b):
        k = tw * b
        x = (a - 0.5) * w * (1.1 - 0.9 * abs(b - 0.45) ** 1.3 * 1.6) * (1 + 0.3 * f((b * long, 2, 1)))
        c = v(long * 0.12 * f((b * long, 5, 0)), (b - 0.5) * long, long * 0.12 * f((9, b * long, 0)))
        return c + v(np.cos(k), 0, np.sin(k)) * x + v(0, 3 * f((a * 20, b * long, 3)), 0)

    sheet(m, at, 6, 26, rng.choice(["torn", "wall", "frame"]), 0.8, "torn")
    return m


def things():
    """Everything that flies: (name, shape, where it stood, how much of the air it catches)."""
    rng = np.random.default_rng(3)
    out = []
    put = lambda name, m, at, light=1.0: out.append((name, m, v(*at), light))
    seats = [seat(rng)]
    for at in ((-170, 44, 420), (190, 44, 520), (-230, 44, 760), (150, 44, 900), (235, 44, 1080), (-150, 44, 1130)):
        put("chair", seats[0], at, 1.1)
    for k, at in enumerate(((-240, 30, 300), (240, 30, 380), (-240, 30, 640), (245, 30, 720), (-245, 30, 980), (180, 30, 1010))):
        put("plant", plant(rng, k % 3 != 1), at, 1.4)
    cloths = [garment(rng, p, w, l) for p, w, l in (("linen", 120, 170), ("navy", 100, 140), ("cloth", 130, 190), ("white", 90, 120))]
    for k, at in enumerate(((-90, 120, 520), (120, 150, 640), (-200, 180, 880), (60, 130, 1040), (200, 160, 1160), (-30, 170, 760))):
        put(f"cloth{k % 4}", cloths[k % 4], at, 2.0)
    for k, at in enumerate(((60, 26, 470), (-130, 26, 900), (110, 26, 1100))):
        m = Mesh()
        size = ((62, 34, 32), (54, 30, 36), (44, 40, 26))[k]
        soft(m, (0, 0, 0), size, ("leather", "navy", "orange")[k], rng, 0.5, 0.07, 18)
        for s in (-1, 1):
            tube(m, [v(-14, size[1] * 0.42, s * 4), v(-10, size[1] * 0.42 + 13, s * 7), v(10, size[1] * 0.42 + 15, s * 9), v(14, size[1] * 0.42, s * 4)], 1.1, "leather", 7)
            lathe(m, [(size[2] * 0.52, -1.5), (size[2] * 0.53, 0), (size[2] * 0.52, 1.5)], "rubber", (0, 0, 0), 30)
        put("bag", m, at, 0.9)
    m = Mesh()
    lathe(m, [(0, 0), (3.4, 0), (4.1, 0.6), (4.3, 9.6), (4.0, 9.9), (3.8, 9.4), (3.6, 1.2), (0, 0.9)], "white", n=30)
    tube(m, [v(4.1, 8, 0), v(6.6, 8, 0), v(7.3, 5.4, 0), v(6.4, 2.8, 0), v(4.0, 2.4, 0)], 0.62, "white", 8)
    for at in ((-160, 78, 420), (170, 78, 560), (-200, 78, 800), (130, 78, 940)):
        put("mug", m, at, 1.5)
    m = Mesh()
    m.box((0, 0, 0), (19, 0.9, 27), "rubber", 0.35)
    m.slab([v(-8.6, 0.45, -12.4), v(8.6, 0.45, -12.4), v(8.6, 0.45, 12.4), v(-8.6, 0.45, 12.4)], (0, 1, 0), 0.08, "lit", 0.02)
    for at in ((-150, 80, 470), (185, 80, 590), (90, 90, 860)):
        put("tablet", m, at, 1.6)
    papers = []
    for k in range(3):
        m = Mesh()
        c, d = rng.uniform(1.2, 2.6), rng.uniform(-0.7, 0.7)
        sheet(m, lambda a, b: v((a - 0.5) * 21, 7 / c * (1 - np.cos((b - 0.5 + d * (a - 0.5)) * c)) * 2, 30 / c * np.sin((b - 0.5) * c)), 8, 10, "paper", 0)
        papers.append(m)
    for k in range(20):
        put(f"paper{k % 3}", papers[k % 3], (rng.uniform(-250, 250), rng.uniform(70, 150), rng.uniform(250, 1200)), 2.4)
    # Pieces of the bridge, the roof and the walls.
    kinds = [chunk(rng, s, p) for s, p in ((95, "floor"), (62, "floor"), (82, "frame"), (45, "wall"), (75, "frame"))]
    for k in range(16):
        put(f"chunk{k % 5}", kinds[k % 5], (rng.uniform(-280, 280), rng.choice([0, 0, 420]), 240 + 62 * k), 0.7)
    bits = [splinter(rng, s) for s in (90, 130, 170, 60)]
    for k in range(18):
        put(f"splinter{k % 4}", bits[k % 4], (rng.uniform(-420, 420), rng.uniform(0, 600), rng.uniform(140, 1260)), 0.9)
    m = Mesh()
    girder(m, [v(-260 + 52 * k, 34 * np.sin(k * 0.5), 20 * np.cos(k * 0.7)) for k in range(11)], 40, 22, "frame")
    for q in range(5):
        cable(m, v(260, 0, 0), (1, rng.normal() * 0.5, rng.normal() * 0.5), 160, 1.6, "rubber", rng, True)
    for at in ((-300, 640, 500), (420, 700, 900)):
        put("beam", m, at, 0.5)
    return out


def chips():
    """Two small crumpled scraps and a shard of glass, drawn hundreds of times."""
    rng = np.random.default_rng(8)
    out = []
    for _ in range(3):
        f = swell(rng, 5, 7)
        w = rng.uniform(5, 9)
        m = Mesh()
        sheet(m, lambda a, b: v((a - 0.5) * w * (1.2 - b), 2.2 * f((a * 9, b * 9, 0)), (b - 0.5) * 10 + 2 * f((b * 9, a * 9, 4))), 3, 4, "torn")
        out.append(m)
    return out
