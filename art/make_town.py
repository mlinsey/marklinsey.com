"""Build the town model library. Run blender -b -P art/make_town.py.

Each object has its game pivot at its origin. The layout in town.blend is for
inspection. Select a connected island in Edit Mode to work on a single stave,
feather, shingle, etc. Export the open edited file with art/export_town.py.
"""

from pathlib import Path
from math import cos, sin, pi, tau
import runpy

import bpy
import bmesh
from mathutils import Vector

ART = Path(__file__).resolve().parent
bpy.ops.wm.read_factory_settings(use_empty=True)
paint = bpy.data.materials.new("Town enamel and pigment")
paint.use_nodes = True
pigment = paint.node_tree.nodes.new("ShaderNodeVertexColor")
pigment.layer_name = "Pigment"
paint.node_tree.links.new(
    pigment.outputs["Color"], paint.node_tree.nodes["Principled BSDF"].inputs["Base Color"]
)
paint.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.86

# Game coordinates throughout the pattern book: y is up and +z faces the street.
V = Vector
INK, IRON, JADE, MINT = "303940", "465656", "497976", "75a29a"
GOLD, BRASS, HONEY = "edc884", "a98354", "d0a069"
WALNUT, OAK, WOOD = "614739", "916448", "b28561"
IVORY, CLAY, ROSE = "eee0bf", "aa5547", "df8871"
STONE, SHALE, SAND = "c3b398", "928877", "e0ceb0"
LEAF, SAGE = "578068", "91a77a"
vertices, colors, faces, smooth = [], [], [], []


def vertex(point, tint):
    x, y, z = point
    vertices.append((x, -z, y))
    colors.append(tint)
    return len(vertices) - 1


def face(indices, rounded=False):
    faces.append(indices)
    smooth.append(rounded)


def rings(sections, tint, rounded=True, caps=True):
    """Skin closed contours; tints may vary by section and around the contour."""
    rows = [
        [vertex(p, tint(i, j) if callable(tint) else tint) for j, p in enumerate(row)]
        for i, row in enumerate(sections)
    ]
    n = len(rows[0])
    for lower, upper in zip(rows, rows[1:]):
        for j in range(n):
            k = (j + 1) % n
            face((lower[j], upper[j], upper[k], lower[k]), rounded)
    if caps:
        face(tuple(reversed(rows[0])))
        face(tuple(rows[-1]))


def lathe(x, z, profile, tint, n=20, rounded=True, phase=0, caps=True):
    rings(
        [
            [
                (x + radius * sin(a * tau / n + phase), y, z + radius * cos(a * tau / n + phase))
                for a in range(n)
            ]
            for y, radius in profile
        ],
        tint,
        rounded,
        caps,
    )


def loft(profile, tint, n=16):
    """Horizontal elliptical sections (center x, y, z, half-width, half-depth)."""
    rings(
        [
            [(x + rx * sin(j * tau / n), y, z + rz * cos(j * tau / n)) for j in range(n)]
            for x, y, z, rx, rz in profile
        ],
        tint,
    )


def oval(x, y, z, rx, ry, rz, tint, n=14):
    loft(
        [
            (
                x,
                y + ry * cos(a * pi / 8),
                z,
                rx * max(0.018, sin(a * pi / 8)),
                rz * max(0.018, sin(a * pi / 8)),
            )
            for a in range(9)
        ],
        tint,
        n,
    )


def sweep(path, radii, tint, n=8):
    """Tapered round carving along a polyline, with a parallel-transported frame."""
    path = list(map(V, path))
    ref = V((0, 0, 1))
    rows = []
    for i, (p, r) in enumerate(zip(path, radii)):
        axis = (path[min(i + 1, len(path) - 1)] - path[max(0, i - 1)]).normalized()
        if abs(axis.dot(ref)) > 0.95:
            ref = V((1, 0, 0)) if abs(axis.x) < 0.8 else V((0, 1, 0))
        across = axis.cross(ref).normalized()
        ref = across.cross(axis).normalized()
        rows.append([p + (across * cos(j * tau / n) + ref * sin(j * tau / n)) * r for j in range(n)])
    rings(rows, tint)


def beam(a, b, r, tint, r2=None, n=8):
    sweep([a, b], [r, r if r2 is None else r2], tint, n)


def plank(cx, cy, cz, w, h, d, tint, bevel=0.04):
    # Eight-sided cross sections plus a tiny bevel on the end grain.
    b = min(bevel, w * 0.22, h * 0.22, d * 0.22)
    rows = []
    for y, inset in [
        (cy - h / 2, b * 0.55),
        (cy - h / 2 + b, 0),
        (cy + h / 2 - b, 0),
        (cy + h / 2, b * 0.55),
    ]:
        a, c = w / 2 - inset, d / 2 - inset
        rows.append(
            [
                (cx + x, y, cz + z)
                for x, z in [
                    (-a + b, -c),
                    (a - b, -c),
                    (a, -c + b),
                    (a, c - b),
                    (a - b, c),
                    (-a + b, c),
                    (-a, c - b),
                    (-a, -c + b),
                ]
            ]
        )
    rings(rows, tint, False)


def vane(a, mid, end, width, cross, tint, ridge=0.22):
    """Folded feathers, petals and leaves, with a raised midrib and two convex edges."""
    a, m, b = map(V, (a, mid, end))
    across = V(cross).normalized()
    normal = (b - a).cross(across).normalized()
    rows = []
    for t, span in [(0, 0.035), (0.25, 0.70), (0.52, 1), (0.79, 0.69), (1, 0.017)]:
        center = a * (1 - t) ** 2 + m * (2 * t * (1 - t)) + b * t * t
        r = width * span
        rows.append(
            [
                center - across * r,
                center + normal * r * ridge,
                center + across * r,
                center - normal * r * 0.13,
            ]
        )
    rings(rows, tint)


def finish(name, location):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    for poly, flag in zip(mesh.polygons, smooth):
        poly.use_smooth = flag
    color = mesh.color_attributes.new(name="Pigment", type="BYTE_COLOR", domain="POINT")
    palette = {t: tuple(int(t[j : j + 2], 16) / 255 for j in (0, 2, 4)) + (1,) for t in set(colors)}
    for v, t in zip(color.data, colors):
        v.color_srgb = palette[t]
    bm = bmesh.new()
    bm.from_mesh(mesh)
    # Closed carvings face outward. Single-sided fabric and copper panels
    # already carry their intended winding; a lone quad has no inside.
    shells = [f for f in bm.faces if any(e.is_manifold for e in f.edges)]
    bmesh.ops.recalc_face_normals(bm, faces=shells)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    x, y, z = location
    obj.location = (x, -z, y)
    mesh.materials.append(paint)
    vertices.clear()
    colors.clear()
    faces.clear()
    smooth.clear()


def lamp():
    # A fluted cast-iron standard and a four-panel, amber leaded-glass lantern.
    lathe(
        0,
        0,
        [
            (0, 0.18),
            (0.055, 0.20),
            (0.085, 0.16),
            (0.13, 0.15),
            (0.15, 0.126),
            (0.25, 0.12),
            (0.32, 0.09),
            (0.42, 0.081),
            (1.76, 0.048),
            (1.81, 0.082),
            (1.89, 0.08),
            (1.93, 0.055),
            (2.01, 0.057),
        ],
        IRON,
        12,
    )
    for i in range(8):
        a = i * tau / 8
        beam(
            (0.103 * sin(a), 0.23, 0.103 * cos(a)), (0.053 * sin(a), 1.76, 0.053 * cos(a)), 0.015, JADE, 0.007
        )
    for y, r in [(0.13, 0.155), (0.37, 0.092), (1.83, 0.09)]:
        lathe(0, 0, [(y - 0.018, r), (y + 0.018, r)], BRASS, 16)
    finish("LanternStandard", (0, 0, 0))
    lathe(0, 0, [(2.023, 0.18), (2.057, 0.18)], BRASS, 16)
    lathe(0, 0, [(1.97, 0.06), (2.035, 0.19), (2.11, 0.155), (2.14, 0.17)], INK, 8)
    lathe(
        0,
        0,
        [(2.12, 0.15), (2.18, 0.18), (2.49, 0.238), (2.52, 0.225)],
        lambda i, j: [HONEY, "ffd490", "ffe3a9", "f7ce8d"][i],
        4,
        False,
        pi / 4,
    )
    for i in range(4):
        a = pi / 4 + i * pi / 2
        beam(
            (0.167 * sin(a), 2.13, 0.167 * cos(a)), (0.246 * sin(a), 2.52, 0.246 * cos(a)), 0.021, IRON, 0.022
        )
        an = a + pi / 2
        mid = ((sin(a) + sin(an)) * 0.10, 2.30, (cos(a) + cos(an)) * 0.10)
        for ang in (a, an):
            beam((0.228 * sin(ang), 2.47, 0.228 * cos(ang)), mid, 0.009, BRASS)
    lathe(
        0,
        0,
        [(2.5, 0.25), (2.53, 0.30), (2.56, 0.305), (2.61, 0.20), (2.70, 0.122), (2.75, 0.09), (2.78, 0.04)],
        lambda i, j: [BRASS, IRON, MINT, JADE, JADE, IRON, BRASS][i],
        4,
        False,
        pi / 4,
    )
    oval(0, 2.80, 0, 0.04, 0.064, 0.04, GOLD, 8)
    vertices[:] = [(x, y, z - 1.97) for x, y, z in vertices]
    finish("StreetLantern", (0, 1.97, 0))


