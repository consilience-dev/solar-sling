"""
Her hair as it was drawn: dark hair underneath, and over it the strands one sees, each along the drawn line and as light as it was drawn.
python drawn.py head.json haircut.bin hairmap.npz
hairmap.npz comes from the four drawn views and, like them, is not in this repository: a cloud of points on the outside of the hair, and another on the bun, each with its direction and light.
Units are centimetres; x is her left, z is forward.
"""

import sys
from concurrent.futures import ThreadPoolExecutor
from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path

import numpy as np
from scipy.interpolate import CubicSpline
from scipy.ndimage import gaussian_filter1d, map_coordinates
from scipy.spatial import cKDTree

# Her groom.py by its place: the one of ../hair has the same name, and is the one that `import groom` finds.
spec = spec_from_file_location("hers", Path(__file__).resolve().parent / "groom.py")
groom = module_from_spec(spec)
sys.path = [p for p in sys.path if Path(p or ".").resolve() != Path(__file__).resolve().parent]
spec.loader.exec_module(groom)
his, style, Head, ramp, unit = groom.his, groom.style, groom.Head, groom.ramp, groom.unit

TUNING = dict(
    seed=11,
    points=32,
    step=0.3,
    part=(0.4, 0.35, 9.0),  # where the hair parts at the forehead, how far it comes back to the middle, and over which z
    under=dict(scalp=24000, young=9000, nape=158.5, layer=(0.35, 0.8), tint=(0.05, 0.1), long=30.0, least=(2.0, 0.6)),
    over=dict(n=22000, long=(5.0, 13.0), light=2.2, few=0.5, relief=0.35, deep=(0.0, 0.45), tuck=0.7, tint=(0.45, 1.5), ends=0.35, wide=(0.55, 1.0)),
    bun=dict(n=11000, long=(2.5, 5.5), light=2.2, few=0.5, relief=0.4, deep=(0.0, 0.7), tuck=0.7, tint=(0.45, 1.5), ends=0.4, wide=(0.55, 1.0)),
    groove=(0.6, 0.9),  # how deep the parting is, and how wide
    # The light strands on top: how many places are tried, how light a line must be, where it ends, and how close together, thick and high they lie.
    locks=dict(
        **{"try": 5000, "from": 0.02, "until": -0.12},
        long=(6.0, 16.0),
        least=4.0,
        gap=0.14,
        hairs=24,
        thick=(0.05, 0.16),
        round=0.7,
        lift=0.13,
        tuck=0.45,
        edge=0.3,
        light=2.4,
        stand=(0.5, 1.6, 0.06),
        face=0.0,
        bright=0.95,
        tint=(0.4, 1.55),
    ),
    knot=dict(
        **{"try": 3000, "from": 0.03, "until": -0.12},
        long=(3.0, 8.0),
        least=2.5,
        gap=0.2,
        hairs=34,
        thick=(0.08, 0.22),
        round=0.6,
        lift=0.25,
        tuck=0.45,
        edge=0.3,
        light=2.4,
        stand=(0.5, 1.6, 0.06),
        face=0.0,
        bright=0.95,
        tint=(0.4, 1.55),
    ),
    ear=(1.6, 161.2),  # hair ends behind this z, below this y
    bright=0.17,  # the light of hair as light as most of the drawn hair
    most=0.9,  # the lightest it was drawn, in the logarithm
    # The strands that hang free. One of those that were drawn hangs over the ear, which the drawn side view shows free. Beside the others hang more, moved a little, like a thin curtain.
    loose=dict(tint=0.23, skip=("E",), parts=4, apart=1.7, thin=0.45),
    beside=[
        ("A", (0.25, 0.1, -0.45), 0.6, 0.07),
        ("A", (0.5, 0.2, -1.0), 0.45, 0.08),
        ("A", (0.8, 0.1, -1.6), 0.7, 0.06),
        ("B", (0.2, 0.0, -0.6), 0.5, 0.08),
    ],
    away=dict(n=120, bun=80, far=(0.15, 0.95), waves=(0.05, 0.22), wide=0.45, tint=(0.18, 0.4)),  # single hairs that got away
    cell=0.35,
    knee=0.85,  # and no strand is much lighter than this
    shade=0.3,  # how much of the shade between hairs counts: the drawn light already has most of it
)
R = np.random.default_rng(TUNING["seed"])
LOOSE = np.random.default_rng(7)


