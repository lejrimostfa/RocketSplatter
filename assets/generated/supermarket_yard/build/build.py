# The supermarket's outdoor decor, built by code in Blender (free, no generated mesh): a car, a box truck,
# a 20 ft container, the building's facade and the fence's posts. One GLB each, for the game's blocks
# (src/levels/models.js): the block keeps the collider, this mesh is what is drawn and painted.
#   Blender -b --factory-startup --python build.py            builds and exports all five
#   Blender -b --factory-startup --python build.py -- car     one of them
# References (real sizes, 2026-12-05): 20 ft ISO container 6.058 x 2.438 x 2.591 m, doorway 2.33 x 2.26 m (DHL
# container guide); 7.5 t box truck: body 6.1 x 2.5 x 2.44 m, 3.5 m high overall, wheelbase 4.0 m (vandimensions.com,
# Fuso Canter table); compact hatchback 4.07 to 4.46 m long, 1.70 to 1.80 wide, 1.44 to 1.52 high (Mazda manuals).
# The game's own sizes win where they differ: a car stands 0.5 m off the ground so a prone body passes under it
# (kit.js CAR), the truck's bed is 1.0 m up so a crouched one does, and a block's box is what stops a ball.
# Frame of every mesh: the block's own. x across (car) or along (truck, container), y up from the ground, z the
# other way; a car's nose points to +z, the truck's cab to -x, the container's doors to -x.
# Vertex colour: the colour. Magenta (r = b, no green) marks what the game tints with the block's own colour
# (a car's body), r giving the shade: Blender's glTF export keeps no alpha in a vertex colour.
# uv: one atlas without overlap, at one scale, for the paint layer.
import bpy, math, os, sys

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "export")
BODY = (1.0, 0.0, 1.0, 1.0)  # tinted by the game
SHADE = (0.72, 0.0, 0.72, 1.0)  # tinted, darker
GLASS, DARK, RUBBER = (0.03, 0.045, 0.06, 0), (0.035, 0.035, 0.04, 0), (0.02, 0.02, 0.02, 0)
TRIM, STEEL, WHITE = (0.2, 0.21, 0.23, 0), (0.55, 0.57, 0.6, 0), (0.86, 0.86, 0.83, 0)
LAMP, RED, AMBER = (1.0, 0.96, 0.8, 0), (0.62, 0.03, 0.03, 0), (0.9, 0.5, 0.05, 0)
CONCRETE, PLINTH, BRAND, YELLOW = (0.62, 0.61, 0.58, 0), (0.3, 0.3, 0.3, 0), (0.72, 0.1, 0.08, 0), (0.85, 0.68, 0.08, 0)


