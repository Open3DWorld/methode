"""Neutral studio for checking models in Blender: sky/ground gradient, one sun, one floor."""
import math

import bpy
import mathutils


def scene():
    s = bpy.context.scene
    w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True; nt = w.node_tree; bg = nt.nodes['Background']
    tc = nt.nodes.new('ShaderNodeTexCoord'); sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    mr = nt.nodes.new('ShaderNodeMapRange'); ramp = nt.nodes.new('ShaderNodeValToRGB')
    nt.links.new(tc.outputs['Generated'], sep.inputs[0]); mr.inputs['From Min'].default_value = -1
    nt.links.new(sep.outputs['Z'], mr.inputs['Value']); nt.links.new(mr.outputs[0], ramp.inputs[0])
    e = ramp.color_ramp.elements
    e[0].position = .40; e[0].color = (.16, .16, .17, 1); e[1].position = .53; e[1].color = (.95, .97, 1, 1)
    top = e.new(.9); top.color = (.42, .5, .62, 1)
    nt.links.new(ramp.outputs[0], bg.inputs[0])
    sun = bpy.data.lights.new('sun', 'SUN'); sun.energy = 2.4; sun.angle = math.radians(25)
    o = bpy.data.objects.new('sun', sun); s.collection.objects.link(o); o.rotation_euler = (math.radians(42), 0, math.radians(35))
    bpy.ops.mesh.primitive_plane_add(size=60); floor = bpy.context.object
    m = bpy.data.materials.new('floor'); m.use_nodes = True
    m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (.55, .57, .6, 1); floor.data.materials.append(m)
    engines = [i.identifier for i in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items]
    s.render.engine = 'BLENDER_EEVEE_NEXT' if 'BLENDER_EEVEE_NEXT' in engines else 'BLENDER_EEVEE'
    s.view_settings.view_transform = 'Standard'
    cam = bpy.data.cameras.new('cam'); c = bpy.data.objects.new('cam', cam); s.collection.objects.link(c); s.camera = c
    return s, c


def view(s, c, target, azimuth, elevation, ortho, width, height, out):
    a, el = math.radians(azimuth), math.radians(elevation)
    d = mathutils.Vector((math.cos(a) * math.cos(el), math.sin(a) * math.cos(el), math.sin(el)))
    t = mathutils.Vector(target)
    if ortho:
        c.data.type = 'ORTHO'; c.data.ortho_scale = ortho; c.location = t + d * 30
    else:
        c.data.type = 'PERSP'; c.data.lens = 85; c.location = t + d * 13.2
    c.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
    s.render.resolution_x = width; s.render.resolution_y = height; s.render.filepath = out
    bpy.ops.render.render(write_still=True)
