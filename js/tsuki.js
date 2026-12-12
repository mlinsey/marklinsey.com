// Tsuki's town: a third-person walk round a hilltop town through the grounds of each project.
// The kit is in tsuki-kit.js and the buildings in tsuki-town.js.
Promise.resolve().then(() => window.Kit.artReady).then(async () => {
  'use strict';
  const T = window.THREE;
  const SITE = window.SITE;
  const K = window.Kit;
  const { mulberry, clamp, canvasOf, rect } = window.Play.kit;
  const { anim, ticks, solids, mat, glow, glass, skin, add, B, C, S, N, G, lamp, bench, planter, bush } = K;
  const props = window.TownModels;
  const rand = mulberry(11);
  const $ = (sel) => document.querySelector(sel);
  const stage = $('#stage');
  const canvas = $('#scene');
  const overlay = $('#world');
  const talk = $('#talk');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let renderer;
  try {
    renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  } catch (err) {
    if (!/creating WebGL context/i.test(err.message)) throw err;
    $('#loading').hidden = true;
    canvas.hidden = true;
    $('#nogl').hidden = false;
    return;
  }
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;

  // ---------- the lie of the land ----------

  const plots = window.TsukiPlots;
  // The bunting plaza stands beside the turn into Workshop Row.
  const WORK = { x: 74, z: 32 };
  const OLD = { x: -74, z: 9 };
  const district = (zone, x, firstRow, spacing, marks) => ({
    zone, x, marks, rows: Array.from({ length: Math.ceil(marks.length / 2) }, (_, i) => firstRow - i * spacing),
  });
  // Through the entry arch the first turn leads directly to Ownthread's red canopy.
  const streetOrder = mark => mark.id === 'blog' ? -2 : mark.id === 'ownthread' ? -1 : 0;
  const districts = [
    district('lawn', 0, 10, 26, SITE.landmarks.filter(m => m.district === 'main').sort((a, b) => streetOrder(a) - streetOrder(b))),
    district('work', WORK.x, 12, 27, SITE.landmarks.filter(m => m.district === 'workshop')),
    district('old', OLD.x, 8, 26, SITE.landmarks.filter(m => m.district === 'lantern')),
  ];
  const streetExtension = Math.max(0, -69 - Math.min(...districts.flatMap(d => d.rows)));
  const EDGE = { x: 4, z: -13 - streetExtension / 2, rx: 145, rz: 104 + streetExtension * .85 };
  const entrance = {x: 0, z: 21, heading: 1.18};
  const POND = { x: -12, z: 35, r: 3.4 };
  const smooth = (a, b, x) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const edge = (x, z) => Math.hypot((x - EDGE.x) / EDGE.rx, (z - EDGE.z) / EDGE.rz);
  const brook = window.MillBrook;
  function terrain(x, z) {
    // The broad terraces are level under every plot. The slopes lie along
    // the connecting road, so buildings, paving and Tsuki share the same floor.
    let y = 2.2 * smooth(32, 42, x) - 1.3 * (1 - smooth(-43, -33, x));
    y += 3.4 * (1 - smooth(1.5, 8, Math.hypot(x + 2, z + 61)));
    const e = edge(x, z);
    // Surround the level town with folded hills. Keep the windmill,
    // project terraces and the mill pond on their surveyed foundations.
    const shore = brook.shore(x, z);
    const hills = smooth(.72, .94, e) * Math.max(smooth(29, 48, Math.abs(z)), smooth(108, 126, Math.abs(x)));
    y += smooth(0, 15, shore) * (
      hills * (6 + 3.4 * Math.cos(x * .115 + z * .08) + 2.2 * Math.sin(z * .21))
      + smooth(43, 65, z) * (3 + Math.sin(x * .15) * 2) * (1 - smooth(.74, .86, e)));
    y -= (y + 2.6) * (1 - smooth(-1, .3, shore));
    if (e > 1) y -= Math.min(16, (e - 1) * 70);
    return y;
  }
  const height = (x, z) => brook.onBridge(x, z) ? brook.deck(x) : terrain(x, z);
  const zoneOf = (p) => p.x > 37 ? 'work' : p.x < -38 ? 'old' : 'lawn';
  const ZONE_NAMES = { lawn: 'Main Street', work: 'Workshop Row', old: 'Lantern Quarter' };

  // ---------- scene ----------

  const scene = new T.Scene();
  scene.fog = new T.Fog('#afdaff', 26, 157);
  const camera = new T.PerspectiveCamera(50, 1, 0.3, 500);
  scene.add(new T.HemisphereLight('#cadfff', '#d8ad9f', 0.67));
  const sun = new T.DirectionalLight('#fff1d0', 0.72);
  sun.position.set(-38 + EDGE.x, 42, 18);
  sun.target.position.set(EDGE.x, 0, 0);
  scene.add(sun.target);
  sun.castShadow = true;
  const shadowPixels = innerWidth < 650 ? 1024 : 2048;
  sun.shadow.mapSize.set(shadowPixels, shadowPixels);
  Object.assign(sun.shadow.camera, { left: -27, right: 27, top: 25, bottom: -25, near: 10, far: 112 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.00035;
  sun.shadow.normalBias = 0.026;
  scene.add(sun);
  const site = (x, z, rotY = 0) => G(scene, x, height(x, z), z, rotY);

  // Latitude maps the illustrated valley onto a dome. The horizon lies just
  // below the nearby rooftops; mirrored azimuth closes the panorama at its seam.
  {
    const dome = new T.SphereGeometry(380, 96, 48);
    const uv = dome.attributes.uv;
    const pos = dome.attributes.position;
    for (let i = 0; i < uv.count; i++) {
      const elevation = Math.asin(clamp(pos.getY(i) / 380, -1, 1));
      uv.setXY(i, uv.getX(i) * 4 + 0.57, clamp(0.065 + elevation * 1.35, 0.002, 0.998));
    }
    const sky = new T.Mesh(dome, new T.MeshBasicMaterial({
      map: K.paintedTexture('valley'), side: T.BackSide, fog: false, depthWrite: false,
    }));
    sky.renderOrder = -1;
    scene.add(sky);
  }
  // Terrain colors blend the meadow, clay paths, plaza and cliff strata.
  const PATHS = [[OLD.x, 25.5, WORK.x, 25.5]];
  for (const d of districts) {
    if (!d.rows.length) continue;
    const start = Math.max(d.zone === 'old' ? 25.5 : 31, d.rows[0] + 5);
    const end = Math.min({ lawn: -55, work: -24, old: -22 }[d.zone], d.rows.at(-1) - (d.zone === 'old' ? 3 : 6));
    PATHS.push([d.x, start, d.x, end]);
  }
  const marks = [];
  for (const district of districts) {
    district.marks.forEach((project, i) => {
      let nx = i % 2 ? -1 : 1;
      // Face the Reader's beacon toward the junction without reordering keyboard stops.
      if (district.zone === 'old' && i < 2) nx = -nx;
      const x = district.x - nx * 24, z = district.rows[Math.floor(i / 2)];
      const [name, area, accent, blurb] = Object.hasOwn(plots.entries, project.id)
        ? plots.entries[project.id] : [project.name, ZONE_NAMES[district.zone], '#758e7b', project.blurb];
      marks.push({ ...project, name, area, accent, blurb, zone: district.zone, x, z, nx, nz: 0,
        sx: x + nx * 10.7, sz: z, yaw: Math.atan2(-nx, 0) });
      PATHS.push([district.x, z, x + nx * plots.front, z]);
    });
  }
  // A northern loop joins the three formerly dead-end streets.
  for (const d of districts.filter(d => d.zone !== 'lawn' && d.rows.length)) {
    const bend = Math.min(-34, d.rows.at(-1) - 16);
    PATHS.push([d.x, d.rows.at(-1) - 3, d.x, bend],
      [d.x, bend, d.x * .52, bend - 2], [d.x * .52, bend - 2, d.x * .41, -29],
      [d.x * .41, -29, 0, -29]);
  }
  const toPath = (x, z) => {
    let best = Infinity;
    for (const [ax, az, bx, bz] of PATHS) {
      const t = clamp(((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2), 0, 1);
      best = Math.min(best, Math.hypot(x - (ax + (bx - ax) * t), z - (az + (bz - az) * t)));
    }
    return best;
  };
  let pickTerrain;
  const bridge = brook.build(scene);
  {
    const geo = new T.PlaneGeometry(350, EDGE.rz * 2.42, 280, Math.ceil(EDGE.rz * 1.94));
    geo.rotateX(-Math.PI / 2);
    geo.translate(EDGE.x, 0, EDGE.z);
    const pos = geo.attributes.position;
    const colors = [];
    const c = new T.Color();
    const tint = (hex, t) => c.lerp(new T.Color(hex), t);
    for (let i = 0; i < pos.count; i++) {
      // Spend extra columns on the banks and the narrow bridge abutments.
      let x = pos.getX(i);
      if (x < -67) x = -171 + (x + 171) * 124 / 104;
      else if (x < -7) x = -47 + (x + 67) / 3;
      else x = -27 + (x + 7) * 206 / 186;
      pos.setX(i, x);
      const z = pos.getZ(i);
      pos.setY(i, terrain(x, z));
      const n = 0.5 + 0.5 * Math.sin(x * 0.9 + Math.sin(z * 0.7) * 2) * Math.cos(z * 0.8);
      c.set('#559559').lerp(new T.Color('#aabf54'), n);
      tint('#b6ca67', .36 + .22 * Math.sin(.23 * z + x * .11));
      tint('#62894f', .54 * smooth(.64, .82, edge(x,z)));
      tint('#599971', .47 * (1 - smooth(-55, -30, x)));
      tint('#e7b35d', .46 * smooth(40, 68, x));
      tint('#4f9a60', 1 - smooth(5, 12, Math.hypot(x - OLD.x, z - OLD.z)));
      tint('#dbc398', (1 - smooth(1.65, 2.8, toPath(x, z) + 0.3 * Math.sin(x * 1.7 + z))) * 0.95);
      tint('#c8bb99', (1 - smooth(13.2, 14.4, Math.hypot(x, z))) * 0.85);
      tint('#d2bc98', 1 - smooth(10.2, 11.4, Math.hypot(x - WORK.x, z - WORK.z)));
      tint('#3f8f9a', 1 - smooth(POND.r - 0.4, POND.r + 0.3, Math.hypot(x - POND.x, z - POND.z)));
      const e = edge(x, z);
      tint('#a9825f', smooth(0.985, 1.02, e));
      tint('#6f5548', smooth(1.03, 1.2, e));
      colors.push(c.r, c.g, c.b);
    }
    geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const [tc, tg] = canvasOf(256, 256);
    tg.fillStyle = '#f0f1e7';
    tg.fillRect(0, 0, 256, 256);
    const brush = mulberry(741);
    for (let i = 0; i < 1600; i++) {
      const x = brush() * 256, y = brush() * 256;
      tg.fillStyle = i % 3 ? 'rgba(255,254,229,.34)' : 'rgba(126,139,112,.24)';
      tg.beginPath();
      tg.ellipse(x, y, 1.5 + brush() * 7, 0.6 + brush() * 1.7, -0.52 + brush() * 0.6, 0, Math.PI * 2);
      tg.fill();
    }
    const tex = K.pixelTexture(tc);
    tex.wrapS = tex.wrapT = T.RepeatWrapping;
    tex.repeat.set(100, 72);
    const ground = new T.Mesh(geo, K.toon({ vertexColors: true, map: tex }));
    ground.receiveShadow = true;
    scene.add(ground);

    // Keep the rendered terrain as one mesh. A box around each small patch
    // lets pointer rays skip most of its triangles, including the cliff slopes.
    const {widthSegments: columns, heightSegments: rows} = geo.parameters;
    const tiles = [];
    const tileSize = 12;
    const vertexA = new T.Vector3(), vertexB = new T.Vector3(), vertexC = new T.Vector3();
    for (let z = 0; z < rows; z += tileSize) {
      for (let x = 0; x < columns; x += tileSize) {
        const endX = Math.min(x + tileSize, columns), endZ = Math.min(z + tileSize, rows);
        const bounds = new T.Box3();
        for (let row = z; row <= endZ; row++) {
          for (let col = x; col <= endX; col++) {
            bounds.expandByPoint(vertexA.fromBufferAttribute(pos, row * (columns + 1) + col));
          }
        }
        tiles.push({x, z, endX, endZ, bounds});
      }
    }
    const indices = geo.index.array, hit = new T.Vector3(), nearest = new T.Vector3();
    pickTerrain = raycaster => {
      const {ray, near, far} = raycaster;
      let best = Infinity;
      for (const tile of tiles) {
        if (!ray.intersectsBox(tile.bounds)) continue;
        for (let row = tile.z; row < tile.endZ; row++) {
          const end = (row * columns + tile.endX) * 6;
          for (let i = (row * columns + tile.x) * 6; i < end; i += 3) {
            vertexA.fromBufferAttribute(pos, indices[i]);
            vertexB.fromBufferAttribute(pos, indices[i + 1]);
            vertexC.fromBufferAttribute(pos, indices[i + 2]);
            if (!ray.intersectTriangle(vertexA, vertexB, vertexC, true, hit)) continue;
            const distance = ray.origin.distanceTo(hit);
            if (distance >= near && distance <= far && distance < best) {
              nearest.copy(hit);
              best = distance;
            }
          }
        }
      }
      // The deck is batched directly under the span. Rails are child groups
      // and must never catch a walk, even while cut away for the camera.
      const deck = raycaster.intersectObjects(bridge.span.children, false)[0];
      if (deck && deck.distance < best) {
        const {x,z} = deck.point;
        return new T.Vector3(x, height(x,z), z);
      }
      return best === Infinity ? null : nearest.clone();
    };
  }
  // Cobbles on the square.
  {
    const disc3 = new T.Mesh(new T.CircleGeometry(9.2, 96), skin('cobble', '#dfd2b7', '#a99f8c', 7, 7));
    disc3.rotation.x = -Math.PI / 2;
    disc3.position.y = 0.03;
    disc3.receiveShadow = true;
    scene.add(disc3);
  }

  // A pale band with a dark keyline reads on both limestone and shaded grass.
  // Both markers share one painted ring; the gold one briefly confirms a walk.
  const walkFeedback = (() => {
    const [canvas, ink] = canvasOf(128, 128);
    ink.beginPath();
    ink.arc(64, 64, 47, 0, Math.PI * 2);
    ink.lineWidth = 22;
    ink.strokeStyle = '#263a33';
    ink.stroke();
    ink.lineWidth = 10;
    ink.strokeStyle = '#fff7de';
    ink.stroke();
    const map = K.pixelTexture(canvas);
    const shape = new T.PlaneGeometry(1.12, 1.12);
    shape.rotateX(-Math.PI / 2);
    function ring(name, color) {
      const mesh = new T.Mesh(shape, new T.MeshBasicMaterial({
        map, color, transparent: true, depthWrite: false, fog: false,
      }));
      mesh.name = name;
      mesh.visible = false;
      scene.add(mesh);
      return mesh;
    }
    const hoverRing = ring('walk-hover', '#ffffff');
    const destination = ring('walk-destination', '#ffbf63');
    const up = new T.Vector3(0, 1, 0);
    const normal = new T.Vector3();
    const duration = .85;
    let remaining = 0;

    function place(mesh, point) {
      const {x, y, z} = point;
      // Follow the local hillside and sit just above the courtyard paving and approach stones.
      normal.set(height(x - .25, z) - height(x + .25, z), .5,
        height(x, z - .25) - height(x, z + .25)).normalize();
      mesh.quaternion.setFromUnitVectors(up, normal);
      mesh.position.set(x, y + .11, z);
      mesh.visible = true;
    }
    return {
      clear() {
        hoverRing.visible = destination.visible = false;
      },
      hover(point) {
        if (point) place(hoverRing, point);
        else hoverRing.visible = false;
      },
      confirm(point) {
        place(destination, point);
        destination.scale.setScalar(1.12);
        destination.material.opacity = 1;
        remaining = duration;
      },
      update(dt) {
        if (!destination.visible) return;
        remaining = Math.max(0, remaining - dt);
        destination.visible = remaining > 0;
        if (!reducedMotion) {
          destination.scale.setScalar(1.12 + .35 * (1 - remaining / duration));
          destination.material.opacity = Math.min(1, remaining / .28);
        }
      },
    };
  })();

  // Worn, half-buried stones mark the old approach. A single instanced draw
  // gives the player a readable sense of speed as the camera passes over them.
  {
    const stone = new T.CylinderGeometry(0.47, 0.52, 0.09, 7);
    const paving = new T.InstancedMesh(stone, mat('#c1b08d'), 80);
    const transform = new T.Object3D();
    const roll = mulberry(187);
    let count = 0;
    for (let row = 0; row < 26; row++) {
      const center = Math.sin(row * 0.42) * 0.33;
      for (let column = -1; column <= 1; column++) {
        if (roll() < 0.24) continue;
        const x = center + column * 0.72 + (roll() - 0.5) * 0.38;
        const z = 9.75 + row * 0.64 + (roll() - 0.5) * 0.18;
        transform.position.set(x, height(x, z) + 0.012, z);
        transform.rotation.y = roll() * 6;
        transform.scale.set(0.9 + roll() * 0.4, 0.8, 0.58 + roll() * 0.39);
        transform.updateMatrix();
        paving.setMatrixAt(count, transform.matrix);
        paving.setColorAt(count++, new T.Color().setScalar(0.88 + roll() * 0.12));
      }
    }
    paving.count = count;
    paving.receiveShadow = true;
    scene.add(paving);
  }

  const balloon = window.buildBalloon(scene, reducedMotion);

  // Load both libraries together before building the walkable scene.
  const [actor] = await Promise.all([window.loadTsukiActor(K, reducedMotion), props.load()]);

  // ---------- the project grounds ----------

  for (const mark of marks) {
    const {x, z, nx, nz} = mark;
    const g = site(x, z, Math.atan2(nx, nz));
    const block = (lx, lz, r, tall = false) => solids.push({ x: x + nz * lx + nx * lz, z: z - nx * lx + nz * lz, r, tall });
    mark.group = g;
    plots.ground(g, mark, block);
    if (Object.hasOwn(window.Town.BUILD, mark.id)) {
      mark.tall = window.Town.BUILD[mark.id](g, mark, block) || 4;
    } else {
      K.block(g, 5, 3, 4, 'plaster', '#eee3ca', '#896e52');
      K.roof(g, 5, 4, 1.5, mark.accent, 3);
      K.door(g, 0, mark.accent);
      mark.tall = 4.5;
    }
    block(-1.35, -2.3, 2, true);
    block(1.35, -2.3, 2, true);
    // These builders leave the paving to the left of the door open.
    // Their playable exhibits register their own footprints farther forward.
    if (!['lens', 'lanternos', 'bench', 'ebb', 'launchmas'].includes(mark.id)) block(-2.5, 1.7, 0.9);
    block(2.5, 1.7, 0.9);
    mark.exhibit = Object.hasOwn(window.TsukiExhibits, mark.id)
      ? window.TsukiExhibits[mark.id](g, block) : {tick() {}};
    mark.exhibit.tick(0, 0);
    const focus = mark.exhibit.focus;
    if (focus) {
      const dx = x + nz * focus.x + nx * focus.z - mark.sx;
      const dz = z - nx * focus.x + nz * focus.z - mark.sz;
      mark.yaw = Math.atan2(dx, -dz);
    }
  }

  window.TsukiStonework.approach(scene, marks.find(mark => mark.id === 'ownthread'));

  // ---------- the square, the yard and the bits between ----------

  const squareBenches = [];

  {
    // The fountain, with the town lantern standing in it.
    const g = site(0, 0);
    props.place(g, 'HeronBasin');
    // Turn the bill and lantern into silhouette from the road in.
    props.place(g, 'LanternHeron', 0, 0, 0, -.92);
    C(g, '#65aaa3', 2.25, 2.25, .025, 0, .61, 0, 64);
    C(g, '#76beb2', .95, .95, .026, 0, 1.56, 0, 48);
    const jets = [];
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4, x = Math.sin(a), z = Math.cos(a);
      const spout = new T.QuadraticBezierCurve3(
        new T.Vector3(x, 1.59, z), new T.Vector3(x * 1.62, 1.81, z * 1.62),
        new T.Vector3(x * 1.76, .63, z * 1.76));
      jets.push(spout);
      const stream = add(g, new T.TubeGeometry(spout, 12, .028, 6, false), glass('#bef0dc', .84));
      stream.castShadow = false;
    }
    const drops = [];
    for (let i = 0; i < 16; i++) {
      const d = S(g, glow('#d6f4ff'), 0.07, 0, 0, 0);
      d.castShadow = false;
      drops.push(d);
    }
    anim((t) => {
      drops.forEach((d, i) => {
        const k = (t * 0.7 + i / 16) % 1;
        jets[i % 8].getPoint(k, d.position);
      });
    });
    solids.push({ x: 0, z: 0, r: 2.7, tall: true });
    for (let i = 0; i < 4; i++) {
      const a = i * 1.571 + 0.785;
      squareBenches.push(bench(scene, Math.cos(a) * 7.2, Math.sin(a) * 7.2, Math.atan2(-Math.cos(a), -Math.sin(a))));
      solids.push({ x: Math.cos(a) * 7.2, z: Math.sin(a) * 7.2, r: 0.7 });
      if (i > 1) continue;
      const b = i * 1.92 + 0.61;
      lamp(scene, Math.cos(b) * 8.8, Math.sin(b) * 8.8, 3.0);
      solids.push({ x: Math.cos(b) * 8.8, z: Math.sin(b) * 8.8, r: 0.3 });
    }
  }
  {
    // The ribbon mast closes the eastward view from the crossroads.
    const g = site(WORK.x, WORK.z);
    g.scale.y = 1.35;
    props.place(g, 'RibbonSpool');
    // A swallowtail above the converging ribbons gives the mast a readable crest across town.
    const crest = G(g, 0, 6.32, 0, -Math.PI / 2 + .2);
    C(crest, '#885e42', .09, .13, 2.08, 0, 1.04, 0, 10);
    const swallowtail = new T.Shape();
    swallowtail.moveTo(0, 1.99); swallowtail.quadraticCurveTo(1.8, 2.32, 3.4, 1.82);
    swallowtail.lineTo(2.42, 1.27); swallowtail.lineTo(3.28, .68);
    swallowtail.quadraticCurveTo(1.7, 1.04, 0, .73); swallowtail.closePath();
    add(crest, new T.ShapeGeometry(swallowtail), K.toon({color: '#aa4839', side: T.DoubleSide}));
    S(crest, '#cf964f', .23, 0, 2.13, 0);
    solids.push({ x: WORK.x, z: WORK.z, r: 1.4, tall: true });
    for (let i = 0; i < 7; i++) {
      // Fan out around the plaza's far side, leaving the cross-street and its turn open.
      const a = (-24 + i * 38) * Math.PI / 180;
      const px = -8.4 * Math.cos(a);
      const pz = 8.4 * Math.sin(a);
      C(g, '#8a5a3a', 0.08, 0.1, 4.4, px, 2.2, pz, 6);
      K.pennants(g, 0, 6.4, 0, px, 4.4, pz, 8, 0.5, .72);
      solids.push({ x: WORK.x + px, z: WORK.z + pz, r: 0.3 });
    }
  }
  let ducks;
  {
    // The pond.
    const g = site(POND.x, POND.z);
    const water = new T.Mesh(new T.CircleGeometry(POND.r, 72), new T.MeshBasicMaterial({ color: '#77bcb5' }));
    water.rotation.x = -Math.PI / 2;
    water.position.y = 0.05;
    g.add(water);
    const rippleMaterial = new T.MeshBasicMaterial({ color: '#d5ecd3', transparent: true, opacity: 0.67, depthWrite: false });
    const ripples = [];
    for (let i = 0; i < 15; i++) {
      const arc = new T.Mesh(new T.RingGeometry(0.72, 0.741, 36, 1, 0, 2.5 + i % 3), rippleMaterial);
      const a = i * 2.4, r = Math.sqrt(i / 15) * 2.4;
      arc.rotation.set(-Math.PI / 2, 0, a);
      arc.position.set(r * Math.cos(a), 0.07, r * Math.sin(a));
      g.add(arc);
      ripples.push(arc);
    }
    anim(t => ripples.forEach((arc, i) => {
      const swell = 0.78 + 0.19 * Math.sin(t * 1.46 + i);
      arc.scale.set(swell, swell * 0.65, 1);
    }));

    for (let i = 0; i < 14; i++) S(g, i % 2 ? '#cfc8b8' : '#b9b2a6', 0.45, Math.cos(i * 0.449) * (POND.r + 0.1), 0.1, Math.sin(i * 0.449) * (POND.r + 0.1), 1, 0.6, 1);
    for (const [x,z,yaw] of [[1.2,1.6,.4],[-1.6,.6,-1.2],[.4,-1.9,2.3]]) {
      props.place(g, 'WaterLily', x, .07, z, yaw);
    }
    for (let i = 0; i < 5; i++) { C(g, '#4fa84a', 0.03, 0.03, 1.1, -2.6 + i * 0.2, 0.55, -1.8 - (i % 2) * 0.3, 4); C(g, '#6f4a32', 0.07, 0.07, 0.3, -2.6 + i * 0.2, 1.1, -1.8 - (i % 2) * 0.3, 6); }
    ducks = [0, 1, 2].map((i) => {
      const d = props.place(g, i ? 'Duckling' : 'PondMallard');
      d.scale.setScalar(i ? .60 : 1);
      return d;
    });
    solids.push({ x: POND.x, z: POND.z, r: POND.r + 0.2 });
    bench(scene, POND.x + 4.4, POND.z - 2.6, -0.9).position.y = height(POND.x + 4.4, POND.z - 2.6);
  }
  let duckFlight = null;
  const atPond = () => Math.hypot(player.x - POND.x, player.z - POND.z) < POND.r + 3;
  function scatterDucks() {
    if (!atPond() || duckFlight) return;
    // Three different headings toward the far bank, all inside the rim.
    duckFlight = { start: clock, away: Math.atan2(POND.z - player.z, POND.x - player.x) };
  }
  function swimDucks(dt) {
    const t = reducedMotion ? 0 : clock;
    const elapsed = duckFlight ? clock - duckFlight.start : 0;
    if (elapsed >= 4) duckFlight = null;
    const scatter = !duckFlight ? 0 : reducedMotion ? 1 :
      smooth(0, .85, elapsed) * (1 - smooth(1.2, 4, elapsed));
    ducks.forEach((duck, i) => {
      const a = t * .35 - i * .45;
      let x = Math.cos(a) * 1.9, z = Math.sin(a) * 1.5;
      if (duckFlight) {
        const away = duckFlight.away + [0, -.46, .53][i];
        x += (2.7 * Math.cos(away) - x) * scatter;
        z += (2.7 * Math.sin(away) - z) * scatter;
      }
      const dx = x - duck.position.x, dz = z - duck.position.z;
      const tangent = Math.atan2(-1.9 * Math.sin(a), 1.5 * Math.cos(a));
      if (!duckFlight) duck.rotation.y = tangent;
      else if (Math.hypot(dx, dz) > .0001) {
        duck.rotation.y += angle(Math.atan2(dx, dz) - duck.rotation.y) *
          (reducedMotion ? 1 : 1 - Math.exp(-10 * dt));
      }
      duck.position.set(x, .017 + Math.sin(t * 3 + i) * .008, z);
    });
  }
  {
    // A windmill on the knoll behind Main Street.
    const g = site(-2, -61);
    props.place(g, 'WindmillTower');
    K.win(g, 0, 2.2, 1.65, 0, .8);
    K.door(g, 0, '#a85b4b', 1.87, .8);
    const sails = props.place(g, 'WindmillSails', 0, 5.18, 2.07);
    anim((t) => { sails.rotation.z = t * 0.5; });
    solids.push({ x: -2, z: -61, r: 2.1, tall: true });
  }

  window.buildMill(scene, reducedMotion);
  window.TsukiGarden.festival(scene, height);
  const clear = (x, z, pad = 0) =>
    edge(x, z) < 0.93 && brook.shore(x,z) > 2 && !(x > -33 && x < -18 && z > 25 && z < 37) &&
    Math.hypot(x, z) > 24.5 + pad && Math.hypot(x - WORK.x, z - WORK.z) > 22.5 + pad && Math.hypot(x - OLD.x, z - OLD.z) > 12.5 + pad &&
    !marks.some(m => plots.contains(m, x, z, pad + 2.5)) && toPath(x, z) > 3 + pad && !(z > 13 && Math.abs(x) < 9);
  const crowns = [];
  function tree(x, z, s, amber) {
    const g = site(x, z, rand() * 6);
    g.scale.setScalar(s);
    props.place(g, amber ? 'OrchardTrunk' : 'LaneElm');
    const crown = G(g, 0, 3.15, 0);
    window.TsukiGarden.crown(crown, amber);
    crowns.push({ node: crown, center: new T.Vector3(x, g.position.y + 3.7 * s, z), radius: 3.0 * s });
    solids.push({ x, z, r: 0.6 * s });
  }
  tree(-8.8, 17.7, 1.23, false);
  tree(9.2, 22.85, 1.12, false);
  // The gaps between neighboring plots form planted walks. Keep the
  // cross-town lane at z=25.5 open and frame the outward-facing vistas.
  for (const district of districts) {
    for (const z of district.rows) {
      for (const side of [-1, 1]) {
        const x = district.x + side * 34.5;
        if (brook.shore(x, z + side * 6) > 2) tree(x, z + side * 6, 1.12 + rand() * 0.28, district.zone === 'old' || rand() < 0.21);
      }
      if (z > 24 || Math.abs(z + 13 - 25.5) < 3.6) continue;
      // Leave the northern return road clear where it cuts between plots.
      if (toPath(district.x + 14, z + 13.3) < 2) continue;
      const green = site(district.x + 14, z + 13.3);
      bench(green, 0, 0, -0.6);
      planter(green, 2.2, 0);
      solids.push({x: green.position.x, z: green.position.z, r: 0.85});
      solids.push({x: green.position.x + 2.2, z: green.position.z, r: 0.52});
    }
  }
  for (let i = 0, made = 0; i < 1400 && made < 92; i++) {
    const x = EDGE.x + (rand() * 2 - 1) * EDGE.rx;
    const z = EDGE.z + (rand() * 2 - 1) * EDGE.rz;
    if (!clear(x, z) || solids.some((s) => Math.hypot(s.x - x, s.z - z) < 3.6 + s.r)) continue;
    tree(x, z, 0.8 + rand() * 0.6, made % 6 === 3);
    made++;
  }
  tree(-2.3, 30.7, 1.35, false);
  anim((t) => crowns.forEach(({node: c}, i) => { c.rotation.z = Math.sin(t * 0.9 + i) * 0.03; c.rotation.x = Math.cos(t * 0.7 + i * 2) * 0.03; }));

  const meadow = (x, z) => brook.shore(x, z) > .5 && Math.abs((x - entrance.x) * Math.cos(entrance.heading)
    + (z - entrance.z) * Math.sin(entrance.heading)) + Math.max(0, Math.hypot(x, z - 21) - 9) > 2 &&
    toPath(x, z) > 2 && Math.hypot(x, z) > 9.8 && Math.hypot(x - WORK.x, z - WORK.z) > 11.5 &&
    !solids.some((s) => Math.hypot(s.x - x, s.z - z) < s.r + 0.5) && !marks.some((m) => Math.hypot(m.sx - x, m.sz - z) < 3.4) && !marks.some(m => plots.contains(m, x, z));
  window.TsukiGarden.borders(scene, height, entrance, PATHS, meadow);
  const flowerSpots = [];
  {
    const scatter = (geo, material, count, test, lift, tall = 1, keep, cast = true) => {
      const mesh = new T.InstancedMesh(geo, material, count);
      const m = new T.Matrix4();
      const q = new T.Quaternion();
      let made = 0;
      for (let i = 0; i < count * 40 && made < count; i++) {
        const x = EDGE.x + (rand() * 2 - 1) * EDGE.rx;
        const z = EDGE.z + (rand() * 2 - 1) * EDGE.rz;
        if (edge(x, z) > 0.95 || !test(x, z)) continue;
        const s = 0.7 + rand() * 0.6;
        q.setFromEuler(new T.Euler(0, rand() * 6, 0));
        m.compose(new T.Vector3(x, height(x, z) + lift * s, z), q, new T.Vector3(s, s * tall, s));
        mesh.setMatrixAt(made++, m);
        if (keep) keep.push({ x, z });
      }
      mesh.count = made;
      mesh.castShadow = cast;
      mesh.receiveShadow = true;
      scene.add(mesh);
    };
    const plants = window.TsukiGarden.plantMaterial();
    for (const color of ['#fff3cd', '#f5cc61', '#e8a3a4', '#aaa5d8']) {
      scatter(window.TsukiGarden.plantGeometry(color), plants, 250, meadow, 0, 1, flowerSpots, false);
    }
    scatter(window.TsukiGarden.plantGeometry(), plants, 8800, meadow, 0, 1, null, false);
    scatter(new T.IcosahedronGeometry(0.5, 0), mat('#b9b2a6'), 30, (x, z) => meadow(x, z) && clear(x, z, -2), 0.2, 0.7);
    scatter(new T.IcosahedronGeometry(0.2, 1), mat('#e2433f'), 26, (x, z) => Math.hypot(x - OLD.x, z - OLD.z) < 12 && meadow(x, z), 0.2, 0.7);
  }
  // Street lamps and planters along the lanes.
  for (const [ax, az, bx, bz] of PATHS) {
    const length = Math.hypot(bx - ax, bz - az);
    for (let d = 5; d < length - 3; d += 12) {
      const side = Math.round(d / 6.5) % 2 ? 1 : -1;
      const x = ax + ((bx - ax) * d) / length - ((bz - az) / length) * 2.5 * side;
      const z = az + ((bz - az) * d) / length + ((bx - ax) / length) * 2.5 * side;
      if (brook.shore(x, z) < 3 || Math.hypot(x, z) < 15 || Math.hypot(x - WORK.x, z - WORK.z) < 19 || Math.hypot(x - OLD.x, z - OLD.z) < 11 || solids.some((s) => Math.hypot(s.x - x, s.z - z) < s.r + 1)) continue;
      // Keep posts out of the crossroads and the arrival camera's view through the gate.
      if (Math.hypot(x, z - 25.5) < 8) continue;
      if (Math.hypot(x - (entrance.x - 11 * Math.sin(entrance.heading)),
                     z - (entrance.z + 11 * Math.cos(entrance.heading))) < 3.5) continue;
      lamp(site(x, z), 0, 0, 2.8);
      solids.push({ x, z, r: 0.3 });
    }
  }
  function signboard(label, x, z, rotY) {
    const [c, g] = canvasOf(480, 120);
    g.scale(3, 3);
    const draw = () => {
      g.font = 'bold 20px Georgia, serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = '#fff2d5';
      g.fillText(label, 80, 21);
    };
    draw();
    const tex = K.pixelTexture(c);
    const sign = site(x, z, rotY);
    const post = props.place(sign, 'Fingerpost');
    const face = new T.MeshLambertMaterial({ map: tex, transparent: true, depthWrite: false });
    for (const side of [-1, 1]) {
      const label = add(post, new T.PlaneGeometry(2.59, .65), face, -.07, 2.23, side * .155);
      label.rotation.y = side > 0 ? 0 : Math.PI;
      label.castShadow = false;
    }
    solids.push({ x, z, r: 0.4 });

  }
  signboard('Workshop Row', 7, 23.7, -.24);
  signboard('Lantern Quarter', -12.2, 28.4, Math.PI + .18);
  {
    const arch = site(entrance.x, entrance.z, -entrance.heading);
    window.buildGate(arch);
    for (const side of [-1, 1]) {
      solids.push({x: entrance.x + side * 3.7 * Math.cos(entrance.heading),
        z: entrance.z + side * 3.7 * Math.sin(entrance.heading), r: .65, tall: true});
      if (side < 0) {
        planter(arch, side * 5.0, 0, 1.4);
        bush(arch, side * 6.3, 0.2, 0.7);
      }
    }
  }
  // Butterflies over the flowers, and birds overhead.
  {
    const wing = new T.PlaneGeometry(0.16, 0.2);
    wing.translate(0.08, 0, 0);
    const bugs = [];
    for (let i = 0; i < 16 && flowerSpots.length; i++) {
      const home = flowerSpots[Math.floor(rand() * flowerSpots.length)];
      const g = G(scene, home.x, 0, home.z);
      const material = new T.MeshBasicMaterial({ color: ['#ffd15c', '#ff9bce', '#ffffff', '#79c0ff', '#ff9f3a'][i % 5], side: T.DoubleSide });
      const a = new T.Mesh(wing, material);
      const b = new T.Mesh(wing, material);
      b.scale.x = -1;
      g.add(a, b);
      bugs.push({ g, a, b, home, seed: rand() * 10 });
    }
    anim((t) => bugs.forEach((bug) => {
      const k = t * 0.5 + bug.seed;
      const x = bug.home.x + Math.sin(k) * 1.6 + Math.sin(k * 2.3) * 0.6;
      const z = bug.home.z + Math.cos(k * 0.8) * 1.6;
      bug.g.position.set(x, height(x, z) + 0.9 + Math.sin(k * 3) * 0.3, z);
      bug.g.rotation.y = k;
      bug.a.rotation.z = Math.sin(t * 16 + bug.seed) * 1.0;
      bug.b.rotation.z = -bug.a.rotation.z;
    }));
    const birds = [0, 1, 2, 3, 4].map((i) => {
      const g = G(scene, 0, 0, 0);
      S(g, '#3a3a52', 0.2, 0, 0, 0, 1, 0.7, 1.8);
      const wings = [-1, 1].map((s) => { const w = G(g, 0, 0, 0); B(w, '#3a3a52', 0.7, 0.04, 0.3, s * 0.4, 0, 0); return w; });
      return { g, wings, r: 16 + i * 5, y: 15 + i * 1.6, v: 0.16 + i * 0.02, cx: i % 2 ? WORK.x - 12 : -4 };
    });
    anim((t) => birds.forEach((bird, i) => {
      const a = t * bird.v + i * 1.3;
      bird.g.position.set(bird.cx + Math.cos(a) * bird.r, bird.y + Math.sin(a * 3) * 0.6, Math.sin(a) * bird.r * 0.7);
      bird.g.rotation.y = -a;
      bird.wings.forEach((w, s) => { w.rotation.z = (s ? 1 : -1) * Math.sin(t * 7 + i) * 0.7; });
    }));
  }

  // A lost tennis ball beside the fountain's southeast bench.
  const ballRadius = .19, benchEnd = 5.95, laneEnd = 14.35;
  const ball = S(scene, '#d4df42', ballRadius, 3.65, ballRadius + .03, benchEnd);
  ball.name = 'TennisBall';
  {
    const seam = Array.from({length: 48}, (_, i) => {
      const a = i * Math.PI / 24, latitude = .76 * Math.sin(2 * a);
      const r = ballRadius * Math.cos(latitude);
      return new T.Vector3(r * Math.cos(a), ballRadius * Math.sin(latitude), r * Math.sin(a));
    });
    add(ball, new T.TubeGeometry(new T.CatmullRomCurve3(seam, true), 48, .009, 5, true), mat('#ffffcf'));
  }
  let throwFrom = benchEnd, throwTo = benchEnd, throwTime = 1;
  let ballSeen = false, wantsToNoseBall = false;
  let ballGazeYaw = 0, spottedAt = -Infinity;
  const ballSight = new T.Raycaster();
  function noticeBall(byHand) {
    ballGazeYaw = 0;
    const dx = ball.position.x - player.x, dz = ball.position.z - player.z;
    const distance = Math.hypot(dx, dz);
    if (distance > 10) {
      ballSeen = false;
      wantsToNoseBall = false;
    }
    if (distance > 8 || active || !player.grounded || throwTime < 1 || target?.ballChase) return;
    const bearing = Math.atan2(dx, -dz);
    const yaw = angle(player.heading - bearing);
    if (Math.abs(yaw) > Math.PI * .36 || !walkingPath.hasSightline(player, ball.position)) return;
    // The seats and backs extend beyond the round walking obstacles.
    ballSight.ray.origin.set(player.x, player.y + .94, player.z);
    ballSight.ray.direction.subVectors(ball.position, ballSight.ray.origin);
    ballSight.far = ballSight.ray.direction.length();
    ballSight.ray.direction.normalize();
    if (ballSight.intersectObjects(squareBenches, false).length) return;
    if (!ballSeen) {
      ballSeen = true;
      spottedAt = clock;
      wantsToNoseBall = !target;
      actor?.bark();
      if (audio?.state === 'running') chirp('woof');
      announcement.textContent = 'Tsuki spots the tennis ball!';
    }
    ballGazeYaw = clamp(yaw, -.95, .95);
    if (!wantsToNoseBall || byHand || target || player.idle < .4 || clock - spottedAt < .4) return;
    wantsToNoseBall = false;
    if (distance < .95) {
      actor?.notice('sniff', ball.position.x, ball.position.z);
    } else {
      setTarget(ball.position.x, ball.position.z);
      if (target) target.ballApproach = true;
    }
  }
  function canThrowBall() {
    return !run && throwTime >= 1 && player.grounded;
  }
  function tossBall() {
    if (!canThrowBall()) return false;
    const end = throwTo === benchEnd ? laneEnd : benchEnd;
    const direction = Math.sign(end - throwTo);
    setTarget(ball.position.x, end - direction * .75, direction > 0 ? Math.PI : 0);
    if (!target) return false;
    target.ballChase = true;
    ballSeen = true;
    focusOnArrive = null;
    throwFrom = throwTo;
    throwTo = end;
    throwTime = 0;
    announcement.textContent = 'Tsuki chases the tennis ball!';
    return true;
  }
  function updateBall(dt) {
    if (throwTime >= 1) return;
    throwTime = Math.min(1, throwTime + dt / 1.4);
    const progress = 1 - (1 - throwTime) ** 1.65;
    const z = T.MathUtils.lerp(throwFrom, throwTo, progress);
    const bounce = reducedMotion ? 0 : Math.abs(Math.sin(throwTime * Math.PI * 3)) * (1 - throwTime) ** 2;
    if (!reducedMotion) ball.rotation.x += (z - ball.position.z) / ballRadius;
    ball.position.set(ball.position.x, height(ball.position.x, z) + ballRadius + .03 + bounce, z);
  }

  // ---------- bones: eight things Tsuki can dig up ----------

  const FACTS = [
    [-4.8, 12.2, 'Tsuki dug up an old logbook. I made Ebb so I could bring my years of entries with me to a new app.'],
    [-5, -10.5, 'You two can help with this house rule. I like taking machinery out when I can. Tsuki, let’s start by putting that wrench down.'],
    [5, -30, 'Good nose, Tsuki. BeanMap started with over a thousand Manhattan coffee permits, checking the house bean and espresso machine one counter at a time.'],
    [-50, 25.5, 'Hear that hum, you two? My Mac mini runs the checks for every project in town. Good ears, Tsuki.'],
    [-74, -5, 'Quiet ears, Tsuki. LanternOS is aimed at a Pixel with focus modes, a voice agent bar, and calm digests — a phone that knows when to hush.'],
    [74, 13.6, 'Good digging, Tsuki. Here’s the Crash School campus map: I compressed fashion school into twelve weeks and used New York as the classroom.'],
    [85, -15, 'You found my MyBench test notes. I give each new AI model a real task and sneak bad advice into the review. Tsuki, keep that part between us.'],
    [60, 25.5, 'Here’s my house rule for you both. Two different models review each change. By round five, Tsuki, I figure the review itself has a bug.'],
  ].map(([x, z, fact]) => ({ x, z, fact }));
  let found = new Set();
  try {
    found = new Set(JSON.parse(localStorage.getItem('home.tsuki.found') || '[]').filter((i) => Number.isInteger(i) && i >= 0 && i < FACTS.length));
  } catch (err) {
    found = new Set();
  }
  FACTS.forEach((fact, i) => {
    const g = site(fact.x, fact.z);
    const bone = props.place(g, 'BakedBiscuit', 0, 1, 0);
    const halo = add(g, new T.RingGeometry(0.5, 0.62, 16), glass('#ffd15c', 0.7), 0, 0.06, 0);
    halo.rotation.x = -Math.PI / 2;
    halo.castShadow = false;
    fact.node = g;
    g.visible = !found.has(i);
    anim((t) => { bone.rotation.y = t * 2 + i; bone.position.y = 1.0 + Math.sin(t * 2.4 + i) * 0.14; halo.scale.setScalar(1 + Math.sin(t * 3 + i) * 0.12); });
  });

  // ---------- Tsuki ----------

  const { hero, body, head, tail, legs, ears, tongue } = actor || window.createTsuki(K);
  scene.add(hero);

  // A soft contact shadow anchors the feet and marks the landing point in a jump.
  const contactShadow = (() => {
    const [stamp, context] = canvasOf(64, 64);
    const ink = context.createRadialGradient(32, 32, 2, 32, 32, 32);
    ink.addColorStop(0, 'rgba(55,48,51,.45)');
    ink.addColorStop(0.55, 'rgba(63,57,54,.24)');
    ink.addColorStop(1, 'rgba(63,57,54,0)');
    context.fillStyle = ink;
    context.fillRect(0, 0, 64, 64);
    const shadow = new T.Mesh(new T.PlaneGeometry(1.35, 1.82), new T.MeshBasicMaterial({
      map: K.pixelTexture(stamp), transparent: true, depthWrite: false,
    }));
    shadow.rotation.x = -Math.PI / 2;
    scene.add(shadow);
    return shadow;
  })();

  // Soft shade directly under the trees, shop walls and stalls. These never
  // move, so the entire town uses a single extra draw and the paw-shadow map.
  {
    const bases = solids.filter(s => s.r >= .5 && s.r < 3);
    const shade = new T.InstancedMesh(contactShadow.geometry, contactShadow.material.clone(), bases.length);
    const pad = new T.Object3D();
    pad.rotation.x = -Math.PI / 2;
    bases.forEach(({x, z, r}, i) => {
      pad.position.set(x, height(x, z) + .049, z);
      pad.scale.set(3.4 * r, 2.6 * r, 1);
      pad.updateMatrix();
      shade.setMatrixAt(i, pad.matrix);
    });
    scene.add(shade);
  }
  const paws = [];
  if (actor) {
    for (const name of ['foretoesL', 'foretoesR', 'hindtoesL', 'hindtoesR']) {
      const joint = hero.getObjectByName(name);
      if (!joint) continue;
      const pad = contactShadow.clone();
      pad.material = pad.material.clone();
      pad.scale.set(.29, .24, 1);
      scene.add(pad);
      paws.push({pad, joint});
    }
  }

  // ---------- state ----------

  let greeting = false;
  const startPose = { x: entrance.x - 6.6*Math.sin(entrance.heading), z: entrance.z + 6.6*Math.cos(entrance.heading), y: 0, vx: 0, vz: 0, vy: 0, grounded: true, heading: entrance.heading + Math.PI - .31, step: 0, land: 0, speed: 0, idle: 0, sit: 0, stay: false };
  const player = {...startPose};
  const cam = { yaw: entrance.heading, hold: 0, face: null, lift: 0, dist: 9, look: 1.5 };
  const keys = new Set();
  const state = { player, cam, camera, actor, marks, facts: FACTS, found, active: null, target: null, toy: null, solids, height };
  let target = null;
  let focusOnArrive = null;
  let active = null;
  let toast = null;
  let moved = false;
  let clock = 0;
  let last = 0;
  let frameId = null;
  let displayDensity;
  let cssW = 1;
  let cssH = 1;
  const SPEED = 3.4;
  const SPRINT_SPEED = 6.0;
  const angle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

  // ---------- overlay and dialogue ----------

  const STATUS = { live: 'Live', active: 'Active', log: 'Blog' };
  const el = (tag2, attrs = {}, children = []) => {
    const node = document.createElement(tag2);
    for (const [key, value] of Object.entries(attrs)) {
      if (key === 'text') node.textContent = value;
      else if (key === 'class') node.className = value;
      else node.setAttribute(key, value);
    }
    for (const child of [].concat(children)) node.append(child);
    return node;
  };
  function visitStop(event) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (guide.open) guide.close();
    // Walking doesn't change the address. A return trip to the original
    // stop needs an explicit route because the browser won't fire hashchange.
    if (location.hash === event.currentTarget.hash) {
      event.preventDefault();
      route();
    }
  }
  const linkTo = (label, url, cls) => {
    const external = /^https?:/.test(url);
    const attrs = { href: url, class: cls || '' };
    if (external) Object.assign(attrs, { target: '_blank', rel: 'noopener' });
    const link = el('a', attrs, external ? [label, el('span', { class: 'ext', 'aria-hidden': 'true', text: ' ↗' })] : label);
    if (url.startsWith('#')) link.addEventListener('click', visitStop);
    return link;
  };
  const speakerName = 'Mark';
  let clickFocus = false; // a mouse click has already sent Tsuki on her way
  for (const mark of marks) {
    const button = el('button', { class: 'mark', type: 'button', 'data-id': mark.id, 'aria-label': mark.name + ', ' + STATUS[mark.status] + '. ' + speakerName + ' says, ' + mark.blurb }, [
      el('span', { class: 'mark-name', text: mark.name }),
    ]);
    button.addEventListener('focus', () => {
      stage.scrollTop = stage.scrollLeft = 0;
      if (!clickFocus) goTo(mark, false);
    });
    button.addEventListener('click', (event) => {
      if (event.detail && suppressClick) return;
      goTo(mark, event.detail === 0);
      if (event.detail && document.activeElement !== button) {
        clickFocus = true;
        button.focus({ preventScroll: true });
        clickFocus = false;
      }
    });
    overlay.append(button);
    mark.button = button;
  }
  const mail = window.airMail({scene, camera, balloon, hero, actor, marks, stage, reducedMotion, el, smooth,
    depart() {
      keys.clear();
      mouse = null;
      endPress();
      walkFeedback.clear();
      for (const {node} of crowns) node.visible = true;
      bridge.reveal(player, player);
    },
    land(mark) {
      if (location.hash === '#' + mark.id) route();
      else location.hash = mark.id;
    },
  });
  // Generate the guide when opened so the stamps reflect this walk’s discoveries.
  const guide = $('#guide');
  const activities = {
    ownthread: 'Design your own clothes', blog: 'Stories from the workshop',
    beanmap: 'Find a café by its beans', tsukiland: 'Explore the miniature town',
    ebb: 'Read the trend in a week of waves', launchmas: 'Unwrap my launches', github: 'Read the town’s code',
    'lantern-reader': 'Set your own news rules', 'lantern-podcasts': 'Listen to a daily briefing',
    lanternos: 'A quieter Android home', lens: 'Stay on topic on YouTube',
    crossboard: 'Play chess against shogi', commander: 'Lead a squad by voice',
    crash: 'See my AI-graded homework', bench: 'Test an AI’s judgment',
  };
  const atlas = $('#atlas');
  const atlasCamera = new T.OrthographicCamera(-113, 113, 30, -30, 1, 350);
  atlasCamera.position.set(0, 119, 165);
  atlasCamera.lookAt(0, 0, -5);
  function pin(x,z,y) {
    const point = new T.Vector3(x,y,z).project(atlasCamera);
    const dot = $('#pin');
    dot.hidden = Math.abs(point.x) > 1 || Math.abs(point.y) > 1;
    dot.style.left = (1 + point.x) * 50 + '%';
    dot.style.top = (1 - point.y) * 50 + '%';
  }
  function locate() { pin(player.x, player.z, player.y); }
  // Print a single bird’s-eye view from the real town. Reuse it as a map
  // in the guide, projecting each doorstep with that same camera.
  function drawAtlas() {
    if (!atlas.width) {
      atlas.width = 1808;
      atlas.height = 480;
      const target = new T.WebGLRenderTarget(atlas.width, atlas.height);
      const pixels = new Uint8Array(atlas.width * atlas.height * 4);
      const far = scene.fog.far;
      bridge.reveal(player, player);
      for (const {node} of crowns) node.visible = true;
      scene.fog.far = 850;
      balloon.visible = hero.visible = false;
      for (const mark of marks) mark.group.visible = true;
      renderer.setRenderTarget(target);
      renderer.render(scene, atlasCamera);
      renderer.readRenderTargetPixels(target, 0, 0, atlas.width, atlas.height, pixels);
      renderer.setRenderTarget(null);
      target.dispose();
      scene.fog.far = far;
      balloon.visible = hero.visible = true;
      const ink = atlas.getContext('2d');
      ink.putImageData(new ImageData(new Uint8ClampedArray(pixels.buffer), atlas.width, atlas.height), 0, 0);
    }
    locate();
  }
  // The diagram is a pointer shortcut to the same destinations as the
  // keyboard links. Project actual footprints, including the front yards.
  const map = guide.querySelector('.map');
  function mapLink(event) {
    const bounds = map.getBoundingClientRect();
    const u = (event.clientX - bounds.left) / bounds.width;
    const v = (event.clientY - bounds.top) / bounds.height;
    const point = new T.Vector3();
    let best = 1, choice = null;
    for (const link of guide.querySelectorAll('[data-stop]')) {
      const m = marks.find(item => item.id === link.dataset.stop);
      if (m) point.set(m.x + 3 * m.nx, m.group.position.y + 2, m.z);
      else point.set(-41, 0, 31);
      point.project(atlasCamera);
      const distance = Math.hypot((u - (point.x + 1) / 2) * 18, (v - (1 - point.y) / 2) * 7.2);
      if (distance < best) { best = distance; choice = link; }
    }
    return choice;
  }
  map.addEventListener('pointermove', event => {
    const link = mapLink(event);
    map.style.cursor = link ? 'pointer' : '';
    map.title = link?.querySelector('strong')?.textContent || link?.textContent || '';
  });
  map.addEventListener('click', event => mapLink(event)?.click());
  const showMill = () => pin(-38,25.5,1);
  $('#mill').addEventListener('mouseenter', showMill);
  $('#mill').addEventListener('focus', showMill);
  $('#mill').addEventListener('mouseleave', locate);
  $('#mill').addEventListener('blur', locate);
  $('#mill').addEventListener('click', event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    guide.close();
    if (location.hash === '#mill-bridge') route();
  });
  $('#guide-open').addEventListener('click', () => {
    keys.clear();
    endPress();
    const pages = $('#districts');
    pages.replaceChildren();
    drawAtlas();
    for (const {zone} of [...districts].sort((a,b) => a.x - b.x)) {
      const page = el('section', {}, [el('h3', {text: ZONE_NAMES[zone]})]);
      for (const mark of marks.filter(item => item.zone === zone)) {
        const stamp = window.Paintings.painting(mark);
        stamp.setAttribute('aria-hidden', 'true');
        const found = mark.exhibit.egg?.found;
        const caption = el('span', {}, [el('strong', {text: mark.name}),
          el('small', {text: found ? mark.exhibit.egg.title : activities[mark.id] || mark.area})]);
        const link = el('a', {href: '#' + mark.id, 'data-stop':mark.id}, [stamp, caption]);
        if (mark.postmarked) link.append(el('span', {class:'postmark', text:'Sent'}));
        const pinpoint = () => pin(mark.x, mark.z, mark.group.position.y + mark.tall);
        link.addEventListener('mouseenter', pinpoint);
        link.addEventListener('focus', pinpoint);
        link.addEventListener('mouseleave', locate);
        link.addEventListener('blur', locate);
        link.addEventListener('click', visitStop);
        page.append(link);
      }
      pages.append(page);
    }
    guide.showModal();
    guide.scrollTop = 0;
  });

  // Speech follows the game clock so browsing the guide costs no reading time.
  const speechTime = () => clock * 1000;
  const dialogueHoldMs = 2200;
  let typing = null, holdUntil = Infinity;
  const find = $('#find');
  const announcement = $('#town-announcement');
  function showTalk(mark) {
    const mouth = el('span', {class: 'mark-mouth'});
    const badge = el('div', {class: 'speaker mark-portrait', 'aria-hidden': 'true'}, [mouth]);
    const line = el('span', {class: 'spoken'});
    const cues = mark ? [mark.blurb] : [
      'Hi, I’m Mark!',
      'I built this little town to show you what I’ve been working on.',
      'Tsuki’s in charge of the tour.',
    ];
    const text = cues.join(' ');
    const copy = el('div', {class: 'speech-copy'});
    if (mark) {
      copy.append(el('p', {class: 'speech-area', text: speakerName + ' · ' + mark.area + ' · ' + STATUS[mark.status]}),
        el('h2', {text: mark.name}));
    } else {
      copy.append(el('h2', {class: 'welcome-speaker', text: speakerName}));
    }
    // Reserve the tallest pair of greeting lines so the camera stays steady as they roll.
    const measure = el('span', {class: 'measure', text});
    if (!mark && !reducedMotion) {
      measure.classList.add('measure-cues');
      measure.replaceChildren(...cues.map((cue, i) =>
        el('span', {}, [el('b', {text: cues[i - 1] ?? ''}), cue])));
    }
    copy.append(el('p', {class: 'visually-hidden', text}),
      el('p', {class: 'talk-text', 'aria-hidden': 'true'}, [measure, line]));
    if (mark) copy.append(landmarkBody(mark));
    talk.replaceChildren(el('article', {class: 'speech'}, [badge, copy]));
    talk.classList.remove('talk-leaving');
    talk.classList.toggle('welcome', !mark);
    talk.setAttribute('aria-label', mark ? 'Project dialogue' : 'Welcome from Mark');
    talk.scrollTop = 0;
    talk.hidden = false;
    talk.style.setProperty('--plot-color', mark?.accent ?? '#4e8f84');
    announcement.textContent = (mark ? speakerName + ' at ' + mark.area + '. ' + mark.name : speakerName) + '. ' + text;
    if (reducedMotion) {
      line.textContent = text;
      typing = null;
      // Instant text still gets a reading interval before the overlay departs.
      holdUntil = speechTime() + text.split(/\s+/).length * 320 + dialogueHoldMs;
    } else {
      holdUntil = Infinity;
      typing = {line, mouth, cues, live: el('span', {class: 'speech-current'}), cueIndex: 0, start: 0, next: 0};
    }
  }
  function hideTalk() {
    talk.hidden = true;
    talk.classList.remove('welcome', 'talk-leaving');
    talk.replaceChildren();
    typing = null;
  }
  function updateSpeech() {
    if (talk.hidden) return;
    const now = speechTime();
    if (!typing) {
      // The project links stay available on their own doorstep. Out in town
      // let the last line linger, and keep framing steady through a held tap.
      if (active && !talk.classList.contains('welcome')) return;
      if (press) holdUntil = Math.max(holdUntil, now + 240);
      if (now >= holdUntil) {
        if (!reducedMotion && now < holdUntil + 180) talk.classList.add('talk-leaving');
        else if (active) showTalk(active);
        else hideTalk();
      }
      return;
    }
    if (now < typing.next) return;
    const {line, mouth, cues, cueIndex, start} = typing;
    const text = cues[cueIndex];
    if (start === text.length) {
      typing.live.textContent = text;
      if (++typing.cueIndex === cues.length) {
        typing = null;
        holdUntil = now + dialogueHoldMs;
      } else {
        typing.start = 0;
      }
      return;
    }
    if (start === 0) {
      line.replaceChildren();
      if (cueIndex) line.append(el('span', {class: 'speech-previous', text: cues[cueIndex - 1]}));
      line.append(typing.live);
    }
    const space = text.indexOf(' ', start);
    const end = space < 0 ? text.length : space;
    const word = text.slice(start, end);
    // Lay out the whole word before its first letter appears, so it can't jump to another row.
    const glyphs = Array.from(word);
    const letterMs = 68;
    const liveWord = el('span', {class: 'speech-word'}, glyphs.map((letter, i) => {
      const glyph = el('span', {class: 'glyph-pop', text: letter});
      glyph.style.animationDelay = i * letterMs + 'ms';
      return glyph;
    }));
    typing.live.replaceChildren(text.slice(0, start), liveWord);
    typing.start = space < 0 ? end : end + 1;
    // The mouth makes short beats during the incoming letters and rests at punctuation.
    const duration = Math.max(115, glyphs.length * letterMs);
    const beats = Math.max(1, Math.round(glyphs.length / 3));
    mouth.animate([
      {opacity: 0},
      {opacity: Math.min(1, .4 + glyphs.length * .12), offset: .4},
      {opacity: 0},
    ], {duration: duration / beats, iterations: beats, easing: 'ease-in-out'});
    const pause = /[.!?][”’"]?$/.test(word) ? 390 : /[,;:—]$/.test(word) ? 150 : 45;
    typing.next = now + duration + pause;
  }
  const held = [];
  function showFind(title, text) {
    find.replaceChildren(el('small', {class: 'find-speaker', text: speakerName}), el('strong', {text: title}), el('span', {text}));
    find.hidden = false;
    toast = { until: clock + 7, note: [title, text] };
  }
  function landmarkBody(mark) {
    const bodyEl = el('div', { class: 'talk-body' });
    if (mark.items) {
      const list = el('ul', { class: 'talk-items' });
      for (const item of mark.items) list.append(el('li', {}, [item.url ? linkTo(item.name, item.url) : el('strong', { text: item.name }), ' ' + item.blurb]));
      const details = el('details', {}, [el('summary', {text: 'Look inside'}), list]);
      bodyEl.append(details);
    }
    const links = [...(mark.links || [])];
    if (mark.id === 'blog') links.unshift(...SITE.posts.slice(0, 3).map((post) => ({ label: post.title, url: post.url })));
    if (mark.exhibit.egg?.found && mark.exhibit.destinations) {
      for (const id of mark.exhibit.destinations) {
        const stop = marks.find(other => other.id === id);
        if (stop) links.push({label: 'Visit ' + stop.name, url: '#' + id});
      }
    }
    if (links.length) bodyEl.append(el('p', { class: 'talk-links' }, links.map((l) => linkTo(l.label, l.url, 'btn'))));
    else if (!mark.items && !mark.exhibit.destinations)
      bodyEl.append(el('p', { class: 'talk-note', text: mark.id === 'ebb' ? 'Private app · Sample readings' : 'No public link yet.' }));
    const {toy, egg} = mark.exhibit;
    if (egg && !egg.found) {
      const visit = el('button', { class: 'btn visit', type: 'button',
        text: toy ? 'Play here' : 'Find the secret' });
      visit.addEventListener('click', () => {
        const spot = local(mark, egg);
        cam.hold = 0;
        focusOnArrive = null;
        setTarget(spot.x, spot.z);
        visit.blur();
      });
      const row = bodyEl.querySelector('.talk-links');
      if (row) row.prepend(visit);
      else bodyEl.prepend(el('p', {class: 'talk-links'}, [visit]));
    }
    return bodyEl;
  }
  function focusProjectLink() {
    if (active && talk.classList.contains('welcome')) showTalk(active);
    const first = talk.querySelector('a');
    if (first) {
      const details = first.closest('details');
      if (details) details.open = true;
      first.focus();
    }
  }
  function setActive(mark, requested = false) {
    if (mark === active) {
      if (mark && requested && talk.classList.contains('welcome')) showTalk(mark);
      return;
    }
    const welcoming = talk.classList.contains('welcome');
    if (run) endToy();
    if (active) active.button.classList.remove('is-near');
    active = mark;
    state.active = mark;
    if (mark) {
      mark.button.classList.add('is-near');
      // Walking through a courtyard doesn't cut off Mark's introduction.
      if (requested || !welcoming) showTalk(mark);
    } else {
      actor?.notice('', player.x, player.z);
      if (!welcoming) holdUntil = Math.max(holdUntil, speechTime() + dialogueHoldMs);
    }
  }
  const updateHud = () => { $('#hud-found').textContent = found.size + '/' + FACTS.length; };
  function collect(index) {
    found.add(index);
    FACTS[index].node.visible = false;
    try {
      localStorage.setItem('home.tsuki.found', JSON.stringify([...found]));
    } catch (err) {
      // Storage can be blocked; finds then last for this visit only.
    }
    updateHud();
    const note = ['Bone ' + found.size + '/' + FACTS.length + (found.size === FACTS.length ? ' · Every bone found!' : ' · Look what you two dug up'), FACTS[index].fact];
    // A toy keeps the screen to itself; the bone waits its turn.
    if (run?.state === 'playing') held.push(note);
    else showFind(...note);
  }

  // ---------- getting about ----------

  window.buildHighlands(scene, height, edge, EDGE);
  const walkingPath = window.TsukiPaths(EDGE, edge, solids);
  function setTarget(x, z, face) {
    wantsToNoseBall = false;
    glance = null;
    cam.face = null;
    const path = walkingPath(player, {x, z});
    target = path.length ? { x, z, path, face, stuck: 0 } : null;
  }
  function goTo(mark, focusLinks) {
    setTarget(mark.sx, mark.sz, mark.yaw);
    if (target) target.landmarkId = mark.id;
    focusOnArrive = focusLinks && target ? mark.id : null;
  }
  function collide() {
    for (const s of solids) {
      const dx = player.x - s.x;
      const dz = player.z - s.z;
      const d = Math.hypot(dx, dz);
      const min = s.r + 0.4;
      if (d < min && d > 0.0001) {
        player.x = s.x + (dx / d) * min;
        player.z = s.z + (dz / d) * min;
      }
    }
    const e = edge(player.x, player.z);
    if (e > 0.955) {
      player.x = EDGE.x + ((player.x - EDGE.x) * 0.955) / e;
      player.z = EDGE.z + ((player.z - EDGE.z) * 0.955) / e;
    }
  }

  // Plot coordinates: x across the doorstep, z out towards the promenade.
  const local = (mark, p) => ({ x: mark.x + mark.nz * p.x + mark.nx * p.z, z: mark.z - mark.nx * p.x + mark.nz * p.z });
  // Aim at the result of a discovery, which can be metres from the trigger.
  function faceExhibit(mark, near, skew = 0) {
    const focus = mark.exhibit.focus;
    if (!focus || cam.hold || reducedMotion) return;
    const f = local(mark, focus);
    cam.face = Math.atan2(f.x - player.x, player.z - f.z) + skew;
    if (target && near && Math.hypot(target.x - near.x, target.z - near.z) < 2.5) {
      target.face = Math.atan2(f.x - target.x, target.z - f.z);
    }
  }
  let sharedDiscovery = false;
  let glance = null;
  function discover(mark) {
    const egg = mark.exhibit.egg;
    const spot = local(mark, egg);
    egg.found = true;
    if (mark === active) {
      if (mark.exhibit.destinations) talk.querySelector('.talk-body')?.replaceWith(landmarkBody(mark));
      else talk.querySelector('.visit')?.remove();
    }
    egg.reveal();
    if (!sharedDiscovery && active === mark) {
      glance = { mark, started: null };
    } else {
      actor?.notice('sniff', spot.x, spot.z);
    }
    faceExhibit(mark, spot, mark.exhibit.toy?.skew);
    if (reducedMotion) mark.exhibit.tick(0, 12);
  }

  // ---------- toys: a few discoveries are tiny games ----------

  // An exhibit's toy has a fixed heading, start(api), update(dt, io), optional pose(dt)
  // and stop(reason), where reason is 'win', 'skip' or 'cancel'. Its optional
  // spots are plot-local places to walk to, each looking at (lx, lz).
  // api.win(line) holds the winning line for a beat, then runs the ordinary
  // discovery.
  const toyCard = $('#toy');
  const markerCue = $('#marker-cue');
  const touchControls = matchMedia('(hover: none) and (pointer: coarse)');
  const playedKey = 'home.tsuki.hasPlayed';
  let hasPlayed = false;
  try {
    hasPlayed = localStorage.getItem(playedKey) === '1';
  } catch { /* Keep the cue state in memory when storage is unavailable. */ }
  markerCue.addEventListener('click', event => {
    if (!active?.exhibit.toy || (event.detail && suppressClick)) return;
    if (talk.classList.contains('welcome')) showTalk(active);
    const spot = local(active, active.exhibit.egg);
    setTarget(spot.x, spot.z);
    focusOnArrive = null;
  });
  const toyParts = { heading: $('#toy-heading'), line: $('#toy-line'), meter: $('#toy-meter'), fill: $('#toy-meter span'), buttons: $('#toy-buttons') };
  const WIN_BEAT = 1.5;
  let run = null;
  let pendingBarks = 0;
  let barkTime = 0;
  const publishToy = () => {
    state.toy = run ? { id: run.mark.id, state: run.state, spots: run.spots.map(({x, z}) => ({x, z})) } : null;
    stage.classList.toggle('game-on', run?.state === 'playing');
  };
  function startToy(mark) {
    // Crossing a play marker while Mark is speaking must not hide his greeting.
    if (talk.classList.contains('welcome')) return;
    if (!hasPlayed) {
      hasPlayed = true;
      try {
        localStorage.setItem(playedKey, '1');
      } catch { /* This visit still remembers the first game. */ }
    }
    const toy = mark.exhibit.toy;
    const spots = (toy.spots || []).map(p => ({ ...local(mark, p), look: local(mark, {x: p.lx, z: p.lz}) }));
    const mine = { mark, toy, spots, state: 'playing', beat: -1 };
    run = mine;
    const live = (fn) => (...args) => (run === mine && mine.state === 'playing' && mine.beat < 0 ? fn(...args) : undefined);
    const say = (line) => {
      toyParts.line.textContent = line;
      announcement.textContent = line;
    };
    const api = {
      reduced: reducedMotion,
      say: live(say),
      meter: live((fraction) => { toyParts.fill.style.width = Math.round(clamp(fraction, 0, 1) * 100) + '%'; }),
      buttons: live((list) => toyParts.buttons.replaceChildren(...list.map(({ label, name, press }) => {
        const button = el('button', { type: 'button', class: 'toy-btn', 'aria-label': name, text: label });
        const choose = live(press);
        button.addEventListener('click', (event) => {
          choose(button);
          if (event.detail) button.blur();
        });
        return button;
      }))),
      walkTo: live((i) => {
        const spot = mine.spots[i];
        setTarget(spot.x, spot.z, Math.atan2(spot.look.x - spot.x, spot.z - spot.look.z));
        focusOnArrive = null;
      }),
      halt: live(() => { target = null; focusOnArrive = null; player.vx = player.vz = 0; }),
      sniff: live((i) => actor?.notice('sniff', mine.spots[i].look.x, mine.spots[i].look.z)),
      look: live(() => faceExhibit(mark)),
      stay: live((on) => { player.stay = on; }),
      sound: live((kind) => chirp(kind)),
      // Resolves true once a shout into the microphone counts as a bark.
      listen: live(() => listen(mine)),
      win: live((line) => {
        say(line);
        mine.beat = WIN_BEAT;
      }),
    };
    // A note already showing waits for the toy too.
    if (toast) {
      held.unshift(toast.note);
      toast = null;
      find.hidden = true;
    }
    toyParts.heading.textContent = toy.heading;
    toyParts.buttons.replaceChildren();
    toyParts.meter.hidden = !toy.meter;
    api.meter(0);
    toyCard.hidden = false;
    faceExhibit(mark, local(mark, mark.exhibit.egg), toy.skew);
    toy.start(api);
    announcement.textContent = mark.name + '. ' + toy.heading + ' ' + toyParts.line.textContent;
    publishToy();
  }
  function finishToy(reason) {
    stopListening();
    run.toy.stop(reason);
    run.state = 'done';
    if (reason === 'skip') announcement.textContent = 'Skipped.';
    player.stay = false;
    toyCard.hidden = true;
    publishToy();
    discover(run.mark);
  }
  // Once a toy is won, its win beat is only a pause: skipping or leaving keeps the win.
  function skipToy() {
    if (run?.state === 'playing') finishToy(run.beat >= 0 ? 'win' : 'skip');
  }
  // Leaving the plot puts a game in progress back as it was.
  function endToy() {
    if (run.state === 'playing' && run.beat >= 0) {
      finishToy('win');
      cam.face = null; // She is walking away; don't turn back to the exhibit.
    }
    stopListening();
    if (run.state === 'playing') run.toy.stop('cancel');
    run = null;
    player.stay = false;
    toyCard.hidden = true;
    publishToy();
    if (held.length && !toast) showFind(...held.shift());
  }
  $('#toy-skip').addEventListener('click', (event) => {
    skipToy();
    if (event.detail) event.currentTarget.blur();
  });

  // ---------- Tsuki's voice ----------

  // Short synthesized sounds, made only after the visitor presses something.
  let audio = null;
  function chirp(kind) {
    try {
      audio ||= new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state === 'suspended') audio.resume().catch(() => {});
    } catch (err) {
      audio = null;
      return;
    }
    const now = audio.currentTime;
    const out = audio.createGain();
    out.connect(audio.destination);
    const tone = (type, from, to, start, length, level) => {
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(from, now + start);
      osc.frequency.exponentialRampToValueAtTime(to, now + start + length);
      gain.gain.setValueAtTime(0.0001, now + start);
      gain.gain.exponentialRampToValueAtTime(level, now + start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + start + length);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now + start);
      osc.stop(now + start + length + 0.02);
      return osc;
    };
    if (kind === 'woof') {
      // A chesty "wuf": a falling buzz through a closing mouth filter, with a breathy onset.
      const pitch = 0.92 + Math.random() * 0.16;
      const mouth = audio.createBiquadFilter();
      mouth.type = 'lowpass';
      mouth.Q.value = 6;
      mouth.frequency.setValueAtTime(1900, now);
      mouth.frequency.exponentialRampToValueAtTime(420, now + 0.17);
      mouth.connect(out);
      out.gain.value = 0.55;
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(330 * pitch, now);
      osc.frequency.exponentialRampToValueAtTime(520 * pitch, now + 0.03);
      osc.frequency.exponentialRampToValueAtTime(150 * pitch, now + 0.19);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.22, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.21);
      osc.connect(gain);
      gain.connect(mouth);
      osc.start(now);
      osc.stop(now + 0.23);
      const noise = audio.createBufferSource();
      const buffer = audio.createBuffer(1, Math.round(audio.sampleRate * 0.08), audio.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
      noise.buffer = buffer;
      const breath = audio.createGain();
      breath.gain.value = 0.08;
      noise.connect(breath);
      breath.connect(mouth);
      noise.start(now);
    } else if (kind.startsWith('horn')) {
      const pitch = [392, 494, 587, 494][Number(kind.slice(4))];
      out.gain.value = .45;
      tone('triangle', pitch * .98, pitch, 0, .24, .16);
      tone('sine', pitch * 2, pitch * 2, 0, .17, .045);
    } else if (kind === 'hoo') {
      out.gain.value = 0.5;
      tone('sine', 420, 380, 0, 0.22, 0.12);
      tone('sine', 380, 330, 0.26, 0.34, 0.12);
    } else if (kind === 'ding') {
      out.gain.value = 0.4;
      tone('triangle', 784, 784, 0, 0.3, 0.1);
      tone('triangle', 1175, 1175, 0.11, 0.42, 0.09);
    }
  }
  function bark(voiced = true) {
    if (barkTime > 0.12) return;
    barkTime = 0.34;
    pendingBarks++;
    actor?.bark();
    if (!target?.ballChase && Math.hypot(player.x - ball.position.x, player.z - ball.position.z) < 2.75) tossBall();
    scatterDucks();
    if (voiced) chirp('woof');
  }
  // The opt-in microphone: a loud moment counts as a bark, once a second.
  let mic = null;
  async function listen(mine) {
    if (mic) return true;
    let stream = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true } });
      if (run !== mine || mine.state !== 'playing' || document.hidden) {
        for (const track of stream.getTracks()) track.stop();
        if (run === mine && mine.state === 'playing') restartWithoutMic();
        return false;
      }
      audio ||= new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state === 'suspended') audio.resume().catch(() => {});
      const source = audio.createMediaStreamSource(stream);
      const analyser = audio.createAnalyser();
      analyser.fftSize = 1024;
      source.connect(analyser);
      mic = { stream, source, analyser, data: new Float32Array(analyser.fftSize), armed: false };
      return true;
    } catch (err) {
      // Permission may already be granted when setup fails; never leave the microphone open.
      if (stream) for (const track of stream.getTracks()) track.stop();
      return false;
    }
  }
  // A shout counts once it rises out of a quiet room; staying loud does not repeat it.
  function hearShout() {
    if (!mic) return;
    mic.analyser.getFloatTimeDomainData(mic.data);
    let sum = 0;
    for (const sample of mic.data) sum += sample * sample;
    const level = Math.sqrt(sum / mic.data.length);
    if (level < 0.05) mic.armed = true;
    else if (mic.armed && level > 0.25) {
      mic.armed = false;
      bark(false);
    }
  }
  function stopListening() {
    if (!mic) return;
    for (const track of mic.stream.getTracks()) track.stop();
    mic.source.disconnect();
    mic = null;
  }
  // A hidden tab never keeps the microphone. A won toy just finishes its win beat on return;
  // otherwise the toy starts over where it stands, offering the mic again.
  function restartWithoutMic() {
    if (run.beat >= 0) return stopListening();
    const mark = run.mark;
    endToy();
    startToy(mark);
  }
  for (const button of document.querySelectorAll('[data-bark]')) {
    button.addEventListener('click', (event) => {
      bark();
      if (event.detail) button.blur();
    });
  }

  function update(dt) {
    updateBall(dt);
    const fx = Math.sin(cam.yaw);
    const fz = -Math.cos(cam.yaw);
    let ix = 0;
    let iz = 0;
    if (keys.has('ArrowLeft') || keys.has('a')) ix -= 1;
    if (keys.has('ArrowRight') || keys.has('d')) ix += 1;
    if (keys.has('ArrowUp') || keys.has('w')) iz += 1;
    if (keys.has('ArrowDown') || keys.has('s')) iz -= 1;
    let ax = 0;
    let az = 0;
    let pursuitSpeed = SPRINT_SPEED;
    const byHand = ix || iz;
    if ((byHand && glance?.started != null) || !player.grounded) glance = null;
    if (byHand) {
      cam.face = null;
      target = null;
      focusOnArrive = null;
      const focused = document.activeElement;
      if (focused && focused.classList.contains('mark')) focused.blur();
      ax = fx * iz - fz * ix;
      az = fz * iz + fx * ix;
    } else if (target) {
      let goal = target.path[0];
      if (target.path.length > 1 && Math.hypot(goal.x - player.x, goal.z - player.z) < 0.22) {
        target.path.shift();
        goal = target.path[0];
      }
      const dx = goal.x - player.x;
      const dz = goal.z - player.z;
      const dist = Math.hypot(dx, dz);
      const atGoal = target.path.length === 1 && dist < (target.ballApproach ? .9 : .25);
      if (target.ballChase && throwTime < 1) {
        // Let the ball pass her first, then follow just behind its moving position.
        const ahead = (ball.position.z - player.z) * Math.sign(throwTo - throwFrom) - .75;
        pursuitSpeed = Math.min(pursuitSpeed, Math.max(0, ahead) / Math.max(dt, .001));
      }
      if (target.ballChase && throwTime < 1 && (!pursuitSpeed || atGoal)) {
        player.vx = player.vz = 0;
        const watch = Math.atan2(ball.position.x - player.x, player.z - ball.position.z);
        player.heading += angle(watch - player.heading) * (reducedMotion ? 1 : 1 - Math.exp(-8 * dt));
      } else if (atGoal) {
        if (target.face !== undefined) {
          player.heading = target.face;
          if (!cam.hold) cam.face = target.face;
        }
        if (target.ballChase || target.ballApproach) {
          player.heading = Math.atan2(ball.position.x - player.x, player.z - ball.position.z);
          actor?.notice('sniff', ball.position.x, ball.position.z);
        }
        target = null;
        player.vx = 0;
        player.vz = 0;
      } else {
        ax = dx / dist;
        az = dz / dist;
      }
    }
    const top = target?.ballChase ? pursuitSpeed : (target?.ballApproach || keys.has('Shift')) ? SPRINT_SPEED : keys.has('c') ? 1.25 : SPEED;
    const planted = (ax || az) && actor?.plantForDirection(Math.atan2(ax, -az), player, dt);
    if (planted) {
      player.vx = player.vz = 0;
    } else if (target && (ax || az)) {
      // Follow each clear segment precisely through narrow courtyard gates.
      const goal = target.path[0];
      const step = Math.min(top, Math.hypot(goal.x - player.x, goal.z - player.z) / Math.max(dt, 0.001));
      player.vx = ax * step; player.vz = az * step;
    } else if (ax || az) {
      const length = Math.hypot(ax, az);
      player.vx += (ax / length) * top * 9 * dt;
      player.vz += (az / length) * top * 9 * dt;
    }
    if (!moved && (ax || az)) {
      moved = true;
      stage.classList.add('has-moved');
    }
    const drag = Math.exp(-(ax || az ? 2 : 11) * dt);
    player.vx *= drag;
    player.vz *= drag;
    const speed = Math.hypot(player.vx, player.vz);
    if (speed > top) {
      player.vx *= top / speed;
      player.vz *= top / speed;
    }
    const before = { x: player.x, z: player.z };
    player.x += player.vx * dt;
    player.z += player.vz * dt;
    collide();
    const travelled = Math.hypot(player.x - before.x, player.z - before.z);
    player.speed = travelled / Math.max(dt, 0.001);
    player.step += travelled;
    if (target && (ax || az)) {
      target.stuck = travelled < 0.004 ? target.stuck + dt : 0;
      if (target.stuck > 0.5) { target = null; focusOnArrive = null; }
    }
    state.target = target;
    if (player.speed > 0.6) {
      const want = Math.atan2(player.vx, -player.vz);
      player.heading += angle(want - player.heading) * (1 - Math.exp(-12 * dt));
    }
    player.idle = player.speed > 0.3 || !player.grounded ? 0 : player.idle + dt;
    player.sit += ((player.idle > 1.6 || (player.stay && player.speed < .3) ? 1 : 0) - player.sit) * (1 - Math.exp(-8 * dt));

    const floor = height(player.x, player.z);
    if (player.grounded) {
      player.y = floor;
    } else {
      player.vy -= 26 * dt;
      player.y += player.vy * dt;
      if (player.y <= floor) {
        player.y = floor;
        player.vy = 0;
        player.grounded = true;
        player.land = 0.18;
      }
    }
    player.land = Math.max(0, player.land - dt);

    const nearest = active && plots.contains(active, player.x, player.z, 0.18) ? active :
      marks.find(m => plots.contains(m, player.x, player.z)) || null;
    setActive(nearest, !!nearest && target?.landmarkId === nearest.id);
    noticeBall(byHand);
    if (active?.exhibit.egg) {
      const egg = active.exhibit.egg;
      const {x, z} = local(active, egg);
      if (!egg.found && !run && Math.hypot(player.x - x, player.z - z) < 2.1) {
        // A toy plot plays its little game first; finishing it discovers.
        if (active.exhibit.toy) startToy(active);
        else discover(active);
      }
      // Keep an interrupted reveal with its exhibit until the player sees the payoff.
      if (egg.found && !egg.spoken && (!egg.lineReady || egg.lineReady())) {
        showFind(egg.title, egg.line);
        egg.spoken = true;
      }
    }
    hearShout();
    pendingBarks = Math.min(pendingBarks, 3);
    if (run?.state === 'playing' && run.beat >= 0) {
      if ((run.beat -= dt) < 0) finishToy('win');
    } else if (run?.state === 'playing') {
      const io = { moving: byHand || !!target || !player.grounded || player.speed > .5, barks: pendingBarks, near: -1 };
      let best = 0.95;
      run.spots.forEach((spot, i) => {
        const d = Math.hypot(spot.x - player.x, spot.z - player.z);
        if (d < best) { best = d; io.near = i; }
      });
      run.toy.update(dt, io);
    }
    pendingBarks = 0;
    barkTime = Math.max(0, barkTime - dt);
    if (nearest && focusOnArrive === nearest.id && !target) {
      focusOnArrive = null;
      focusProjectLink();
    }
    FACTS.forEach((fact, index) => {
      if (!found.has(index) && Math.hypot(fact.x - player.x, fact.z - player.z) < 1.3) collect(index);
    });
    if (toast && clock > toast.until) {
      toast = null;
      find.hidden = true;
      if (held.length) showFind(...held.shift());
    }
    updateSpeech();

    // On the first reveal she shares a three-quarter look with the visitor,
    // then turns back to what she found. The follow camera stays in their hands.
    if (glance && active !== glance.mark) glance = null;
    if (glance && glance.started === null && !byHand && !target && player.speed < .3 && player.grounded) {
      sharedDiscovery = true;
      glance.started = clock;
      glance.from = player.heading;
      glance.toward = Math.atan2(camera.position.x - player.x, player.z - camera.position.z) - .58;
      const focus = local(active, active.exhibit.focus || active.exhibit.egg);
      glance.back = Math.hypot(focus.x - player.x, focus.z - player.z) > .15
        ? Math.atan2(focus.x - player.x, player.z - focus.z) : active.yaw;
      actor?.notice('discover', player.x, player.z);
    }

    // Drift toward the walk direction unless the player is looking around.
    cam.hold = Math.max(0, cam.hold - dt);
    const walking = player.speed > 0.6;
    if (cam.face !== null && !cam.hold && !glance) {
      const diff = angle(cam.face - cam.yaw);
      cam.yaw += diff * (reducedMotion ? 1 : 1 - Math.exp(-4 * dt));
      if (Math.abs(diff) < .01 || reducedMotion) cam.face = null;
    } else if (walking && !cam.hold) {
      const diff = angle(player.heading - cam.yaw);
      if (Math.abs(diff) < 2.4) cam.yaw += diff * (byHand ? 0.5 : 1.6) * dt;
    }
    $('#hud-where').textContent = Math.hypot(player.x + 38, player.z - 25.5) < 11 ? 'Mill Bridge' : ZONE_NAMES[zoneOf(player)];
  }

  // ---------- drawing ----------

  const v = new T.Vector3();
  function pose(dt) {
    hero.position.set(player.x, player.y, player.z);
    const floor = height(player.x, player.z);
    const lift = Math.max(0, player.y - floor);
    contactShadow.position.set(player.x, floor + 0.057, player.z);
    contactShadow.rotation.z = player.heading;
    contactShadow.scale.setScalar(1 + lift * 0.12);
    contactShadow.material.opacity = 1 / (1 + lift * 0.85);
    let gazeYaw = ballGazeYaw;
    const watchingPond = !target && !active && player.idle > .55 && player.grounded && atPond();
    if (watchingPond) {
      const duckling = ducks[1].position;
      const bearing = Math.atan2(POND.x + duckling.x - player.x, player.z - POND.z - duckling.z);
      if (player.idle < 1.6) player.heading += angle(bearing - player.heading) * (reducedMotion ? 1 : 1 - Math.exp(-5 * dt));
      gazeYaw = clamp(angle(player.heading - bearing), -.95, .95);
    }
    if (moved || !player.grounded || active || !talk.classList.contains('welcome')) greeting = false;
    if (actor) actor.pose(player, dt, greeting ? -.31 : gazeYaw, greeting);
    if (glance && glance.started !== null) {
      const t = clock - glance.started;
      const turn = angle(glance.toward - glance.from);
      if (reducedMotion) player.heading = t < 1.04 ? glance.toward : glance.back;
      else player.heading = glance.from + turn * smooth(0, .42, t)
        + angle(glance.back - glance.toward) * smooth(1.04, 1.6, t);
      if (t >= 1.6) glance = null;
    }
    hero.rotation.y = Math.PI - player.heading;
    if (actor) {
      for (const {joint, pad} of paws) {
        joint.getWorldPosition(pad.position);
        pad.material.opacity = 1 - smooth(.06, .22, pad.position.y - floor);
        pad.position.y = floor + .056;
        pad.rotation.z = player.heading;
      }
      return;
    }
    const t = reducedMotion ? 0 : clock;
    const stride = reducedMotion ? 0 : player.step * 4.4;
    const pace = clamp(player.speed / SPEED, 0, 1);
    const air = !player.grounded;
    const sit = player.sit;
    legs.forEach((leg, i) => {
      const front = i < 2;
      const swing = Math.sin(stride + (i === 0 || i === 3 ? 0 : Math.PI)) * 0.8 * pace;
      leg.rotation.x = air ? (front ? -0.9 : 0.9) : swing + (front ? 0 : -1.25 * sit);
      leg.position.y = 0.4 - (front ? 0 : 0.1 * sit);
    });
    const squash = player.land > 0 ? 1 - 0.25 * (player.land / 0.18) : air ? 1.06 : 1;
    body.scale.set(1 / Math.sqrt(squash), squash, 1 / Math.sqrt(squash));
    body.position.y = Math.abs(Math.sin(stride)) * 0.06 * pace - 0.02 * sit;
    body.rotation.x = -0.34 * sit + (air ? -0.15 : 0);
    const barkPose = Math.max(barkTime, .34 - (clock - spottedAt));
    const woof = barkPose > 0 ? Math.sin(Math.PI * Math.sqrt(1 - barkPose / .34)) : 0;
    head.rotation.x = 0.3 * sit + Math.sin(stride * 2) * 0.05 * pace + (sit > 0.5 ? Math.sin(t * 9) * 0.03 : 0) - woof * (reducedMotion ? 0.06 : 0.38);
    head.scale.setScalar(1 + woof * 0.06);
    head.rotation.z = active && sit > 0.5 ? Math.sin(t * 0.8) * 0.3 : 0;
    head.rotation.y = watchingPond || ballGazeYaw ? gazeYaw : sit > 0.5 && !active ? Math.sin(t * 0.5) * 0.4 : 0;
    ears.forEach((ear, i) => { ear.rotation.x = -0.25 * pace + Math.sin(stride * 2 + i) * 0.12 * pace + (air ? 0.4 : 0) + (Math.sin(t * 0.7 + i * 2) > 0.96 ? 0.3 : 0) - woof * 0.3; });
    tail.position.x = Math.sin(t * 16) * 0.035 * (sit > 0.5 || pace > 0.2 ? 1 : 0.3);
    tongue.visible = sit > 0.5 || pace > 0.7 || woof > 0.2;
    tongue.position.y = -0.2 + (reducedMotion ? 0 : Math.sin(t * 9) * 0.015);
  }
  const sightline = new T.Vector3();
  const toCrown = new T.Vector3();
  // Cut away only the crowns between the lens and Tsuki, as in a third-person
  // game. This keeps looking around usable underneath the big foreground trees.
  function revealPlayer() {
    sightline.set(player.x, player.y + 0.9, player.z).sub(camera.position);
    const lengthSq = sightline.lengthSq();
    for (const { node, center, radius } of crowns) {
      toCrown.copy(center).sub(camera.position);
      const along = clamp(toCrown.dot(sightline) / lengthSq, 0, 1);
      node.visible = toCrown.addScaledVector(sightline, -along).lengthSq() > radius * radius;
    }
  }
  function frameCamera(dt) {
    const portrait = cssW / cssH < 1;
    const fx = Math.sin(cam.yaw);
    const fz = -Math.cos(cam.yaw);
    const ease = reducedMotion || dt === 0 ? 1 : 1 - Math.exp(-8 * dt);
    cam.portrait = T.MathUtils.lerp(cam.portrait ?? 0, greeting ? 1 : 0, ease);
    const portraitMix = cam.portrait;
    let dist = T.MathUtils.lerp(portrait ? 6.8 : 5.4, portrait ? 3.9 : 3.38, portraitMix);
    for (const s of solids) {
      if (!s.tall) continue;
      const along = -((s.x - player.x) * fx + (s.z - player.z) * fz);
      const across = Math.abs((s.x - player.x) * fz - (s.z - player.z) * fx);
      if (along > 0 && across < s.r + 0.8) dist = Math.min(dist, Math.max(3.2, along - s.r - 0.6));
    }
    cam.dist += (dist - cam.dist) * ease;
    dist = cam.dist;
    const focus = active?.exhibit.focus;
    const attention = active && !cam.hold && player.speed < .65 && Math.abs(angle(cam.yaw - active.yaw)) < .85;
    const lookHeight = attention ? Math.min(2.0, focus?.y ?? 1.6) : 1.04 - .34 * (1 - smooth(3.2, 5.4, dist)) * (1 - portraitMix);
    cam.look += (lookHeight - cam.look) * ease;
    const bridgeLift = .19 * (1 - smooth(5, 11, Math.hypot(player.x + 38, player.z - 25.5)));
    const pitch = bridgeLift + (active ? .23 : .19) + (5.4 - Math.min(5.4, dist)) * .045;
    const ty = player.y + 1.2;
    let cx = player.x - fx * dist * Math.cos(pitch);
    let cz = player.z - fz * dist * Math.cos(pitch);
    const e = edge(cx, cz);
    if (e > 1.25) {
      cx = EDGE.x + ((cx - EDGE.x) * 1.25) / e;
      cz = EDGE.z + ((cz - EDGE.z) * 1.25) / e;
    }
    const cy = Math.max(ty + dist * Math.sin(pitch) * (1 - portraitMix) - .18 * portraitMix, height(cx, cz) + 1.2 - .2 * portraitMix);
    camera.position.set(cx, cy, cz);
    // Give the action a little room beside Tsuki; a manual camera orbit takes precedence.
    const side = focus && attention
      ? clamp((active.x + active.nz * focus.x + active.nx * focus.z - player.x) * -fz
        + (active.z - active.nx * focus.x + active.nz * focus.z - player.z) * fx, -3, 3) * .32 : 0;
    cam.offset = (cam.offset || 0) + (side - (cam.offset || 0)) * ease;
    camera.lookAt(player.x + fx * 2 - fz * cam.offset, player.y + cam.look + .92 * portraitMix, player.z + fz * 2 + fx * cam.offset);
    // Widen the lens as a dialogue fills the screen. Leave more space around the
    // entrance gate than a courtyard exhibit, and keep Tsuki's paws above the text.
    const panelTop = talk.offsetTop;
    const dialogOpen = !talk.hidden && run?.state !== 'playing';
    const baseField = portrait ? 62 : 50;
    const extraRoom = talk.classList.contains('welcome') ? .04 : .25;
    const room = dialogOpen ? clamp(panelTop / cssH + extraRoom, portrait ? .72 : .58, 1) : 1;
    const walkingField = 2 * Math.atan(Math.tan(baseField * Math.PI / 360) / room) * 180 / Math.PI;
    // Fit the gate above her ears even when a short landscape viewport
    // gives the dialogue half the stage. Width constrains the sign on phones.
    const greetingRoom = dialogOpen ? Math.min(1, panelTop / cssH + .04) : 1;
    const greetingField = 2 * Math.atan(Math.max(.548 / greetingRoom, .313 / camera.aspect)) * 180 / Math.PI;
    const field = T.MathUtils.lerp(walkingField, greetingField, portraitMix);
    if (Math.abs(field - camera.fov) > .01) {
      camera.fov += (field - camera.fov) * ease;
      camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld();
    v.set(player.x, player.y, player.z).project(camera);
    const footY = (.5 - v.y*.5)*cssH + (camera.view?.enabled ? camera.view.offsetY : 0);
    const pawRoom = T.MathUtils.lerp(28, Math.min(28, cssH * .034) + cssH * .042, portraitMix);
    const want = dialogOpen ? Math.max(0, footY - panelTop + pawRoom) : 0;
    cam.lift += (want - cam.lift) * ease;
    camera.setViewOffset(cssW, cssH, 0, cam.lift, cssW, cssH);
    camera.updateMatrixWorld();
    revealPlayer();
    bridge.reveal(camera.position, player);
  }
  function placeButtons() {
    for (const mark of marks) {
      const style = mark.button.style;
      v.set(mark.x, mark.group.position.y + mark.tall / 2, mark.z);
      const centre = v.clone();
      v.applyMatrix4(camera.matrixWorldInverse);
      if (v.z > -1 || v.z < -scene.fog.far) {
        style.left = '-9999px';
        continue;
      }
      // The foreground roof must receive the click when projected buttons
      // overlap. The world overlay has its own stacking context below the HUD.
      style.zIndex = String(Math.round((scene.fog.far + v.z) * 100));
      const span = (cssH / (2 * Math.tan((camera.fov * Math.PI) / 360))) / -v.z;
      centre.project(camera);
      const h = mark.tall * span;
      style.left = (centre.x * 0.5 + 0.5) * cssW + 'px';
      style.top = (-centre.y * 0.5 + 0.5) * cssH - h / 2 + 'px';
      style.width = 5.6 * span + 'px';
      style.height = h + 'px';
    }
    if (!hasPlayed && touchControls.matches && active?.exhibit.toy) {
      const spot = local(active, active.exhibit.egg);
      v.set(spot.x, height(spot.x, spot.z) + 0.04, spot.z).project(camera);
      markerCue.hidden = v.z < -1 || v.z > 1 || Math.abs(v.x) > 1 || Math.abs(v.y) > 1;
      if (!markerCue.hidden) {
        markerCue.style.left = (v.x + 1) * cssW / 2 + 'px';
        markerCue.style.top = (1 - v.y) * cssH / 2 + 'px';
      }
    } else if (!markerCue.hidden) {
      markerCue.hidden = true;
    }
  }
  let frames = 0;
  let airTime = 0;
  function lightAt(x, z) {
    const texel = 54 / shadowPixels;
    const shadowX = Math.round(x / texel) * texel, shadowZ = Math.round(z / texel) * texel;
    const groundY = height(shadowX, shadowZ);
    sun.position.set(shadowX - 40, groundY + 43, shadowZ - 10);
    sun.target.position.set(shadowX, groundY, shadowZ);
  }
  function draw(dt) {
    contactShadow.visible = !mail.open;
    for (const {pad} of paws) pad.visible = !mail.open;
    if (mail.open) {
      mail.fly(dt, cssW, cssH);
      lightAt(balloon.position.x, balloon.position.z);
      airTime += dt;
      if (!reducedMotion) for (const tick of ticks) tick(clock + airTime, dt);
      renderer.render(scene, camera);
      return;
    }
    mail.drift(clock);
    walkFeedback.update(dt);
    for (const mark of marks) {
      const distance = Math.hypot(mark.x - player.x, mark.z - player.z);
      mark.group.visible = distance < scene.fog.far + 17;
      if (!reducedMotion && distance < 72) mark.exhibit.tick(clock, dt);
    }
    lightAt(player.x, player.z);
    if (!reducedMotion || !frames) for (const tick of ticks) tick(clock + airTime, dt);
    if (run?.state === 'playing') run.toy.pose?.(dt);
    swimDucks(dt);
    pose(dt);
    frameCamera(dt);
    placeButtons();
    updateWalkHover();
    frames++;
    renderer.render(scene, camera);
  }
  function resize() {
    const size = stage.getBoundingClientRect();
    if (!size.width || !size.height) return;
    cssW = size.width;
    cssH = size.height;
    // Cap the drawing buffer on dense/large displays; all input stays in CSS pixels.
    displayDensity = window.devicePixelRatio;
    const density = Math.min(displayDensity || 1, 2, Math.sqrt(4200000 / (cssW * cssH)));
    renderer.setDrawingBufferSize(cssW, cssH, density);
    camera.aspect = cssW / cssH;
    camera.fov = camera.aspect < 1 ? 62 : 50;
    camera.updateProjectionMatrix();
    draw(0);
  }
  function frame(now) {
    // The first frame's timestamp can precede the performance.now() taken in begin().
    const dt = clamp((now - last) / 1000 || 0, 0, 0.05);
    last = now;
    if (guide.open) {
      frameId = requestAnimationFrame(frame);
      return;
    }
    if (!mail.open) {
      clock += dt;
      update(dt);
    }
    // Chrome can update the device scale without delivering a media query event.
    if (displayDensity !== window.devicePixelRatio) resize();
    else draw(dt);
    state.fps = state.fps ? state.fps * 0.95 + (1 / Math.max(dt, 0.001)) * 0.05 : 60;
    frameId = requestAnimationFrame(frame);
  }
  function begin() {
    if (frameId !== null || document.hidden) return;
    last = performance.now();
    frameId = requestAnimationFrame(frame);
  }

  // ---------- input ----------

  const MOVE_KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'a', 'd', 'w', 's', 'Shift', 'c'];
  window.addEventListener('keydown', (event) => {
    if (guide.open || mail.open || event.metaKey || event.ctrlKey || event.altKey) return;
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    const onControl = event.target.closest && event.target.closest('a, button, summary');
    if (MOVE_KEYS.includes(key)) {
      if (!event.repeat && key !== 'Shift' && key !== 'c') glance = null;
      keys.add(key);
      if (key.startsWith('Arrow')) event.preventDefault();
    } else if (key === ' ' && !onControl) {
      wantsToNoseBall = false;
      if (target?.ballChase || target?.ballApproach) target = null;
      if (player.grounded) {
        player.grounded = false;
        player.vy = 8.6;
      }
      event.preventDefault();
    } else if ((key === 'q' || key === 'e') && !onControl) {
      cam.yaw += key === 'q' ? -0.5 : 0.5;
      cam.face = null;
      cam.hold = 2;
    } else if (key === 'b') {
      if (!event.repeat) bark();
    } else if (key === 'x' && run?.state === 'playing') {
      skipToy();
    } else if (key === 'Enter' && active && !onControl) {
      focusProjectLink();
      event.preventDefault();
    } else if (key === 'Escape' && document.activeElement) {
      if (talk.classList.contains('welcome') && active) showTalk(active);
      else if (!active && !talk.hidden) hideTalk();
      document.activeElement.blur();
    }
  });
  window.addEventListener('keyup', (event) => keys.delete(event.key.length === 1 ? event.key.toLowerCase() : event.key));
  window.addEventListener('blur', () => keys.clear());

  const ray = new T.Raycaster();
  const worldSurface = '#scene, .mark, #marker-cue';
  let press = null;
  let mouse = null;
  let suppressClick = false;

  function aimRay(x, y) {
    const size = canvas.getBoundingClientRect();
    ray.setFromCamera({x: (x - size.left) / size.width * 2 - 1, y: 1 - (y - size.top) / size.height * 2}, camera);
  }
  function walkPoint() {
    const point = pickTerrain(ray);
    if (!point) return null;
    const destination = walkingPath.destinationFor(point);
    if (!destination || destination === point) return destination;
    return point.set(destination.x, height(destination.x, destination.z), destination.z);
  }
  function aimsAtBall() {
    return canThrowBall() && Math.hypot(player.x - ball.position.x, player.z - ball.position.z) < 6 &&
      ray.ray.distanceToPoint(ball.position) < .38;
  }
  function updateWalkHover() {
    if (!mouse && !canvas.classList.contains('can-select')) return;
    let point = null;
    let overBall = false;
    // Camera motion can bring a roof, a control or a different patch of ground under a stationary mouse.
    if (mouse && !press?.orbit && document.elementFromPoint(mouse.x, mouse.y) === canvas) {
      aimRay(mouse.x, mouse.y);
      overBall = !press?.dragged && aimsAtBall();
      if (!overBall) point = walkPoint();
    }
    walkFeedback.hover(point);
    canvas.classList.toggle('can-select', overBall || !!point);
  }
  function endPress() {
    press = null;
    stage.classList.remove('orbiting');
  }
  stage.addEventListener('contextmenu', event => {
    if (event.target.closest(worldSurface) && (event.button === 2 || event.ctrlKey)) event.preventDefault();
  });
  stage.addEventListener('pointerdown', event => {
    if (!event.isPrimary || press) return;
    // Control-drag also works with a single-button Mac trackpad.
    const orbit = event.pointerType === 'mouse' && (event.button === 2 || (event.button === 0 && event.ctrlKey));
    const surface = event.target.closest(worldSurface);
    if (!surface || (!orbit && event.button !== 0)) return;
    // Let a normal scene click clear focus. Landmark focus would start the keyboard route.
    if (surface !== canvas || orbit) event.preventDefault();
    suppressClick = false;
    mouse = event.pointerType === 'mouse' ? {x: event.clientX, y: event.clientY} : null;
    press = {surface, id: event.pointerId, orbit, x: event.clientX, y: event.clientY, lastX: event.clientX, dragged: false};
    if (orbit) stage.classList.add('orbiting');
    updateWalkHover();
    surface.setPointerCapture(event.pointerId);
  });
  stage.addEventListener('pointermove', event => {
    if (!event.isPrimary) return;
    mouse = event.pointerType === 'mouse' ? {x: event.clientX, y: event.clientY} : null;
    if (press?.id !== event.pointerId) return;
    if (Math.hypot(event.clientX - press.x, event.clientY - press.y) > 10) press.dragged = true;
    if (press.dragged && (press.orbit || event.pointerType !== 'mouse')) {
      cam.yaw -= (event.clientX - press.lastX) * .006;
      cam.face = null;
      cam.hold = 2.5;
    }
    press.lastX = event.clientX;
  });
  stage.addEventListener('pointerup', event => {
    if (press?.id !== event.pointerId) return;
    const isMouse = event.pointerType === 'mouse';
    const {dragged, orbit, surface} = press;
    suppressClick = dragged || orbit;
    endPress();
    if (orbit || (dragged && !isMouse) || (surface !== canvas && !dragged)) return;
    if (isMouse && document.elementFromPoint(event.clientX, event.clientY) !== canvas) return;
    aimRay(event.clientX, event.clientY);
    if (!dragged && aimsAtBall() && tossBall()) return;
    const point = isMouse ? walkPoint() : pickTerrain(ray);
    if (point && edge(point.x, point.z) < 1) {
      setTarget(point.x, point.z);
      focusOnArrive = null;
      if (isMouse && target) walkFeedback.confirm(point);
    }
  });
  stage.addEventListener('pointerleave', () => { mouse = null; });
  function cancelPress(event) {
    if (press?.id !== event.pointerId) return;
    mouse = null;
    endPress();
  }
  stage.addEventListener('pointercancel', cancelPress);
  stage.addEventListener('lostpointercapture', cancelPress);
  window.addEventListener('blur', () => { mouse = null; endPress(); });

  // #<project id> starts in front of that building.
  function route() {
    const from = marks.find((mark) => '#' + mark.id === location.hash);
    const mill = location.hash === '#mill-bridge';
    if (guide.open) guide.close();
    mail.close();
    greeting = !from && !mill;
    glance = null;
    Object.assign(player, startPose);
    if (mill) Object.assign(player, {x:-29, z:25.5, heading:-2.07});
    else if (from) Object.assign(player, {x: from.sx, z: from.sz, y: height(from.sx, from.sz), heading: from.yaw});
    else {
      moved = false;
      stage.classList.remove('has-moved');
    }
    actor?.reset();
    cam.hold = 0;
    cam.offset = 0;
    toast = null;
    find.hidden = true;
    setActive(from || null, true);
    if (greeting) showTalk(null);
    if (mill) {
      hideTalk();
      stage.classList.add('has-moved');
    }
    cam.yaw = mill ? player.heading : from?.yaw ?? entrance.heading;
    cam.face = null;
    focusOnArrive = null;
    target = null;
    resize();
  }
  updateHud();
  function watchDensity() {
    matchMedia(`(resolution: ${devicePixelRatio}dppx)`).addEventListener('change', () => {
      resize();
      watchDensity();
    }, {once: true});
  }
  watchDensity();
  window.addEventListener('resize', resize);
  window.addEventListener('hashchange', route);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (mic) restartWithoutMic();
      cancelAnimationFrame(frameId);
      frameId = null;
    } else begin();
  });
  route(); // resize() draws the first frame.
  $('#loading').hidden = true;
  $('#guide-open').hidden = $('#mail-open').hidden = $('.controls').hidden = $('.hud-found').hidden = $('.bark-fab').hidden = false;
  begin();
  window.__play = state; // for driving the page from tests
}).catch(error => {
  console.error("Could not draw Tsuki's town", error);
  for (const selector of ['#loading', '.controls', '.hud-found', '#scene']) {
    document.querySelector(selector).hidden = true;
  }
  document.querySelector('#nogl p').textContent = "Something went wrong while loading the town.";
  document.querySelector('#nogl').hidden = false;
});
