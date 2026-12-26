"""
Her hair: brown, wavy, swept back from a loose parting into a low bun, with strands falling round the face.
python groom.py head.json haircut.bin [hairmap.npz]
head.json is the resting head (`her.head()` in look.js), hairmap.npz the hair of a drawing (flow.py); without it she gets waves of her own.
Uses the head, the light through the hair and the packing of ../hair. Units are centimetres; x is her left, z is forward.
"""
import sys
from pathlib import Path

import numpy as np
from scipy.interpolate import CubicSpline
from scipy.ndimage import gaussian_filter1d
from scipy.ndimage import map_coordinates
from scipy.spatial import cKDTree

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "hair"))
import groom as his  # noqa: E402
import style  # noqa: E402
from groom import Head, noise, ramp, unit  # noqa: E402

TUNING = dict(
    seed=7,
    points=32,
    scalp=20000,
    young=9000,
    part=-1.0,  # where the hair parts, a little to her right
    lock=1.6,  # distance between locks
    high=dict(front=1.7, top=3.1, side=2.6, back=3.5, nape=0.7),  # how far the outermost hair stands off the skin
    tie=(2.4, 158.6),  # x and y of the knot
    bun=dict(at=(2.6, 157.3), back=3.0, big=4.0, rope=1.35, ropes=8, strands=13000, flat=1.0),
    wave=dict(every=(7.0, 11.0), size=1.15),
    gather=0.8,  # how far a lock closes round its leader
    frizz=0.012,
    stray=0.012,
    wisps=dict(n=1700, away=(0.2, 1.2), curl=(0.1, 0.35), every=(5.0, 9.0), tint=(0.8, 2.2)),  # short hairs that got away: how far, how curly, how light
    # The same, along the drawn hair: how closely locks stand, how deep they lie, waves of their own, what light and dark do.
    flow=dict(
        middle=(-0.4, 2.2),
        fore=0.9,  # how much further the first hairs over the forehead stand off (cm)
        calm=0.75,  # and how much less in the middle
        front=(1.7, -1.0, 6.0),  # how much lighter it is round the face, and from where to where (z)
        shade=(0.6, 0.8),  # how much of the shade between hairs counts, and how light it all is
        beside=[
            ("A", (0.25, 0.1, -0.45), 0.6, 0.07),
            ("A", (0.5, 0.2, -1.0), 0.45, 0.08),
            ("A", (0.8, 0.1, -1.6), 0.7, 0.06),
            ("B", (0.2, 0.0, -0.6), 0.5, 0.08),
        ],
        skip=("E",),  # this one hangs over the ear, which the drawn side view shows free
        under=0.42,  # the light that is left to the hair below the locks on top
        below=0.72,  # and how high it stands, against the drawn outline
        ropes=dict(
            **dict(gap=(0.8, 1.9), hairs=80, wide=(0.28, 0.66), flat=0.42, lift=0.1, turn=1.4, late=0.09, bare=1.3),
            **dict(layer=(0.68, 0.9), every=(6.0, 9.5), wave=0.95, tint=(0.7, 2.6), edge=0.2, drawn=0.8),
        ),
        round=(1.5, 1.1),  # the light in the middle of a lock, and how much of it its edges lose
        loose=dict(parts=4, apart=1.7, thin=0.45, tint=0.7),
        **dict(lock=0.95, low=0.2, out=0.6, wave=0.32, steps=68, long=32.0, relief=0.8, sink=0.2, gather=0.92, tint=(0.6, 1.7), light=3.6),
        bun=dict(strands=14000, long=9.0, deep=0.35, relief=0.1, under=0.22, bright=1.7),
    ),
    tint=(0.5, 1.25),  # the light one lock keeps against the next
)
R = np.random.default_rng(TUNING["seed"])
# The hairline as (degrees round the head from the front, height).
his.LINE = np.array(
    [
        (0, 168.7), (10, 168.5), (17, 168.1), (24, 167.1), (34, 165.6), (46, 163.6), (56, 161.8), (66, 161.0),
        (74, 160.6), (80, 161.4), (85, 162.8), (92, 162.6), (98, 160.2), (103, 157.8), (108, 155.8), (115, 154.2), (140, 152.4), (180, 151.6),
    ]
)  # fmt: skip
# Strands that fall loose: from (x, y on the hairline), how long, how far they stand off, sideways drift, hairs, thickness.
LOOSE = [
    dict(at=(3.9, 167.2), long=25, off=0.7, out=0.12, back=0.3, n=120, wide=0.2, ph=2.6, curl=(11.0, 1.0)),
    dict(at=(4.4, 166.2), long=23, off=0.5, out=0.15, back=0.36, n=70, wide=0.14, ph=0.2, curl=(12.0, 1.15)),
    dict(at=(5.6, 164.0), long=19, off=0.5, out=0.08, back=0.22, n=60, wide=0.13, ph=3.8, curl=(10.0, 0.9)),
    dict(at=(-4.4, 166.4), long=25, off=1.6, out=0.2, n=190, wide=0.34, ph=1.2, curl=(10.5, 1.15)),
    dict(at=(-5.0, 165.2), long=24, off=1.9, out=0.16, n=150, wide=0.3, ph=2.4, curl=(11.5, 1.2)),
    dict(at=(-5.8, 163.8), long=21, off=1.4, out=0.12, n=130, wide=0.28, ph=3.9, curl=(9.5, 1.0)),
    dict(at=(-3.6, 167.4), long=21, off=1.2, out=0.26, n=45, wide=0.12, ph=0.0, curl=(9.0, 0.9)),
    dict(at=(-5.2, 165.0), long=27, off=1.1, out=0.1, n=60, wide=0.15, ph=5.0, curl=(12.0, 1.0)),
    dict(at=(7.0, 161.6), long=13, off=0.4, out=0.04, n=45, wide=0.14, ph=1.0),
    dict(at=(-7.0, 161.6), long=14, off=0.5, out=0.05, n=50, wide=0.16, ph=2.0),
]


