import struct
import sys
from functools import lru_cache
from pathlib import Path

import numpy as np
import pytest

ROOT = Path(__file__).resolve().parents[1]
GLB = ROOT / 'assets/tsuki.glb'
sys.path.insert(0, str(ROOT / 'art'))

import pack_glb  # noqa: E402

CLIPS = ['idle', 'walk', 'trot', 'run', 'brake', 'turn', 'sit', 'rise', 'jump', 'land', 'sniff', 'discover']
COMPONENTS = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}
TYPES = {5126: np.float32, 5125: np.uint32, 5123: np.uint16, 5122: np.int16, 5121: np.uint8, 5120: np.int8}


class Model:
    """A small glTF reader that poses the skinned mesh the way three.js does."""

    def __init__(self, path):
        self.gltf, self.views = pack_glb.read(path)
        self.nodes = self.gltf['nodes']
        self.parent = {child: i for i, node in enumerate(self.nodes) for child in node.get('children', [])}
        self.clips = {a['name']: a for a in self.gltf['animations']}

    def accessor(self, index):
        info = self.gltf['accessors'][index]
        kind, width = TYPES[info['componentType']], COMPONENTS[info['type']]
        values = np.frombuffer(self.views[info['bufferView']], kind).reshape(info['count'], width)
        if info.get('normalized'):
            values = np.maximum(values / np.iinfo(kind).max, -1.0)
        return values.astype(np.float64)

    def local(self, clip, time):
        trs = [dict(t=np.array(n.get('translation', [0, 0, 0]), float),
                    r=np.array(n.get('rotation', [0, 0, 0, 1]), float),
                    s=np.array(n.get('scale', [1, 1, 1]), float)) for n in self.nodes]
        if clip:
            animation = self.clips[clip]
            for channel in animation['channels']:
                sampler = animation['samplers'][channel['sampler']]
                mode = sampler.get('interpolation', 'LINEAR')
                assert mode in ('LINEAR', 'STEP')
                times = self.accessor(sampler['input'])[:, 0]
                values = self.accessor(sampler['output'])
                k = int(np.clip(np.searchsorted(times, time) - 1, 0, len(times) - 2))
                u = float(np.clip((time - times[k]) / (times[k + 1] - times[k]), 0, 1))
                if mode == 'STEP':
                    u = float(time >= times[k + 1])
                a, b = values[k], values[k + 1]
                path = channel['target']['path']
                if path == 'rotation':
                    b = b if np.dot(a, b) >= 0 else -b
                    value = a + (b - a) * u
                    value /= np.linalg.norm(value)
                elif path in ('translation', 'scale'):
                    value = a + (b - a) * u
                else:
                    continue
                trs[channel['target']['node']][path[0]] = value
        return [compose(**item) for item in trs]

    def world(self, clip=None, time=0.):
        local = self.local(clip, time)
        out = {}

        def resolve(i):
            if i not in out:
                out[i] = local[i] if i not in self.parent else resolve(self.parent[i]) @ local[i]
            return out[i]
        return [resolve(i) for i in range(len(self.nodes))]

    def node(self, name):
        return next(i for i, n in enumerate(self.nodes) if n['name'] == name)

    @lru_cache
    def skin_mesh(self, name):
        node = self.nodes[self.node(name)]
        part = self.gltf['meshes'][node['mesh']]['primitives'][0]
        skin = self.gltf['skins'][node['skin']]
        return (self.accessor(part['attributes']['POSITION']), self.accessor(part['attributes']['JOINTS_0']).astype(int),
                self.accessor(part['attributes']['WEIGHTS_0']), skin['joints'],
                self.accessor(skin['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1))

    def pose(self, mesh, clip=None, time=0., only=None):
        positions, joints, weights, joint_nodes, inverse = self.skin_mesh(mesh)
        if only is not None:
            positions, joints, weights = positions[only], joints[only], weights[only]
        world = self.world(clip, time)
        palette = np.array([world[n] for n in joint_nodes]) @ inverse
        blended = np.einsum('vk,vkij->vij', weights, palette[joints])
        return np.einsum('vij,vj->vi', blended, np.c_[positions, np.ones(len(positions))])[:, :3]

    def times(self, clip):
        """Every key plus every half frame, so poses between keys are checked too."""
        keys = np.concatenate([self.accessor(s['input'])[:, 0] for s in self.clips[clip]['samplers']])
        return np.unique(np.round(np.concatenate([keys, np.arange(0, keys.max(), 1 / 48)]), 5))


def compose(t, r, s):
    x, y, z, w = r
    rotation = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                         [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                         [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
    out = np.eye(4)
    out[:3, :3] = rotation * s
    out[:3, 3] = t
    return out


@pytest.fixture(scope='module')
def model():
    return Model(GLB)


@pytest.fixture(scope='module')
def paws(model):
    """The four paws of the body skin: every vertex within 13 cm of the ground at rest."""
    rest = model.pose('Tsuki')
    low = np.flatnonzero(rest[:, 1] < .13)
    corners = {(sx, sz): low[(np.sign(rest[low, 0]) == sx) & (np.sign(rest[low, 2]) == sz)]
               for sx in (-1, 1) for sz in (-1, 1)}
    assert all(len(v) > 50 for v in corners.values())
    return corners


def lowest(model, clip, time, paws):
    every = np.concatenate(list(paws.values()))
    heights = model.pose('Tsuki', clip, time, every)[:, 1]
    out, start = {}, 0
    for corner, verts in paws.items():
        out[corner] = heights[start:start + len(verts)].min()
        start += len(verts)
    return out


def test_exported_rest_pose(model):
    """A neutral expression and a torso harness in the standalone asset."""
    for item in model.gltf['meshes'] + model.nodes:
        assert not any(item.get('weights', [])), item['name']
    harness = [node for node in model.nodes if node['name'].startswith(
        ('Rib strap', 'Shoulder binding', 'Y harness chest webbing', 'Rose canvas band'))]
    assert harness
    for node in harness:
        for part in model.gltf['meshes'][node['mesh']]['primitives']:
            positions = model.gltf['accessors'][part['attributes']['POSITION']]
            assert positions['min'][1] > .24, node['name']


def test_head_is_as_tall_as_it_is_wide(model):
    skin = model.pose('Cranium, stop and cheek folds')
    middle = skin[np.abs(skin[:, 0]) < .03]
    ratio = np.ptp(skin[:, 0]) / np.ptp(middle[:, 1])
    assert .93 < ratio < 1.07, ratio


def test_rig_contract(model):
    assert set(model.clips) == set(CLIPS)
    faces = {name for mesh in model.gltf['meshes'] for name in mesh.get('extras', {}).get('targetNames', [])}
    assert {'Pant', 'PantArc', 'JowlLift', 'Smirk', 'MouthDown', 'Attentive', 'Squint', 'Beam', 'Worry',
            *(name + side for name in ('Blink', 'BlinkArc', 'BrowUp') for side in ('_L', '_R'))} <= faces
    for mesh in model.gltf['meshes']:
        for part in mesh['primitives']:
            assert 'JOINTS_1' not in part['attributes'], mesh['name']
    rest = model.pose('Tsuki')
    assert abs(rest[:, 1].min()) < .002
    nose = rest[rest[:, 1] > .5][:, 2].max()
    assert nose > .4 and abs(rest[:, 0].mean()) < .02


def test_committed_models_are_packed(tmp_path):
    for name in ('town', 'tsuki'):
        committed = (ROOT / f'assets/{name}.glb').read_bytes()
        copy = tmp_path / f'{name}.glb'
        copy.write_bytes(committed)
        pack_glb.pack(copy)
        assert copy.read_bytes() == committed, f'run uv run art/pack_glb.py assets/{name}.glb, then uv run build.py'


def image_dimensions(data, mime_type):
    if mime_type == 'image/png':
        return struct.unpack_from('>II', data, 16)
    if mime_type == 'image/webp':
        assert data[:4] == b'RIFF' and data[8:12] == b'WEBP'
        chunk = data[12:16]
        if chunk == b'VP8 ':
            w, h = struct.unpack_from('<HH', data, 26)
            return w & 0x3FFF, h & 0x3FFF
        if chunk == b'VP8L':
            bits = struct.unpack_from('<I', data, 21)[0]
            return (bits & 0x3FFF) + 1, ((bits >> 14) & 0x3FFF) + 1
        if chunk == b'VP8X':
            return int.from_bytes(data[24:27], 'little') + 1, int.from_bytes(data[27:30], 'little') + 1
    raise AssertionError(f'Unsupported image format: {mime_type}')


def test_forehead_preserves_portrait_texel_density(model):
    """At the front of the exported skull the wrap must resolve the original folds."""
    node = model.nodes[model.node('Cranium, stop and cheek folds')]
    part = model.gltf['meshes'][node['mesh']]['primitives'][0]
    paint = model.gltf['materials'][part['material']]['pbrMetallicRoughness']['baseColorTexture']
    tex = model.gltf['textures'][paint['index']]
    src = tex.get('extensions', {}).get('EXT_texture_webp', {}).get('source', tex.get('source'))
    image = model.gltf['images'][src]
    assert image['mimeType'] in ('image/png', 'image/webp')
    width, height = image_dimensions(model.views[image['bufferView']], image['mimeType'])
    points = model.accessor(part['attributes']['POSITION'])
    uv = model.accessor(part['attributes']['TEXCOORD_0'])
    front = np.flatnonzero(points[:, 2] > .65)

    def nearest(x, y):
        return front[np.argmin(np.sum((points[front, :2] - [x, y]) ** 2, axis=1))]

    left, right = nearest(-.08, 1.035), nearest(.08, 1.035)
    low, high = nearest(0, 1.), nearest(0, 1.10)
    # The original frontal chart covers 0.67 by 0.477 model units in 640 by 448 texels.
    assert width * abs(uv[right, 0] - uv[left, 0]) >= (points[right, 0] - points[left, 0]) * 640 / .67
    assert height * abs(uv[high, 1] - uv[low, 1]) >= (points[high, 1] - points[low, 1]) * 448 / .477


@pytest.mark.parametrize('clip', CLIPS)
def test_paws_stay_on_or_above_the_ground(model, paws, clip):
    for time in model.times(clip):
        heights = lowest(model, clip, time, paws)
        assert min(heights.values()) > -.004, (clip, round(time, 3), heights)


def test_every_clip_starts_on_the_same_ground(model, paws):
    contact = {clip: min(lowest(model, clip, 0., paws).values()) for clip in CLIPS}
    assert max(contact.values()) - min(contact.values()) < .004, contact
    assert all(abs(h) < .004 for h in contact.values()), contact


@pytest.mark.parametrize('gait', ['walk', 'trot'])
def test_grounded_gaits_keep_contact_throughout_the_cycle(model, paws, gait):
    for time in model.times(gait):
        contact = min(lowest(model, gait, time, paws).values())
        assert abs(contact) < .004, (gait, time, contact)


@pytest.mark.parametrize('gait', ['walk', 'trot', 'run'])
def test_planted_paws_keep_pace_with_the_stride(model, paws, gait):
    """The game scales each gait so one cycle covers its stride: a planted paw must slide
    back at exactly that rate, which keeps it still on the ground in the world."""
    stride = next(n['extras'][gait + 'Stride'] for n in model.nodes if gait + 'Stride' in n.get('extras', {}))
    end = model.times(gait)[-1]
    speed = stride / end
    times = np.arange(0, end + 1e-6, 1 / 24)
    rest = model.pose('Tsuki')
    checked = 0
    for corner, verts in paws.items():
        sole = verts[rest[verts, 1] < .03]
        track = [model.pose('Tsuki', gait, t, sole) for t in times]
        for (t0, a), (t1, b) in zip(zip(times, track), zip(times[1:], track[1:])):
            flat = a[:, 1].min() < .0015 and b[:, 1].min() < .0015 and abs(a[:, 1].mean() - b[:, 1].mean()) < .0005
            if flat:
                moved = (b[:, 2].mean() - a[:, 2].mean()) / (t1 - t0)
                assert abs(moved + speed) < .06 * speed, (gait, corner, round(t0, 3), moved, -speed)
                checked += 1
    assert checked > 8


def test_sit_lowers_the_haunches_onto_the_ground(model, paws):
    pelvis = model.node('pelvis')
    end = model.times('sit')[-1]
    standing = model.world('idle', 0.)[pelvis][1, 3]
    sitting = model.world('sit', end)[pelvis][1, 3]
    assert sitting < standing - .2
    body = model.pose('Tsuki', 'sit', end)
    rest = model.pose('Tsuki')
    rump = body[(rest[:, 2] < -.30) & (rest[:, 1] > .30)]
    assert rump[:, 1].min() < .03
    planted = lowest(model, 'sit', end, paws)
    assert all(abs(h) < .012 for h in planted.values()), planted


@pytest.mark.parametrize('clip', ['sniff', 'discover'])
@pytest.mark.parametrize('side', ['L', 'R'])
def test_ears_stay_upright_while_sniffing_and_discovering(model, clip, side):
    """The bat ears stand up while the head dips; the old rig swung them out to about 30 degrees."""
    mesh = 'Pinna ' + side
    rest = model.pose(mesh)
    tip = np.argmax(rest[:, 1])
    base = np.flatnonzero(rest[:, 1] < np.percentile(rest[:, 1], 10))
    for time in model.times(clip):
        posed = model.pose(mesh, clip, time)
        ear = posed[tip] - posed[base].mean(axis=0)
        elevation = np.degrees(np.arcsin(ear[1] / np.linalg.norm(ear)))
        assert elevation > 45, (clip, round(float(time), 3), round(float(elevation), 1))