class Cloud:
    """Points on a surface with a direction and a light each."""

    def __init__(self, p, n, d, light, hair, more):
        self.p, self.n, self.d, self.light, self.hair, self.more = p, n, d, light, hair, more
        self.tree = cKDTree(p)
        # Steadier along the hair: a line goes on through a faint place.
        for far in (0.2, 0.4):
            self.more = sum(ridge(self, p + s * far * d) for s in (-1, 0, 1)) / 3

    def look(self, q, k=5):
        far, j = self.tree.query(q, k=k)
        w = 1 / (far**2 + 0.003)
        w /= w.sum(1, keepdims=True)
        mix = lambda a: np.einsum("ij,ij...->i...", w, a[j])
        d = self.d[j]
        d = d * np.where((d * d[:, :1]).sum(-1, keepdims=True) < 0, -1, 1)
        n = unit(mix(self.n))
        at = mix(self.p)
        on = q - n * ((q - at) * n).sum(1, keepdims=True)
        d = np.einsum("ij,ijc->ic", w, d)
        return on, n, unit(d - n * (d * n).sum(1, keepdims=True)), mix(self.light), mix(self.hair)


def ridge(cloud, q, k=6):
    """How much lighter it is there than round about."""
    far, j = cloud.tree.query(q, k=k)
    w = 1 / (far**2 + 0.003)
    return (w * cloud.more[j]).sum(1) / w.sum(1)


def follow(cloud, seeds, long, stop, back=False, line=False, pull=0.0):
    """From each seed along the drawn direction (or against it). Returns places, normals, lights and how far each got."""
    ds = TUNING["step"]
    p, n, d, li, _ = cloud.look(seeds)
    sign = -1.0 if back else 1.0
    way = d * sign
    P, N, L = [p], [n], [li]
    alive, gone = np.ones(len(p), bool), np.zeros(len(p))
    for _ in range(int(np.max(long) / ds)):
        i = np.flatnonzero(alive)
        if not len(i):
            break
        q, m, d, l_, hair = cloud.look(p[i] + way[i] * ds)
        d = d * np.where((d * way[i]).sum(1, keepdims=True) < 0, -1, 1) if line else d * sign
        turn = (d * way[i]).sum(1) < -0.2
        out = stop(q, hair) | (gone[i] + ds > long[i]) | turn
        if pull:
            # It keeps to the lightest line.
            side = np.cross(m, d)
            a, b = ridge(cloud, q + 0.09 * side), ridge(cloud, q - 0.09 * side)
            q = q + side * (pull * np.clip((a - b) * 6, -1, 1))[:, None]
        way[i] = unit(0.45 * way[i] + 0.55 * d)
        go = i[~out]
        p, n, li = p.copy(), n.copy(), li.copy()
        p[go], n[go], li[go] = q[~out], m[~out], l_[~out]
        gone[go] += ds
        alive[i[out]] = False
        P.append(p), N.append(n), L.append(li)
    return np.stack(P, 1), np.stack(N, 1), np.stack(L, 1), gone


def spread(parts, gone, k):
    """Joins the way back and the way on, and puts k points evenly over the whole."""
    ds = TUNING["step"]
    b, f = gone
    t = np.linspace(0, 1, k)[None] * (b + f)[:, None] - b[:, None]
    out = []
    for A, B in parts:
        a = np.abs(t) / ds
        i = a.astype(int)
        row = np.arange(len(t))[:, None]
        pick = lambda M: M[row, np.minimum(i, M.shape[1] - 1)], lambda M: M[row, np.minimum(i + 1, M.shape[1] - 1)]
        w = (a - i)[(...,) + (None,) * (A.ndim - 2)]
        mixed = [pick[0](M) * (1 - w) + pick[1](M) * w for M in (A, B)]
        out.append(np.where((t < 0)[(...,) + (None,) * (A.ndim - 2)], *mixed))
    return out


def part(z):
    at, off, over = TUNING["part"]
    return at - off * ramp(over, 0, z)