def bench():
    for s in (-1, 1):
        x = s * 0.58
        # Two swept feet feed into the side's bent, open-backed iron casting.
        for z in (-0.20, 0.20):
            sweep(
                [(x + s * 0.045, 0.028, z * 1.18), (x, 0.11, z), (x, 0.27, z * 0.68), (x, 0.42, z * 0.78)],
                [0.056, 0.042, 0.031, 0.047],
                IRON,
            )
            oval(x + s * 0.032, 0.035, z * 1.15, 0.065, 0.024, 0.076, BRASS, 10)
        sweep(
            [(x, 0.40, 0.21), (x, 0.43, -0.04), (x, 0.46, -0.20), (x, 0.61, -0.233), (x, 0.92, -0.303)],
            [0.046, 0.052, 0.044, 0.035, 0.028],
            JADE,
        )
        sweep(
            [
                (x, 0.40, 0.16),
                (x, 0.51, 0.20),
                (x, 0.58, 0.19),
                (x, 0.63, 0.13),
                (x, 0.64, -0.08),
                (x, 0.70, -0.25),
            ],
            [0.023, 0.029, 0.034, 0.035, 0.033, 0.029],
            IRON,
        )
        for y in (0.66, 0.82):
            oval(x, y, -0.19 - (y - 0.66) * 0.23, 0.026, 0.026, 0.014, GOLD, 8)
    for j in range(4):
        plank(
            0,
            0.45 + abs(j - 1.5) * 0.009,
            (j - 1.5) * 0.117,
            1.48,
            0.067,
            0.109,
            [WOOD, "c49a71", HONEY, WOOD][j],
        )
    for i in range(2):
        plank(0, 0.65 + i * 0.18, -0.235 - i * 0.044, 1.48, 0.14, 0.071, ["a77b59", WOOD][i])
    beam((-0.60, 0.27, -0.11), (0.60, 0.27, -0.11), 0.027, IRON)
    finish("GardenSeat", (2, 0, 0))


def flowers(x, y, z, tint, seed):
    for i in range(3):
        a = (seed + i) * 2.4
        h = 0.21 + 0.06 * sin(a)
        tip = (x + 0.11 * sin(a), y + h, z + 0.09 * cos(a))
        beam((x, y, z), tip, 0.011, LEAF, 0.007, 5)
        vane(
            (x, y + 0.035, z),
            (x + 0.07 * sin(a), y + 0.12, z + 0.07 * cos(a)),
            (x + 0.17 * sin(a), y + 0.12, z + 0.12 * cos(a)),
            0.043,
            (cos(a), 0, -sin(a)),
            SAGE,
        )
        for j in range(5):
            t = a + j * tau / 5
            dx, dz = sin(t), cos(t)
            ex, ey, ez = tip
            vane(
                tip,
                (ex + 0.049 * dx, ey + 0.044, ez + 0.049 * dz),
                (ex + 0.070 * dx, ey + 0.047 + 0.018 * sin(t), ez + 0.070 * dz),
                0.037,
                (dz, 0, -dx),
                tint,
            )
        oval(*tip, 0.026, 0.035, 0.026, HONEY, 8)


def window_box(name, petals, location):
    plank(0, 0.17, 0, 1, 0.27, 0.37, JADE)
    for i in range(7):
        plank((i - 3) * 0.135, 0.185, 0.187, 0.13, 0.22, 0.018, [MINT, "66958a", "70988b"][i % 3], 0.005)
    for x in (-0.45, 0.45):
        plank(x, 0.055, 0, 0.096, 0.10, 0.33, WALNUT)
    for z in (-0.19, 0.19):
        plank(0, 0.32, z, 1.045, 0.056, 0.047, WOOD, 0.014)
    for j in range(5):
        flowers((j - 2) * 0.185, 0.30, 0.012 * sin(j), petals[j % len(petals)], j)
    finish(name, location)


def cask():
    profile = [
        (0.025, 0.246),
        (0.065, 0.26),
        (0.24, 0.302),
        (0.42, 0.316),
        (0.60, 0.302),
        (0.76, 0.258),
        (0.79, 0.253),
    ]
    for j in range(14):
        a, b = (j + 0.045) * tau / 14, (j + 0.955) * tau / 14
        rows = []
        for y, r in profile:
            rows.append(
                [
                    (r * sin(a), y, r * cos(a)),
                    (r * sin(b), y, r * cos(b)),
                    ((r - 0.025) * sin(b), y, (r - 0.025) * cos(b)),
                    ((r - 0.025) * sin(a), y, (r - 0.025) * cos(a)),
                ]
            )
        rings(rows, [OAK, WOOD, "a37753", "ba8a60"][j % 4], False)
    for y, r in [(0.12, 0.280), (0.25, 0.307), (0.615, 0.305), (0.733, 0.272)]:
        lathe(
            0,
            0,
            [(y - 0.024, r - 0.004), (y - 0.017, r + 0.005), (y + 0.018, r + 0.005), (y + 0.024, r)],
            IRON,
            28,
        )
    lathe(0, 0, [(0.755, 0.244), (0.772, 0.243)], WOOD, 28)
    for x in (-0.14, -0.045, 0.05, 0.145):
        half = (0.239**2 - x * x) ** 0.5
        beam((x, 0.774, -half), (x, 0.774, half), 0.005, WALNUT, n=4)
    oval(0.075, 0.783, 0.084, 0.04, 0.01, 0.04, HONEY, 8)
    finish("CoopersBarrel", (6, 0, 0))


def masonry(x, z, r, base, h, n, courses):
    # Separate wedge-shaped ashlar blocks expose the joints on the cap and face.
    for row in range(courses):
        for i in range(n):
            a = (i + 0.5 * (row % 2)) * tau / n
            step = tau / n
            rows = []
            for lift, inset in [(0, 0.035), (0.06, 0), (0.93, 0), (1, 0.028)]:
                y = base + (row + lift) * h / courses
                outer = r - inset + 0.013 * sin(i * 7 + row)
                inner = r - min(0.24, 0.25 * r) + inset * 0.4
                arc = [a + step * (0.019 + j * 0.962 / 3) for j in range(4)]
                rows.append(
                    [(x + outer * sin(t), y, z + outer * cos(t)) for t in arc]
                    + [(x + inner * sin(t), y, z + inner * cos(t)) for t in reversed(arc)]
                )
            rings(rows, [STONE, "cbbba0", "d7c6a9", "c8b89e", "bcaf99"][(i * 7 + row) % 5], False)


def shingled_gate():
    # The sign hangs below a shallow fish-scale roof. Both road approaches have
    # curved knee braces and the same carved, pegged timberwork.
    for side in (-1, 1):
        x = side * 3.7
        plank(x, 0.20, 0, 1.02, 0.4, 0.97, STONE, 0.09)
        for i in range(8):
            plank(
                x,
                0.62 + i * 0.406,
                0,
                0.78 + 0.026 * cos(i),
                0.396,
                0.78,
                [SAND, STONE, "cbbba1"][i % 3],
                0.048,
            )
        plank(x, 1.05, 0, 0.86, 0.10, 0.86, SAND)
        plank(x, 3.69, 0, 0.90, 0.20, 0.87, SAND)
        plank(x, 4.39, 0, 0.39, 1.31, 0.44, WALNUT)
        for z in (-0.23, 0.23):
            sweep(
                [
                    (x, 3.78, z),
                    (x - side * 0.25, 4.25, z),
                    (x - side * 0.55, 4.59, z),
                    (x - side * 1.27, 4.98, z),
                ],
                [0.114, 0.104, 0.113, 0.16],
                OAK,
            )
            oval(x, 4.58, z * 1.1, 0.058, 0.058, 0.042, BRASS, 10)
        lathe(x, 0, [(4.80, 0.32), (4.89, 0.36), (5.04, 0.31)], WOOD, 8)
    plank(0, 5.07, 0, 8.65, 0.27, 0.73, WALNUT, 0.047)
    for side in (-1, 1):
        beam((-4.31, 5.11, side * 0.374), (4.31, 5.11, side * 0.374), 0.033, HONEY)
        for r in range(3):
            for j in range(18 - r % 2):
                x = (j - (17 - r % 2) / 2) * 0.484
                near = 0.25 * r
                # Curved scallop at the drip edge. Each higher course overlaps the last.
                outline = [
                    (-0.25, -0.08),
                    (0.25, -0.08),
                    (0.245, 0.22),
                    (0.19, 0.31),
                    (0, 0.36),
                    (-0.19, 0.31),
                    (-0.245, 0.22),
                ]
                rows = [
                    [
                        (x + u, 5.74 - (near + v) * 0.62 + dy - 0.023 * r, side * (near + v))
                        for u, v in outline
                    ]
                    for dy in (-0.048, 0)
                ]
                rings(rows, ["557d78", "678d82", "4a706f", "769487", "638579"][(j * 7 + r * 3) % 5], False)
    for j in range(18):
        beam(((j - 9) * 0.49, 5.785, 0), ((j - 8) * 0.49 - 0.012, 5.785, 0), 0.105, JADE, n=12)
    for x in (-2.35, 2.35):
        for z in (-0.12, 0.12):
            beam((x, 4.89, z), (x, 4.56, z), 0.036, IRON)
    # Dog roses climb both faces, leaving the middle open for the lettering.
    for s in (-1, 1):
        for front in (-1, 1):
            pts = []
            for i in range(24):
                u = i / 23
                pts.append(
                    (
                        s * (3.69 + 0.23 * sin(9 * u) - 2.21 * u**4),
                        2.78 + 2.39 * u,
                        front * (0.38 + 0.09 * cos(5 * u)),
                    )
                )
            sweep(pts, [0.041 - 0.026 * i / 23 for i in range(24)], WALNUT, 7)
            for i in range(1, 24):
                x, y, z = pts[i]
                side = 1 if i % 2 else -1
                tip = (x + 0.18 * side, y + 0.08 * sin(i), z + front * 0.075)
                beam((x, y, z), tip, 0.016, LEAF, 0.008, 5)
                for j in (-1, 0, 1):
                    dx = side * (0.06 + abs(j) * 0.035)
                    vane(
                        tip,
                        (tip[0] + dx, tip[1] + 0.069 * j, tip[2] + front * 0.043),
                        (tip[0] + dx * 2, tip[1] + 0.152 * j + 0.05, tip[2] + front * 0.034),
                        0.066,
                        (0, 1, 0.3),
                        [LEAF, "819768", "647f5c"][(i + j) % 3],
                        0.5,
                    )
                if i % 3 == 1:
                    ex, ey, ez = tip
                    for j in range(5):
                        a = j * tau / 5 + i
                        vane(
                            tip,
                            (ex + 0.07 * sin(a), ey + 0.07 * cos(a), ez + front * 0.055),
                            (ex + 0.10 * sin(a), ey + 0.10 * cos(a), ez + front * 0.042),
                            0.059,
                            (cos(a), -sin(a), 0),
                            [ROSE, "d87670", "dda18c"][(i + j) % 3],
                            0.4,
                        )
                    oval(ex, ey, ez + 0.045 * front, 0.031, 0.032, 0.018, HONEY, 8)
    finish("TownGateway", (0, 0, 10))


