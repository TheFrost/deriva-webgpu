"""Bake the floating figure for the web: the floating pose becomes the bind pose, plus one looping clip.
 Reads the .blend, never saves it. Blender 5.3."""
import os
import sys
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

out = Path(__file__).resolve().parent.parent / '.cache' / 'david-raw.glb'
scene = bpy.context.scene
scene.frame_set(0)                          # base of the floating pose, see scripts/sculpt/pose.py
view = bpy.context.view_layer
rig = scene.objects['David | Rig']
body, head, hair, cloth = 'Frost_David_Cuerpo_AD11', 'Frost_David_Cabeza_AD04', 'Frost_Hair_Carved', 'Frost_David_Drapery'
eyes = ('Ojo_Izq', 'Ojo_Der')
targets = {body: int(os.getenv('BODY', 58000)), head: int(os.getenv('HEAD', 48000)), hair: int(os.getenv('HAIR', 90000)), cloth: int(os.getenv('CLOTH', 34000)), eyes[0]: None, eyes[1]: None}
objects = [scene.objects[n] for n in targets]
WORK = {hair: 420000, cloth: 260000}                      # first reduction, before testing visibility


def active(o):
    bpy.ops.object.select_all(action='DESELECT'); o.hide_set(False); o.select_set(True); view.objects.active = o


def decimate(o, count, weights=None):
    if count >= len(o.data.vertices): return
    m = o.modifiers.new('Reduce', 'DECIMATE'); m.ratio = count / len(o.data.vertices); m.use_collapse_triangulate = True
    if weights is not None:
        vg = o.vertex_groups.new(name='Detail')
        for level in range(1, 11):
            ids = np.flatnonzero(np.rint(weights * 10) == level)
            if len(ids): vg.add(ids.tolist(), level / 10, 'REPLACE')
        # The modifier protects low weights once the group is inverted.
        m.vertex_group = vg.name; m.invert_vertex_group = True; m.vertex_group_factor = 4.
    o.modifiers.move(len(o.modifiers) - 1, 0); active(o)
    bpy.ops.object.modifier_apply(modifier=m.name)
    if weights is not None: o.vertex_groups.remove(o.vertex_groups['Detail'])


def positions(o):
    a = np.empty(len(o.data.vertices) * 3, np.float32); o.data.vertices.foreach_get('co', a)
    m = np.array(o.matrix_world); return a.reshape(-1, 3) @ m[:3, :3].T + m[:3, 3]


def tree_of(obs):
    v, f = [], []
    for o in obs:
        n = len(v); v.extend(map(Vector, positions(o))); f.extend(tuple(n + i for i in p.vertices) for p in o.data.polygons)
    return BVHTree.FromPolygons(v, f)


graph = bpy.context.evaluated_depsgraph_get()
meshes = [bpy.data.meshes.new_from_object(o.evaluated_get(graph), preserve_all_data_layers=True, depsgraph=graph) for o in objects]
source = {}
# The collar band is defined in the original standing pose; remember where each posed point came from.
bind_z = {}
for n, m in ((body, meshes[0]), (head, meshes[1])):
    o = scene.objects[n]; saved = [(x, x.show_viewport) for x in o.modifiers]
    for x, _ in saved: x.show_viewport = False
    view.update(); e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()); t = e.to_mesh()
    a = np.empty(len(t.vertices) * 3, np.float32); t.vertices.foreach_get('co', a); e.to_mesh_clear()
    for x, v in saved: x.show_viewport = v
    b = np.empty(len(m.vertices) * 3, np.float32); m.vertices.foreach_get('co', b)
    z0 = a.reshape(-1, 3)[:, 2]; near = np.flatnonzero(np.abs(z0 - 1.56) < .03); kd = KDTree(len(near))
    for i in near: kd.insert(b.reshape(-1, 3)[i], i)
    kd.balance(); bind_z[n] = (kd, z0)
view.update()


def standing_z(o):
    kd, z0 = bind_z[o.name]
    return np.array([z0[kd.find(p)[1]] if kd.find(p)[2] < .004 else 9. for p in positions(o)])


# Sample the loop in armature space, then turn the floating pose into the rest pose.
names = [b.name for b in rig.pose.bones]; start, end = scene.frame_start, scene.frame_end + 1
samples = []
for f in range(start, end + 1):
    scene.frame_set(f); samples.append({b.name: b.matrix.copy() for b in rig.pose.bones})
assert max(abs(samples[0][n][i][j] - samples[-1][n][i][j]) for n in names for i in range(4) for j in range(4)) < 1e-5, 'loop does not close'
scene.frame_set(0); view.update()
for o, mesh in zip(objects, meshes):
    o.animation_data_clear()
    for mod in list(o.modifiers):
        o.modifiers.remove(mod)
    o.data = mesh
    assert (o.parent_bone == 'Head' and o.parent_type == 'BONE') if o.name == hair else o.parent == rig
    for p in mesh.polygons: p.use_smooth = True
    # Keep the dense normals: the light mesh is shaded with them.
    if o.name not in eyes:
        mesh.calc_loop_triangles()
        tri = np.empty(len(mesh.loop_triangles) * 3, np.int32); mesh.loop_triangles.foreach_get('vertices', tri)
        nrm = np.empty(len(mesh.vertices) * 3, np.float32); mesh.vertices.foreach_get('normal', nrm)
        pos = np.empty(len(mesh.vertices) * 3, np.float32); mesh.vertices.foreach_get('co', pos)
        source[o.name] = (pos.reshape(-1, 3), nrm.reshape(-1, 3), tri.reshape(-1, 3))
    if o.name in WORK: decimate(o, WORK[o.name])
    print(o.name, 'dense', len(mesh.vertices), flush=True)

