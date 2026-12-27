"""Reload exported GLB files (not the working scene) and render them.

blender -b --factory-startup -P check_glb.py -- glb_dir render_dir

One image per colour variant; wheels (objects named roue_* or wheel_*) are turned 45 degrees
so a wheel that was not separated properly shows up.
"""
import glob
import json
import math
import os
import struct
import sys
import tempfile

import bpy
import mathutils

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import studio

glb_dir, out_dir = sys.argv[sys.argv.index('--') + 1:][:2]
os.makedirs(out_dir, exist_ok=True)

for path in sorted(glob.glob(os.path.join(glb_dir, '*.glb'))):
    name = os.path.basename(path)[:-4]
    b = open(path, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + n]); rest = b[20 + n:]
    variants = j.get('extensions', {}).get('KHR_materials_variants', {}).get('variants', [])
    for k in range(max(1, len(variants))):
        jj = json.loads(json.dumps(j))
        for mesh in jj.get('meshes', []):
            for p in mesh['primitives']:
                for m in p.get('extensions', {}).get('KHR_materials_variants', {}).get('mappings', []):
                    if k in m['variants']:
                        p['material'] = m['material']
                p.get('extensions', {}).pop('KHR_materials_variants', None)
        jj.get('extensions', {}).pop('KHR_materials_variants', None)
        jj['extensionsUsed'] = [e for e in jj.get('extensionsUsed', []) if e != 'KHR_materials_variants']
        if not jj['extensionsUsed']:
            del jj['extensionsUsed']
        t = json.dumps(jj, separators=(',', ':')).encode(); t += b' ' * (-len(t) % 4)
        tmp = os.path.join(tempfile.gettempdir(), 'check_variant.glb')
        with open(tmp, 'wb') as f:
            f.write(struct.pack('<III', 0x46546C67, 2, 20 + len(t) + len(rest)) + struct.pack('<II', len(t), 0x4E4F534A) + t + rest)
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=tmp); bpy.context.view_layer.update()
        objects = list(bpy.context.scene.objects)
        for o in objects:
            if o.type == 'EMPTY' and o.name.startswith(('roue_', 'wheel_')):
                o.rotation_mode = 'XYZ'; o.rotation_euler[1] += math.radians(45)
        bpy.context.view_layer.update()
        pts = [o.matrix_world @ mathutils.Vector(v) for o in objects if o.type == 'MESH' for v in o.bound_box]
        lo = [min(p[i] for p in pts) for i in range(3)]; hi = [max(p[i] for p in pts) for i in range(3)]
        size = max(hi[i] - lo[i] for i in range(3))
        s, c = studio.scene()
        studio.view(s, c, [(lo[i] + hi[i]) / 2 for i in range(3)], -55, 12, size * 1.15, 700, 420, os.path.join(out_dir, '%s_%02d.png' % (name, k)))
    print('OK', name, 'variants', len(variants))
