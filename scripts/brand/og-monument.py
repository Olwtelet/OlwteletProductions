# The Olwtelet mark as a building, for the sharing image (public/brand/og-olwtelet.jpg). Run by og-art.mjs:
#   blender -b --factory-startup -P scripts/brand/og-monument.py -- '{"faces": …, "out": "…", "w": 2400, "h": 1260, "samples": 256}'
#
# The mark is a drawing of a solid: a tall slab, a blade leaning on it, a beam with its roof, a low block and three steps.
# Read as a parallel projection (azimuth 39.9 degrees, 27.4 above), every corner of it falls on a wall, a roof or the
# ground of one building. Here each face goes back to the plane it was drawn on and gets a body behind it; the camera
# stands where the drawing's was, with a long lens, so the picture is still the mark.
#
# The light is the studio's own treatment of the mark (a red copy to its left, a teal one to its right, behind the white):
# red comes from behind the left side, teal from behind the right one, white from the door. The floor is black polished
# stone with the grid of the home page cut into it. Someone at the door gives the size.
import json
import math
import sys

import bpy
from mathutils import Matrix, Vector

A = json.loads(sys.argv[sys.argv.index('--') + 1])
FACES = A['faces']  # corners of each face, in the drawing's pixels
S = 0.01  # 100 px of the drawing = 1 unit
HEIGHT, WIDTH, FOOT = 978.3, 781.8, 872.1  # the drawing's box, and the height of the corner that is the origin
RIGHT, UP = Vector((0.767, 0.641, 0)), Vector((-0.295, 0.353, 0.888))
VIEW = RIGHT.cross(UP).normalized()  # from the building to the camera

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def on(p, n, d):
    """The point of the plane n·x = d that the drawing shows at p."""
    n = Vector(n)
    o = RIGHT * p[0] + UP * (FOOT - p[1])
    return (o + VIEW * ((d - n.dot(o)) / n.dot(VIEW))) * S


SLAB = ((0, 1, 0), 0)  # the front of the slab
BEAM = ((0, 1, 0), 341.4)  # the front of the beam
END = ((1, 0, 0), 564.2)  # its end
ROOF = ((0, 0, 1), 167)
BLOCK = ((1, 0, 0), 359.6)  # the side of the low block
GROUND = ((0, 0, 1), 0)


# ---------------------------------------------------------------- materials
class Nodes:
    """A material's tree, with short names for the few things used here."""

    def __init__(self, name):
        self.m = bpy.data.materials.new(name)
        self.m.use_nodes = True
        self.t = self.m.node_tree
        self.b = self.t.nodes['Principled BSDF']

    def add(self, kind, **inputs):
        n = self.t.nodes.new('ShaderNode' + kind)
        for k, v in inputs.items():
            (setattr(n, k, v) if hasattr(n, k) else n.inputs.__getitem__(k.replace('_', ' ')).__setattr__('default_value', v))
        return n

    def link(self, a, b):
        self.t.links.new(a, b)

    def math(self, op, a, b):
        n = self.add('Math', operation=op)
        for i, v in enumerate((a, b)):
            self.link(v, n.inputs[i]) if hasattr(v, 'links') else setattr(n.inputs[i], 'default_value', v)
        return n.outputs[0]

    def remap(self, v, a, b, c, d, smooth=False):
        n = self.add('MapRange', From_Min=a, From_Max=b, To_Min=c, To_Max=d)
        if smooth:
            n.interpolation_type = 'SMOOTHSTEP'
        self.link(v, n.inputs['Value'])
        return n.outputs['Result']

    def position(self):
        p = self.add('TexCoord').outputs['Object']
        xyz = self.add('SeparateXYZ')
        self.link(p, xyz.inputs[0])
        return p, xyz.outputs

    def lines(self, v, period, offset=0.0):
        """Distance to the nearest of a family of parallel lines."""
        return self.math('PINGPONG', self.math('ADD', v, 100 * period + offset), period / 2)


