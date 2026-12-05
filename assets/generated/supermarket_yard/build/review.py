# Review renders of the built decor: one three-quarter view per piece, EEVEE, in review/<NN>/.
#   Blender -b supermarket_yard.blend --python review.py -- 01
import bpy, math, os, sys
from mathutils import Vector

nn = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else "01"
out = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "review", nn))
os.makedirs(out, exist_ok=True)
sc = bpy.context.scene
for e in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE"):
    try:
        sc.render.engine = e
        break
    except TypeError:
        continue
sc.render.resolution_x, sc.render.resolution_y = 1100, 700
sc.view_settings.view_transform = "Standard"
world = bpy.data.worlds.new("w")
world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = (0.55, 0.62, 0.72, 1)
world.node_tree.nodes["Background"].inputs[1].default_value = 0.9
sc.world = world
sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
sun.data.energy = 3.5
sun.rotation_euler = (math.radians(50), 0, math.radians(35))
sc.collection.objects.link(sun)
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
cam.data.lens = 40
sc.collection.objects.link(cam)
sc.camera = cam
ground = bpy.data.meshes.new("g")
ground.from_pydata([(-80, -80, 0), (80, -80, 0), (80, 80, 0), (-80, 80, 0)], [], [(0, 1, 2, 3)])
gob = bpy.data.objects.new("ground", ground)
gm = bpy.data.materials.new("g")
gm.use_nodes = True
next(n for n in gm.node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Base Color"].default_value = (0.12, 0.12, 0.13, 1)
ground.materials.append(gm)
sc.collection.objects.link(gob)
# Blender frame: x, y = - game z, z = up. Views: (name, object, eye, target) in Blender's frame.
VIEWS = [("car_front", "car", (3.6, -5.2, 1.9), (0, 0, 0.9)), ("car_rear", "car", (-3.4, 5.4, 2.0), (0, 0, 0.9)),
         ("truck_front", "truck", (-9.5, -6.5, 3.2), (0, 0, 1.9)), ("truck_rear", "truck", (9.5, 6.0, 3.4), (0.5, 0, 1.9)),
         ("container_doors", "container", (-7.5, -4.6, 2.6), (0, 0, 1.3)), ("container_end", "container", (7.5, 4.6, 2.8), (0, 0, 1.3)),
         ("facade_front", "facade", (9, -40, 5), (-1, -22, 2.5)), ("facade_back", "facade", (-6, 37, 5.5), (0, 22, 2.2)),
         ("fence", "fence", (10, -20, 3), (23.7, -37, 1.3))]
objs = {o.name: o for o in bpy.data.objects if o.type == "MESH" and o.name != "ground"}
for name, ob, eye, at in VIEWS:
    for o in objs.values():
        o.hide_render = o.name != ob
    cam.location = eye
    d = Vector(at) - Vector(eye)
    cam.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
    sc.render.filepath = os.path.join(out, name + ".png")
    bpy.ops.render.render(write_still=True)
    print("RENDER", name)