class B:
    """Faces in the game's frame (x, y up, z), turned to Blender's at the end."""

    def __init__(self):
        self.v, self.f, self.c = [], [], []

    def face(self, pts, col, away=None):
        """One face. away: a point inside the piece it belongs to; the face is wound to look away from it.
        Three.js draws one side only, and Blender's own recalculation fails on pieces that overlap."""
        if away is not None:
            c = [sum(p[i] for p in pts) / len(pts) for i in range(3)]
            nx = ny = nz = 0.0
            for i in range(len(pts)):  # Newell's normal, in the game's right-handed frame
                a, b = pts[i], pts[(i + 1) % len(pts)]
                nx += (a[1] - b[1]) * (a[2] + b[2]); ny += (a[2] - b[2]) * (a[0] + b[0]); nz += (a[0] - b[0]) * (a[1] + b[1])
            if nx * (c[0] - away[0]) + ny * (c[1] - away[1]) + nz * (c[2] - away[2]) < 0:
                pts = list(reversed(pts))
        n = len(self.v)
        self.v += [(p[0], -p[2], p[1]) for p in pts]
        self.f.append(tuple(range(n, n + len(pts))))
        self.c.append(col)

    def box(self, cx, cy, cz, sx, sy, sz, col, yaw=0.0, cols=None):
        """A box of size (sx, sy, sz) centred at (cx, cy, cz). cols: {'+x': colour, ...} for single faces."""
        hx, hy, hz, cs, sn = sx / 2, sy / 2, sz / 2, math.cos(yaw), math.sin(yaw)
        P = lambda x, y, z: (cx + x * cs + z * sn, cy + y, cz - x * sn + z * cs)
        faces = {"+x": [(hx, -hy, -hz), (hx, hy, -hz), (hx, hy, hz), (hx, -hy, hz)], "-x": [(-hx, -hy, hz), (-hx, hy, hz), (-hx, hy, -hz), (-hx, -hy, -hz)],
                 "+y": [(-hx, hy, -hz), (-hx, hy, hz), (hx, hy, hz), (hx, hy, -hz)], "-y": [(-hx, -hy, hz), (-hx, -hy, -hz), (hx, -hy, -hz), (hx, -hy, hz)],
                 "+z": [(hx, -hy, hz), (hx, hy, hz), (-hx, hy, hz), (-hx, -hy, hz)], "-z": [(-hx, -hy, -hz), (-hx, hy, -hz), (hx, hy, -hz), (hx, -hy, -hz)]}
        for k, pts in faces.items():
            self.face([P(*p) for p in pts], (cols or {}).get(k, col), away=(cx, cy, cz))

    def prism(self, poly, a0, a1, col, axis="z", cols=None):
        """A polygon (list of (u, y)) pushed from a0 to a1 along z (u is x) or along x (u is z). cols: per edge."""
        P = (lambda u, y, a: (u, y, a)) if axis == "z" else (lambda u, y, a: (a, y, u))
        n = len(poly)
        mid = P(sum(u for u, y in poly) / n, sum(y for u, y in poly) / n, (a0 + a1) / 2)
        for i in range(n):
            (u0, y0), (u1, y1) = poly[i], poly[(i + 1) % n]
            self.face([P(u0, y0, a0), P(u1, y1, a0), P(u1, y1, a1), P(u0, y0, a1)], (cols or {}).get(i, col), away=mid)
        self.face([P(u, y, a0) for u, y in poly], col, away=mid)
        self.face([P(u, y, a1) for u, y in reversed(poly)], col, away=mid)

    def bar(self, a, b, r, col, n=8):
        """A round bar from a to b."""
        ax = [b[i] - a[i] for i in range(3)]
        l = math.sqrt(sum(x * x for x in ax)) or 1
        ax = [x / l for x in ax]
        up = (0, 1, 0) if abs(ax[1]) < 0.9 else (1, 0, 0)
        s = [ax[1] * up[2] - ax[2] * up[1], ax[2] * up[0] - ax[0] * up[2], ax[0] * up[1] - ax[1] * up[0]]
        sl = math.sqrt(sum(x * x for x in s))
        s = [x / sl for x in s]
        t = [ax[1] * s[2] - ax[2] * s[1], ax[2] * s[0] - ax[0] * s[2], ax[0] * s[1] - ax[1] * s[0]]
        ring = lambda p: [tuple(p[i] + r * (math.cos(2 * math.pi * k / n) * s[i] + math.sin(2 * math.pi * k / n) * t[i]) for i in range(3)) for k in range(n)]
        r0, r1, mid = ring(a), ring(b), tuple((a[i] + b[i]) / 2 for i in range(3))
        for k in range(n):
            self.face([r0[k], r0[(k + 1) % n], r1[(k + 1) % n], r1[k]], col, away=mid)
        self.face(list(reversed(r0)), col, away=mid)
        self.face(r1, col, away=mid)

    def mesh(self, name):
        me = bpy.data.meshes.new(name)
        me.from_pydata(self.v, [], self.f)
        me.update()
        col = me.color_attributes.new("Col", "FLOAT_COLOR", "CORNER")
        for p in me.polygons:
            p.use_smooth = False
            for li in p.loop_indices:
                col.data[li].color = self.c[p.index]
        me.color_attributes.active_color = col
        me.color_attributes.render_color_index = 0
        ob = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(ob)
        mat = bpy.data.materials.new(name)
        mat.use_nodes = True
        nt = mat.node_tree
        bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
        attr = nt.nodes.new("ShaderNodeVertexColor")
        attr.layer_name = "Col"
        nt.links.new(attr.outputs["Color"], bsdf.inputs["Base Color"])
        me.materials.append(mat)
        return ob