def flagpole():
    lathe(
        0,
        0,
        [
            (0, 0.15),
            (0.07, 0.17),
            (0.12, 0.14),
            (0.18, 0.118),
            (0.20, 0.093),
            (1.91, 0.062),
            (2.06, 0.08),
            (2.10, 0.048),
        ],
        lambda i, j: [SHALE, SAND, STONE, STONE, OAK, OAK, BRASS, BRASS][i],
        12,
    )
    oval(0, 2.14, 0, 0.067, 0.11, 0.067, GOLD)
    finish("YardStandard", (-3, 0, 0))
    # Raglan seams and a swallowtail hem remain visible in the shadow of the building.
    count = 15
    front = []
    for i in range(count):
        u = i / (count - 1)
        y = 1.06 + 0.19 * (1 - abs(2 * u - 1)) + 0.024 * cos(u * tau)
        z = 0.072 * sin(u * tau * 1.5) - 0.018
        front.append(
            [
                (u * 0.74, y, z + 0.026),
                (u * 0.74, y + 0.048, z + 0.03),
                (u * 0.74, 1.86, z),
                (u * 0.74, 1.88, z),
            ]
        )
    for i in range(count - 1):
        for row, c in enumerate((IVORY, "ffffff", HONEY)):
            a, b = front[i], front[i + 1]
            face(tuple(vertex(p, c) for p in (a[row], b[row], b[row + 1], a[row + 1])))
    beam((-0.07, 1.925, 0), (0.81, 1.925, 0), 0.028, BRASS)
    for u in (0.09, 0.62):
        beam((u, 1.85, 0), (u, 1.925, 0), 0.023, WALNUT)
    finish("YardPennon", (-3, 0, 0))


def thread_spool():
    for y in (0.13, 1.08):
        lathe(0, 0, [(y - 0.11, 1.07), (y - 0.06, 1.23), (y + 0.042, 1.23), (y + 0.09, 1.13)], WOOD, 32)
    lathe(0, 0, [(0.20, 0.91), (0.48, 0.87), (0.90, 0.86), (1.04, 0.90)], CLAY, 32)
    for i in range(16):
        y = 0.24 + i * 0.05
        lathe(0, 0, [(y - 0.018, 0.89), (y, 0.923), (y + 0.018, 0.896)], [ROSE, CLAY, "cc7660"][i % 3], 32)
    lathe(
        0, 0, [(1.14, 0.22), (1.26, 0.20), (1.32, 0.145), (5.90, 0.105), (6.13, 0.17), (6.30, 0.105)], OAK, 14
    )
    for i in range(3):
        pts = []
        for j in range(40):
            a = j * 0.365 + i * tau / 3
            y = 1.31 + j * 0.124
            r = 0.146 - (y - 1.31) * 0.008
            pts.append((sin(a) * r, y, cos(a) * r))
        sweep(pts, [0.044] * len(pts), [JADE, IVORY, CLAY][i], 5)
    lathe(0, 0, [(5.95, 0.27), (6.02, 0.35), (6.10, 0.28), (6.14, 0.18)], BRASS)
    oval(0, 6.37, 0, 0.22, 0.24, 0.22, HONEY)
    for i in range(6):
        a = i * tau / 6
        lathe(0.30 * sin(a), 0.30 * cos(a), [(5.97, 0.047), (6.13, 0.018)], GOLD, 8)
    for i in range(4):
        a = i * tau / 4
        x, z = 0.73 * sin(a), 0.73 * cos(a)
        lathe(x, z, [(1.17, 0.16), (1.20, 0.18), (1.43, 0.19), (1.45, 0.16)], IVORY, 16)
        lathe(x, z, [(1.44, 0.15), (1.46, 0.15)], [JADE, CLAY, BRASS, "858baf"][i], 16)
        beam((x - 0.06, 1.43, z), (x + 0.10, 1.74, z + 0.04), 0.018, OAK)
    finish("RibbonSpool", (13, 0, 10))


def heron():
    # A crouched wader. The bent hocks, long S-neck and fine nape plumes
    # distinguish the bird in profile while the folded wing layers read head-on.
    for s in (-1, 1):
        foot = (s * 0.16, 1.67, s * 0.13)
        sweep(
            [foot, (s * 0.16, 1.88, s * 0.10), (s * 0.19, 2.13, -0.095), (s * 0.19, 2.51, 0.035)],
            [0.043, 0.032, 0.050, 0.073],
            BRASS,
        )
        for k in (-1, 0, 1):
            beam(foot, (s * 0.16 + k * 0.089, 1.65, s * 0.13 + 0.18 - abs(k) * 0.03), 0.028, BRASS, 0.012)
    loft(
        [
            (0, 2.30, 0, 0.11, 0.19),
            (0, 2.42, -0.08, 0.29, 0.48),
            (0, 2.64, -0.14, 0.38, 0.61),
            (0, 2.84, -0.15, 0.37, 0.63),
            (0, 3.02, -0.10, 0.28, 0.42),
            (0, 3.09, 0.03, 0.14, 0.18),
        ],
        JADE,
        24,
    )
    sweep(
        [
            (0, 2.70, 0.27),
            (0, 2.94, 0.40),
            (0, 3.12, 0.41),
            (0, 3.31, 0.27),
            (0, 3.50, 0.22),
            (0, 3.68, 0.26),
            (0, 3.83, 0.44),
            (0, 3.87, 0.55),
        ],
        [0.21, 0.18, 0.151, 0.133, 0.107, 0.096, 0.11, 0.12],
        MINT,
        14,
    )
    loft(
        [
            (0, 3.76, 0.54, 0.071, 0.10),
            (0, 3.84, 0.58, 0.13, 0.22),
            (0, 3.92, 0.56, 0.14, 0.21),
            (0, 4.00, 0.53, 0.085, 0.13),
            (0, 4.016, 0.53, 0.03, 0.045),
        ],
        JADE,
    )
    sweep([(0, 3.88, 0.72), (0, 3.866, 0.88), (0, 3.84, 1.13)], [0.087, 0.062, 0.009], HONEY, 8)
    for s in (-1, 1):
        oval(0.116 * s, 3.92, 0.63, 0.028, 0.037, 0.039, GOLD)
        oval(0.139 * s, 3.92, 0.64, 0.012, 0.023, 0.022, INK)
        sweep(
            [
                (0.045 * s, 3.99, 0.46),
                (0.09 * s, 4.02, 0.33),
                (0.14 * s, 4.00, 0.14),
                (0.17 * s, 3.92, -0.01),
            ],
            [0.025, 0.032, 0.017, 0.003],
            INK,
        )
        for i in range(6):
            vane(
                (s * (0.22 + i * 0.013), 2.95, 0.24 - i * 0.063),
                (s * (0.49 - i * 0.01), 2.87, -0.14 - i * 0.07),
                (s * (0.26 - i * 0.02), 2.46 + i * 0.018, -0.54 - i * 0.064),
                0.101,
                (0, 0.97, 0.24),
                [MINT, "6a9390", "47807c", "538784", "457575", "3e6d70"][i],
            )
        for j in range(2):
            for i in range(3):
                z = 0.14 - i * 0.141 - 0.07 * j
                x = s * (0.342 + 0.025 * sin((i + 1) * 0.82) - 0.03 * j)
                y = 2.89 - j * 0.12
                vane(
                    (x, y, z),
                    (x + s * 0.045, y - 0.065, z - 0.083),
                    (x + s * 0.014, y - 0.14, z - 0.165),
                    0.074,
                    (0, 0.68, -0.73),
                    ["79a29a", "69998f", "5c8e88"][(i + j) % 3],
                    0.42,
                )
        for i in range(3):
            vane(
                (s * (0.12 + 0.046 * i), 2.98, 0.31),
                (s * (0.20 + 0.034 * i), 2.69, 0.43),
                (s * (0.19 + 0.045 * i), 2.50 - i * 0.05, 0.30),
                0.06,
                (1, 0, 0),
                "8ba79b",
            )
    # Fisherman's lamp held by its loop at the bill tip.
    sweep(
        [(0, 3.63, 0.959), (0, 3.77, 0.966), (0, 3.84, 1.04), (0, 3.77, 1.12), (0, 3.63, 1.13)],
        [0.015] * 5,
        BRASS,
    )
    lathe(
        0,
        1.05,
        [(3.17, 0.07), (3.23, 0.15), (3.28, 0.13), (3.49, 0.156), (3.54, 0.16), (3.58, 0.19), (3.65, 0.06)],
        lambda i, j: [BRASS, IRON, HONEY, "ffe4a6", BRASS, JADE, BRASS][i],
        6,
        False,
    )
    for j in range(6):
        a = j * tau / 6
        beam(
            (0.135 * sin(a), 3.26, 1.05 + 0.135 * cos(a)),
            (0.165 * sin(a), 3.53, 1.05 + 0.165 * cos(a)),
            0.012,
            IRON,
        )
    finish("LanternHeron", (0, 0, -9))


