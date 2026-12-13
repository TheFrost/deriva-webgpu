import bpy, sys
from mathutils import Vector
s=bpy.context.scene
s.frame_set(int(sys.argv[-1]))
r=bpy.data.objects['David | Rig']
def v(x):
    return tuple(round(t,5) for t in x)
print('RIG',r.matrix_world, len(r.data.bones))
for b in r.pose.bones:
    if b.name in ['Neck','Head','Eye.L','Eye.R']:
        print(b.name,b.parent.name,v(b.head),v(b.tail),v(b.matrix_basis.to_quaternion()),[(c.type,c.influence) for c in b.constraints],b.matrix)
if s.frame_current==1:
    print([p.identifier for p in bpy.ops.export_scene.gltf.get_rna_type().properties if any(t in p.identifier for t in ('skin','bone','pose','armature','rest','animation','material'))])
    for o in s.objects:
        if o.type!='MESH': continue
        a=[o.matrix_world@Vector(p) for p in o.bound_box]
        print(o.name,len(o.data.vertices),v(map(min,zip(*a))),v(map(max,zip(*a))),o.hide_render,o.hide_get(),o.parent and o.parent.name,o.parent_type,o.parent_bone,[m.type for m in o.modifiers],[m.name for m in o.data.materials if m],len(o.vertex_groups),o.data.shape_keys and o.data.shape_keys.name)
        if o.name.startswith(('Frost','Ojo')):
            print(o.matrix_world,[(c.type,c.target.name if hasattr(c,'target') and c.target else '') for c in o.constraints])
