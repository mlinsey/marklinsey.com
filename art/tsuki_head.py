"""Tsuki's head as one implicit surface: skull, cheeks, flews, nose fold and jaw.

Plain numpy, so the sculpt can be previewed without Blender. Coordinates match
make_tsuki.py: +X is her left, -Y points along her nose, +Z is up. The head is
modelled with its mouth OPEN by GAPE and then closed through the jaw weights, so
the lips, cheeks and chin are one skin around a real mouth.
"""
import numpy as np

GAPE = np.radians(30)
HINGE = np.array([0, -.60, .80])
EYE, EYE_R = np.array([.172, -.712, 1.026]), .080
EYE_AXIS = np.array([.30, -.95, .06]) / np.linalg.norm([.30, -.95, .06])


def ell(p, centre, radii):
    """Approximate distance to an ellipsoid."""
    q = p - centre
    k0 = np.linalg.norm(q / radii, axis=-1)
    k1 = np.linalg.norm(q / np.square(radii), axis=-1)
    return k0 * (k0 - 1) / np.maximum(k1, 1e-6)


def smin(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * k / 4


def smax(a, b, k):
    return -smin(-a, -b, k)


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def gauss(x, z, cx, cz, wx, wz):
    return np.exp(-((x - cx) / wx) ** 2 - ((z - cz) / wz) ** 2)


def tube(p, points, radii):
    """A tapered roll of skin through a few control points."""
    best = np.full(p.shape[:-1], 9.)
    for a, b, ra, rb in zip(points, points[1:], radii, radii[1:]):
        a, b = np.array(a), np.array(b)
        t = np.clip(((p - a) @ (b - a)) / ((b - a) @ (b - a)), 0, 1)
        best = np.minimum(best, np.linalg.norm(p - a - t[..., None] * (b - a), axis=-1) - (ra + (rb - ra) * t))
    return best


def spline(keys, count):
    """Catmull-Rom samples, so a fold has no knuckles."""
    keys = np.array(keys, float)
    ends = np.vstack([keys[1] * [-1, 1, 1] if keys[0][0] == 0 else 2 * keys[0] - keys[1], keys, 2 * keys[-1] - keys[-2]])
    out = []
    for t in np.linspace(0, len(keys) - 1 - 1e-6, count):
        i, u = int(t), t - int(t)
        a, b, c, d = ends[i:i + 4]
        out.append(.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u ** 3))
    return np.array(out)


# One soft roll of skin runs over the nose and around the muzzle, with a crease along its outer side. Both sink into
# the cheeks below the eyes and are gone before the jaw, so the muzzle never looks like a separate piece.
FOLD = spline([(0, -.838, 1.010), (.056, -.833, 1.000), (.104, -.822, .969), (.138, -.841, .926), (.164, -.843, .889), (.184, -.827, .853), (.191, -.796, .815)], 25)
FOLD_R = np.interp(np.linspace(0, 1, 25), [0, .25, .42, 1], [.024, .026, .0234, .010])
CREASE = spline([(0, -.817, 1.023), (.033, -.815, 1.020), (.064, -.809, 1.010), (.094, -.797, .993), (.129, -.800, .961), (.163, -.823, .931), (.194, -.823, .902), (.215, -.802, .866), (.223, -.768, .826), (.212, -.705, .790)], 37)
CREASE_R = np.interp(np.linspace(0, 1, 37), [0, .4, 1], [.004, .005, -.036])


def turn_x(p, angle):
    c, s = np.cos(angle), np.sin(angle)
    q = p - HINGE
    return np.stack([q[..., 0], q[..., 1] * c - q[..., 2] * s, q[..., 1] * s + q[..., 2] * c], -1) + HINGE


