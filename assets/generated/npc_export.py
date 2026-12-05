# Headless: one game GLB per village NPC, the mayor's recipe (mayor/build/export.py).
#   Blender -b --factory-startup --python npc_export.py -- <name> [<name> ...]
# Humans: the skinned body from the Meshy animate (or rig) GLB, Walk and Run
# free with the Meshy rig, a procedural Idle built from the bind pose
# (bp_idle, the skill's advice over UAL idles on Meshy rigs), and the Meshy
# library clips of NPCS below, renamed, and Crouch, the library's crouched
# idle retargeted (retarget.py). The dog: Walk and Run from its
# quadruped rig, Idle a still stance from the walk, Call a bark (head bobs).
# Output: <name>/export/<name>.glb, copied to public/characters by hand.
import os, sys, glob, json, math
import bpy

os.chdir("/Users/mostfa/testingBlenderMCP")
exec(open("tools/assetgen/blender_post.py").read())
for mod in ("bp_weights", "bp_idle"):
    exec(open(f"tools/assetgen/{mod}.py").read())
exec(open(".claude/skills/blender-character-animation/scripts/retarget.py").read())

G = os.environ.get("NPC_ASSETS", "/Users/mostfa/RocketSplatter/assets/generated")  # a worktree sets NPC_ASSETS to its own copy
# A hiding shopper crouches (levels/crowdBodies.js): the library's crouched idle, retargeted on each Meshy rig. Free.
UAL1 = "packs/quaternius/universal-animation-library/Universal Animation Library[Standard]/Unreal-Godot/UAL1_Standard.glb"
CROUCH = "Crouch_Idle_Loop"
# name: [(game clip, substring of the Meshy action name)], in the order of the library ids asked.
NPCS = {
    "neighbour": [("Garden", "Crouch_Pick"), ("Call", "Wave_for_Help")],
    "oldman": [("Sit", "Chair_Sit"), ("Call", "Sit_Shout")],
    "postman": [("Call", "Wave")],
    "policeman": [("LookAround", "Idle")],
    "kid": [("Kick", "Kick")],
    "jogger": [],
    "shopper": [("Pick", "Pick")],
    "clerk": [("Pick", "Pick")],
    # She phones at her stops. Her walk is the rig's: the library's Confident
    # Strut (bought, kept in meshy/02_animate) throws the arms forward and the
    # knee through the dress on this body.
    "socialite": [("Phone", "Phone_Conversation")],
}


def by_name(clips, key):
    k = key.lower().replace("_", "")
    for name, act in clips.items():
        if k in name.lower().replace("_", "").replace(" ", ""):
            return act
    return None


def still_from(act, name, frames=48):
    """A clip that holds the first pose of act."""
    new = act.copy()
    new.name = name
    for fc in new.fcurves:
        v = fc.evaluate(fc.range()[0])
        fc.keyframe_points.clear()
        for f in (0, frames):
            fc.keyframe_points.insert(f, v)
    return new


def bark_from(still, arm, name="Call", frames=36):
    """The still stance with the head jerking up on each bark, three barks."""
    new = still.copy()
    new.name = name
    head = next((b.name for b in arm.pose.bones if "head" in b.name.lower()), None)
    neck = next((b.name for b in arm.pose.bones if "neck" in b.name.lower()), None)
    for bone, amp in ((head, 0.35), (neck, 0.15)):
        if not bone:
            continue
        path = f'pose.bones["{bone}"].rotation_quaternion'
        for c in [fc for fc in new.fcurves if fc.data_path == path]:
            new.fcurves.remove(c)
        for i in range(4):
            fc = new.fcurves.new(path, index=i)
            for f in range(0, frames + 1, 2):
                ph = (f % 12) / 12.0
                ang = -amp * math.sin(math.pi * min(1, ph / 0.35)) if ph < 0.35 else 0.0
                q = (math.cos(ang / 2), math.sin(ang / 2), 0, 0)
                fc.keyframe_points.insert(f, q[i])
    print("bark bones", head, neck)
    return new


def align_hips(act, ref):
    """Shifts act's Hips location so its first frame sits where ref's does.
    The old man's two seated clips put the hips 0.36 m apart: on the bench he
    would slide from one to the other."""
    path = 'pose.bones["Hips"].location'
    for i in range(3):
        a = act.fcurves.find(path, index=i)
        r = ref.fcurves.find(path, index=i)
        if not a or not r:
            continue
        d = r.evaluate(r.range()[0]) - a.evaluate(a.range()[0])
        for k in a.keyframe_points:
            k.co.y += d
            k.handle_left.y += d
            k.handle_right.y += d


