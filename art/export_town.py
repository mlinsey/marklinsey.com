"""Export art/town.blend after editing: blender -b art/town.blend -P art/export_town.py."""

import sys
from pathlib import Path
import bpy

sys.path.insert(0, str(Path(__file__).resolve().parent))
import pack_glb

assets = Path(bpy.data.filepath).resolve().parent.parent / "assets"
# Ignore the model sheet layout; keep each pivot at its mesh's local origin.
for obj in bpy.context.scene.objects:
    obj.location = (0, 0, 0)
bpy.ops.export_scene.gltf(
    filepath=str(assets / "town.glb"),
    export_format="GLB",
    export_yup=True,
    export_animations=False,
    export_texcoords=False,
    export_cameras=False,
    export_lights=False,
)
pack_glb.pack(assets / "town.glb")