def hidden(root):
    """Hair ends under other hair, but not at the parting: there it comes out."""
    x, y, z = root.T
    return 1 - ramp(0.7, 0.25, np.abs(x - part(z))) * ramp(5, 7, z) * ramp(164, 166, y)


def lit(light, how):
    """Drawn light as the light a hair keeps."""
    return TUNING["bright"] * np.exp(how * np.minimum(light, TUNING["most"]))


def strands(cloud, K, stop, weight, root=None):
    """The hair one sees: more of it, and further out, where it was drawn light."""
    k, n = TUNING["points"], K["n"]
    w = cloud.hair.clip(0, 1) ** 2 * weight * (K["few"] + np.exp(K["light"] * cloud.light.clip(-2, 1)))
    at = R.choice(len(cloud.p), n, p=w / w.sum())
    seeds = cloud.p[at] + R.normal(0, 0.05, (n, 3))
    line = root is None
    long = R.uniform(*K["long"], (2, n))
    b = follow(cloud, seeds, long[0], stop, True, line)
    f = follow(cloud, seeds, long[1], stop, False, line)
    p, nn, li = spread(list(zip(b[:3], f[:3])), (b[3], f[3]), k)
    nn = unit(nn)
    # The light along one hair changes slowly.
    li = gaussian_filter1d(li, 1.0, axis=1, mode="nearest")
    t = np.linspace(0, 1, k)[None]
    end = np.maximum(ramp(K["ends"], 0, t) * hidden(p[:, 0])[:, None], ramp(1 - K["ends"], 1, t))
    deep = R.uniform(*K["deep"], n)[:, None] * ramp(0.5, -0.5, li)
    off = K["relief"] * li.clip(-1, 0.8) - deep - K["tuck"] * end
    off = gaussian_filter1d(off, 1.2, axis=1, mode="nearest")
    tint = lit(li, K["light"]) * R.uniform(*K["tint"], n)[:, None]
    return dict(points=p, normal=nn, off=off, tint=tint, wide=R.uniform(*K["wide"], n), long=b[3] + f[3])


