# Headless: one game GLB for the mayor.
#   Idle        UAL Idle_Loop retargeted (free): a calm standing idle.
#   LookAround  Meshy action 0 "Idle" (3 credits): turns round to look, used when he searches.
#   Walk, Run   free with the Meshy rig.
#   Flinch      Meshy action 178 "Hit Reaction" (3 credits).
import os, glob, json
os.chdir("/Users/mostfa/testingBlenderMCP")
exec(open("/Users/mostfa/testingBlenderMCP/tools/assetgen/blender_post.py").read())
exec(open("/Users/mostfa/testingBlenderMCP/.claude/skills/blender-character-animation/scripts/retarget.py").read())
A = "/Users/mostfa/RocketSplatter/assets/generated/mayor"
m = post_import(f"{A}/meshy/02_animate/animation_glb_url__Animation_Idle_withSkin.glb", collection="mayor")
rig = f"{A}/meshy/01_rig"
clips = {"LookAround": m["clips"]["Armature|Idle|baselayer"]}
clips["Walk"] = next(iter(load_clips(glob.glob(f"{rig}/walking_glb_url__*.glb")[0]).values()))
clips["Run"] = next(iter(load_clips(glob.glob(f"{rig}/running_glb_url__*.glb")[0]).values()))
ual = post_import("assets/animations/packs/quaternius/universal-animation-library/"
                  "Universal Animation Library[Standard]/Unreal-Godot/UAL1_Standard.glb", collection="_ual_tmp")
clips["Idle"] = retarget(ual, "Idle_Loop", m, name="mayor_Idle", max_offset=90)  # T-pose vs A-pose arms are about 65 deg apart; at 60 the right forearm (60.0) flipped to relative mode
# Flinch: Meshy's library clip 178 "Hit Reaction" (3 credits, 2026-12-05): he is the supermarket's floor manager, stopped by a ball.
clips["Flinch"] = next(iter(load_clips(glob.glob(f"{A}/meshy/03_animate/animation_glb_url__*Hit_Reaction*.glb")[0]).values()))
for o in ual["objects"]:
    bpy.data.objects.remove(o, do_unlink=True)
m["clips"] = clips
fix_materials(m); smooth_shading(m)
info = export_glb(m, f"{A}/export/mayor.glb", clips=["Idle", "Walk", "Run", "LookAround", "Flinch"], image_format="WEBP")
print("EXPORT", json.dumps(info, default=str)[:800])
