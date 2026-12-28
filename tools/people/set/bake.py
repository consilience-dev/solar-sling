"""Works out how light falls on the set and packs it: python bake.py OUT_FOLDER [--fast | --finest] [--only hall,end,...]

Blender (pip install bpy) traces the light once for each group of lamps, at every corner of the set's small faces. The
page then mixes the groups as it likes: an alarm that beats, lamps that die, the sun through the hole.
"""

import gzip
import json
import os
import sys
import time

import bpy  # first: it brings bmesh along
import bmesh
import numpy as np

import shapes
import whole as intact
import wreck
from forms import fine
from parts import PAINTS, Mesh, v

args = sys.argv[1:]
OUT = args[0]
FAST = "--fast" in args
FINEST = "--finest" in args
ONLY = args[args.index("--only") + 1].split(",") if "--only" in args else None
TUNING = {"rays": 48 if FAST else 256 if FINEST else 128, "bounces": 6, "sky": 0.0}
NAMES = list(PAINTS)


def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    s.cycles.device = "CPU"
    s.cycles.samples = TUNING["rays"]
    s.cycles.use_denoising = False
    s.cycles.max_bounces = TUNING["bounces"]
    s.cycles.diffuse_bounces = TUNING["bounces"]
    s.cycles.sample_clamp_indirect = 20
    s.world = bpy.data.worlds.new("w")
    s.world.use_nodes = True
    s.world.node_tree.nodes["Background"].inputs[1].default_value = 0


def material(name, colour=None, light=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    t = m.node_tree
    t.nodes.clear()
    out = t.nodes.new("ShaderNodeOutputMaterial")
    if light is not None:
        e = t.nodes.new("ShaderNodeEmission")
        e.inputs[1].default_value = 0
        t.links.new(e.outputs[0], out.inputs[0])
    else:
        d = t.nodes.new("ShaderNodeBsdfDiffuse")
        d.inputs[0].default_value = (*colour, 1)
        t.links.new(d.outputs[0], out.inputs[0])
    return m


def build(name, mesh, step):
    """A Blender object, its faces cut into a grid of `step` centimetres. Metres inside Blender."""
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(p) for p in mesh.points], [], mesh.faces)
    for n in NAMES:
        me.materials.append(bpy.data.materials.get(n) or material(n, PAINTS[n][0]))
    me.polygons.foreach_set("material_index", [NAMES.index(p) for p in mesh.paints])
    if step:
        b = bmesh.new()
        b.from_mesh(me)
        pts = np.array(mesh.points)
        for k in range(3):
            n = [0, 0, 0]
            n[k] = 1
            lo, hi = pts[:, k].min(), pts[:, k].max()
            for q in np.arange(np.ceil(lo / step) * step + 0.013, hi, step):
                co = [0, 0, 0]
                co[k] = q
                # Only what is large is worth cutting.
                faces = [f for f in b.faces if f.calc_area() > 40]
                edges = {e for f in faces for e in f.edges}
                verts = {p for f in faces for p in f.verts}
                bmesh.ops.bisect_plane(b, geom=[*faces, *edges, *verts], dist=0.004, plane_co=co, plane_no=n)
        b.to_mesh(me)
        b.free()
    ob = bpy.data.objects.new(name, me)
    ob.scale = (0.01, 0.01, 0.01)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def lamp(name, mesh):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(p) for p in mesh.points], [], mesh.faces)
    m = material(name, light=True)
    me.materials.append(m)
    ob = bpy.data.objects.new(name, me)
    ob.scale = (0.01, 0.01, 0.01)
    bpy.context.scene.collection.objects.link(ob)
    return m.node_tree.nodes["Emission"].inputs[1]


def sun(way, strength, wide=0.02):
    d = bpy.data.lights.new("sun", "SUN")
    d.angle = wide
    d.energy = 0
    ob = bpy.data.objects.new("sun", d)
    from mathutils import Vector

    ob.rotation_euler = Vector(way).to_track_quat("Z", "Y").to_euler()
    bpy.context.scene.collection.objects.link(ob)
    return lambda on: setattr(d, "energy", strength if on else 0)


