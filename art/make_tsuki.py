#!/usr/bin/env python3
"""Tsuki, Mark's grey brindle French bulldog, as a rigged game character.

    blender -b -P art/make_tsuki.py                    writes art/tsuki.blend and assets/tsuki.glb
    blender -b -P art/make_tsuki.py -- --render DIR    also renders a turnaround and clip key frames

Blender space: +X is Tsuki's left, -Y points along her nose, +Z is up. The glTF
exporter turns this into Y-up with the nose along +Z. The armature object sits
a few millimetres low so that planted paws touch Y=0 in every clip; the ear tips
reach about 1.43. Clips are in place: the game moves her and scales the gait
clips with the strides stored on the rig.
"""
import bpy, math, os, sys
import numpy as np
from mathutils import Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "art"))
import pack_glb
import tsuki_head as H
BLEND_OUT = os.path.join(ROOT, "art", "tsuki.blend")
GLB_OUT = os.path.join(ROOT, "assets", "tsuki.glb")
ARGS = sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else []
# --render needs its directory: writing fixed file names into a shared /tmp is unsafe.
if ARGS[-1:] == ["--render"]:
    sys.exit("make_tsuki.py: --render needs a directory")
RENDER_DIR = ARGS[ARGS.index("--render")+1] if "--render" in ARGS else None

bpy.ops.wm.read_factory_settings(use_empty=True)
COAT_SEED = 1
scene = bpy.context.scene
scene.render.fps = 24
scene.unit_settings.system = 'METRIC'


def C(hexcol):
    """A display hex colour as linear RGB."""
    srgb = [int(hexcol.lstrip('#')[i:i+2], 16)/255 for i in (0, 2, 4)]
    return tuple(c/12.92 if c <= .04045 else ((c+.055)/1.055)**2.4 for c in srgb)


def vcol_material(name, roughness=.9):
    """Principled material whose base colour is the 'Col' vertex colour."""
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    tree = material.node_tree
    shader = tree.nodes["Principled BSDF"]
    shader.inputs["Roughness"].default_value = roughness
    paint = tree.nodes.new("ShaderNodeVertexColor")
    paint.layer_name = "Col"
    tree.links.new(paint.outputs["Color"], shader.inputs["Base Color"])
    return material


MAT_BODY = vcol_material("TsukiCoat", .92)
MAT_EYE = vcol_material("TsukiEye", .25)


def set_colors(obj, paint):
    """Paint vertex colours from paint(points), an (n, 3) array of linear RGB."""
    points = np.array([v.co for v in obj.data.vertices])
    layer = obj.data.color_attributes.new(name="Col", type='FLOAT_COLOR', domain='POINT')
    layer.data.foreach_set('color', np.column_stack([paint(points), np.ones(len(points))]).astype(np.float32).ravel())


def ellipsoid(name, centre, radii, paint, segments=24, ring_count=18):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments, ring_count=ring_count, location=centre)
    obj = bpy.context.object
    obj.name = name
    obj.scale = radii
    bpy.ops.object.transform_apply(location=True, rotation=False, scale=True)
    for polygon in obj.data.polygons:
        polygon.use_smooth = True
    if paint:
        set_colors(obj, paint)
    obj.data.materials.append(MAT_BODY)
    return obj


def loft(name, sections, paint, sides):
    """Elliptical rings (y, centre z, half width, half height) joined along Y."""
    rows = [[(rx*math.cos(a), y, cz + rz*math.sin(a)) for a in (math.tau*j/sides for j in range(sides))]
            for y, cz, rx, rz in sections]
    return rings(name, rows, paint)

def smoothstep(a, b, x):
    t = max(0.0, min(1.0, (x-a)/(b-a)))
    return t*t*(3-2*t)

# The frame of the body follows the shoulder blade, barrel and rising loin. The
# leg ring centres follow the elbow, stifle and hock, even in the neutral pose.
def mesh_object(name, verts, faces, paint, material=MAT_BODY):
    import bmesh
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    for polygon in mesh.polygons:
        polygon.use_smooth = True
    if paint:
        set_colors(obj, paint)
    mesh.materials.append(material)
    return obj

def rings(name, rows, paint, material=MAT_BODY):
    n = len(rows[0])
    faces = [(i*n+j, i*n+(j+1)%n, (i+1)*n+(j+1)%n, (i+1)*n+j)
             for i in range(len(rows)-1) for j in range(n)]
    faces.extend([tuple(reversed(range(n))), tuple(range((len(rows)-1)*n,len(rows)*n))])
    return mesh_object(name, [p for row in rows for p in row], faces, paint, material)

def curve_at(table, value):
    # Cubic Hermite interpolation gives a smooth silhouette across sculpt stations.
    from bisect import bisect_right
    j = min(max(bisect_right(table, (value, math.inf))-1, 0), len(table)-2)
    a,b = table[j:j+2]
    p,q = table[max(0,j-1)],table[min(len(table)-1,j+2)]
    t = max(0,min(1,(value-a[0])/(b[0]-a[0])))
    h = b[0]-a[0]
    return tuple((2*t**3-3*t*t+1)*a[k]+(t**3-2*t*t+t)*h*(b[k]-p[k])/(b[0]-p[0])
                 +(-2*t**3+3*t*t)*b[k]+(t**3-t*t)*h*(q[k]-a[k])/(q[0]-a[0]) for k in range(1,len(a)))

# ---------------------------------------------------------------- coat
# Tsuki is a grey brindle with a slight warmth. One set of markings covers her body, ears and
# head: short, broken, warm-silver streaks, darker along the spine and over the
# face, with two small white marks on her chest. Nothing is mirrored.
NOISE = np.random.default_rng(COAT_SEED+10).random((32, 32, 32))*2-1
GRAIN = np.random.default_rng(COAT_SEED+20).random((64, 64, 64))*2-1


def drift(p, scale):
    """Smooth noise in -1..1 over an (n, 3) array of points."""
    q = np.asarray(p)*scale+16.
    i = np.floor(q).astype(int)
    f = q-i
    f = f*f*(3-2*f)
    out = 0.
    for corner in range(8):
        d = np.array([corner & 1, corner >> 1 & 1, corner >> 2])
        w = np.prod(np.where(d, f, 1-f), axis=-1)
        out = out+w*NOISE[tuple(((i+d) % 32).T)]
    return out


def streaks(p, along, width, reach):
    """Noise smeared along a direction: short strokes, which never line up into bars."""
    return sum(drift(p+along*s, 1/width) for s in np.linspace(-reach, reach, 7))/7*2.2


def hairs(p, along):
    """The same for single hairs, fast enough for every texel."""
    out = 0.
    for s in np.linspace(-.013, .013, 17):
        i = np.floor((p+along*s)/.0028).astype(int) % 64
        out = out+GRAIN[i[:, 0], i[:, 1], i[:, 2]]
    return out/6


def blend(a, b, t):
    return a+(np.asarray(b)-a)*np.asarray(t)[..., None]


def on_skin(direction, n):
    """Lay a direction flat on the skin."""
    flat = direction-(direction*n).sum(-1)[:, None]*n
    return flat/np.maximum(np.linalg.norm(flat, axis=1), 1e-6)[:, None]


SLATE, SMOKE, INK, SILVER, WHITE, SKIN = (np.array(C(h)) for h in ('#7a797c', '#5c5b60', '#36353a', '#bab3aa', '#f4f0e8', '#b98f8d'))
MUZZLE = np.array([0, -.87, .955])


def pigment(p, n):
    """Coat colour and the lie of the hair at (n, 3) points with unit normals."""
    p, n = np.asarray(p, float), np.asarray(n, float)
    x, y, z = p.T
    head = H.step(-.22, -.36, y)*H.step(.70, .84, z)
    leg = H.step(.50, .32, z)
    # Hair lies back and down over the body, and out from the nose over the face.
    away = p-MUZZLE
    lie = on_skin(blend(np.column_stack([1.5*x, np.full(len(x), .85), np.full(len(x), -.62)]),
                        away/np.linalg.norm(away, axis=1)[:, None], head), n)
    # Brindle crosses it: down the ribs and around the legs.
    across = blend(np.cross(n, [0, 1., 0]), np.cross(n, [0, 0, 1.]), leg)+.25*lie
    across = across+(.5+.4*leg)[:, None]*np.column_stack([drift(p+k, 7) for k in (3, 5, 9)])
    across = on_skin(blend(across, lie, head), n)
    fine = .8*streaks(p, across, .010, .018)+.35*streaks(p+4.1, across, .018, .022)
    patchy = drift(p+1.7, 3.6)+.5*drift(p, 8)
    spine = H.step(.11, .03, np.abs(x+.02*drift(p, 9)))*H.step(.66, .84, z)*(1-head)
    colour = blend(np.broadcast_to(SLATE, p.shape), SMOKE, np.maximum(head, .75*H.step(.30, .06, z)))
    colour = blend(colour, SILVER, .08*H.step(.42, .62, z)*H.step(-.34, -.10, y))   # lighter along her back, rump and flanks
    silver = H.step(.02, .75, fine+.45*patchy)*(1-.70*head)*(1-.6*leg)*(1-.8*spine)
    colour = blend(colour, SILVER, .56*silver)
    colour = blend(colour, INK, .34*H.step(.05, .8, -fine-.3*patchy)*(1-.4*head)*(1-.5*leg))
    colour = blend(colour, INK, .22*head*H.step(-.68, -.55, y))   # the back of her head is darker than her back
    tail = H.step(.11, .05, np.linalg.norm(p-[.02, .545, .72], axis=1))
    colour = blend(colour, INK, np.maximum(.62*spine, .75*tail)*(.7+.3*H.step(-.5, .5, fine)))
    # The thin hair of her belly lets a little skin through.
    colour = blend(colour, SKIN, .22*H.step(-.55, -.9, n[:, 2])*H.step(.30, .36, z)*(1-head)*H.step(-.30, -.1, y))
    return colour, lie


def chest_white(p):
    """A narrow mark at the base of her throat, and a smaller one lower down towards her right."""
    x, y, z = np.asarray(p, float).T
    ragged = .010*drift(p, 24)+.006*drift(p, 70)
    throat = np.interp(z, [.545, .565, .60, .635, .665, .69, .71], [-.02, .020, .030, .017, .024, .030, -.02])
    lower = np.interp(z, [.30, .325, .355, .39], [-.02, .012, .017, -.02])
    marks = np.maximum(throat-np.abs(x-.010-.12*(z-.63)), lower-np.abs(x+.058+.5*(z-.35)))
    return H.step(-.005, .005, marks+ragged)*H.step(-.30, -.36, y)


barrel=[(-.53,.61,.015,.04),(-.48,.60,.163,.195),(-.38,.60,.251,.266),
        (-.23,.61,.286,.279),(-.03,.615,.284,.268),(.16,.637,.242,.223),
        (.30,.662,.226,.213),(.41,.658,.233,.222),(.51,.644,.177,.190),(.58,.64,.022,.06)]
parts=[loft('Ribcage and loin',[(y,*curve_at(barrel,y)) for y in [-.53+i*1.11/39 for i in range(40)]],None,48)]
parts.append(ellipsoid('Nape',(0,-.335,.780),(.236,.240,.202),None))
parts.append(ellipsoid('Screw tail',(.022,.540,.722),(.056,.056,.050),None))
for side, suffix in ((1,'L'),(-1,'R')):
    for front in [True,False]:
        stations = ([(.06,.191,-.297,.064,.064),(.13,.190,-.290,.066,.065),(.24,.182,-.274,.066,.072),
                     (.37,.204,-.233,.081,.100),(.49,.201,-.270,.101,.125),(.62,.189,-.288,.113,.136),(.78,.170,-.239,.085,.138),(.85,.140,-.21,.02,.03)] if front else
                    [(.06,.205,.353,.055,.068),(.14,.213,.399,.057,.073),(.24,.212,.364,.063,.080),
                     (.35,.208,.292,.084,.103),(.43,.211,.266,.110,.134),(.55,.202,.326,.131,.149),(.68,.178,.374,.127,.139),(.77,.151,.373,.087,.103),(.84,.110,.37,.02,.03)])
        rows=[]
        for i in range(30):
            z=stations[0][0]+(stations[-1][0]-stations[0][0])*i/29
            cx,cy,rx,ry=curve_at(stations,z)
            rows.append([(side*cx+rx*math.cos(a*math.tau/32),cy+ry*math.sin(a*math.tau/32),z) for a in range(32)])
        parts.append(rings('Foreleg' if front else 'Haunch',rows,None))
        x,y=(.19,-.323) if front else (.205,.321)
        parts.append(ellipsoid('Paw cushion',(side*x,y,.067),(.079,.102,.056),None))
        for toe in range(-1,2):
            parts.append(ellipsoid('Phalanx',(side*x+toe*.041,y-.066+abs(toe)*.012,.047),
                                   (.030,.053,.041),None,18,12))


# ---------------------------------------------------------------- join body
bpy.ops.object.select_all(action='DESELECT')
for p in parts:
    p.select_set(True)
bpy.context.view_layer.objects.active = parts[0]
bpy.ops.object.join()
dog = bpy.context.object
dog.name = "Tsuki"
# Fuse the block-in into one continuous skin, then paint it.
dog.data.remesh_voxel_size=.009
bpy.ops.object.voxel_remesh()
relax=dog.modifiers.new("Blend skin volumes",'SMOOTH');relax.factor=.65;relax.iterations=9
bpy.ops.object.modifier_apply(modifier=relax.name)
reduce=dog.modifiers.new("Game mesh",'DECIMATE');reduce.ratio=.34
bpy.ops.object.modifier_apply(modifier=reduce.name)
for layer in list(dog.data.color_attributes):dog.data.color_attributes.remove(layer)
bpy.ops.object.select_all(action='DESELECT')
dog.select_set(True);bpy.context.view_layer.objects.active=dog
for polygon in dog.data.polygons:polygon.use_smooth=True

# ---------------------------------------------------------------- head
# tsuki_head.py describes the skull, cheeks, flews, nose fold and jaw as one
# surface with an open mouth. Mesh it, set the eyelid rings into it, then close
# the mouth with the same weights that will open it again in the game.