def upper(p):
    """Everything carried by the skull, with the palate hollowed out."""
    x, y, z = np.abs(p[..., 0]), p[..., 1], p[..., 2]
    # Behind the ears the crown domes at the midline, and the skull tapers into the neck.
    back = step(-.64, -.44, y)
    p = np.stack([x * (1 + .60 * back * step(1.14, .88, z)), y, z - .036 * back * gauss(x, 0, 0, 0, .17, 1) * step(.95, 1.10, z)], -1)
    d = ell(p, (0, -.550, 1.038), (.256, .245, .217))                      # skull
    d = smin(d, ell(p, (.116, -.590, 1.106), (.116, .172, .102)), .06)   # broad, softly rounded crown
    d = smin(d, ell(p, (.170, -.622, .956), (.112, .168, .162)), .07)    # cheek
    d = smin(d, ell(p, (.160, -.695, 1.100), (.084, .072, .048)), .05)   # brow
    d = smin(d, ell(p, (0, -.60, .800), (.155, .15, .085)), .08)          # throat
    d = smin(d, ell(p, (0, -.745, .915), (.160, .135, .095)), .06)       # muzzle root
    d = smin(d, ell(p, (0, -.800, .971), (.080, .078, .048)), .035)      # bridge under the nose
    d = smin(d, ell(p, (0, -.415, .945), (.180, .135, .165)), .08)       # scruff, on its way into the neck
    # Orbits: a shallow dish, so the globes sit in the skull.
    d = smax(d, -(np.linalg.norm(p - (EYE + EYE_AXIS * .098), axis=-1) - .062), .05)
    pads = ell(p, (.084, -.812, .852), (.088, .102, .094))               # flews, full enough to hang over the lower lip
    pads = smin(pads, ell(p, (.152, -.742, .854), (.084, .122, .092)), .05)   # and over the corners of the mouth
    pads = smin(pads, ell(p, (0, -.796, .846), (.034, .085, .044)), .02)  # median lip, set back in a cleft
    d = smin(d, pads, .026)
    d = smin(d, ell(p, (.160, -.530, 1.110), (.080, .075, .095)), .09)    # fleshy ear base
    side = step(.11, .19, x) * step(1, 1.6, from_eye(p))                 # softer edges on the cheeks, clear of the eyelids
    d = smin(d, tube(p, FOLD, FOLD_R), .010 + .020 * side)
    d = smax(d, -tube(p, CREASE, CREASE_R), .018 + .032 * side)
    d = smax(d, -ell(p, (0, -.930, .948), (.086, .092, .043)), .015)      # seat of the nose leather
    roof = ell(p, (0, -.738, .792), (.176, .154, .064))
    return smax(d, -roof, .020), roof


def lower(p):
    """The mandible with its mouth floor, in the closed position."""
    p = np.concatenate([np.abs(p[..., :1]), p[..., 1:]], -1)
    d = ell(p, (0, -.730, .776), (.142, .146, .062))
    d = smin(d, ell(p, (0, -.846, .791), (.092, .040, .043)), .05)       # chin and lower lip
    d = smin(d, ell(p, (.135, -.720, .774), (.049, .110, .030)), .03)    # soft lip that meets the cheek all the way to the corner
    d = smin(d, ell(p, (.124, -.728, .797), (.048, .096, .030)), .03)    # its rim, tucked inside the cheeks
    floor = ell(p, (0, -.728, .824), (.143, .112, .044))
    return smax(d, -floor, .016), floor


def head(p, gape=GAPE):
    """Signed distance, plus which part owns the surface and how far inside the mouth it is."""
    up, roof = upper(p)
    low, floor = lower(turn_x(p, -gape))
    d = smin(up, low, .035)
    return d, up - low, np.minimum(roof, floor)


def gradient(p, gape=GAPE, e=1e-3):
    g = np.stack([head(p + np.eye(3)[i] * e, gape)[0] - head(p - np.eye(3)[i] * e, gape)[0] for i in range(3)], -1)
    return g / (2 * e)


def surface_nets(size, gape=GAPE, low=(-.36, -.96, .52), high=(.36, -.26, 1.31)):
    """Uniform quads on the zero surface, then snapped exactly onto it."""
    axes = [np.arange(a, b + size, size) for a, b in zip(low, high)]
    # Put a cell wall on x = 0, so the two halves mirror each other.
    axes[0] = np.arange(-round(high[0] / size), round(high[0] / size) + 1) * size
    shape = [len(a) for a in axes]
    grid = np.stack(np.meshgrid(*axes, indexing='ij'), -1)
    v = np.stack([head(slab, gape)[0] for slab in grid])
    inside = v < 0
    total, count = np.zeros([n - 1 for n in shape] + [3]), np.zeros([n - 1 for n in shape])
    for axis in range(3):
        a = [slice(None)] * 3; b = [slice(None)] * 3
        a[axis], b[axis] = slice(0, -1), slice(1, None)
        va, vb = v[tuple(a)], v[tuple(b)]
        cross = inside[tuple(a)] != inside[tuple(b)]
        t = np.where(cross, va / np.where(cross, va - vb, 1), 0)
        point = grid[tuple(a)] + t[..., None] * np.eye(3)[axis] * size
        others = [i for i in range(3) if i != axis]
        for da in (0, 1):
            for db in (0, 1):
                s = [slice(None)] * 3
                for o, shift in zip(others, (da, db)):
                    s[o] = slice(shift, shape[o] - 1 + shift)
                total += np.where(cross[tuple(s)][..., None], point[tuple(s)], 0)
                count += cross[tuple(s)]
    index = np.full(count.shape, -1)
    used = count > 0
    index[used] = np.arange(used.sum())
    points = total[used] / count[used][:, None]
    quads = []
    for axis in range(3):
        i, j = [(1, 2), (2, 0), (0, 1)][axis]
        a = [slice(1, -1)] * 3; b = [slice(1, -1)] * 3
        a[axis], b[axis] = slice(0, -1), slice(1, None)
        ia, ib = inside[tuple(a)], inside[tuple(b)]
        where = np.argwhere(ia != ib)
        offset = np.ones(3, int); offset[axis] = 0
        cell = where + offset
        ei, ej = np.eye(3, dtype=int)[i], np.eye(3, dtype=int)[j]
        ring = np.stack([index[tuple((cell - s).T)] for s in (0 * ei, ei, ei + ej, ej)], 1)
        flip = ~ia[tuple(where.T)]
        ring[flip] = ring[flip][:, ::-1]
        quads.append(ring)
    for _ in range(3):
        g = gradient(points, gape)
        points -= (head(points, gape)[0] / np.maximum((g * g).sum(-1), .05))[:, None] * g
    return points, np.concatenate(quads)


