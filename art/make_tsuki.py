#!/usr/bin/env python3
"""Tsuki, Mark's grey brindle French bulldog, as a rigged game character.

    blender -b -P art/make_tsuki.py                    writes art/tsuki.blend and assets/tsuki.glb
    blender -b -P art/make_tsuki.py -- --render DIR    also renders a turnaround and clip key frames

Blender space: +X is Tsuki's left, -Y points along her nose, +Z is up. The glTF
exporter turns this into Y-up with the nose along +Z. The armature object sits
a few millimetres low so that planted paws touch Y=0 in every clip; the ear tips
reach about 1.35. Clips are in place: the game moves her and scales the gait
clips with the strides stored on the rig.
"""
import bpy, math, os, sys
import numpy as np
from mathutils import Vector, noise

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BLEND_OUT = os.path.join(ROOT, "art", "tsuki.blend")
GLB_OUT = os.path.join(ROOT, "assets", "tsuki.glb")
ARGS = sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else []
# --render needs its directory: writing fixed file names into a shared /tmp is unsafe.
if ARGS[-1:] == ["--render"]:
    sys.exit("make_tsuki.py: --render needs a directory")
RENDER_DIR = ARGS[ARGS.index("--render")+1] if "--render" in ARGS else None

bpy.ops.wm.read_factory_settings(use_empty=True)
# The brindle comes from Perlin noise, whose permutation Blender shuffles at
# start-up. Seed 0 would mean "use the clock", so the coat uses a fixed non-zero
# seed, chosen because its brindle statistics match the approved coat.
COAT_SEED = 1
noise.seed_set(COAT_SEED)
scene = bpy.context.scene
scene.render.fps = 24
scene.unit_settings.system = 'METRIC'


def C(hexcol):
    """A display hex colour as linear RGB."""
    srgb = [int(hexcol.lstrip('#')[i:i+2], 16)/255 for i in (0, 2, 4)]
    return tuple(c/12.92 if c <= .04045 else ((c+.055)/1.055)**2.4 for c in srgb)


def lerp3(a, b, t):
    return tuple(p + (q-p)*t for p, q in zip(a, b))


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
    mesh = obj.data
    layer = mesh.color_attributes.get("Col") or mesh.color_attributes.new(name="Col", type='FLOAT_COLOR', domain='POINT')
    for vertex, item in zip(mesh.vertices, layer.data):
        item.color = (*paint(*vertex.co), 1.0)


def ellipsoid(name, centre, radii, paint, segments=24, ring_count=18):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments, ring_count=ring_count, location=centre)
    obj = bpy.context.object
    obj.name = name
    obj.scale = radii
    bpy.ops.object.transform_apply(location=True, rotation=False, scale=True)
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
    set_colors(obj, paint)
    mesh.materials.append(material)
    return obj

def material_boundary_colors(obj, textured_slot):
    """Preserve the pigment on each side of a shared material edge."""
    mesh=obj.data
    painted=[tuple(item.color) for item in mesh.color_attributes['Col'].data]
    mesh.color_attributes.remove(mesh.color_attributes['Col'])
    col=mesh.color_attributes.new(name='Col',type='FLOAT_COLOR',domain='CORNER')
    for face in mesh.polygons:
        for li in face.loop_indices:
            col.data[li].color=((1,1,1,1) if face.material_index==textured_slot
                                else painted[mesh.loops[li].vertex_index])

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

def gauss(x, z, cx, cz, wx, wz):
    return math.exp(-((x-cx)/wx)**2-((z-cz)/wz)**2)

def pigment(x,y,z):
    from mathutils import noise
    grain = noise.noise_vector(Vector((x*7,y*11,z*8))).x
    band = math.sin(64*y + 32*z + 7*math.sin(5*z+4*x) + 5*grain)
    broken = smoothstep(.20,.92,band)*smoothstep(-.32,.40,grain+.22)
    coat = lerp3(C('#6c6868'),C('#988b7f'),broken*.40)
    return lerp3(coat,C('#4c4b50'),smoothstep(-.08,.80,-band)*.18)

def body_paint(x,y,z):
    blaze = .044*(1-.85*min(1,abs((z-.55)/.19)))
    white = smoothstep(-.39,-.49,y)*smoothstep(.32,.42,z)*smoothstep(.77,.70,z)*smoothstep(blaze+.017,blaze-.01,abs(x+.015*math.sin(21*z)))
    return lerp3(pigment(x,y,z),C('#e8e0cf'),white)

barrel=[(-.53,.61,.015,.04),(-.48,.60,.163,.195),(-.38,.60,.251,.266),
        (-.23,.61,.286,.279),(-.03,.615,.284,.268),(.16,.637,.242,.223),
        (.30,.662,.226,.213),(.41,.658,.233,.222),(.51,.644,.177,.190),(.58,.64,.022,.06)]