def fountain():
    masonry(0, 0, 2.60, 0.035, 0.54, 22, 2)
    lathe(0, 0, [(0.01, 2.59), (0.06, 2.64), (0.12, 2.64), (0.16, 2.59)], SHALE, 64)
    lathe(
        0,
        0,
        [(0.54, 2.53), (0.58, 2.63), (0.68, 2.63), (0.72, 2.57), (0.72, 2.27), (0.68, 2.21), (0.58, 2.20)],
        SAND,
        64,
    )
    lathe(
        0,
        0,
        [
            (0.59, 0.79),
            (0.65, 0.86),
            (0.72, 0.73),
            (0.78, 0.58),
            (0.86, 0.45),
            (1.06, 0.36),
            (1.15, 0.38),
            (1.28, 0.55),
            (1.38, 0.82),
            (1.48, 1.02),
            (1.57, 1.08),
            (1.61, 1.06),
            (1.61, 0.94),
            (1.51, 0.87),
            (1.46, 0.37),
        ],
        STONE,
        48,
    )
    for j in range(16):
        a = j * tau / 16
        vane(
            (0.37 * sin(a), 1.05, 0.37 * cos(a)),
            (0.47 * sin(a), 1.36, 0.47 * cos(a)),
            (0.996 * sin(a), 1.52, 0.996 * cos(a)),
            0.147,
            (cos(a), 0, -sin(a)),
            "d8c7a7",
        )
    lathe(0, 0, [(1.51, 0.39), (1.59, 0.43), (1.65, 0.36), (1.68, 0.31)], SHALE, 32)
    finish("HeronBasin", (0, 0, -9))


def mill():
    masonry(0, 0, 1.82, 0.03, 0.70, 16, 2)
    lathe(0, 0, [(0, 1.73), (0.68, 1.72), (1.82, 1.62), (3.8, 1.43), (5.03, 1.29), (5.40, 1.24)], IVORY, 32)
    for y, r in [(0.76, 1.74), (4.04, 1.46), (5.17, 1.31)]:
        lathe(0, 0, [(y - 0.046, r), (y - 0.02, r + 0.05), (y + 0.035, r + 0.05), (y + 0.05, r)], OAK, 32)
    for j in range(12):
        a = j * tau / 12
        beam((1.71 * sin(a), 0.80, 1.71 * cos(a)), (1.45 * sin(a), 4.04, 1.45 * cos(a)), 0.054, WOOD, 0.045)
        beam((1.46 * sin(a), 4.04, 1.46 * cos(a)), (1.31 * sin(a), 5.19, 1.31 * cos(a)), 0.065, OAK)
    for j in range(9):
        y = 5.22 + j * 0.155
        r = [1.57, 1.60, 1.55, 1.46, 1.33, 1.14, 0.91, 0.64, 0.33][j]
        lathe(
            0,
            0,
            [(y, r * 0.98), (y + 0.035, r), (y + 0.18, r - (0.10 + 0.025 * j))],
            ["914e44", "af604d", "b96951", "a55a48"][j % 4],
            32,
        )
    lathe(0, 0, [(6.59, 0.16), (6.68, 0.09), (6.93, 0.035)], BRASS, 12)
    oval(0, 6.94, 0, 0.066, 0.078, 0.066, GOLD)
    finish("WindmillTower", (10, 0, -9))
    for j in range(4):
        a = j * pi / 2

        def p(x, y, z):
            return (x * cos(a) - y * sin(a), x * sin(a) + y * cos(a), z)

        beam(p(0, 0.065, 0), p(0, 4.39, 0), 0.091, OAK, 0.045)
        beam(p(0.78, 0.98, 0), p(0.92, 4.32, 0), 0.044, WOOD, 0.029)
        for k in range(9):
            v = 1.04 + k * 0.396
            beam(p(-0.075, v, 0.034), p(0.85 + 0.105 * k / 8, v, 0.034), 0.024, HONEY)
        # Rolled-back lower panels expose the lattice at the foot of each sail.
        for k in range(6):
            lo = 1.77 + k * 0.407
            rows = []
            for dy, billow in [(0, 0.07), (0.095, 0.13), (0.23, 0.16), (0.36, 0.085), (0.40, 0.053)]:
                v = lo + dy
                width = 0.75 + 0.13 * (v - 1.7) / 2.6
                rows.append(
                    [
                        p(0.055, v, 0.044),
                        p(width * 0.5, v, billow),
                        p(width, v, 0.036),
                        p(width * 0.5, v, billow - 0.021),
                    ]
                )
            rings(rows, [IVORY, "e4d2ab", "f0ddbd"][k % 3])
    sweep([(0, 0, -0.85), (0, 0, 0.02), (0, 0, 0.24)], [0.29, 0.34, 0.17], JADE, 16)
    oval(0, 0, 0.235, 0.109, 0.109, 0.05, GOLD)
    finish("WindmillSails", (10, 5.18, -6.93))