def locks(cloud, K, stop, free, root=None):
    """The light strands that lie on top: along the lightest lines of the drawing, thick in the middle, dark along their edges."""
    k, n = TUNING["points"], K["try"]
    line = root is None
    good = np.flatnonzero((cloud.more > K["from"]) & (cloud.hair > 0.6) & free)
    at = R.choice(good, min(n, len(good)), replace=False, p=(w := cloud.more[good] ** 2) / w.sum())
    n = len(at)
    end = lambda q, hair: stop(q, hair) | (ridge(cloud, q, 12) < K["until"])
    long = R.uniform(*K["long"], (2, n))
    b = follow(cloud, cloud.p[at], long[0], end, True, line, 0.05)
    f = follow(cloud, cloud.p[at], long[1], end, False, line, 0.05)
    p, nn, li = spread(list(zip(b[:3], f[:3])), (b[3], f[3]), k)
    long = b[3] + f[3]
    score = ridge(cloud, p.reshape(-1, 3)).reshape(n, k).mean(1) * np.minimum(long, 9) ** 0.5
    # The best first. The others only where none lies yet.
    keep, taken = [], np.zeros(len(cloud.p), bool)
    for i in np.argsort(-score):
        if long[i] < K["least"]:
            continue
        j = cloud.tree.query(p[i])[1]
        if taken[j].mean() > 0.3:
            continue
        keep.append(i)
        for near in cloud.tree.query_ball_point(p[i], K["gap"]):
            taken[near] = True
    p, nn, li, long = p[keep], unit(nn[keep]), li[keep], long[keep]
    m, h = len(keep), K["hairs"]
    smooth = lambda a, s: gaussian_filter1d(a, s, axis=1, mode="nearest")
    p, li = smooth(p, 0.8), smooth(li, 1.0)
    t = np.linspace(0, 1, k)[None]
    way = unit(np.gradient(p, axis=1))
    side = unit(np.cross(nn, way))
    swell = np.minimum(ramp(0, 0.35, t), ramp(1, 0.55, t))
    # A strand is lighter than what is round it, also on the darker side, and keeps its light: it dims and brightens slowly.
    own, more, above = K["stand"]
    li = own * li + more * smooth(ridge(cloud, p.reshape(-1, 3)).reshape(p.shape[:2]), 1.0) + above
    li = 0.5 * smooth(li, 2.5) + 0.5 * li.mean(1, keepdims=True)
    wide = R.uniform(*K["thick"], m)[:, None] * (0.3 + 0.7 * swell)
    x = np.clip(R.normal(0, 0.5, (m, h)), -1.3, 1.3)
    single = R.random((m, h)) < 0.12
    x = np.where(single, x * 2, x)
    turn = R.normal(0, 0.5, (m, 1, 1)) * t[None] + R.normal(0, 0.12, (m, h, 1)) * np.sin(
        2 * np.pi * t[None] * R.uniform(0.5, 1.5, (m, h, 1)) + R.uniform(0, 6.28, (m, h, 1))
    )
    x = x[..., None] + turn * (1 - np.abs(x[..., None]).clip(0, 1) * 0.5)
    z = K["round"] * np.sqrt(np.clip(1 - x**2, 0, 1)) * R.uniform(0.6, 1, (m, h, 1))
    # Its ends go in under the others.
    tuck = np.maximum(ramp(0.3, 0, t) * hidden(p[:, 0])[:, None], ramp(0.6, 1, t))
    off = K["lift"] * swell - K["tuck"] * tuck
    q = p[:, None] + (x * wide[:, None])[..., None] * side[:, None] + (off[:, None] + z * wide[:, None])[..., None] * nn[:, None]
    back = K["edge"] + (1 - K["edge"]) * np.exp(-((x / 0.75) ** 2))
    # Round the face they are the first thing one sees.
    face = 1 + K["face"] * ramp(2, 6, p[..., 2])
    tint = (lit(li, K["light"]) * face)[:, None] * back * K["bright"] * R.uniform(*K["tint"], (m, h, 1)) * (1 - 0.75 * tuck[:, None])
    print("light strands:", m, "about", np.median(long).round(1), "cm")
    flat = lambda a: a.reshape(m * h, *a.shape[2:])
    return dict(points=flat(q), normal=flat(np.broadcast_to(nn[:, None], q.shape)), tint=flat(tint), wide=R.uniform(0.6, 1.0, m * h), long=np.repeat(long, h))


def shade(head, q):
    """style.occlusion, for some points of each hair: what the drawing leaves of it changes slowly."""
    k = q.shape[1]
    some = np.linspace(0, k - 1, 7).round().astype(int)
    c = TUNING["cell"]
    lo = q.reshape(-1, 3).min(0) - 1
    size = np.ceil((q.reshape(-1, 3).max(0) + 1 - lo) / c).astype(int)
    seg = np.linalg.norm(np.diff(q, axis=1), axis=-1).ravel()
    mid = (q[:, :-1] + q[:, 1:]).reshape(-1, 3) / 2
    cell = np.ravel_multi_index(((mid - lo) / c).astype(int).T, size)
    grid = np.bincount(cell, seg, minlength=size.prod())
    dens = grid / np.percentile(grid[grid > 0], 85)
    cc = np.stack(np.unravel_index(np.arange(size.prod()), size), -1) * c + lo + c / 2
    dens = np.where(head.height(cc) < -0.15, 9, dens).astype(np.float32)
    p = q[:, some].reshape(-1, 3)
    nn = head.normal(p)
    f, a = (np.arange(26) + 0.5) / 26, np.arange(26) * 2.39996
    out = np.sqrt(1 - (1 - 2 * f) ** 2)
    dirs = np.c_[out * np.cos(a), 1 - 2 * f, out * np.sin(a)]

    def one(d):
        far = np.zeros(len(p), np.float32)
        for t in np.arange(0.35, 3.1, c):
            j = ((p + d * t - lo) / c).astype(int)
            ok = ((j >= 0) & (j < size)).all(1)
            far += np.where(ok, dens[np.ravel_multi_index(np.clip(j, 0, size - 1).T, size)], 0) * c
        w = np.clip(nn @ d * 0.6 + 0.4, 0, 1) * (1 + 0.4 * d[1])
        return w * np.exp(-style.TUNING["thick"] * far), w

    with ThreadPoolExecutor() as pool:
        a = list(pool.map(one, dirs))
    ao = (sum(x for x, _ in a) / sum(w for _, w in a)).reshape(-1, len(some))
    j = np.searchsorted(some, np.arange(k), side="right").clip(1, len(some) - 1)
    w = (np.arange(k) - some[j - 1]) / (some[j] - some[j - 1])
    return ao[:, j - 1] * (1 - w) + ao[:, j] * w