def head_mesh():
    points, quads = H.surface_nets(.0075)
    block = mesh_object('Head block-in', points.tolist(), quads.tolist(), None)
    bpy.context.view_layer.objects.active = block
    reduce = block.modifiers.new('Game mesh', 'DECIMATE')
    reduce.ratio = .258
    reduce.use_symmetry, reduce.symmetry_axis = True, 'X'
    bpy.ops.object.modifier_apply(modifier=reduce.name)
    block.data.validate()     # decimation can leave a doubled face
    points = np.array([v.co for v in block.data.vertices])
    faces = [tuple(p.vertices) for p in block.data.polygons]
    bpy.data.objects.remove(block)
    for _ in range(2):
        slope = H.gradient(points)
        points -= (H.head(points)[0]/np.maximum((slope*slope).sum(-1), .05))[:, None]*slope
    rings_at = {}
    for side in (1, -1):
        local = points*[side, 1, 1]
        gone, _ = H.in_socket(local, 1.07)
        faces = [f for f in faces if not any(gone[i] for i in f)]
        # Walk the edge of the opening, then stitch it to the outermost lid ring.
        once = {}
        for f in faces:
            for a, b in zip(f, f[1:]+f[:1]):
                once[a, b] = None if (b, a) in once else 1
                if (b, a) in once:
                    once[b, a] = None
        nexts = {a: b for (a, b), open_ in once.items() if open_ and local[a, 0] > 0}
        # Any other border belongs to the socket already cut on the other side.
        start = min(nexts, key=lambda i: np.linalg.norm(local[i]-H.EYE))
        loop = [start]
        while nexts[loop[-1]] != start:
            loop.append(nexts[loop[-1]])
        lids = H.lid_rings()*[side, 1, 1]
        first, n = len(points), H.SEGMENTS
        points = np.vstack([points, lids.reshape(-1, 3)])
        gone = np.concatenate([gone, np.zeros(lids.size//3, bool)])
        rings_at[side] = first
        ring = [first+(len(lids)-1)*n+j for j in range(n)]
        for k in range(len(lids)-1):
            for j in range(n):
                a, b = first+k*n+j, first+k*n+(j+1) % n
                faces.append((a, b, b+n, a+n) if side > 0 else (b, a, a+n, b+n))
        angle = lambda i: float(H.in_socket((points[i]*[side, 1, 1])[None])[1][0])
        if sum(math.remainder(angle(b)-angle(a), math.tau) for a, b in zip(loop, loop[1:]+loop[:1])) < 0:
            loop.reverse()
        near = min(range(len(loop)), key=lambda i: abs(math.remainder(angle(loop[i])-angle(ring[0]), math.tau)))
        loop = loop[near:]+loop[:near]
        i = j = 0
        while i < len(loop) or j < n:
            a, b = loop[i % len(loop)], ring[j % n]
            a2, b2 = loop[(i+1) % len(loop)], ring[(j+1) % n]
            step_loop = j >= n or (i < len(loop) and math.remainder(angle(a2)-angle(b2), math.tau) < 0)
            tri = (a, a2, b) if step_loop else (a, b2, b)
            faces.append(tri if side > 0 else tri[::-1])
            i, j = (i+1, j) if step_loop else (i, j+1)
    used = sorted({i for f in faces for i in f})
    renumber = {old: new for new, old in enumerate(used)}
    return (points[used], [tuple(renumber[i] for i in f) for f in faces],
            {side: renumber[first] for side, first in rings_at.items()})


opened, head_faces, LIDS = head_mesh()
N_LID = len(H.RINGS)*H.SEGMENTS
_, owner, mouth_gap = H.head(opened)
JAW = H.step(-.030, .030, owner)*H.step(-.545, -.67, opened[:, 1])
closed = opened+(H.turn_x(opened, -H.GAPE)-opened)*JAW[:, None]
head_shape = H.gradient(opened)
# The fold passes close under her eyes. Average the shading across it there, so it stays a soft line.
under_eye = H.gauss(np.abs(opened[:, 0]), opened[:, 2], .115, .985, .040, .040)
head_shape += (H.gradient(opened, e=.018)-head_shape)*under_eye[:, None]
head_shape /= np.maximum(np.linalg.norm(head_shape, axis=1), 1e-6)[:, None]
lid_t = np.full(len(opened), 1.)
for first in LIDS.values():
    lid_t[first:first+N_LID] = np.repeat(H.RINGS, H.SEGMENTS)
head = mesh_object('Cranium, stop and cheek folds', closed.tolist(), head_faces, None)
if head.data.validate(verbose=True):
    raise SystemExit('The head has broken faces')
# Shade by the sculpt itself, so no triangle shows; the lids keep their own folds.
turned = H.turn_x(head_shape+H.HINGE, -H.GAPE)-H.HINGE
smooth_normals = head_shape+(turned-head_shape)*JAW[:, None]
own = np.array([v.normal for v in head.data.vertices])
smooth_normals = own+(smooth_normals-own)*H.step(.35, .9, lid_t)[:, None]
head.data.normals_split_custom_set_from_vertices((smooth_normals/np.linalg.norm(smooth_normals, axis=1)[:, None]).tolist())


# ---------------------------------------------------------------- textures
# Every texel knows its place on the sculpt, so markings, hair and shading line
# up across the seams of a chart and across the join between body and head.
def spread_facts(polygons, size):
    """Fill the triangles of (corner texels, corner facts) pairs; also returns which texels are covered."""
    width, height = size
    where, covered = None, np.zeros((height, width), bool)
    for spots, facts in polygons:
        if where is None:
            where = np.zeros((height, width, facts.shape[1]), np.float32)
        for k in range(1, len(spots)-1):
            tri, data = spots[[0, k, k+1]], facts[[0, k, k+1]]
            low = np.maximum(np.floor(tri.min(0)-1).astype(int), 0)
            high = np.minimum(np.ceil(tri.max(0)+1).astype(int), size)
            gx, gy = np.meshgrid(np.arange(low[0], high[0])+.5, np.arange(low[1], high[1])+.5)
            edge = np.array([tri[1]-tri[0], tri[2]-tri[0]])
            det = edge[0, 0]*edge[1, 1]-edge[0, 1]*edge[1, 0]
            if abs(det) < 1e-6:
                continue
            b = ((gx-tri[0, 0])*edge[1, 1]-(gy-tri[0, 1])*edge[1, 0])/det
            c = ((gy-tri[0, 1])*edge[0, 0]-(gx-tri[0, 0])*edge[0, 1])/det
            hit = (b > -.02) & (c > -.02) & (b+c < 1.02)
            rows, cols = (gy[hit]-.5).astype(int), (gx[hit]-.5).astype(int)
            where[rows, cols] = np.stack([1-b-c, b, c], -1)[hit] @ data
            covered[rows, cols] = True
    return where, covered


def coat_texture(name, covered, colours):
    """Pack linear colours for the covered texels into an image."""
    height, width = covered.shape
    atlas = np.zeros((height, width, 4), np.float32)
    atlas[..., 3] = 1
    linear = np.clip(colours, 0, 1)
    atlas[covered, :3] = np.where(linear <= .0031308, 12.92*linear, 1.055*linear**(1/2.4)-.055)
    for _ in range(8):   # bleed each chart outwards so mipmaps never pick up the gaps
        grown = covered.copy()
        for axis, by in ((0, 1), (0, -1), (1, 1), (1, -1)):
            fill = np.roll(covered, by, axis) & ~grown
            atlas[fill] = np.roll(atlas, by, axis)[fill]
            grown |= fill
        covered = grown
    atlas[~covered, :3] = atlas[covered, :3].mean(0)
    image = bpy.data.images.new(name, width, height)
    image.pixels.foreach_set(atlas.ravel())
    image.pack()
    return image


def unit(v):
    return v/np.maximum(np.linalg.norm(v, axis=1), 1e-6)[:, None]


# ---------------------------------------------------------------- head texture
# Flat charts of the head seen from each side, packed into one image.
CHARTS = {  # texel density, u axis, v axis, the direction it is seen from
    'front': (1024, (1, 0, 0), (0, 0, 1), (0, -1.45, 0)), 'left': (760, (0, 1, 0), (0, 0, 1), (1, 0, 0)),
    'right': (760, (0, 1, 0), (0, 0, 1), (-1, 0, 0)), 'top': (590, (1, 0, 0), (0, 1, 0), (0, 0, 1)),
    'under': (520, (1, 0, 0), (0, 1, 0), (0, 0, -1)), 'back': (400, (1, 0, 0), (0, 0, 1), (0, 1, 0)),
    # The jaw and the flews overlap from above and below, so each has its own chart.
    **{name: (480, (1, 0, 0), (0, 1, 0), None) for name in ('palate', 'floor', 'lower lip', 'flews')}}
NAMES = list(CHARTS)


def head_charts():
    corners = [np.array(p.vertices) for p in head.data.polygons]
    middle = np.array([(own if (lid_t[c] < 1).any() else head_shape)[c].mean(0) for c in corners])   # lids hide the skin beneath
    wet = np.array([mouth_gap[c].mean() for c in corners]) < .004
    score = middle @ np.array([CHARTS[n][3] for n in NAMES[:6]]).T
    score[:, 0] *= 1+1.2*np.array([H.step(1.01, 1.07, opened[c, 2].mean()) for c in corners])   # keep the forehead whole
    # Skin behind the roll over her nose is hidden from the front, so another chart must hold it.
    lifted = opened+.004*head_shape
    for k, name in enumerate(NAMES[:6]):
        look = unit(np.array([CHARTS[name][3]], float))
        hidden = np.min([H.head(lifted+look*s)[0] for s in np.linspace(.004, .12, 30)], axis=0) < 0
        score[[hidden[c].any() for c in corners], k] -= 9
    pick = np.argmax(score, axis=1)
    # Lone faces join their neighbours, so chart borders stay short.
    sharing = {}
    for f, c in enumerate(corners):
        for a, b in zip(c, np.roll(c, -1)):
            sharing.setdefault((min(a, b), max(a, b)), []).append(f)
    pairs = np.array([s for s in sharing.values() if len(s) == 2])
    for _ in range(4):
        votes = np.zeros((len(corners), 6))
        votes[np.arange(len(corners)), pick] = 1.1
        old = pick.copy()
        np.add.at(votes, (pairs[:, 0], old[pairs[:, 1]]), 1)
        np.add.at(votes, (pairs[:, 1], old[pairs[:, 0]]), 1)
        pick = np.where(score > -5, votes, -1).argmax(1)
    for f, c in enumerate(corners):
        if (lid_t[c] < .1).any():
            pick[f] = 0
    lower = np.array([JAW[c].mean() for c in corners]) > .5
    pick[wet] = np.where((middle[:, 2] < 0) & ~lower, 6, 7)[wet]
    pick[(pick == 3) & lower] = 8
    pick[(pick == 4) & ~lower & (np.array([opened[c, 1].mean() for c in corners]) < -.64)] = 9
    return corners, pick


corners, chart_of = head_charts()
flat, sizes = {}, {}
for index, (name, (density, u_axis, v_axis, _)) in enumerate(CHARTS.items()):
    used = sorted({i for f in np.flatnonzero(chart_of == index) for i in corners[f]})
    uv = opened[used] @ np.array([u_axis, v_axis], float).T*density
    low = uv.min(0)
    flat[name] = {i: p for i, p in zip(used, uv-low+6)}
    sizes[name] = np.ceil(uv.max(0)-low+12).astype(int)
ATLAS, shelf, x, y, tall = (1536, 1024), {}, 0, 0, 0
for name in sorted(sizes, key=lambda n: -sizes[n][1]):
    if x+sizes[name][0] > ATLAS[0]:
        x, y, tall = 0, y+tall, 0
    shelf[name] = np.array([x, y])
    x, tall = x+sizes[name][0], max(tall, sizes[name][1])
print('TSUKI_ATLAS', {n: tuple(int(v) for v in s) for n, s in sizes.items()}, 'height', y+tall)
if y+tall > ATLAS[1]:
    raise SystemExit('The head charts do not fit the atlas')
uv_layer = head.data.uv_layers.new(name='Coat atlas')
facts = np.column_stack([closed, smooth_normals, opened, head_shape, mouth_gap, lid_t, JAW])
polygons = []
# Paint each chart from the back to the front, so skin that is seen covers skin that is not.
for f in sorted(range(len(corners)), key=lambda f: opened[corners[f]].mean(0) @ (CHARTS[NAMES[chart_of[f]]][3] or (0, 0, 0))):
    poly, name = head.data.polygons[f], NAMES[chart_of[f]]
    spots = np.array([flat[name][i] for i in corners[f]])+shelf[name]
    for li, spot in zip(poly.loop_indices, spots):
        uv_layer.data[li].uv = spot/ATLAS
    polygons.append((spots, facts[corners[f]]))
WHISKERS = [(.062, .862), (.088, .874), (.118, .872), (.142, .862), (.078, .838), (.108, .846), (.138, .838)]


def silvering(p, lie):
    """How much silver lies over her brows, the front of the crown and the cheeks."""
    x, y, z = p.T
    out = np.abs(x)
    silver = (.28*H.gauss(out, z, .148, 1.142, .085, .028)+.18*H.gauss(x, z, 0, 1.235, .19, .034)
              +.40*H.gauss(out, z, .235, .940, .048, .086))*H.step(-.50, -.62, y)
    return np.clip(silver*(.85+.3*streaks(p, lie, .010, .022)), 0, .8)


def head_paint(facts):
    """Linear pigment for (n, 15) baked facts: markings, hair, then soft shading."""
    p, n, (gap, lid, jaw) = facts[:, :3], unit(facts[:, 3:6]), facts[:, 12:].T
    # How closely other skin crowds each spot, near by for creases and further off for hollows.
    sculpt, outward = facts[:, 6:9], unit(facts[:, 9:12])
    here = H.head(sculpt)[0]
    crease, shade = (1-np.clip((H.head(sculpt+outward*d)[0]-here)/d, 0, 1) for d in (.012, .035))
    x, y, z = p.T
    out = np.abs(x)
    front = H.step(-.60, -.70, y)
    lip, wet = H.step(.024, .010, gap)*H.step(-.67, -.73, y), H.step(.004, .0, gap)
    colour, lie = pigment(p, n)
    colour = blend(colour, SILVER, silvering(p, lie))
    # Darker down the middle of the forehead, around the eyes and about the nose.
    eye = np.linalg.norm((np.column_stack([out, y, z])-H.EYE-H.EYE_AXIS*.07)*[1, 1, 1.15], axis=1)
    mask = np.maximum.reduce([.75*H.gauss(x, z, 0, 1.080, .083, .084), .85*H.step(.118, .062, eye),
                              .60*H.gauss(x, z, 0, .941, .108, .055)])*front
    colour = blend(colour, INK, mask)
    # White-tipped hairs frost the flews and chin, and the lower lip is bare skin.
    frost = front*H.step(.925, .860, z)*H.step(.02, .09, out+.6*H.step(.80, .76, z))
    colour = blend(colour, SILVER, frost*H.step(-.3, 1.5, hairs(p, lie)+.8*drift(p, 60))*.42)
    colour = blend(colour, SKIN, .18*H.gauss(x, z, 0, .800, .075, .022)*front)
    colour = colour*(1+.13*hairs(p, lie))[:, None]
    colour = blend(colour, INK*.6, .8*np.exp(-(x/.0035)**2)*H.step(.815, .830, z)*H.step(.921, .906, z)*front)   # the cleft
    for wx, wz in WHISKERS:
        spot = np.hypot(out-wx, z-wz)
        colour = blend(colour, INK, .8*H.step(.0050, .0022, spot)*front)
    ease = 1-.8*H.gauss(out, z, .115, .985, .036, .036)     # the fold passes close under her eyes, so shade it lightly there
    # Her cheeks get half that shade. Her eyelids and brow keep all of it.
    side = H.step(.09, .16, out)*front*H.step(.80, .84, z)*H.step(1.0, .95, z)*H.step(1, 1.3, H.from_eye(np.column_stack([out, y, z])))
    ease = ease*(1-.5*side)
    colour = colour*((1-.55*ease*H.step(.25, .95, shade))*(1-.5*ease*H.step(.10, .60, crease)))[:, None]
    # The deep crease over her nose, and the soft shade it throws. It fades out down her cheeks.
    fold = H.tube(np.column_stack([np.abs(sculpt[:, 0]), sculpt[:, 1:]]), H.CREASE, np.zeros(len(H.CREASE)))
    fold = fold+.0025*streaks(p, lie, .005, .012)
    ends = ease*H.step(.84, .95, z)*(1-.6*H.step(.06, .0, out))*(1-.5*side)
    colour = blend(colour, INK*.7, ends*(.42*H.step(.013, .002, fold)+.38*H.step(.032, .006, fold)))
    # Dark edges to the flews and eyelids. A pink lower lip rims the open mouth as far as the first hairs of her chin.
    colour = blend(colour, C('#2c262c'), .88*lip*(1-jaw))
    ragged = .006*drift(p, 60)+.005*hairs(p, lie)
    rim = np.maximum(H.step(.031, .024, gap+ragged), H.step(.808, .816, z+ragged)*front)
    colour = blend(colour, C('#c98084'), .9*jaw*rim)
    colour = blend(colour, C('#1d191d'), .95*H.step(.085, .040, lid))
    deep = np.maximum(H.step(-.80, -.66, y), H.step(.100, .150, out))
    deep = deep+(H.step(-.72, -.60, y)-deep)*jaw
    inside = blend(np.broadcast_to(np.array(C('#c0606a')), p.shape), C('#2a1a20'), deep)
    return blend(colour, inside, wet)


where, covered = spread_facts(polygons, ATLAS)
wrapped = coat_texture('Tsuki head coat', covered, head_paint(where[covered].astype(float)))
mat_portrait=bpy.data.materials.new('Tsuki portrait coat')
mat_portrait.use_nodes=True
shader=mat_portrait.node_tree.nodes['Principled BSDF']
shader.inputs['Roughness'].default_value=.91
tex=mat_portrait.node_tree.nodes.new('ShaderNodeTexImage')
tex.image=wrapped
mat_portrait.node_tree.links.new(tex.outputs['Color'],shader.inputs['Base Color'])
head.data.materials.clear()
head.data.materials.append(mat_portrait)
facial=[head]


def join(name, parts):
    bpy.ops.object.select_all(action='DESELECT')
    for part in parts:
        part.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    if len(parts) > 1:
        bpy.ops.object.join()
    parts[0].name = name
    return parts[0]


# The tongue lies on the floor of the mouth. Her underbite shows a row of small
# lower teeth between two stubby canines; the flews hide the upper ones.
def tongue_color(p):
    x, y, z = np.asarray(p).T
    return blend(np.broadcast_to(np.array(C('#dc6f7a')), (len(x), 3)), C('#a34d5a'), np.maximum(np.exp(-(x/.010)**2)*.6, H.step(-.80, -.70, y)*.7))
mouth_parts=[ellipsoid('Tongue blade',(0,-.768,.806),(.092,.092,.016),tongue_color,28,14)]
for x,y,wide,tall in [(.099,-.814,.0090,.040),(.080,-.826,.0080,.033),(.062,-.835,.0080,.032),(.045,-.841,.0080,.030),(.028,-.844,.0080,.029),(.010,-.845,.0080,.029)]:
    for sign in [-1,1]:
        rows=[[(sign*x+r*wide*math.cos(j*math.tau/10),y+.8*r*wide*math.sin(j*math.tau/10),.806+tall*t) for j in range(10)]
              for t,r in [(0,1),(.5,.95),(.85,.65),(1,.25)]]
        mouth_parts.append(rings('Lower tooth',rows,lambda p:np.tile(C('#fff0d0'),(len(p),1))))
TONGUE=len(mouth_parts[0].data.vertices)
tongue=join('Tongue blade',mouth_parts)
facial.append(tongue)

# Carve both nares into one cambered nose leather. Its outline has a rounded
# top and narrow central column, two wing lobes and an undercut on each wing.
nose_rows=[]
for i in range(1,21):
    r=i/20
    row=[]
    for j in range(64):
        a=j*math.tau/64
        s,c=math.sin(a),math.cos(a)
        x=.080*r*c*(1+.20*s)
        z=.948+.052*r*s+.007*r*c*c-.005*r*max(s,0)*math.exp(-(x/.012)**2)
        wing=H.gauss(abs(x),z,.042,.951,.018,.015)
        slit=math.exp(-((z-.943-.21*(abs(x)-.040))/.006)**2-((abs(x)-.047)/.025)**2)
        y=-.920+.040*r*r+.024*wing+.016*slit+.005*math.exp(-(x/.005)**2)*smoothstep(.951,.904,z)
        row.append((x,y,z))
    nose_rows.append(row)
nose_rows.append([(x*.97,y+.040,.948+(z-.948)*.97) for x,y,z in nose_rows[-1]])
def leather(p):
    x,y,z=np.asarray(p).T
    hollow=np.exp(-((np.abs(x)-.042)/.019)**2-((z-.950)/.015)**2)
    pebble=.5+.5*np.sin(900*x+1.6*np.sin(630*z))*np.cos(850*z+1.4*np.sin(610*x))
    base=blend(np.broadcast_to(np.array(C('#46464d')),(len(x),3)),C('#64636b'),.20+.35*pebble)
    return blend(base,C('#0b090c'),np.minimum(1,hollow*1.7))
nose=rings('Nose wings and recessed nares',nose_rows,leather,vcol_material('Tsuki nose leather',.54))
facial.append(nose)

# The globes. The game paints iris, pupil and glint from the surface direction.
def iris_color(p):
    q=(np.asarray(p)*[1,1,1]); q[:,0]=np.abs(q[:,0])
    out=np.degrees(np.arccos(np.clip((q-H.EYE)@H.EYE_AXIS/H.EYE_R,-1,1)))
    colour=blend(np.tile(C('#17110f'),(len(q),1)),C('#8a5a2c'),H.step(20,25,out))
    return blend(colour,C('#e8dfd2'),H.step(38,42,out))
globes=[]
for side in (1,-1):
    rows=[]
    for k in range(1,17):
        out=math.radians(80)*k/16
        rows.append([tuple((H.EYE+H.EYE_R*(math.cos(out)*H.EYE_AXIS+math.sin(out)*(math.cos(a)*H.E1+math.sin(a)*H.E2)))*[side,1,1])
                     for a in (j*math.tau/40 for j in range(40))])
    globes.append(rings('Amber cornea',rows,iris_color,MAT_EYE))
facial.append(join('Amber cornea',globes))

# Rolled pinnae. A front bowl turns into the back of the ear around its rim.
# The two ears lean at slightly different angles in both supplied photographs.
ears=[]
for side,suffix in [(1,'L'),(-1,'R')]:
    tilt=.042 if side>0 else .047
    def ear_point(r,a,offset):
        s,c=math.sin(a),math.cos(a)
        t=r*s
        # Draw the upper rim and its inner folds toward the same rounded tip.
        tip = smoothstep(.22, 1.0, t)
        x=side*(.174+tilt*(t+.7))+r*.106*c*(1+.04*s)*(1-.12*tip)
        z=1.240+r*(.196 if s>0 else .196-.036*smoothstep(0,.7,c))*s+side*.005+.006*tip
        y=-.534+.063*t+side*.32*(x-side*.174)+offset
        return (x,y,z)
    layers=[(.012,.026),(.18,.029),(.33,.023),(.47,.010),(.59,-.007),
            (.69,-.028),(.79,-.043),(.88,-.052),(.96,-.049),(1,-.034),
            (1.005,-.016),(.97,.001),(.87,.018),(.65,.035),(.32,.047),(.025,.051)]
    rows=[]
    for k,(r,offset) in enumerate(layers):
        row=[]
        for j in range(48):
            a=math.tau*j/48
            # Inner crus curves up from the central base; a shallower outer fold
            # branches across the lower half of the cup. The rim rounds off into the outer foot.
            x,y,z=ear_point(r,a,offset*(1-.6*smoothstep(-.05,-.55,r*math.sin(a))*max(0,math.cos(a))))
            dy=.022*H.gauss(side*x,z,.156,1.190,.034,.054)+.015*H.gauss(side*x,z,.213,1.209,.026,.049)
            if k<=8:y-=dy
            row.append((x,y,z))
        rows.append(row)
    ear=rings('Pinna '+suffix,rows,None)
    bowl=np.array([r if k<9 else 2. for k,(r,_) in enumerate(layers) for j in range(48)])
    # An ear takes the shading of the head where it grows out of it.
    # Its root flares into the skin, and behind the bowl the outer foot sinks under it.
    spots,own=(np.array([getattr(v,what) for v in ear.data.vertices]) for what in ('co','normal'))
    skin,above=unit(H.gradient(spots)),H.head(spots)[0]
    behind=H.step(.6,.96,bowl)
    spots+=on_skin(own,skin)*(.022*np.clip(1-above/.055,0,1)**2)[:,None]
    spots[:48]=spots[48:96].mean(0)   # close the middle of the bowl
    spots-=skin*(behind*H.step(1.17,1.09,spots[:,2])*H.step(.18,.22,np.abs(spots[:,0]))*np.maximum(H.head(spots)[0]+.016,0))[:,None]
    ear.data.vertices.foreach_set('co',spots.ravel())
    ear.data.normals_split_custom_set_from_vertices(unit(blend(own,skin,(.95-.5*(bowl>1.5))*H.step(.035,.004,above))).tolist())
    ears.append((ear,bowl))
    facial.append(ear)


# ---------------------------------------------------------------- body texture
# Body and ears share one atlas. The browser multiplies it by the vertex colour,
# which darkens the skin beside the harness and marks where no hair grows.
SKINS=[(dog,[-1.]*len(dog.data.vertices))]+ears
BODY_ATLAS=(1536,1024)
bpy.ops.object.select_all(action='DESELECT')
for obj,_ in SKINS:
    for layer in list(obj.data.uv_layers):obj.data.uv_layers.remove(layer)
    obj.data.uv_layers.new(name='Coat atlas')
    obj.select_set(True)
bpy.context.view_layer.objects.active=dog
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(66),island_margin=.003,area_weight=0.,correct_aspect=False)
bpy.ops.object.mode_set(mode='OBJECT')
polygons=[]
for obj,bowl in SKINS:
    mesh=obj.data
    facts=np.array([(*v.co,*v.normal,b) for v,b in zip(mesh.vertices,bowl)])
    for poly in mesh.polygons:
        spots=np.array([mesh.uv_layers[0].data[i].uv for i in poly.loop_indices])*BODY_ATLAS
        polygons.append((spots,facts[list(poly.vertices)]))


def body_paint(facts):
    """Linear pigment for (n, 7) baked facts; the last is the radius inside an ear's bowl, 2 behind it, -1 elsewhere."""
    p, n, bowl = facts[:, :3], unit(facts[:, 3:6]), facts[:, 6]
    x, y, z = p.T
    colour, lie = pigment(p, n)
    colour = blend(colour, WHITE, chest_white(p)*(bowl < 0))
    # Dark hollows between the toes, and dark nails.
    for px, py in ((.19, -.323), (.205, .321)):
        near = np.exp(-((y-py+.095)/.045)**2)*H.step(.095, .065, z)
        colour = blend(colour, INK*.6, .85*near*np.exp(-((np.abs(np.abs(x)-px)-.0205)/.0045)**2))
        for toe in (-1, 0, 1):
            nail = np.linalg.norm((np.column_stack([np.abs(x)-px-toe*.041, y-py+.118-abs(toe)*.012, z-.030]))/[.012, .020, .012], axis=1)
            colour = blend(colour, C('#221f24'), H.step(1.15, .85, nail))
    # Ears: dark hair behind and around the rim, thin silver hair over pink-grey skin inside.
    # At the root they take the colour of the head.
    ear = bowl >= 0
    root, tip = np.zeros(len(p)), np.zeros(len(p))
    above = H.head(p[ear])[0]
    root[ear], tip[ear] = H.step(.050, .008, above), np.maximum(H.step(-.005, .12, above), .6*(bowl[ear] > 1.5))
    colour = blend(colour, INK, .65*tip)
    colour[ear] = blend(colour[ear], SILVER, H.step(.03, 0, above)*silvering(p[ear], lie[ear]))
    inside = blend(blend(np.broadcast_to(np.array(C('#bd9391')), p.shape), C('#8d7479'), H.step(1.29, 1.16, z)), SILVER, .35*H.step(.0, .9, hairs(p, lie)))
    colour = blend(colour, inside, .9*H.step(1.0, .55, bowl)*ear*(1-root))
    return colour*(1+.15*hairs(p, lie))[:, None]


where, covered = spread_facts(polygons, BODY_ATLAS)
print('TSUKI_ATLAS body filled', round(covered.mean(), 2))
fur_mat=MAT_BODY.copy()
fur_mat.name='Tsuki short coat'
nodes,links=fur_mat.node_tree.nodes,fur_mat.node_tree.links
tex=nodes.new('ShaderNodeTexImage')
tex.image=coat_texture('Tsuki body coat',covered,body_paint(where[covered].astype(float)))
multiply=nodes.new('ShaderNodeMix')
multiply.data_type,multiply.blend_type='RGBA','MULTIPLY'
multiply.inputs[0].default_value=1
links.new(next(n for n in nodes if n.type=='VERTEX_COLOR').outputs['Color'],next(i for i in multiply.inputs if i.identifier=='A_Color'))
links.new(tex.outputs['Color'],next(i for i in multiply.inputs if i.identifier=='B_Color'))
links.new(next(o for o in multiply.outputs if o.identifier=='Result_Color'),nodes['Principled BSDF'].inputs['Base Color'])
for obj,_ in SKINS:
    obj.data.materials.clear()
    obj.data.materials.append(fur_mat)

# Her harness: straps follow the skin with a padded middle, and their edges carry a lighter binding.
cloth_parts=[]
def pad(j,n,edge=.007,rise=.011):
    return edge+rise*math.sin(math.pi*j/(n-1))
def strap(name,rows):
    n=len(rows[0])
    faces=[(i*n+j,i*n+j+1,(i+1)*n+j+1,(i+1)*n+j) for i in range(len(rows)-1) for j in range(n-1)]
    tones=np.array([C('#8a2430') if j in (0,n-1) else C('#ee9a86') if j in (1,n-2) else C('#c9323c') for j in range(n)]*len(rows))
    obj=mesh_object(name,[p for row in rows for p in row],faces,lambda p:tones)
    cloth_parts.append(obj)
from mathutils.bvhtree import BVHTree
skin_surface=BVHTree.FromObject(dog,bpy.context.evaluated_depsgraph_get())
def girth(y,a,lift):
    zc,rx,rz=curve_at(barrel,y)
    center=Vector((0,y,zc))
    radial=Vector((rx*math.sin(a),0,rz*math.cos(a))).normalized()
    hit,_,_,_=skin_surface.ray_cast(center,radial,1)
    if hit is None:
        return ((rx+lift)*math.sin(a),y,zc+(rz+lift)*math.cos(a))
    return tuple(hit+radial*lift)

# One bound strap a side runs from the breastbone, around the white flash and
# over the shoulder to the dorsal saddle, turning flat with the skin all the way.
def nearest(point):
    hit,normal,_,_=skin_surface.find_nearest(point)
    return hit,normal
path=H.spline([(.004,-.50,.468),(.072,-.50,.555),(.138,-.48,.665),(.196,-.42,.765),(.200,-.335,.85),(.150,-.235,.905),(.078,-.165,.935)],49)
for side in [-1,1]:
    middle=[nearest(Vector((side*x,y,z))) for x,y,z in path]
    for _ in range(14):   # iron out bumps in the skin
        middle=middle[:1]+[nearest((a[0]+b[0])/2) for a,b in zip(middle,middle[2:])]+middle[-1:]
    rows=[]
    for i,(at,normal) in enumerate(middle):
        run=middle[min(i+1,48)][0]-middle[max(i-1,0)][0]
        across=run.cross(normal).normalized()*(.027+.006*math.sin(math.pi*i/48))
        under=1-smoothstep(33,40,i)   # the end is sewn in under the saddle
        rows.append([(lambda hit,n:hit+n*under*pad(j,9,.007+.007*smoothstep(20,6,i)))(*nearest(at+across*(j/4-1))) for j in range(9)])
    rows=np.array(rows)
    for _ in range(10):   # webbing bridges the hollows of the shoulder
        rows[1:-1]=rows[1:-1]*.5+(rows[:-2]+rows[2:])*.25
    strap('Y harness chest webbing',rows.tolist())
# The moon pin sits where they cross. Record its seat for the game.
seat,facing,_,_=skin_surface.ray_cast(Vector((0,-1.3,.462)),Vector((0,1,0)),1.7)
seat=seat+facing*.026
rows=[]
for i in range(65):
    a=i*math.tau/64
    rows.append([girth(.064+(j/8-.5)*.069,a,pad(j,9)) for j in range(9)])
strap('Rib strap',rows)
rows=[]
for i in range(37):
    t=i/36
    y=-.262+.371*t
    span=.39+.24*(.5+.5*math.cos(t*math.tau))
    flat=.25+.75*smoothstep(0,.2,t) if i else -.4   # its front edge lies close to her neck and is sewn down
    rows.append([girth(y,span*(j/12-1),flat*pad(j,25,.010,.012)) for j in range(25)])
strap('Saddle with bound edges',rows)
# The leash ring lies on the saddle under a sewn tab.
RING=[Vector(girth(y,0,.022)) for y in (.045,.055,.065)]
rows=[[girth(-.018+.052*i/8,.20*(j/8-.5),.020+.018*math.sin(math.pi*i/8)) for j in range(9)] for i in range(9)]
strap('Leash tab',rows)
harness=join('Rib strap',cloth_parts)
webbing=BVHTree.FromObject(harness,bpy.context.evaluated_depsgraph_get())
def beside_harness(points):
    gap=np.array([webbing.find_nearest(Vector(p))[3] for p in points])
    return (.45+.55*H.step(.006,.040,gap))[:,None]*np.ones(3)
set_colors(dog,beside_harness)
for ear,_ in ears:set_colors(ear,np.ones_like)

# ================================================================ skeleton
# Joint centres sit inside the sculpt: the point of the shoulder in front of
# the brisket, the elbow tucked under it, a short forearm to the carpus; on the
# hind leg the hip socket, the forward stifle and the high, set-back hock.
from mathutils import Matrix

GROUND = min(v.co.z for v in dog.data.vertices)    # lowest sole in the sculpt


def mirror(point, side):
    return Vector((point[0]*side, point[1], point[2]))


FORE = {'withers': Vector((.125, -.17, .80)), 'shoulder': Vector((.19, -.33, .545)),
        'elbow': Vector((.205, -.245, .36)), 'wrist': Vector((.19, -.285, .15)),
        'knuckle': Vector((.19, -.345, .065)), 'toe': Vector((.19, -.445, .035))}
HIND = {'hip': Vector((.195, .37, .575)), 'stifle': Vector((.21, .255, .39)),
        'hock': Vector((.21, .385, .15)), 'knuckle': Vector((.205, .30, .065)),
        'toe': Vector((.205, .20, .035))}
FORE_CHAIN = ('upperarm', 'forearm', 'forepaw', 'foretoes')
HIND_CHAIN = ('thigh', 'shin', 'hindfoot', 'hindtoes')


def ear_seam(points):
    return np.abs(H.head(points)[0]) < .012


def ear_axis(suffix):
    """The middle of the seam where a pinna grows out of the skull, and its tip."""
    points = np.array([v.co for v in bpy.data.objects['Pinna '+suffix].data.vertices])
    return Vector(points[ear_seam(points)].mean(0)), Vector(points[points[:, 2].argmax()])


SKELETON = [('root', (0, 0, 0), (0, -.25, 0), None),
            ('body', (0, .06, .62), (0, -.12, .62), 'root'),
            ('pelvis', (0, .30, .64), (0, .50, .66), 'body'),
            ('chest', (0, .06, .62), (0, -.30, .70), 'body'),
            ('neck', (0, -.30, .70), (0, -.46, .87), 'chest'),
            ('head', (0, -.46, .87), (0, -.66, 1.0), 'neck'),
            ('jaw', (0, -.60, .80), (0, -.86, .75), 'head'),
            ('tail', (0, .50, .69), (.03, .61, .75), 'pelvis')]
for side, s in ((1, 'L'), (-1, 'R')):
    base, tip = ear_axis(s)
    SKELETON += [('ear.'+s, base, base.lerp(tip, .45), 'head'),
                 ('eartip.'+s, base.lerp(tip, .45), tip, 'ear.'+s),
                 ('jowl.'+s, mirror((.16, -.66, .90), side), mirror((.20, -.79, .80), side), 'head'),
                 ('scapula.'+s, mirror(FORE['withers'], side), mirror(FORE['shoulder'], side), 'chest')]
    joints, parent = [FORE[j] for j in ('shoulder', 'elbow', 'wrist', 'knuckle', 'toe')], 'scapula.'+s
    for name, a, b in zip(FORE_CHAIN, joints, joints[1:]):
        SKELETON.append((name+'.'+s, mirror(a, side), mirror(b, side), parent))
        parent = name+'.'+s
    joints, parent = [HIND[j] for j in ('hip', 'stifle', 'hock', 'knuckle', 'toe')], 'pelvis'
    for name, a, b in zip(HIND_CHAIN, joints, joints[1:]):
        SKELETON.append((name+'.'+s, mirror(a, side), mirror(b, side), parent))
        parent = name+'.'+s

arm = bpy.data.objects.new("TsukiArmature", bpy.data.armatures.new("TsukiRig"))
bpy.context.collection.objects.link(arm)
bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode='EDIT')
for name, head_at, tail_at, parent in SKELETON:
    edit = arm.data.edit_bones.new(name)
    edit.head, edit.tail = head_at, tail_at
    edit.use_deform = name != 'root'
    if parent:
        edit.parent = arm.data.edit_bones[parent]
bpy.ops.object.mode_set(mode='OBJECT')
# Lower the whole character so planted soles rest on the ground plane.
arm.location.z = -GROUND
REST = {b.name: b.matrix_local.copy() for b in arm.data.bones}
PARENT = {b.name: b.parent.name if b.parent else None for b in arm.data.bones}
CHILDREN = {name: [c for c, p in PARENT.items() if p == name] for name in PARENT}
HEADS = {n: m.to_translation() for n, m in REST.items()}
TAILS = {b.name: b.tail_local.copy() for b in arm.data.bones}
LENGTH = {n: (TAILS[n]-HEADS[n]).length for n in REST}


# ================================================================ skinning
def write_weights(obj, table):
    """Keep each vertex's four strongest influences, normalised."""
    obj.vertex_groups.clear()
    groups = {}
    for index, weights in enumerate(table):
        best = sorted(((w, b) for b, w in weights.items() if w > 1e-3), reverse=True)[:4]
        total = sum(w for w, _ in best)
        for w, bone in best:
            if bone not in groups:
                groups[bone] = obj.vertex_groups.new(name=bone)
            groups[bone].add([index], w/total, 'REPLACE')


def relax_weights(mesh, table, passes):
    """Diffuse weights over the surface so joints bend without creases."""
    bones = sorted({b for weights in table for b in weights})
    grid = np.array([[weights.get(b, 0.) for b in bones] for weights in table])
    edges = np.array([e.vertices[:] for e in mesh.edges])
    degree = np.maximum(np.bincount(edges.ravel(), minlength=len(table)), 1)[:, None]
    for _ in range(passes):
        around = np.zeros_like(grid)
        np.add.at(around, edges[:, 0], grid[edges[:, 1]])
        np.add.at(around, edges[:, 1], grid[edges[:, 0]])
        grid = .5*grid + .5*around/degree
    return [{b: grid[i, k] for k, b in enumerate(bones) if grid[i, k] > 1e-3} for i in range(len(table))]


TAIL_ROOT = Vector((.022, .540, .722))


def skin_weights(co):
    x, y, z = co
    s = 'L' if x >= 0 else 'R'
    out = abs(x)
    # Along the back: chest, the middle of the barrel, pelvis; the nape follows the neck and skull.
    chest = 1 - smoothstep(-.22, .02, y)
    pelvis = smoothstep(.10, .34, y)
    skull = smoothstep(-.44, -.55, y)*smoothstep(.60, .78, z)
    neck = smoothstep(-.25, -.40, y)*smoothstep(.50, .70, z)*(1-skull)
    trunk = 1 - skull - neck
    weights = {'chest': chest*trunk, 'body': max(0., 1-chest-pelvis)*trunk, 'pelvis': pelvis*trunk,
               'neck': neck, 'head': skull}
    # The skin over each shoulder blade rolls with it; the screw tail is its own piece.
    blade = smoothstep(.06, .16, out)*math.exp(-((y+.25)/.12)**2-((z-.66)/.11)**2)*.55
    tail = smoothstep(.095, .05, (co-TAIL_ROOT).length)
    weights = {b: w*(1-blade)*(1-tail) for b, w in weights.items()}
    weights['scapula.'+s] = blade*(1-tail)
    weights['tail'] = tail
    if y < 0:
        J, names = FORE, ('foretoes', 'forepaw', 'forearm', 'upperarm', 'scapula')
        share = smoothstep(.05, .12, out)*(1-smoothstep(.40, .62, z))*smoothstep(-.02, -.12, y)
        low = smoothstep(J['wrist'].z-.035, J['wrist'].z+.035, z)
        mid = smoothstep(J['elbow'].z-.05, J['elbow'].z+.06, z)
        top = smoothstep(J['shoulder'].z-.05, J['shoulder'].z+.10, z)
    else:
        J, names = HIND, ('hindtoes', 'hindfoot', 'shin', 'thigh', 'pelvis')
        share = smoothstep(.05, .12, out)*(1-smoothstep(.50, .74, z))*smoothstep(.04, .14, y)
        low = smoothstep(J['hock'].z-.035, J['hock'].z+.04, z)
        mid = smoothstep(J['stifle'].z-.06, J['stifle'].z+.06, z)
        top = smoothstep(J['hip'].z-.02, J['hip'].z+.14, z)
    # The whole pad, heel included, stays with the toes so it can lie flat while the pastern turns.
    toes = (1-low)*max(smoothstep(J['knuckle'].y+.01, J['knuckle'].y-.035, y), smoothstep(.10, .07, z))
    leg = (toes, 1-low-toes, low*(1-mid), mid*(1-top), mid*top)
    weights = {b: w*(1-share) for b, w in weights.items()}
    for name, w in zip(names, leg):
        bone = name if name == 'pelvis' else name+'.'+s
        weights[bone] = weights.get(bone, 0.) + w*share
    return weights


# The webbing stays on her shoulders when her neck bends, and so does the skin under it.
skin_table = [skin_weights(v.co) for v in dog.data.vertices]
for v, weights in zip(dog.data.vertices, skin_table):
    held = .6*smoothstep(.07, .03, webbing.find_nearest(v.co)[3])*weights['neck']
    weights['neck'] -= held
    weights['chest'] += held
skin_table = relax_weights(dog.data, skin_table, 4)
write_weights(dog, skin_table)

# The head skin carries the jaw from the mouth opening back to the throat, the
# flews on their own bones, and a little of the neck inside the collar.
# An ear and the skin around it share this much of the ear's pull where they meet, so neither tears away.
SEAM = .15
for part in facial:
    points = [v.co for v in part.data.vertices]
    if part is head:
        table = []
        spots = np.array([v.co for ear, _ in ears for v in ear.data.vertices])
        spots = spots[ear_seam(spots)]
        for p, jaw in zip(points, JAW):
            side = 'L' if p.x >= 0 else 'R'
            flew = .8*(1-jaw)*smoothstep(.94, .85, p.z)*smoothstep(.03, .12, abs(p.x))*smoothstep(-.62, -.72, p.y)
            neck = (1-jaw)*smoothstep(-.46, -.34, p.y)*smoothstep(.95, .78, p.z)*.8
            ear = SEAM*smoothstep(.09, 0, np.linalg.norm(spots-p, axis=1).min())
            table.append({'jaw': jaw, 'jowl.'+side: flew, 'neck': neck, 'ear.'+side: ear, 'head': max(0., 1-jaw-flew-neck-ear)})
    elif part is tongue:
        table = [{'jaw': 1.} for _ in points]
    elif part.name.startswith('Pinna'):
        side = part.name[-1]
        base, tip = HEADS['ear.'+side].z, TAILS['eartip.'+side].z
        table = []
        for p, above in zip(points, H.head(np.array(points))[0]):
            upper, pull = smoothstep(.30, .65, (p.z-base)/(tip-base)), SEAM+(1-SEAM)*smoothstep(0, .08, above)
            table.append({'eartip.'+side: upper*pull, 'ear.'+side: (1-upper)*pull, 'head': 1-pull})
    else:
        table = [{'head': 1.} for _ in points]
    write_weights(part, table)

# The harness takes the blended weights of the skin under each vertex.
skin_points = [v.co.copy() for v in dog.data.vertices]
skin_faces = [p.vertices[:] for p in dog.data.polygons]
skin_tree = BVHTree.FromPolygons(skin_points, skin_faces)
table = []
for v in harness.data.vertices:
    hit, _, face, _ = skin_tree.find_nearest(v.co)
    mixed = {}
    for corner in skin_faces[face]:
        share = 1/max(.002, (skin_points[corner]-hit).length)**2
        for bone, w in skin_table[corner].items():
            mixed[bone] = mixed.get(bone, 0.) + share*w
    table.append(mixed)
write_weights(harness, relax_weights(harness.data, table, 14))

for part in [dog, harness] + facial:
    part.parent = arm
    part.modifiers.new("Armature", 'ARMATURE').object = arm


# ================================================================ facial controls
def add_shape(obj, name, points):
    if not obj.data.shape_keys:
        obj.shape_key_add(name='Basis')
    key = obj.shape_key_add(name=name, from_mix=False)
    key.value = 0.
    key.data.foreach_set('co', np.asarray(points, np.float32).ravel())


REACH = np.abs(closed[:, 0])
SIDE = np.where(closed[:, 0] >= 0, 1., -1.)
FREE = H.step(.10, .80, lid_t)      # skin that is not tied to the globe


def lift(centre, radius, by):
    """A soft, mirrored push of the skin around one point; exactly zero outside it."""
    d = np.linalg.norm(np.column_stack([REACH, closed[:, 1:]])-centre, axis=1)/radius
    return (np.clip(1-d*d, 0, 1)**2*FREE)[:, None]*np.column_stack([SIDE*by[0], np.full(len(closed), by[1]), np.full(len(closed), by[2])])


def lids(sides=(1, -1), start=None, **pose):
    """Move the lid rings to another opening."""
    out = np.zeros_like(closed)
    for side in sides:
        rest, target = H.lid_rings(**(start or {})), H.lid_rings(**pose)
        out[LIDS[side]:LIDS[side]+N_LID] = ((target-rest)*[side, 1, 1]).reshape(-1, 3)
    return out


def corners_of_mouth(out, back, up, follow=1.):
    """Pull the corners of the lips; `follow` is how much of it the front of the lower lip takes."""
    x, y, z = REACH, closed[:, 1], closed[:, 2]
    lips = FREE*H.step(.990, .82, z)*H.step(.030, .145, x)*H.step(-.58, -.70, y)
    lips = lips*(1-(1-follow)*JAW*H.step(-.66, -.74, y))
    return lips[:, None]*np.column_stack([SIDE*out, np.full(len(x), back), np.full(len(x), up)])


one = lambda side: (SIDE == side)[:, None]
cheek = lift((.226, -.690, .912), .12, (.020, -.004, .018))
grin = corners_of_mouth(.024, .018, .056, .35)+cheek
brow = lift((.160, -.770, 1.102), .095, (0, -.012, .024))
squeeze = lift((.201, -.750, .940), .095, (.004, -.010, .020))
SHAPES = {'Attentive': lids(wide=1)+.45*brow,
          'Squint': lids(smile=1)+squeeze,
          'Beam': lids(shut=1, smile=1)-lids(shut=1)+squeeze,   # turns shut lids into smiling ones
          'Worry': lids(worry=1)+lift((.074, -.790, 1.106), .095, (-.006, -.012, .034))+lift((.243, -.715, 1.092), .10, (0, 0, -.018)),
          'JowlLift': grin, 'Smirk': (corners_of_mouth(.024, .016, .045)+lift((.189, -.725, .780), .105, (.016, .006, .072))+1.5*cheek)*one(-1)+corners_of_mouth(.012, .008, .040)*one(1),
          'MouthDown': corners_of_mouth(-.004, -.004, -.020),
          'Pant': (H.turn_x(closed, math.radians(20))-closed)*JAW[:, None]}
for name, side in (('L', 1), ('R', -1)):
    half, shut = lids([side], shut=.5), lids([side], shut=1)
    SHAPES['Blink_'+name] = shut
    # A lid slides over a ball, not along a chord: this bulge peaks half way.
    SHAPES['BlinkArc_'+name] = half-.5*shut
    SHAPES['BrowUp_'+name] = brow*one(side)
for name, offset in SHAPES.items():
    add_shape(head, name, closed+offset)

lick = np.array([v.co for v in tongue.data.vertices])
tooth = np.arange(len(lick)) >= TONGUE
s = np.clip((-.676-lick[:, 1])/.184, 0, 1)


def loll(reach, rise, droop, degrees):
    """Slide the tongue out over the lower lip, then turn it and the teeth down with the jaw."""
    out = np.column_stack([lick[:, 0]*(1-.20*H.step(.25, .6, s)), -.676-s*reach, lick[:, 2]+rise*H.step(.2, .7, s)-droop*H.step(.74, 1.05, s)])
    return H.turn_x(np.where(tooth[:, None], lick, out), math.radians(degrees))


pant = loll(.262, .044, .120, 20)
add_shape(tongue, 'Pant', pant)
# Half way out she lifts it over the lip, or it would slide straight through her chin.
add_shape(tongue, 'PantArc', lick+loll(.226, .036, .014, 10)-.5*(lick+pant))


# ================================================================ pose solver
def turn(pitch=0., roll=0., yaw=0.):
    """Degrees in Tsuki's frame: pitch lifts the nose, roll lifts her left side, yaw turns her nose left."""
    return (Matrix.Rotation(math.radians(yaw), 4, 'Z') @ Matrix.Rotation(math.radians(-pitch), 4, 'X')
            @ Matrix.Rotation(math.radians(-roll), 4, 'Y'))


def tilt(degrees):
    return Matrix.Rotation(math.radians(degrees), 3, 'X')


class Rig:
    """Armature-space pose matrices for every bone."""

    def __init__(self):
        self.M, self.local = {}, {}

    def carry(self, name):
        parent = PARENT[name]
        return Matrix.Identity(4) if parent is None else self.M[parent] @ REST[parent].inverted()

    def rotate(self, name, rotation=None, offset=(0, 0, 0)):
        pivot = HEADS[name]
        self.local[name] = (Matrix.Translation(pivot+Vector(offset)) @ (rotation or Matrix.Identity(4))
                            @ Matrix.Translation(-pivot))
        self.M[name] = self.carry(name) @ self.local[name] @ REST[name]

    def wobble(self, name, rotation):
        """Turn a bone about its own axes, then carry its children along."""
        self.M[name] = self.M[name] @ rotation
        for child in CHILDREN[name]:
            if self.local.get(child) is not None:
                self.M[child] = self.carry(child) @ self.local[child] @ REST[child]

    def aim(self, name, head_at, tail_at):
        turn_to = (TAILS[name]-HEADS[name]).rotation_difference(tail_at-head_at)
        self.M[name] = Matrix.Translation(head_at) @ (turn_to @ REST[name].to_quaternion()).to_matrix().to_4x4()
        self.local[name] = None

    def at(self, name, point):
        return self.carry(name) @ Vector(point)

    def tip(self, name):
        return self.M[name] @ Vector((0, LENGTH[name], 0))

    def basis(self, name):
        parent = PARENT[name]
        if parent is None:
            return REST[name].inverted() @ self.M[name]
        return REST[name].inverted() @ REST[parent] @ self.M[parent].inverted() @ self.M[name]


def bend_point(top, target, upper, lower, pole):
    """Two-bone reach: the joint between them, the reachable end, and how stretched the limb is."""
    span = target-top
    reach = min(max(span.length, abs(upper-lower)+1e-4), (upper+lower)*.9995)
    axis = span.normalized()
    along = (upper*upper-lower*lower+reach*reach)/(2*reach)
    across = math.sqrt(max(0., upper*upper-along*along))
    bend = (pole-axis*axis.dot(pole)).normalized()
    return top+axis*along+bend*across, top+axis*reach, span.length/(upper+lower)


def leg_rest(front, side):
    J = FORE if front else HIND
    top, joint, mid = (J[k] for k in (('shoulder', 'elbow', 'wrist') if front else ('hip', 'stifle', 'hock')))
    top, joint, mid = (mirror(p, side) for p in (top, joint, mid))
    axis = (mid-top).normalized()
    pole = joint-top
    return (pole-axis*axis.dot(pole)).normalized()


POLES = {(front, s): leg_rest(front, side) for front in (True, False) for s, side in (('L', 1), ('R', -1))}


def place_leg(rig, P, front, s, stretch):
    side = 1 if s == 'L' else -1
    J = FORE if front else HIND
    key = ('fore.' if front else 'hind.')+s
    upper, lower, foot, toes = (n+'.'+s for n in (FORE_CHAIN if front else HIND_CHAIN))
    knuckle0, toe0 = mirror(J['knuckle'], side), mirror(J['toe'], side)
    mid0 = mirror(J['wrist' if front else 'hock'], side)
    knuckle = knuckle0 + Vector((side*P.get(key+'.dx', 0.), P.get(key+'.dy', 0.), P.get(key+'.dz', 0.)))
    mid = knuckle + tilt(P.get(key+'.flex', 0.)) @ (mid0-knuckle0)
    top = rig.tip('scapula.'+s) if front else rig.at(upper, HEADS[upper])
    pole = rig.carry(upper).to_3x3() @ POLES[(front, s)]
    joint, reached, ratio = bend_point(top, mid, LENGTH[upper], LENGTH[lower], pole)
    stretch[key] = max(stretch.get(key, 0.), ratio)
    knuckle += reached-mid
    rig.aim(upper, top, joint)
    rig.aim(lower, joint, reached)
    rig.aim(foot, reached, knuckle)
    rig.aim(toes, knuckle, knuckle + tilt(P.get(key+'.toe', 0.)) @ (toe0-knuckle0))


def pose_rig(P, stretch=None):
    g = lambda k: P.get(k, 0.)
    rig = Rig()
    rig.rotate('root')
    rig.rotate('body', turn(g('body.pitch'), g('body.roll'), g('body.yaw')), (g('body.x'), g('body.y'), g('body.z')))
    for part in ('pelvis', 'chest', 'neck', 'head', 'tail'):
        rig.rotate(part, turn(g(part+'.pitch'), g(part+'.roll'), g(part+'.yaw')))
    rig.rotate('jaw', turn(-g('jaw.open')))
    for s in 'LR':
        for part in ('ear', 'eartip', 'jowl'):
            k = part+'.'+s
            rig.rotate(k, turn(g(k+'.pitch'), g(k+'.roll'), g(k+'.yaw')))
        rig.rotate('scapula.'+s, turn(g('scapula.'+s+'.swing')), (0, 0, g('scapula.'+s+'.lift')))
        for front in (True, False):
            place_leg(rig, P, front, s, stretch if stretch is not None else {})
    return rig


# ================================================================ secondary motion
# Ears, jowls, tail and jaw ride on damped springs driven by how their roots
# accelerate. Gait clips are simulated at the speed the game usually plays them.
SPRINGS = [  # bone, frequency (Hz), damping ratio, inertia gain, gravity gain, soft limits (degrees, fore-aft and sideways)
    # Bat ears are firm cartilage with lively, expressive tremor on footfalls and head bobs.
    ('ear.L', 5.8, .33, .46, .05, (10, 5)), ('ear.R', 5.6, .33, .46, .05, (10, 5)),
    ('eartip.L', 6.8, .24, .88, .08, (16, 7)), ('eartip.R', 6.6, .24, .88, .08, (16, 7)),
    ('jowl.L', 3.9, .24, 1.65, .52, (20, 12)), ('jowl.R', 3.7, .24, 1.65, .52, (20, 12)),
    ('tail', 4.8, .25, 1.05, .22, (24, 24)), ('jaw', 5.6, .38, .55, .28, (9, 1.5)),
]
GRAVITY = Vector((0, 0, -32.))


def add_secondary(rigs, loop, pace):
    count = len(rigs)
    dt = 1/24/pace
    swings = {}
    for bone, hz, damping, gain, weight, limit in SPRINGS:
        omega = math.tau*hz
        length = LENGTH[bone]
        tips = [r.tip(bone) for r in rigs]
        frames = [r.M[bone].to_3x3() for r in rigs]
        rest_frame = REST[bone].to_3x3()

        def push(f):
            if loop:
                accel = (tips[(f+1) % count]+tips[(f-1) % count]-2*tips[f])/dt**2
            else:
                a, b = max(f-1, 0), min(f+1, count-1)
                accel = (tips[b]+tips[a]-2*tips[f])/dt**2 if 0 < f < count-1 else Vector()
            inv = frames[f].transposed()
            felt = inv @ (GRAVITY*weight - accel*gain) - rest_frame.transposed() @ (GRAVITY*weight)
            # Tip movement for a positive turn about local X is +Z, about local Z it is -X.
            return Vector((felt.z, -felt.x))/length

        forces = [push(f) for f in range(count)]
        angle, speed = Vector((0, 0)), Vector((0, 0))
        steps = 8
        history = []
        for lap in range(5 if loop else 1):
            history = []
            for f in range(count):
                history.append(angle.copy())
                if not loop and f == count-1:
                    break
                for k in range(steps):
                    u = k/steps
                    drive = forces[f].lerp(forces[(f+1) % count], u)
                    speed += (drive - omega*omega*angle - 2*damping*omega*speed)*dt/steps
                    angle += speed*dt/steps
        if loop:   # remove the small residual so the cycle closes exactly
            drift = angle - history[0]
            history = [a - drift*(f/count) for f, a in enumerate(history)]
        nod, sway = (math.radians(d) for d in limit)
        swings[bone] = [Vector((nod*math.tanh(a.x/nod), sway*math.tanh(a.y/sway))) for a in history]
        for r, a in zip(rigs, swings[bone]):
            r.wobble(bone, Matrix.Rotation(a.x, 4, 'X') @ Matrix.Rotation(a.y, 4, 'Z'))
    return {b: max(max(abs(a.x), abs(a.y)) for a in v) for b, v in swings.items()}


# ================================================================ clip helpers
def mix(a, b, t):
    keys = set(a) | set(b)
    return {k: a.get(k, 0.)+(b.get(k, 0.)-a.get(k, 0.))*t for k in keys}


def keyed(keys, frame):
    """Monotone cubic through (frame, pose) keys: no overshoot, so paws never dip between keys."""
    times = [k for k, _ in keys]
    names = set().union(*(p for _, p in keys))
    out = {}
    j = max(0, min(len(times)-2, max(i for i, t in enumerate(times) if t <= frame) if frame >= times[0] else 0))
    t0, t1 = times[j], times[j+1]
    u = max(0., min(1., (frame-t0)/(t1-t0)))
    for name in names:
        v = [p.get(name, 0.) for _, p in keys]
        secant = [(v[i+1]-v[i])/(times[i+1]-times[i]) for i in range(len(v)-1)]

        def slope(i):
            if i == 0 or i == len(v)-1:
                return 0.
            a, b = secant[i-1], secant[i]
            return 0. if a*b <= 0 else 2*a*b/(a+b)
        h = t1-t0
        m0, m1 = slope(j)*h, slope(j+1)*h
        out[name] = ((2*u**3-3*u*u+1)*v[j] + (u**3-2*u*u+u)*m0 + (-2*u**3+3*u*u)*v[j+1] + (u**3-u*u)*m1)
    return out


def ease(u):
    u = max(0., min(1., u))
    return u*u*u*(10-15*u+6*u*u)


def bump(u):
    return math.sin(math.pi*max(0., min(1., u)))


# ================================================================ gaits
# Each paw is planted for `duty` of the cycle and slides back exactly one
# stride per cycle, so it stays put while the game moves Tsuki forward.
# French Bulldog locomotion (broad-chested four-tracking + expressive dog biomechanics):
# - Front track is wider than rear track (broad chest tapering to trim loins).
# - Walk has a relaxed, confident shoulder roll and supple spine sway.
# - Trot is a springy, joyful working jog (duty >= 0.50, crisp paw pickup, elastic head bob).
# - Run is an exuberant rotary Frenchie zoomie gallop with real spine gather/extension.
GAITS = {
    'walk': dict(stride=.62, duty=.66, lift=(.064, .052), fold=(46, 32), track=(.022, -.038),
                 fall={'hind.L': 0., 'fore.L': .20, 'hind.R': .5, 'fore.R': .70}),
    'trot': dict(stride=1.08, duty=.52, lift=(.064, .054), fold=(42, 30), track=(.024, -.040),
                 fall={'fore.L': 0., 'hind.R': .03, 'fore.R': .5, 'hind.L': .53}),
    'run': dict(stride=1.52, duty=.34, lift=(.124, .106), fold=(72, 50), track=(.024, -.034),
                fall={'hind.R': 0., 'hind.L': .08, 'fore.R': .45, 'fore.L': .53}),
}


def impact_wave(phase):
    """Asymmetric double-beat weight drop: quick settle after paw strike, elastic push-off."""
    u = (phase * 2.) % 1.
    # Dips sharply around u=0.22 (loading), springs upward around u=0.80 (push-off).
    return -math.sin(math.pi * smoothstep(0., .72, u)) + .48 * math.sin(math.tau * u)


def stance_end(front, toe):
    """Knuckle offset when the paw has rolled onto its toe tips."""
    J = FORE if front else HIND
    toe_vec = J['toe']-J['knuckle']
    return toe_vec - tilt(toe) @ toe_vec


def paw(gait, key, phase):
    """Offsets (dx, dy, dz, flex, toe) for one paw `phase` cycles after it touched down."""
    front = key.startswith('fore')
    J = FORE if front else HIND
    duty, stride = gait['duty'], gait['stride']
    reach = stride*duty/2
    lift = gait['lift'][0 if front else 1]
    fold = gait['fold'][0 if front else 1]
    # Constant four-track width during stance (zero slip); subtle outward clearance arc in swing.
    track = gait['track'][0 if front else 1]
    heel_max = 26 if front else 22
    toe_max = 26
    if phase < duty:
        s = phase/duty
        heel = heel_max*smoothstep(.64, 1., s)**1.5
        toe = toe_max*smoothstep(.85, 1., s)**1.5
        lifted = stance_end(front, toe)
        return {'dx': track, 'dy': -reach + 2*reach*s + lifted.y, 'dz': lifted.z, 'flex': heel, 'toe': toe}
    s = (phase-duty)/(1-duty)
    mid0 = J['wrist' if front else 'hock'] - J['knuckle']
    start_k = Vector((0, reach, 0)) + stance_end(front, toe_max)
    start = start_k + tilt(heel_max) @ mid0
    end = Vector((0, -reach, 0)) + mid0
    # Leave and land at the stance speed, so the paw is still in the world at both contacts.
    drift = stride*(1-duty)
    h = (2*s**3-3*s*s+1, s**3-2*s*s+s, -2*s**3+3*s*s, s**3-s*s)
    along = h[0]*start.y + h[1]*drift + h[2]*end.y + h[3]*drift
    flex = (heel_max + (fold-heel_max)*smoothstep(0., .35, s))*(1-smoothstep(.48, .92, s))
    # The paw tucks cleanly on lift-off, then opens flat before contact.
    toe = (toe_max + (.82*flex-toe_max)*smoothstep(0., .24, s) + 5*bump(smoothstep(.1, .6, s))
           - 6*bump(smoothstep(.64, 1., s))**2)
    mid = start.lerp(end, ease(s)) + Vector((0, 0, lift*bump(s**.85)**1.3))
    mid.y = along
    knuckle = mid - tilt(flex) @ mid0
    # Never scuff the ground mid-swing: keep the knuckle and the toe tips up.
    toe_vec = J['toe']-J['knuckle']
    knuckle.z = max(knuckle.z, 0., toe_vec.z-(tilt(toe) @ toe_vec).z)
    swing_out = (.014 if front else .012) * bump(s)
    return {'dx': track + swing_out, 'dy': knuckle.y, 'dz': knuckle.z, 'flex': flex, 'toe': toe}


def gait_pose(name, t):
    g = GAITS[name]
    P = {}
    for key, fall in g['fall'].items():
        for k, v in paw(g, key, (t-fall) % 1.).items():
            P[key+'.'+k] = v
    reach_f = g['stride']*g['duty']/2
    scap_gain = {'walk': -15., 'trot': -18., 'run': -22.}[name]
    for s in 'LR':
        # Broad Frenchie shoulders swing smoothly with each forestride and rise slightly under load.
        dy_n = P['fore.'+s+'.dy']/reach_f
        loaded = max(0., 1. - P['fore.'+s+'.dz']/.015) * (1. - .5*abs(dy_n))
        P['scapula.'+s+'.swing'] = scap_gain*dy_n
        P['scapula.'+s+'.lift'] = .012*loaded + .035*P['fore.'+s+'.dz']
    w = math.tau
    lf, lh = g['fall']['fore.L'], g['fall']['hind.L']
    lf_mid = lf + g['duty']/2
    lh_mid = lh + g['duty']/2
    if name == 'walk':
        # Supple, confident bulldog stroll: rhythmic barrel roll, hip-to-shoulder S-sway, soft head nod.
        bob = impact_wave(t - lf)
        head_bob = impact_wave(t - lf - .08)
        P.update({'body.z': -.030 + .015*bob, 'body.x': .028*math.cos(w*(t-lf_mid)),
                  'body.roll': 6.0*math.cos(w*(t-lf_mid)), 'body.pitch': -1.4 + 2.0*bob,
                  'chest.roll': 2.8*math.cos(w*(t-lf_mid)), 'pelvis.roll': 2.6*math.cos(w*(t-lh_mid)),
                  'chest.pitch': 1.8*bob, 'pelvis.pitch': 2.4 - 2.0*impact_wave(t - lh),
                  'chest.yaw': 4.4*math.sin(w*(t-lf_mid)), 'pelvis.yaw': -8.4*math.sin(w*(t-lh_mid)),
                  'neck.pitch': 4.2 + 3.4*bob, 'head.pitch': -1.8 + 4.0*head_bob,
                  'head.roll': -4.6*math.cos(w*(t-lf_mid)), 'head.yaw': -2.8*math.sin(w*(t-lf_mid)),
                  'tail.yaw': 20*math.sin(w*(t-lh_mid)), 'tail.pitch': -4 + 3.5*bob, 'jaw.open': 1.5})
    elif name == 'trot':
        # Springy, joyful Frenchie working trot: elastic double-beat bounce, lively spine & happy head bob.
        bob = impact_wave(t - lf)
        chest_bob = impact_wave(t - lf - .04)
        head_bob = impact_wave(t - lf - .09)
        P.update({'body.z': -.050 + .022*bob, 'body.x': .022*math.cos(w*(t-lf_mid)),
                  'body.roll': 4.8*math.cos(w*(t-lf_mid)), 'body.pitch': -1.6 + 3.0*bob,
                  'chest.roll': 2.4*math.cos(w*(t-lf_mid)), 'pelvis.roll': 2.0*math.cos(w*(t-lf_mid-.06)),
                  'chest.pitch': -1.2 + 2.8*chest_bob, 'pelvis.pitch': 3.0 - 3.0*impact_wave(t - lf - .07),
                  'chest.yaw': 4.0*math.sin(w*(t-lf_mid)), 'pelvis.yaw': 8.2*math.sin(w*(t-lf_mid-.04)),
                  'neck.pitch': 5.2 + 4.4*bob, 'head.pitch': -2.2 + 5.2*head_bob,
                  'head.roll': -3.8*math.cos(w*(t-lf_mid)), 'head.yaw': -2.0*math.sin(w*(t-lf_mid)),
                  'ear.L.pitch': -2. + 3.2*head_bob, 'ear.R.pitch': -2. + 3.2*impact_wave(t - lf - .11),
                  'tail.yaw': 18*math.sin(w*(t-.1)), 'tail.pitch': -7 + 4.5*bob, 'jaw.open': 5. + 2.2*bob})
    else:
        # Exuberant Frenchie zoomie gallop: true gather/extend spine wave, pitched landing & vault.
        # Hind strikes at 0.00..0.08; fore strikes at 0.45..0.53; gathered suspension ~0.87..1.00.
        curl = math.cos(w*(t-.90))             # +1 gathered (hips tucked), -1 extended (t~0.40)
        pitch_wave = math.sin(w*(t-.65))       # +1 nose-up at gathered vault/hind strike; -1 nose-down into fore strike
        stride_z = -.056 + .028*math.cos(w*(t-.88))
        P.update({'body.z': stride_z, 'body.x': .018*math.sin(w*(t-.45)),
                  'body.pitch': -1.0 + 9.5*pitch_wave,
                  'pelvis.pitch': 15.5*curl + 3.0,
                  'chest.pitch': -9.5*curl - 1.0,
                  'body.roll': 3.4*math.sin(w*(t-.45)),
                  'chest.roll': 2.2*math.sin(w*(t-.45)), 'pelvis.roll': 2.0*math.sin(w*(t-.08)),
                  'chest.yaw': 3.2*math.sin(w*(t-.48)), 'pelvis.yaw': 6.5*math.sin(w*(t-.06)),
                  'neck.pitch': 4.5 - .45*9.5*pitch_wave + 5.0*math.cos(w*(t-.28)),
                  'head.pitch': -2.0 - .30*9.5*pitch_wave + 3.5*math.cos(w*(t-.36)),
                  'head.roll': -2.6*math.sin(w*(t-.45)),
                  'ear.L.pitch': -6. + 4.0*curl, 'ear.R.pitch': -6. + 4.0*curl,
                  'ear.L.roll': -5. - 2.5*curl, 'ear.R.roll': 5. + 2.5*curl,
                  'tail.pitch': -13. + 10.*curl, 'tail.yaw': 14.*math.sin(w*(t-.15)),
                  'jaw.open': 8.5 + 3.5*curl})
    return P


# ================================================================ poses for the one-shot clips
STAND = {}
SNIFF_LOW = {'body.z': -.085, 'body.y': -.02, 'body.pitch': -15, 'chest.pitch': -4, 'neck.pitch': -42,
             'ear.L.pitch': 22, 'ear.R.pitch': 22, 'tail.pitch': -8, 'scapula.L.swing': -8, 'scapula.R.swing': -8}


def rump_points():
    return [v.co.copy() for v in dog.data.vertices if v.co.y > .32 and abs(v.co.x) < .17 and v.co.z > .30]


RUMP = rump_points()
NOSE = Vector((0, -.96, .926))


def nose_to(P, height):
    """Pitch the head until the nose leather hovers `height` above the ground."""
    low, high = -80., 40.
    for _ in range(30):
        P['head.pitch'] = (low+high)/2
        rig = pose_rig(P)
        if (rig.M['head'] @ REST['head'].inverted() @ NOSE).z - GROUND > height:
            high = P['head.pitch']
        else:
            low = P['head.pitch']
    return P


SNIFF_LOW = nose_to(SNIFF_LOW, .07)


def settle_sit(P):
    """Lower and slide the body until the rump rests on the ground with the shoulders over the forepaws."""
    P = dict(P)
    P.setdefault('body.y', 0.)
    P.setdefault('body.z', 0.)
    for _ in range(12):
        def miss(Q):
            reach = {}
            rig = pose_rig(Q, reach)
            carry = rig.M['pelvis'] @ REST['pelvis'].inverted()
            low = min((carry @ p).z for p in RUMP)
            return Vector((low - GROUND - .004, reach['fore.L'] - .955))
        e = miss(P)
        if e.length < 1e-5:
            break
        J = []
        for k in ('body.y', 'body.z'):
            Q = dict(P); Q[k] += 1e-3
            J.append((miss(Q)-e)/1e-3)
        jac = Matrix(((J[0].x, J[1].x), (J[0].y, J[1].y)))
        step = jac.inverted() @ e
        P['body.y'] -= step.x
        P['body.z'] -= step.y
    return P


SIT = settle_sit({'body.pitch': 36, 'pelvis.pitch': 16, 'chest.pitch': -8, 'neck.pitch': -14, 'head.pitch': -12,
                  'tail.pitch': 24, 'scapula.L.swing': -4, 'scapula.R.swing': -4,
                  'ear.L.pitch': -3, 'ear.R.pitch': -3})


def fold_haunches(P):
    """Fold the hind legs under the sitting body: hock and metatarsus flat on the ground, paws forward."""
    P = dict(P)
    rig = pose_rig(P)
    for s, side in (('L', 1), ('R', -1)):
        hip = rig.at('thigh.'+s, HEADS['thigh.'+s])
        rest_knuckle = mirror(HIND['knuckle'], side)
        hock_y = hip.y + .03
        P['hind.'+s+'.flex'] = -45
        P['hind.'+s+'.dy'] = hock_y - .12 - rest_knuckle.y
        P['hind.'+s+'.dz'] = .026
        P['hind.'+s+'.dx'] = .035
        P['hind.'+s+'.toe'] = 0
    return P


SIT = fold_haunches(SIT)


def clip_idle(f, n):
    # Calm, grounded living breath & subtle weight shift (non-repetitive looking,
    # head tilts and ear radar are layered organically at runtime in tsuki-actor.js).
    t = f/n
    w = math.tau
    breath = math.sin(2*w*t)
    sway = math.sin(w*t)
    P = {'body.z': -.003 + .005*breath, 'chest.pitch': 1.6*breath, 'pelvis.pitch': -.7*breath,
         'body.x': .009*sway, 'body.roll': 1.4*sway, 'pelvis.roll': -.9*sway,
         'neck.pitch': 1.2*math.sin(2*w*t - .45), 'head.pitch': 1.4*math.sin(2*w*t - .85),
         'head.roll': -.9*sway,
         'tail.yaw': 8*math.sin(2*w*t + .3), 'tail.pitch': 1.5*breath,
         'jaw.open': 1.2 + 1.2*breath}
    return P


def clip_brake(f, n):
    braced = {'fore.L.dy': -.085, 'fore.R.dy': -.065, 'hind.L.dy': .035, 'hind.R.dy': .045}

    def pose(**extra):
        P = dict(braced)
        P.update({k.replace('_', '.'): v for k, v in extra.items()})
        return P
    keys = [(0, pose(body_y=.025, body_z=-.035, body_pitch=5, chest_pitch=2, head_pitch=-5,
                     ear_L_pitch=-10, ear_R_pitch=-10)),
            (5, pose(body_y=.055, body_z=-.062, body_pitch=9, pelvis_pitch=7, chest_pitch=3, neck_pitch=-7,
                     head_pitch=-11, ear_L_pitch=-16, ear_R_pitch=-16, tail_pitch=8)),
            (11, pose(body_y=-.008, body_z=-.010, body_pitch=-1, head_pitch=5, ear_L_pitch=6, ear_R_pitch=6)),
            (14, pose(fore_L_dy=-.045, fore_L_dz=.055, fore_L_flex=58, body_z=-.018, body_roll=-2.5)),
            (17, pose(fore_L_dy=0, fore_R_dy=-.035, fore_R_dz=.050, fore_R_flex=52, body_z=-.012, body_roll=2.5)),
            (20, pose(fore_L_dy=0, fore_R_dy=0, body_z=-.010)),
            (22, pose(fore_L_dy=0, fore_R_dy=0, hind_L_dy=.018, hind_L_dz=.040, hind_L_flex=32, body_roll=-1.5)),
            (24, pose(fore_L_dy=0, fore_R_dy=0, hind_L_dy=0)),
            (26, pose(fore_L_dy=0, fore_R_dy=0, hind_L_dy=0, hind_R_dy=.022, hind_R_dz=.040, hind_R_flex=32, body_roll=1.5)),
            (n, {})]
    return keyed(keys, f)


def clip_turn(f, n):
    # Springy symmetric pivot gather: light forepaw hop & quick alternating step
    # (directional head-lead and spine C-curve are layered in tsuki-actor.js).
    keys = [(0, {}),
            (2, {'body.z': -.042, 'body.y': .022, 'body.pitch': 5, 'chest.pitch': 2, 'neck.pitch': 4,
                 'head.pitch': 5, 'ear.L.pitch': 7, 'ear.R.pitch': 7}),
            (4, {'body.z': -.012, 'body.y': .012, 'body.pitch': 6, 'fore.L.dz': .075, 'fore.R.dz': .050,
                 'fore.L.flex': 68, 'fore.R.flex': 48, 'hind.L.dz': .025, 'hind.L.flex': 22,
                 'head.pitch': 4, 'ear.L.pitch': 10, 'ear.R.pitch': 10}),
            (7, {'body.z': -.024, 'fore.L.dz': .022, 'fore.R.dz': .065, 'fore.L.flex': 28, 'fore.R.flex': 65,
                 'hind.R.dz': .030, 'hind.R.flex': 26, 'head.pitch': 2}),
            (n, {})]
    return keyed(keys, f)


def clip_sit(f, n):
    tuck = {'body.y': .030, 'body.z': -.018, 'body.pitch': 6, 'head.pitch': 5, 'tail.pitch': 10,
            'hind.L.dz': .035, 'hind.L.flex': 24, 'hind.R.dz': .020}
    halfway = mix(STAND, SIT, .56)
    halfway.update({'hind.L.dz': halfway['hind.L.dz']+.025, 'hind.R.dz': halfway['hind.R.dz']+.032,
                    'body.roll': -2.0})
    settle = dict(SIT)
    settle['body.z'] = SIT['body.z'] - .012
    settle['chest.pitch'] = SIT['chest.pitch'] - 3
    settle['head.pitch'] = SIT['head.pitch'] - 6
    settle['ear.L.pitch'] = -8
    settle['ear.R.pitch'] = -8
    return keyed([(0, STAND), (5, tuck), (13, halfway), (21, settle), (27, SIT), (n, SIT)], f)


def clip_rise(f, n):
    dip = dict(SIT)
    dip['body.y'] = SIT['body.y'] - .025
    dip['body.z'] = SIT['body.z'] - .010
    dip['chest.pitch'] = SIT['chest.pitch'] - 4
    dip['head.pitch'] = SIT['head.pitch'] + 6
    lean = mix(SIT, STAND, .62)
    lean.update({'body.y': lean['body.y']-.025, 'head.pitch': 5, 'ear.L.pitch': 6, 'ear.R.pitch': 6,
                 'hind.L.dz': lean['hind.L.dz']+.040, 'hind.R.dz': lean['hind.R.dz']+.040})
    return keyed([(0, SIT), (2, dip), (6, lean), (n, STAND)], f)


def clip_jump(f, n):
    push = {'body.z': .015, 'body.pitch': 16, 'pelvis.pitch': -6, 'chest.pitch': 4,
            'hind.L.dy': .035, 'hind.R.dy': .04, 'hind.L.flex': 34, 'hind.R.flex': 34,
            'hind.L.toe': 32, 'hind.R.toe': 32, 'hind.L.dz': .055, 'hind.R.dz': .055,
            'fore.L.dz': .11, 'fore.R.dz': .10, 'fore.L.flex': 95, 'fore.R.flex': 90, 'fore.L.dy': -.02,
            'head.pitch': 6, 'ear.L.pitch': -6, 'ear.R.pitch': -6}
    tuck = {'body.z': .055, 'body.pitch': 4, 'pelvis.pitch': 11, 'chest.pitch': -5,
            'fore.L.dz': .18, 'fore.R.dz': .17, 'fore.L.flex': 115, 'fore.R.flex': 110, 'fore.L.dy': .02,
            'hind.L.dz': .15, 'hind.R.dz': .14, 'hind.L.flex': 62, 'hind.R.flex': 58, 'hind.L.dy': -.045,
            'hind.R.dy': -.035, 'hind.L.toe': 18, 'hind.R.toe': 18, 'head.pitch': 7,
            'ear.L.pitch': -10, 'ear.R.pitch': -10, 'tail.pitch': -14}
    reach = {'body.z': .0, 'body.pitch': -8, 'pelvis.pitch': -4,
             'fore.L.dy': -.050, 'fore.R.dy': -.040, 'fore.L.dz': .032, 'fore.R.dz': .038,
             'fore.L.flex': 8, 'fore.R.flex': 10, 'fore.L.toe': -8, 'fore.R.toe': -8,
             'hind.L.dz': .10, 'hind.R.dz': .095, 'hind.L.flex': 34, 'hind.R.flex': 32, 'head.pitch': 5,
             'neck.pitch': -4}
    return keyed([(0, STAND), (2, push), (7, tuck), (13, reach), (n, reach)], f)


def clip_land(f, n):
    touch = {'body.z': .015, 'body.pitch': -7, 'fore.L.dy': -.06, 'fore.R.dy': -.05, 'hind.L.dz': .065,
             'hind.R.dz': .060, 'hind.L.flex': 22, 'hind.R.flex': 22, 'head.pitch': 4}
    squash = {'body.z': -.086, 'body.pitch': -4, 'body.y': -.015, 'chest.pitch': -5, 'pelvis.pitch': 5,
              'neck.pitch': -7, 'head.pitch': -12, 'fore.L.dy': -.06, 'fore.R.dy': -.05,
              'ear.L.pitch': -14, 'ear.R.pitch': -14, 'tail.pitch': 10}
    rebound = {'body.z': -.008, 'body.pitch': 1.5, 'chest.pitch': 2, 'fore.L.dy': -.06, 'fore.R.dy': -.05,
               'head.pitch': 6, 'ear.L.pitch': 5, 'ear.R.pitch': 5}
    step = {'body.z': -.014, 'fore.L.dy': -.03, 'fore.L.dz': .048, 'fore.L.flex': 48, 'fore.R.dy': -.05, 'body.roll': -2}
    other = {'body.z': -.008, 'fore.R.dy': -.025, 'fore.R.dz': .042, 'fore.R.flex': 42, 'body.roll': 2}
    return keyed([(0, touch), (3, squash), (8, rebound), (12, step), (16, other), (n, {})], f)


def clip_sniff(f, n):
    low = SNIFF_LOW
    sweep = keyed([(0, {}), (13, {'y': -9, 'r': -3}), (25, {'y': 10, 'r': 3.5}),
                   (35, {'y': -5, 'r': -2}), (48, {})], f)
    P = keyed([(0, STAND), (10, low), (36, low), (46, STAND), (n, STAND)], f)
    snuffle = bump(max(0., min(1., (f-10)/26)))
    P['head.pitch'] += 4.2*math.sin(f*math.tau/5.5)*snuffle
    P['head.yaw'] = P.get('head.yaw', 0) + sweep.get('y', 0)*snuffle
    P['neck.yaw'] = P.get('neck.yaw', 0) + .55*sweep.get('y', 0)*snuffle
    P['body.roll'] = P.get('body.roll', 0) + sweep.get('r', 0)*snuffle
    P['jaw.open'] = 2.5*snuffle*(1+math.sin(f*math.tau/5.5))
    P['tail.yaw'] = 18*math.sin(f*math.tau/6.5)*snuffle
    P['tail.pitch'] = P.get('tail.pitch', 0) - 4*snuffle
    return P


def clip_discover(f, n):
    perk = {'neck.pitch': 9, 'head.pitch': 8, 'ear.L.pitch': -9, 'ear.R.pitch': -9, 'body.y': -.012}
    tilt_head = dict(perk, **{'head.roll': 17, 'head.yaw': 5, 'ear.L.roll': -2, 'ear.R.roll': -2})
    paw_up = dict(tilt_head, **{'fore.R.dz': .120, 'fore.R.dy': -.035, 'fore.R.flex': 90, 'body.x': .020,
                                'body.roll': 3.0, 'scapula.R.swing': 8})
    bow = {'body.z': -.092, 'body.y': .052, 'body.pitch': -14, 'pelvis.pitch': -7, 'chest.pitch': -6,
           'neck.pitch': 11, 'head.pitch': 18,
           'scapula.L.swing': 10, 'scapula.R.swing': 10,
           'ear.L.pitch': -5, 'ear.R.pitch': -5, 'jaw.open': 10, 'tail.pitch': -16}
    bounce = {'body.z': .002, 'body.pitch': 1.5, 'head.roll': -12, 'head.pitch': 5, 'jaw.open': 5,
              'ear.L.pitch': -4, 'ear.R.pitch': -4}
    P = keyed([(0, STAND), (5, perk), (10, tilt_head), (16, paw_up), (22, tilt_head), (29, bow),
               (34, bow), (40, bounce), (n, STAND)], f)
    P['tail.yaw'] = 24*math.sin(f*math.tau/4.5)*bump(max(0., min(1., (f-7)/39)))
    P['pelvis.yaw'] = 6*math.sin(f*math.tau/4.5)*bump(max(0., min(1., (f-22)/22)))
    return P


def essential(values, blend, error, tolerance):
    """Frames to key so that linear playback stays within `tolerance` of every solved frame."""
    keep = {0, len(values)-1}

    def split(a, b):
        if b-a < 2:
            return
        worst, at = max((error(blend(values[a], values[b], (k-a)/(b-a)), values[k]), k) for k in range(a+1, b))
        if worst > tolerance:
            keep.add(at)
            split(a, at)
            split(at, b)
    split(0, len(values)-1)
    return sorted(keep)


CLIPS = [  # name, frames, loop, pace (how fast the game usually plays it)
    ('idle', 48, True, 1.), ('walk', 24, True, 2.15), ('trot', 20, True, 2.72), ('run', 20, True, 3.47),
    ('brake', 30, False, 1.), ('turn', 10, False, 10/24/.24), ('sit', 32, False, 1.),
    ('rise', 10, False, 10/24/.32), ('jump', 16, False, 1.), ('land', 20, False, 1.),
    ('sniff', 48, False, 1.), ('discover', 48, False, 1.)]
SHAPER = {'idle': clip_idle, 'brake': clip_brake, 'turn': clip_turn, 'sit': clip_sit, 'rise': clip_rise,
          'jump': clip_jump, 'land': clip_land, 'sniff': clip_sniff, 'discover': clip_discover}
MOVED = {'body', 'scapula.L', 'scapula.R'}

arm.rotation_mode = 'XYZ'
for pb in arm.pose.bones:
    pb.rotation_mode = 'QUATERNION'
arm.animation_data_create()
# Every frame is keyed, so linear keys reproduce the solved poses exactly. Only
# keyed channels are exported: rotations everywhere, translations where bones slide.
REPORT = []
for name, frames, loop, pace in CLIPS:
    stretch = {}
    poses = []
    for f in range(frames+1):
        P = gait_pose(name, f/frames) if name in GAITS else SHAPER[name](f, frames)
        poses.append(P)
    rigs = [pose_rig(P, stretch) for P in poses]
    swing = add_secondary(rigs[:-1] if loop else rigs, loop, pace)
    if loop:
        rigs[-1] = rigs[0]
    action = bpy.data.actions.new(name)
    action.use_fake_user = True
    arm.animation_data.action = action
    for pb in arm.pose.bones:
        turns, slides = [], []
        for rig in rigs:
            basis = rig.basis(pb.name)
            q = basis.to_quaternion()
            if turns and turns[-1].dot(q) < 0:
                q.negate()
            turns.append(q)
            slides.append(basis.to_translation())
            if pb.name not in MOVED and slides[-1].length > 1e-4:
                raise RuntimeError(f'{name}: {pb.name} drifted off its parent')
        for f in essential(turns, lambda a, b, u: a.slerp(b, u), lambda a, b: a.rotation_difference(b).angle, math.radians(.06)):
            pb.rotation_quaternion = turns[f]
            pb.keyframe_insert('rotation_quaternion', frame=f)
        if pb.name in MOVED:
            for f in essential(slides, lambda a, b, u: a.lerp(b, u), lambda a, b: (a-b).length, .0002):
                pb.location = slides[f]
                pb.keyframe_insert('location', frame=f)
    for layer in action.layers:
        for strip in layer.strips:
            for bag in strip.channelbags:
                for curve in bag.fcurves:
                    for point in curve.keyframe_points:
                        point.interpolation = 'LINEAR'
    REPORT.append((name, max(stretch.values()), {k: round(math.degrees(v)) for k, v in swing.items()}))
arm.animation_data.action = None
for pb in arm.pose.bones:
    pb.rotation_quaternion = (1, 0, 0, 0)
    pb.location = (0, 0, 0)
for name, reach, swing in REPORT:
    print(f"TSUKI_CLIP {name}: legs at {reach:.3f} of full reach; spring peaks {swing}")

for gait, settings in GAITS.items():
    arm[gait+'Stride'] = settings['stride']
arm['leashRing'] = [RING[1].z+arm.location.z, -RING[1].y, math.atan2(RING[2].z-RING[0].z, RING[2].y-RING[0].y)]
arm['moonPin'] = [seat.z+arm.location.z, -seat.y, math.asin(max(-1, min(1, facing.z)))]
dog["clip_names"] = ",".join(name for name, *_ in CLIPS)

# ================================================================ save and export
def optimize_glb(path):
    """Quantize mesh attributes (KHR_mesh_quantization) to match the compact web GLB."""
    import json
    import struct
    with open(path, 'rb') as fh:
        raw = fh.read()
    jlen = struct.unpack_from('<I', raw, 12)[0]
    g = json.loads(raw[20:20 + jlen])
    blob = raw[28 + jlen:]
    comp_dt = {5120: '<i1', 5121: '<u1', 5122: '<i2', 5123: '<u2', 5125: '<u4', 5126: '<f4'}
    comp_w = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}

    def read_acc(idx):
        a = g['accessors'][idx]
        bv = g['bufferViews'][a['bufferView']]
        dt = np.dtype(comp_dt[a['componentType']])
        w = comp_w[a['type']]
        start = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
        stride = bv.get('byteStride', 0) or dt.itemsize * w
        rows = np.frombuffer(blob, np.uint8, a['count'] * stride, start).reshape(a['count'], stride)
        arr = rows[:, :dt.itemsize * w].copy().view(dt).reshape(a['count'], w)
        if a.get('normalized'):
            arr = arr.astype(np.float64) / np.iinfo(dt).max
        else:
            arr = arr.astype(np.float64)
        return arr

    # Map each bufferView index to replacement raw bytes if quantized.
    bv_bytes = [blob[bv.get('byteOffset', 0):bv.get('byteOffset', 0) + bv['byteLength']] for bv in g['bufferViews']]
    used_quant = False
    # Check if any accessor shares a bufferView with another accessor before rewriting.
    bv_refs = {}
    for ai, a in enumerate(g['accessors']):
        if 'bufferView' in a:
            bv_refs.setdefault(a['bufferView'], []).append(ai)

    for mesh in g.get('meshes', []):
        for prim in mesh.get('primitives', []):
            attrs = prim.get('attributes', {})
            for sem, ai in attrs.items():
                a = g['accessors'][ai]
                bvi = a.get('bufferView')
                if bvi is None or len(bv_refs.get(bvi, [])) != 1:
                    continue
                if sem == 'NORMAL' and a['componentType'] == 5126:
                    v = read_acc(ai)
                    q = np.clip(np.round(v * 127.0), -127, 127).astype('<i1')
                    bv_bytes[bvi] = q.tobytes()
                    a['componentType'], a['normalized'] = 5120, True
                    a.pop('min', None); a.pop('max', None)
                    g['bufferViews'][bvi].pop('byteStride', None)
                    used_quant = True
                elif sem == 'COLOR_0' and a['componentType'] in (5126, 5123) and a['type'] == 'VEC3':
                    v = read_acc(ai)
                    q = np.clip(np.round(v * 255.0), 0, 255).astype('<u1')
                    bv_bytes[bvi] = q.tobytes()
                    a['componentType'], a['normalized'] = 5121, True
                    a.pop('min', None); a.pop('max', None)
                    g['bufferViews'][bvi].pop('byteStride', None)
                    used_quant = True
                elif sem == 'WEIGHTS_0' and a['componentType'] == 5126 and a['type'] == 'VEC4':
                    v = np.clip(read_acc(ai), 0.0, 1.0)
                    s = np.maximum(v.sum(axis=1, keepdims=True), 1e-8)
                    v = v / s * 255.0
                    q = np.floor(v).astype(np.int32)
                    rem = 255 - q.sum(axis=1)
                    frac = v - q
                    order = np.argsort(-frac, axis=1)
                    for r in range(len(q)):
                        for k in range(int(rem[r])):
                            q[r, order[r, k]] += 1
                    bv_bytes[bvi] = np.clip(q, 0, 255).astype('<u1').tobytes()
                    a['componentType'], a['normalized'] = 5121, True
                    a.pop('min', None); a.pop('max', None)
                    g['bufferViews'][bvi].pop('byteStride', None)
                    used_quant = True
                elif sem == 'TEXCOORD_0' and a['componentType'] == 5126 and a['type'] == 'VEC2':
                    v = read_acc(ai)
                    lo, hi = float(v.min()), float(v.max())
                    if lo >= 0.0 and hi <= 1.0:
                        q = np.clip(np.round(v * 65535.0), 0, 65535).astype('<u2')
                        bv_bytes[bvi] = q.tobytes()
                        a['componentType'], a['normalized'] = 5123, True
                        a.pop('min', None); a.pop('max', None)
                        g['bufferViews'][bvi].pop('byteStride', None)
                        used_quant = True

    if used_quant:
        for key in ('extensionsUsed', 'extensionsRequired'):
            lst = g.setdefault(key, [])
            if 'KHR_mesh_quantization' not in lst:
                lst.append('KHR_mesh_quantization')

    chunks = []
    offset = 0
    for bv, data in zip(g['bufferViews'], bv_bytes):
        pad = (-offset) % 4
        if pad:
            chunks.append(b'\x00' * pad)
            offset += pad
        bv['byteOffset'] = offset
        bv['byteLength'] = len(data)
        chunks.append(data)
        offset += len(data)
    bin_pad = (-offset) % 4
    if bin_pad:
        chunks.append(b'\x00' * bin_pad)
        offset += bin_pad
    new_bin = b''.join(chunks)
    g['buffers'][0]['byteLength'] = len(new_bin)
    new_json = json.dumps(g, separators=(',', ':')).encode('utf-8')
    jpad = (-len(new_json)) % 4
    new_json += b' ' * jpad
    total = 12 + 8 + len(new_json) + 8 + len(new_bin)
    with open(path, 'wb') as fh:
        fh.write(struct.pack('<III', 0x46546C67, 2, total))
        fh.write(struct.pack('<II', len(new_json), 0x4E4F534A) + new_json)
        fh.write(struct.pack('<II', len(new_bin), 0x004E4942) + new_bin)


