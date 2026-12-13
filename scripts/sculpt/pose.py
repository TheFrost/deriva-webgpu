"""Floating pose and its seamless loop, authored on the FK rig.
Frame 0 holds the base pose (bind pose of the web model); 1 to LOOP is the cycle, LOOP + 1 equals 1."""
import math
import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector
from mathutils.bvhtree import BVHTree
import brush
from brush import ss

FPS, LOOP = 24, 240
PIVOT = (0, .010, 1.650)        # atlanto-occipital joint: between the ears, not at the collar

# Degrees about the world X (pitch), Y (roll), Z (yaw) axes, parent first.
POSE = {
    'Root': (-6, 11, 14), 'Pelvis': (5, 3, 3), 'Spine': (-6, -4, -3), 'Chest': (-7, -5, -5), 'Neck': (2, -1, -4),
    'Clavicle.L': (0, -9, 3), 'Clavicle.R': (0, 5, -3),
    'UpperArm.L': (-14, -13, 8), 'Forearm.L': (-36, -6, 10), 'Hand.L': (22, 6, 6),
    'UpperArm.R': (13, 9, -6), 'Forearm.R': (-26, 4, -10), 'Hand.R': (20, -4, 2),
    'Thigh.L': (-33, -5, 5), 'Shin.L': (64, 2, -2), 'Foot.L': (28, 0, 4), 'Toes.L': (10, 0, 0),
    'Thigh.R': (9, 3, -4), 'Shin.R': (24, 0, 2), 'Foot.R': (42, 2, -4), 'Toes.R': (14, 0, 0),
}
FINGERS = {'Index': 6, 'Middle': 14, 'Ring': 21, 'Pinky': 26, 'Thumb': 6}
HEAD = (3, 5, 2)                # absolute: towards the viewer, with a slight contrapposto tilt

# amplitude (deg) and phase lag (rad) per axis. The torso leads; hands and feet arrive late, as in water.
SWAY = {
    'Root': ((1.8, .00), (2.6, .05), (2.2, .28)), 'Pelvis': ((1.0, .28), (1.1, .18), (1.2, .41)),
    'Spine': ((1.5, .02), (1.5, .12), (1.1, .05)), 'Chest': ((1.9, .06), (1.7, .19), (1.6, .16)),
    'Neck': ((-1.0, .38), (-1.1, .43), (-.8, .42)), 'Head': ((-1.1, .54), (-1.4, .66), (-1.0, .52)),
    'Clavicle.L': ((.8, .45), (1.6, .46), (.8, .48)), 'Clavicle.R': ((-.7, .47), (-1.5, .53), (-.8, .45)),
    'UpperArm.L': ((3.2, .55), (4.6, .60), (2.6, .62)), 'UpperArm.R': ((-2.8, .58), (-4.0, .70), (-2.4, .60)),
    'Forearm.L': ((4.4, .95), (-2.2, 1.0), (2.4, .98)), 'Forearm.R': ((-3.6, 1.0), (2.2, .94), (-2.2, 1.0)),
    'Hand.L': ((6.5, 1.35), (-3.2, 1.4), (3.4, 1.5)), 'Hand.R': ((-6.0, 1.45), (2.8, 1.4), (-3.6, 1.5)),
    'Thigh.L': ((3.0, .60), (1.1, .68), (1.5, .62)), 'Thigh.R': ((-2.8, .70), (-1.1, .72), (-1.4, .62)),
    'Shin.L': ((4.6, 1.05), (1.0, 1.1), (.8, 1.0)), 'Shin.R': ((-4.2, .98), (-1.0, 1.1), (-.8, 1.0)),
    'Foot.L': ((5.5, 1.45), (1.2, 1.5), (1.8, 1.5)), 'Foot.R': ((4.8, 1.55), (-1.2, 1.5), (-1.9, 1.5)),
    'Toes.L': ((2.4, 1.8), (0, 0), (0, 0)), 'Toes.R': ((2.2, 1.9), (0, 0), (0, 0)),
}
DRIFT = ((.020, 1, -.24), (.014, 1, .9), (.038, 1, -.43))     # metres on X, Y, Z


def turn(pb, xyz):
    rest = pb.bone.matrix_local.to_quaternion(); x, y, z = (math.radians(a) for a in xyz)
    return rest.inverted() @ (Quaternion((0, 0, 1), z) @ Quaternion((0, 1, 0), y) @ Quaternion((1, 0, 0), x)) @ rest


def skull_weight(p):
    """Share of the head bone. The boundary follows the jawline, so throat and nape bend between skull and chest."""
    y, z = p[:, 1], p[:, 2]
    w = np.maximum(ss(1.030, 1.112, .75 * -y + .66 * z), ss(1.655, 1.690, z))
    return w * ss(1.535, 1.600, z)