def car():
    b = B()
    # (z, bottom, belt, top, half width at the bottom, at the belt, at the top), rear to nose.
    T = [(-2.10, 0.62, 0.90, 0.93, 0.70, 0.76, 0.70), (-2.02, 0.47, 0.98, 1.02, 0.84, 0.87, 0.80), (-1.80, 0.45, 1.02, 1.10, 0.88, 0.90, 0.80),
         (-1.42, 0.45, 1.03, 1.44, 0.89, 0.90, 0.70), (-0.38, 0.45, 1.03, 1.46, 0.89, 0.90, 0.72), (0.42, 0.45, 1.03, 1.44, 0.89, 0.90, 0.70),
         (1.05, 0.45, 1.00, 1.03, 0.89, 0.90, 0.80), (1.80, 0.45, 0.93, 0.95, 0.87, 0.88, 0.80), (2.02, 0.47, 0.86, 0.88, 0.84, 0.85, 0.76), (2.10, 0.62, 0.80, 0.82, 0.70, 0.74, 0.70)]

    def at(z):
        for i in range(len(T) - 1):
            if T[i][0] <= z <= T[i + 1][0]:
                k = (z - T[i][0]) / (T[i + 1][0] - T[i][0])
                return tuple(T[i][j] + (T[i + 1][j] - T[i][j]) * k for j in range(7))
        return T[-1]

    ARCH, PILLARS = [(-1.72, -0.98), (0.98, 1.72)], [(-1.42, -1.34), (-0.42, -0.34), (0.34, 0.42)]
    zs = sorted(set([t[0] for t in T] + [z for a in ARCH for z in a] + [z for p in PILLARS for z in p]))
    S = [at(z) for z in zs]
    mid = 0.76  # the top of a wheel arch
    ring = lambda s: [(-s[4], s[1]), (-s[5], mid), (-s[5], s[2]), (-s[6], s[3]), (s[6], s[3]), (s[5], s[2]), (s[5], mid), (s[4], s[1])]
    for i in range(len(S) - 1):
        a, c = S[i], S[i + 1]
        za, zc, zm = a[0], c[0], (a[0] + c[0]) / 2
        ra, rc = ring(a), ring(c)
        # A point inside this slice of the body: half way up it. One height for the whole car was above the nose and
        # the tail, whose top faces were then wound downward: a hole in the bonnet seen from the front.
        inside = (a[1] + a[3] + c[1] + c[3]) / 4
        cabin = a[3] > 1.3 and c[3] > 1.3
        slope = (a[3] > 1.3) != (c[3] > 1.3)
        pillar = any(p0 - 1e-6 <= za and zc <= p1 + 1e-6 for p0, p1 in PILLARS)
        arch = any(p0 - 1e-6 <= za and zc <= p1 + 1e-6 for p0, p1 in ARCH)
        cols = [DARK if arch else BODY, BODY, GLASS if cabin and not pillar else BODY, GLASS if slope else BODY, GLASS if cabin and not pillar else BODY, BODY, DARK if arch else BODY, DARK]
        for k in range(8):
            p0, p1, q0, q1 = ra[k], ra[(k + 1) % 8], rc[k], rc[(k + 1) % 8]
            b.face([(p0[0], p0[1], za), (p1[0], p1[1], za), (q1[0], q1[1], zc), (q0[0], q0[1], zc)], cols[k], away=(0, inside, zm))
    b.face([(x, y, S[0][0]) for x, y in ring(S[0])], BODY, away=(0, (S[0][1] + S[0][3]) / 2, 0))
    b.face([(x, y, S[-1][0]) for x, y in reversed(ring(S[-1]))], BODY, away=(0, (S[-1][1] + S[-1][3]) / 2, 0))
    for s, z in ((1, 2.09), (-1, -2.09)):  # bumpers, plates, lights
        b.box(0, 0.64, z, 1.5, 0.2, 0.1, DARK)
        b.box(0, 0.7, z + s * 0.045, 0.46, 0.11, 0.02, WHITE)
        for x in (-0.58, 0.58):
            b.box(x, 0.8 if s > 0 else 0.9, z - s * 0.04, 0.36, 0.11, 0.16, LAMP if s > 0 else RED)
    b.box(0, 0.8, 2.085, 0.7, 0.07, 0.06, DARK)  # the grille
    for x in (-1, 1):
        b.box(x * 0.96, 1.07, 0.5, 0.14, 0.09, 0.07, SHADE)  # mirrors
        b.box(x * 0.9, 0.5, 0.0, 0.03, 0.08, 1.9, DARK)  # sills
        for z in (-0.9, -0.05):
            b.box(x * 0.905, 0.95, z, 0.02, 0.025, 0.14, TRIM)  # door handles
        for z in (-0.38, 0.4, -1.3):
            b.box(x * 0.9, 0.77, z, 0.008, 0.5, 0.012, DARK)  # door seams
    b.box(0, 1.47, -0.5, 1.0, 0.02, 0.9, SHADE)  # a roof panel line
    return b.mesh("car")


