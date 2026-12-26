"""
Styles the grown hair with Blender's own hair tools and packs it for the page.
python style.py head.json grown.npz haircut.bin [preview.png]
`pip install bpy` gives Blender without its window. Its hair nodes are CC0, and what they make is ours.
"""
import json
import struct
import sys

import bpy
import numpy as np

from groom import Head, inside, ramp

TUNING = dict(
    # Strands gather into locks, and inside a lock into smaller ones.
    clumps=[dict(size=None, k=0.8, shape=0.3, spread=0.3), dict(size=0.42, k=0.6, shape=0.2, spread=0.07)],
    noise=dict(k=1.0, distance=0.16, scale=0.3, each=0.3),
    frizz=0.02,
    clear=0.07,  # kept off the skin and the ears (cm)
    pins=600,
    cell=0.25,
    thick=0.85,  # how much light a full cell of hair takes
)
NODES = bpy.utils.system_resource("DATAFILES") + "/assets/nodes/procedural_hair_node_assets.blend"


def node(ob, group, **values):
    if group not in bpy.data.node_groups:
        with bpy.data.libraries.load(NODES) as (_, to):
            to.node_groups = [group]
    m = ob.modifiers.new(group, "NODES")
    m.node_group = bpy.data.node_groups[group]
    for i in m.node_group.interface.items_tree:
        if i.item_type != "SOCKET" or i.in_out != "INPUT":
            continue
        for key, v in values.items():
            if i.name.replace(" ", "_").lower() == key:
                slot = getattr(m.properties.inputs, i.identifier)
                if isinstance(v, tuple):
                    slot.type = "ATTRIBUTE"
                    slot.attribute_name = v[0]
                elif hasattr(slot, "value"):
                    slot.value = v
    return m