def traced(head, line, n, wide):
    """A loose strand along a drawn line: thick where it leaves the hair, open at the tip."""
    n, k, R = int(n), TUNING["points"], LOOSE
    # It comes out from under the hair, not out of bare skin.
    back = line[0] + np.array([[0.7, 0.7, -0.8], [1.3, 1.1, -2.2]]) * [np.sign(line[0][0]), 1, 1]
    line = np.concatenate([head.onto(back[1:]) + 0.3 * head.normal(back[1:]), head.onto(back[:1]) + 0.75 * head.normal(back[:1]), line])
    t0 = np.r_[0, np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))]
    t = np.linspace(0, 1, 60)
    mid = CubicSpline(t0 / t0[-1], line)(t)
    # No corner where the hidden part meets the drawn one.
    soft = np.stack([gaussian_filter1d(c, 5, mode="nearest") for c in mid.T], -1)
    mid = mid + (soft - mid) * ramp(0.4, 0.2, t)[:, None]
    # It never goes into the skin, and starts under the hair.
    for _ in range(3):
        mid = mid + head.normal(mid) * np.maximum(0.25 * ramp(0, 0.1, t) - head.height(mid), 0)[:, None]
    root = head.onto(mid[:1])[0]
    mid = mid + (root - mid[0]) * ramp(0.12, 0.0, t)[:, None]
    way = unit(np.gradient(mid, axis=0))
    a = unit(np.cross(way, [0.3, 0.1, 1.0]))
    b = np.cross(way, a)
    f, r = R.uniform(0, 2 * np.pi, n), wide * np.sqrt(R.random(n))
    loose = np.where(R.random(n) < 0.14, R.uniform(1.8, 4.0, n), 1)
    spread = (0.75 + 0.3 * np.cos(4 * np.pi * t + 9 * wide) + 0.2 * ramp(0.7, 1, t))[None]
    turn = f[:, None] + 1.6 * t[None] * 2 * np.pi
    rr = (r * loose)[:, None] * spread
    # It falls apart into a few finer ones that wind round each other.
    L = TUNING["loose"]
    part = R.integers(0, L["parts"], n)
    go, gone = R.uniform(0, 2 * np.pi, (2, L["parts"])), R.uniform(0.7, 1.3, L["parts"])
    away = L["apart"] * wide * ramp(0.05, 0.5, t)[None]
    wind = go[0][part][:, None] + 5.0 * gone[part][:, None] * t[None]
    rr = rr * L["thin"]
    p = (
        mid[None]
        + a[None] * (rr * np.cos(turn) + away * np.cos(wind))[..., None]
        + b[None] * (rr * np.sin(turn) + away * np.sin(wind + go[1][part][:, None]))[..., None]
    )
    end = np.clip(R.uniform(0.86, 1.0, n) * (0.55 + 0.45 * gone[part]), 0.5, 1.0)
    p = np.stack([np.stack([np.interp(np.linspace(0, e, k), t, pp[:, c]) for c in range(3)], -1) for e, pp in zip(end, p)])
    return dict(points=p, stray=R.random(n) < 0.6)


