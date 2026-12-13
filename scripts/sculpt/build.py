"""Sculpt pass on the _claude_ copy of the .blend. Usage:
blender -b _claude_David_Rig_04.blend -P build.py -- <output.blend> [nohair]
Refuses to write over any file whose name lacks the _claude_ prefix."""
import sys
from pathlib import Path
import bpy
import numpy as np
sys.path.insert(0, str(Path(__file__).parent)); sys.dont_write_bytecode = True
import brush, body, face

args = sys.argv[sys.argv.index('--') + 1:]
out = Path(args[0]); assert out.name.startswith('_claude_'), out
s = bpy.context.scene; s.frame_set(1)
KEY = 'Claude_Anatomy'
skin = {}
for name in ('Frost_David_Cabeza_AD04', 'Frost_David_Cuerpo_AD11'):
    o = s.objects[name]
    old = o.data.shape_keys.key_blocks.get(KEY)
    if old: o.shape_key_remove(old)
    bpy.context.view_layer.update()
    co = brush.evaluated(o); edges, tris = brush.topology(o.data)
    new = face.anatomy(co, edges, tris, 'Cabeza' in name)
    if 'Cuerpo' in name: new = body.anatomy(new, edges, tris)
    base = np.empty(len(co) * 3, np.float32); o.data.shape_keys.key_blocks[0].data.foreach_get('co', base)
    k = o.shape_key_add(name=KEY, from_mix=False)
    k.data.foreach_set('co', (base.reshape(-1, 3) + (new - co)).astype(np.float32).ravel()); k.value = 1
    skin[name] = (new, tris)
    print(name, 'max move mm', 1000 * np.linalg.norm(new - co, axis=1).max(), flush=True)
import drape
drape.build(s, *skin['Frost_David_Cuerpo_AD11'])
if 'nohair' not in args:
    import hair
    hair.build(s, skin)
import pose
pose.build(s, skin)
bpy.ops.wm.save_as_mainfile(filepath=str(out), compress=False)