def resample(path, k):
    """Every path at k points, evenly spaced along it. path: strands, steps, 3."""
    d = np.linalg.norm(np.diff(path, axis=1), axis=-1)
    s = np.c_[np.zeros(len(path)), np.cumsum(d, 1)]
    out = np.empty((len(path), k, 3))
    for i in range(len(path)):
        t = np.linspace(0, s[i, -1], k)
        for c in range(3):
            out[i, :, c] = np.interp(t, s[i], path[i, :, c])
    return out


def leaders(p, gap):
    """Splits points into locks. For each point, the number of the one that leads it."""
    taken, lead, tree = np.zeros(len(p), bool), [], cKDTree(p)
    for i in R.permutation(len(p)):
        if not taken[i]:
            lead.append(i)
            taken[tree.query_ball_point(p[i], gap * R.uniform(0.6, 1.35))] = True
    lead = np.array(lead)
    q = p + 0.3 * np.stack([noise(p, 0.6, k) for k in (1.0, 5.0, 9.0)], -1)
    near = cKDTree(p[lead]).query(q)[1]
    near[lead] = np.arange(len(lead))
    return lead, near


def swept(head):
    """From the scalp over the head to the knot."""
    T = TUNING
    # Young fine hair makes the hairline soft: more of it there than on his head.
    p0 = his.roots(head, T["scalp"])
    more = his.roots(head, T["scalp"])
    d = his.inside(more)
    p0 = np.concatenate([p0, more[(d > -0.25) & (d < 1.4) & (more[:, 2] > 3)][: T["young"]]])
    n = len(p0)
    lead, near = leaders(p0, T["lock"])
    own = lambda lo, hi: R.uniform(lo, hi, len(lead))[near]
    n0 = head.normal(p0)
    sd = his.inside(p0)
    x, y, z = p0.T
    side = np.where(x > T["part"], 1.0, -1.0)
    tie = head.onto(np.array([[T["tie"][0], T["tie"][1], -9.0]]))[0]
    # Top hair first falls to its side, then turns back. The lower and further back, the more directly it goes.
    first = ramp(166.5, 170.0, y) * ramp(-3.0, 5.0, z)
    first = np.maximum(first, 0.75 * ramp(5, 8.5, z))
    turn = own(6.0, 13.0) * (0.35 + 0.65 * first)  # cm before it has turned back
    fan = R.normal(0, 0.3, len(lead))[near]
    layer = own(0.3, 1.0) * R.uniform(0.88, 1.06, n)
    stray = R.random(n) < T["stray"]
    layer = np.where(stray, layer * R.uniform(1.0, 1.3, n), layer)
    every, ph = own(*T["wave"]["every"]), own(0, 6.28)
    size = T["wave"]["size"] * own(0.5, 1.5)
    ds, steps = 0.62, 64
    s, h = head.onto(p0), np.zeros(n)
    done = np.zeros(n, bool)
    path = [p0 - 0.08 * n0]
    gone = np.zeros(n)
    for _ in range(steps):
        nn = head.normal(s)
        to = tie + np.c_[R.normal(0, 0.0, n), np.zeros(n), np.zeros(n)] - s
        far = np.linalg.norm(to, axis=1)
        done |= far < 1.6
        w = ramp(0.0, 1.0, gone / turn)[:, None]
        # By the parting it goes back more than sideways, or a deep notch opens there.
        over = ramp(0.0, 4.5, np.abs(s[:, 0] - T["part"]))
        fall = np.stack([side * (0.08 + 0.87 * over), -0.75 * over, -1.0 + 0.6 * over], -1)
        # The first hairs of the forehead lie along the hairline, away from the parting, and stand up a little at first.
        temple = ramp(3.5, 6.0, np.abs(x)) * ramp(159.5, 162.5, y)
        edge = 0.85 * (ramp(2.8, 0.5, sd) * ramp(3.0, 5.5, z) * ramp(5.0 + 2 * temple, 1.5 + 2 * temple, gone))[:, None]
        lift = 0.45 * ramp(1.8, 0.0, gone)
        fall = fall * (1 - edge) + np.stack([side * ramp(0.0, 2.0, np.abs(s[:, 0] - T["part"])) * (1 - 0.6 * temple), lift - (0.5 + 0.7 * temple) * over, -0.35 - 0.6 * (1 - over)], -1) * edge
        d = unit(fall) * (1 - w) + unit(to + np.c_[0 * x, 0.12 * far, 0 * x]) * w
        d = unit(d - nn * (d * nn).sum(1, keepdims=True))
        across = np.cross(nn, d)
        # Locks lie a little fanned out, and find each other at the knot.
        d = unit(d + across * (fan * ramp(3, 14, far))[:, None])
        go = np.where(done, 0, np.minimum(ds, far * 0.4))
        s = np.where(done[:, None], s, head.onto(s + d * go[:, None]))
        gone += go
        near_knot = ramp(1.5, 9, far)
        H = T["high"]
        up, behind = ramp(163, 170.5, s[:, 1]), ramp(3.5, -3.0, s[:, 2])
        high = H["side"] * (1 - up) + H["top"] * up
        high = high * (1 - behind) + H["back"] * behind
        high = high + (H["front"] - high) * ramp(7.0, 10.5, s[:, 2])
        high = high + (H["nape"] - high) * ramp(160.5, 155.0, s[:, 1])
        want = high * layer * ramp(-0.9, 2.6, gone) * (0.55 + 0.45 * near_knot) + 0.25
        h = h + np.clip(want - h, -0.5 * go, 1.0 * go)
        a = 2 * np.pi * gone / every + ph
        k = size * ramp(1.5, 7, gone) * (0.25 + 0.75 * near_knot)
        nn = head.normal(s)
        q = s + nn * (h + 0.6 * k * np.cos(a) + 0.12)[:, None] + np.cross(nn, d) * (k * np.sin(a))[:, None]
        q += nn * np.maximum(0.12 - head.height(q), 0)[:, None]
        path.append(np.where(done[:, None], path[-1], q))
    p = resample(np.stack(path, 1), T["points"])
    # A lock closes round its leader.
    t = np.linspace(0, 1, T["points"])
    close = (T["gather"] * ramp(0.05, 0.45, t))[None, :, None] * np.where(stray, 0.2, 1)[:, None, None]
    apart = np.linalg.norm(p[:, -4] - p[lead][near][:, -4], axis=1)
    close = close * ramp(5, 2, apart)[:, None, None] * ramp(0.3, 2.0, sd)[:, None, None]
    p = p + (p[lead][near] - p) * close
    return dict(points=p, sd=sd, stray=stray, tint=own(*T["tint"])), tie