def reweight(o, p):
    w = skull_weight(p); names = {g.index: g.name for g in o.vertex_groups}
    rest = np.zeros(len(p)); ng, hg = (o.vertex_groups.get(n) or o.vertex_groups.new(name=n) for n in ('Neck', 'Head'))
    for v in o.data.vertices:
        for g in v.groups:
            if names.get(g.group) in ('Neck', 'Head'): rest[v.index] += g.weight
    top = rest > 1e-4
    for vg, share in ((hg, rest * w), (ng, rest * (1 - w))):
        vg.remove(np.flatnonzero(top).tolist()); q = np.rint(share * 400).astype(int)
        for level in np.unique(q[top]):
            if level: vg.add(np.flatnonzero(top & (q == level)).tolist(), level / 400, 'REPLACE')


def clean_weights(o, p):
    """The first rig tied some fingertips to the thighs and split crotch and finger webs abruptly."""
    names = [g.name for g in o.vertex_groups]; W = np.zeros((len(p), len(names)))
    for v in o.data.vertices:
        for g in v.groups: W[v.index, g.group] = g.weight
    before = W.copy(); hand = np.abs(p[:, 0]) > .30
    stray = [i for i, n in enumerate(names) if n.split('.')[0] in ('Root', 'Pelvis', 'Spine', 'Chest', 'Thigh', 'Shin')]
    print('stray weights on hands', int((W[np.ix_(hand, stray)].max(1) > .001).sum()), flush=True)
    W[np.ix_(hand, stray)] = 0
    e = np.empty(len(o.data.edges) * 2, np.int32); o.data.edges.foreach_get('vertices', e); e = e.reshape(-1, 2)
    n = np.bincount(e.ravel(), minlength=len(p))[:, None].clip(1)
    crotch = ss(.09, .03, np.abs(p[:, 0])) * ss(.74, .78, p[:, 2]) * ss(1.0, .94, p[:, 2])
    from body import KNEE
    knee = ss(.10, .05, np.abs(p[:, 2] - KNEE[2])) * (~hand)
    for it in range(60):
        m = np.maximum(np.maximum(crotch, knee * (it < 25)), (hand if it < 10 else 0) * 1.)[:, None]
        mean = np.zeros_like(W)
        for k in np.flatnonzero(W.any(0)):
            mean[:, k] = np.bincount(e[:, 0], W[e[:, 1], k], len(p)) + np.bincount(e[:, 1], W[e[:, 0], k], len(p))
        W += (mean / n - W) * .6 * m
    W[W < np.sort(W, 1)[:, -4:-3]] = 0; W /= W.sum(1, keepdims=True)
    moved = np.abs(W - before).max(1) > .002
    for i, vg in enumerate(o.vertex_groups):
        ids = np.flatnonzero(moved & ((W[:, i] > 0) | (before[:, i] > 0)))
        for v in ids:
            if W[v, i] > 0: vg.add([int(v)], float(W[v, i]), 'REPLACE')
            else: vg.remove([int(v)])


def build(scene, skin):
    rig = scene.objects['David | Rig']; view = bpy.context.view_layer
    scene.frame_set(1)
    bpy.ops.object.select_all(action='DESELECT'); rig.hide_set(False); rig.select_set(True); view.objects.active = rig
    hair = scene.objects['Frost_Hair_Carved']; world = hair.matrix_world.copy()
    bpy.ops.object.mode_set(mode='EDIT'); eb = rig.data.edit_bones
    eb['Neck'].tail = PIVOT; eb['Head'].head = PIVOT
    bpy.ops.object.mode_set(mode='OBJECT')
    if rig.animation_data and rig.animation_data.action:
        rig.animation_data.action.use_fake_user = True; rig.animation_data.action = None
    for pb in rig.pose.bones:
        pb.rotation_mode = 'QUATERNION'; pb.rotation_quaternion = (1, 0, 0, 0); pb.location = (0, 0, 0)
    view.update(); hair.matrix_world = world; view.update()
    clean_weights(scene.objects['Frost_David_Cuerpo_AD11'], skin['Frost_David_Cuerpo_AD11'][0])
    for name in ('Frost_David_Cabeza_AD04', 'Frost_David_Cuerpo_AD11'): reweight(scene.objects[name], skin[name][0])
    # Dual quaternions swell the raised shoulder; plain blending is also what the web player uses.
    for o in scene.objects:
        for m in o.modifiers:
            if m.type == 'ARMATURE': m.use_deform_preserve_volume = False

    base = {pb.name: turn(pb, POSE.get(pb.name, (0, 0, 0))) for pb in rig.pose.bones}
    for side, sn in (('L', 1), ('R', -1)):
        for name, deg in FINGERS.items():
            pb = rig.pose.bones[name + '.' + side]; r = pb.bone.matrix_local.to_quaternion()
            axis = Vector((.08, sn, 0)) if name != 'Thumb' else Vector((.8, .45 * sn, 0))
            base[pb.name] = r.inverted() @ Quaternion(axis.normalized(), math.radians(deg * (1 if side == 'L' else .75))) @ r
    for pb in rig.pose.bones: pb.rotation_quaternion = base[pb.name]
    view.update()
    head = rig.pose.bones['Head']; x, y, z = (math.radians(a) for a in HEAD)
    want = Quaternion((0, 0, 1), z) @ Quaternion((0, 1, 0), y) @ Quaternion((1, 0, 0), x) @ head.bone.matrix_local.to_quaternion()
    m = want.to_matrix().to_4x4(); m.translation = head.matrix.translation; head.matrix = m; view.update()
    base['Head'] = head.rotation_quaternion.copy()

    motion = dict(SWAY)
    for side, sg in (('L', 1), ('R', -1)):
        for i, d in enumerate(FINGERS): motion[d + '.' + side] = ((.8, 1.7), (sg * (3.0 + i * .5), 1.75 + i * .12), (.6, 1.9))
    rig.animation_data_create(); rig.animation_data.action = bpy.data.actions.new('David | Flotar 10 s')
    root = rig.pose.bones['Root']; rr = root.bone.matrix_local.to_quaternion().inverted()
    for fr in range(0, LOOP + 2):
        t = 2 * math.pi * ((fr - 1) % LOOP) / LOOP
        # A quieter second harmonic keeps the cycle from feeling like a pendulum.
        wave = lambda lag: 0 if fr == 0 else math.sin(t - lag) + .22 * math.sin(2 * t - 2.3 * lag + .8)
        for pb in rig.pose.bones:
            pb.rotation_quaternion = base[pb.name] @ turn(pb, [a * wave(lag) for a, lag in motion.get(pb.name, ((0, 0),) * 3)])
            pb.keyframe_insert('rotation_quaternion', frame=fr, group=pb.name)
        root.location = rr @ Vector([0 if fr == 0 else a * math.sin(k * t + ph) for a, k, ph in DRIFT])
        root.keyframe_insert('location', frame=fr, group='Root')
    scene.render.fps = FPS; scene.frame_start = 1; scene.frame_end = LOOP
    scene.timeline_markers.clear()
    for n, f in (('Pose base', 0), ('Loop', 1), ('Cierre', LOOP + 1)): scene.timeline_markers.new(n, frame=f)
    scene.frame_set(0); view.update()
    clear_drape(scene, rig)


