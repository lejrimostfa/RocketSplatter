"""Export the firs of Poly Haven's fir_tree_01 (CC0) for the game.

Run in a background Blender, never the live one:

    /Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup --disable-autoexec \
        assets/source/polyhaven/fir_tree_01/fir_tree_01_2k.blend --python tools/exportTrees.py -- public/trees

The source file holds three trees (a, b, c), each at three levels of detail.
The lightest level (55 to 70 thousand triangles) becomes the "near" tree.
A decimated copy becomes the "far" tree. Each tree is moved so its trunk
stands on the origin. Everything goes into one GLB so the trees share
their textures. Textures are reduced: needles keep 2k, bark and trunks 1k.
"""
import os
import sys

import bpy
import numpy as np
from mathutils import Matrix

out = os.path.abspath(sys.argv[sys.argv.index('--') + 1])
os.makedirs(out, exist_ok=True)
FAR_RATIO = 0.28

for img in bpy.data.images:
    if not img.size[0] or img.source != 'FILE':
        continue
    keep2k = 'twig' in img.name and ('diff' in img.name or 'alpha' in img.name)
    side = 2048 if keep2k else 1024
    if img.size[0] > side:
        img.scale(side, side)

view = bpy.context.view_layer
made = []
for letter in 'abc':
    src = bpy.data.objects.get(f'fir_tree_01_{letter}_LOD2')
    if src is None:
        print('MISSING', letter); continue
    mesh = src.data
    co = np.empty(len(mesh.vertices) * 3, dtype=np.float32)
    mesh.vertices.foreach_get('co', co)
    co = co.reshape(-1, 3) @ np.array(src.matrix_world.to_3x3()).T + np.array(src.matrix_world.translation)
    low = co[co[:, 2] < co[:, 2].min() + 0.4]
    base = (float(low[:, 0].mean()), float(low[:, 1].mean()), float(co[:, 2].min()))
    mesh.transform(Matrix.Translation((-base[0], -base[1], -base[2])) @ src.matrix_world)
    src.matrix_world = Matrix.Identity(4)
    src.name = f'fir_{letter}_near'
    made.append(src)

    far = src.copy(); far.data = mesh.copy(); far.name = f'fir_{letter}_far'
    bpy.context.scene.collection.objects.link(far)
    mod = far.modifiers.new('far', 'DECIMATE'); mod.ratio = FAR_RATIO
    view.objects.active = far
    with bpy.context.temp_override(object=far, active_object=far, selected_objects=[far]):
        bpy.ops.object.modifier_apply(modifier=mod.name)
    made.append(far)
    tris = lambda o: sum(len(p.vertices) - 2 for p in o.data.polygons)
    print(f'TREE {letter}: height {co[:, 2].max() - base[2]:.2f} m, near {tris(src)} tris, far {tris(far)} tris')

for o in bpy.data.objects:
    o.select_set(o in made)
view.objects.active = made[0]
path = os.path.join(out, 'firs.glb')
bpy.ops.export_scene.gltf(
    filepath=path, export_format='GLB', use_selection=True, export_apply=True, export_yup=True,
    export_image_format='WEBP', export_image_quality=85,
    export_animations=False, export_cameras=False, export_lights=False,
    export_tangents=False, export_materials='EXPORT',
)
print('WROTE', path, f'{os.path.getsize(path) / 1e6:.1f} MB')
# The exporter darkens the merged twig colour and alpha image: put the right one back.
import subprocess
subprocess.run(['python3', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'repackFirTwig.py'), path], check=True)