parts=[loft('Ribcage and loin',[(y,*curve_at(barrel,y)) for y in [-.53+i*1.11/39 for i in range(40)]],body_paint,48)]
parts.append(ellipsoid('Nape',(0,-.36,.773),(.244,.237,.218),body_paint))
parts.append(ellipsoid('Screw tail',(.025,.532,.715),(.083,.078,.071),body_paint))
for side, suffix in ((1,'L'),(-1,'R')):
    for front in [True,False]:
        stations = ([(.06,.191,-.297,.064,.064),(.13,.190,-.290,.066,.065),(.24,.182,-.274,.066,.072),
                     (.37,.204,-.233,.081,.100),(.49,.201,-.270,.101,.125),(.62,.189,-.288,.113,.136),(.78,.170,-.239,.085,.138)] if front else
                    [(.06,.205,.353,.055,.068),(.14,.213,.399,.057,.073),(.24,.212,.364,.063,.080),
                     (.35,.208,.292,.084,.103),(.43,.211,.266,.110,.134),(.55,.202,.326,.131,.149),(.68,.178,.374,.127,.139),(.77,.151,.373,.087,.103)])
        rows=[]
        for i in range(30):
            z=stations[0][0]+(stations[-1][0]-stations[0][0])*i/29
            cx,cy,rx,ry=curve_at(stations,z)
            rows.append([(side*cx+rx*math.cos(a*math.tau/32),cy+ry*math.sin(a*math.tau/32),z) for a in range(32)])
        parts.append(rings('Foreleg' if front else 'Haunch',rows,body_paint))
        x,y=(.19,-.323) if front else (.205,.321)
        parts.append(ellipsoid('Paw cushion',(side*x,y,.067),(.079,.102,.056),body_paint))
        for toe in range(-1,2):
            parts.append(ellipsoid('Phalanx',(side*x+toe*.041,y-.066+abs(toe)*.012,.047),
                                   (.030,.053,.041),body_paint,18,12))


# ---------------------------------------------------------------- join body
bpy.ops.object.select_all(action='DESELECT')
for p in parts:
    p.select_set(True)
bpy.context.view_layer.objects.active = parts[0]
bpy.ops.object.join()
dog = bpy.context.object
dog.name = "Tsuki"
# Fuse the block-in into one continuous skin. The painted coat is carried
# across by inverse-distance blending of the nearest block-in samples.
from mathutils.kdtree import KDTree
painted=dog.data.color_attributes['Col'].data
samples=[(v.co.copy(),tuple(painted[i].color[:3])) for i,v in enumerate(dog.data.vertices)]
nearest=KDTree(len(samples))
for i,(co,_) in enumerate(samples):nearest.insert(co,i)
nearest.balance()
dog.data.remesh_voxel_size=.009
bpy.ops.object.voxel_remesh()
relax=dog.modifiers.new("Blend skin volumes",'SMOOTH');relax.factor=.65;relax.iterations=5
bpy.ops.object.modifier_apply(modifier=relax.name)
reduce=dog.modifiers.new("Game mesh",'DECIMATE');reduce.ratio=.45
bpy.ops.object.modifier_apply(modifier=reduce.name)
for layer in list(dog.data.color_attributes):dog.data.color_attributes.remove(layer)
col=dog.data.color_attributes.new(name='Col',type='FLOAT_COLOR',domain='POINT')
for i,v in enumerate(dog.data.vertices):
    blend=[0.,0.,0.];total=0.
    for _,idx,dist in nearest.find_n(v.co,6):
        share=1/(.003+dist)**2;total+=share
        for n in range(3):blend[n]+=share*samples[idx][1][n]
    x,y,z=v.co
    fleck=.95+.07*math.sin(109*x + 50*y + 46*z + 1.5*math.sin(31*y))
    col.data[i].color=(*(c/total*fleck for c in blend),1.)
bpy.ops.object.select_all(action='DESELECT')
dog.select_set(True);bpy.context.view_layer.objects.active=dog
for polygon in dog.data.polygons:polygon.use_smooth=True
dog.data.materials.clear();dog.data.materials.append(MAT_BODY)

# Close up, the coat has directional grain from a small, light-normalized
# shoulder swatch. Vertex pigment carries the larger brindle and chest marking.
fur=bpy.data.images.load(os.path.join(ROOT,'art','tsuki-fur-grain.png'))
fur.pack()
fur_mat=MAT_BODY.copy()
fur_mat.name='Tsuki short coat'
nodes=fur_mat.node_tree.nodes
links=fur_mat.node_tree.links
grain_node=nodes.new('ShaderNodeTexImage')
grain_node.image=fur
multiply=nodes.new('ShaderNodeMix')
multiply.data_type='RGBA'
multiply.blend_type='MULTIPLY'
multiply.inputs[0].default_value=1
links.new(next(n for n in nodes if n.type=='VERTEX_COLOR').outputs['Color'],next(i for i in multiply.inputs if i.identifier=='A_Color'))
links.new(grain_node.outputs['Color'],next(i for i in multiply.inputs if i.identifier=='B_Color'))
links.new(next(o for o in multiply.outputs if o.identifier=='Result_Color'),nodes.get('Principled BSDF').inputs['Base Color'])
def map_fur(obj):
    for layer in list(obj.data.uv_layers):obj.data.uv_layers.remove(layer)
    uv=obj.data.uv_layers.new(name='Coat grain')
    for poly in obj.data.polygons:
        axis=max(range(3),key=lambda i:abs(poly.normal[i]))
        for index in poly.loop_indices:
            x,y,z=obj.data.vertices[obj.data.loops[index].vertex_index].co
            u,v=(y,z) if axis==0 else (x,z) if axis==1 else (x,y)
            uv.data[index].uv=(u*4.2,v*4.2)
    obj.data.materials[0]=fur_mat
map_fur(dog)

# Portrait surface. Stations describe the jaw hinge, zygomatic arch and crown.
# The negative-Y half carries a recessed orbit, stop and two oblique face folds.
profile=[(.741,.043,-.600,.085,.100),(.755,.179,-.588,.133,.167),
         (.785,.253,-.581,.165,.213),(.835,.281,-.558,.191,.229),
         (.890,.300,-.550,.203,.234),(.948,.305,-.550,.218,.240),
         (.999,.312,-.545,.231,.237),(1.049,.300,-.537,.226,.226),
         (1.100,.274,-.530,.211,.204),(1.137,.220,-.516,.164,.162),
         (1.158,.126,-.507,.107,.112),(1.166,.009,-.498,.014,.014)]
