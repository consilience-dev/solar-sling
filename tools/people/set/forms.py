"""Shapes without a straight edge: cloth, leaves, bent sheets, cables, soft bags and torn metal. Centimetres, y is up."""

import numpy as np
from parts import Mesh, unit, v


def swell(rng, scale, waves=5):
    """A smooth, uneven function of a place, about -1 to 1."""
    k = rng.normal(size=(waves, 3)) / scale
    q = rng.uniform(0, 7, waves)
    a = 1 / (1 + np.linalg.norm(k * scale, axis=1))
    return lambda p: float(np.sum(a * np.sin(k @ np.asarray(p, float) + q)) / a.sum() * 1.6)


def sheet(m, at, nu, nv, paint, thick=0.0, under=None):
    """A bent sheet: `at(a, b)` gives its points for a and b from 0 to 1. Seen from both sides."""
    p = np.array([[at(i / nu, j / nv) for j in range(nv + 1)] for i in range(nu + 1)])
    du, dv = np.gradient(p, axis=0), np.gradient(p, axis=1)
    n = np.cross(du, dv)
    n /= np.maximum(1e-9, np.linalg.norm(n, axis=2, keepdims=True))
    for side, ink in ((1, paint), (-1, under or paint)):
        q = p + n * (max(thick, 0.12) / 2) * side
        for i in range(nu):
            for j in range(nv):
                c = [q[i, j], q[i + 1, j], q[i + 1, j + 1], q[i, j + 1]]
                m.face(c, ink, (n[i, j] + n[i + 1, j + 1]) * side)
    if thick:
        rim = [(i, 0) for i in range(nu)] + [(nu, j) for j in range(nv)] + [(i, nv) for i in range(nu, 0, -1)] + [(0, j) for j in range(nv, 0, -1)]
        mid = p.mean((0, 1))
        for a, b in zip(rim, rim[1:] + rim[:1]):
            h = n[a] * thick / 2, n[b] * thick / 2
            m.face([p[a] - h[0], p[b] - h[1], p[b] + h[1], p[a] + h[0]], paint, (p[a] + p[b]) / 2 - mid)


def tube(m, line, r, paint, sides=7):
    """A cable or a pipe along points. `r` may be a list."""
    line = [np.asarray(p, float) for p in line]
    r = r if hasattr(r, "__len__") else [r] * len(line)
    up = None
    rings = []
    for i, p in enumerate(line):
        d = unit(line[min(i + 1, len(line) - 1)] - line[max(i - 1, 0)])
        if up is None:
            up = unit(np.cross(d, (0.3, 1, 0.2)))
        up = unit(up - d * np.dot(up, d))
        t = np.cross(d, up)
        rings.append([p + (up * np.cos(k) + t * np.sin(k)) * r[i] for k in np.linspace(0, 2 * np.pi, sides, False)])
    for i in range(len(rings) - 1):
        for k in range(sides):
            j = (k + 1) % sides
            m.face([rings[i][k], rings[i][j], rings[i + 1][j], rings[i + 1][k]], paint, (rings[i][k] + rings[i][j]) / 2 - line[i])
    m.face(rings[0], paint, line[0] - line[1])
    m.face(rings[-1], paint, line[-1] - line[-2])


def lathe(m, profile, paint, at=(0, 0, 0), n=28, squash=1.0):
    """A round thing: `profile` is a list of (radius, height), from its bottom outside round to its inside."""
    at = np.asarray(at, float)
    q = lambda r, y, k: at + v(r * np.cos(k), y, r * np.sin(k) * squash)
    ks = np.linspace(0, 2 * np.pi, n + 1)
    for (r0, y0), (r1, y1) in zip(profile, profile[1:]):
        slope = v(y1 - y0, -(r1 - r0), 0)
        for a, b in zip(ks, ks[1:]):
            mid = (a + b) / 2
            out = v(slope[0] * np.cos(mid), slope[1], slope[0] * np.sin(mid))
            pts = [q(r0, y0, a), q(r0, y0, b), q(r1, y1, b), q(r1, y1, a)]
            if r0 < 1e-6:
                pts = pts[1:]
            if r1 < 1e-6:
                pts = pts[:3]
            m.face(pts, paint, out)


