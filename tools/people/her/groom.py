"""
Her hair: brown, wavy, swept back from a loose parting into a low bun, with strands falling round the face.
python groom.py head.json haircut.bin
head.json is the resting head (`her.head()` in look.js). These are waves of its own; drawn.py makes them along a drawing instead.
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
    light=(0.04, 0.34),  # the least and the most light that a hair keeps, as drawn.py gives it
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
        fall = (
            fall * (1 - edge)
            + np.stack(
                [side * ramp(0.0, 2.0, np.abs(s[:, 0] - T["part"])) * (1 - 0.6 * temple), lift - (0.5 + 0.7 * temple) * over, -0.35 - 0.6 * (1 - over)], -1
            )
            * edge
        )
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
    main, tie = swept(head)
    parts = [main, bun(head, tie), wisps(head, main)]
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
    low, more = TUNING["light"]
    ao = low + more * ao * g["tint"]
    print("light", np.percentile(ao, [5, 25, 50, 75, 95]).round(2))
    style.pack(sys.argv[2], head, g, g["points"], ao)