def tools(g):
    """Runs the strands through Blender and gives them back."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    me = bpy.data.meshes.new("head")
    me.from_pydata(g["V"].tolist(), [], g["F"].tolist())
    skin = bpy.data.objects.new("head", me)
    n, k, _ = g["points"].shape
    cu = bpy.data.hair_curves.new("hair")
    cu.add_curves([k] * n)
    cu.points.foreach_set("position", g["points"].astype(np.float32).ravel())
    cu.attributes.new("lock", "INT", "CURVE").data.foreach_set("value", g["lock"].astype(np.int32))
    # Loose strands, short ones, and ones that lead away from their lock are not pulled into it.
    p = g["points"]
    away = np.linalg.norm((p[:, -1] - p[:, 0]) - (p[:, -1] - p[:, 0])[g["lock"]], axis=1)
    long = np.linalg.norm(p[:, 1:] - p[:, :-1], axis=-1).sum(1)
    pull = np.where(g["stray"], 0.15, 1.0) * ramp(4.5, 1.5, away) * (0.15 + 0.85 * ramp(1, 4.5, long))
    pull *= ramp(0.4, 2.6, g["sd"])  # at the hairline every hair stands by itself, or it looks like a comb
    for i, c in enumerate(TUNING["clumps"]):
        k_of = pull * c["k"]
        cu.attributes.new(f"hold{i}", "FLOAT", "CURVE").data.foreach_set("value", k_of.astype(np.float32))
    ob = bpy.data.objects.new("hair", cu)
    cu.surface = skin
    for o in (skin, ob):
        bpy.context.collection.objects.link(o)
    for i, c in enumerate(TUNING["clumps"]):
        v = dict(shape=c["shape"], tip_spread=c["spread"], factor=(f"hold{i}",))
        if c["size"] is None:
            v.update(guide_index=("lock",), existing_guide_map=True)
        else:
            v.update(guide_distance=c["size"], existing_guide_map=False)
        node(ob, "Clump Hair Curves", **v)
    z = TUNING["noise"]
    node(ob, "Hair Curves Noise", factor=z["k"], distance=z["distance"], scale=z["scale"], offset_per_curve=z["each"], shape=0.6, cumulative_offset=False)
    node(ob, "Frizz Hair Curves", factor=1.0, cumulative_offset=False, distance=TUNING["frizz"], shape=0.6)
    node(ob, "Shrinkwrap Hair Curves", surface=skin, offset_distance=TUNING["clear"], above_surface=0.0, lock_roots=True)
    out = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).data
    q = np.empty(n * k * 3, np.float32)
    assert len(out.points) == n * k, (len(out.points), n * k)
    out.points.foreach_get("position", q)
    return q.reshape(n, k, 3), skin


def occlusion(head, q):
    """How much of the light around reaches each point through the rest of the hair, 0 to 1."""
    c = TUNING["cell"]
    lo = q.reshape(-1, 3).min(0) - 1
    size = np.ceil((q.reshape(-1, 3).max(0) + 1 - lo) / c).astype(int)
    fine = np.concatenate([q[:, :-1] * (1 - t) + q[:, 1:] * t for t in (0.17, 0.5, 0.83)], 1).reshape(-1, 3)
    seg = np.linalg.norm(q[:, 1:] - q[:, :-1], axis=-1)
    w = np.tile(seg, (1, 3)).ravel() / 3
    i = ((fine - lo) / c).astype(int)
    grid = np.bincount(np.ravel_multi_index(i.T, size), w, minlength=size.prod()).reshape(size)
    dens = grid / np.percentile(grid[grid > 0], 85)
    cc = np.stack(np.meshgrid(*[np.arange(s) for s in size], indexing="ij"), -1) * c + lo + c / 2
    dens = np.where(head.height(cc.reshape(-1, 3)).reshape(size) < -0.15, 9, dens)
    p = q.reshape(-1, 3)
    nn = head.normal(p)
    f = (np.arange(26) + 0.5) / 26
    a = np.arange(26) * 2.39996
    dirs = np.c_[np.sqrt(1 - (1 - 2 * f) ** 2) * np.cos(a), 1 - 2 * f, np.sqrt(1 - (1 - 2 * f) ** 2) * np.sin(a)]
    out, sum_w = np.zeros(len(p)), np.zeros(len(p))
    for d in dirs:
        through = np.zeros(len(p))
        for t in np.arange(1, 13):
            j = ((p + d * t * c - lo) / c).astype(int)
            ok = np.all((j >= 0) & (j < size), 1)
            j = np.clip(j, 0, size - 1)
            through += np.where(ok, dens[j[:, 0], j[:, 1], j[:, 2]], 0) * c
        k = np.clip(nn @ d * 0.6 + 0.4, 0, 1) * (1 + 0.4 * d[1])
        out += k * np.exp(-TUNING["thick"] * through)
        sum_w += k
    return (out / sum_w).reshape(q.shape[:2])


def pack(path, head, g, q, ao):
    """Little-endian: 'HAIR', strands, points, pins; the pins; then roots (int16, 1/256 cm), steps (int8, 1/80 cm), light, width.
    A pin is a point of the skin under the hair (vertex uint16, place int16): with them the hair follows another head."""
    n, k, _ = q.shape
    at = np.round((q[:, 0] - [0, 162, 0]) * 256).astype("<i2")
    # Each step is taken from where the last one really ended, so that rounding does not add up.
    now = at / 256 + [0, 162, 0]
    steps = np.empty((n, k - 1, 3), np.int8)
    for i in range(1, k):
        steps[:, i - 1] = np.clip(np.round((q[:, i] - now) * 80), -127, 127)
        now = now + steps[:, i - 1] / 80
    # Fine at the hairline, where hair is young and short.
    wide = (0.2 + 0.8 * np.clip(g["sd"] / 2.2, 0, 1)) * np.where(g["stray"], 0.6, 1)
    light = np.clip(ao * 255, 0, 255).astype(np.uint8)
    on = np.flatnonzero((np.abs(head.height(head.P)) < 0.3) & (inside(head.P) > -0.5) & (head.P[:, 1] > 151))
    on = np.random.default_rng(1).choice(on, TUNING["pins"], replace=False)
    pins = np.round((head.P[on] - [0, 162, 0]) * 256).astype("<i2")
    with open(path, "wb") as f:
        f.write(struct.pack("<4sIII", b"HAIR", n, k, len(on)))
        for a in (on.astype("<u2"), pins, at, steps, light, (wide * 255).astype(np.uint8)):
            f.write(a.tobytes())
    print(f"{path}: {n} strands, off by at most {np.abs(q[:, -1] - now).max():.3f} cm at the tip")


if __name__ == "__main__":
    head = Head(sys.argv[1])
    g = dict(np.load(sys.argv[2]))
    q, skin = tools(g)
    # Blender's order is the same as ours; roots stay where they grew.
    q[:, 0] = g["points"][:, 0]
    print("moved by Blender (cm):", np.abs(q - g["points"]).max(axis=(0, 2)).round(2)[[1, 6, 12]])
    for _ in range(2):
        q[:, 1:-1] = q[:, 1:-1] / 2 + (q[:, :-2] + q[:, 2:]) / 4
    ao = occlusion(head, q)
    print("light", np.percentile(ao, [5, 25, 50, 75, 95]).round(2))
    # A strand's pieces are mixed up, so that drawing fewer of them thins the hair evenly.
    pack(sys.argv[3], head, g, q, ao)
