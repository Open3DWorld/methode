"""Rework a car model you are allowed to modify: separate wheels, paint variants, glossier paint.

blender -b --factory-startup -P rework_car.py -- cars.json out_dir

The car must face +X, stand on Z = 0 and be centred on Y (metres). See examples/cars.example.json.
The shape is not changed. The original licence and credit still apply to the result.
"""
import json
import math
import os
import struct
import sys

import bmesh
import bpy
import numpy as np

config, out_dir = sys.argv[sys.argv.index('--') + 1:][:2]
os.makedirs(os.path.join(out_dir, 'tex'), exist_ok=True)


def linear(hexcolour):
    c = [int(hexcolour[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return [x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c] + [1]


def islands(o):
    """Connected parts of a mesh, vertices welded by position: [(index, world position)]."""
    me, M = o.data, o.matrix_world
    key, parent, vid = {}, [], []

    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]; a = parent[a]
        return a

    for v in me.vertices:
        p = M @ v.co
        k = (round(p.x, 3), round(p.y, 3), round(p.z, 3))
        if k not in key:
            key[k] = len(parent); parent.append(key[k])
        vid.append(key[k])
    for poly in me.polygons:
        a = find(vid[poly.vertices[0]])
        for v in poly.vertices[1:]:
            b = find(vid[v])
            if a != b:
                parent[b] = a
    groups = {}
    for v in me.vertices:
        groups.setdefault(find(vid[v.index]), []).append((v.index, M @ v.co))
    return groups.values()


def split_wheels(car, root):
    """Move each wheel under its own pivot (roue = wheel; av/ar = front/rear; g/d = left/right)."""
    R, outer = car['wheelRadius'], car['outerY']
    counts = {}
    for x, a in ((car['frontX'], 'av'), (car['rearX'], 'ar')):
        for s, side in ((1, 'g'), (-1, 'd')):
            name = 'roue_' + a + side
            pivot = bpy.data.objects.new(name, None); bpy.context.scene.collection.objects.link(pivot)
            pivot.parent = root; pivot.location = (x, s * (outer - car['tyreWidth'] / 2), R)
            bpy.context.view_layer.update()
            counts[name] = 0
            for o in [o for o in bpy.context.scene.objects if o.type == 'MESH' and not o.name.startswith('roue_')]:
                ids = set()
                for part in islands(o):
                    if all(math.hypot(p.x - x, p.z - R) <= R + .015 and p.y * s > outer - .36 for _, p in part):
                        ids.update(i for i, _ in part)
                if not ids:
                    continue
                w = o.copy(); w.data = o.data.copy(); w.name = name + '_mesh'; bpy.context.scene.collection.objects.link(w)
                for ob, keep in ((w, True), (o, False)):
                    bm = bmesh.new(); bm.from_mesh(ob.data); bm.verts.index_update()
                    bmesh.ops.delete(bm, geom=[v for v in bm.verts if (v.index in ids) != keep], context='VERTS')
                    bm.to_mesh(ob.data); bm.free()
                M = o.matrix_world.copy(); w.parent = pivot; w.matrix_world = M
                counts[name] += len(ids)
    return counts


def base_image(m):
    socket = m.node_tree.nodes['Principled BSDF'].inputs['Base Color']
    node = socket.links[0].from_node if socket.links else None
    return node if node and node.type == 'TEX_IMAGE' else None


def pixels(img):
    a = np.empty(len(img.pixels), dtype=np.float32); img.pixels.foreach_get(a)
    return a.reshape(img.size[1], img.size[0], 4)


def paint_mask(a, lo, hi):
    """Saturated pixels whose hue (degrees) is in [lo, hi]: the bodywork in a single-texture model."""
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    mx, mn = a[..., :3].max(-1), a[..., :3].min(-1)
    d = mx - mn + 1e-6
    hue = np.where(mx == r, ((g - b) / d) % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) * 60
    return (hue >= lo) & (hue <= hi) & ((mx - mn) / (mx + 1e-6) > .32) & (mx > .10)


def save_png(a, name, noncolor=False):
    im = bpy.data.images.new(name, a.shape[1], a.shape[0], alpha=True)
    if noncolor:
        im.colorspace_settings.name = 'Non-Color'
    im.pixels.foreach_set(a.astype(np.float32).ravel())
    im.filepath_raw = os.path.join(out_dir, 'tex', name + '.png'); im.file_format = 'PNG'; im.save()
    return im


def prepare_paint(car):
    """For each painted material: one image per colour, or None for a plain colour."""
    out = {}
    for m in list(bpy.data.materials):
        if m.name not in car['paint']:
            continue
        node, bsdf = base_image(m), m.node_tree.nodes['Principled BSDF']
        if node is None or not car.get('hue'):
            for link in list(bsdf.inputs['Base Color'].links):
                m.node_tree.links.remove(link)
            bsdf.inputs['Base Color'].default_value = linear(car['colours'][0][1])
            bsdf.inputs['Metallic'].default_value = .35; bsdf.inputs['Roughness'].default_value = .24
            out[m.name] = None
            continue
        a = pixels(node.image); k = paint_mask(a, *car['hue']); v = a[..., :3].max(-1)
        ref = np.median(v[k]) if k.any() else 1
        print('  paint', m.name, 'share of texture', round(float(k.mean()), 3))
        tag = car['id'] + '_' + m.name.replace(' ', '_')
        images = []
        for i, (_, h) in enumerate(car['colours']):
            n = a.copy(); shade = np.clip(v[k] / ref, .35, 1.35)[:, None]
            rgb = np.array([int(h[j:j + 2], 16) / 255 for j in (1, 3, 5)], dtype=np.float32)
            n[..., :3][k] = np.clip(rgb * shade, 0, 1)
            images.append(save_png(n, '%s_%d' % (tag, i)))
        node.image = images[0]
        # glossy paint, glossy glass and blacks, satin elsewhere
        orm = np.ones_like(a); dark = (v < .22) & ~k
        orm[..., 1] = np.where(k, .24, np.where(dark, .14, .45)); orm[..., 2] = np.where(k, .35, np.where(dark, .25, 0))
        tex = m.node_tree.nodes.new('ShaderNodeTexImage'); tex.image = save_png(orm, tag + '_orm', True)
        sep = m.node_tree.nodes.new('ShaderNodeSeparateColor'); m.node_tree.links.new(tex.outputs['Color'], sep.inputs[0])
        for source, target in (('Green', 'Roughness'), ('Blue', 'Metallic')):
            for link in list(bsdf.inputs[target].links):
                m.node_tree.links.remove(link)
            m.node_tree.links.new(sep.outputs[source], bsdf.inputs[target])
        out[m.name] = images
    return out


def add_variants(path, painted, car):
    """Write the colours as KHR_materials_variants."""
    b = open(path, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]
    j = json.loads(b[20:20 + n]); blob = bytearray(b[28 + n:])
    mapping = {}
    for mi, m in enumerate(list(j['materials'])):
        name = m['name']
        if name not in painted:
            continue
        ids = []
        for i, (label, h) in enumerate(car['colours']):
            c = json.loads(json.dumps(m)); c['name'] = 'paint %s (%s)' % (label, name)
            pbr = c.setdefault('pbrMetallicRoughness', {})
            if painted[name] is None:
                pbr['baseColorFactor'] = linear(h)
            elif i:
                data = open(painted[name][i].filepath_raw, 'rb').read(); blob.extend(b'\0' * (-len(blob) % 4))
                j['bufferViews'].append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(data)}); blob.extend(data)
                j['images'].append({'bufferView': len(j['bufferViews']) - 1, 'mimeType': 'image/png', 'name': label})
                t = dict(j['textures'][pbr['baseColorTexture']['index']]); t['source'] = len(j['images']) - 1; j['textures'].append(t)
                pbr['baseColorTexture'] = dict(pbr['baseColorTexture'], index=len(j['textures']) - 1)
            ids.append(len(j['materials'])); j['materials'].append(c)
        mapping[mi] = ids
    if not mapping:
        sys.exit('no painted material found: check "paint" for ' + car['id'])
    for mesh in j['meshes']:
        for p in mesh['primitives']:
            if p.get('material') in mapping:
                p['extensions'] = {'KHR_materials_variants': {'mappings': [{'material': m, 'variants': [k]} for k, m in enumerate(mapping[p['material']])]}}
    j.setdefault('extensions', {})['KHR_materials_variants'] = {'variants': [{'name': label} for label, _ in car['colours']]}
    j.setdefault('extensionsUsed', []).append('KHR_materials_variants')
    blob.extend(b'\0' * (-len(blob) % 4)); j['buffers'][0]['byteLength'] = len(blob)
    t = json.dumps(j, separators=(',', ':'), ensure_ascii=False).encode(); t += b' ' * (-len(t) % 4)
    with open(path, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, 28 + len(t) + len(blob)))
        f.write(struct.pack('<II', len(t), 0x4E4F534A) + t + struct.pack('<II', len(blob), 0x004E4942) + bytes(blob))


base = os.path.dirname(os.path.abspath(config))
for car in json.load(open(config)):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(base, car['src'])); bpy.context.view_layer.update()
    for o in bpy.context.scene.objects:
        if o.type == 'MESH' and o.data.users > 1:
            o.data = o.data.copy()
    root = bpy.data.objects.new(car['id'], None); bpy.context.scene.collection.objects.link(root)
    for o in [o for o in bpy.context.scene.objects if o.parent is None and o is not root]:
        M = o.matrix_world.copy(); o.parent = root; o.matrix_world = M
    wheels = split_wheels(car, root)
    painted = prepare_paint(car)
    path = os.path.join(out_dir, car['id'] + '.glb')
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_yup=True, export_image_format='AUTO')
    add_variants(path, painted, car)
    print('DONE', car['id'], 'wheel vertices', wheels, 'bytes', os.path.getsize(path))