def truck():
    b = B()
    # The cab, cab over engine: its side outline pushed across.
    side = [(-4.0, 1.0), (-4.0, 2.05), (-3.84, 2.95), (-3.7, 3.0), (-2.05, 3.0), (-2.05, 1.0)]
    b.prism(side, -1.15, 1.15, BODY, cols={1: GLASS})  # pushed along z, u = x: edge 1, the raked front, is the windscreen
    b.box(-4.03, 1.14, 0, 0.1, 0.3, 2.34, DARK)  # bumper
    b.box(-4.02, 1.62, 0, 0.04, 0.42, 1.3, DARK)  # grille
    for z in (-0.9, 0.9):
        b.box(-4.03, 1.5, z, 0.05, 0.16, 0.34, LAMP)
        b.box(-4.03, 1.14, z * 1.15, 0.06, 0.08, 0.2, AMBER)
    for z in (-1, 1):
        b.box(-3.1, 2.42, z * 1.155, 0.95, 0.62, 0.02, GLASS)  # side windows
        b.box(-3.1, 1.55, z * 1.156, 1.05, 0.012, 0.012, DARK)
        b.box(-2.55, 1.6, z * 1.16, 0.012, 1.1, 0.012, DARK)  # door seam
        b.box(-3.66, 1.6, z * 1.16, 0.012, 1.1, 0.012, DARK)
        b.box(-2.72, 1.75, z * 1.17, 0.12, 0.03, 0.03, TRIM)  # handle
        b.bar((-3.8, 2.75, z * 1.15), (-3.95, 2.75, z * 1.45), 0.02, TRIM)  # mirror arm
        b.box(-3.97, 2.55, z * 1.47, 0.05, 0.5, 0.2, DARK)
        b.box(-3.2, 1.02, z * 1.1, 0.5, 0.06, 0.3, STEEL)  # step
    b.prism([(-3.62, 3.0), (-2.9, 3.36), (-2.08, 3.38), (-2.08, 3.0)], -1.1, 1.1, BODY)  # the wind deflector
    # The frame and the box body.
    b.box(1.0, 1.1, 0, 6.1, 0.2, 1.0, DARK)
    b.box(1.075, 2.325, 0, 5.85, 2.15, 2.5, WHITE)
    for z in (-1, 1):
        b.box(1.075, 2.05, z * 1.252, 5.85, 0.3, 0.01, BODY)  # a colour band along the box
        for x in [-1.85 + 0.65 * k for k in range(10)]:
            b.box(x, 2.325, z * 1.256, 0.035, 2.15, 0.014, STEEL)  # ribs
        b.box(1.075, 3.37, z * 1.255, 5.85, 0.06, 0.02, STEEL)
        b.box(1.075, 1.27, z * 1.255, 5.85, 0.06, 0.02, STEEL)
        b.box(1.3, 1.0, z * 1.2, 2.6, 0.05, 0.04, STEEL)  # side guard
        b.bar((0.2, 1.0, z * 1.2), (0.2, 1.2, z * 1.2), 0.02, STEEL)
        b.bar((2.4, 1.0, z * 1.2), (2.4, 1.2, z * 1.2), 0.02, STEEL)
    # The rear: a roller door, its frame, lights, the underrun bar.
    b.box(4.005, 2.325, 0, 0.02, 2.15, 2.5, STEEL)
    for y in [1.4 + 0.19 * k for k in range(10)]:
        b.box(4.022, y, 0, 0.012, 0.16, 2.2, WHITE)
    b.box(4.03, 1.36, 0, 0.03, 0.05, 0.4, DARK)  # door handle
    for z in (-1.05, 1.05):
        b.box(4.02, 1.14, z, 0.05, 0.14, 0.3, RED)
    b.box(3.95, 1.0, 0, 0.08, 0.1, 2.3, STEEL)
    return b.mesh("truck")