# ---------------------------------------------------------------- eyelids
# Lids are rings around each opening. Every ring is placed by one function of
# how far the lid has travelled, so open, half shut and shut all ride the globe.
E2 = np.cross(np.cross(EYE_AXIS, [0, 0, 1.]), EYE_AXIS); E2 /= np.linalg.norm(E2)
E1 = np.cross(EYE_AXIS, E2) * -1                              # towards the outer corner
if E1[0] < 0:
    E1 = -E1
SEGMENTS = 56
ANGLE = np.arange(SEGMENTS) * 2 * np.pi / SEGMENTS
RINGS = np.array([0, 0, .045, .13, .25, .40, .58, .78, 1.])   # the first is tucked behind the margin


def opening(shut=0., wide=0., smile=0., worry=0.):
    """Lid margin in the plane facing the eye: distance towards the outer corner, and up."""
    c, s = np.cos(ANGLE), np.sin(ANGLE)
    u = .0655 * c
    top = .0485 * np.abs(s) ** .92 * (1 + .36 * wide)
    low = -.0530 * np.abs(s) ** .92 * (1 + .10 * wide)
    lean = -.05 * u                                           # a hair of droop at the outer corner
    across = 1 - (u / .0655) ** 2
    low = low + smile * (.044 * across + .010 * np.sqrt(np.maximum(across, 0)))
    # Shut, both margins share this line. A smile bends it into an arch.
    seam = low + .14 * (top - low)
    seam = seam + smile * (.036 * across - .014 - seam)
    top, low = top + shut * (seam - .003 - top), low + shut * (seam - low)
    top = top - worry * (.30 * u + .004) * np.sqrt(np.maximum(across, 0))
    return u, np.where(s >= 0, np.maximum(top, low), low) + lean


RIM = .108, .075, .104, .070                                  # outer, inner, upper and lower reach


def rim():
    c, s = np.cos(ANGLE), np.sin(ANGLE)
    return np.where(c > 0, RIM[0], RIM[1]) * c, np.where(s > 0, RIM[2], RIM[3]) * s


def face_depth(u, v):
    """Height of the bare head surface over the plane through the middle of the globe."""
    p = EYE + u[..., None] * E1 + v[..., None] * E2 + .16 * EYE_AXIS
    t = np.zeros(u.shape)
    for _ in range(60):
        t += .75 * head(p - t[..., None] * EYE_AXIS)[0]
    return .16 - t


def lid_rings(**pose):
    """Points of every ring, from the tucked edge to the ring that meets the face."""
    mu, mv = opening(**pose)
    ou, ov = rim()
    out = []
    for k, t in enumerate(RINGS):
        u, v = mu + (ou - mu) * t, mv + (ov - mv) * t
        lift = EYE_R + (-.010 if k == 0 else .0045 + .0035 * step(0, .13, t))
        upper_lid = np.sin(ANGLE) >= 0
        lift = lift + np.where(upper_lid, .0015, 0) * (k > 0)
        globe = np.sqrt(np.maximum(lift ** 2 - u * u - v * v, 0)) - 2.2 * np.maximum(np.hypot(u, v) - lift * .96, 0)
        skin = face_depth(u, v)
        depth = globe + (smax(globe, skin, .018) - globe) * step(.02, .45, t)
        out.append(EYE + u[:, None] * E1 + v[:, None] * E2 + depth[:, None] * EYE_AXIS)
    return np.array(out)


def from_eye(p):
    """How far a point of the +X half lies from the middle of the eye. It is 1 on the ring where the lids meet the face."""
    u, v = (p - EYE) @ E1, (p - EYE) @ E2
    return np.hypot(u / np.where(u > 0, RIM[0], RIM[1]), v / np.where(v > 0, RIM[2], RIM[3]))


def in_socket(p, grow=1.):
    """Is this point of the +X half inside the ring that the lids replace?"""
    q = p - EYE
    return (from_eye(p) < grow) & (q @ EYE_AXIS > -.03), np.arctan2(q @ E2, q @ E1)