# Geometry Meshy made by mistake. The socialite's mesh has a third arm on her
# left shoulder, straight out in front of her chest (from the side views).
# Cutting it leaves a hole, pushing it in leaves spikes. She stands in a
# symmetric A-pose, so her left half is rebuilt as the mirror of her right
# (Blender's symmetrize, -X to +X), its weights moved to the Left bones.
MIRROR = {"socialite"}


def mirror_left(m, name):
    if name not in MIRROR:
        return
    for o in m["objects"]:
        if o.type != "MESH" or not any(md.type == "ARMATURE" for md in o.modifiers):
            continue
        bpy.ops.object.select_all(action="DESELECT")
        bpy.context.view_layer.objects.active = o
        o.select_set(True)
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.mesh.symmetrize(direction="NEGATIVE_X", threshold=0.0005)
        bpy.ops.object.mode_set(mode="OBJECT")
        # Symmetrize copies the weights as they are: the new left half follows
        # the Right bones. Each of its weights moves to the other side's bone.
        groups = {g.name: g.index for g in o.vertex_groups}
        flip = {}
        for n, i in groups.items():
            for a_, b_ in (("Left", "Right"), ("Right", "Left")):
                if n.startswith(a_) and b_ + n[len(a_):] in groups:
                    flip[i] = groups[b_ + n[len(a_):]]
        W = o.matrix_world
        for v in o.data.vertices:
            if (W @ v.co).x <= 0.0005:
                continue
            ws = [(g.group, g.weight) for g in v.groups]
            for gi, _ in ws:
                o.vertex_groups[gi].remove([v.index])
            for gi, w in ws:
                o.vertex_groups[flip.get(gi, gi)].add([v.index], w, "ADD")
        print("MIRROR", name, o.name, len(o.data.vertices), "vertices")


def export_one(name):
    A = f"{G}/{name}"
    rig = f"{A}/meshy/01_rig"
    walk = glob.glob(f"{rig}/walking_glb_url__*withSkin.glb")[0]
    run = glob.glob(f"{rig}/running_glb_url__*withSkin.glb")[0]
    anim = sorted(glob.glob(f"{A}/meshy/02_animate/animation_glb_url__*.glb"))
    m = post_import(anim[0] if anim else walk, collection=name)
    mirror_left(m, name)
    clips = {}
    meshy = dict(m["clips"])
    clips["Walk"] = next(iter(load_clips(walk).values()))
    clips["Run"] = next(iter(load_clips(run).values()))
    if name == "dog":
        clips["Idle"] = still_from(clips["Walk"], "dog_Idle")
        clips["Call"] = bark_from(clips["Idle"], m["armature"])
    else:
        meshes = [o for o in m["objects"] if o.type == "MESH"]
        if name not in MIRROR:  # its heuristic tore the mirrored dress
            fix_shoulder_weights(m["armature"], meshes)
        clips["Idle"] = idle_clip(m["armature"], name=f"{name}_Idle")
        for game, key in NPCS[name]:
            act = by_name(meshy, key)
            if act is None:
                raise SystemExit(f"{name}: no Meshy clip like {key} in {list(meshy)}")
            clips[game] = act
        # A staff member stopped by a ball flinches (levels/staff.js): Meshy's library clip 178 "Hit Reaction",
        # 3 credits each, bought 2026-12-05 for the policeman and the clerk (meshy/03_animate).
        hit = sorted(glob.glob(f"{A}/meshy/03_animate/animation_glb_url__*Hit_Reaction*.glb"))
        if hit:
            clips["Flinch"] = next(iter(load_clips(hit[0]).values()))
        if name == "oldman":
            align_hips(clips["Call"], clips["Sit"])
        ual = import_model(UAL1)
        # max_offset 120: these arms rest 64 to 71 degrees from the library's, past the default 60, where
        # retarget adds the source's swing to the rest pose instead of copying its direction. The arms, which
        # hang in the crouch, then went 150 degrees round, behind the back.
        clips["Crouch"] = retarget(ual, CROUCH, m, name=f"{name}_Crouch", max_offset=120)
        m["clips"] = clips
        print("DEFORM", name, json.dumps({k: [round(float(x), 3) for x in v] for k, v in deformation_report(m, ["Walk", "Crouch"]).items()}))
        for o in ual["objects"]:
            bpy.data.objects.remove(o, do_unlink=True)
    m["clips"] = clips
    fix_materials(m)
    smooth_shading(m)
    os.makedirs(f"{A}/export", exist_ok=True)
    info = export_glb(m, f"{A}/export/{name}.glb", clips=list(clips), image_format="WEBP")
    print("EXPORT", name, json.dumps(info, default=str)[:600])
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)


names = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else list(NPCS) + ["dog"]
for n in names:
    export_one(n)