def container():
    b = B()
    L, W, H, post, d = 3.0, 1.2, 2.6, 0.16, 0.04
    # Long sides: the corrugation, a trapezoid wave 0.28 m long, pushed in by 4 cm.
    for s in (-1, 1):
        x, k, out = -L + post, 0, True
        z_at = lambda o: s * (W - (0 if o else d))
        while x < L - post - 1e-6:
            x1 = min(L - post, x + 0.07)
            if k % 2 == 0:
                b.face([(x, 0.16, z_at(out)), (x, H - 0.12, z_at(out)), (x1, H - 0.12, z_at(out)), (x1, 0.16, z_at(out))], BODY, away=(x, 1.3, 0))
            else:
                b.face([(x, 0.16, z_at(out)), (x, H - 0.12, z_at(out)), (x1, H - 0.12, z_at(not out)), (x1, 0.16, z_at(not out))], SHADE, away=(x, 1.3, 0))
                out = not out
            x, k = x1, k + 1
        b.box(0, 0.08, s * (W - 0.05), 2 * L, 0.16, 0.1, SHADE)  # bottom rail
        b.box(0, H - 0.06, s * (W - 0.04), 2 * L, 0.12, 0.08, SHADE)  # top rail
        b.box(0, 1.3, s * (W - d - 0.01), 2 * (L - post), H - 0.3, 0.02, SHADE)  # the back of the waves: nothing shows through
    # The closed end, corrugated across.
    z, k, out = -W + post, 0, True
    while z < W - post - 1e-6:
        z1 = min(W - post, z + 0.07)
        xa, xb = L - (0 if out else d), L - (0 if (out if k % 2 == 0 else not out) else d)
        b.face([(xa, 0.16, z), (xa, H - 0.12, z), (xb, H - 0.12, z1), (xb, 0.16, z1)], BODY if k % 2 == 0 else SHADE, away=(0, 1.3, z))
        if k % 2:
            out = not out
        z, k = z1, k + 1
    b.box(L - d - 0.01, 1.3, 0, 0.02, H - 0.3, 2 * (W - post), SHADE)
    # The door end: two doors, two locking bars each with a handle, hinges, a seal.
    b.box(-L + 0.02, 1.3, 0, 0.04, H - 0.3, 2 * (W - post), BODY)
    b.box(-L - 0.002, 1.3, 0, 0.01, H - 0.34, 0.03, RUBBER)
    for z in (-0.86, -0.3, 0.3, 0.86):
        b.bar((-L - 0.03, 0.2, z), (-L - 0.03, H - 0.16, z), 0.017, STEEL)
        for y in (0.3, 1.3, H - 0.3):
            b.box(-L - 0.02, y, z, 0.03, 0.06, 0.09, STEEL)
        b.box(-L - 0.045, 1.05, z + (0.09 if z < 0 else -0.09), 0.02, 0.035, 0.24, STEEL)
    for z in (-1.02, 1.02):
        for y in (0.45, 1.0, 1.6, 2.15):
            b.box(-L - 0.01, y, z, 0.03, 0.12, 0.05, STEEL)  # hinges
    # Frame: four posts, the end rails, the roof, the floor, eight corner castings.
    for sx in (-1, 1):
        for sz in (-1, 1):
            b.box(sx * (L - post / 2), H / 2, sz * (W - post / 2), post, H, post, SHADE)
            for y in (0.059, H - 0.059):
                b.box(sx * (L - 0.085), y, sz * (W - 0.078), 0.19, 0.118, 0.172, STEEL)
        b.box(sx * (L - 0.06), H - 0.06, 0, 0.12, 0.12, 2 * W - 0.3, SHADE)
        b.box(sx * (L - 0.06), 0.08, 0, 0.12, 0.16, 2 * W - 0.3, SHADE)
    b.box(0, H - 0.03, 0, 2 * L - 0.3, 0.03, 2 * W - 0.14, BODY)
    for x in [-2.6 + 0.4 * k for k in range(14)]:
        b.box(x, H - 0.012, 0, 0.12, 0.012, 2 * W - 0.3, SHADE)  # roof ribs
    b.box(0, 0.1, 0, 2 * L - 0.3, 0.06, 2 * W - 0.2, DARK)
    return b.mesh("container")