bpy.context.preferences.filepaths.save_version = 0
bpy.ops.object.select_all(action='DESELECT')
bpy.ops.wm.save_as_mainfile(filepath=BLEND_OUT)
bpy.ops.export_scene.gltf(
    filepath=GLB_OUT, export_format='GLB', export_yup=True, export_extras=True, export_apply=False,
    export_image_format='WEBP', export_image_quality=85,
    export_skins=True, export_morph=True, export_morph_normal=False,
    export_animations=True, export_animation_mode='ACTIONS', export_force_sampling=False,
    export_optimize_animation_size=True)
optimize_glb(GLB_OUT)
pack_glb.pack(GLB_OUT)
print("TSUKI_OK blend=%s glb=%s bytes=%d" % (BLEND_OUT, GLB_OUT, os.path.getsize(GLB_OUT)))

# ================================================================ review renders
if RENDER_DIR:
    os.makedirs(RENDER_DIR, exist_ok=True)
    scene.render.engine = 'BLENDER_EEVEE'
    scene.render.resolution_x = scene.render.resolution_y = 480
    scene.render.image_settings.file_format = 'PNG'
    sky = bpy.data.worlds.new("Studio")
    scene.world = sky
    sky.use_nodes = True
    sky.node_tree.nodes["Background"].inputs[0].default_value = (.80, .84, .88, 1)
    bpy.ops.object.light_add(type='SUN', rotation=(math.radians(50), 0, math.radians(30)))
    bpy.context.object.data.energy = 2.5
    bpy.ops.mesh.primitive_plane_add(size=12)
    floor = bpy.context.object
    floor.data.materials.append(bpy.data.materials.new("Floor"))
    floor.data.materials[0].diffuse_color = (.55, .6, .52, 1)
    bpy.ops.object.camera_add()
    camera = bpy.context.object
    scene.camera = camera
    camera.data.lens = 60

    def shoot(path, angle, height=.9, distance=3.3, aim=Vector((0, 0, .6))):
        a = math.radians(angle)
        camera.location = aim + Vector((math.sin(a)*distance, -math.cos(a)*distance, height))
        camera.rotation_euler = (aim-camera.location).to_track_quat('-Z', 'Y').to_euler()
        scene.render.filepath = path
        bpy.ops.render.render(write_still=True)

    for angle in range(0, 360, 45):
        shoot(os.path.join(RENDER_DIR, f"rest_{angle:03d}.png"), angle)
    for name, frames, *_ in CLIPS:
        arm.animation_data.action = bpy.data.actions[name]
        for k in range(6):
            frame = round(k*frames/5)
            scene.frame_set(frame)
            camera.data.type = 'ORTHO'
            camera.data.ortho_scale = 1.9
            shoot(os.path.join(RENDER_DIR, f"{name}_{k}_side.png"), 90, 0, 4, Vector((0, -.12, .62)))
            camera.data.type = 'PERSP'
            shoot(os.path.join(RENDER_DIR, f"{name}_{k}_quarter.png"), 35, 1.0, 3.3)
            shoot(os.path.join(RENDER_DIR, f"{name}_{k}_rear.png"), 140, 1.1, 3.3)
    print("TSUKI_RENDERS_DONE")