def bun(head, tie):
    """Thick wavy ropes laid round each other, loosely."""
    B, k = TUNING["bun"], TUNING["points"]
    skin = head.onto(np.array([[*B["at"], -9.0]]))[0]
    out = unit(head.normal(skin[None]))[0]
    mid = skin + out * B["back"]
    a = unit(np.cross([0, 1, 0], out))
    b = np.cross(out, a)
    all_, sd, tint = [], [], []
    each = B["strands"] // B["ropes"]
    for j in range(B["ropes"]):
        # Rings on a ball, from the head outwards, each tilted its own way.
        lift = [-1.6, 0.2, 2.6, 1.4, -0.7, 2.0, 0.9, -0.2][j % 8]
        big = np.sqrt(max(B["big"] ** 2 - (1.15 * lift) ** 2, 0.8)) * [1.0, 0.95, 0.8, 0.95, 1.0, 0.45, 0.6, 0.75][j % 8]
        lean = R.normal(0, 0.3, 2)
        start = j * 2.2 + R.uniform(-0.3, 0.3)
        # Each hair is seen for part of the way round, so that all have about the same length.
        u0 = R.uniform(0, 1, each)
        span = R.uniform(0.75, 1.0, each) * 14.0 / (2 * np.pi * big)
        t = u0[:, None] + span[:, None] * np.linspace(0, 1, k)[None] / 1.0
        g = start + 2 * np.pi * t
        wob = 1 + 0.10 * np.sin(2 * g + j) + 0.06 * np.sin(3 * g + 2.1 * j)
        ca, sa = np.cos(g), np.sin(g)
        ring = (a[None, None] * ca[..., None] + b[None, None] * sa[..., None]) * (big * wob)[..., None]
        tilt = out[None, None] * ((lean[0] * ca + lean[1] * sa) * big + lift + 0.25 * np.sin(2 * g + 1.7 * j))[..., None]
        way = unit(a[None, None] * ca[..., None] + b[None, None] * sa[..., None])
        r = B["rope"] * (0.8 + 0.25 * np.sin(1.5 * g + j)) * np.sqrt(R.uniform(0.15, 1, each))[:, None]
        # Smaller strands inside the rope, and the rope's own twist.
        f = R.uniform(0, 2 * np.pi, each)
        f = np.round(f / 0.7) * 0.7 + (f - np.round(f / 0.7) * 0.7) * 0.4
        tw = f[:, None] + 1.15 * g + 0.12 * np.sin(4 * g + f[:, None] * 3)
        q = mid + ring + tilt + way * (r * np.cos(tw))[..., None] + out[None, None] * (r * np.sin(tw) * B["flat"])[..., None]
        tint.append(np.interp(np.round(f / 0.7) % 9, np.arange(9), R.permutation(np.linspace(*TUNING["tint"], 9))))
        flat = q.reshape(-1, 3)
        low = np.maximum(0.25 - head.height(flat), 0)
        q = (flat + head.normal(flat) * low[:, None]).reshape(q.shape)
        all_.append(q)
        sd.append(np.full(each, 3.0))
    p = np.concatenate(all_)
    return dict(points=p, sd=np.concatenate(sd), stray=R.random(len(p)) < 0.04, tint=np.concatenate(tint))