def facade():
    """The building's outside, in the level's own frame (site.js: 40 x 44 m, walls 4.2 m, the glass front to +z)."""
    b = B()
    HX, HZ, H, top = 20.0, 22.0, 4.2, 4.4
    doors_back, entrance = [(-17.1, 1.4), (16.9, 1.4)], (-0.1, 2.6)
    windows = [(-HX, -8.0), (HX, -1.8)]  # the corridor's and the toilets' windows, on the west and east walls
    # The coping round the roof, and a dark plinth with gaps at the doors.
    for sz in (-1, 1):
        b.box(0, top + 0.07, sz * (HZ + 0.02), 2 * HX + 0.3, 0.14, 0.34, TRIM)
    for sx in (-1, 1):
        b.box(sx * (HX + 0.02), top + 0.07, 0, 0.34, 0.14, 2 * HZ - 0.3, TRIM)
        b.box(sx * (HX + 0.02), 0.18, 0, 0.06, 0.36, 2 * HZ, PLINTH)

    def run(z, x0, x1, gaps, fn):
        xs = [x0]
        for g, w in sorted(gaps):
            xs += [g - w / 2 - 0.12, g + w / 2 + 0.12]
        xs.append(x1)
        for i in range(0, len(xs), 2):
            if xs[i + 1] - xs[i] > 0.05:
                fn((xs[i] + xs[i + 1]) / 2, xs[i + 1] - xs[i])

    run(-HZ, -HX, HX, doors_back, lambda x, w: b.box(x, 0.18, -HZ - 0.02, w, 0.36, 0.06, PLINTH))
    run(HZ, -HX, HX, [entrance], lambda x, w: b.box(x, 0.12, HZ + 0.02, w, 0.24, 0.06, TRIM))
    # Pilasters on the side and back walls, away from doors and windows; a lamp between two of them.
    for sx in (-1, 1):
        for z in [-20 + 5 * k for k in range(9)]:
            if any(abs(z - wz) < 1.6 for wx, wz in windows if wx * sx > 0):
                continue
            b.box(sx * (HX + 0.05), H / 2, z, 0.1, H, 0.5, CONCRETE)
        for z in (-12.5, 2.5, 12.5):
            b.box(sx * (HX + 0.1), 3.35, z, 0.2, 0.1, 0.36, TRIM)
            b.box(sx * (HX + 0.1), 3.29, z, 0.16, 0.02, 0.3, LAMP)
        for z in (-HZ + 0.4, HZ - 0.4):
            b.bar((sx * (HX + 0.09), 0.1, z), (sx * (HX + 0.09), top, z), 0.05, STEEL)  # downpipes
    for x in [-15 + 5 * k for k in range(7)]:
        if all(abs(x - g) > 1.6 for g, w in doors_back) and abs(x) > 2.5:
            b.box(x, H / 2, -HZ - 0.05, 0.5, H, 0.1, CONCRETE)
    # The back: over each door a rolled shutter in its box, a small canopy and a lamp. Between them a closed loading
    # door with its slats, yellow guards, and two air units.
    for g, w in doors_back:
        b.box(g, 2.32, -HZ - 0.16, w + 0.3, 0.3, 0.3, STEEL)
        b.box(g, 2.62, -HZ - 0.5, w + 0.8, 0.06, 1.0, TRIM)
        for s in (-1, 1):
            b.bar((g + s * (w / 2 + 0.3), 2.62, -HZ - 0.95), (g + s * (w / 2 + 0.3), 3.3, -HZ - 0.02), 0.015, STEEL)
        b.box(g, 3.0, -HZ - 0.1, 0.36, 0.1, 0.2, TRIM)
        b.box(g, 2.94, -HZ - 0.1, 0.3, 0.02, 0.16, LAMP)
    b.box(0, 1.65, -HZ - 0.04, 3.5, 3.3, 0.08, TRIM)
    for y in [0.12 + 0.2 * k for k in range(16)]:
        b.box(0, y, -HZ - 0.085, 3.2, 0.17, 0.02, STEEL)
    for s in (-1, 1):
        b.box(s * 1.85, 0.6, -HZ - 0.1, 0.14, 1.2, 0.14, YELLOW)
    for x in (6.5, -8.5):
        b.box(x, 2.9, -HZ - 0.22, 0.95, 0.7, 0.4, STEEL)
        b.box(x, 2.9, -HZ - 0.425, 0.75, 0.5, 0.01, DARK)
        for s in (-1, 1):
            b.box(x + s * 0.35, 2.5, -HZ - 0.2, 0.04, 0.1, 0.36, TRIM)
    # The front: mullions on the glass, a fascia with a sign over the entrance, a canopy held by two rods.
    for x in [-18 + 2 * k for k in range(19)]:
        if abs(x - entrance[0]) > entrance[1] / 2 + 0.3:
            b.box(x, 1.65, HZ + 0.04, 0.07, 3.3, 0.08, TRIM)
    b.box(0, 3.3, HZ + 0.04, 2 * HX, 0.08, 0.1, TRIM)
    b.box(0, 3.86, HZ + 0.05, 2 * HX, 1.0, 0.1, BRAND)
    b.box(entrance[0], 3.86, HZ + 0.13, 7.0, 0.8, 0.08, WHITE)
    for k, col in enumerate((BRAND, YELLOW, (0.1, 0.35, 0.2, 0))):  # the sign: three discs, no lettering
        cx = entrance[0] - 2.6 + 0.62 * k
        b.bar((cx, 3.86, HZ + 0.16), (cx, 3.86, HZ + 0.19), 0.26, col, n=20)
    for k in range(5):
        b.box(entrance[0] + 0.1 + 0.62 * k, 3.86, HZ + 0.18, 0.44, 0.12 + 0.1 * (k % 2), 0.02, BRAND)  # bars standing for a name
    b.box(entrance[0], 2.85, HZ + 1.0, 5.2, 0.12, 2.0, TRIM)
    b.box(entrance[0], 2.78, HZ + 1.0, 4.9, 0.02, 1.7, LAMP)
    for s in (-1, 1):
        b.bar((entrance[0] + s * 2.4, 2.9, HZ + 1.9), (entrance[0] + s * 2.4, 4.1, HZ + 0.08), 0.02, STEEL)
    return b.mesh("facade")