def bake(targets, groups, soft=None):
    """Light per corner of each target, for each group. A group is a list of (switch, strength[, "thrown"])."""
    got = {t.name: [] for t in targets}
    for t in targets:
        a = t.data.color_attributes.new("light", "FLOAT_COLOR", "CORNER")
        t.data.color_attributes.active_color = a
    bpy.context.view_layer.update()
    rays = bpy.context.scene.cycles.samples
    for g, switches in enumerate(groups):
        # Melted edges are many thousands of small lamps: they are slow, and their light is soft.
        bpy.context.scene.cycles.samples = min(rays, 48) if soft == g else rays
        for q, all_ in enumerate(groups):
            for s, k, *_ in all_:
                if callable(s):
                    s(q == g)
                else:
                    s.default_value = k if q == g else 0
        began = time.time()
        for t in targets:
            bpy.ops.object.select_all(action="DESELECT")
            t.select_set(True)
            bpy.context.view_layer.objects.active = t
            if switches:
                # "thrown": only the light that other things throw back.
                passes = {"INDIRECT"} if "thrown" in switches[0] else {"DIRECT", "INDIRECT"}
                bpy.ops.object.bake(type="DIFFUSE", pass_filter=passes, target="VERTEX_COLORS")
            d = np.zeros(len(t.data.loops) * 4, np.float32)
            if switches:
                t.data.color_attributes["light"].data.foreach_get("color", d)
            got[t.name].append(d.reshape(-1, 4)[:, 0].copy())
        print("  group", g, f"{time.time() - began:.0f} s", flush=True)
    return {k: np.stack(x + [np.zeros_like(x[0])] * (4 - len(x)), 1) for k, x in got.items()}


def rounded(pos, nor, limit=0.755):
    """Directions of the corners: faces that meet at less than about 41 degrees are drawn as one round surface."""
    key = np.round(pos * 20).astype(np.int64)
    _, inv = np.unique(key, axis=0, return_inverse=True)
    inv = inv.reshape(-1)
    order = np.argsort(inv, kind="stable")
    edges = np.flatnonzero(np.diff(inv[order], prepend=-1, append=inv.max() + 1))
    out = nor.copy()
    for a, b in zip(edges[:-1], edges[1:]):
        i = order[a:b]
        n = nor[i]
        near = n @ n.T > limit
        if near.all() and np.ptp(n, axis=0).max() < 1e-4:
            continue
        s = near.astype(float) @ n
        out[i] = s / np.maximum(1e-9, np.linalg.norm(s, axis=1, keepdims=True))
    return out


def pack(ob, light):
    """Corners that share place, direction and paint become one point. Returns a dict of arrays."""
    me = ob.data
    me.calc_loop_triangles()
    n = len(me.loops)
    co = np.zeros(len(me.vertices) * 3, np.float32)
    me.vertices.foreach_get("co", co)
    vi = np.zeros(n, np.int32)
    me.loops.foreach_get("vertex_index", vi)
    pos = co.reshape(-1, 3)[vi]
    pn = np.zeros(len(me.polygons) * 3, np.float32)
    me.polygons.foreach_get("normal", pn)
    pm = np.zeros(len(me.polygons), np.int32)
    me.polygons.foreach_get("material_index", pm)
    total = np.zeros(len(me.polygons), np.int32)
    me.polygons.foreach_get("loop_total", total)
    of = np.repeat(np.arange(len(me.polygons)), total)
    pn = pn.reshape(-1, 3)
    nor, mat = rounded(pos, pn[of]), pm[of]
    key = np.concatenate([np.round(pos * 20), np.round(nor * 24), mat[:, None]], 1).astype(np.int32)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    inv = inv.reshape(-1)
    count = np.bincount(inv)
    mean = np.stack([np.bincount(inv, light[:, k]) / count for k in range(4)], 1)
    tri = np.zeros(len(me.loop_triangles) * 3, np.int32)
    me.loop_triangles.foreach_get("loops", tri)
    idx = inv[tri]
    paint = np.array([[*np.sqrt(PAINTS[p][0]), 0] for p in NAMES])[mat[first]]
    skin = np.array([[PAINTS[p][1], PAINTS[p][2]] for p in NAMES])[mat[first]]
    return {"pos": pos[first], "nor": nor[first], "paint": paint[:, :3], "skin": skin, "light": mean, "index": idx}