def concrete(name, joints=False):
    n = Nodes(name)
    p, xyz = n.position()
    fine = n.add('TexNoise', Scale=3.2, Detail=12, Roughness=0.62)
    broad = n.add('TexNoise', Scale=0.55, Detail=5)
    n.link(p, fine.inputs['Vector'])
    n.link(p, broad.inputs['Vector'])
    bump = n.add('Bump', Strength=0.14, Distance=0.03)
    n.link(fine.outputs[0], bump.inputs['Height'])
    n.link(bump.outputs[0], n.b.inputs['Normal'])
    shade = n.remap(broad.outputs[0], 0.3, 0.7, 0.78, 1)
    if joints:  # poured in lifts: fine joints, and the holes the formwork left
        lifts = n.remap(n.lines(xyz['Z'], 1.3), 0, 0.02, 1, 0)
        bays = n.remap(n.lines(xyz['X'], 1.3, 0.35), 0, 0.013, 1, 0)
        holes = n.math('MULTIPLY', n.remap(n.lines(xyz['Z'], 1.3, 0.65), 0, 0.05, 1, 0), n.remap(n.lines(xyz['X'], 0.65, 0.02), 0, 0.05, 1, 0))
        cut = n.math('MAXIMUM', n.math('MAXIMUM', lifts, bays), holes)
        shade = n.math('MULTIPLY', shade, n.remap(cut, 0, 1, 1, 0.7))
    colour = n.add('VectorMath', operation='SCALE')
    colour.inputs[0].default_value = (0.84, 0.835, 0.82)
    n.link(shade, colour.inputs['Scale'])
    n.link(colour.outputs[0], n.b.inputs['Base Color'])
    n.b.inputs['Roughness'].default_value = 0.6
    n.b.inputs['Specular IOR Level'].default_value = 0.3
    return n.m


def plain(name, colour, rough, glow=0.0):
    n = Nodes(name)
    n.b.inputs['Base Color'].default_value = (*colour, 1)
    n.b.inputs['Roughness'].default_value = rough
    n.b.inputs['Specular IOR Level'].default_value = 0.2
    n.b.inputs['Emission Color'].default_value = (1, 1, 1, 1)
    n.b.inputs['Emission Strength'].default_value = glow
    return n.m


def stone():
    n = Nodes('stone')
    p, xyz = n.position()
    wear = n.add('TexNoise', Scale=0.12, Detail=4)
    n.link(p, wear.inputs['Vector'])
    n.link(n.remap(wear.outputs[0], 0.35, 0.68, 0.17, 0.32), n.b.inputs['Roughness'])
    for k, v in {'Base Color': (0.022, 0.022, 0.024, 1), 'IOR': 1.5, 'Coat Weight': 0.6, 'Coat Roughness': 0.07, 'Coat IOR': 1.6, 'Emission Color': (1, 1, 1, 1)}.items():
        n.b.inputs[k].default_value = v
    line = n.math('MAXIMUM', *(n.math('LESS_THAN', n.lines(xyz[a], 4, o), 0.016) for a, o in (('X', 0.4), ('Y', 0.3))))
    far = n.add('VectorMath', operation='DISTANCE')
    n.link(p, far.inputs[0])
    far.inputs[1].default_value = (2.8, 2.6, 0)
    n.link(n.math('MULTIPLY', n.math('MULTIPLY', line, n.remap(far.outputs['Value'], 3, 26, 1, 0, True)), 0.1), n.b.inputs['Emission Strength'])
    return n.m


CONCRETE, POURED = concrete('concrete'), concrete('poured', joints=True)
DARK, ROD, COAT = plain('dark', (0.012, 0.012, 0.013), 0.7), plain('rod', (0.9, 0.9, 0.9), 0.5, 1.4), plain('coat', (0.02, 0.02, 0.02), 0.8)


# ---------------------------------------------------------------- the building
def solid(name, points, depth, mat):
    """A face, and the body behind it."""
    n, d = len(points), Vector(depth)
    v = [Vector(p) for p in points] + [Vector(p) + d for p in points]
    f = [list(range(n)), list(range(2 * n - 1, n - 1, -1))] + [[i, i + n, (i + 1) % n + n, (i + 1) % n] for i in range(n)]
    me = bpy.data.meshes.new(name)
    me.from_pydata(v, [], f)
    me.materials.append(mat)
    o = bpy.data.objects.new(name, me)
    scene.collection.objects.link(o)
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    o.select_set(False)


def face(name, plane):
    return [on(p, *plane) for p in FACES[name]]