def fence():
    """Posts and a coping on the inner faces of the lot's fence (site.js: 48 x 76 m, 2.6 m high, 0.3 m thick)."""
    b = B()
    HX, HZ, H = 23.7, 37.7, 2.6
    for sz in (-1, 1):
        b.box(0, H + 0.04, sz * (HZ + 0.15), 2 * HX + 0.6, 0.08, 0.4, PLINTH)
        for x in [-22 + 4 * k for k in range(12)]:
            b.box(x, H / 2, sz * (HZ - 0.04), 0.3, H, 0.08, CONCRETE)
    for sx in (-1, 1):
        b.box(sx * (HX + 0.15), H + 0.04, 0, 0.4, 0.08, 2 * HZ, PLINTH)
        for z in [-36 + 4 * k for k in range(19)]:
            b.box(sx * (HX - 0.04), H / 2, z, 0.08, H, 0.3, CONCRETE)
    return b.mesh("fence")


def export(ob):
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.004, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    os.makedirs(OUT, exist_ok=True)
    path = os.path.abspath(os.path.join(OUT, ob.name + ".glb"))
    kw = dict(filepath=path, export_format="GLB", use_selection=True, export_yup=True, export_apply=True, export_animations=False)
    props = bpy.ops.export_scene.gltf.get_rna_type().properties
    if "export_vertex_color" in props:
        kw["export_vertex_color"] = "ACTIVE"
    if "export_all_vertex_colors" in props:
        kw["export_all_vertex_colors"] = False
    bpy.ops.export_scene.gltf(**kw)
    me = ob.data
    print("EXPORT", ob.name, len(me.vertices), "verts", len(me.polygons), "faces", os.path.getsize(path), "bytes", [round(x, 2) for x in ob.dimensions])
    return path


if __name__ == "__main__":
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    want = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    for fn in (car, truck, container, facade, fence):
        if not want or fn.__name__ in want:
            export(fn())
    bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "supermarket_yard.blend")))
