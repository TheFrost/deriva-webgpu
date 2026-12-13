"""Carved hair after Michelangelo's David: grooved scrolls framing the face and nape,
long combed locks on the crown, all fused to a cap that closes the hollow nape."""
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from brush import ss

C = np.array([0, .005, 1.755])            # centre of the star-shaped cap
WHORL = np.array([0, .42, .91]); WHORL /= np.linalg.norm(WHORL)
NA, NE = 361, 181                         # 1 degree grid: azimuth from the face, elevation
# azimuth from the face (deg) -> elevation of the hairline (deg)
LINE = np.array([(0, 21), (25, 20), (45, 13), (58, 5), (68, -3), (76, -5), (84, 2), (100, 4),
                 (116, 2), (127, -18), (138, -36), (149, -46), (160, -50), (180, -50)], float)
VOXEL = .0006


def hairline(az): return np.interp(np.abs(az), LINE[:, 0], LINE[:, 1])


def to_dir(az, el):
    a, e = np.radians(az), np.radians(el)
    return np.stack([np.sin(a) * np.cos(e), -np.cos(a) * np.cos(e), np.sin(e)], -1)


def to_ang(d):
    d = d / np.linalg.norm(d, axis=-1, keepdims=True)
    return np.degrees(np.arctan2(d[..., 0], -d[..., 1])), np.degrees(np.arcsin(np.clip(d[..., 2], -1, 1)))


class Cap:
    def __init__(self, verts, tris):
        tree = BVHTree.FromPolygons([Vector(v) for v in verts], [tuple(map(int, t)) for t in tris], all_triangles=True)
        az, el = np.meshgrid(np.linspace(-180, 180, NA), np.linspace(-90, 90, NE))
        d = to_dir(az, el); skull = np.full(az.shape, np.nan); o = Vector(C)
        for i in range(NE):
            for j in range(NA):
                hit = tree.ray_cast(o, Vector(d[i, j]), .3)
                if hit[0] is not None: skull[i, j] = hit[3]
        skull[np.isnan(skull)] = .06
        # Generous occiput and slightly wider temples than the bare head.
        c2 = np.array([0, .018, 1.762]) - C
        ax = np.where(d[..., 2:] > 0, [[[.088, .108, .0925]]], [[[.088, .108, .150]]])
        A = ((d / ax)**2).sum(-1); B = (d * c2 / ax**2).sum(-1); K = ((c2 / ax)**2).sum(-1) - 1
        env = (B + np.sqrt(np.maximum(B * B - A * K, 0))) / A
        inside = ss(-3, 8, el - hairline(az))
        surf = np.maximum(skull + .002, skull + (np.maximum(env, skull + .003) - skull) * inside)
        surf = np.where(el > -60, surf, skull)
        for _ in range(3): surf = self.blur(surf)
        self.r = surf
        solid = np.where(el > -62, surf - .0075 * (1 - ss(1, 15, el - hairline(az))), .05)
        solid = np.where(el < hairline(az) - 4, np.minimum(solid, .05), solid)   # nothing left inside the neck to poke out when it bends
        self.solid, self.d, self.az, self.el = solid, d, az, el

    @staticmethod
    def blur(a):
        p = np.pad(a, 1, mode='edge'); p[:, 0] = p[:, -3]; p[:, -1] = p[:, 2]
        return (p[1:-1, 1:-1] * 2 + p[:-2, 1:-1] + p[2:, 1:-1] + p[1:-1, :-2] + p[1:-1, 2:]) / 6

    def radius(self, d):
        az, el = to_ang(d); x = (az + 180) / 360 * (NA - 1); y = (el + 90) / 180 * (NE - 1)
        i = np.clip(y.astype(int), 0, NE - 2); j = np.clip(x.astype(int), 0, NA - 2); u, v = x - j, y - i
        r = self.r
        return (r[i, j] * (1 - u) + r[i, j + 1] * u) * (1 - v) + (r[i + 1, j] * (1 - u) + r[i + 1, j + 1] * u) * v

    def point(self, d):
        d = d / np.linalg.norm(d, axis=-1, keepdims=True)
        return C + d * self.radius(d)[..., None]

    def normal(self, d):
        d = d / np.linalg.norm(d, axis=-1, keepdims=True)
        a = np.cross(d, [.3, .2, .93]); a /= np.linalg.norm(a, axis=-1, keepdims=True); b = np.cross(d, a)
        e = .05
        n = np.cross(self.point(d + e * a) - self.point(d - e * a), self.point(d + e * b) - self.point(d - e * b))
        return n / np.linalg.norm(n, axis=-1, keepdims=True)


