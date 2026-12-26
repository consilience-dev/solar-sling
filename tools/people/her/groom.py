"""
Her hair: brown, wavy, swept back from a loose parting into a low bun, with strands falling round the face.
python groom.py head.json haircut.bin        (head.json: the resting head, `her.head()` in look.js)
Uses the head, the light through the hair and the packing of ../hair. Units are centimetres; x is her left, z is forward.
"""
import sys
from pathlib import Path

import numpy as np
from scipy.spatial import cKDTree

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "hair"))
import groom as his  # noqa: E402
import style  # noqa: E402
from groom import Head, noise, ramp, unit  # noqa: E402

TUNING = dict(
    seed=7,
    points=24,
    scalp=26000,
    young=5000,
    part=-1.0,  # where the hair parts, a little to her right
    lock=1.25,  # distance between locks
    tie=(1.8, 158.0),  # x and y of the knot
    bun=dict(at=(2.8, 157.6), back=2.7, big=3.0, rope=1.6, ropes=5, strands=8500),
    wave=dict(every=(6.5, 10.5), size=0.75),
    gather=0.62,  # how far a lock closes round its leader
    frizz=0.05,
    stray=0.05,
)
R = np.random.default_rng(TUNING["seed"])
# The hairline as (degrees round the head from the front, height).
his.LINE = np.array(
    [
        (0, 167.3), (12, 167.2), (24, 166.8), (34, 165.9), (43, 164.5), (51, 163.0), (57, 161.9), (62, 161.2), (67, 160.6),
        (72, 160.4), (79, 161.2), (84, 163.0), (97, 163.4), (106, 162.4), (113, 160.4), (120, 157.6), (128, 154.8), (140, 152.6), (180, 151.8),
    ]
)  # fmt: skip
# Strands that fall loose: from (x, y on the hairline), how long, how far they stand off, sideways drift, hairs, thickness.
LOOSE = [
    dict(at=(3.4, 166.9), long=25, off=0.9, out=0.13, n=80, wide=0.2, ph=0.4),
    dict(at=(4.0, 165.0), long=23, off=0.7, out=0.17, n=45, wide=0.13, ph=1.1),
    dict(at=(5.4, 164.6), long=19, off=0.6, out=0.06, n=40, wide=0.13, ph=3.4),
    dict(at=(-4.2, 166.4), long=24, off=1.3, out=0.17, n=170, wide=0.45, ph=1.2),
    dict(at=(-4.9, 164.0), long=23, off=1.5, out=0.14, n=190, wide=0.5, ph=2.2),
    dict(at=(-5.6, 164.0), long=20, off=1.2, out=0.1, n=150, wide=0.4, ph=3.6),
    dict(at=(-3.4, 166.9), long=20, off=1.1, out=0.24, n=35, wide=0.12, ph=0.0),
    dict(at=(-5.0, 165.0), long=26, off=1.0, out=0.08, n=50, wide=0.16, ph=5.0),
    dict(at=(7.0, 161.6), long=12, off=0.4, out=0.02, n=40, wide=0.16, ph=1.0),
    dict(at=(-7.0, 161.6), long=13, off=0.4, out=0.02, n=40, wide=0.16, ph=2.0),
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
    p0 = np.concatenate([p0, more[(d > -0.15) & (d < 1.4) & (more[:, 2] > 3)][: T["young"]]])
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
    fan = R.normal(0, 0.16, len(lead))[near]
    height = 0.7 + 1.2 * ramp(162, 169, y) + 0.5 * ramp(3, -4, z) * ramp(163, 168, y)
    layer = own(0.55, 1.2) * R.uniform(0.82, 1.08, n)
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
        fall = np.stack([side * (0.95 * over), -0.85 * over, -1.0 + 0.55 * over], -1)
        # At the forehead it first leaves the hairline, upwards.
        edge = 0.6 * (ramp(2.0, 0.3, sd) * ramp(2.5, 6.5, z) * ramp(2.6, 0.6, gone))[:, None]
        fall = fall * (1 - edge) + np.stack([0.25 * side, 0.5 + 0 * x, -0.6 + 0 * x], -1) * edge
        d = unit(fall) * (1 - w) + unit(to + np.c_[0 * x, 0.12 * far, 0 * x]) * w
        d = unit(d - nn * (d * nn).sum(1, keepdims=True))
        across = np.cross(nn, d)
        # Locks lie a little fanned out, and find each other at the knot.
        d = unit(d + across * (fan * ramp(3, 14, far))[:, None])
        go = np.where(done, 0, np.minimum(ds, far * 0.4))
        s = np.where(done[:, None], s, head.onto(s + d * go[:, None]))
        gone += go
        near_knot = ramp(1.5, 9, far)
        want = height * layer * ramp(-0.9, 2.6, gone) * (0.45 + 0.55 * near_knot) + 0.25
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
    return dict(points=p, sd=sd, stray=stray), tie


def bun(head, tie):
    """Thick wavy ropes laid round each other, loosely."""
    B, k = TUNING["bun"], TUNING["points"]
    skin = head.onto(np.array([[*B["at"], -9.0]]))[0]
    out = unit(head.normal(skin[None]))[0]
    mid = skin + out * B["back"]
    a = unit(np.cross([0, 1, 0], out))
    b = np.cross(out, a)
    all_, sd = [], []
    each = B["strands"] // B["ropes"]
    for j in range(B["ropes"]):
        big = B["big"] * [1.0, 0.72, 1.05, 0.45, 0.85][j % 5]
        lift = [-0.7, 0.9, 0.3, 1.5, -0.1][j % 5]
        lean = R.normal(0, 0.28, 2)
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
        q = mid + ring + tilt + way * (r * np.cos(tw))[..., None] + out[None, None] * (r * np.sin(tw))[..., None]
        flat = q.reshape(-1, 3)
        low = np.maximum(0.25 - head.height(flat), 0)
        q = (flat + head.normal(flat) * low[:, None]).reshape(q.shape)
        all_.append(q)
        sd.append(np.full(each, 3.0))
    p = np.concatenate(all_)
    return dict(points=p, sd=np.concatenate(sd), stray=R.random(len(p)) < 0.04)


def hanging(head, at, long, off, out, n, wide, ph, curl=(9.0, 0.6)):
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
        v = unit(v * 0.78 + 0.22 * np.array([s * out, -1.0, -0.12]))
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
    return dict(points=p, sd=np.full(n, 2.2), stray=np.ones(n, bool) & (R.random(n) < 0.5))


def wisps(head, g):
    """Short hairs that got away: at the hairline, over the crown and at the nape."""
    k, n = TUNING["points"], 900
    i = R.choice(len(g["points"]), n, replace=False, p=(w := np.exp(-g["sd"] / 2.5) + 0.12) / w.sum())
    p = g["points"][i].copy()
    m = R.integers(8, 15, n)
    cut = np.stack([np.stack([np.interp(np.linspace(0, e, k), np.arange(k), pp[:, c]) for c in range(3)], -1) for e, pp in zip(m, p)])
    t = np.linspace(0, 1, k)[None, :, None]
    nn = head.normal(cut[:, 0])[:, None]
    away = R.uniform(0.2, 1.5, n)[:, None, None]
    lean = R.normal(0, 0.7, (n, 1, 3))
    cut = cut + (nn * away + lean) * t**2 + np.array([0, -1.0, 0]) * t**3 * R.uniform(0, 1.5, n)[:, None, None]
    return dict(points=cut, sd=np.full(n, 0.9), stray=np.ones(n, bool))


def frizz(p):
    q = p.reshape(-1, 3)
    who = np.repeat(R.uniform(0, 50, len(p)), p.shape[1])
    d = np.stack([noise(q, 0.9, 1.0 + 0.02 * who), noise(q, 0.8, 4.0 + 0.02 * who), noise(q, 1.0, 7.0 + 0.02 * who)], -1)
    along = np.tile(ramp(0.05, 0.3, np.linspace(0, 1, p.shape[1])), len(p))
    return (q + TUNING["frizz"] * 1.6 * d * along[:, None]).reshape(p.shape)


if __name__ == "__main__":
    head = Head(sys.argv[1])
    main, tie = swept(head)
    parts = [main, bun(head, tie), wisps(head, main)] + [hanging(head, **o) for o in LOOSE]
    g = {k: np.concatenate([p[k] for p in parts]) for k in ("points", "sd", "stray")}
    g["points"] = frizz(g["points"])
    # Steps are packed as bytes of 1/80 cm.
    longest = np.linalg.norm(np.diff(g["points"], axis=1), axis=-1).max()
    print("tie", tie.round(1), [len(p["points"]) for p in parts], "longest step", longest.round(2))
    order = R.permutation(len(g["points"]))
    g = {k: v[order] for k, v in g.items()}
    ao = style.occlusion(head, g["points"])
    print("light", np.percentile(ao, [5, 25, 50, 75, 95]).round(2))
    style.pack(sys.argv[2], head, g, g["points"], ao)