def skull_depth(x,z):
    width,center,front,back=curve_at(profile,z)
    u=min(.99999,abs(x)/max(.0001,width))
    arch=(1-u**2.7)**.48
    # Hollow the orbit; below it the cheek turns back towards the ear.
    orbit=gauss(abs(x),z,.184,.994,.071,.050)
    brow=gauss(abs(x),z,.171,1.044,.103,.035)
    stop=gauss(abs(x),z,0,1.013,.042,.076)
    nose_roll=gauss(abs(x),z,.055,.957,.095,.030)
    diagonal=z-(.984-.42*abs(x)-1.0*abs(x)**2)
    fold=math.exp(-(diagonal/.013)**2)*math.exp(-((abs(x)-.177)/.099)**2)
    return center-arch*(front+.025*brow+.042*nose_roll-.024*orbit-.012*stop+.017*fold)

def eye_plane(x,z):
    # Tangent plane of the orbit; inset the globe beneath the brow.
    return skull_depth(.187,.995)+.56*(abs(x)-.187)-.18*(z-.995)

def face_depth(x,z):
    dx=abs(x)-.187
    dz=z-.995-.10*dx
    r=math.hypot(dx/.055,dz/.036)
    socket=eye_plane(x,z)+.006+.019*max(0,1-r*r)
    brow=gauss(abs(x),z,.169,1.044,.070,.026)
    return socket+(skull_depth(x,z)-socket)*smoothstep(.90,1.65,r)-.011*brow

study=bpy.data.images.load(os.path.join(ROOT,'art','tsuki-coat-study.png'))
study.pack()
mat_portrait=bpy.data.materials.new('Tsuki portrait coat')
mat_portrait.use_nodes=True
shader=mat_portrait.node_tree.nodes['Principled BSDF']
shader.inputs['Roughness'].default_value=.91
tex=mat_portrait.node_tree.nodes.new('ShaderNodeTexImage')
tex.image=study
mat_portrait.node_tree.links.new(tex.outputs['Color'],shader.inputs['Base Color'])
def portrait_uv(obj):
    uv=obj.data.uv_layers.new(name='Portrait pigment')
    for loop in obj.data.loops:
        x,y,z=obj.data.vertices[loop.vertex_index].co
        fade=smoothstep(-.47,-.62,y)
        u=.012+fade*((x+.335)/.67-.012)
        v=.99+fade*((z-.70)/.477-.99)
        uv.data[loop.index].uv=(max(.001,min(.999,u))*640/1024, 1-(1-max(.001,min(.999,v)))*448/512)
    obj.data.materials.clear()
    obj.data.materials.append(mat_portrait)
    for attribute in list(obj.data.color_attributes):
        obj.data.color_attributes.remove(attribute)
    return obj
angles=[math.tau*j/112 for j in range(112)]
rows=[]
for i in range(65):
    z=.741+.425*i/64
    width,center,front,back=curve_at(profile,z)
    row=[]
    for a in angles:
        x=width*math.sin(a)
        y=face_depth(x,z) if math.cos(a)>=0 else center-back*math.cos(a)
        row.append((x,y,z))
    rows.append(row)
head=portrait_uv(rings('Cranium, stop and cheek folds',rows,body_paint))
# Wrap the portrait around the round skull. Feather the photographed folds
# into the torso's brindle and short hair at the temples and the lower jaw.
# Baking the two coats here keeps the same single-texture material in glTF.
def linear_pixels(image):
    pixels = np.empty(len(image.pixels), dtype=np.float32)
    image.pixels.foreach_get(pixels)
    rgb = pixels.reshape(image.size[1], image.size[0], 4)[:, :, :3]
    return np.where(rgb <= .04045, rgb / 12.92, ((rgb + .055) / 1.055) ** 2.4)


def sample_row(image, x, y):
    """Bilinear RGB at source pixel centers; the short-hair swatch tiles."""
    height, width = image.shape[:2]
    left = np.floor(x - .5).astype(int)
    bottom = math.floor(y - .5)
    dx, dy = (x - .5 - left)[:, None], y - .5 - bottom
    low = image[bottom % height, left % width] * (1 - dx) + image[bottom % height, (left + 1) % width] * dx
    high = image[(bottom + 1) % height, left % width] * (1 - dx) + image[(bottom + 1) % height, (left + 1) % width] * dx
    return low * (1 - dy) + high * dy