def sweep(path, up, width, height, strands, phase, ring=60):
    """Closed grooved tube along path. Width in the surface plane, height away from it."""
    t = np.gradient(path, axis=0); t /= np.linalg.norm(t, axis=1, keepdims=True)
    side = np.cross(t, up); side /= np.linalg.norm(side, axis=1, keepdims=True)
    up = np.cross(side, t)
    th = np.linspace(0, 2 * np.pi, ring, endpoint=False)
    s = np.linspace(0, 1, len(path))[:, None]
    warp = th + .22 * np.sin(2 * th + phase * 3 + 2 * s) + .16 * np.sin(3 * th - phase + 3.1 * s)
    g = np.abs(np.sin(warp * strands / 2 + phase + 1.5 * s))**.7
    g = g * (.72 + .28 * np.cos(2 * warp + phase * 5))
    coarse = np.cos(3 * th + phase * 2 + 1.5 * s)
    rho = 1 + .34 * (g - .6) + .07 * coarse
    v = path[:, None] + (rho * np.cos(th) * width[:, None])[..., None] * side[:, None] + (rho * np.sin(th) * height[:, None])[..., None] * up[:, None]
    n, k = len(path), ring
    v = np.concatenate([v.reshape(-1, 3), path[:1], path[-1:]])
    i = np.arange(n - 1)[:, None] * k; j = np.arange(k)[None]; jj = (j + 1) % k
    quads = np.stack([i + j, i + jj, i + k + jj, i + k + j], -1).reshape(-1, 4)
    q = np.arange(k); qq = (q + 1) % k
    caps = np.concatenate([np.stack([qq, q, np.full(k, n * k)], 1), np.stack([(n - 1) * k + q, (n - 1) * k + qq, np.full(k, n * k + 1)], 1)])
    return v, quads, caps


def scroll(cap, az, el, R, hand, turns, rng, twist=0., lift=1., base=0., tilt=1.):
    d = to_dir(az, el); p = cap.point(d); n = cap.normal(d)
    flow = p - cap.point(WHORL); flow -= n * (flow @ n); flow /= np.linalg.norm(flow)
    side = np.cross(n, flow) * hand
    a, b = flow.copy(), side.copy()
    flow, side = a * np.cos(twist) + b * np.sin(twist), b * np.cos(twist) - a * np.sin(twist)
    out = []; tone = rng.uniform(0, 6); tu, tv = rng.uniform(.10, .36) * tilt, rng.uniform(-.34, .34) * tilt
    for j in (-1, 0, 1):
        out.append(lock(cap, p, flow, side, R, turns * rng.uniform(.80, 1.10), rng, lift, base, tu, tv, j, tone, tilt))
    return merge(out)


def merge(parts):
    V, Q, T, n = [], [], [], 0
    for a, b, c in parts: V.append(a); Q.append(b + n); T.append(c + n); n += len(a)
    return np.concatenate(V), np.concatenate(Q), np.concatenate(T)


