# /// script
# requires-python = ">=3.10"
# dependencies = ["numpy"]
# ///
"""Repack exported GLBs so GitHub Pages' gzip can shrink them: uv run art/pack_glb.py assets/town.glb assets/tsuki.glb

Neighbouring vertices, indices and keyframes are close together, which gzip cannot
see in raw numbers. Store each stream as differences between neighbours, split into
byte planes, under the root extension TSUKI_planes. js/tsuki-models.js restores the
same bytes. The Blender exports call pack(); packing a packed file changes nothing.
"""
import json
import struct
import sys
import zlib
from pathlib import Path

import numpy as np

NAME = 'TSUKI_planes'
SIZE = {5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4}
WIDTH = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}


def encode(raw, size, width):
    words = np.frombuffer(raw, f'<u{size}').reshape(-1, width).T
    step = np.diff(words, prepend=np.zeros((width, 1), words.dtype)).astype(f'<i{size}')
    # Zigzag: a small step either way leaves the high bytes zero.
    zigzag = ((step << 1) ^ (step >> (8 * size - 1))).astype(f'<u{size}')
    return zigzag.copy('C').view(np.uint8).reshape(width, -1, size).transpose(0, 2, 1).tobytes()


def decode(raw, size, width):
    zigzag = np.frombuffer(raw, np.uint8).reshape(width, size, -1).transpose(0, 2, 1).copy().view(f'<u{size}')[..., 0]
    step = (zigzag >> 1) ^ (0 - (zigzag & 1)).astype(zigzag.dtype)
    return np.cumsum(step, axis=1, dtype=zigzag.dtype).T.tobytes()


def read(path):
    """The glTF JSON and the plain bytes of each buffer view."""
    data = Path(path).read_bytes()
    size = struct.unpack_from('<I', data, 12)[0]
    gltf, binary = json.loads(data[20:20 + size]), data[28 + size:]
    views = [binary[v['byteOffset']:v['byteOffset'] + v['byteLength']] for v in gltf['bufferViews']]
    codes = gltf.get('extensions', {}).get(NAME, {}).get('views', [])
    for i, code in enumerate(codes):
        if code:
            views[i] = decode(views[i], *divmod(code, 10))
    return gltf, views


def pack(path):
    gltf, views = read(path)
    codes = [0] * len(views)
    for a in gltf['accessors']:
        if a['type'] not in WIDTH:
            continue
        code = SIZE[a['componentType']] * 10 + WIDTH[a['type']]
        if 'bufferView' in a:
            codes[a['bufferView']] = code
        if 'sparse' in a:
            codes[a['sparse']['indices']['bufferView']] = SIZE[a['sparse']['indices']['componentType']] * 10 + 1
            codes[a['sparse']['values']['bufferView']] = code
    binary = b''
    for i, (view, raw) in enumerate(zip(gltf['bufferViews'], views)):
        # Pigment and flat shading repeat exactly, which gzip already handles best as they are.
        planes = encode(raw, *divmod(codes[i], 10)) if codes[i] else raw
        if len(zlib.compress(raw)) <= len(zlib.compress(planes)):
            planes, codes[i] = raw, 0
        view['byteOffset'], view['byteLength'] = len(binary), len(raw)
        binary += planes + bytes(-len(raw) % 4)
    gltf['buffers'][0]['byteLength'] = len(binary)
    gltf.setdefault('extensions', {})[NAME] = {'views': codes}
    for key in ('extensionsUsed', 'extensionsRequired'):
        gltf[key] = sorted({*gltf.get(key, []), NAME})
    text = json.dumps(gltf, separators=(',', ':')).encode()
    text += b' ' * (-len(text) % 4)
    Path(path).write_bytes(struct.pack('<4sII', b'glTF', 2, 28 + len(text) + len(binary))
                           + struct.pack('<I4s', len(text), b'JSON') + text
                           + struct.pack('<I4s', len(binary), b'BIN\0') + binary)


if __name__ == '__main__':
    for name in sys.argv[1:]:
        pack(name)