portrait_pixels, hair_pixels = linear_pixels(study), linear_pixels(fur)
# At the widest part of the head this gives 326 texels/radian across the face;
# the original 640-pixel frontal chart has ~298. Keep its folds at full density.
texture_width, texture_height = 2048, 512
coat = np.ones((texture_height, texture_width, 4), dtype=np.float32)
longitude = ((np.arange(texture_width) + .5) / texture_width - .5) * math.tau
for row_index in range(texture_height):
    z = .741 + .425 * (row_index + .5) / texture_height
    width, center, _, back = curve_at(profile, z)
    x = width * np.sin(longitude)
    # Sample the matching body pigments at the same resolution as the sculpt.
    ring = [(width * math.sin(a), face_depth(width * math.sin(a), z)
             if math.cos(a) >= 0 else center - back * math.cos(a)) for a in angles]
    y = np.interp(longitude, angles, [point[1] for point in ring], period=math.tau)
    brindle = np.asarray([body_paint(px, py, z) for px, py in ring])
    base = np.stack([np.interp(longitude, angles, channel, period=math.tau) for channel in brindle.T], axis=1)
    hair = sample_row(hair_pixels, y * 4.2 * fur.size[0], z * 4.2 * fur.size[1])
    portrait = sample_row(portrait_pixels, (x + .335) / .67 * 640, 512 - (1 - (z - .70) / .477) * 448)
    fade = np.clip((abs(longitude) - .84) / .88, 0, 1)
    face_weight = ((1 - fade * fade * (3 - 2 * fade)) * smoothstep(.741, .805, z))[:, None]
    # Multiply grain by pigment in linear light, as on the torso, and encode
    # only the final blend for Blender's sRGB byte image.
    linear = base * hair * (1 - face_weight) + portrait * face_weight
    coat[row_index, :, :3] = np.where(linear <= .0031308, 12.92 * linear, 1.055 * linear ** (1 / 2.4) - .055)

wrapped = bpy.data.images.new('Portrait blended into brindle', texture_width, texture_height)
wrapped.pixels.foreach_set(coat.ravel())
wrapped.pack()
head_material = mat_portrait.copy()
head_material.node_tree.nodes[tex.name].image = wrapped
head.data.materials[0] = head_material
uv=head.data.uv_layers.active
for poly in head.data.polygons:
    # Split the wrap at the back of the head; the end caps are tiny.
    columns = [(v % len(angles) / len(angles) + .5) % 1 for v in poly.vertices]
    crosses_seam = len(columns) == 4 and max(columns) - min(columns) > .5
    for li in poly.loop_indices:
        vertex = head.data.loops[li].vertex_index
        u = (vertex % len(angles) / len(angles) + .5) % 1
        uv.data[li].uv = (1 if crosses_seam and u == 0 else u, (head.data.vertices[vertex].co.z - .741) / .425)
facial=[head]
# Each upper lip is a continuous sweep from the philtrum to the hinge.
# Its free lower edge hangs beside the incisors and rises towards the cheek.
flew_sections=[(.000,.852,-.836,.060,.046),(.032,.850,-.843,.073,.062),
               (.085,.834,-.839,.085,.074),(.138,.829,-.821,.083,.077),
               (.187,.831,-.787,.070,.069),(.225,.842,-.755,.060,.058),
               (.257,.858,-.713,.044,.046),(.277,.875,-.666,.025,.028),(.282,.888,-.639,.008,.009)]
for sign,suffix in [(1,'L'),(-1,'R')]:
    rows=[]
    for i in range(48):
        x=.002+.28*i/47
        cz,cy,rz,ry=curve_at(flew_sections,x)
        row=[]
        for j in range(42):
            a=j*math.tau/42
            z=cz+rz*math.sin(a)
            forward=math.cos(a)
            y=cy-ry*forward
            # Sculpt the folded upper cheek directly into the same skin as the
            # lip. The crest disappears into the alar roll on its medial side.
            along=smoothstep(.096,.147,x)*smoothstep(.280,.247,x)
            crest=.936-.101*math.sin(max(0,x-.115)*10.1)
            ridge=math.exp(-((z-crest)/.015)**2)
            groove=math.exp(-((z-crest-.016)/.011)**2)
            y-=along*max(0,forward)*(.020*ridge-.010*groove)
            row.append((sign*x,y,z))
        rows.append(row)
    pad=portrait_uv(rings('Upper lip '+suffix,rows,body_paint))
    facial.append(pad)

# A horseshoe of skin spans the stop and follows the alar wings down towards
# the outer cheek. It closes the profile between the planum and the forehead.
bridge_sections=[(.000,.952,-.826,.035,.061),(.040,.949,-.827,.036,.059),
                 (.085,.938,-.816,.033,.057),(.122,.917,-.806,.029,.055),
                 (.154,.886,-.787,.025,.047),(.184,.865,-.765,.019,.034),
                 (.209,.856,-.738,.010,.023)]
rows=[]
for i in range(65):
    x=-.209+.418*i/64
    cz,cy,rz,ry=curve_at(bridge_sections,abs(x))
    rows.append([(x,cy-ry*math.cos(j*math.tau/40),cz+rz*math.sin(j*math.tau/40)) for j in range(40)])
bridge=portrait_uv(rings('Over-nose fold',rows,body_paint))
facial.append(bridge)
rows=[]
for i in range(24):
    t=i/23
    z=.789+.104*t
    rx=.012+.026*math.sin(math.pi*t)**.65
    cy=-.870-.020*t
    rows.append([(rx*math.cos(a*math.tau/24),cy-.020*math.sin(a*math.tau/24),z) for a in range(24)])
philtrum=portrait_uv(rings('Median lip',rows,body_paint))
facial.append(philtrum)
def dark_lip(x,y,z):
    return lerp3(C('#514047'),C('#a28b87'),smoothstep(.762,.724,z)*.93)
jaw=ellipsoid('Lower jaw',(0,-.748,.763),(.213,.129,.054),dark_lip,48,26)
inside=ellipsoid('Gumline',(0,-.770,.782),(.195,.107,.032),lambda x,y,z:C('#4d3539'),44,22)
tongue=ellipsoid('Tongue blade',(0,-.773,.786),(.081,.072,.018),
                 lambda x,y,z:lerp3(C('#c78389'),C('#905862'),math.exp(-(x/.008)**2)*.65),40,20)
for obj in (jaw,inside):
    for vertex in obj.data.vertices:
        x,y,z=vertex.co
        # The mandible bends upward at the mouth corners.
        flank=smoothstep(.085,.206,abs(x))
        vertex.co.z+=.027*flank
        vertex.co.y+=.014*flank
