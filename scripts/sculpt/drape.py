"""Wrapped cloth: a rolled waistband, swags gathered at the left hip and a loose flap.
Built as one thick sheet around the hips, in the bind pose."""
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from brush import ss

NT, NV = 900, 300             # around, top to hem
TUCK = np.radians(52)         # where the folds gather (his left hip)


def ridge(d, w, under=.38):
    """Fold profile: long rounded back, short undercut."""
    return np.where(d < 0, np.exp(-(d / w)**2), np.exp(-(d / (under * w))**2))


def build(scene, body, tris):
    old = scene.objects['Frost_David_Drapery']
    keep = (body[:, 2] > .70) & (body[:, 2] < 1.20) & (np.abs(body[:, 0]) < .23)
    idx = -np.ones(len(body), int); idx[keep] = np.arange(keep.sum()); t = tris[keep[tris].all(1)]
    tree = BVHTree.FromPolygons(list(map(Vector, body[keep])), idx[t].tolist(), all_triangles=True)
    # Hull radius of hips and thighs: seen from outside, so the gap between the legs is bridged.
    ta = np.linspace(-np.pi, np.pi, 181)[:-1]; za = np.linspace(.74, 1.16, 64); hull = np.zeros((64, 180))
    for i, z in enumerate(za):
        for j, a in enumerate(ta):
            d = Vector((np.sin(a), -np.cos(a), 0)); hit = tree.ray_cast(Vector((0, .01, z)) + d * .5, -d, .5)[0]
            hull[i, j] = .5 - (Vector((0, .01, z)) + d * .5 - hit).length if hit is not None else 0
    for _ in range(3):
        hull = np.maximum(hull, (np.roll(hull, 1, 1) + np.roll(hull, -1, 1)) / 2)
    for _ in range(10):
        hull = (np.roll(hull, 1, 1) + 2 * hull + np.roll(hull, -1, 1)) / 4
        hull[1:-1] = (hull[:-2] + 2 * hull[1:-1] + hull[2:]) / 4
    hull = np.maximum.accumulate(hull[::-1] * .9995, 0)[::-1]   # cloth hangs from the widest point, it does not hug

    th = np.linspace(-np.pi, np.pi, NT, endpoint=False); v = np.linspace(0, 1, NV)
    T, W = np.meshgrid(th, v)
    top = 1.063 + .020 * np.cos(T - TUCK) - .030 * np.exp(-((T + .10) / .55)**2) + .016 * np.exp(-((T - TUCK) / .22)**2) + .010 * np.exp(-((T + 1.15) / .35)**2)
    hem = .812 - .022 * np.cos(T - .35) - .026 * np.exp(-((T - .30) / .30)**2) + .007 * np.sin(5 * T + 1) + .004 * np.sin(11 * T)
    Z = top + (hem - top) * W
    f = (Z - .74) / .42 * 63; i = np.clip(f.astype(int), 0, 62); fz = np.clip(f - i, 0, 1)
    g = (T + np.pi) / (2 * np.pi) * 180; j = g.astype(int) % 180; gj = g - g.astype(int)
    base = (hull[i, j] * (1 - gj) + hull[i, (j + 1) % 180] * gj) * (1 - fz) + (hull[i + 1, j] * (1 - gj) + hull[i + 1, (j + 1) % 180] * gj) * fz
    full = base.max(0)[None]; full = (np.roll(full, 25, 1) + 2 * full + np.roll(full, -25, 1)) / 4
    base = np.maximum(base, base + (full * .93 - base) * ss(.15, .60, W))
    for _ in range(14):      # no trace of the coarse hull grid
        base = (np.roll(base, 4, 1) + 2 * base + np.roll(base, -4, 1)) / 4
        base[3:-3] = (base[:-6] + 2 * base[3:-3] + base[6:]) / 4
    R0 = .165; s = T * R0                       # arc length in metres for laying out folds
    disp = np.zeros_like(Z); st = TUCK * R0; zt = 1.070
    rng = np.random.default_rng(1501)

    # Waistband: cloth rolled over itself, twisting slightly.
    below = top - Z
    for k, (off, w, amp) in enumerate(((.010, .0115, .0095), (.029, .0120, .0085), (.048, .0110, .0060))):
        o = off + .0060 * np.sin(2.0 * T + 1.7 * k) + .0030 * np.sin(5 * T + k)
        disp = np.maximum(disp, amp * ridge(below - o, w, .7))

    # Swags fan out from the tuck over the front, and round the back from the other side.
    def swags(ends, sign, amp0, width):
        nonlocal disp
        for k, (se, ze, sag) in enumerate(ends):
            x = (s - st) * sign; x = np.where(x < 0, x + 2 * np.pi * R0, x); L = (se - st) * sign
            q = np.clip(x / L, 0, 1)
            zc = zt + (ze - zt) * q**1.15 - sag * np.sin(np.pi * q)**1.2 + .004 * np.sin(9 * q + 2 * k)
            slope = np.gradient(zc, axis=1) / (2 * np.pi * R0 / NT)
            d = (zc - Z) / np.hypot(1, slope)
            w = width * (.45 + .75 * q) * rng.uniform(.85, 1.2)
            amp = amp0 * ss(0, .10, q) * ss(1.06, .70, x / L) * rng.uniform(.75, 1.25) * ss(.0, .05, Z - hem + .012)
            disp = np.maximum(disp, amp * ridge(d, w)) + .12 * amp * ridge(d, w)
    swags([(-.215, 1.034, .010), (-.225, 1.002, .018), (-.220, .965, .026), (-.200, .925, .032), (-.165, .880, .034),
           (-.110, .842, .030), (-.050, .815, .022), (.010, .800, .012), (.065, .800, .004)], -1, .0125, .0145)
    swags([(.50, 1.030, .010), (.52, .990, .020), (.50, .945, .028), (.44, .895, .030), (.36, .845, .022), (.27, .812, .010)], 1, .0105, .0165)
    # Overlapping edge of the outer layer, from the tuck down to the hem.
    edge = st - .030 - .105 * ss(0, 1, W) + .006 * np.sin(7 * W)
    disp += .0055 * ss(-.0022, .0022, edge - s) * ss(edge.min() - .36, edge.min() - .16, s) * ss(0, .16, W)
    # Gathered knot of cloth at the tuck, and hem flutes that open as if air moved below.
    r = np.hypot((s - st) / .017, (Z - zt + .006) / .022); disp += .0150 * np.exp(-r**2) * (1 + .25 * np.cos(6 * np.arctan2(Z - zt, s - st)))
    flute = np.sin(9 * T + 1.3 * np.sin(2 * T)) * .5 + np.sin(17 * T + 2) * .22
    disp += ss(.45, 1, W) * (.010 + .0085 * flute)
    thick = .0052
    rad = base + .0045 + thick + disp
    def ring(r): return np.stack([np.sin(T) * r, .01 - np.cos(T) * r, Z], -1)
    outer, inner = ring(rad), ring(np.maximum(rad - thick - .35 * np.maximum(disp, 0), base + .0025))
    # Rounded lips at both borders.
    lip = lambda a, b, up: (a + b) / 2 + np.array([0, 0, up])
    V = np.concatenate([outer, lip(outer[-1:], inner[-1:], -.0022), inner[::-1], lip(outer[:1], inner[:1], .0026)])
    n = len(V); ii = np.arange(n)[:, None]; jj = np.arange(NT)[None]
    a = ii * NT + jj; b = ii * NT + (jj + 1) % NT; c = (ii + 1) % n * NT + (jj + 1) % NT; d = (ii + 1) % n * NT + jj
    V = V.reshape(-1, 3); F = np.stack([a, d, c, b], -1).reshape(-1, 4)
    me = bpy.data.meshes.new('Claude_Drape'); me.from_pydata(V.tolist(), [], F.tolist()); me.update()
    import bmesh
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    if not scene.objects.get('Drapery_R12_previous'):
        bak = old.copy(); bak.name = 'Drapery_R12_previous'; scene.collection.objects.link(bak); bak.hide_render = True; bak.hide_set(True)
    mats = list(old.data.materials); old.vertex_groups.clear(); old.animation_data_clear(); old.data = me
    for m in mats: me.materials.append(m)
    for p in me.polygons: p.use_smooth = True
    # Same binding idea as the first garment: waist on the pelvis, hem follows the thighs.
    z, x = V[:, 2], V[:, 0]
    q = .88 * (1 - ss(.82, 1.03, z)); k = ss(-.085, .085, x)
    for name, w in (('Pelvis', 1 - q), ('Thigh.L', q * k), ('Thigh.R', q * (1 - k))):
        vg = old.vertex_groups.new(name=name); w = np.rint(w * 200).astype(int)
        for level in np.unique(w):
            if level: vg.add(np.flatnonzero(w == level).tolist(), level / 200, 'REPLACE')
    print('drape verts', len(V), flush=True)
