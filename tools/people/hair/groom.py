"""
Grows the haircut on his real head: hairline, length, comb direction and fullness are each a map over the head.
python groom.py head.json grown.npz       (head.json comes from bench: the resting head as Human Lab builds it)
Units are centimetres. x is his left, y is up, z is forward.
"""
import json
import sys

import numpy as np
from scipy.ndimage import gaussian_filter, map_coordinates
from scipy.spatial import cKDTree

TUNING = dict(
    seed=5,
    strands=37000,
    points=15,
    sub=3,  # smaller steps while growing
    part=3.1,  # where the hair parts, on his left
    lock=1.3,  # distance between locks
    wave=dict(every=5.8, size=0.9),
    turn=0.25,  # how far a lock leaves the comb direction (radians)
    whorl=(-1.2, -1.6),  # the crown, x and z
    stray=0.04,
)
R = np.random.default_rng(TUNING["seed"])
TOP, ZC = 164.0, 2.6

# The hairline as (degrees round the head from the front, height). Hair grows above it.
LINE = np.array(
    [
        (0, 169.5), (14, 169.65), (27, 169.65), (36, 169.35), (43, 168.7), (49, 167.7), (54, 166.6), (58.5, 165.3),
        (62, 163.9), (65, 162.4), (67.5, 160.9), (69.5, 159.7), (78, 159.5), (80, 161), (81, 162.6), (86, 163.5),
        (97, 163.6), (106, 162.9), (113, 161.2), (118, 159), (124, 156.6), (131, 154.6), (141, 153.1), (158, 152.6), (180, 152.4),
    ]
)  # fmt: skip