facial.extend([jaw,inside,tongue])
# The oral vault stays attached to the upper palate as the mandible lowers.
vault=ellipsoid('Oral vault',(0,-.753,.795),(.201,.121,.044),
                lambda x,y,z:lerp3(C('#2d2428'),C('#5d4145'),smoothstep(.82,.75,z)),44,24)
facial.append(vault)
for sign in [-1,1]:
    rows=[[(sign*.131+r*math.cos(j*math.tau/16),-.836+r*math.sin(j*math.tau/16),z) for j in range(16)]
          for z,r in [(.803,.002),(.783,.012),(.767,.010),(.753,.002)]]
    facial.append(rings('Upper canine',rows,lambda x,y,z:C('#deceb5')))
# Carve both nares into one cambered nose leather. Its outline has a rounded
# top and narrow central column, two wing lobes and an undercut on each wing.
nose_rows=[]
for i in range(1,27):
    r=i/26
    row=[]
    for j in range(96):
        a=j*math.tau/96
        s,c=math.sin(a),math.cos(a)
        x=.103*r*c*(1+.20*s)
        z=.920+.055*r*s+.008*r*c*c-.005*max(s,0)*math.exp(-(x/.012)**2)
        wing=gauss(abs(x),z,.055,.925,.023,.014)
        slit=math.exp(-((z-.916-.21*(abs(x)-.047))/.007)**2-((abs(x)-.059)/.031)**2)
        y=-.925+.043*r*r+.038*wing+.018*slit+.005*math.exp(-(x/.005)**2)*smoothstep(.925,.878,z)
        row.append((x,y,z))
    nose_rows.append(row)
nose_rows.append([(x,y+.053,z) for x,y,z in nose_rows[-1]])
def leather(x,y,z):
    hollow=gauss(abs(x),z,.054,.924,.024,.015)
    pebble=.5+.5*math.sin(900*x+1.6*math.sin(630*z))*math.cos(850*z+1.4*math.sin(610*x))
    base=lerp3(C('#393536'),C('#665954'),.30+.45*pebble)
    return lerp3(base,C('#141318'),min(1,hollow*1.6))
nose=rings('Nose wings and recessed nares',nose_rows,leather,vcol_material('Tsuki nose leather',.54))
facial.append(nose)
# Set narrow tapered whisker follicles directly on the forward lip surface.
for sign in [-1,1]:
    follicles=[]
    for x,zoff in [(.071,.010),(.094,.019),(.120,.016),(.146,.008),(.088,-.009),(.115,-.003),(.141,-.013)]:
        cz,cy,rz,ry=curve_at(flew_sections,x)
        y=cy-ry*math.sqrt(1-(zoff/rz)**2)
        dot=ellipsoid('Whisker root',(sign*x,y,cz+zoff),(.0026,.0018,.0022),lambda x,y,z:C('#504b4c'),8,6)
        follicles.append(dot)
    bpy.ops.object.select_all(action='DESELECT')
    for dot in follicles:dot.select_set(True)
    bpy.context.view_layer.objects.active=follicles[0]
    bpy.ops.object.join()
    facial.append(bpy.context.object)

# Corneas occupy real almond-shaped openings. The lid loops grow continuously
# out into the eye socket, and roll over the cornea for a blink.
for side,suffix in [(1,'L'),(-1,'R')]:
    cx,cz=side*.187,.995
    def eye_surface(x,z):
        dx=(x-cx)/.055
        dz=(z-cz-.10*side*(x-cx))/.036
        return eye_plane(x,z)-.002-.019*max(0,1-dx*dx-dz*dz)
    def aperture(a):
        co,si=math.cos(a),math.sin(a)
        return cx+.055*co,cz+(.033 if si>0 else .036)*si*(1-.12*co*co)+side*.0055*co
    def iris_color(x,y,z):
        u,v=(x-cx)/.041,(z-cz)/.039
        r=math.hypot(u,v)
        amber=lerp3(C('#715644'),C('#9a7752'),.40+.17*math.sin(math.atan2(v,u)*37+r*15))
        amber=lerp3(amber,C('#3d302b'),smoothstep(.81,1.02,r))
        color=lerp3(C('#262327'),amber,smoothstep(.67,.79,r))
        glint=gauss(x,z,cx-.014,cz+.019,.007,.006)+.5*gauss(x,z,cx+.013,cz+.011,.003,.003)
        return lerp3(color,C('#fff5d8'),min(1,glint*1.25))
    rows=[]
    for k in range(1,24):
        r=k/23
        row=[]
        for j in range(80):
            x,z=aperture(j*math.tau/80)
            x,z=cx+(x-cx)*r,cz+(z-cz)*r
            row.append((x,eye_surface(x,z),z))
        rows.append(row)
    eye=rings('Amber cornea '+suffix,rows,iris_color,MAT_EYE)
    facial.append(eye)
    rows=[]
    for ring in range(8):
        v=ring/7
        row=[]
        for j in range(80):
            a=j*math.tau/80
            x,z=aperture(a)
            x+=.024*v*math.cos(a)
            z+=(.033 if math.sin(a)>0 else .029)*v*math.sin(a)
            innerx,innerz=aperture(a)
            y=(1-v)*(eye_surface(innerx,innerz)-.002)+v*(face_depth(x,z)+.003)-.0035*math.sin(v*math.pi)
            row.append((x,y,z))
        rows.append(row)
    # Open annulus; capping this surface would cover the eye.
    faces=[(k*80+j,k*80+(j+1)%80,(k+1)*80+(j+1)%80,(k+1)*80+j) for k in range(7) for j in range(80)]
    points=[p for row in rows for p in row]
    def rim_color(x,y,z):
        r=math.hypot((x-cx)/.053,(z-cz-side*.005*(x-cx)/.053)/.039)
        return lerp3(C('#493c3d'),pigment(x,y,z),smoothstep(1.10,1.78,r))
    rim=mesh_object('Lid margin and orbit '+suffix,points,faces,rim_color)
    # Only the wet lid margin is dark. The broad surrounding folds share the
    # face's UVs all the way across the boundary with the brow and temple.
    portrait_uv(rim)
    rim.data.materials.append(MAT_BODY)
    set_colors(rim,lambda x,y,z:C('#493e3c'))
    for poly in rim.data.polygons:
        if max(poly.vertices)<2*80:poly.material_index=1
    material_boundary_colors(rim,0)
    # Force outward normals on the open front-facing skin.
    if sum(f.normal.y for f in rim.data.polygons)>0:
        rim.data.flip_normals()
    facial.append(rim)

