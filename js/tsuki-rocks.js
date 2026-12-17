// Sculpted climbable rocks and stepped outcrops. Every mesh vertex is generated
// from the same analytical surface function used for collision and paw support.
window.TsukiRocks = (() => {
  'use strict';
  const T = window.THREE;
  const { mulberry, clamp } = window.Play.kit;
  const smooth = (a, b, x) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };

  function rMod(lobe, theta) {
    const mod = 1
      + lobe.a2 * Math.cos(2 * theta + lobe.p2)
      + lobe.a3 * Math.cos(3 * theta + lobe.p3)
      + lobe.a5 * Math.cos(5 * theta + lobe.p5);
    return clamp(mod, 0.78, 1.24);
  }

  function localSample(lobe, x, z) {
    const dx = x - lobe.cx, dz = z - lobe.cz;
    const lx = dx * lobe.cos + dz * lobe.sin;
    const lz = -dx * lobe.sin + dz * lobe.cos;
    const nx = lx / lobe.rx, nz = lz / lobe.rz;
    const theta = Math.atan2(nz, nx);
    if (lobe.isSlab) {
      const ax = Math.abs(nx), az = Math.abs(nz);
      const ax2 = ax * ax, az2 = az * az;
      const u = Math.pow(ax2 * ax2 + az2 * az2, 0.25);
      const effR = Math.hypot(lobe.rx * Math.cos(theta), lobe.rz * Math.sin(theta));
      return { u, lx, lz, theta, effR, mod: 1 };
    }
    const rawR = Math.sqrt(nx * nx + nz * nz);
    const mod = rMod(lobe, theta);
    const u = rawR / mod;
    const ex = lobe.rx * Math.cos(theta), ez = lobe.rz * Math.sin(theta);
    const effR = Math.sqrt(ex * ex + ez * ez) * mod;
    return { u, lx, lz, theta, effR, mod };
  }

  function lobeTopY(lobe, lx, lz, u) {
    const crown = Math.min(u, 0.76) / 0.76;
    let y = lobe.topY
      + lobe.dome * (1 - crown * crown)
      + lobe.tiltX * lx + lobe.tiltZ * lz
      + 0.028 * Math.sin(lx * 2.7 + lobe.seed) * Math.cos(lz * 2.3 - lobe.seed);
    if (u > 0.76) {
      y -= 0.14 * smooth(0.76, 0.88, u);
    }
    return y;
  }

  const PALETTES = {
    lawn: {
      rock: ['#cec2ab', '#b8ad98', '#9b9180', '#ada28e'],
      moss: ['#7f9d47', '#96b253'],
      skirt: '#696359',
    },
    work: {
      rock: ['#cbb392', '#b69d7c', '#947f67', '#bfa788'],
      moss: ['#889e4b', '#9db059'],
      skirt: '#6c5d4e',
    },
    old: {
      rock: ['#9aa1a4', '#828a90', '#697179', '#8c9499'],
      moss: ['#608f54', '#77a65c'],
      skirt: '#525960',
    },
  };

  function appendLobeTriangles(lobe, terrain, positions, colors, rand) {
    const rings = [0.24, 0.50, 0.74, 0.86, 0.96, 1.04, 1.12];
    const sectors = 16;
    const tau = Math.PI * 2;
    const center = { x: lobe.cx, y: lobeTopY(lobe, 0, 0, 0), z: lobe.cz, gy: lobe.baseY };

    const grid = rings.map((u, ri) => {
      const row = [];
      for (let s = 0; s < sectors; s++) {
        const theta = (s / sectors) * tau;
        const mod = rMod(lobe, theta);
        const lx = Math.cos(theta) * lobe.rx * mod * u;
        const lz = Math.sin(theta) * lobe.rz * mod * u;
        const wx = lobe.cx + lx * lobe.cos - lz * lobe.sin;
        const wz = lobe.cz + lx * lobe.sin + lz * lobe.cos;
        const groundY = terrain(wx, wz);
        let wy;
        if (u <= 0.86) {
          wy = Math.max(groundY + 0.04, lobeTopY(lobe, lx, lz, u));
        } else if (ri === 4) {
          // Cliff shoulder with slight faceted crag variation.
          const shoulder = lobeTopY(lobe, lx * 0.86 / u, lz * 0.86 / u, 0.86);
          const crag = 0.06 * Math.sin(theta * 5 + lobe.seed) + 0.04 * Math.cos(theta * 3 - lobe.seed);
          wy = groundY + 0.04 + Math.max(0, shoulder - groundY - 0.04) * (0.42 + crag);
        } else if (ri === 5) {
          wy = groundY - 0.16;
        } else {
          wy = groundY - 0.55;
        }
        row.push({ x: wx, y: wy, z: wz, gy: groundY });
      }
      return row;
    });

    const pal = PALETTES[lobe.zone] || PALETTES.lawn;
    const skirtCol = new T.Color(pal.skirt);
    const rockCols = pal.rock.map(h => new T.Color(h));
    const mossCols = pal.moss.map(h => new T.Color(h));
    const tint = new T.Color();

    function pushTri(a, b, c, ringIndex) {
      const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z;
      const acx = c.x - a.x, acy = c.y - a.y, acz = c.z - a.z;
      const nx = aby * acz - abz * acy;
      const ny = abz * acx - abx * acz;
      const nz = abx * acy - aby * acx;
      const nLen = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      const nY = ny / nLen;
      const midX = (a.x + b.x + c.x) / 3;
      const midY = (a.y + b.y + c.y) / 3;
      const midZ = (a.z + b.z + c.z) / 3;
      const groundY = (a.gy + b.gy + c.gy) / 3;
      const elev = clamp((midY - groundY) / Math.max(0.25, lobe.topY - groundY), 0, 1);

      const pickIdx = Math.abs(Math.floor((Math.sin(midX * 3.1 + midZ * 2.3 + lobe.seed) * 0.5 + 0.5) * rockCols.length)) % rockCols.length;
      tint.copy(rockCols[pickIdx]);
      // Subtle strata bands and per-facet tonal variety.
      const strata = 0.94 + 0.09 * Math.sin(midY * 7.5 + lobe.seed);
      tint.multiplyScalar(strata * (0.94 + rand() * 0.11));

      // Mossy turf patches on upward-facing crown and shoulder facets.
      const mossPatch = Math.sin(midX * 1.45 + lobe.seed) * Math.cos(midZ * 1.35 - lobe.seed * 0.7);
      if (nY > 0.72 && ringIndex <= 3 && mossPatch > (lobe.mossThreshold ?? 0.08)) {
        const mossCol = mossCols[mossPatch > 0.45 ? 1 : 0];
        const blend = clamp((nY - 0.72) / 0.22, 0, 1) * clamp((mossPatch - (lobe.mossThreshold ?? 0.08)) * 1.8, 0.35, 0.92);
        tint.lerp(mossCol, blend);
      }

      // Darken lower crevices and earth skirt for grounded ambient occlusion.
      const ao = 1 - smooth(0.05, 0.42, elev);
      tint.lerp(skirtCol, ao * 0.62);
      if (ringIndex >= 5) tint.lerp(skirtCol, 0.55);

      positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
      for (let k = 0; k < 3; k++) colors.push(tint.r, tint.g, tint.b);
    }

    // Center cap fan (CCW when viewed from +Y: center -> next -> curr).
    const first = grid[0];
    for (let s = 0; s < sectors; s++) {
      const next = (s + 1) % sectors;
      pushTri(center, first[next], first[s], 0);
    }
    // Concentric rings down to buried skirt.
    for (let ri = 0; ri < rings.length - 1; ri++) {
      const inner = grid[ri], outer = grid[ri + 1];
      for (let s = 0; s < sectors; s++) {
        const next = (s + 1) % sectors;
        pushTri(inner[s], inner[next], outer[s], ri + 1);
        pushTri(inner[next], outer[next], outer[s], ri + 1);
      }
    }
  }

  function build(scene, terrain, config) {
    const {
      marks, plots, toPath, brook, townEdge, solids,
      POND, WORK, entrance, startPose, FACTS, windmillZ,
    } = config;
    const rand = mulberry(4409);

    const testStandpoints = [
      [-2, -56], [-12, 44], [-6.75, 17.28], [60, 8.2],
      [64, 25.5], [-3.375, -3.64], [0, 21], [0, 25.5],
      [startPose.x, startPose.z], [-29, 25.5], [-38, 25.5],
      [55, 45.7], [-111.75, -12], [111.75, -12], [0, -69.75],
    ];

    function zoneFor(x) {
      return x > 37 ? 'work' : x < -38 ? 'old' : 'lawn';
    }

    function footprintClear(cx, cz, radius, allowPondEdge = false) {
      if (townEdge(cx, cz) >= 0.93) return false;
      if (toPath(cx, cz) <= radius + 2.1) return false;
      if (brook.shore(cx, cz) <= radius + 1.8) return false;
      if (Math.hypot(cx, cz) < 11.5 + radius) return false;
      if (Math.hypot(cx - WORK.x, cz - WORK.z) < 11.5 + radius) return false;
      if (Math.hypot(cx - entrance.x, cz - entrance.z) < 11.0 + radius) return false;
      if (Math.hypot(cx - startPose.x, cz - startPose.z) < 6.0 + radius) return false;
      // Keep the mobile south-tap meadow corridor clear.
      if (cx > -9.5 - radius && cx < 0.5 + radius && cz > 25 - radius && cz < 46 + radius) return false;
      // Keep pond interior clear (pond edge rock sits outside POND.r + radius * 0.7).
      const pondPad = allowPondEdge ? POND.r + radius * 0.72 : POND.r + radius + 1.2;
      if (Math.hypot(cx - POND.x, cz - POND.z) < pondPad) return false;
      // Keep Lantern Mill footprint and Windmill knoll center clear.
      if (Math.hypot(cx + 47, cz - 36) < 7.5 + radius) return false;
      if (Math.hypot(cx + 2, cz - windmillZ) < 6.5 + radius) return false;
      // Keep cross-town wayfinding sightline clear.
      if (Math.abs(cz - 25.5) < 4.5 + radius && cx > -76 && cx < 76) return false;
      // Keep tennis ball lane clear.
      if (cx > 3.65 - 2.2 - radius && cx < 3.65 + 2.2 + radius && cz > 5.0 - radius && cz < 15.5 + radius) return false;
      // Keep all dynamic project courtyards clear.
      if (marks.some(m => plots.contains(m, cx, cz, radius + 2.2))) return false;
      // Keep all eight biscuits clear.
      if (FACTS.some(f => Math.hypot(cx - f.x, cz - f.z) < radius + 1.8)) return false;
      // Keep existing solids clear.
      if (solids.some(s => Math.hypot(cx - s.x, cz - s.z) < s.r + radius + 1.1)) return false;
      // Keep smoke test standpoints clear.
      if (testStandpoints.some(([tx, tz]) => Math.hypot(cx - tx, cz - tz) < radius + 2.1)) return false;
      return true;
    }

    const lobes = [];
    const formations = [];

    function makeLobe(cx, cz, rx, rz, yaw, topY, baseY, dome, zone, mossThreshold) {
      const seed = rand() * 100;
      const a2 = 0.05 + rand() * 0.08;
      const a3 = 0.03 + rand() * 0.06;
      const a5 = 0.02 + rand() * 0.04;
      const lobe = {
        cx, cz, rx, rz, yaw,
        cos: Math.cos(yaw), sin: Math.sin(yaw),
        topY, baseY, dome,
        tiltX: (rand() - 0.5) * 0.04,
        tiltZ: (rand() - 0.5) * 0.04,
        seed,
        a2, p2: rand() * 6.28,
        a3, p3: rand() * 6.28,
        a5, p5: rand() * 6.28,
        maxR: Math.max(rx, rz) * 1.24,
        zone,
        mossThreshold,
      };
      return lobe;
    }

    function tryAddFormation(spec) {
      const { id, kind, x, z, yaw = 0, allowPondEdge = false, tiers } = spec;
      const zone = zoneFor(x);
      const cos = Math.cos(yaw), sin = Math.sin(yaw);
      const pending = [];
      const baseAnchor = terrain(x, z);
      for (const tier of tiers) {
        const wx = x + tier.dx * cos - tier.dz * sin;
        const wz = z + tier.dx * sin + tier.dz * cos;
        const maxR = Math.max(tier.rx, tier.rz) * 1.24;
        if (!footprintClear(wx, wz, maxR, allowPondEdge)) return false;
        // Also avoid colliding with already-placed formations.
        if (lobes.some(other => Math.hypot(wx - other.cx, wz - other.cz) < maxR + other.maxR + 1.4)) return false;
        const localGround = terrain(wx, wz);
        const topY = (tier.absolute ? baseAnchor : Math.max(baseAnchor, localGround)) + tier.rise;
        pending.push({ wx, wz, tier, localGround, topY });
      }
      const added = pending.map(({ wx, wz, tier, localGround, topY }) => {
        const lobe = makeLobe(
          wx, wz, tier.rx, tier.rz, yaw + (tier.yaw || 0),
          topY, localGround, tier.dome ?? 0.08, zone, tier.moss ?? 0.06,
        );
        lobes.push(lobe);
        return lobe;
      });
      formations.push({ id, kind, x, z, yaw, zone, lobes: added });
      return true;
    }

    // 1. Flagship multi-tier stepped rock outcrops (2 to 3 tiers, each step 0.44-0.52m).
    // Stepping up from Tier 1 -> Tier 2 -> Tier 3 is always <= 0.56m, while the back of Tier 2/3
    // stands 0.90-1.45m tall and blocks horizontally unless climbed from the stepped side or jumped!
    const multiTierSpecs = [
      {
        // Immediately visible southeast of the entrance/crossroads on the first meadow hill!
        id: 'meadow-overlook', kind: 'outcrop', x: 11.2, z: 32.0, yaw: 0.45,
        tiers: [
          { dx: -1.45, dz: -0.95, rx: 1.55, rz: 1.40, rise: 0.48, dome: 0.06, absolute: true, moss: 0.0 },
          { dx: 0.05, dz: -0.10, rx: 1.65, rz: 1.50, rise: 0.94, dome: 0.08, absolute: true, moss: -0.05 },
          { dx: 1.35, dz: 0.85, rx: 1.55, rz: 1.45, rise: 1.38, dome: 0.09, absolute: true, moss: -0.12 },
        ],
      },
      {
        // West bank of the Duck Pond: climb up to watch the ducklings!
        id: 'pond-lookout', kind: 'outcrop', x: -17.8, z: 36.2, yaw: -0.35, allowPondEdge: true,
        tiers: [
          { dx: -1.15, dz: 0.90, rx: 1.40, rz: 1.30, rise: 0.46, dome: 0.06, absolute: true, moss: -0.15 },
          { dx: 0.20, dz: -0.25, rx: 1.55, rz: 1.45, rise: 0.92, dome: 0.08, absolute: true, moss: -0.20 },
        ],
      },
      {
        // Overlooking Mill Brook south of Ebb.
        id: 'brook-ledge', kind: 'outcrop', x: -29.2, z: 18.5, yaw: 1.15,
        tiers: [
          { dx: -1.10, dz: 0.85, rx: 1.35, rz: 1.25, rise: 0.46, dome: 0.06, absolute: true, moss: -0.12 },
          { dx: 0.25, dz: -0.25, rx: 1.45, rz: 1.35, rise: 0.92, dome: 0.07, absolute: true, moss: -0.18 },
        ],
      },
      {
        // Main Street North Cairn overlooking Ownthread & the windmill meadow.
        id: 'north-cairn', kind: 'outcrop', x: 13.5, z: -32.0, yaw: -0.8,
        tiers: [
          { dx: -1.40, dz: 0.85, rx: 1.55, rz: 1.45, rise: 0.48, dome: 0.06, absolute: true },
          { dx: 0.0, dz: 0.0, rx: 1.65, rz: 1.50, rise: 0.95, dome: 0.08, absolute: true },
          { dx: 1.30, dz: -0.85, rx: 1.55, rz: 1.45, rise: 1.40, dome: 0.09, absolute: true, moss: -0.1 },
        ],
      },
      {
        // High northern Windmill Ridge boulders.
        id: 'windmill-west-crag', kind: 'outcrop', x: -13.5, z: -50.5, yaw: 0.6,
        tiers: [
          { dx: -1.25, dz: 0.95, rx: 1.45, rz: 1.35, rise: 0.46, dome: 0.07, absolute: true },
          { dx: 0.10, dz: -0.10, rx: 1.60, rz: 1.45, rise: 0.94, dome: 0.08, absolute: true },
          { dx: 1.35, dz: -1.00, rx: 1.45, rz: 1.40, rise: 1.38, dome: 0.09, absolute: true, moss: -0.1 },
        ],
      },
      {
        id: 'windmill-east-crag', kind: 'outcrop', x: 17.5, z: -48.5, yaw: 2.3,
        tiers: [
          { dx: -1.20, dz: 0.80, rx: 1.50, rz: 1.35, rise: 0.46, dome: 0.06, absolute: true },
          { dx: 0.20, dz: -0.35, rx: 1.55, rz: 1.45, rise: 0.94, dome: 0.08, absolute: true, moss: -0.1 },
        ],
      },
      {
        // Workshop Row terrace crag along the hillside approach.
        id: 'workshop-terrace-crag', kind: 'outcrop', x: 46.5, z: 33.8, yaw: -0.5,
        tiers: [
          { dx: -1.35, dz: -0.80, rx: 1.50, rz: 1.35, rise: 0.46, dome: 0.06, absolute: true },
          { dx: 0.05, dz: 0.05, rx: 1.60, rz: 1.45, rise: 0.94, dome: 0.08, absolute: true },
          { dx: 1.30, dz: 0.85, rx: 1.50, rz: 1.40, rise: 1.38, dome: 0.09, absolute: true },
        ],
      },
      {
        id: 'workshop-north-outcrop', kind: 'outcrop', x: 60.5, z: -23.0, yaw: 1.7,
        tiers: [
          { dx: -1.25, dz: 0.80, rx: 1.50, rz: 1.35, rise: 0.48, dome: 0.06, absolute: true },
          { dx: 0.15, dz: -0.30, rx: 1.60, rz: 1.45, rise: 0.95, dome: 0.08, absolute: true },
        ],
      },
      {
        id: 'lantern-mill-crag', kind: 'outcrop', x: -63.5, z: 34.0, yaw: 0.25,
        tiers: [
          { dx: -1.30, dz: -0.80, rx: 1.50, rz: 1.35, rise: 0.46, dome: 0.06, absolute: true, moss: -0.2 },
          { dx: 0.05, dz: 0.10, rx: 1.55, rz: 1.45, rise: 0.92, dome: 0.08, absolute: true, moss: -0.22 },
          { dx: 1.35, dz: 0.90, rx: 1.45, rz: 1.35, rise: 1.36, dome: 0.09, absolute: true, moss: -0.25 },
        ],
      },
      {
        id: 'lantern-north-crag', kind: 'outcrop', x: -89.0, z: -18.0, yaw: -1.2,
        tiers: [
          { dx: -1.25, dz: 0.85, rx: 1.45, rz: 1.35, rise: 0.46, dome: 0.06, absolute: true, moss: -0.2 },
          { dx: 0.15, dz: -0.25, rx: 1.55, rz: 1.45, rise: 0.94, dome: 0.08, absolute: true, moss: -0.22 },
        ],
      },
    ];
    for (const spec of multiTierSpecs) tryAddFormation(spec);

    // 2. Medium climbable boulders & twin-rock pairs (0.40-0.62m tall, climbable from all sides).
    const boulderCoords = [
      ['south-meadow-boulder', 22.8, 34.5, 1.55, 1.30, 0.54, 0.3],
      ['pond-south-boulder', -14.8, 41.2, 1.35, 1.15, 0.48, 1.1],
      ['east-ridge-boulder', 35.8, 16.5, 1.45, 1.25, 0.56, -0.5],
      ['east-north-boulder', 36.2, -17.5, 1.50, 1.30, 0.52, 0.8],
      ['west-north-boulder', -34.5, -21.0, 1.45, 1.25, 0.54, 1.9],
      ['north-west-boulder', -19.5, -37.5, 1.60, 1.35, 0.58, -0.9],
      ['north-east-boulder', 25.5, -43.5, 1.55, 1.30, 0.54, 0.4],
      ['workshop-east-boulder', 91.5, 34.5, 1.60, 1.35, 0.56, 2.1],
      ['workshop-far-north', 82.0, -39.5, 1.65, 1.40, 0.58, -0.4],
      ['workshop-meadow-pair', 52.0, -40.5, 1.50, 1.30, 0.52, 0.7],
      ['lantern-west-boulder', -86.5, 33.0, 1.60, 1.35, 0.54, 1.4],
      ['lantern-mid-boulder', -56.5, -13.5, 1.45, 1.25, 0.50, -0.8],
      ['lantern-north-boulder', -68.0, -42.0, 1.65, 1.40, 0.56, 0.2],
      ['south-east-knoll-stone', 32.5, 38.5, 1.45, 1.25, 0.52, -1.3],
    ];
    for (const [id, x, z, rx, rz, rise, yaw] of boulderCoords) {
      const tiers = [{ dx: 0, dz: 0, rx, rz, rise, dome: 0.08 }];
      if (rand() > 0.45) {
        tiers.push({
          dx: rx * 0.95, dz: rz * 0.45,
          rx: rx * 0.72, rz: rz * 0.70,
          rise: rise * 0.62, dome: 0.05, yaw: 0.7,
        });
      }
      tryAddFormation({ id, kind: 'boulder', x, z, yaw, tiers });
    }

    // 3. Low flat stepping stones & mossy meadow slabs (0.24-0.40m tall).
    const steppingCoords = [
      ['entry-east-slabs', 6.8, 30.2, 0.2],
      ['pond-trail-slabs', -24.5, 32.0, 1.1],
      ['south-ridge-slabs', 18.0, 41.2, -0.4],
      ['windmill-path-slabs', -8.5, -42.5, 0.7],
      ['north-loop-slabs', 11.0, -46.5, 2.0],
      ['east-verge-slabs', 37.5, 3.0, -0.8],
      ['west-verge-slabs', -35.5, -5.0, 0.5],
      ['workshop-south-slabs', 58.0, 38.0, 1.3],
      ['workshop-outer-slabs', 96.0, -14.0, -0.3],
      ['lantern-south-slabs', -76.5, 38.5, 0.9],
      ['lantern-outer-slabs', -95.0, -34.0, -1.1],
    ];
    for (const [id, x, z, yaw] of steppingCoords) {
      tryAddFormation({
        id, kind: 'stepping', x, z, yaw,
        tiers: [
          { dx: -0.75, dz: -0.25, rx: 1.05, rz: 0.92, rise: 0.28, dome: 0.04, moss: -0.05 },
          { dx: 0.75, dz: 0.30, rx: 1.15, rz: 0.98, rise: 0.38, dome: 0.05, yaw: 0.6, moss: -0.1 },
        ],
      });
    }

    // Build one batched mesh for all sculpted climbable rocks.
    const positions = [];
    const colors = [];
    for (const lobe of lobes) {
      appendLobeTriangles(lobe, terrain, positions, colors, rand);
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();

    // Walkable rocks never use Kit.cutaway so standing on a boulder never dithers it away.
    const material = window.Kit.toon({ vertexColors: true, rim: 0.9, cloudShadow: 0.65 });
    const mesh = new T.Mesh(geometry, material);
    mesh.name = 'ClimbableRocks';
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);

    // Spatial hash grid (6m cells) for fast runtime surface, grass, and collision queries.
    const CELL = 6;
    const grid = new Map();
    const cellKey = (cx, cz) => (cx + 512) * 1024 + (cz + 512);
    function insertLobe(lobe) {
      const pad = lobe.maxR + 1.6;
      const minX = Math.floor((lobe.cx - pad) / CELL);
      const maxX = Math.floor((lobe.cx + pad) / CELL);
      const minZ = Math.floor((lobe.cz - pad) / CELL);
      const maxZ = Math.floor((lobe.cz + pad) / CELL);
      for (let gx = minX; gx <= maxX; gx++) {
        for (let gz = minZ; gz <= maxZ; gz++) {
          const k = cellKey(gx, gz);
          if (!grid.has(k)) grid.set(k, []);
          grid.get(k).push(lobe);
        }
      }
    }
    for (const lobe of lobes) insertLobe(lobe);
    const empty = [];
    const nearby = (x, z) => grid.get(cellKey(Math.floor(x / CELL), Math.floor(z / CELL))) || empty;

    // Register a flat-topped walkable stone slab (e.g. courtyard curb or approach edging).
    // `yaw` uses Three.js Object3D.rotation.y convention (local +Z -> (sin yaw, cos yaw)).
    function addSlab({ cx, cz, rx, rz, yaw = 0, topY, baseY }) {
      const slab = {
        cx, cz, rx, rz, yaw,
        cos: Math.cos(-yaw), sin: Math.sin(-yaw),
        topY, baseY,
        dome: 0, tiltX: 0, tiltZ: 0,
        maxR: Math.hypot(rx, rz) * 1.04,
        isSlab: true,
      };
      lobes.push(slab);
      insertLobe(slab);
      return slab;
    }

    function topAt(x, z, maxY = Infinity) {
      const list = nearby(x, z);
      let best = -Infinity;
      for (let i = 0; i < list.length; i++) {
        const lobe = list[i];
        const dx = x - lobe.cx, dz = z - lobe.cz;
        if (dx * dx + dz * dz > lobe.maxR * lobe.maxR) continue;
        const { u, lx, lz } = localSample(lobe, x, z);
        if (lobe.isSlab) {
          if (u > 1.02) continue;
          if (lobe.topY <= maxY && lobe.topY > best) best = lobe.topY;
          continue;
        }
        if (u > 0.88) continue;
        const y = lobeTopY(lobe, lx, lz, u);
        if (y <= maxY && y > best) best = y;
      }
      return best;
    }

    function isOnRock(x, z, maxY = Infinity) {
      return topAt(x, z, maxY) > -Infinity;
    }

    function covers(x, z, pad = 0) {
      const list = nearby(x, z);
      for (let i = 0; i < list.length; i++) {
        const lobe = list[i];
        const lim = lobe.maxR + pad;
        const dx = x - lobe.cx, dz = z - lobe.cz;
        if (dx * dx + dz * dz > lim * lim) continue;
        const { u, effR } = localSample(lobe, x, z);
        if (u <= 1.0 + pad / Math.max(0.25, effR)) return true;
      }
      return false;
    }

    function isNearBase(x, z) {
      const list = nearby(x, z);
      let best = 0;
      for (let i = 0; i < list.length; i++) {
        const lobe = list[i];
        const lim = lobe.maxR + 1.3;
        const dx = x - lobe.cx, dz = z - lobe.cz;
        if (dx * dx + dz * dz > lim * lim) continue;
        const { u } = localSample(lobe, x, z);
        if (u <= 1.38) {
          const proximity = 1 - smooth(0.92, 1.38, u);
          if (proximity > best) best = proximity;
        }
      }
      return best;
    }

    function collide(player, refY, maxClimb, playerRadius = 0.42) {
      for (let pass = 0; pass < 2; pass++) {
        const list = nearby(player.x, player.z);
        for (let i = 0; i < list.length; i++) {
          const lobe = list[i];
          if (lobe.topY <= refY + maxClimb) continue;
          const dx = player.x - lobe.cx, dz = player.z - lobe.cz;
          const maxBound = lobe.maxR + playerRadius + 0.1;
          if (dx * dx + dz * dz > maxBound * maxBound) continue;
          const { u, effR } = localSample(lobe, player.x, player.z);
          const limitU = 1.0 + playerRadius / Math.max(0.3, effR);
          if (u < limitU) {
            const dist = Math.hypot(dx, dz);
            const push = (limitU - u) * effR + 0.005;
            if (dist > 0.0001) {
              player.x += (dx / dist) * push;
              player.z += (dz / dist) * push;
            } else {
              player.x += push;
            }
          }
        }
      }
    }

    const pickMeshes = [mesh];
    function registerMesh(extraMesh) {
      if (extraMesh) pickMeshes.push(extraMesh);
    }

    function pick(raycaster) {
      const active = pickMeshes.filter(m => m.visible && (!m.parent || m.parent.visible));
      const hits = raycaster.intersectObjects(active, false);
      if (!hits.length) return null;
      return hits[0];
    }

    return { mesh, lobes, formations, addSlab, registerMesh, topAt, isOnRock, covers, isNearBase, collide, pick, localSample };
  }

  return { build };
})();
