# Headless: one picture per clip of an exported NPC GLB, at a third of the clip,
# from 3/4 front. Blender -b --factory-startup --python npc_review.py -- <name> ...
# Writes <name>/review/clips.png (the clips side by side).
import os, sys, math
import bpy

G = "/Users/mostfa/RocketSplatter/assets/generated"


def review(name):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=f"{G}/{name}/export/{name}.glb")
    arm = next(o for o in bpy.context.scene.objects if o.type == "ARMATURE")
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in [i.identifier for i in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items] else "BLENDER_EEVEE"
    sc.render.resolution_x, sc.render.resolution_y = 360, 480
    sc.render.film_transparent = False
    w = bpy.data.worlds.new("w"); w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (0.55, 0.55, 0.57, 1); w.node_tree.nodes["Background"].inputs[1].default_value = 1.2
    sc.world = w
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN")); sun.data.energy = 3
    sun.rotation_euler = (math.radians(50), 0, math.radians(30)); sc.collection.objects.link(sun)
    h = max(max((o.matrix_world @ v.co).z for v in o.data.vertices) for o in meshes)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); sc.collection.objects.link(cam); sc.camera = cam
    d = max(2.2, h * 2.4)
    cam.location = (d * 0.55, -d * 0.85, h * 0.55)
    cam.rotation_euler = (math.radians(88), 0, math.radians(33))
    arm.animation_data_create()
    shots = []
    for act in bpy.data.actions:
        arm.animation_data.action = act
        f0, f1 = act.frame_range
        sc.frame_set(int(f0 + (f1 - f0) / 3))
        p = f"{G}/{name}/review/clip_{act.name}.png"
        sc.render.filepath = p
        bpy.ops.render.render(write_still=True)
        shots.append((act.name, p))
    print("REVIEW", name, [s[0] for s in shots])


for n in sys.argv[sys.argv.index("--") + 1:]:
    os.makedirs(f"{G}/{n}/review", exist_ok=True)
    review(n)