def lock(cap, p, flow, side, R, turns, rng, lift, base, tu, tv, j, tone, tilt):
    root = np.linspace(-1.7, -.04, 24); ang = np.linspace(0, turns * 2 * np.pi, 84)
    rad = 1 - .62 * (ang / (2 * np.pi))**.85 + .05 * np.sin(2 * ang + tone) * ss(0, 1.5, ang)
    u = np.r_[root, rad * np.sin(ang)] * R
    v = np.r_[1 - .55 * (root / 1.9)**2, rad * np.cos(ang)] * R
    t = np.linspace(0, 1, len(u))
    # Neighbouring locks cross each other as they roll, like wet hair gathered by hand.
    full = .56 * R * (.35 + .65 * ss(0, .26, t)) * (1 - .50 * ss(.35, 1, t)) * np.clip((1 - t) / .16, .02, 1)**.6
    braid = j * .54 * full + .16 * full * np.sin(5.2 * t + tone + 2.1 * j)
    u = u + braid * np.r_[np.zeros(24), np.sin(ang)]; v = v + braid * np.r_[np.ones(24), np.cos(ang)]
    w = full * (.50 if j else .58)
    q = p + u[:, None] * flow + v[:, None] * side; dirs = q - C
    up = cap.normal(dirs)
    # Scrolls roll off the head at the bottom, then their eye sinks back in.
    h = base - .9 * R * (.35 + .5 * tilt) * (1 - ss(0, .20, t)) + .55 * full + .22 * full * np.cos(4.4 * t + tone + 2.1 * j) + lift * R * (tu * (u / R + .6).clip(0) + tv * v / R * ss(-1.6, .2, u / R) + .5 * abs(tv) + .42 * ss(.15, .62, t) - .30 * ss(.78, 1, t))
    return sweep(cap.point(dirs) + up * h[:, None], up, w * 1.08, w * .92, int(rng.integers(6, 9)), rng.uniform(0, 6))


def combed(cap, theta, psi, length, w, wave, rng):
    """Long lock leaving the whorl. Angles in degrees around WHORL."""
    e1 = np.array([1., 0, 0]); e2 = np.cross(WHORL, e1)
    t = np.linspace(0, 1, 70)
    th = np.radians(theta + length * t); ps = np.radians(psi + wave * np.sin(2 * np.pi * (.85 * t + .1)) / np.maximum(np.sin(th), .25))
    dirs = np.cos(th)[:, None] * WHORL + np.sin(th)[:, None] * (np.cos(ps)[:, None] * e1 + np.sin(ps)[:, None] * e2)
    up = cap.normal(dirs); width = w * (.45 + .55 * ss(0, .25, t)) * np.sqrt(np.clip((1 - t) / .30, .03, 1))
    path = cap.point(dirs) + up * (.22 * width + .0016 * np.sin(np.pi * t))[:, None]
    return sweep(path, up, width, width * .70, 8, rng.uniform(0, 6))


def layout(cap):
    rng = np.random.default_rng(1504); parts = []
    # Rows of scrolls measured up from the hairline: offset(deg), radius front, radius back, spacing
    for k, (off, rf, rb) in enumerate([(9.5, .0150, .0122), (20, .0142, .0124), (30, .0128, .0122), (40, 0, .0120), (50, 0, .0115), (60, 0, .0110)]):
        for sgn in (1, -1):
            az = (5.2 if k % 2 == 0 else 13) + (0 if sgn > 0 else rng.uniform(-.8, .8)); i = 0
            while az < 181:
                back = ss(75, 120, az); R = (rf * (1 - back) + rb * back) * rng.choice([.80, .95, 1.08, 1.22])
                el = hairline(az) + off + rng.uniform(-2, 2)
                near = np.degrees(np.arccos(np.clip(to_dir(sgn * az, el) @ WHORL, -1, 1)))
                if R > .007 and near > 35 and az < 180:
                    hand = -sgn if (i + k) % 3 != 2 else sgn
                    parts.append(scroll(cap, sgn * az, el, R, hand, rng.uniform(.92, 1.30), rng, rng.uniform(-.6, .6), 1. - .25 * (k == 0 and az < 70), .0022 * (i % 2) - .0050 * (k == 0) * ss(80, 45, az), .35 if k == 0 and az < 70 else .6 if k > 3 else 1.))
                R = max(R, .0085)
                az += np.degrees(1.78 * R / (.105 * max(.45, np.cos(np.radians(el))))) * rng.uniform(.92, 1.06) / np.hypot(1, .35 * (105 < az < 135)); i += 1
    for sgn in (1, -1):                   # sideburns
        parts.append(scroll(cap, sgn * 70, -1, .0090, -sgn, .80, rng, .2, .3, -.0030, .4))
        parts.append(scroll(cap, sgn * 72, -8, .0075, -sgn, .70, rng, .1, .3, -.0030, .3))
    # Smaller locks tucked between the big ones, so no bare cap shows through.
    for az in np.arange(-176, 180, 8.5):
        for off in np.arange(4, 60, 12.):
            a = az + rng.uniform(-3, 3); e = hairline(a) + off + rng.uniform(-3, 3)
            if np.degrees(np.arccos(to_dir(a, e) @ WHORL)) > 37 and (abs(a) > 78 or off > 12):
                parts.append(scroll(cap, a, e, rng.uniform(.0068, .0090), rng.choice([-1, 1]), rng.uniform(.6, 1.0), rng, rng.uniform(-.8, .8), .25, -.0030))
    for th, n, ln, w in ((1, 11, 24, .0072), (13, 19, 27, .0078), (25, 26, 25, .0078), (33, 31, 17, .0074)):
        for i in range(n):
            parts.append(combed(cap, th + rng.uniform(-1.5, 1.5), 360 * (i + rng.uniform(-.2, .2)) / n, ln * rng.uniform(.85, 1.15), w * rng.uniform(.85, 1.15), rng.uniform(3.5, 7), rng))
    return parts