class Flow:
    """The hair as it was drawn (flow.py): how far it stands off, which way it lies, how light it is, on a grid round the head."""

    def __init__(self, path):
        self.m = dict(np.load(path))
        self.size = self.m["h"].shape

    def at(self, name, p):
        u, v, _, _ = Head.polar(p)
        c = [(v + 15) / 0.1, (u + 180) * 2 + 3]
        a = self.m[name]
        a = a[..., None] if a.ndim == 2 else a
        a = np.pad(a, ((0, 0), (3, 3), (0, 0)), mode="wrap")
        q = np.stack([map_coordinates(a[..., k], c, order=1, mode="nearest") for k in range(a.shape[-1])], -1)
        return q[:, 0] if q.shape[1] == 1 else q

    def inbun(self, p):
        return np.linalg.norm((p - self.m["bc"]) @ self.m["AX"].T / self.m["RB"], axis=-1)


def followed(head, flow, guides=None):
    """From the scalp along the drawn direction until the hair goes into the bun. With `guides`, only from those places: the middles of the locks on top."""
    T, F = TUNING, TUNING["flow"]
    if guides is None:
        p0 = his.roots(head, T["scalp"])
        more = his.roots(head, T["scalp"])
        d = his.inside(more)
        p0 = np.concatenate([p0, more[(d > -0.25) & (d < 1.4) & (more[:, 2] > 3)][: T["young"]]])
        # At the forehead the hairline says where hair grows: the drawn hair there hangs over its own roots.
        brow = (p0[:, 2] > 3) & (p0[:, 1] > 162)
        p0 = p0[((flow.at("allow", p0) > 0.3) | brow) & (flow.inbun(p0) > 0.7)]
    else:
        p0 = guides
    n = len(p0)
    lead, near = leaders(p0, F["lock"]) if guides is None else (np.arange(n), np.arange(n))
    own = lambda lo, hi: R.uniform(lo, hi, len(lead))[near]
    sd = his.inside(p0)
    layer = (F["low"] + (1 - F["low"]) * own(0, 1) ** F["out"]) * R.uniform(0.86, 1.0, n)
    layer = layer * F["below"]
    stray = R.random(n) < T["stray"]
    layer = np.where(stray, 1.0 + R.uniform(0.0, 0.1, n), layer)
    every, ph, size = own(*T["wave"]["every"]), own(0, 6.28), F["wave"] * own(0.4, 1.4)
    if guides is not None:
        K = F["ropes"]
        layer, stray = R.uniform(*K["layer"], n), np.zeros(n, bool)
        every, size = own(*K["every"]), K["wave"] * own(0.5, 1.2)
    s, done, gone = head.onto(p0), np.zeros(n, bool), np.zeros(n)
    h = np.zeros(n)
    fore = ramp(3, 7, p0[:, 2]) * ramp(164.5, 166.5, p0[:, 1])
    # Less in the middle, where one sees the hairs from their ends.
    up = F["fore"] * fore * (1 - F["calm"] * np.exp(-(((p0[:, 0] - F["middle"][0]) / 1.6) ** 2)))
    way = flow.at("D", s)
    path = [p0 - 0.08 * head.normal(p0)]
    ds = 0.5
    for _ in range(F["steps"]):
        nn = head.normal(s)
        d = flow.at("D", s)
        # At the middle of the forehead it goes straight back, or a notch opens there.
        mid = (ramp(F["middle"][1], 0.3, np.abs(s[:, 0] - F["middle"][0])) * ramp(165, 167.5, s[:, 1]) * ramp(-4, 1, s[:, 2]))[:, None] * (guides is None)
        d = d * (1 - mid) + np.array([0.0, 0.35, -1.0]) * mid
        # Where hair was not drawn (the ear, the cheek) it goes round.
        a0 = flow.at("allow", s)
        e1 = unit(np.cross(nn, d))
        side = flow.at("allow", head.onto(s + 0.5 * e1)) - flow.at("allow", head.onto(s - 0.5 * e1))
        ahead = flow.at("allow", head.onto(s + 0.8 * d))
        d = d + e1 * (np.sign(side) * ramp(0.75, 0.3, np.minimum(a0, ahead)) * 1.6)[:, None]
        way = unit(0.35 * way + 0.65 * unit(d))
        way = unit(way - nn * (way * nn).sum(1, keepdims=True))
        go = np.where(done, 0, ds)
        s = np.where(done[:, None], s, head.onto(s + way * go[:, None]))
        gone += go
        # Over the forehead it rises at once and stands forward of the hairline.
        want = np.maximum(flow.at("h", s) + F["relief"] * flow.at("lu", s).clip(-1, 1) - F["sink"], 0.1)
        want = (want + up * ramp(7, 1, gone)) * layer * ramp(-0.6, 2.4 - 1.4 * fore, gone) + 0.12
        h = h + np.clip(want - h, -0.5 * ds, (0.9 + 1.1 * fore) * ds)
        a = 2 * np.pi * gone / every + ph
        k = size * ramp(1.5, 6, gone)
        q = s + head.normal(s) * (h + 0.4 * k * np.cos(a))[:, None] + np.cross(nn, way) * (k * np.sin(a))[:, None]
        path.append(np.where(done[:, None], path[-1], q))
        done |= (flow.inbun(q) < 0.78) | (gone > F["long"])
    p = resample(np.stack(path, 1), T["points"])
    if guides is not None:
        return p, flow.at("lu", p.reshape(-1, 3)).reshape(p.shape[:2])
    t = np.linspace(0, 1, T["points"])
    close = (F["gather"] * ramp(0.1, 0.5, t))[None, :, None] * np.where(stray, 0.1, 1)[:, None, None]
    apart = np.linalg.norm(p - p[lead][near], axis=2).max(1)
    close = close * ramp(3.0, 1.0, apart)[:, None, None] * ramp(0.3, 2.0, sd)[:, None, None]
    p = p + (p[lead][near] - p) * close
    lu = flow.at("lu", p.reshape(-1, 3)).reshape(p.shape[:2])
    # A lock is round: its edges lie in the shade.
    edge = np.linalg.norm(p0 - p0[lead][near], axis=1) / F["lock"]
    more, *front = F["front"]
    lu = lu + np.log(1 + more * ramp(*front, p[..., 2])) / F["light"]
    round_ = F["round"][0] - F["round"][1] * edge.clip(0, 1)
    return dict(points=p, sd=sd, stray=stray, tint=F["under"] * (own(*F["tint"]) * round_)[:, None] * np.exp(F["light"] * lu)), None