solid('slab', face('slab', SLAB), (-0.02, 0.26, 0), POURED)
apex, back, front = Vector((4.02, 0.12, 10.36)), on(FACES['blade'][0], *ROOF), on(FACES['blade'][1], *ROOF)
normal = (back - apex).cross(front - apex).normalized()
normal = normal if normal.dot(VIEW) > 0 else -normal
solid('blade', [apex, back, front, on(FACES['blade'][2], normal, normal.dot(apex) / S)], -normal * 0.26, CONCRETE)
solid('end', face('end', END), (-0.12, 0, 0), CONCRETE)
solid('front', face('front', BEAM), (0, 0.12, 0), CONCRETE)
solid('roof', face('roof', ROOF), (0, 0, -0.1), CONCRETE)
solid('block', face('block', BLOCK), (-0.3, 0, 0), CONCRETE)
for i in range(3):
    solid('step', [p + Vector((0, -0.02, 0)) for p in face(f'step{i}', BEAM)], (0, 0.1, 0), CONCRETE)
# what the drawing leaves in the dark: the inside of the beam, and the slope between its front and its roof
solid('inside', [(0.4, 3.56, 0), (5.45, 3.56, 0), (5.45, 5.4, 0), (0.4, 5.4, 0)], (0, 0, 1.2), DARK)
f, r = FACES['front'], FACES['roof']
solid('slope', [on(f[1], *BEAM), on(f[2], *BEAM), on(r[1], *ROOF), on(r[2], *ROOF)], (0, 0.05, -0.1), DARK)
# the thin inner line: down from the slab, then to the front of the beam
upper = ((0, 1, 0), 40)
a, b, c, d = (on(p, *upper) for p in FACES['line'][:4])
solid('line', [a, b, c, d], (0, 0.06, 0), ROD)
solid('line', [c, d, on(FACES['line'][4], *BEAM), on(FACES['line'][5], *BEAM)], (0, 0.06, 0.02), ROD)
bpy.ops.mesh.primitive_plane_add(size=400)
bpy.context.object.data.materials.append(stone())


# ---------------------------------------------------------------- someone at the door
def person(at, h, turn):
    parts = []

    def limb(p, q, r):
        p, q = Vector(p) * h, Vector(q) * h
        bpy.ops.mesh.primitive_cylinder_add(radius=r * h, depth=(q - p).length, vertices=20)
        o = bpy.context.object
        parts.append((o, Matrix.Translation((p + q) / 2) @ (q - p).to_track_quat('Z', 'Y').to_matrix().to_4x4()))
        for e in (p, q):
            ball(e, r * h)

    def ball(p, r):
        bpy.ops.mesh.primitive_uv_sphere_add(radius=r, segments=24, ring_count=16)
        parts.append((bpy.context.object, Matrix.Translation(p)))

    limb((-0.085, 0.05, 0.03), (-0.05, 0, 0.5), 0.04)
    limb((0.075, -0.07, 0.03), (0.045, 0, 0.5), 0.04)
    bpy.ops.mesh.primitive_cone_add(radius1=0.15 * h, radius2=0.1 * h, depth=0.46 * h, vertices=28)  # the coat
    parts.append((bpy.context.object, Matrix.Translation((0.004 * h, 0, 0.59 * h))))
    limb((-0.055, 0, 0.8), (0.055, 0, 0.805), 0.052)
    limb((-0.16, 0.03, 0.46), (-0.115, 0, 0.79), 0.03)
    limb((0.15, -0.03, 0.45), (0.115, 0, 0.795), 0.03)
    limb((0, 0, 0.82), (0, 0, 0.88), 0.032)
    ball(Vector((0.004, 0, 0.935)) * h, 0.06 * h)
    place = Matrix.Translation(at) @ Matrix.Rotation(turn, 4, 'Z')
    for o, m in parts:
        o.data.materials.append(COAT)
        o.matrix_world = place @ m


person(on((458, 952), *GROUND), 0.74, 0.4)


# ---------------------------------------------------------------- the light
def light(kind, at, to, energy, colour=(1, 1, 1), size=None, mirrored=True, **more):
    d = bpy.data.lights.new('light', kind)
    d.energy, d.color = energy, colour
    if size:
        d.shape, d.size, d.size_y = 'RECTANGLE', *size
    for k, v in more.items():
        setattr(d, k, v)
    o = bpy.data.objects.new('light', d)
    o.location = at
    o.rotation_mode = 'QUATERNION'
    o.rotation_quaternion = (Vector(to) - Vector(at)).to_track_quat('-Z', 'Y')
    o.visible_camera, o.visible_glossy = False, mirrored
    scene.collection.objects.link(o)


