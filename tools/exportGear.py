"""Game GLBs for the marker and the glove, from the Meshy outputs.

    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python tools/exportGear.py

Inputs (paid, never delete): assets/generated/marker and assets/generated/glove,
Meshy image-to-3D from an OpenAI concept each (2026-11-30, 30 credits each).
Outputs: public/gear/marker.glb and public/gear/glove.glb, textures at 1024.

Marker: put in the game's marker frame (markerModel.js): barrel along -Z,
up +Y, origin at the top of the trigger grip, 0.882 m from muzzle to the
end of the bottle. The Meshy mesh has the muzzle at -X, the bottle at +X,
up +Z. The numbers in MARKER were read from its vertices (tools/lookdev
notes in docs/lookdev/README.md, round-04).
Glove: a left glove closed in a fist. Scaled to 18 cm from cuff to fist,
the wrist (top of the cuff) at the origin. Its axes stay Meshy's; the game
reads GLOVE_AXES (players.js) to turn it onto the hand bone.
"""
import os
import bpy
from mathutils import Matrix

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GEN = os.path.join(ROOT, 'assets/generated')
OUT = os.path.join(ROOT, 'public/gear')

# Meshy units. grip: top of the trigger grip (x along the marker, z up).
MARKER = {'length': 1.904, 'game_length': 0.882, 'grip_x': 0.28, 'grip_z': -0.04}
GLOVE = {'height': 1.897, 'game_height': 0.18, 'wrist': (-0.110, 0.051, -0.471)}


def load(name):
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    bpy.ops.import_scene.gltf(filepath=os.path.join(GEN, name, 'meshy/00_image/model_url__model.glb'))
    ob = [o for o in bpy.context.scene.objects if o.type == 'MESH'][0]
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    ob.parent = None
    return ob


def shrink_textures(ob, side=1024):
    for slot in ob.material_slots:
        for n in slot.material.node_tree.nodes:
            if n.type == 'TEX_IMAGE' and n.image and n.image.size[0] > side:
                n.image.scale(side, side)


def export(ob, name):
    for o in bpy.context.scene.objects:
        o.select_set(o == ob)
    path = os.path.join(OUT, name + '.glb')
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_yup=True,
                              export_image_format='WEBP', export_image_quality=85, export_animations=False)
    print('WROTE', path, f'{os.path.getsize(path) / 1e6:.1f} MB')


os.makedirs(OUT, exist_ok=True)

# Marker. Wanted in glTF: (s*Y, s*(Z - grip_z), s*(X - grip_x)). The exporter
# writes Blender (x, y, z) as glTF (x, z, -y), so Blender must hold
# (s*Y, -s*(X - grip_x), s*(Z - grip_z)).
m = MARKER
s = m['game_length'] / m['length']
ob = load('marker')
ob.data.transform(Matrix(((0, s, 0, 0), (-s, 0, 0, s * m['grip_x']), (0, 0, s, -s * m['grip_z']), (0, 0, 0, 1))))
ob.name = 'marker'
shrink_textures(ob)
export(ob, 'marker')

# Glove: wrist to the origin, scaled to metres. Axes unchanged.
g = GLOVE
s = g['game_height'] / g['height']
ob = load('glove')
w = g['wrist']
ob.data.transform(Matrix(((s, 0, 0, -s * w[0]), (0, s, 0, -s * w[1]), (0, 0, s, -s * w[2]), (0, 0, 0, 1))))
ob.name = 'glove'
shrink_textures(ob)
export(ob, 'glove')