def soft(m, at, size, paint, rng, square=0.45, crumple=0.05, rows=16):
    """A cushion or a full bag: between a ball and a box, with folds."""
    at, half = np.asarray(at, float), np.asarray(size, float) / 2
    f = swell(rng, 0.45, 9)
    p = lambda s, e: np.sign(np.cos(s)) * abs(np.cos(s)) ** e
    z = lambda s, e: np.sign(np.sin(s)) * abs(np.sin(s)) ** e

    def point(i, j):
        a, b = np.pi * (i / rows - 0.5), 2 * np.pi * j / (rows * 2)
        q = v(p(a, square) * p(b, square), z(a, square), p(a, square) * z(b, square))
        return at + q * half * (1 + crumple * f(q * 1.0))

    g = [[point(i, j % (rows * 2)) for j in range(rows * 2 + 1)] for i in range(rows + 1)]
    for i in range(rows):
        for j in range(rows * 2):
            c = [g[i][j], g[i][j + 1], g[i + 1][j + 1], g[i + 1][j]]
            if i == 0:
                c = c[1:]
            if i == rows - 1:
                c = c[:3]
            m.face(c, paint, sum(c) / len(c) - at)


def rip(m, a, b, out, normal, rng, long=60.0, paint="torn", under=None, hot=0.0, steps=None, rows=5):
    """Sheet metal torn off along the edge a to b. It bends as one plate, in a few wide curls that crumple; between them
    the edge is low and ragged. A few cracks run in, and now and then one long strip was pulled out. The rim is molten in places."""
    a, b, out, normal = (np.asarray(q, float) for q in (a, b, out, normal))
    wide = np.linalg.norm(b - a)
    side = unit(b - a)
    near = steps is None or steps > 6
    nu = int(np.clip(wide / (4.5 if near else 14), 6, 60 if near else 16))
    nv = max(rows, 3)
    f, g_, tiny = swell(rng, 55, 6), swell(rng, 26, 7), swell(rng, 7, 6)
    curl, lean = rng.uniform(-0.9, 1.5), rng.uniform(-0.35, 0.35)
    # Where along the edge the tear went: even places are lost, uneven ones left a tongue.
    place = np.array([i / nu for i in range(nu + 1)])
    place[1:-1] += rng.uniform(-0.3, 0.3, nu - 1) / nu
    big = np.array([f((s * wide, 0, 0)) for s in place])
    reach = 0.10 + 0.55 * np.clip(big + 0.15, 0, 1.2) ** 1.6 + 0.05 * np.array([tiny((s * wide, 5, 0)) for s in place])
    if rng.random() < 0.3:
        # One long strip.
        c, w = rng.uniform(0.15, 0.85), rng.uniform(5, 13) / wide
        reach += rng.uniform(0.9, 1.9) * np.clip(1.4 - np.abs(place - c) / w, 0, 1)
    for _ in range(rng.poisson(wide / 130)):
        # A crack.
        i = rng.integers(0, nu + 1)
        reach[i] *= rng.uniform(0.0, 0.3)
    reach = np.maximum(0.03, reach) * long
    g = np.zeros((nu + 1, nv + 1, 3))
    for i, s in enumerate(place):
        own = (curl + 0.8 * g_((s * wide, 0, 40))) * (0.55 + 0.45 * min(1.5, reach[i] / long / 0.5))
        g[i, 0] = a + (b - a) * s
        for j in range(1, nv + 1):
            ang = own * (j / nv) ** 1.2
            step = reach[i] / nv
            g[i, j] = g[i, j - 1] + step * (out * np.cos(ang) + normal * np.sin(ang) + side * lean * j / nv)
            g[i, j] += normal * (2.2 * g_(g[i, j]) + 0.7 * tiny(g[i, j])) * (j / nv)
    # Which stretches of the rim still melt.
    melts = np.array([f((s * wide, 90, 7)) for s in place]) > 0.45 - 0.5 * hot if hot else np.zeros(nu + 1, bool)
    thick = 0.8 if near else 0.4
    for i in range(nu):
        for j in range(nv):
            c = [g[i, j], g[i + 1, j], g[i + 1, j + 1], g[i, j + 1]]
            n = unit(np.cross(c[1] - c[0], c[3] - c[0]))
            for s, ink in ((1, paint), (-1, under or paint)):
                m.face([q + n * thick / 2 * s for q in c], ink, n * s)
        # The plate's own thickness, and on it the bead that melted.
        n = unit(np.cross(g[i + 1, -1] - g[i, -1], g[i, -1] - g[i, -2]))
        p, q = g[i, -1], g[i + 1, -1]
        away = unit((p - g[i, -2]) + (q - g[i + 1, -2]))
        h = thick * (0.9 if melts[i] else 0.5)
        m.face([p - n * h, q - n * h, q + n * h, p + n * h], "molten" if melts[i] else paint, away)
        if melts[i]:
            for s in (1, -1):
                m.face([p + n * h * s, q + n * h * s, q - away * 1.5 + n * h * s, p - away * 1.5 + n * h * s], "molten", n * s)
    return g