view.objects.active = rig; rig.hide_set(False); bpy.ops.object.mode_set(mode='POSE')
hair_world = scene.objects[hair].matrix_world.copy()
rig.animation_data_clear(); bpy.ops.pose.armature_apply(selected=False); bpy.ops.object.mode_set(mode='OBJECT'); view.update()
scene.objects[hair].matrix_world = hair_world; view.update()
for o in objects:
    if o.name != hair: m = o.modifiers.new('Skin', 'ARMATURE'); m.object = rig

# Delete what no outside viewpoint can reach: scalp under the hair, inner pockets of the curls.
tree = tree_of(objects)
g = (np.arange(96) + .5) / 96; phi = np.arange(96) * 2.399963
sphere = [Vector((np.sqrt(1 - (1 - 2 * a)**2) * np.cos(b), np.sqrt(1 - (1 - 2 * a)**2) * np.sin(b), 1 - 2 * a)) for a, b in zip(g, phi)]
for name in (head, hair, body, cloth):
    o = scene.objects[name]; me = o.data; nm = o.matrix_world.to_3x3(); w = positions(o); hidden = np.ones(len(w), bool)
    # Skin folds open while he moves, so on the body only what the cloth alone covers may go.
    against = tree_of([scene.objects[cloth]]) if name == body else tree
    for v in me.vertices:
        n = (nm @ v.normal).normalized(); p = Vector(w[v.index]) + n * .0004
        for r in sphere:
            if r.dot(n) > .03 and against.ray_cast(p, r, .6)[0] is None: hidden[v.index] = False; break
    ed = np.empty(len(me.edges) * 2, np.int32); me.edges.foreach_get('vertices', ed); ed = ed.reshape(-1, 2)
    for _ in range(9 if name == body else 4):                     # leave a margin around anything visible
        seen = ~hidden; hidden[ed[seen[ed[:, 0]], 1]] = False; hidden[ed[seen[ed[:, 1]], 0]] = False
    if name == head:                                                       # the nape slides under the hair
        hg = o.vertex_groups['Head'].index
        for v in me.vertices: hidden[v.index] &= any(g.group == hg and g.weight > .98 for g in v.groups)
    bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[bm.verts[i] for i in np.flatnonzero(hidden)], context='VERTS'); bm.to_mesh(me); bm.free()
    print(name, 'hidden vertices removed', int(hidden.sum()), flush=True)

for o in objects:
    count = targets[o.name]
    if count:
        # Quadrics already spend triangles where there is relief. Only the collar overlap is locked.
        lock = None
        if o.name in (body, head): z = standing_z(o); lock = ((z > 1.5575) & (z < 1.5635)).astype(float)
        decimate(o, count, lock)
        pos, nrm, tri = source[o.name]
        dense = BVHTree.FromPolygons(list(map(Vector, pos)), tri.tolist(), all_triangles=True)
        normals = []
        for v in o.data.vertices:
            q, _, f, _ = dense.find_nearest(v.co); a, b, c = tri[f]
            A, B, Cc = pos[a], pos[b], pos[c]; e0, e1, e2 = B - A, Cc - A, np.array(q) - A
            d00, d01, d11, d20, d21 = e0 @ e0, e0 @ e1, e1 @ e1, e2 @ e0, e2 @ e1; den = d00 * d11 - d01 * d01
            i = (d11 * d20 - d01 * d21) / den if den > 1e-20 else 0; j = (d00 * d21 - d01 * d20) / den if den > 1e-20 else 0
            n = Vector(nrm[a] * (1 - i - j) + nrm[b] * i + nrm[c] * j).normalized()
            normals.append(n if n.dot(v.normal) > .35 else v.normal.copy())
    if o.name == hair: o.vertex_groups.clear()
    o.data.validate(); o.data.update()
    for p in o.data.polygons: p.use_smooth = True
    if count: o.data.normals_split_custom_set_from_vertices(normals)
    print(o.name, 'web', len(o.data.vertices), flush=True)

# Cycles bakes into vertices. R: contact occlusion, G: broad visibility, B: translucency.
for o in scene.objects:
    if o.type in ('MESH', 'CURVE', 'LIGHT'): o.hide_render = o not in objects
scene.render.engine = 'CYCLES'; scene.cycles.samples = 160
prefs = bpy.context.preferences.addons['cycles'].preferences
prefs.compute_device_type = 'METAL'; prefs.get_devices(); scene.cycles.device = 'GPU'
world = bpy.data.worlds.new('Bake'); scene.world = world
clay = bpy.data.materials.new('Bake'); clay.use_nodes = True
for o in objects:
    o.data.materials.clear(); o.data.materials.append(clay)
    for a in list(o.data.color_attributes): o.data.color_attributes.remove(a)