def build(scene, skin):
    old = scene.objects['Frost_Hair_Carved']
    cap = Cap(*skin['Frost_David_Cabeza_AD04'])
    parts = layout(cap)
    v = (C + cap.d * cap.solid[..., None]).reshape(-1, 3)
    i = np.arange(NE - 1)[:, None] * NA; j = np.arange(NA - 1)[None]
    quads = np.stack([i + j, i + j + 1, i + j + NA + 1, i + j + NA], -1).reshape(-1, 4)
    V, Q, T, n = [v], [quads], [], len(v)
    for a, b, c in parts: V.append(a); Q.append(b + n); T.append(c + n); n += len(a)
    V, Q, T = np.concatenate(V), np.concatenate(Q), np.concatenate(T)
    print('hair: scrolls+locks', len(parts), 'verts', len(V), flush=True)
    me = bpy.data.meshes.new('Claude_Hair')
    inv = np.array(old.matrix_world.inverted()); V = V @ inv[:3, :3].T + inv[:3, 3]
    me.from_pydata(V.tolist(), [], Q.tolist() + T.tolist()); me.update()
    if old.data.name.startswith('Frost'):  # keep the previous hair, hidden, for comparison
        bak = old.copy(); bak.name = 'Hair_R05_previous'; scene.collection.objects.link(bak); bak.hide_render = True; bak.hide_set(True)
    mats = list(old.data.materials); old.data = me
    for m in mats: me.materials.append(m)
    for m in list(old.modifiers): old.modifiers.remove(m)
    view = bpy.context.view_layer; view.objects.active = old
    m = old.modifiers.new('Fuse', 'REMESH'); m.mode = 'VOXEL'; m.voxel_size = VOXEL; m.use_smooth_shade = True
    m = old.modifiers.new('Soften', 'SMOOTH'); m.factor = .5; m.iterations = 2
    view.update(); new = bpy.data.meshes.new_from_object(old.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    old.modifiers.clear(); old.data = new; new.name = 'Claude_Hair_Carved'
    # Keep only the outer shell: drop islands the remesher leaves inside the solid.
    import bmesh
    bm = bmesh.new(); bm.from_mesh(new); bm.verts.ensure_lookup_table(); seen = np.zeros(len(bm.verts), bool); groups = []
    for s in bm.verts:
        if seen[s.index]: continue
        stack, g = [s], []; seen[s.index] = True
        while stack:
            a = stack.pop(); g.append(a)
            for e in a.link_edges:
                b = e.other_vert(a)
                if not seen[b.index]: seen[b.index] = True; stack.append(b)
        groups.append(g)
    groups.sort(key=len, reverse=True)
    for g in groups[1:]: bmesh.ops.delete(bm, geom=g, context='VERTS')
    bm.to_mesh(new); bm.free()
    for p in new.polygons: p.use_smooth = True
    print('hair: final verts', len(new.vertices), 'islands removed', len(groups) - 1, flush=True)