def ramp(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


class Head:
    """The head without its ears, as a distance from a line up its middle. Smooth, so hair can lie on it."""

    def __init__(self, path):
        d = json.load(open(path))
        self.P = np.array(d["base"]).reshape(-1, 3)
        self.N = np.array(d["nrm"]).reshape(-1, 3)
        ear = np.array(d["fld"]).reshape(-1, 4)[:, 1]
        self.F = np.array(d["vmap"])[np.array(d["face"])].reshape(-1, 3)
        u, v, r, out = self.polar(self.P)
        keep = (ear < 15) & (self.P[:, 1] > 146) & (np.sum(self.N * out, 1) > 0.35) & (r < 17)
        self.W, self.H, self.vmin, self.dv = 180, 130, -22.0, 0.3
        pu, pv, pr = u[keep], v[keep], r[keep]
        tree = cKDTree(np.c_[np.r_[pu - 360, pu, pu + 360] / 7, np.tile(pv, 3)])
        gu, gv = np.meshgrid(np.arange(self.W) * 2.0 - 180, self.vmin + np.arange(self.H) * self.dv)
        dist, idx = tree.query(np.c_[gu.ravel() / 7, gv.ravel()], k=8)
        w = 1 / (dist**2 + 0.05)
        g = (np.tile(pr, 3)[idx] * w).sum(1) / w.sum(1)
        self.g = gaussian_filter(g.reshape(self.H, self.W), 1.2, mode=("nearest", "wrap"))

    @staticmethod
    def polar(p):
        """Round the head (degrees), up it (cm along the skin, + is up), and how far out."""
        dy = np.maximum(p[..., 1] - TOP, 0)
        d = np.stack([p[..., 0], dy, p[..., 2] - ZC], -1)
        r = np.linalg.norm(d, axis=-1)
        u = np.degrees(np.arctan2(p[..., 0], p[..., 2] - ZC))
        v = np.where(p[..., 1] > TOP, 9 * np.arcsin(np.clip(dy / np.maximum(r, 1e-6), 0, 1)), p[..., 1] - TOP)
        return u, v, r, d / np.maximum(r, 1e-6)[..., None]

    def height(self, p):
        u, v, r, _ = self.polar(p)
        x = np.pad(self.g, ((0, 0), (2, 2)), mode="wrap")
        at = [(v - self.vmin) / self.dv, (u + 180) / 2 + 2]
        return r - map_coordinates(x, at, order=1, mode="nearest")

    def normal(self, p, e=0.35):
        g = [self.height(p + d) - self.height(p - d) for d in np.eye(3) * e]
        return unit(np.stack(g, -1))

    def onto(self, p, h=0.0):
        for _ in range(2):
            p = p + self.normal(p) * (h - self.height(p))[..., None]
        return p


def noise(p, size, k):
    """Slow, smooth, -1 to 1."""
    q = p / size
    a = np.sin(q @ [1.7, 1.1, 0.6] + k) + np.sin(q @ [-0.8, 1.5, 1.2] + 2.1 * k) + np.sin(q @ [0.9, -0.7, 1.8] + 3.7 * k)
    return a / 3 * 1.4


def inside(p):
    """How far above the hairline (cm)."""
    phi = np.abs(np.degrees(np.arctan2(p[:, 0], p[:, 2] - ZC)))
    s = 7.6 / 57.3
    a, b = LINE[:-1] * [s, 1], LINE[1:] * [s, 1]
    q = np.c_[phi * s, p[:, 1]]
    t = np.clip(((q[:, None] - a) * (b - a)).sum(-1) / ((b - a) ** 2).sum(-1), 0, 1)
    d = np.linalg.norm(q[:, None] - a - t[..., None] * (b - a), axis=-1).min(1)
    return d * np.where(p[:, 1] > np.interp(phi, LINE[:, 0], LINE[:, 1]), 1, -1)


def zones(p, n):
    """Top, back, and how low on the head: the coordinates every map below is written in."""
    return dict(
        top=np.maximum(ramp(0.42, 0.8, n[:, 1]), ramp(7.0, 9.8, p[:, 2]) * ramp(165, 168, p[:, 1])),
        back=ramp(1.5, -3.5, p[:, 2]),
        front=ramp(4, 10, p[:, 2]),
        low=ramp(166, 155, p[:, 1]),
        burn=ramp(3.2, 4.4, p[:, 2]) * ramp(164.8, 162.6, p[:, 1]),
        y=p[:, 1],
    )


def comb(p, n):
    z = zones(p, n)
    x = p[:, 0]
    part = ramp(TUNING["part"] - 1.0, TUNING["part"] + 1.0, x)[:, None]
    near = np.exp(-(((x - TUNING["part"]) / 2.5) ** 2))
    a = np.stack([-0.62 - 0.25 * near, 0 * x, -0.8 + 0.15 * near], -1)
    b = np.stack([0.55 + 0.2 * near, 0 * x - 0.35, -0.8 + 0 * x], -1)
    top = a * (1 - part) + b * part
    # At the forehead it is brushed up and back first.
    brow = (ramp(2.6, 0.4, inside(p)) * ramp(6.5, 9, p[:, 2]))[:, None]
    top = top * (1 - brow * [0.75, 0, 0]) + brow * [0, 0.55, -0.35]
    side = np.stack([0 * x, -0.42 - 0.35 * ramp(6, 0, p[:, 2]) - 0.15 * z["low"], -0.9 + 0 * x], -1)
    edge = ramp(3.0, 0.2, inside(p)) * ramp(2, 5, p[:, 2]) * ramp(9.5, 7.5, p[:, 2])
    side = side + np.stack([0 * x, -0.7 * edge, 0 * x], -1)
    behind = np.stack([-0.06 * x, -1 + 0 * x, 0 * x], -1)
    side = side * (1 - z["back"][:, None]) + behind * z["back"][:, None]
    burn = np.stack([0 * x, -1 + 0 * x, -0.25 + 0 * x], -1)
    side = side * (1 - z["burn"][:, None]) + burn * z["burn"][:, None]
    # From the crown the hair turns outwards in every direction.
    wx, wz = TUNING["whorl"]
    dx, dz = x - wx, p[:, 2] - wz
    far = np.hypot(dx, dz) + 1e-3
    spin = np.stack([dx + 0.7 * dz, -0.6 * far, dz - 0.7 * dx], -1) / far[:, None]
    w = (np.exp(-((far / 2.4) ** 2)) * ramp(166, 169, p[:, 1]))[:, None]
    top = top * (1 - w) + spin * w
    k = z["top"][:, None]
    k = k * (1 - ramp(0.5, -3.5, p[:, 2])[:, None] * (1 - w))
    d = side * (1 - k) + top * k
    d = d - n * (d * n).sum(-1, keepdims=True)
    return unit(d)


def length(p, n, sd):
    z = zones(p, n)
    side = np.interp(z["y"], [159, 161, 163, 165, 167, 169], [1.0, 2.0, 4.2, 5.6, 6.9, 8.0])
    back = np.interp(z["y"], [152, 154, 157, 160, 163, 166, 169], [0.7, 1.4, 2.9, 4.4, 5.8, 7.0, 7.8])
    L = side * (1 - z["back"]) + back * z["back"]
    L = L * (1 - z["top"]) + (8.4 + 2.4 * z["front"]) * z["top"]
    L = L * (1 - z["burn"]) + np.interp(z["y"], [159, 163, 165], [0.9, 1.9, 3.2]) * z["burn"]
    return L * (0.3 + 0.7 * ramp(-0.3, 1.8, sd))


def full(p, n):
    """How far the hair stands off the head."""
    z = zones(p, n)
    side = np.interp(z["y"], [158, 161, 163.5, 166, 169], [0.25, 0.5, 1.25, 1.75, 2.1])
    back = np.interp(z["y"], [152, 155, 158, 162, 166, 170], [0.25, 0.5, 0.95, 1.5, 1.75, 1.9])
    H = side * (1 - z["back"]) + back * z["back"]
    H = H * (1 - z["top"]) + (2.2 + 0.9 * z["front"]) * z["top"]
    H *= 1 - 0.28 * np.exp(-(((p[:, 0] - TUNING["part"]) / 0.9) ** 2)) * z["top"]
    return H * (1 - 0.55 * z["burn"])


def roots(head, n):
    T = TUNING
    P, F = head.P, head.F
    a, b, c = (P[F[:, i]] for i in range(3))
    mid = (a + b + c) / 3
    ok = (mid[:, 1] > 151.5) & (np.abs(head.height(mid)) < 0.45) & (np.linalg.norm(mid - [0, 162, 3], axis=1) < 14)
    area = np.linalg.norm(np.cross(b - a, c - a), axis=1) * (ok & (inside(mid) > -1.2))
    out = []
    while sum(map(len, out)) < n:
        i = R.choice(len(F), n, p=area / area.sum())
        s, t = R.random((2, n))
        s, t = np.where(s + t > 1, 1 - s, s), np.where(s + t > 1, 1 - t, t)
        p = a[i] + (b[i] - a[i]) * s[:, None] + (c[i] - a[i]) * t[:, None]
        sd = inside(p) + 0.3 * noise(p, 0.3, 0.6) + 0.3 * noise(p, 1.1, 2.0)
        # Thin at the very edge. Twice as many along it, because short fine hair has to cover the skin there.
        many = ramp(-0.6, 1.9, sd) ** 1.2 * (1 + 0.5 * np.exp(-(((sd - 1.3) / 1.0) ** 2)))
        # And more where little hair lies over the skin: the sideburns and the crown.
        crown = np.exp(-(((p[:, 0] - T["whorl"][0]) ** 2 + (p[:, 2] - T["whorl"][1]) ** 2) / 4)) * (p[:, 1] > 168)
        many *= 1 + 1.6 * zones(p, p * 0)["burn"] + 2.0 * crown
        many *= 1 + 1.3 * ramp(2, 4.5, p[:, 2]) * ramp(161.5, 163.5, p[:, 1]) * ramp(168.5, 166.5, p[:, 1])
        out.append(p[R.random(n) * 4 < many])
    return np.concatenate(out)[:n]


def grow(head):
    T = TUNING
    p0 = roots(head, T["strands"])
    n0 = head.normal(p0)
    sd = inside(p0)
    # Locks: evenly spread strands that lead the ones around them.
    lead = [0]
    order = R.permutation(len(p0))
    tree = cKDTree(p0)
    taken = np.zeros(len(p0), bool)
    lead = []
    for i in order:
        if taken[i]:
            continue
        lead.append(i)
        size = T["lock"] * (0.55 + 0.45 * ramp(-0.1, 2, sd[i])) * (0.7 + 0.6 * R.random())
        taken[tree.query_ball_point(p0[i], size)] = True
    lead = np.array(lead)
    # A ragged border between locks, not a straight one.
    q = p0 + 0.35 * np.stack([noise(p0, 0.5, k) for k in (1.0, 5.0, 9.0)], -1)
    _, near = cKDTree(p0[lead]).query(q)
    near[lead] = np.arange(len(lead))
    m = len(lead)
    lk = lambda lo, hi: R.uniform(lo, hi, m)[near]
    n = len(p0)
    stray = R.random(n) < T["stray"]
    L = length(p0, n0, sd) * lk(0.8, 1.16) * R.uniform(0.86, 1.05, n)
    L = np.where(stray, L * R.uniform(0.7, 1.15, n), L)
    turn = R.normal(0, T["turn"], m)[near] + 0.25 * noise(p0, 3.5, 4.0)
    turn *= 0.35 + 0.65 * ramp(2.5, 6, L)
    turn += np.where(stray, R.normal(0, 0.2, n), R.normal(0, 0.03, n))
    layer = lk(0.66, 1.16) * R.uniform(0.86, 1.06, n) * np.where(stray, R.uniform(0.95, 1.1, n), 1)
    ph = 2.2 * noise(p0, 4.5, 1.7) + R.normal(0, 0.55, m)[near]
    every = T["wave"]["every"] * lk(0.82, 1.25)
    size = T["wave"]["size"] * lk(0.6, 1.4) * (0.25 + 0.75 * ramp(2.5, 6.5, L))
    steps = (T["points"] - 1) * T["sub"]
    ds = L / steps
    s = head.onto(p0)  # the point on the skin under the strand
    h = np.zeros(n)
    z0 = zones(p0, n0)
    quick = 0.4 - 0.08 * z0["top"]  # how much of its length a strand takes to rise
    pts = [p0 - 0.08 * n0]
    walked = np.zeros(n)
    for i in range(1, steps + 1):
        t = i / steps
        nn = head.normal(s)
        d = comb(s, nn)
        side = np.cross(nn, d)
        d = d * np.cos(turn)[:, None] + side * np.sin(turn)[:, None]
        rise = np.minimum(1, t / quick)
        want = np.minimum(full(s, nn), 0.36 * L) * layer * np.sin(rise * np.pi / 2) ** 0.9 * (1 - 0.32 * ramp(0.6, 1, t))
        dh = np.clip(want - h, -0.8 * ds, 0.8 * ds)
        h = h + dh
        s = head.onto(s + d * np.sqrt(np.maximum(ds**2 - dh**2, 0))[:, None])
        walked += ds
        if i % T["sub"] == 0:
            nn = head.normal(s)
            d = comb(s, nn)
            side = np.cross(nn, d)
            a = 2 * np.pi * walked / every + ph
            k = size * ramp(0.8, 5.5, walked)
            q = s + nn * (h + 0.45 * k * np.cos(a))[:, None] + side * (k * np.sin(a))[:, None]
            low = np.maximum(0.06 - head.height(q), 0)
            pts.append(q + nn * low[:, None])
    return dict(points=np.stack(pts, 1), lock=lead[near], stray=stray, sd=sd, normal=n0)


if __name__ == "__main__":
    head = Head(sys.argv[1])
    out = grow(head)
    np.savez(sys.argv[2], V=head.P, F=head.F, **out)
    print(len(np.unique(out["lock"])), "locks,", len(out["points"]), "strands")