class Hers:
    def __init__(self, head, m):
        self.head, self.m = head, m
        self.skull = Cloud(m["PX"], m["PN"], m["PD"], m["PL"], m["PA"], m["PR"])
        self.ball = Cloud(m["BX"], m["BN"], m["BDir"], m["BL"], np.ones(len(m["BX"])), m["BR"])

    def high(self, p):
        """How far the outside of the hair stands off the skin there."""
        u, v, _, _ = Head.polar(p)
        a = np.pad(self.m["h"], ((0, 0), (3, 3)), mode="wrap")
        return map_coordinates(a, [(v + 15) / 0.1, (u + 180) * 2 + 3], order=1, mode="nearest")

    def inbun(self, p):
        return np.linalg.norm((p - self.m["bc"]) @ self.m["AX"].T / self.m["RB"], axis=-1)

    def over(self):
        """Over the head, out of the parting and into the bun."""
        stop = lambda q, hair: (hair < np.where(q[:, 2] < 1, 0.35, 0.5)) | (self.inbun(q) < 0.8) | self.atpart(q) | self.atear(q)
        free = ((self.inbun(self.skull.p) > 0.85) & ~self.atear(self.skull.p)).astype(float)
        g = strands(self.skull, TUNING["over"], stop, free, True)
        g["points"] = self.parted(g["points"] + g["normal"] * g["off"][..., None])
        top = locks(self.skull, TUNING["locks"], stop, free > 0, True)
        top["points"] = self.parted(top["points"])
        return g, top

    def parted(self, p):
        """The parting is a groove: hair begins at the skin there and rises on both sides."""
        q = p.reshape(-1, 3)
        x, y, z = q.T
        deep, wide = TUNING["groove"]
        groove = ramp(wide, 0.0, np.abs(x - part(z))) * ramp(7, 9.5, z) * ramp(164, 166, y)
        h = self.head.height(q)
        want = np.maximum(h * (1 - deep * groove), 0.12)
        return (q + self.head.normal(q) * (want - h)[:, None]).reshape(p.shape)

    def atpart(self, q):
        return (np.abs(q[:, 0] - part(q[:, 2])) < 0.04) & (q[:, 2] > 7) & (q[:, 1] > 164)

    def atear(self, q):
        """On and before the ears there is only skin."""
        front, top = TUNING["ear"]
        return (q[:, 2] > front) & (q[:, 1] < top) & (np.abs(q[:, 0]) > 5)

    def even(self, p):
        """What the light on the page takes from one place more than from another (calibrated against the drawing)."""
        if "PG" not in self.m:
            return np.ones(len(p))
        tree = cKDTree(np.concatenate([self.skull.p, self.ball.p]))
        gain = np.concatenate([self.m["PG"], self.m["BG"]])
        far, j = tree.query(p, k=3)
        return np.exp(gain[j].mean(1) * ramp(2.0, 0.8, far[:, 0]))

    def bun(self):
        g = strands(self.ball, TUNING["bun"], lambda q, hair: np.zeros(len(q), bool), 1.0)
        g["points"] = g["points"] + g["normal"] * g["off"][..., None]
        return g, locks(self.ball, TUNING["knot"], lambda q, hair: np.zeros(len(q), bool), True)

    def under(self):
        """What lies below: dark, from the skin to the bun."""
        K, k = TUNING["under"], TUNING["points"]
        p0, more = his.roots(self.head, K["scalp"]), his.roots(self.head, K["scalp"])
        d = his.inside(more)
        nape = his.roots(self.head, K["scalp"])
        nape = nape[(nape[:, 1] < K["nape"]) & (nape[:, 2] < 1)]
        p0 = np.concatenate([p0, more[(d > -0.25) & (d < 1.4) & (more[:, 2] > 3)][: K["young"]], nape])
        brow = (p0[:, 2] > 3) & (p0[:, 1] > 162)
        up = lambda p: p + self.head.normal(p) * self.high(p)[:, None]
        p0 = p0[((self.skull.look(up(p0))[4] > np.where(p0[:, 2] < 0, 0.12, 0.3)) | brow) & (self.inbun(p0) > 0.7)]
        n = len(p0)
        stop = lambda q, hair: (hair < np.where((q[:, 2] > 4) | (q[:, 2] < 1), 0.12, 0.45)) | (self.inbun(q) < 0.8) | self.atear(q)
        p, nn, li, gone = follow(self.skull, up(p0), np.full(n, K["long"]), stop)
        on = gone > np.where(p0[:, 2] > 3, *K["least"])
        p0, p, nn, li, gone, n = p0[on], p[on], nn[on], li[on], gone[on], on.sum()
        p, nn, li = spread([(p, p), (nn, nn), (li, li)], (np.zeros(n), gone), k)
        t = np.linspace(0, 1, k)[None] * np.maximum(gone, 0.5)[:, None]
        layer = R.uniform(*K["layer"], n)[:, None] * ramp(-0.4, 2.2, t)
        q = p.reshape(-1, 3)
        h = self.head.height(q)
        p = (q + self.head.normal(q) * (np.maximum(h * layer.ravel(), 0.1) - h)[:, None]).reshape(p.shape)
        p[:, 0] = p0
        sd = his.inside(p0)
        fine = 0.25 + 0.75 * np.clip(sd / 2.2, 0, 1)
        return dict(points=p, tint=np.broadcast_to(R.uniform(*K["tint"], n)[:, None], p.shape[:2]), wide=fine, sd=sd, long=gone)

    def away(self, over, bun):
        """Single hairs that got away: they leave the others in a wide bend and come back."""
        K, k = TUNING["away"], TUNING["points"]
        t = np.linspace(0, 1, k)[None]
        out = []
        for g, n in ((over, K["n"]), (bun, K["bun"])):
            # Those on the outline of the head are the ones that show: high up, and all over the bun.
            i = R.choice(np.flatnonzero(g["long"] > np.percentile(g["long"], 40)), n, replace=False)
            p, nn = gaussian_filter1d(g["points"][i], 2.0, axis=1, mode="nearest"), g["normal"][i]
            side = unit(np.cross(nn, unit(np.gradient(p, axis=1))))
            far, lean = R.uniform(*K["far"], (n, 1)) ** 1.5, R.normal(0, 0.6, (n, 1))
            bend = np.sin(np.pi * t) ** 1.5
            ph, every = R.uniform(0, 6.28, (n, 1)), R.uniform(1.0, 2.4, (n, 1))
            wave = R.uniform(*K["waves"], (n, 1)) * np.sin(2 * np.pi * every * t + ph) * bend
            q = p + nn * (0.35 * ramp(0, 0.15, t) * ramp(1, 0.85, t) + far * bend + wave)[..., None] + side * (lean * far * bend + wave)[..., None]
            out.append(dict(points=q, tint=np.broadcast_to(R.uniform(*K["tint"], n)[:, None], (n, k)), wide=np.full(n, K["wide"]), long=g["long"][i]))
        return out