def tree_trunk(name, lean, location, perch=False):
    # Asymmetric root flare and a bending trunk. The upper forks meet the
    # centers of the existing wind-animated leaf sprays.
    levels = [
        (0, 0.44, 0, 0),
        (0.22, 0.34, -0.025, 0),
        (0.72, 0.285, 0.016, 0.025),
        (1.34, 0.24, 0.14 * lean, 0.06),
        (1.95, 0.21, 0.22 * lean, 0.034),
        (2.43, 0.16, 0.12 * lean, -0.02),
        (2.90, 0.095, -0.12 * lean, -0.165),
    ]
    rows = []
    for k, (y, r, cx, cz) in enumerate(levels):
        row = []
        for i in range(14):
            a = i * tau / 14
            radius = r * (
                1 + 0.14 * sin(a * 5 + 0.8 * k) + (0.48 if k == 0 else 0.10 if k == 1 else 0) * cos(a * 4)
            )
            row.append((cx + radius * sin(a), y, cz + radius * cos(a)))
        rows.append(row)
    rings(rows, lambda k, j: ["71523f", "88684f", "8f7055", "816149", "775940"][(j + j // 3) % 5])
    for j in range(4):
        a = (1.52 + j * 1.06) if perch else (j * 2.399 + 0.34)
        sweep(
            [
                (0.16 * lean, 1.48 + j * 0.095, 0.032),
                (0.18 * lean + 0.30 * sin(a), 2.03 + j * 0.095, 0.26 * cos(a)),
                (0.64 * sin(a), 2.39 + j * 0.095, 0.62 * cos(a)),
                (0.90 * sin(a), 2.86 + j * 0.095, 0.82 * cos(a)),
            ],
            [0.15, 0.121, 0.083, 0.036],
            ["8a6d52", "87664d"][j % 2],
            7,
        )
    if perch:
        # One bough grows towards the street beneath the owls. The canopy
        # forks turn away from the roost, leaving room for the heads to swivel.
        sweep(
            [(-0.13, 1.49, 0), (-0.09, 1.62, 0.19), (-0.055, 1.84, 0.405), (0, 1.98, 0.615)],
            [0.16, 0.13, 0.108, 0.104],
            OAK,
            10,
        )
        sweep(
            [
                (-0.88, 2.01, 0.58),
                (-0.43, 1.99, 0.616),
                (0, 1.98, 0.615),
                (0.43, 2.00, 0.615),
                (0.87, 2.06, 0.60),
            ],
            [0.074, 0.118, 0.12, 0.106, 0.052],
            OAK,
            10,
        )
    finish(name, location)


def owl_body(name, c, d, location):
    loft(
        [
            (0, 0.04, 0, 0.125, 0.115),
            (0, 0.14, 0, 0.235, 0.19),
            (0, 0.39, 0, 0.32, 0.24),
            (0, 0.61, 0.014, 0.31, 0.24),
            (0, 0.75, 0.02, 0.23, 0.17),
        ],
        c,
        18,
    )
    for s in (-1, 1):
        for i in range(4):
            vane(
                (s * (0.23 - 0.014 * i), 0.64, 0.11 - 0.055 * i),
                (s * 0.375, 0.43, 0.06 - 0.055 * i),
                (s * (0.22 - 0.012 * i), 0.13 - i * 0.013, -0.08 - i * 0.044),
                0.071,
                (0, 0.32, 1),
                [d, c, d, c][i],
            )
        for i in range(3):
            sweep(
                [
                    (s * 0.115, 0.08, 0.12),
                    (s * 0.115 + (i - 1) * 0.037, 0.042, 0.16),
                    (s * 0.115 + (i - 1) * 0.061, 0.015, 0.222),
                ],
                [0.026, 0.021, 0.008],
                HONEY,
                6,
            )
    for i in range(9):
        a = (i % 3 - 1) * 0.087
        y = 0.58 - i // 3 * 0.105
        vane(
            (a, y, 0.22), (a + 0.024, y - 0.036, 0.25), (a + 0.014, y - 0.074, 0.247), 0.032, (1, 0, 0), HONEY
        )
    finish(name, location)


def owl_head(name, c, d, location):
    loft(
        [
            (0, -0.195, 0, 0.19, 0.17),
            (0, -0.13, 0.014, 0.28, 0.21),
            (0, 0.024, 0.018, 0.317, 0.237),
            (0, 0.155, 0, 0.287, 0.198),
            (0, 0.216, -0.02, 0.17, 0.127),
        ],
        c,
        18,
    )
    for s in (-1, 1):
        vane(
            (s * 0.17, 0.105, -0.026),
            (s * 0.265, 0.236, -0.045),
            (s * 0.31, 0.32, -0.074),
            0.07,
            (1, 0, 0),
            d,
        )
        for j in range(9):
            a = j * tau / 9
            x = s * 0.128
            vane(
                (x + 0.035 * sin(a), 0.024 + 0.035 * cos(a), 0.223),
                (x + 0.12 * sin(a), 0.018 + 0.13 * cos(a), 0.235),
                (x + 0.133 * sin(a), 0.015 + 0.139 * cos(a), 0.194),
                0.059,
                (cos(a), -sin(a), 0),
                [IVORY, "d7bc8e", "dfcaa2"][j % 3],
            )
        sweep(
            [(s * 0.113, 0.13, 0.236), (s * 0.165, 0.146, 0.237), (s * 0.259, 0.157, 0.162)],
            [0.029, 0.034, 0.012],
            d,
        )
    sweep([(0, -0.016, 0.224), (0, -0.042, 0.276), (0, -0.102, 0.263)], [0.05, 0.035, 0.007], HONEY)
    finish(name, location)


def eyes():
    for s in (-1, 1):
        oval(s * 0.128, 0.020, 0.249, 0.067, 0.075, 0.033, BRASS)
        oval(s * 0.128, 0.020, 0.266, 0.053, 0.058, 0.031, GOLD)
        oval(s * 0.128, 0.020, 0.287, 0.032, 0.041, 0.016, INK)
        oval(s * 0.128 - 0.009, 0.041, 0.300, 0.011, 0.013, 0.007, IVORY, 8)
    finish("OwlEyes", (-8, 0.74, 0))


def duck(name, chick, location):
    c = "c8a05c" if chick else "a68767"
    under = "f4d78e" if chick else "d5ba94"
    crown = "8a6846" if chick else "6e6551"
    loft(
        [
            (0, 0.014, 0, 0.075, 0.19),
            (0, 0.065, -0.014, 0.197, 0.364),
            (0, 0.158, -0.032, 0.239, 0.417),
            (0, 0.242, -0.06, 0.219, 0.384),
            (0, 0.304, -0.033, 0.14, 0.256),
            (0, 0.322, 0, 0.066, 0.15),
        ],
        under,
    )
    for s in (-1, 1):
        for j in range(4):
            vane(
                (s * 0.13, 0.272, 0.139 - j * 0.046),
                (s * 0.263, 0.245, -0.055 - j * 0.052),
                (s * (0.19 - 0.023 * j), 0.145 + j * 0.014, -0.305 - 0.038 * j),
                0.075,
                (0, 0.713, 0.7),
                [c, crown, "729288" if not chick else c, under][j],
            )
    loft(
        [
            (0, 0.225, 0.175, 0.102, 0.118),
            (0, 0.316, 0.209, 0.148, 0.141),
            (0, 0.412, 0.241, 0.16, 0.156),
            (0, 0.483, 0.236, 0.142, 0.145),
            (0, 0.526, 0.213, 0.099, 0.096),
            (0, 0.54, 0.208, 0.028, 0.04),
        ],
        lambda k, j: under if k < 3 else c if k < 5 else crown,
    )
    for s in (-1, 1):
        sweep(
            [(s * 0.126, 0.431, 0.300), (s * 0.153, 0.439, 0.24), (s * 0.136, 0.432, 0.163)],
            [0.016, 0.023, 0.009],
            crown,
        )
        oval(s * 0.142, 0.439, 0.284, 0.019, 0.022, 0.021, INK)
        oval(s * 0.158, 0.445, 0.291, 0.005, 0.007, 0.007, IVORY, 8)
    loft(
        [
            (0, 0.362, 0.406, 0.046, 0.095),
            (0, 0.373, 0.424, 0.076, 0.108),
            (0, 0.392, 0.409, 0.075, 0.101),
            (0, 0.402, 0.365, 0.044, 0.056),
        ],
        "ba8655" if not chick else HONEY,
        16,
    )
    for x in (-0.038, 0.038):
        oval(x, 0.398, 0.410, 0.009, 0.004, 0.015, INK, 8)
    finish(name, location)


def lotus():
    for i in range(3):
        x, z = [(-0.12, 0.02), (0.18, 0.12), (0.05, -0.20)][i]
        r = [0.33, 0.22, 0.195][i]
        # Raised rim and a cleft break the disc silhouette.
        for j in range(18):
            a, b = (0.10 + j / 18 * 0.91) * tau, (0.10 + (j + 1) / 18 * 0.91) * tau
            rows = [
                [(x + 0.018 * sin(t), 0.014, z + 0.018 * cos(t)) for t in (a, b)],
                [(x + 0.71 * r * sin(t), 0.026, z + 0.71 * r * cos(t)) for t in (a, b)],
                [(x + r * sin(t), 0.032 + 0.021 * cos(t * 3), z + r * cos(t)) for t in (a, b)],
            ]
            for row, nxt in zip(rows, rows[1:]):
                face(
                    tuple(
                        vertex(p, ["809c68", "7a976a", "91aa76"][i]) for p in [row[0], nxt[0], nxt[1], row[1]]
                    )
                )
    for i in range(14):
        a = i * 2.399
        dx, dz = sin(a), cos(a)
        length = 0.153 if i < 8 else 0.096
        vane(
            (-0.1, 0.034, 0.02),
            (-0.1 + 0.10 * dx, 0.055, 0.02 + 0.10 * dz),
            (-0.1 + length * dx, 0.112 + (i >= 8) * 0.054, 0.02 + length * dz),
            0.049,
            (dz, 0, -dx),
            ["e6a294", "f3c8ab", "f4ddc4"][i % 3],
        )
    oval(-0.1, 0.09, 0.02, 0.047, 0.048, 0.047, HONEY)
    finish("WaterLily", (-6, 0, 3))


def beacon():
    lathe(
        0,
        0,
        [(0, 1.12), (0.16, 1.15), (0.23, 1.04), (0.39, 1.04), (2.4, 0.93), (4.90, 0.78), (5.17, 0.76)],
        lambda i, j: [SHALE, SAND, STONE, IVORY, IVORY, IVORY, STONE][i],
        32,
    )
    for base, r in [(1.34, 1.008), (3.47, 0.876)]:
        lathe(0, 0, [(base, r), (base + 0.44, r - 0.026)], CLAY, 32)
    lathe(
        0,
        0,
        [(5.01, 0.80), (5.07, 0.86), (5.18, 0.90), (5.33, 1.09), (5.41, 1.13), (5.48, 1.13)],
        lambda i, j: [STONE, STONE, IVORY, STONE, INK, JADE][i],
        32,
    )
    for j in range(16):
        a = tau * j / 16
        beam((1.045 * sin(a), 5.45, 1.045 * cos(a)), (1.045 * sin(a), 5.80, 1.045 * cos(a)), 0.018, IRON)
    for j in range(32):
        a, b = tau * j / 32, tau * (j + 1) / 32
        beam(
            (1.045 * sin(a), 5.80, 1.045 * cos(a)), (1.045 * sin(b), 5.80, 1.045 * cos(b)), 0.024, BRASS, n=6
        )
    lathe(
        0,
        0,
        [(5.45, 0.68), (5.52, 0.75), (5.57, 0.61), (6.44, 0.59), (6.48, 0.71)],
        lambda i, j: [JADE, BRASS, HONEY, "ffdf99", BRASS][i],
        8,
        False,
    )
    for j in range(8):
        a = j * tau / 8
        beam((0.615 * sin(a), 5.55, 0.615 * cos(a)), (0.608 * sin(a), 6.45, 0.608 * cos(a)), 0.037, IRON)
    lathe(
        0,
        0,
        [(6.46, 0.74), (6.50, 0.92), (6.55, 0.91), (6.64, 0.71), (6.87, 0.53), (7.06, 0.23), (7.12, 0.082)],
        lambda i, j: [BRASS, INK, MINT, JADE, JADE, JADE, BRASS][i],
        16,
    )
    oval(0, 7.18, 0, 0.087, 0.14, 0.087, HONEY)
    finish("ReaderBeacon", (17, 0, -9))


def bone():
    # Noon biscuit, pinched waist and browned edges. Relief is visible as it spins.
    profile = [
        (-0.36, 0.057, 0.083),
        (-0.334, 0.115, 0.109),
        (-0.28, 0.154, 0.114),
        (-0.223, 0.146, 0.10),
        (-0.154, 0.076, 0.082),
        (0, 0.069, 0.061),
        (0.154, 0.076, 0.082),
        (0.223, 0.146, 0.10),
        (0.28, 0.154, 0.114),
        (0.334, 0.115, 0.109),
        (0.36, 0.057, 0.083),
    ]
    rows = []
    for x, h, d in profile:
        row = []
        for j in range(16):
            a = j * tau / 16
            pinch = 1 - 0.25 * cos(2 * a) if abs(x) > 0.20 else 1
            row.append((x, h * sin(a) * pinch, d * cos(a)))
        rows.append(row)
    rings(
        rows,
        lambda i, j: ["d9ac76", "efd2a1", "f7dfb0", "ebc48d"][min(3, int((1 + sin(j * tau / 16)) * 1.8))],
    )
    for s in (-1, 1):
        for x in (-0.25, -0.205, 0.205, 0.25):
            oval(x, -0.005, s * 0.099, 0.014, 0.013, 0.009, BRASS, 8)
    finish("BakedBiscuit", (9, 0, 0))


def hull():
    # Clinker-built fishing smack, cut away on the visitor's side. Each strake
    # has exposed end grain and its own sheer line. The relics fit in the hold.
    stations = [
        (-2.05, 0.038, 0.79),
        (-1.78, 0.25, 0.41),
        (-1.4, 0.52, 0.20),
        (-0.82, 0.68, 0.105),
        (-0.12, 0.70, 0.068),
        (0.65, 0.64, 0.10),
        (1.21, 0.49, 0.20),
        (1.67, 0.31, 0.40),
        (2.03, 0.04, 0.74),
    ]
    colors = ["745447", "9a6950", "ac795a", "728984", "6c908a", "a57d5e"]
    for side in (-1, 1):
        for k, col in enumerate(colors):
            start = 0 if side < 0 or k < 3 else k - 1
            last = 8 if side < 0 or k < 3 else 8 - (k - 2)
            # A missing length of the upper starboard side leaves a ragged opening.
            strips = [(0, 8)] if side < 0 or k < 3 else [(0, max(1, 4 - start)), (max(5, last), 8)]
            for begin, end in strips:
                rows = []
                for n in range(begin, end + 1):
                    x, w, keel = stations[n]
                    y = keel + k * 0.183
                    dz = w * (0.54 + 0.48 * k / 5)
                    notch = 0.06 * sin(3 * n + k) if k >= 3 else 0.01
                    rows.append(
                        [
                            (x, y, side * dz),
                            (x, y + 0.175 + notch, side * (dz + 0.032)),
                            (x, y + 0.181 + notch, side * (dz - 0.024)),
                            (x, y, side * (dz - 0.044)),
                        ]
                    )
                if len(rows) > 1:
                    rings(rows, col, False)
    for i, (x, w, y) in enumerate(stations[1:-1]):
        pts = [
            (x, y + 0.91, -w * 0.97),
            (x, y + 0.62, -w * 0.84),
            (x, y + 0.18, -w * 0.54),
            (x, y + 0.04, 0),
            (x, y + 0.18, w * 0.54),
            (x, y + (0.75 if i % 3 == 0 else 0.48), w * 0.88),
        ]
        sweep(pts, [0.048, 0.062, 0.069, 0.074, 0.063, 0.043], WOOD, 6)
    sweep(
        [
            (-2.07, 0.82, 0),
            (-1.31, 0.19, 0),
            (-0.1, 0.07, 0),
            (1.35, 0.21, 0),
            (2.09, 0.77, 0),
            (2.10, 1.41, 0),
            (2.04, 1.72, 0),
        ],
        [0.058, 0.068, 0.086, 0.07, 0.066, 0.064, 0.036],
        WALNUT,
    )
    for x in (-1.45, 1.36):
        plank(x, 0.76, 0, 0.21, 0.063, 0.86, WOOD)
    for i in range(3):
        rope = [
            (-1.28 + 0.21 * cos(j * tau / 16), 0.805 + 0.019 * i, -0.08 + 0.18 * sin(j * tau / 16))
            for j in range(17)
        ]
        sweep(rope, [0.023] * 17, HONEY, 5)
    sweep(
        [
            (-1.45, 0.77, 0.24),
            (-1.45, 1.49, 0.24),
            (-1.45, 1.64, 0.26),
            (-1.45, 1.72, 0.38),
            (-1.45, 1.70, 0.54),
            (-1.45, 1.64, 0.58),
        ],
        [0.031, 0.032, 0.030, 0.028, 0.023, 0.016],
        IRON,
        8,
    )
    finish("ClinkerWreck", (-4, 0, 10))


def cabin_lantern():
    # Pivot at the bail, where it hangs from the hook in the wreck.
    sweep(
        [
            (-0.086, -0.15, 0),
            (-0.088, -0.075, 0),
            (-0.046, -0.022, 0),
            (0, 0, 0),
            (0.046, -0.022, 0),
            (0.088, -0.075, 0),
            (0.086, -0.15, 0),
        ],
        [0.013] * 7,
        BRASS,
    )
    lathe(
        0,
        0,
        [
            (-0.47, 0.085),
            (-0.455, 0.122),
            (-0.42, 0.12),
            (-0.40, 0.095),
            (-0.20, 0.104),
            (-0.18, 0.128),
            (-0.155, 0.112),
            (-0.12, 0.047),
        ],
        lambda i, j: [IRON, BRASS, JADE, HONEY, "eac588", BRASS, JADE, BRASS][i],
        8,
    )
    for i in range(4):
        a = i * pi / 2 + pi / 4
        beam((0.109 * sin(a), -0.415, 0.109 * cos(a)), (0.116 * sin(a), -0.19, 0.116 * cos(a)), 0.014, IRON)
    finish("CabinLantern", (-5.45, 1.64, 10.58))


def outfit(name, coat, trim, location):
    lathe(
        0,
        0,
        [
            (0.025, 0.22),
            (0.05, 0.26),
            (0.093, 0.25),
            (0.13, 0.17),
            (0.18, 0.087),
            (0.40, 0.042),
            (0.70, 0.045),
            (0.76, 0.095),
            (0.80, 0.085),
        ],
        WALNUT,
        18,
    )
    pattern = [
        (0, 0.58, -0.015, 0.32, 0.20),
        (0, 0.71, -0.012, 0.301, 0.19),
        (0, 0.90, -0.01, 0.262, 0.173),
        (0, 1.08, 0.01, 0.217, 0.144),
        (0, 1.20, 0.015, 0.193, 0.125),
        (0, 1.35, 0.028, 0.229, 0.165),
        (0, 1.49, 0.030, 0.29, 0.168),
        (0, 1.56, 0, 0.27, 0.14),
        (0, 1.61, 0, 0.12, 0.086),
    ]
    loft(pattern, coat, 22)
    for s in (-1, 1):
        vane(
            (s * 0.086, 1.61, 0.051),
            (s * 0.19, 1.51, 0.157),
            (s * 0.02, 1.29, 0.184),
            0.046,
            (1, 0, 0),
            trim,
            0.27,
        )
        sweep(
            [
                (s * 0.24, 0.62, 0.135),
                (s * 0.18, 0.84, 0.126),
                (s * 0.126, 1.03, 0.116),
                (s * 0.09, 1.18, 0.109),
            ],
            [0.015, 0.012, 0.01, 0.008],
            trim,
            5,
        )
    for i in range(3):
        oval(0.022, 1.22 - i * 0.09, 0.159, 0.016, 0.017, 0.014, BRASS, 8)
    lathe(
        0,
        0,
        [(1.61, 0.085), (1.67, 0.08), (1.69, 0.091), (1.72, 0.05), (1.77, 0.063), (1.81, 0.02)],
        lambda i, j: IVORY if i < 3 else BRASS,
        14,
    )
    finish(name, location)


def market():
    for x in (-1.46, 1.46):
        lathe(
            x,
            -0.7,
            [
                (0, 0.14),
                (0.06, 0.17),
                (0.12, 0.125),
                (0.25, 0.099),
                (2.52, 0.075),
                (2.62, 0.115),
                (2.70, 0.095),
            ],
            OAK,
            12,
        )
        sweep(
            [(x, 2.17, -0.7), (x, 2.40, -0.42), (x, 2.51, -0.12), (x, 2.55, 0.37)],
            [0.065, 0.06, 0.052, 0.045],
            WOOD,
        )
    for x in (-1.46, 1.46):
        beam((x, 2.92, -0.93), (x, 2.55, 0.95), 0.052, WALNUT)
    beam((-1.64, 2.92, -0.92), (1.64, 2.92, -0.92), 0.061, WOOD)
    beam((-1.64, 2.53, 0.98), (1.64, 2.53, 0.98), 0.054, BRASS)
    finish("MarketFrame", (-8, 0, 10))
    for j in range(7):
        x = (j - 3) * 0.466
        rows = []
        for z, y in [
            (-0.97, 2.97),
            (-0.70, 2.85),
            (-0.28, 2.71),
            (0.16, 2.67),
            (0.57, 2.62),
            (0.98, 2.58),
            (1.003, 2.52),
            (1.036, 2.35),
            (1.037, 2.34),
        ]:
            rows.append(
                [
                    (
                        x + u * 0.466,
                        y + (0.083 * (abs(u) * 2) ** 2 if z > 1 else -0.033 * (1 - (2 * u) ** 2)),
                        z,
                    )
                    for u in (-0.50, -0.25, 0, 0.25, 0.50)
                ]
            )
        for i, (row, nxt) in enumerate(zip(rows, rows[1:])):
            for k in range(4):
                tint = (IVORY if j % 2 else "ffffff") if i < 7 else HONEY
                face(tuple(vertex(p, tint) for p in [row[k], nxt[k], nxt[k + 1], row[k + 1]]))
    finish("StripedCanvas", (-8, 0, 10))


def knight():
    lathe(
        0,
        0,
        [
            (0, 0.85),
            (0.10, 0.97),
            (0.22, 0.96),
            (0.29, 0.82),
            (0.36, 0.79),
            (0.40, 0.72),
            (0.51, 0.72),
            (0.57, 0.64),
            (0.69, 0.60),
            (0.83, 0.65),
            (0.91, 0.67),
        ],
        lambda i, j: BRASS if i in (3, 7) else STONE,
        32,
    )
    # Mane swept back, poll over the upright neck, muzzle pulled in to the chest.
    loft(
        [
            (0, 0.86, -0.08, 0.46, 0.50),
            (0, 1.11, -0.12, 0.45, 0.51),
            (0, 1.43, -0.14, 0.36, 0.45),
            (0, 1.74, -0.09, 0.30, 0.42),
            (0, 2.04, 0.019, 0.27, 0.36),
            (0, 2.19, 0.12, 0.25, 0.32),
            (0, 2.26, 0.16, 0.19, 0.23),
        ],
        IVORY,
        20,
    )
    sweep(
        [(0, 2.10, 0.27), (0, 2.02, 0.44), (0, 1.88, 0.61), (0, 1.76, 0.68), (0, 1.70, 0.66)],
        [0.202, 0.204, 0.172, 0.157, 0.113],
        SAND,
        14,
    )
    for s in (-1, 1):
        sweep(
            [(s * 0.132, 2.19, 0.05), (s * 0.151, 2.31, 0.029), (s * 0.177, 2.45, -0.031)],
            [0.093, 0.063, 0.006],
            SAND,
            9,
        )
        oval(s * 0.225, 2.081, 0.32, 0.036, 0.044, 0.059, BRASS)
        oval(s * 0.133, 1.811, 0.695, 0.026, 0.034, 0.043, SHALE, 10)
    for i in range(8):
        t = i / 7
        p = (0, 2.22 - t * 0.97, 0.042 - 0.50 * sin(t * 1.5))
        vane(
            p,
            (0, p[1] + 0.07, p[2] - 0.26),
            (0, p[1] - 0.16, p[2] - 0.42),
            0.17 - 0.04 * t,
            (1, 0, 0),
            ["ae987b", "b9a488", "c3ae90"][i % 3],
        )
    finish("CarvedKnight", (4, 0, 10))


def observatory():
    r = 2.04
    # Separate folded copper gores with a raised standing seam. Leave an actual
    # aperture under the telescope; the backing provides its dark interior.
    for j in range(16):
        a, b = j * tau / 16, (j + 1) * tau / 16
        rows = []
        for i in range(10):
            v = i * pi / 18
            radius = max(0.018, r * cos(v))
            rows.append(
                [
                    (radius * sin(a + (b - a) * u), r * sin(v), radius * cos(a + (b - a) * u))
                    for u in (0, 0.25, 0.5, 0.75, 1)
                ]
            )
        for i, (row, nxt) in enumerate(zip(rows, rows[1:])):
            if j in (0, 15) and i > 1:
                continue
            for k in range(4):
                face(
                    tuple(
                        vertex(p, ["696e89", "758097", "647c8b", "748495"][(j + j // 4) % 4])
                        for p in [row[k], row[k + 1], nxt[k + 1], nxt[k]]
                    )
                )
        path = [row[0] for row in rows]
        if j != 0:
            sweep(path, [0.027] * len(path), BRASS, 6)
    lathe(0, 0, [(-0.07, r), (-0.03, r + 0.04), (0.036, r + 0.04), (0.062, r)], JADE, 48)
    oval(0, 0.40, 0, 1.88, 1.53, 1.88, INK, 22)
    path = [(0, 0.62, 0.53), (0, 1.19, 0.98), (0, 1.58, 1.30), (0, 2.16, 1.77)]
    sweep(path, [0.22, 0.25, 0.20, 0.20], JADE, 18)
    sweep([(0, 2.06, 1.69), (0, 2.20, 1.81), (0, 2.23, 1.83)], [0.25, 0.25, 0.22], BRASS, 20)
    sweep([(0, 2.226, 1.83), (0, 2.25, 1.854)], [0.191, 0.175], "96ced0", 20)
    finish("ObservatoryDome", (17, 0, 7))


def clocktower():
    plank(0, 1.42, 0, 1.66, 2.84, 1.66, STONE)
    for x in (-0.78, 0.78):
        for z in (-0.78, 0.78):
            plank(x, 1.43, z, 0.18, 2.86, 0.18, IVORY)
    for y, w, h, c in [
        (1.06, 1.81, 0.11, WOOD),
        (1.20, 1.75, 0.095, IVORY),
        (2.61, 1.78, 0.09, SAND),
        (2.86, 1.91, 0.18, WOOD),
        (3.01, 2.08, 0.13, BRASS),
    ]:
        plank(0, y, 0, w, h, w, c)
    lathe(
        0,
        0,
        [(3.04, 1.50), (3.13, 1.50), (3.23, 1.23), (3.47, 0.91), (3.76, 0.74), (3.86, 0.70)],
        lambda i, j: [IRON, JADE, MINT, JADE, JADE, BRASS][i],
        4,
        False,
        pi / 4,
    )
    lathe(
        0,
        0,
        [(3.82, 0.63), (4.08, 0.61), (4.15, 0.72), (4.23, 0.64), (4.48, 0.25), (4.64, 0.088)],
        lambda i, j: [WOOD, INK, BRASS, JADE, MINT, BRASS][i],
        8,
        False,
    )
    for j in range(8):
        a = j * tau / 8
        beam((0.59 * sin(a), 3.85, 0.59 * cos(a)), (0.59 * sin(a), 4.10, 0.59 * cos(a)), 0.035, WOOD)
    finish("TideClock", (19, 0, 10))


def well():
    masonry(0, 0, 1.24, 0.03, 0.82, 13, 3)
    lathe(
        0,
        0,
        [(0.82, 1.21), (0.845, 1.31), (0.945, 1.31), (0.99, 1.23), (0.99, 1.002), (0.92, 0.98)],
        SAND,
        40,
        caps=False,
    )
    for x in (-1.07, 1.07):
        plank(x, 1.61, 0, 0.16, 3.22, 0.21, OAK)
        for z in (-0.82, 0.82):
            beam((x, 2.13, 0), (x, 3.25 - abs(z) * 0.79, z), 0.059, WOOD)
            beam((x, 3.26, 0), (x, 3.25 - abs(z) * 0.79, z), 0.058, WALNUT)
        oval(x, 1.95, 0.118, 0.081, 0.081, 0.031, BRASS)
    for side in (-1, 1):
        for r in range(4):
            for j in range(10 - r % 2):
                x = (j - (9 - r % 2) / 2) * 0.30
                near = r * 0.247
                outline = [
                    (-0.157, -0.07),
                    (0.158, -0.07),
                    (0.158, 0.17),
                    (0.13, 0.242),
                    (0, 0.27),
                    (-0.13, 0.24),
                    (-0.157, 0.17),
                ]
                rows = [
                    [
                        (x + u, 3.31 - (near + v) * 0.79 - 0.015 * r + dy, side * (near + v))
                        for u, v in outline
                    ]
                    for dy in (-0.038, 0)
                ]
                rings(rows, ["a85f4c", "bc785c", "ac6955", "bf8065"][(j * 3 + r) % 4], False)
    beam((-1.57, 3.35, 0), (1.57, 3.35, 0), 0.065, WOOD)
    finish("VillageWell", (21, 0, 4))


def scales():
    lathe(
        0,
        0,
        [
            (0, 0.86),
            (0.13, 0.90),
            (0.20, 0.84),
            (0.28, 0.68),
            (0.38, 0.61),
            (0.44, 0.36),
            (0.62, 0.25),
            (0.73, 0.18),
            (2.38, 0.103),
            (2.46, 0.17),
            (2.56, 0.09),
        ],
        lambda i, j: STONE if i < 5 else JADE,
        24,
    )
    oval(0, 2.61, 0, 0.144, 0.18, 0.145, HONEY)
    for s in (-1, 1):
        sweep(
            [
                (0, 2.50, 0),
                (s * 0.27, 2.37, 0),
                (s * 0.65, 2.43, 0),
                (s * 0.91, 2.58, 0),
                (s * 1.02, 2.52, 0),
            ],
            [0.076, 0.056, 0.039, 0.046, 0.029],
            BRASS,
        )
        for j in range(3):
            a = j * tau / 3
            beam((s * 1.02, 2.50, 0), (s * 1.02 + 0.33 * sin(a), 1.91, 0.33 * cos(a)), 0.012, BRASS)
        lathe(
            s * 1.02,
            0,
            [
                (1.72, 0.095),
                (1.77, 0.22),
                (1.88, 0.36),
                (1.92, 0.37),
                (1.93, 0.33),
                (1.87, 0.26),
                (1.79, 0.09),
            ],
            HONEY,
            20,
        )
    vane((0, 2.65, 0), (0, 2.85, 0.036), (0, 3.04, 0), 0.15, (1, 0, 0), JADE)
    finish("JudgesScales", (15, 0, 10))


def field_horn():
    lathe(
        0,
        0,
        [(0, 0.81), (0.11, 0.85), (0.19, 0.70), (0.25, 0.66), (0.28, 0.38), (0.86, 0.24), (0.98, 0.31)],
        STONE,
        20,
    )
    sweep(
        [
            (-0.11, 0.90, 0),
            (-0.28, 1.15, 0),
            (-0.37, 1.48, 0),
            (-0.29, 1.74, 0),
            (-0.12, 1.85, 0),
            (0.18, 1.96, 0.006),
            (0.40, 2.14, 0.014),
            (0.54, 2.42, 0.023),
            (0.61, 2.60, 0.03),
        ],
        [0.09, 0.13, 0.15, 0.16, 0.177, 0.191, 0.218, 0.28, 0.44],
        HONEY,
        18,
    )
    sweep([(0.59, 2.59, 0.03), (0.61, 2.64, 0.03), (0.62, 2.65, 0.03)], [0.44, 0.46, 0.41], BRASS, 20)
    sweep([(0.62, 2.65, 0.03), (0.624, 2.664, 0.03)], [0.399, 0.394], WALNUT, 24)
    sweep(
        [
            (-0.21, 1.02, 0),
            (0.084, 0.99, 0),
            (0.34, 1.09, 0),
            (0.37, 1.30, 0),
            (0.21, 1.44, 0),
            (-0.10, 1.51, 0),
            (-0.25, 1.64, 0),
            (-0.24, 1.85, 0),
            (-0.42, 2.04, 0),
            (-0.54, 2.05, 0),
        ],
        [0.075, 0.09, 0.101, 0.098, 0.084, 0.067, 0.057, 0.047, 0.041, 0.069],
        BRASS,
        12,
    )
    for s in (-1, 1):
        sweep(
            [(s * 0.21, 0.43, 0), (s * 0.38, 0.72, 0), (s * 0.35, 1.01, 0), (s * 0.25, 1.14, 0)],
            [0.10, 0.08, 0.061, 0.058],
            JADE,
        )
    finish("BuglersHorn", (11, 0, 6))


def tide_sail():
    for i in range(3):
        x = (i - 1) * 0.23
        lathe(x, -0.05, [(0, 0.14), (0.13, 0.16), (0.53 + 0.08 * i, 0.125)], WOOD, 12)
    lathe(0, 0, [(0.03, 0.13), (0.66, 0.153), (3.78, 0.079), (4.37, 0.051)], OAK, 14)
    beam((-1.27, 3.74, 0), (1.58, 4.06, 0), 0.052, WOOD)
    beam((-0.96, 1.48, 0.06), (1.06, 2.07, 0.03), 0.043, OAK)
    for j in range(6):
        rows = []
        for k in range(9):
            v = k / 8
            row = []
            for u in (j / 6, (j + 0.52) / 6, (j + 1) / 6):
                x = (-0.95 + 2.02 * u) * (1 - v) + (-1.24 + 2.76 * u) * v
                y = (1.49 + 0.59 * u) * (1 - v) + (3.71 + 0.32 * u) * v
                row.append((x, y, 0.045 + 0.54 * sin(pi * u) * sin(pi * v) + 0.04 * sin(pi * u)))
            rows.append(row)
        for row, nxt in zip(rows, rows[1:]):
            for k in range(2):
                face(
                    tuple(
                        vertex(p, [IVORY, "e7d5b4", "a35f4c", "bc7460", IVORY, "ecdfbf"][j])
                        for p in [row[k], row[k + 1], nxt[k + 1], nxt[k]]
                    )
                )
    for a, b in [
        ((-1.25, 3.75, 0), (-0.12, 0.55, 0)),
        ((1.54, 4.03, 0), (0.24, 0.56, -0.10)),
        ((-0.96, 1.49, 0.06), (0, 0.72, 0.04)),
    ]:
        beam(a, b, 0.014, BRASS, n=6)
    oval(0, 4.38, 0, 0.068, 0.10, 0.068, BRASS)
    finish("HarbourSail", (14, 0, 1))


def crab(name, shell, shadow, location):
    # A broad swimming-crab carapace, notched at the sides, with the legs
    # tucked like the overlapping fingers of a hand against the lectern.
    layers = [
        (-0.19, 0.24, 0.15),
        (-0.13, 0.38, 0.22),
        (-0.045, 0.47, 0.265),
        (0.08, 0.44, 0.269),
        (0.16, 0.33, 0.21),
        (0.205, 0.18, 0.13),
        (0.217, 0.055, 0.05),
    ]
    rows = []
    for y, rx, rz in layers:
        row = []
        for j in range(28):
            a = j * tau / 28
            points = 0.053 if j % 2 and abs(sin(a)) > 0.75 else 0
            row.append(((rx + points) * sin(a), y, rz * cos(a)))
        rows.append(row)
    rings(rows, lambda i, j: shadow if i < 2 else shell)
    for s in (-1, 1):
        sweep(
            [(s * 0.17, 0.091, 0.177), (s * 0.20, 0.18, 0.206), (s * 0.22, 0.25, 0.22)],
            [0.057, 0.044, 0.048],
            shell,
        )
        oval(s * 0.22, 0.25, 0.225, 0.065, 0.066, 0.058, INK)
        oval(s * 0.23, 0.267, 0.27, 0.016, 0.016, 0.013, IVORY, 10)
        for j in range(3):
            z = 0.06 - j * 0.11
            sweep(
                [
                    (s * 0.28, -0.082, z),
                    (s * (0.45 + 0.025 * j), -0.04, z - 0.021),
                    (s * (0.55 + 0.020 * j), -0.107, z - 0.094),
                    (s * (0.59 - 0.005 * j), -0.246, z - 0.145),
                ],
                [0.063, 0.053, 0.035, 0.009],
                shell,
                8,
            )
        for j in range(3):
            vane(
                (s * 0.046, 0.172, 0.134 - j * 0.062),
                (s * 0.18, 0.218, 0.078 - j * 0.071),
                (s * 0.29, 0.13, 0.010 - j * 0.069),
                0.022,
                (0, 0, 1),
                HONEY,
            )
    finish(name, location)


def pincer():
    sweep(
        [(0, 0, 0), (0.09, 0.045, 0.040), (0.144, 0.112, 0.081), (0.135, 0.197, 0.106)],
        [0.070, 0.084, 0.075, 0.121],
        CLAY,
        12,
    )
    loft(
        [
            (0.135, 0.12, 0.095, 0.075, 0.066),
            (0.15, 0.19, 0.112, 0.133, 0.092),
            (0.13, 0.267, 0.118, 0.138, 0.097),
            (0.105, 0.32, 0.121, 0.106, 0.080),
        ],
        ROSE,
        14,
    )
    sweep(
        [(0.035, 0.274, 0.124), (-0.013, 0.35, 0.154), (-0.038, 0.421, 0.159), (-0.025, 0.48, 0.145)],
        [0.075, 0.066, 0.033, 0.008],
        CLAY,
    )
    sweep(
        [(0.163, 0.285, 0.13), (0.188, 0.358, 0.14), (0.143, 0.418, 0.151), (0.093, 0.438, 0.152)],
        [0.079, 0.066, 0.037, 0.009],
        ROSE,
    )
    finish("StampClaw", (-12, 1.08, 1))


def waymarker():
    lathe(
        0,
        0,
        [
            (0, 0.16),
            (0.09, 0.19),
            (0.19, 0.148),
            (0.26, 0.115),
            (1.01, 0.115),
            (1.1, 0.14),
            (1.18, 0.105),
            (2.76, 0.09),
            (2.83, 0.132),
            (2.90, 0.089),
        ],
        lambda i, j: STONE if i < 3 else OAK,
        10,
    )
    oval(0, 2.95, 0, 0.086, 0.12, 0.086, BRASS, 12)
    outline = [
        (-1.62, 0.18),
        (-1.45, 0.36),
        (1.29, 0.36),
        (1.68, 0),
        (1.29, -0.36),
        (-1.44, -0.36),
        (-1.62, -0.19),
    ]
    for z, d, scale, col in [
        (0, 0.24, 1, WALNUT),
        (0.124, 0.02, 0.965, BRASS),
        (-0.124, 0.02, 0.965, BRASS),
        (0.141, 0.02, 0.938, JADE),
        (-0.141, 0.02, 0.938, JADE),
    ]:
        rows = [[(x * scale, 2.23 + y * scale, z + depth) for x, y in outline] for depth in (-d / 2, d / 2)]
        rings(rows, col, False)
    for side in (-1, 1):
        for x in (-1.42, 1.26):
            oval(x, 2.23, side * 0.152, 0.038, 0.04, 0.018, HONEY, 10)
    finish("Fingerpost", (-12, 0, 5))


crab("RussetCrab", "b97258", "865c50", (-12, 1, 1))
crab("SlateCrab", "7a9293", "546b75", (-13, 1, 1))
pincer()
waymarker()
scales()
field_horn()
tide_sail()
hull()
cabin_lantern()
outfit("LinenForm", JADE, MINT, (7, 0, 4))
outfit("OchreForm", HONEY, IVORY, (8, 0, 4))
market()
knight()
observatory()
clocktower()
well()

lamp()
bench()
cask()
window_box("GeraniumBox", ["cd7065", "db887d", "e7bf88"], (4, 0, 0))
window_box("BlushBox", ["e3b1b9", "f5e1c5"], (4, 0, 1))
shingled_gate()
flagpole()
thread_spool()
heron()
fountain()
mill()
tree_trunk("RoostElm", -1, (-8, 0, 4), perch=True)
tree_trunk("LaneElm", 1, (-5, 0, 0))
tree_trunk("OrchardTrunk", -1, (-5, 0, 4))
for name, coat, wing, x in [("Tawny", "ac825e", "805b46", -8), ("Ash", "8f8990", "696472", -9)]:
    owl_body(name + "Owl", coat, wing, (x, 0, 0))
    owl_head(name + "Mask", coat, wing, (x, 0.74, 0))
eyes()
duck("PondMallard", False, (-6, 0, 2))
duck("Duckling", True, (-7, 0, 2))
lotus()
beacon()
bone()

for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type == "VIEW_3D":
            space = area.spaces.active
            space.shading.color_type = "VERTEX"
            space.region_3d.view_distance = 28
            space.region_3d.view_location = (3, 0, 2)
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(ART / "town.blend"), compress=True)
runpy.run_path(str(ART / "export_town.py"), run_name="__main__")