# Rolled pinnae. A front bowl turns into the back of the ear around its rim.
# The two ears lean at slightly different angles in both supplied photographs.
for side,suffix in [(1,'L'),(-1,'R')]:
    tilt=.031 if side>0 else .051
    def ear_point(r,a,offset):
        s,c=math.sin(a),math.cos(a)
        t=r*s
        # Draw the upper rim and its inner folds toward the same rounded tip.
        tip = smoothstep(.22, 1.0, t)
        x=side*(.184+tilt*(t+.7))+r*.102*c*(1+.17*s)*(1-.18*tip)
        z=1.184+r*.181*s+side*.005+.006*tip
        y=-.534+.063*t+side*.32*(x-side*.184)+offset
        return (x,y,z)
    layers=[(.012,.026),(.18,.029),(.33,.023),(.47,.010),(.59,-.007),
            (.69,-.028),(.79,-.043),(.88,-.052),(.96,-.049),(1,-.034),
            (1.005,-.016),(.97,.001),(.87,.018),(.65,.035),(.32,.047),(.025,.051)]
    rows=[]; colors=[]
    for k,(r,offset) in enumerate(layers):
        row=[]
        for j in range(72):
            a=math.tau*j/72
            # Inner crus curves up from the central base; a shallower outer fold
            # branches across the lower half of the cup.
            x,y,z=ear_point(r,a,offset)
            dy=.022*gauss(side*x,z,.166,1.138,.034,.050)+.015*gauss(side*x,z,.223,1.155,.026,.045)
            if k<=8:y-=dy
            row.append((x,y,z))
            if k<8:
                inner=lerp3(C('#6c5556'),C('#bf9289'),smoothstep(1.085,1.269,z)*.82+min(.14,dy*5))
                colors.append(lerp3(inner,pigment(x,y,z),smoothstep(.65,.91,r)))
            else:colors.append(pigment(x,y,z))
        rows.append(row)
    ear=rings('Pinna '+suffix,rows,body_paint)
    for ix,rgb in enumerate(colors):ear.data.color_attributes['Col'].data[ix].color=(*rgb,1)
    # Use two UV charts in the same packed atlas. The bowl contains pigment
    # sampled inside the ear; the rolled edge and outer ear carry coat grain.
    ear.data.materials.append(mat_portrait)
    uv=ear.data.uv_layers.new(name='Pinna bowl')
    for poly in ear.data.polygons:
        if max(poly.vertices)>=8*72:continue
        poly.material_index=1
        for loop in poly.loop_indices:
            ix=ear.data.loops[loop].vertex_index
            r=layers[ix//72][0]
            a=(ix%72)*math.tau/72
            u=.5+.48*side*r*math.cos(a)
            v=.50+.48*r*math.sin(a)
            uv.data[loop].uv=((704+u*255)/1024,1-(1-v)*383/512)
    material_boundary_colors(ear,1)
    facial.append(ear)

    # The antitragus rises from the outer base and rolls into the pinna.
    rows=[]
    for i in range(31):
        t=i/30
        cx=side*(.222+.038*math.sin(t*2.5))
        cy=-.560+.032*t
        cz=1.071+.101*t
        rad=.002+.018*math.sin(t*math.pi)**.75
        rows.append([(cx+rad*math.cos(j*math.tau/20),cy+rad*.73*math.sin(j*math.tau/20),cz)
                     for j in range(20)])
    facial.append(rings('Ear cartilage '+suffix,rows,
                        lambda x,y,z:lerp3(pigment(x,y,z),C('#927573'),.35)))

# The reference harness has a dorsal grip and a fabric chest panel. Straps
# follow the rib sections, and adjacent edge rows carry the lighter binding.
def cloth_color(x,y,z):
    return C('#ba3e4a')
cloth_parts=[]
def strap(name,rows,edge=True):
    n=len(rows[0])
    faces=[(i*n+j,i*n+j+1,(i+1)*n+j+1,(i+1)*n+j) for i in range(len(rows)-1) for j in range(n-1)]
    obj=mesh_object(name,[p for row in rows for p in row],faces,cloth_color)
    for v in obj.data.vertices:
        j=v.index%n
        color=C('#e59493') if edge and j in (1,n-2) else C('#772e3c') if j in (0,n-1) else C('#bd4056')
        obj.data.color_attributes['Col'].data[v.index].color=(*color,1)
    obj.data.materials[0].use_backface_culling=False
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

def sternum(x,z):
    hit,_,_,_=skin_surface.ray_cast(Vector((x,-1.3,z)),Vector((0,1,0)),1.7)
    return (x,hit.y-.010,z)

# Two bound straps fork around the white flash and meet over the breastbone.
for side in [-1,1]:
    rows=[]
    for i in range(29):
        t=i/28
        z=.41+.36*t
        mid=.018+.181*t
        half=.021+.012*math.sin(math.pi*t)
        rows.append([sternum(side*(mid+(j/8-.5)*2*half),z) for j in range(9)])
    strap('Y harness chest webbing',rows)
# Continue each breast strap over the shoulder to the dorsal saddle. The
# search direction turns forward at the neck so it cannot hit a front paw.
for side in [-1,1]:
    rows=[]
    for i in range(39):
        t=i/38
        x=.073+.126*math.sin(t*math.pi/2)
        y=-.151-.332*t
        z=.912-.142*t*t
        outward=Vector((side*.53*math.sin(t*math.pi),-t,1-t)).normalized()
        row=[]
        for j in range(9):
            across=(j/8-.5)*.066
            start=Vector((side*(x+across),y,z))+outward
            hit,_,_,_=skin_surface.ray_cast(start,-outward,1.65)
            row.append(tuple(hit+outward*.011))
        rows.append(row)
    strap('Shoulder binding',rows)
rows=[]
for i in range(81):
    a=i*math.tau/80
    rows.append([girth(.064+(j/8-.5)*.069,a,.015+.002*math.sin(j*math.pi/8)) for j in range(9)])
strap('Rib strap',rows)
rows=[]
for i in range(37):
    t=i/36
    y=-.315+.424*t
    span=.39+.24*(.5+.5*math.cos(t*math.tau))
    rows.append([girth(y,span*(j/12-1),.025) for j in range(25)])
strap('Saddle with bound edges',rows)
# Raised handle is a flattened fabric loop with daylight beneath it.
rows=[]
for i in range(45):
    t=i/44
    y=-.247+.306*t
    z=girth(y,0,.026)[2]+.071*math.sin(math.pi*t)**.8
    rows.append([((j/8-.5)*.061,y,z+.004*math.sin(j*math.pi/8)) for j in range(9)])
strap('Harness handle',rows)
# Twist and stitching are visible from the trailing camera.
for side in [-1,1]:
    rows=[]
    for i in range(19):
        t=i/18;y=-.294+.373*t
        a=side*(1.09+.15*math.sin(math.pi*t))
        # Lie flat on the coat, rising only to pass over the rib strap.
        lift=.008+.010*smoothstep(-.01,.03,y)
        rows.append([girth(y,a+(j/6-.5)*.17,lift) for j in range(7)])
    strap('Side tape',rows)
    for offset in [-.025,.025]:
        rows=[]
        for i in range(11):
            a=side*(1.02+i*.022)
            rows.append([girth(.048+offset+j*.002,a,.024) for j in range(5)])
        buckle=mesh_object('Gunmetal slide',[p for row in rows for p in row],
             [(i*5+j,i*5+j+1,(i+1)*5+j+1,(i+1)*5+j) for i in range(10) for j in range(4)],
             lambda x,y,z:C('#6d7172'))
        cloth_parts.append(buckle)

# ================================================================ skeleton
# Joint centres sit inside the sculpt: the point of the shoulder in front of
# the brisket, the elbow tucked under it, a short forearm to the carpus; on the
# hind leg the hip socket, the forward stifle and the high, set-back hock.
from mathutils import Matrix
from mathutils.bvhtree import BVHTree
import numpy as np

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


def ear_axis(suffix):
    """Base and tip of a pinna, measured on the sculpt."""
    points = [v.co.copy() for v in bpy.data.objects['Pinna '+suffix].data.vertices]
    low = min(p.z for p in points)
    base = [p for p in points if p.z < low+.03]
    return sum(base, Vector())/len(base) - Vector((0, 0, .02)), max(points, key=lambda p: p.z)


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


TAIL_ROOT = Vector((.025, .532, .715))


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
    tail = smoothstep(.11, .065, (co-TAIL_ROOT).length)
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


skin_table = relax_weights(dog.data, [skin_weights(v.co) for v in dog.data.vertices], 4)
write_weights(dog, skin_table)

# The face, ears and jowls are separate sculpted surfaces with their own bones.
for part in facial:
    points = [v.co for v in part.data.vertices]
    side = 'L' if sum(p.x for p in points) >= 0 else 'R'
    if part.name.startswith(('Lower jaw', 'Gumline', 'Tongue blade')):
        table = [{'jaw': 1.} for _ in points]
    elif part.name.startswith(('Upper lip', 'Whisker root')):
        table = []
        for p in points:
            flew = smoothstep(.93, .84, p.z)*smoothstep(.03, .12, abs(p.x))
            table.append({'jowl.'+side: flew, 'head': 1-flew})
    elif part.name.startswith(('Pinna', 'Ear cartilage')):
        base, tip = HEADS['ear.'+side].z, TAILS['eartip.'+side].z
        table = []
        for p in points:
            h = (p.z-base)/(tip-base)
            upper, skull = smoothstep(.35, .65, h), 1-smoothstep(.04, .16, h)
            table.append({'eartip.'+side: upper, 'head': skull, 'ear.'+side: max(0., 1-upper-skull)})
    else:
        table = [{'head': 1.} for _ in points]
    write_weights(part, table)

# Harness pieces take the blended weights of the skin under each vertex.
skin_points = [v.co.copy() for v in dog.data.vertices]
skin_faces = [p.vertices[:] for p in dog.data.polygons]
skin_tree = BVHTree.FromPolygons(skin_points, skin_faces)
for strap_part in cloth_parts:
    table = []
    for v in strap_part.data.vertices:
        hit, _, face, _ = skin_tree.find_nearest(v.co)
        mixed = {}
        for corner in skin_faces[face]:
            share = 1/max(.002, (skin_points[corner]-hit).length)**2
            for bone, w in skin_table[corner].items():
                mixed[bone] = mixed.get(bone, 0.) + share*w
        table.append(mixed)
    write_weights(strap_part, table)

for part in [dog] + facial + cloth_parts:
    part.parent = arm
    part.modifiers.new("Armature", 'ARMATURE').object = arm


# ================================================================ facial controls
# Shape keys named for the game: Blink_L/R, Squint, Attentive, Pant, JowlLift.
def add_shape(obj, name, offsets):
    if not obj.data.shape_keys:
        obj.shape_key_add(name='Basis')
    key = obj.shape_key_add(name=name, from_mix=False)
    key.value = 0.
    for v, point in zip(obj.data.vertices, key.data):
        point.co = v.co + Vector(offsets(v.index, v.co))


def objects(prefix):
    return [o for o in facial if o.name.startswith(prefix)]


for rim in objects('Lid margin and orbit'):
    ring_size = 80
    co = [v.co.copy() for v in rim.data.vertices]

    def lids(index, _, upper_share=1., lower_share=1., raise_brow=0.):
        ring, j = divmod(index, ring_size)
        a = math.tau*j/ring_size
        across = math.sqrt(max(0., 1-math.cos(a)**2))
        upper = co[j] if math.sin(a) > 0 else co[(ring_size-j) % ring_size]
        lower = co[(ring_size-j) % ring_size] if math.sin(a) > 0 else co[j]
        gap = upper.z-lower.z
        fade = (1-ring/7)**1.4
        if math.sin(a) > 0:     # upper lid rolls down over the cornea
            dz = upper_share*(-.80*gap-.003) + raise_brow*(.006*fade + .004*ring/7)*across
            return (0, upper_share*-.026*across*fade, dz*fade if not raise_brow else dz)
        return (0, lower_share*-.004*across*fade, lower_share*(.20*gap+.003)*fade)

    side = rim.name[-1]
    add_shape(rim, 'Blink_'+side, lids)
    add_shape(rim, 'Squint', lambda i, p: lids(i, p, .30, 1.6))
    add_shape(rim, 'Attentive', lambda i, p: lids(i, p, 0., 0., 1.))

HINGE = Vector((0, -.60, .80))
GAPE = Matrix.Rotation(math.radians(14), 3, 'X')


def gape(p):
    return GAPE @ (p-HINGE) + HINGE - p


for part in objects('Lower jaw') + objects('Gumline'):
    add_shape(part, 'Pant', lambda i, p: gape(p))
for part in objects('Tongue blade'):
    def lolling(i, p):
        out = smoothstep(-.70, -.86, p.y)
        return gape(p) + Vector((0, -.095*out, -.035*out*out))
    add_shape(part, 'Pant', lolling)
for part in objects('Oral vault'):
    add_shape(part, 'Pant', lambda i, p: Vector((0, 0, gape(p).z*.9*smoothstep(.80, .755, p.z))))


def smile(i, p):
    lift = .040*smoothstep(.04, .22, abs(p.x))*smoothstep(.90, .80, p.z)
    return (math.copysign(.15*lift, p.x), .25*lift, lift)


for part in objects('Upper lip') + objects('Whisker root'):
    add_shape(part, 'JowlLift', smile)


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
NOSE = Vector((0, -.96, .90))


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
    used_tex_xform = False
    # Check if any accessor shares a bufferView with another accessor before rewriting.
    bv_refs = {}
    for ai, a in enumerate(g['accessors']):
        if 'bufferView' in a:
            bv_refs.setdefault(a['bufferView'], []).append(ai)

    # Track UV scale per material so KHR_texture_transform stays consistent across primitives.
    mat_uv_scale = {}
    for mesh in g.get('meshes', []):
        for prim in mesh.get('primitives', []):
            attrs = prim.get('attributes', {})
            mi = prim.get('material')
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
                    elif mi is not None and max(abs(lo), abs(hi)) <= 4.0:
                        scale = 4.0
                        if mi in mat_uv_scale and mat_uv_scale[mi] != scale:
                            continue
                        mat_uv_scale[mi] = scale
                        q = np.clip(np.round((v / scale) * 32767.0), -32767, 32767).astype('<i2')
                        bv_bytes[bvi] = q.tobytes()
                        a['componentType'], a['normalized'] = 5122, True
                        a.pop('min', None); a.pop('max', None)
                        g['bufferViews'][bvi].pop('byteStride', None)
                        used_quant = True
                        used_tex_xform = True

    for mi, scale in mat_uv_scale.items():
        pbr = g['materials'][mi].get('pbrMetallicRoughness', {})
        bct = pbr.get('baseColorTexture')
        if bct is not None:
            bct.setdefault('extensions', {})['KHR_texture_transform'] = {'scale': [scale, scale]}

    for ext, active in (('KHR_mesh_quantization', used_quant), ('KHR_texture_transform', used_tex_xform)):
        if active:
            for key in ('extensionsUsed', 'extensionsRequired'):
                lst = g.setdefault(key, [])
                if ext not in lst:
                    lst.append(ext)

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
sys.path.insert(0, os.path.join(ROOT, "art"))
import pack_glb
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
