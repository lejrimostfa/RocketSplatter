"""Export the small things of the forest floor (Poly Haven, CC0) for the game.

Run in a background Blender, never the live one:

    /Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup --disable-autoexec \
        --python tools/exportUnderstory.py -- public/forest

Reads fern_02 (four ferns), dry_branches_medium_01 (three branches) and
dead_tree_trunk (one log) from assets/source/polyhaven. Each piece is moved
onto the origin, the heavy ones are decimated, and all go into one GLB:
fern_a..d, branch_a..c, log.
"""
import os
import sys

import bpy
from mathutils import Matrix, Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'assets', 'source', 'polyhaven')
out = os.path.abspath(sys.argv[sys.argv.index('--') + 1])
os.makedirs(out, exist_ok=True)
# Source id, name in the game, triangles wanted per piece (None: as it is).
SETS = [('fern_02', 'fern', None), ('dry_branches_medium_01', 'branch', 1600), ('dead_tree_trunk', 'log', 7000)]

bpy.ops.wm.read_factory_settings(use_empty=True)
view = bpy.context.view_layer
made = []
for asset, name, budget in SETS:
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(SRC, asset, f'{asset}_1k.gltf'))
    meshes = sorted((o for o in set(bpy.data.objects) - before if o.type == 'MESH'), key=lambda o: o.name)
    for i, o in enumerate(meshes):
        bb = [o.matrix_world @ Vector(c) for c in o.bound_box]
        cx = (min(v.x for v in bb) + max(v.x for v in bb)) / 2
        cy = (min(v.y for v in bb) + max(v.y for v in bb)) / 2
        o.data.transform(Matrix.Translation((-cx, -cy, -min(v.z for v in bb))) @ o.matrix_world)
        o.matrix_world = Matrix.Identity(4)
        o.parent = None
        tris = sum(len(p.vertices) - 2 for p in o.data.polygons)
        if budget and tris > budget:
            mod = o.modifiers.new('light', 'DECIMATE'); mod.ratio = budget / tris
            view.objects.active = o
            with bpy.context.temp_override(object=o, active_object=o, selected_objects=[o]):
                bpy.ops.object.modifier_apply(modifier=mod.name)
        o.name = name if len(meshes) == 1 else f'{name}_{"abcdefgh"[i]}'
        size = [max(v[k] for v in bb) - min(v[k] for v in bb) for k in range(3)]
        print(f'PIECE {o.name}: {sum(len(p.vertices) - 2 for p in o.data.polygons)} tris, {size[0]:.2f} x {size[1]:.2f} x {size[2]:.2f} m')
        made.append(o)

for o in bpy.data.objects:
    o.select_set(o in made)
view.objects.active = made[0]
path = os.path.join(out, 'understory.glb')
bpy.ops.export_scene.gltf(
    filepath=path, export_format='GLB', use_selection=True, export_apply=True, export_yup=True,
    export_image_format='WEBP', export_image_quality=85,
    export_animations=False, export_cameras=False, export_lights=False, export_tangents=False,
)
print('WROTE', path, f'{os.path.getsize(path) / 1e6:.1f} MB')