def cable(m, a, way, long, r, paint, rng, frayed=False):
    """A cable cut through: without weight it sticks out in loose curves."""
    p, d = np.asarray(a, float), unit(np.asarray(way, float))
    turn = unit(rng.normal(size=3))
    line = [p]
    n = 10
    for i in range(n):
        turn = unit(turn + rng.normal(size=3) * 0.45)
        d = unit(d + turn * 0.27)
        p = p + d * long / n
        line.append(p)
    tube(m, line, r, paint, 5)
    if frayed:
        for _ in range(7):
            tube(m, [p - d * r, p + (d + rng.normal(size=3) * 0.2) * r * 2, p + (d + rng.normal(size=3) * 0.45) * r * rng.uniform(3, 6)], r * 0.1, "torn", 4)


def girder(m, line, high, wide, paint):
    """An I-shaped beam along points."""
    line = [np.asarray(p, float) for p in line]
    n = len(line)
    for k in range(n - 1):
        d = unit(line[k + 1] - line[k])
        s = unit(np.cross(d, (0, 1, 0)))
        u = np.cross(s, d)
        turn_ = np.stack([s, u, d], 1)
        long = np.linalg.norm(line[k + 1] - line[k]) + 1.5
        mid = (line[k] + line[k + 1]) / 2
        m.box(mid, (wide * 0.14, high, long), paint, 0.3, turn_)
        for q in (-1, 1):
            m.box(mid + u * q * high / 2, (wide, high * 0.1, long), paint, 0.4, turn_)


def fine(m, step):
    """The same surface with its four-sided faces cut into a grid, so that light has more points to stand on."""
    out = Mesh()
    for f, p in zip(m.faces, m.paints):
        q = [m.points[i] for i in f]
        if len(q) != 4:
            out.face(q, p)
            continue
        size = step(sum(q) / 4) if callable(step) else step
        nu = int(np.ceil(max(np.linalg.norm(q[1] - q[0]), np.linalg.norm(q[2] - q[3])) / size - 1e-6))
        nv = int(np.ceil(max(np.linalg.norm(q[3] - q[0]), np.linalg.norm(q[2] - q[1])) / size - 1e-6))
        if nu * nv <= 1:
            out.face(q, p)
            continue
        at = lambda a, b: (q[0] * (1 - a) + q[1] * a) * (1 - b) + (q[3] * (1 - a) + q[2] * a) * b
        base = len(out.points)
        out.points += [at(i / nu, j / nv) for i in range(nu + 1) for j in range(nv + 1)]
        for i in range(nu):
            for j in range(nv):
                k = base + i * (nv + 1) + j
                out.faces.append([k, k + nv + 1, k + nv + 2, k + 1])
                out.paints.append(p)
    return out