if __name__ == "__main__":
    head = Head(sys.argv[1])
    m = dict(np.load(sys.argv[3]))
    her = Hers(head, m)
    under, (over, top), (bun, knot) = her.under(), her.over(), her.bun()
    parts = [under, over, top, bun, knot, *her.away(over, bun)]
    loose = TUNING["loose"]
    lines = {k[2:]: m[k] for k in m if k.startswith("s_")}
    hang = [traced(head, v, *m["m_" + k]) for k, v in lines.items() if k not in loose["skip"]]
    for k, move, much, wide in TUNING["beside"]:
        hang.append(traced(head, lines[k][: int(len(lines[k]) * much)] + move, 45, wide))
    for g in hang:
        n = len(g["points"])
        parts.append(
            dict(
                points=g["points"],
                tint=np.broadcast_to(loose["tint"] * R.uniform(0.6, 1.4, n)[:, None], (n, TUNING["points"])),
                wide=np.where(g["stray"], 0.55, 0.9),
            )
        )
    q = np.concatenate([p["points"] for p in parts])
    tint = np.concatenate([p["tint"] for p in parts])
    wide = np.concatenate([p["wide"] for p in parts])
    print([len(p["points"]) for p in parts], "longest step", np.linalg.norm(np.diff(q, axis=1), axis=-1).max().round(2))
    tint = tint * her.even(q.reshape(-1, 3)).reshape(tint.shape)
    order = R.permutation(len(q))
    q, tint, wide = q[order], tint[order], wide[order]
    ao = shade(head, q) ** TUNING["shade"] * tint
    ao = TUNING["knee"] * np.tanh(ao / TUNING["knee"])
    print("light", np.percentile(ao, [5, 25, 50, 75, 95, 99]).round(2))
    # style.pack makes a hair's width from these two.
    style.pack(sys.argv[2], head, dict(sd=2.2 * (wide - 0.2) / 0.8, stray=np.zeros(len(q), bool)), q, ao)