def ropes(head, flow):
    """The locks one sees: thick soft strands that lie over the others, swing from side to side and catch the light along their backs."""
    T, F = TUNING, TUNING["flow"]
    K = F["ropes"]
    q = his.roots(head, 6000)
    d = his.inside(q)
    q = q[(flow.inbun(q) > 0.75) & ((flow.at("allow", q) > 0.5) | ((q[:, 2] > 3) & (q[:, 1] > 163))) & (d > 0.15)]
    # None in the middle over the forehead: they would stand up there like a tuft.
    q = q[(np.abs(q[:, 0] - F["middle"][0]) > K["bare"]) | (q[:, 2] < 1)]
    # Closer together along the face than on top.
    d = his.inside(q)
    taken, at = np.zeros(len(q), bool), []
    tree = cKDTree(q)
    for i in np.argsort(d + R.uniform(0, 3, len(q))):
        if not taken[i]:
            at.append(i)
            taken[tree.query_ball_point(q[i], K["gap"][0] + (K["gap"][1] - K["gap"][0]) * ramp(0.5, 5, d[i]))] = True
    mid, lu = followed(head, flow, q[at])
    m, k, n = len(mid), T["points"], K["hairs"]
    # Soft bends only: the ends stay where they are.
    mid = gaussian_filter1d(mid, 1.6, axis=1, mode="nearest") + (mid[:, :1] - gaussian_filter1d(mid, 1.6, axis=1, mode="nearest")[:, :1]) * ramp(0.15, 0, np.linspace(0, 1, k))[None, :, None]
    t = np.linspace(0, 1, k)
    way = unit(np.gradient(mid, axis=1))
    nn = head.normal(mid.reshape(-1, 3)).reshape(mid.shape)
    side = unit(np.cross(nn, way))
    nn = np.cross(way, side)
    wide = R.uniform(*K["wide"], m)[:, None] * (0.2 + 0.8 * np.sin(np.pi * t**0.8) ** 0.7)[None]
    # Close in the middle, with single hairs further out.
    f, r = R.uniform(0, 2 * np.pi, (m, n)), np.sqrt(R.random((m, n))) * np.where(R.random((m, n)) < 0.18, R.uniform(1.0, 2.2, (m, n)), 1)
    turn = f[..., None] + (R.normal(0, K["turn"], m)[:, None] * t[None])[:, None]
    x, z = r[..., None] * np.cos(turn), r[..., None] * np.sin(turn)
    p = mid[:, None] + (x * wide[:, None])[..., None] * side[:, None] + (z * wide[:, None] * K["flat"] + K["lift"] * ramp(0, 0.3, t))[..., None] * nn[:, None]
    # Light along the back, dark at the edges, and what the drawing has there.
    more, *front = F["front"]
    lu = lu + np.log(1 + more * ramp(*front, mid[..., 2])) / (F["light"] * K["drawn"])
    back = np.exp(-((x / 0.55) ** 2)) * (0.6 + 0.4 * z)
    own = R.uniform(*K["tint"], (m, 1, 1)) * R.uniform(0.75, 1.2, (m, n, 1))
    tint = own * (K["edge"] + (1 - K["edge"]) * back) * np.exp(F["light"] * K["drawn"] * lu)[:, None]
    p, tint = p.reshape(-1, k, 3), tint.reshape(-1, k)
    # They don't all begin at one place, or a lock looks cut off at the hairline.
    late = R.uniform(0, K["late"], len(p))[:, None]
    go = (late + (1 - late) * t) * (k - 1)
    i = np.minimum(go.astype(int), k - 2)
    f, row = go - i, np.arange(len(p))[:, None]
    p = p[row, i] * (1 - f)[..., None] + p[row, i + 1] * f[..., None]
    p[:, 0] = head.onto(p[:, 0])
    print("locks on top:", m)
    return dict(points=p, sd=np.full(len(p), 3.0), stray=R.random(len(p)) < 0.02, tint=tint)