RED, TEAL = (1, 0.015, 0.015), (0, 0.7, 0.68)
light('AREA', (1.6, 1.7, 1.2), (-6, 1.6, -0.8), 1300, RED, (2, 0.9), False)  # behind the slab
light('AREA', (4.4, 6.6, 1.0), (13, 5.6, -0.6), 1000, TEAL, (2.2, 0.9), False)  # behind the beam
light('AREA', (11, 1.5, 2), (5.6, 4.4, 0.8), 55, TEAL, (1, 1), False)  # a trace of it on the beam's end
light('AREA', (2.2, 3.0, 3.0), (4.8, -3.4, 0), 420, RED, (0.5, 2.4))  # the door, split at its edges
light('AREA', (3.05, 3.0, 3.0), (5.7, -3.4, 0), 330, TEAL, (0.5, 2.4))
light('AREA', (2.6, 3.0, 3.0), (5.2, -3.4, 0), 900, (1, 1, 1), (0.8, 2.4))
light('AREA', (3.3, 2.4, 0.4), (2.5, 3.6, 7), 280, (1, 1, 1), (1.6, 0.8), False)  # up the blade
light('SPOT', (-15, -18, 19), (2.3, 0, 6.4), 78000, spot_size=0.48, spot_blend=0.9, shadow_soft_size=0.5)  # the front
# a little air, only near the ground
air = bpy.data.materials.new('air')
air.use_nodes = True
t = air.node_tree
t.nodes.clear()
out, fog, xyz, co, fall = (t.nodes.new('ShaderNode' + k) for k in ('OutputMaterial', 'VolumeScatter', 'SeparateXYZ', 'TexCoord', 'MapRange'))
fog.inputs['Anisotropy'].default_value = 0.35
for k, v in {'From Min': 0, 'From Max': 0.4, 'To Min': 0.0065, 'To Max': 0}.items():
    fall.inputs[k].default_value = v
t.links.new(co.outputs['Generated'], xyz.inputs[0])
t.links.new(xyz.outputs['Z'], fall.inputs['Value'])
t.links.new(fall.outputs[0], fog.inputs['Density'])
t.links.new(fog.outputs[0], out.inputs['Volume'])
bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 10, 9.9))
bpy.context.object.scale = (90, 90, 20)
bpy.context.object.data.materials.append(air)
scene.world = bpy.data.worlds.new('night')
scene.world.use_nodes = True
scene.world.node_tree.nodes['Background'].inputs[0].default_value = (0, 0, 0, 1)

# ---------------------------------------------------------------- the camera and the frame
lens = bpy.data.cameras.new('camera')
camera = bpy.data.objects.new('camera', lens)
scene.collection.objects.link(camera)
scene.camera = camera
lens.angle, lens.clip_end = math.radians(14), 2000
wide = HEIGHT * S / 0.7 * A['w'] / A['h']  # the mark takes 70 % of the height
centre = (RIGHT * WIDTH / 2 + UP * (FOOT - HEIGHT / 2 - 34)) * S
camera.matrix_world = Matrix.Translation(centre + VIEW * (wide / 2 / math.tan(lens.angle / 2))) @ Matrix((RIGHT.normalized(), UP.normalized(), VIEW)).transposed().to_4x4()

scene.render.engine = 'CYCLES'
cycles = scene.cycles
cycles.samples, cycles.max_bounces, cycles.sample_clamp_indirect, cycles.use_denoising = A['samples'], 6, 6, True
prefs = bpy.context.preferences.addons['cycles'].preferences
for kind in ('OPTIX', 'CUDA', 'HIP', 'METAL', 'ONEAPI'):
    try:
        prefs.compute_device_type = kind
        prefs.get_devices()
        for x in prefs.devices:
            x.use = x.type == kind
        if any(x.use for x in prefs.devices):
            cycles.device = 'GPU'
            break
    except Exception:
        pass  # not in this build of Blender: the next one, or the processor
scene.view_settings.view_transform, scene.view_settings.look, scene.view_settings.exposure = 'AgX', 'AgX - Punchy', 0.2
scene.render.resolution_x, scene.render.resolution_y = A['w'], A['h']
scene.render.image_settings.file_format = 'PNG'
scene.render.filepath = A['out']
bpy.ops.render.render(write_still=True)