def bake(distance, flip=False):
    world.light_settings.distance = distance; result = {}
    if flip:
        for o in objects: o.data.flip_normals()
    for o in objects:
        # Thickness looks inwards, so neighbours must not count.
        if flip:
            for other in objects: other.hide_render = other is not o
        a = o.data.color_attributes.new('Bake', 'FLOAT_COLOR', 'POINT'); o.data.color_attributes.active_color = a
        active(o); bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')
        c = np.empty(len(o.data.vertices) * 4, np.float32); o.data.color_attributes['Bake'].data.foreach_get('color', c)
        result[o.name] = c.reshape(-1, 4)[:, 0].copy(); o.data.color_attributes.remove(o.data.color_attributes['Bake'])
    if flip:
        for o in objects: o.data.flip_normals(); o.hide_render = False
    return result


normals_before = {o.name: len(o.data.vertices) for o in objects}
custom = {}
for o in objects:
    n = np.empty(len(o.data.loops) * 3, np.float32); o.data.corner_normals.foreach_get('vector', n)
    li = np.empty(len(o.data.loops), np.int32); o.data.loops.foreach_get('vertex_index', li)
    vn = np.zeros((len(o.data.vertices), 3), np.float32); vn[li] = n.reshape(-1, 3); custom[o.name] = vn
contact, broad = bake(.014), bake(.16)
thin = bake(.030, flip=True)
# Head and torso overlap at the collar and would occlude each other: borrow the values just outside the band.
for name, side in ((head, 1), (body, -1)):
    p = positions(scene.objects[name]); h = standing_z(scene.objects[name]); h = np.where(h > 2, 1, (h - 1.5605) * side)
    band, donor = np.flatnonzero(h < .006), np.flatnonzero((h >= .006) & (h < .014))
    kd = KDTree(len(donor)); [kd.insert(p[i], i) for i in donor]; kd.balance()
    near = np.array([[k for _, k, _ in kd.find_n(p[i], 6)] for i in band])
    for b in (contact, broad, thin): b[name][band] = b[name][near].mean(1)
for o in objects:
    if o.name in eyes: thin[o.name][:] = .85     # solid spheres in the socket, not thin shells
    if o.name not in eyes: o.data.normals_split_custom_set_from_vertices(custom[o.name].tolist())
    a = o.data.color_attributes.new('Stone', 'FLOAT_COLOR', 'POINT'); o.data.color_attributes.active_color = a
    c = np.ones((len(o.data.vertices), 4), np.float32)
    for k, b in enumerate((contact, broad, thin)): c[:, k] = np.clip(b[o.name], 0, 1)
    c[:, 3] = 0                             # alpha: how freely the cloth flutters
    if o.name == cloth:
        hip = o.vertex_groups['Pelvis'].index
        c[:, 3] = [1 - min(1., sum(g.weight for g in v.groups if g.group == hip)) for v in o.data.vertices]
    a.data.foreach_set('color', c.ravel())
    print(o.name, 'bake p05/p50/p95', [np.percentile(c[:, k], (5, 50, 95)).round(3).tolist() for k in range(3)], flush=True)
    o.data.materials.clear()

# Re-author the loop against the new rest pose.
rig.animation_data_create(); rig.animation_data.action = bpy.data.actions.new('Flotar')
rest = {b.name: b.matrix_local.copy() for b in rig.data.bones}
for k, frame in enumerate(samples):
    for pb in rig.pose.bones:
        par = pb.parent
        local_rest = rest[par.name].inverted() @ rest[pb.name] if par else rest[pb.name]
        local = frame[par.name].inverted() @ frame[pb.name] if par else frame[pb.name]
        loc, q, _ = (local_rest.inverted() @ local).decompose()
        if k and pb.rotation_quaternion.dot(q) < 0: q.negate()
        pb.rotation_quaternion = q; pb.keyframe_insert('rotation_quaternion', frame=k)
        if not par: pb.location = loc; pb.keyframe_insert('location', frame=k)
scene.frame_start, scene.frame_end = 0, len(samples) - 1

bpy.ops.object.select_all(action='DESELECT')
for o in [rig] + objects: o.hide_render = False; o.hide_set(False); o.select_set(True)
# Full floats here. scripts/pack.mjs quantises and compresses afterwards.
bpy.ops.export_scene.gltf(filepath=str(out), export_format='GLB', use_selection=True, export_skins=True,
    export_animations=True, export_animation_mode='ACTIVE_ACTIONS', export_force_sampling=True, export_frame_range=True, export_anim_slide_to_zero=True, export_morph=False, export_texcoords=False, export_materials='PLACEHOLDER',
    export_vertex_color='ACTIVE', export_active_vertex_color_when_no_material=True, export_yup=True,
    export_rest_position_armature=True, export_leaf_bone=False)
print(out, out.stat().st_size)
