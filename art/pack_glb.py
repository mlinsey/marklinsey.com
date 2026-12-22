# /// script
# requires-python = ">=3.10"
# dependencies = ["numpy"]
# ///
"""Shrink exported GLBs for the web: uv run art/pack_glb.py assets/town.glb assets/tsuki.glb

First drop precision that no screen shows. Then store each stream as whole-number
differences between neighbours, split into byte planes, because gzip (which GitHub
Pages applies) cannot see that neighbouring vertices, indices and keyframes are close
together. js/tsuki-models.js undoes the second step. The Blender exports call pack();
packing a packed file changes nothing.
"""
import json
import re
import struct
import sys
import zlib
from pathlib import Path

import numpy as np

NAME = 'TSUKI_planes'
TYPES = {5120: '<i1', 5121: '<u1', 5122: '<i2', 5123: '<u2', 5126: '<f4'}
WIDTH = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}
# js/tsuki-actor.js seeds each guard hair with its exact root position, so rounding
# these meshes would redraw the coat.
COAT = re.compile('Ribcage|Cranium|Pinna')


def encode(raw, size, width, bits=0):
    if bits:
        raw = np.round(np.frombuffer(raw, '<f4') * 2.0**bits).astype('<i4').tobytes()
    words = np.frombuffer(raw, f'<u{size}').reshape(-1, width).T
    step = np.diff(words, prepend=np.zeros((width, 1), words.dtype)).astype(f'<i{size}')
    # Zigzag: a small step either way leaves the high bytes zero.
    zigzag = ((step << 1) ^ (step >> (8 * size - 1))).astype(f'<u{size}')
    return zigzag.copy('C').view(np.uint8).reshape(width, -1, size).transpose(0, 2, 1).tobytes()


def decode(raw, size, width, bits=0):
    zigzag = np.frombuffer(raw, np.uint8).reshape(width, size, -1).transpose(0, 2, 1).copy().view(f'<u{size}')[..., 0]
    step = (zigzag >> 1) ^ (0 - (zigzag & 1)).astype(zigzag.dtype)
    raw = np.cumsum(step, axis=1, dtype=zigzag.dtype).T.tobytes()
    return (np.frombuffer(raw, '<i4') / 2.0**bits).astype('<f4').tobytes() if bits else raw


def read(path):
    """The glTF JSON and the plain bytes of each buffer view."""
    data = Path(path).read_bytes()
    size = struct.unpack_from('<I', data, 12)[0]
    gltf, binary = json.loads(data[20:20 + size]), data[28 + size:]
    views = []
    for view in gltf['bufferViews']:
        raw = binary[view['byteOffset']:view['byteOffset'] + view['byteLength']]
        plan = view.pop('extensions', {}).get(NAME)
        views.append(decode(raw, **plan) if plan else raw)
    return gltf, views


def simplify(gltf, views):
    """Drop what no screen shows, and return the binary places to keep for each float accessor."""
    accessors, bits = gltf['accessors'], {}

    def quantize(index, component, step=1):
        info = accessors[index]
        old, new = np.dtype(TYPES[info['componentType']]), np.dtype(TYPES[component])
        if old.itemsize < new.itemsize:
            return
        values, top = np.frombuffer(views[info['bufferView']], old), np.iinfo(new).max
        if old != new:
            values = values.astype(float) * top
        views[info['bufferView']] = np.clip(np.round(values / step) * step, -top, top).astype(new).tobytes()
        info['componentType'], info['normalized'] = component, True

    for mesh in gltf['meshes']:
        for part in mesh['primitives']:
            attributes = part['attributes']
            quantize(attributes['NORMAL'], 5122, 64)
            if 'COLOR_0' in attributes:
                quantize(attributes['COLOR_0'], 5121)
            if mesh['name'] == 'TownGateway':
                # js/tsuki-gate.js lifts the roof and recomputes these.
                normals = accessors[attributes['NORMAL']]['bufferView']
                views[normals] = bytes(len(views[normals]))
            if not COAT.match(mesh['name']):
                bits.update({target['POSITION']: 14 for target in [attributes, *part.get('targets', [])]})
            elif 'indices' in part:
                view = accessors[part['indices']]['bufferView']
                triangles = np.frombuffer(views[view], '<u2').reshape(-1, 3)
                # Start each triangle at its lowest vertex, then sort: better for gzip and the GPU's vertex cache.
                turn = (triangles.argmin(axis=1)[:, None] + range(3)) % 3
                triangles = np.take_along_axis(triangles, turn, axis=1)
                views[view] = triangles[np.lexsort(triangles.T[::-1])].tobytes()
    for clip in gltf.get('animations', []):
        for sampler in clip['samplers']:
            bits[sampler['output']] = 17  # Exact times keep every clip's length.
    return bits


def pack(path):
    gltf, views = read(path)
    bits = simplify(gltf, views)
    plans = [None] * len(views)
    for i, info in enumerate(gltf['accessors']):
        if info['type'] not in WIDTH:
            continue
        size = np.dtype(TYPES[info['componentType']]).itemsize
        plan = {'size': size, 'width': WIDTH[info['type']]}
        if i in bits and info['componentType'] == 5126:
            plan['bits'] = bits[i]
            for key in {'min', 'max'} & {*info}:
                info[key] = [round(value * 2**bits[i]) / 2**bits[i] for value in info[key]]
        if 'bufferView' in info:
            plans[info['bufferView']] = plan
        if 'sparse' in info:
            indices = info['sparse']['indices']
            plans[indices['bufferView']] = {'size': np.dtype(TYPES[indices['componentType']]).itemsize, 'width': 1}
            plans[info['sparse']['values']['bufferView']] = plan
    binary = b''
    for view, raw, plan in zip(gltf['bufferViews'], views, plans):
        if plan:
            planes = encode(raw, **plan)
            # Pigment and flat shading repeat exactly, which gzip already handles best as they are.
            if 'bits' in plan or len(zlib.compress(planes)) < len(zlib.compress(raw)):
                raw, view['extensions'] = planes, {NAME: plan}
        view['byteOffset'], view['byteLength'] = len(binary), len(raw)
        binary += raw + bytes(-len(raw) % 4)
    gltf['buffers'][0]['byteLength'] = len(binary)
    for key in ('extensionsUsed', 'extensionsRequired'):
        gltf[key] = sorted({*gltf.get(key, []), NAME, 'KHR_mesh_quantization'})
    text = json.dumps(gltf, separators=(',', ':')).encode()
    text += b' ' * (-len(text) % 4)
    Path(path).write_bytes(struct.pack('<4sII', b'glTF', 2, 28 + len(text) + len(binary))
                           + struct.pack('<I4s', len(text), b'JSON') + text
                           + struct.pack('<I4s', len(binary), b'BIN\0') + binary)


if __name__ == '__main__':
    for name in sys.argv[1:]:
        pack(name)