def clear_drape(scene, rig):
    """Push the garment out of the posed body, stored as a shape key in the bind pose."""
    cloth, body = scene.objects['Frost_David_Drapery'], scene.objects['Frost_David_Cuerpo_AD11']
    dg = bpy.context.evaluated_depsgraph_get(); tree = BVHTree.FromObject(body, dg)
    p = brush.evaluated(cloth); from drape import NT
    start = p.copy(); grid = p.reshape(-1, NT, 3); rows = len(grid); pair = None
    for it in range(4):
        d = np.zeros(len(p)); n = np.zeros_like(p)
        for i, q in enumerate(p):
            hit, normal, _, dist = tree.find_nearest(Vector(q), .06)
            if hit is None: continue
            gap = (Vector(q) - hit).dot(normal)
            if gap < .006: d[i] = min(.006 - gap, .03); n[i] = normal
        g = d.reshape(rows, NT); gn = n.reshape(rows, NT, 3) * g[..., None]
        # Share the correction between the two faces of the sheet, so it keeps its thickness.
        half = (rows - 2) // 2; outer, inner = slice(0, half), slice(half + 1, 2 * half + 1)
        a, b = gn[outer], gn[inner][::-1]; pick = np.where((np.linalg.norm(a, axis=2) > np.linalg.norm(b, axis=2))[..., None], a, b)
        for _ in range(45):
            s = (np.roll(pick, 3, 1) + 2 * pick + np.roll(pick, -3, 1)) / 4; s[2:-2] = (s[:-4] + 2 * s[2:-2] + s[4:]) / 4
            pick = np.where((np.linalg.norm(s, axis=2) > np.linalg.norm(pick, axis=2))[..., None], s, .5 * (s + pick))
        for _ in range(25): pick = (np.roll(pick, 2, 1) + 2 * pick + np.roll(pick, -2, 1)) / 4; pick[1:-1] = (pick[:-2] + 2 * pick[1:-1] + pick[2:]) / 4
        out = np.zeros_like(gn); out[outer] = pick; out[inner] = pick[::-1]; out[half] = pick[-1]; out[-1] = pick[0]
        p = p + out.reshape(-1, 3)
        print('drape clearance pass', it, 'inside', int((d > .006).sum()), 'max mm', round(1000 * d.max(), 1), flush=True)
    delta = p - start
    # Back to the bind pose through the inverse of each vertex's blended rotation.
    names = {g.index: g.name for g in cloth.vertex_groups}; mats = {b.name: np.array((b.matrix @ b.bone.matrix_local.inverted()).to_3x3()) for b in rig.pose.bones}
    M = np.zeros((len(p), 3, 3))
    for v in cloth.data.vertices:
        for g in v.groups: M[v.index] += g.weight * mats[names[g.group]]
    delta = np.linalg.solve(M, delta[..., None])[..., 0]
    rest = brush.coords(cloth.data)
    cloth.shape_key_add(name='Basis'); k = cloth.shape_key_add(name='Clearance_Flotar')
    k.data.foreach_set('co', (rest + delta).astype(np.float32).ravel()); k.value = 1