def coiled(flow):
    """The bun: hairs laid along the drawn direction, over a ball."""
    B, k, m = TUNING["flow"]["bun"], TUNING["points"], flow.m
    n = B["strands"]
    tree = cKDTree(m["BX"])
    at = m["BX"][R.integers(0, len(m["BX"]), n)] + R.normal(0, 0.12, (n, 3))
    deep = 1 - B["deep"] * R.random(n) ** 1.6
    put = lambda q: m["bc"] + ((x := (q - m["bc"]) @ m["AX"].T / m["RB"]) / np.linalg.norm(x, axis=1, keepdims=True) * m["RB"]) @ m["AX"]
    half = R.uniform(0.6, 1.0, n) * B["long"] / 2
    ds = half / (k / 2)
    both, lights = [], []
    for way in (-1.0, 1.0):
        q, last, line, li = put(at), None, [], []
        for _ in range(k // 2):
            j = tree.query(q, k=4)[1]
            d = m["BDir"][j[:, 0]][:, None] * np.sign((m["BDir"][j] * m["BDir"][j[:, :1]]).sum(-1, keepdims=True)) * m["BDir"][j] * 0 + m["BDir"][j]
            ref = d[:, 0] * way if last is None else last
            d = unit((d * np.sign((d * ref[:, None]).sum(-1, keepdims=True))).sum(1))
            last = unit(d + 0.5 * ref)
            line.append(q)
            li.append(m["BL"][j].mean(1))
            q = put(q + last * ds[:, None])
        both.append(np.stack(line, 1))
        lights.append(np.stack(li, 1))
    p = np.concatenate([both[0][:, ::-1], both[1]], 1)
    lu = np.concatenate([lights[0][:, ::-1], lights[1]], 1)
    # Lighter locks lie further out, and the ends go under.
    t = np.linspace(-1, 1, k)
    r = deep[:, None] * (1 + B["relief"] * lu.clip(-1, 1)) - B["under"] * np.abs(t)[None] ** 3
    p = m["bc"] + (p - m["bc"]) * r[..., None]
    return dict(points=p, sd=np.full(n, 3.0), stray=R.random(n) < 0.03, tint=B["bright"] * R.uniform(*TUNING["flow"]["tint"], n)[:, None] * np.exp(TUNING["flow"]["light"] * lu))


def traced(head, line, n, wide):
    """A loose strand along a drawn line: thick where it leaves the hair, open at the tip."""
    n, k = int(n), TUNING["points"]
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
    L = TUNING["flow"]["loose"]
    part = R.integers(0, L["parts"], n)
    go, gone = R.uniform(0, 2 * np.pi, (2, L["parts"])), R.uniform(0.7, 1.3, L["parts"])
    away = L["apart"] * wide * ramp(0.05, 0.5, t)[None]
    wind = go[0][part][:, None] + 5.0 * gone[part][:, None] * t[None]
    rr = rr * L["thin"]
    p = mid[None] + a[None] * (rr * np.cos(turn) + away * np.cos(wind))[..., None] + b[None] * (rr * np.sin(turn) + away * np.sin(wind + go[1][part][:, None]))[..., None]
    end = np.clip(R.uniform(0.86, 1.0, n) * (0.55 + 0.45 * gone[part]), 0.5, 1.0)
    p = np.stack([np.stack([np.interp(np.linspace(0, e, k), t, pp[:, c]) for c in range(3)], -1) for e, pp in zip(end, p)])
    return dict(points=p, sd=np.full(n, 2.0), stray=R.random(n) < 0.6, tint=np.full(n, L["tint"]))


def hanging(head, at, long, off, out, n, wide, ph, curl=(9.0, 0.6), back=0.12):
    """A thin lock that falls loose from the hairline."""
    k = TUNING["points"]
    z = 12.0
    p0 = head.onto(np.array([[at[0], at[1], z]]), 0.0)
    if abs(at[0]) > 5:
        p0 = head.onto(np.array([[at[0] * 1.3, at[1], 6.0]]))
    # The hairline of a round head is higher here than it looks from the front.
    for _ in range(60):
        if his.inside(p0)[0] > 0.9:
            break
        p0 = head.onto(p0 + np.array([[0, 0.12, -0.05]]))
    root = head.onto(p0 + R.normal(0, 0.4, (n, 3)) * [1, 0.5, 1])
    s = np.sign(at[0])
    ds = long / 40
    q = p0[0].copy()
    mid = [q.copy()]
    v = unit(head.normal(p0)[0] * 0.55 + np.array([0.8 * s, 0.1, 0.05]))
    for _ in range(40):
        v = unit(v * 0.78 + 0.22 * np.array([s * out, -1.0, -back]))
        q = q + v * ds
        hh = head.height(q[None])[0]
        room = off * 0.55 if q[1] > 151 else 0.4
        if hh < room and q[1] > 149:
            q = q + head.normal(q[None])[0] * (room - hh)
        mid.append(q.copy())
    mid = np.array(mid)
    t = np.linspace(0, 1, len(mid))
    a = 2 * np.pi * t * long / curl[0] + ph
    amp = curl[1] * ramp(0.12, 0.6, t)
    outw = unit(np.c_[mid[:, 0], 0 * t, mid[:, 2] - 2.6])
    along = np.cross(outw, [0, 1, 0])
    mid = mid + outw * (0.8 * amp * np.cos(a))[:, None] + along * (amp * np.sin(a))[:, None]
    # Around it the hairs, close together in the middle and open at the tip.
    f, r = R.uniform(0, 2 * np.pi, n), wide * np.sqrt(R.random(n))
    loose = np.where(R.random(n) < 0.12, R.uniform(1.8, 3.5, n), 1)
    spread = (0.55 + 0.35 * np.cos(3 * np.pi * t) + 0.5 * ramp(0.7, 1, t))[None]
    turn = f[:, None] + 2.2 * t[None] * 2 * np.pi
    rr = (r * loose)[:, None] * spread
    p = mid[None] + outw[None] * (rr * np.cos(turn))[..., None] + along[None] * (rr * np.sin(turn))[..., None]
    keep = ramp(0.0, 0.14, t)[None, :, None]
    p = (p - mid[0] + root[:, None]) * (1 - keep) + p * keep
    p = resample(p, 60)
    end = R.uniform(0.72, 1.0, n)
    p = np.stack([np.stack([np.interp(np.linspace(0, e, k), np.linspace(0, 1, 60), pp[:, c]) for c in range(3)], -1) for e, pp in zip(end, p)])
    return dict(points=p, sd=np.full(n, 2.2), stray=R.random(n) < 0.5, tint=np.full(n, 0.65))


def wisps(head, g):
    """Short hairs that got away: at the hairline, over the crown and at the nape."""
    W = TUNING["wisps"]
    k, n = TUNING["points"], W["n"]
    i = R.choice(len(g["points"]), n, replace=False, p=(w := np.exp(-g["sd"] / 2.5) + 0.12) / w.sum())
    p = g["points"][i].copy()
    m = R.integers(8, 15, n)
    cut = np.stack([np.stack([np.interp(np.linspace(0, e, k), np.arange(k), pp[:, c]) for c in range(3)], -1) for e, pp in zip(m, p)])
    t = np.linspace(0, 1, k)[None, :, None]
    nn = head.normal(cut[:, 0])[:, None]
    away = R.uniform(*W["away"], n)[:, None, None]
    lean = R.normal(0, 0.7, (n, 1, 3))
    cut = cut + (nn * away + lean) * t**2 + np.array([0, -1.0, 0]) * t**3 * R.uniform(0, 1.5, n)[:, None, None]
    # They curl.
    long = np.linalg.norm(np.diff(cut, axis=1), axis=-1).sum(1)
    a = 2 * np.pi * t[..., 0] * (long / R.uniform(*W["every"], n))[:, None] + R.uniform(0, 6.28, n)[:, None]
    side = unit(np.cross(nn, unit(np.gradient(cut, axis=1))))
    curl = (R.uniform(*W["curl"], n)[:, None] * t[..., 0])[..., None]
    cut = cut + curl * (np.sin(a)[..., None] * side + np.cos(a)[..., None] * nn)
    return dict(points=cut, sd=np.full(n, 0.9), stray=np.ones(n, bool), tint=R.uniform(*W["tint"], n))


def frizz(p):
    q = p.reshape(-1, 3)
    who = np.repeat(R.uniform(0, 50, len(p)), p.shape[1])
    d = np.stack([noise(q, 0.9, 1.0 + 0.02 * who), noise(q, 0.8, 4.0 + 0.02 * who), noise(q, 1.0, 7.0 + 0.02 * who)], -1)
    along = np.tile(ramp(0.05, 0.3, np.linspace(0, 1, p.shape[1])), len(p))
    return (q + TUNING["frizz"] * 1.6 * d * along[:, None]).reshape(p.shape)


if __name__ == "__main__":
    head = Head(sys.argv[1])
    flow = Flow(sys.argv[3]) if len(sys.argv) > 3 else None
    main, tie = followed(head, flow) if flow else swept(head)
    parts = [main, coiled(flow) if flow else bun(head, tie), wisps(head, main)]
    if flow:
        parts.append(ropes(head, flow))
        parts += [traced(head, flow.m[k], *flow.m["m" + k[1:]]) for k in flow.m if k.startswith("s_") and k[2:] not in TUNING["flow"]["skip"]]
        # More of them hang beside the drawn ones, like a thin curtain.
        for k, move, much, wide in TUNING["flow"]["beside"]:
            line = flow.m["s_" + k]
            parts.append(traced(head, line[: int(len(line) * much)] + move, 45, wide))
    else:
        parts += [hanging(head, **o) for o in LOOSE]
    for p in parts:
        p["tint"] = np.broadcast_to(p["tint"].reshape(len(p["points"]), -1), p["points"].shape[:2])
    g = {k: np.concatenate([p[k] for p in parts]) for k in ("points", "sd", "stray", "tint")}
    g["points"] = frizz(g["points"])
    # Steps are packed as bytes of 1/80 cm.
    longest = np.linalg.norm(np.diff(g["points"], axis=1), axis=-1).max()
    print([len(p["points"]) for p in parts], "longest step", longest.round(2))
    order = R.permutation(len(g["points"]))
    g = {k: v[order] for k, v in g.items()}
    ao = style.occlusion(head, g["points"])
    ao = ao.reshape(g["points"].shape[:2])
    if flow:
        # The drawn light already has most of the shade between the locks in it.
        few, much = TUNING["flow"]["shade"]
        ao = much * ao**few
    ao = ao * g["tint"]
    print("light", np.percentile(ao, [5, 25, 50, 75, 95]).round(2))
    style.pack(sys.argv[2], head, g, g["points"], ao)