class File:
    """One binary: a line of JSON, then the arrays."""

    def __init__(self):
        self.parts, self.head, self.at = [], {}, 0

    def put(self, a):
        raw = a.tobytes()
        raw += b"\0" * (-len(raw) % 4)
        self.parts.append(raw)
        self.at += len(raw)
        return self.at - len(raw)

    def mesh(self, name, p, **more):
        # Points in the order they are used, and each number as its step from the last: that packs far smaller.
        order = np.argsort(np.unique(p["index"], return_index=True)[1])
        where = np.empty_like(order)
        where[order] = np.arange(len(order))
        used = np.unique(p["index"])[order]
        p = {k: (where[np.searchsorted(np.unique(a), a)] if k == "index" else a[used]) for k, a in p.items()}
        step = lambda a: np.diff(a, axis=0, prepend=np.zeros_like(a[:1]))
        lo, hi = p["pos"].min(0), p["pos"].max(0)
        span = np.maximum(hi - lo, 1e-3)
        most = float(max(1e-6, np.percentile(p["light"], 99.97)))
        n = len(p["pos"])
        q = np.zeros((n, 4), np.uint16)
        q[:, :3] = np.round((p["pos"] - lo) / span * 65535)
        nr = np.zeros((n, 4), np.int8)
        nr[:, :3] = np.round(p["nor"] * 127)
        c = np.zeros((n, 4), np.uint8)
        c[:, :3] = np.round(p["paint"] * 255)
        c[:, 3] = np.round(p["skin"][:, 0] * 255)
        nr[:, 3] = np.round(p["skin"][:, 1] * 127)
        l = np.round(np.sqrt(np.clip(p["light"] / most, 0, 1)) * 65535).astype(np.uint16)
        small = n < 65536
        self.head[name] = {
            **{"points": n, "corners": len(p["index"]), "lo": lo.tolist(), "span": span.tolist(), "most": most, "wide": not small},
            **{"pos": self.put(step(q)), "nor": self.put(step(nr)), "paint": self.put(step(c)), "light": self.put(step(l))},
            **{"index": self.put(step(p["index"].astype(np.uint16 if small else np.uint32)))},
            **more,
        }
        print(f"{name}: {n} points, {len(p['index']) // 3} faces, light up to {most:.2f}", flush=True)

    def glow(self, name, mesh):
        """Lamps as plain triangles."""
        pts = []
        for f in mesh.faces:
            for i in range(1, len(f) - 1):
                pts += [mesh.points[f[0]], mesh.points[f[i]], mesh.points[f[i + 1]]]
        a = np.array(pts, np.float32)
        self.head[name] = {"points": len(a), "plain": self.put(a)}

    def save(self, path):
        head = json.dumps(self.head).encode()
        head += b" " * (-(len(head) + 1) % 4) + b"\n"
        with open(path, "wb") as f:
            f.write(gzip.compress(head + b"".join(self.parts), 6, mtime=0))
        print(path, os.path.getsize(path) // 1024, "KB")


def only(light, z0, z1):
    """The lamps that stand between z0 and z1."""
    m = Mesh()
    for f, p in zip(light.faces, light.paints):
        q = [light.points[i] for i in f]
        if z0 <= np.mean([a[2] for a in q]) < z1:
            m.face(q, p)
    return m


STEP = 14 if FAST else 6 if FINEST else 9


def hall():
    """Three bays that repeat, lit as a part of an endless hallway: groups strip, lamp, beacon, sky."""
    clear()
    f = File()
    rng_of = lambda k: np.random.default_rng(40 + k)
    span = shapes.BAY * shapes.PERIOD
    m, deck, lights = shapes.hallway(0, 3, rng_of)
    # The same bays again on both sides, for the light alone.
    allm, alld, alll = shapes.hallway(span, 9, rng_of)
    keep = lambda src, inside: only(src, -span - 1e-3, 1e-3) if inside else outside(src, -span, 0)
    a, b = build("hall", keep(allm, True), STEP), build("deck", keep(alld, True), STEP)
    build("rest", keep(allm, False), 0)
    build("rest2", keep(alld, False), 0)
    sw = {k: lamp("l_" + k, x) for k, x in alll.items()}
    got = bake([a, b], [[(sw["strip"], 6)], [(sw["lamp"], 6)], [(sw["beacon"], 60)], [(sw["screen"], 1.5)]])
    f.mesh("hall", pack(a, got["hall"]))
    f.mesh("deck", pack(b, got["deck"]))
    for k, x in alll.items():
        if k != "sky":
            f.glow("hall_" + k, only(x, -span, 0))
    f.save(f"{OUT}/hall.bin")


def outside(src, z0, z1):
    m = Mesh()
    for f, p in zip(src.faces, src.paints):
        q = [src.points[i] for i in f]
        if not z0 - 1e-3 <= np.mean([a[2] for a in q]) < z1 + 1e-3:
            m.face(q, p)
    return m


def sides(way, z):
    """The two displays beside the door."""
    m = Mesh()
    for s in (-1, 1):
        m.face([v(s * x, y, z) for x, y in ((219, 118), (252, 118), (252, 184), (219, 184))], "light", v(0, 0, way))
    return m


def end():
    """The last bay with the bulkhead, and his door: groups strip, lamp (white over the door), displays, glass."""
    clear()
    f = File()
    B, D = shapes.BAY, shapes.DOOR
    rng_of = lambda k: np.random.default_rng(40 + k)
    m, deck, lights = Mesh(), Mesh(), {k: Mesh() for k in ("strip", "lamp", "beacon", "sky", "screen")}
    shapes.bay(m, lights, D, 0, np.random.default_rng(77), deck, open_end=True)
    # What comes before it, for the light alone.
    rest, rdeck, rl = shapes.hallway(D - B, 3, rng_of)
    outer = [p for p in shapes.hexagon(1.0, D)]
    shapes.bulkhead(m, lights, D, -1, outer)
    shapes.way_through(m, D, D + 14)
    for s in (-1, 1):
        # The displays stand in thick housings beside the door.
        line = [v(s * x, y, D) for x, y in ((215, 113), (256, 113), (256, 189), (215, 189))]
        m.slab(line, (0, 0, -1), 4, "dark", 1)
    glass = Mesh()
    glass.face(shapes.octagon(*shapes.PANE[:3], shapes.PANE[3], D + 1), "light", v(0, 0, -1))
    d = Mesh()
    shapes.door(d, lights, D, -1)
    back = only(d, D + 9, D + 99)
    d = only(d, D - 99, D + 9)
    build("back", back, 0)
    a, b, c = build("end", m, STEP), build("enddeck", deck, STEP), build("door", d, 6)
    build("rest", rest, 0)
    build("rest2", rdeck, 0)
    both = {k: lamp("l_" + k, join(lights[k], rl[k])) for k in lights}
    sd, gl = lamp("sides", sides(-1, D - 4.3)), lamp("glass", glass)
    got = bake([a, b, c], [[(both["strip"], 6)], [(both["lamp"], 6)], [(sd, 6)], [(gl, 2)]])
    for k in ("end", "enddeck", "door"):
        f.mesh(k, pack(bpy.data.objects[k], got[k]))
    for k in ("strip", "lamp"):
        f.glow("end_" + k, lights[k])
    f.save(f"{OUT}/end.bin")


def join(a, b):
    m = Mesh()
    m.add(a)
    m.add(b)
    return m


# From the open hall towards the sun, as in look.js.
SUN = (-0.62, 0.64, 0.46)


def inked(src, paint):
    m = Mesh()
    for f, p in zip(src.faces, src.paints):
        if p == paint:
            m.face([src.points[i] for i in f], "light")
    return m


# Bays of the hallway behind her door.
DEEP = 7


def room():
    """The great hall, sliced open: groups molten edges, sky with what the sun lights, red, the lamps that still burn and her side."""
    clear()
    f = File()
    (his, l1, r1), (hers, l2, r2) = wreck.cliffs()
    # Behind her door the hallway goes on, and there it is still light.
    beyond, deck, hl = shapes.hallway(shapes.FAR + shapes.THICK + DEEP * shapes.BAY, DEEP, lambda k: np.random.default_rng(40 + k))
    beyond.add(deck)
    z = shapes.FAR + shapes.THICK + DEEP * shapes.BAY + 20
    shapes.door(beyond, {}, z - 8, -1)
    beyond.face([(-300, 0, z), (300, 0, z), (300, 420, z), (-300, 420, z)], "wall", (0, 0, -1))
    d1, d2 = Mesh(), Mesh()
    shapes.door(d2, {}, shapes.FAR + shapes.THICK, 1)
    # The front of his door is only there for the light: it is in end.bin.
    shapes.door(d1, {}, shapes.DOOR, -1)
    back, front = only(d1, shapes.DOOR + 9, 1e3), only(d1, 0, shapes.DOOR + 9)
    obs = [build("his", his, 0), build("hers", hers, 0), build("beyond", fine(beyond, 30), 0)]
    obs += [build("herdoor", d2, 9), build("hisback", back, 9)]
    build("hisdoor", front, 0)
    hot = lamp("hot", join(inked(his, "molten"), inked(hers, "molten")))
    lm, rd = lamp("lamps", join(l1, l2)), lamp("red", join(r1, r2))
    he = lamp("her", join(hl["lamp"], hl["screen"]))
    s = sun(SUN, 9.0)
    world = bpy.context.scene.world.node_tree.nodes["Background"]
    world.inputs[0].default_value = (1, 1, 1, 1)
    # What the sun hits itself is not in here: the page works that out for each dot, from sunlight.js.
    groups = [[(hot, 3)], [(world.inputs[1], 0.06)], [(rd, 30)], [(lm, 7), (he, 6)], [(s, 1, "thrown")]]
    got = bake(obs, groups, soft=0)
    for o in obs:
        light = got[o.name]
        got[o.name] = np.stack([light[:, 0], light[:, 1] + light[:, 4], light[:, 2], light[:, 3]], 1)
        f.mesh(o.name, pack(o, got[o.name]))
    f.glow("room_lamp", join(l1, l2))
    f.glow("room_red", join(r1, r2))
    f.glow("room_her", join(hl["lamp"], hl["screen"]))
    f.save(f"{OUT}/room.bin")


def before():
    """What filled the hall until the laser came."""
    clear()
    f = File()
    m, lamps = wreck.before()
    a = build("before", m, 0)
    got = bake([a], [[(lamp("lamps", lamps), 6)]])
    f.mesh("before", pack(a, got["before"]))
    f.glow("before_lamp", lamps)
    f.save(f"{OUT}/before.bin")


def whole():
    """The Main Hall before the laser, for the pictures that show it: groups roof and bridge, rooms, alarm, sun with the sky."""
    clear()
    f = File()
    m, cool, warm, red = intact.hall()
    a = build("whole", m, 0)
    world = bpy.context.scene.world.node_tree.nodes["Background"]
    world.inputs[0].default_value = (1, 1, 1, 1)
    s = sun(SUN, 9.0)
    lamps = [[(lamp("cool", cool), 6)], [(lamp("warm", warm), 6)], [(lamp("alarm", red), 30)], [(s, 1), (world.inputs[1], 0.06)]]
    f.mesh("whole", pack(a, bake([a], lamps)["whole"]))
    for k, x in (("cool", cool), ("warm", warm), ("red", red)):
        f.glow(f"whole_{k}", x)
    f.save(f"{OUT}/whole.bin")


def loose():
    """All that flies: each with the light of an even sky above and below, and where it stood."""
    clear()
    f = File()
    world = bpy.context.scene.world.node_tree.nodes["Background"]
    world.inputs[0].default_value = (1, 1, 1, 1)
    all_ = wreck.things() + [("chip", m, v(0, 0, 0), 1.0) for m in wreck.chips()]
    names, obs, where = {}, [], []
    for name, m, at, light in all_:
        if id(m) not in names:
            names[id(m)] = f"{name}_{len(names)}"
            o = build(names[id(m)], m, 0)
            o.location = (len(obs) * 12.0, 0, 0)
            obs.append(o)
        if name != "chip":
            where.append({"kind": name.rstrip("0123456789"), "mesh": names[id(m)], "at": [round(float(x), 2) for x in at], "light": light})
    bpy.context.scene.cycles.samples = 32 if FAST else 200
    got = bake(obs, [[(world.inputs[1], 1)]])
    for o in obs:
        f.mesh(o.name, pack(o, got[o.name]))
    f.head["things"] = where
    f.save(f"{OUT}/loose.bin")


os.makedirs(OUT, exist_ok=True)
for job in (hall, end, room, before, whole, loose):
    if not ONLY or job.__name__ in ONLY:
        t = time.time()
        print(job.__name__, flush=True)
        job()
        print(f"{job.__name__} took {time.time() - t:.0f} s", flush=True)
