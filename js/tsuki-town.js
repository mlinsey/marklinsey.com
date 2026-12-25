// The places in TsukiLand. Each builder gets a group whose origin
// is the front step: +z comes out toward the street, +x is to a visitor's right.
// The middle of the yard (|x| < 1.1) stays clear so Tsuki can walk up.
window.Town = (() => {
  'use strict';
  const K = window.Kit;
  const { T, anim, mat, glow, glass, dark, light, skin, art, text, add, B, C, S, N, PL, R, G, prism, still, block, roof, hip, win, door, awning, chimney, plaque, easel, crate, barrel, planter, bush, lamp, bench, books, flag, hangSign, pennants, rect, disc, line } = K;
  const WOOD = '#997351';
  const DWOOD = '#6f4a32';
  const INK = '#2a2440';
  const GOLD = '#dabb77';
  const RED = '#bd6551';
  const BLUE = '#527d92';
  const tilt = (m, x = 0, y = 0, z = 0) => { m.rotation.set(x, y, z); return m; };
  const reducedMotion = Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const atmFallback = {
    uTime: { value: 0 },
    uSunDir: { value: new T.Vector3(-40, 43, -10).normalize() },
    uShadowTint: { value: new T.Color(0.76, 0.85, 1.06) },
    uSunTint: { value: new T.Color(1.06, 1.02, 0.93) },
    uHazeTint: { value: new T.Color(0.97, 0.91, 0.78) },
    uSkyTint: { value: new T.Color(1.0, 1.0, 1.0) },
    uDusk: { value: 0.0 },
    uHaloBoost: { value: 1.0 },
  };
  const getAtm = () => {
    const a = K.atmosphere || {};
    return {
      uTime: a.uTime || atmFallback.uTime,
      uSunDir: a.uSunDir || atmFallback.uSunDir,
      uShadowTint: a.uShadowTint || atmFallback.uShadowTint,
      uSunTint: a.uSunTint || atmFallback.uSunTint,
      uHazeTint: a.uHazeTint || atmFallback.uHazeTint,
      uSkyTint: a.uSkyTint || atmFallback.uSkyTint,
      uDusk: a.uDusk || atmFallback.uDusk,
      uHaloBoost: a.uHaloBoost || atmFallback.uHaloBoost,
    };
  };

  // Shared curling chimney smoke: one InstancedMesh (1 draw call) across up to 4 chimneys.
  const PUFFS_PER_CHIMNEY = 12;
  const MAX_CHIMNEYS = 4;
  const MAX_PUFFS = PUFFS_PER_CHIMNEY * MAX_CHIMNEYS;
  const chimneys = [];
  let smokeMesh = null;
  let smokeAlphaAttr = null;
  let smokeAnimHooked = false;
  let lastSmokeT = -Infinity;
  const smokeDummy = new T.Object3D();
  const smokeWorld = new T.Vector3();

  function ensureSmokeMesh(node) {
    if (smokeMesh) return;
    let root = node;
    while (root.parent) root = root.parent;
    const atm = getAtm();
    const geo = new T.IcosahedronGeometry(0.46, 1);
    const alphas = new Float32Array(MAX_PUFFS);
    smokeAlphaAttr = new T.InstancedBufferAttribute(alphas, 1);
    geo.setAttribute('aAlpha', smokeAlphaAttr);
    const smokeMat = new T.ShaderMaterial({
      uniforms: {
        uSunDir: atm.uSunDir,
        uShadowTint: atm.uShadowTint,
        uHazeTint: atm.uHazeTint,
        uSkyTint: atm.uSkyTint,
        uDusk: atm.uDusk,
      },
      vertexShader: `
        attribute float aAlpha;
        varying float vAlpha;
        varying vec3 vNormalW;
        varying vec3 vViewDir;
        void main() {
          vAlpha = aAlpha;
          vec4 localPos = vec4(position, 1.0);
          vec3 localNorm = normal;
          #ifdef USE_INSTANCING
            localPos = instanceMatrix * localPos;
            localNorm = mat3(instanceMatrix) * localNorm;
          #endif
          vec4 worldPos = modelMatrix * localPos;
          vNormalW = normalize((modelMatrix * vec4(localNorm, 0.0)).xyz);
          vViewDir = normalize(cameraPosition - worldPos.xyz);
          gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
      `,
      fragmentShader: `
        uniform vec3 uSunDir;
        uniform vec3 uShadowTint;
        uniform vec3 uHazeTint;
        uniform vec3 uSkyTint;
        uniform float uDusk;
        varying float vAlpha;
        varying vec3 vNormalW;
        varying vec3 vViewDir;
        void main() {
          if (vAlpha <= 0.004) discard;
          vec3 n = normalize(vNormalW);
          vec3 v = normalize(vViewDir);
          float ndv = clamp(abs(dot(n, v)), 0.0, 1.0);
          float edgeSoft = smoothstep(0.05, 0.64, ndv);
          float sunLit = smoothstep(-0.30, 0.58, dot(n, normalize(uSunDir)) * 0.60 + n.y * 0.52);
          vec3 dayWarm = mix(vec3(0.98, 0.94, 0.87), uHazeTint * 1.02, 0.52);
          vec3 dayShade = mix(vec3(0.68, 0.72, 0.80), uShadowTint * 0.82, 0.45);
          vec3 duskLit = mix(vec3(0.74, 0.71, 0.84), uSkyTint * 0.82, 0.35);
          vec3 duskShade = vec3(0.42, 0.43, 0.58);
          vec3 litCol = mix(dayWarm, duskLit, uDusk);
          vec3 shadeCol = mix(dayShade, duskShade, uDusk);
          vec3 col = mix(shadeCol, litCol, sunLit);
          float alpha = vAlpha * edgeSoft * mix(0.80, 0.58, uDusk);
          gl_FragColor = vec4(col, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      side: T.FrontSide,
    });
    smokeMesh = new T.InstancedMesh(geo, smokeMat, MAX_PUFFS);
    smokeMesh.name = 'ChimneySmoke';
    smokeMesh.count = 0;
    smokeMesh.frustumCulled = false;
    smokeMesh.castShadow = false;
    smokeMesh.receiveShadow = false;
    smokeMesh.renderOrder = 1;
    smokeMesh.raycast = () => {};
    root.add(smokeMesh);
    if (!smokeAnimHooked) {
      smokeAnimHooked = true;
      anim((t) => updateSmoke(t));
    }
  }

  function updateSmoke(t = 0) {
    if (!smokeMesh || !chimneys.length) return;
    if (t === lastSmokeT) return;
    lastSmokeT = t;
    const speed = reducedMotion ? 0.045 : 0.17;
    const swayRate = reducedMotion ? 0.25 : 1.0;
    const alphas = smokeAlphaAttr.array;
    let idx = 0;
    for (let c = 0; c < chimneys.length; c++) {
      const ch = chimneys[c];
      for (let i = 0; i < PUFFS_PER_CHIMNEY; i++) {
        if (idx >= MAX_PUFFS) break;
        const raw = t * speed + i / PUFFS_PER_CHIMNEY + ch.phase;
        const age = raw - Math.floor(raw);
        const drift = age * 0.72 + age * age * 2.15;
        const curlX = Math.sin(age * 6.4 - t * 1.12 * swayRate + ch.phase * 5.3) * (0.14 + age * 0.42);
        const curlZ = Math.cos(age * 5.1 - t * 0.92 * swayRate + ch.phase * 3.7) * (0.12 + age * 0.36) - age * 0.62;
        smokeDummy.position.set(
          ch.x + drift + curlX,
          ch.y + 0.10 + age * 4.45,
          ch.z + curlZ,
        );
        const baseScale = 0.42 + Math.pow(age, 0.72) * 1.68;
        smokeDummy.scale.set(
          baseScale * (1.0 + 0.14 * Math.sin(age * 8.0 + i)),
          baseScale * (0.85 + 0.10 * Math.cos(age * 7.0 + i)),
          baseScale * (1.0 - 0.10 * Math.sin(age * 6.0 + i)),
        );
        smokeDummy.rotation.set(
          age * 1.3 + i * 0.7,
          age * 1.8 + ch.phase * 4.0,
          age * 0.85 + i * 0.4,
        );
        smokeDummy.updateMatrix();
        smokeMesh.setMatrixAt(idx, smokeDummy.matrix);
        const fadeIn = Math.min(1, age * 8.5);
        const fadeOut = Math.pow(Math.max(0, 1 - age), 1.35);
        alphas[idx] = fadeIn * fadeOut;
        idx++;
      }
    }
    smokeMesh.count = idx;
    smokeMesh.instanceMatrix.needsUpdate = true;
    smokeAlphaAttr.needsUpdate = true;
  }

  function addChimneySmoke(parentGroup, lx, ly, lz) {
    if (chimneys.length >= MAX_CHIMNEYS) return;
    ensureSmokeMesh(parentGroup);
    parentGroup.updateWorldMatrix(true, false);
    smokeWorld.set(lx, ly, lz).applyMatrix4(parentGroup.matrixWorld);
    chimneys.push({
      x: smokeWorld.x,
      y: smokeWorld.y,
      z: smokeWorld.z,
      phase: (chimneys.length * 0.27 + Math.abs(smokeWorld.x) * 0.07) % 1,
    });
    lastSmokeT = -Infinity;
    updateSmoke(0);
  }
  const paper = art(12, 16, (g) => {
    rect(g, '#fffaf0', 0, 0, 12, 16);
    rect(g, INK, 1, 1, 10, 3);
    for (let i = 0; i < 5; i++) rect(g, '#9a8f86', 1, 6 + i * 2, 10 - (i % 3) * 2, 1);
  });

  const BUILD = {
    // The Gazette: the town paper.
    blog(lot, mark) {
      const g = G(lot);
      block(g, 5, 3.1, 4.2, 'plaster', '#f6ecd2', '#8a5a3a');
      roof(g, 5, 4.2, 1.9, '#2f8f8a', 3.1);
      chimney(g, 1.6, 4.5, -2.6, false);
      addChimneySmoke(g, 1.6, 5.22, -2.6);
      door(g, -1.3, '#2f8f8a');
      win(g, 0.9, 1.5, 0.04, 0, 1.5);
      win(g, -1.3, 2.55, 0.04, 0, 0.6);
      plaque(g, mark, 1.5, 0.9, 3.75, 0.5).rotation.x = 0.5;
      hangSign(g, -2.1, 2.2, 0, (c) => { line(c, INK, 4, 11, 11, 3, 2); rect(c, '#fffaf0', 10, 2, 3, 3); });
      // Newspaper rack, with today's edition.
      const rack = G(g, 2.4, 0, 1.2, -0.5);
      B(rack, DWOOD, 1.1, 1.4, 0.12, 0, 0.7, -0.2);
      for (let i = 0; i < 3; i++) tilt(PL(rack, paper, 0.5, 0.66, -0.28 + i * 0.28, 0.5 + i * 0.3, -0.1 + i * 0.01), -0.2);
      B(rack, DWOOD, 1.1, 0.08, 0.4, 0, 0.1, 0);
      // Bundles waiting for the delivery round.
      for (let i = 0; i < 3; i++) {
        B(g, '#fffaf0', 0.6, 0.22, 0.44, -2.5, 0.11 + i * 0.23, 1.5, i * 0.2);
        B(g, RED, 0.62, 0.23, 0.06, -2.5, 0.11 + i * 0.23, 1.5, i * 0.2);
      }
      // A typewriter that never stops.
      B(g, WOOD, 0.9, 0.08, 0.6, 2.3, 0.7, 2.4);
      for (const [x, z] of [[-0.35, -0.22], [0.35, -0.22], [-0.35, 0.22], [0.35, 0.22]]) B(g, DWOOD, 0.08, 0.7, 0.08, 2.3 + x, 0.35, 2.4 + z);
      B(g, INK, 0.6, 0.2, 0.4, 2.3, 0.84, 2.4);
      const carriage = B(g, '#5a5a6a', 0.7, 0.08, 0.1, 2.3, 0.98, 2.26);
      carriage.name = 'TypewriterCarriage';
      const sheet = PL(g, paper, 0.36, 0.5, 2.3, 1.2, 2.24);
      anim((t) => {
        const k = (t * 0.5) % 1;
        carriage.position.x = 2.42 - k * 0.24;
        sheet.position.y = 1.14 + ((t * 0.05) % 1) * 0.16;
      });
      // Loose pages on the breeze.
      const pages = [0, 1, 2].map(() => PL(g, paper, 0.3, 0.4, 0, 0, 0));
      anim((t) => pages.forEach((p, i) => {
        const k = (t * 0.12 + i / 3) % 1;
        p.position.set(-2.4 + k * 5 + Math.sin(k * 9 + i) * 0.5, 1 + k * 4 + Math.sin(k * 14) * 0.3, 1.5 - k * 3);
        p.rotation.set(t * 2 + i, t * 1.3, i);
        p.scale.setScalar(Math.min(1, (1 - k) * 4, k * 6));
      }));
      // A postbox with a flag that pops up.
      B(g, DWOOD, 0.1, 1.0, 0.1, -1.9, 0.5, 2.7);
      B(g, RED, 0.36, 0.3, 0.5, -1.9, 1.1, 2.7);
      const post = G(g, -1.7, 1.1, 2.7);
      B(post, GOLD, 0.04, 0.34, 0.1, 0, 0.17, 0);
      anim((t) => { post.rotation.x = Math.max(0, Math.sin(t * 0.8)) * -1.4; });
      planter(g, 0.9, 0.35, 1.5);
      K.batchScenery(g);
      return 4.6;
    },

    // Lantern Reader: a reading room under a lighthouse lamp.
    'lantern-reader'(g, mark, blockScenery) {
      block(g, 4.2, 2.9, 4, 'stone', '#d9d2c2', '#a59c8a', -0.6);
      hip(g, 4.2, 4, 1.5, '#48556d', 2.9, -0.6);
      chimney(g, 0.85, 3.85, -2.9, false);
      addChimneySmoke(g, 0.85, 4.57, -2.9);
      door(g, -0.6, '#48556d');
      win(g, -2.0, 1.5, 0.04, 0, 1, '#fff6dc', true);
      plaque(g, mark, 1.5, -0.6, 2.75, 0.3);
      // Set the detached lantern on the street corner, above the hedges across the valley.
      const tower = G(g, -7.2 * mark.nx, 0, 9.2);
      tower.scale.set(1.35, 1.6, 1.35);
      blockScenery(tower.position.x, tower.position.z, 1.55, true);
      window.TownModels.place(tower, 'ReaderBeacon');
      const beam = G(tower, 0, 5.95, 0);
      const beaconHalo = K.lanternHalo(2.8, '#ffebb0', 0.7);
      beaconHalo.position.set(0, 5.95, 0);
      tower.add(beaconHalo);
      const ray = add(beam, new T.ConeGeometry(1.1, 6, 10, 1, true), glass('#fff3b8', 0.22), 0, 0, 3.4);
      ray.rotation.x = -Math.PI / 2;
      ray.castShadow = false;
      const ray2 = ray.clone();
      ray2.position.z = -3.4;
      ray2.rotation.x = Math.PI / 2;
      beam.add(ray2);
      anim((t) => { beam.rotation.y = t * 0.6; });
      win(tower, 0, 2.6, 1.02, 0, 0.6, '#fff6dc', true);
      // The newsstand shows the same headline before and after a rewrite.
      const news = G(g, -2.43, 0, 1.68, .42);
      for (const x of [-.73, .73]) B(news, DWOOD, .13, 2.58, .14, x, 1.29, 0);
      B(news, '#315f55', 1.98, 1.94, .19, 0, 1.56, 0);
      B(news, GOLD, 2.13, .14, .29, 0, 2.54, 0);
      PL(news, art(176, 172, c => {
        rect(c, '#fff1ce', 0, 0, 176, 172);
        text(c, 'GUESS WHAT?!', 88, 22, '#934239', 21);
        line(c, RED, 11, 29, 164, 12, 4);
        text(c, 'One biscuit.', 88, 59, '#23483f', 22);
        for (let i = 0; i < 7; i++) rect(c, '#9e856c', 12, 86+i*11, i%2 ? 58 : 68, 4);
      }, false), 1.79, 1.74, 0, 1.56, .11);
      const biscuit = G(news, .45, 1.17, .19);
      biscuit.rotation.z = .55;
      B(biscuit, GOLD, .58, .19, .13, 0, 0, 0);
      for (const x of [-.27, .27]) for (const y of [-.088, .088]) S(biscuit, GOLD, .128, x, y, 0);
      K.batchScenery(news);
      // A string of little lanterns across the front.
      const lights = [0, 1, 2, 3, 4].map((i) => {
        const x = -2.6 + i * 1.0;
        const y = 2.75 - Math.sin((i / 4) * Math.PI) * 0.35;
        B(g, INK, 0.02, 0.2, 0.02, x, y + 0.2, 0.25);
        const l = add(g, new T.BoxGeometry(0.2, 0.26, 0.2), new T.MeshBasicMaterial({ color: '#ffe08a' }), x, y, 0.25);
        l.castShadow = false;
        const lh = K.lanternHalo(0.74, '#ffe394', i * 1.3);
        lh.position.set(x, y, 0.25);
        lh.raycast = () => {};
        g.add(lh);
        return l;
      });
      anim((t) => lights.forEach((l, i) => {
        l.rotation.z = Math.sin(t * 2 + i) * 0.2;
        l.material.color.setHSL(0.12, 1, 0.68 + Math.sin(t * 7 + i * 2.4) * 0.06);
      }));
      // Somewhere to read, and something to read.
      bench(g, 2.3, 1.7, -0.5);
      tilt(PL(g, paper, 0.34, 0.44, 2.15, 0.58, 1.75), -1.3, 0, 0.5);
      tilt(PL(g, paper, 0.34, 0.44, 2.5, 0.58, 1.6), -1.3, 0, 0.4);
      for (let i = 0; i < 4; i++) B(g, '#fffaf0', 0.5, 0.1, 0.36, -1.6, 0.05 + i * 0.1, 2.6, i * 0.3);
      lamp(g, 3.0, 2.9, 2.2);
      if (blockScenery) blockScenery(3.0, 2.9, 0.28);
      bush(g, -2.9, 0.5, 0.5);
      K.batchScenery(g, K.vertexPaint, false);
      return 7.2;
    },

    // Lantern Podcasts: a radio hut that is always on air.
    'lantern-podcasts'(g, mark, blockScenery) {
      // The whole studio is a cathedral radio, big enough to walk into.
      const walnut = '#8a4631', cherry = ['#a9583a', '#b8643f', '#9c4e36', '#b05e3d'], honey = '#e3a650', cloth = '#6d4a8c', cream = '#ffe6b4';
      const W = 2.45, WALL = 2.5, RISE = 3.35, DEEP = 3.9;
      // Half the arch, from the eaves to the crown.
      const arch = (t, r = 0) => [Math.cos(t * Math.PI / 2) ** .82 * (W + r), WALL + Math.sin(t * Math.PI / 2) ** .92 * (RISE + r)];
      const outline = (r, foot = 0) => {
        const s = new T.Shape(); s.moveTo(-W - r, foot);
        for (let i = 0; i <= 18; i++) { const [x, y] = arch(i / 18, r); s.lineTo(-x, y); }
        for (let i = 17; i >= 0; i--) { const [x, y] = arch(i / 18, r); s.lineTo(x, y); }
        s.lineTo(W + r, foot); s.closePath(); return s;
      };
      const solid = (shape, depth, paint, z) => add(g, new T.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 20 }), mat(paint), 0, 0, z);
      solid(outline(0), DEEP, '#c07a4c', -DEEP);
      // Rounded staves wrap over the top like the tiles on the mill.
      let turn = 0;
      for (const side of [-1, 1]) {
        for (let i = 0; i < 6; i++) B(g, cherry[turn++ % 4], .16, WALL / 6 - .03, DEEP - .1, side * (W + .06), (i + .5) * WALL / 6, -DEEP / 2);
        for (let i = 0; i < 13; i++) {
          const [x0, y0] = arch(i / 13, .02), [x1, y1] = arch((i + 1) / 13, .02);
          B(g, cherry[turn++ % 4], .19, Math.hypot(x1 - x0, y1 - y0) + .05, DEEP - .05, side * (x0 + x1) / 2, (y0 + y1) / 2, -DEEP / 2).rotation.z = side * Math.atan2(x0 - x1, y1 - y0);
        }
      }
      // Heavy mouldings front and back, with a honey bead inside.
      const ring = (outer, inner, foot) => { const s = outline(outer); s.holes.push(new T.Path(outline(inner, foot).getPoints())); return s; };
      for (const z of [-.02, -DEEP - .2]) solid(ring(.24, -.2, .01), .28, walnut, z);
      solid(ring(-.2, -.31, .02), .2, honey, 0);
      // A stone foot and a step.
      for (let i = 0; i < 9; i++) B(g, ['#cdbd9c', '#bdab8a', '#d9c9a8'][i % 3], .6, .34, .3, -2.4 + i * .6, .17, .19);
      B(g, '#b8a685', 5.5, .3, DEEP, 0, .15, -DEEP / 2 - .05);
      // The speaker: plum cloth behind a honey sunburst.
      const grille = new T.Shape(); grille.moveTo(-1.62, 3.12);
      for (let i = 0; i <= 24; i++) { const a = Math.PI * (1 - i / 24); grille.lineTo(Math.cos(a) * 1.62, 3.12 + Math.sin(a) ** .9 * 2.02); }
      grille.closePath();
      add(g, new T.ShapeGeometry(grille), glow(cloth), 0, 0, .03);
      for (let i = 1; i < 10; i++) {
        const a = Math.PI * i / 10, len = Math.hypot(Math.cos(a) * 1.6, Math.sin(a) ** .9 * 2) - .62;
        const bar = B(g, i % 2 ? honey : walnut, i % 2 ? .1 : .13, len, .12, Math.cos(a) * (.62 + len / 2), 3.16 + Math.sin(a) * (.62 + len / 2) * 1.12, .12);
        bar.rotation.z = a - Math.PI / 2;
      }
      B(g, honey, 3.5, .14, .22, 0, 3.08, .1);
      K.bulbs(g, '#ffd98c', 9, .38, 3.07, .24);
      // The tuning dial glows at the heart of it, and the needle hunts for a station.
      const half = new T.Shape(); half.moveTo(-.7, 0); half.absarc(0, 0, .7, Math.PI, 0, true); half.closePath();
      add(g, new T.ExtrudeGeometry(half, { depth: .1, bevelEnabled: false, curveSegments: 20 }), mat(walnut), 0, 3.13, .1);
      const face = new T.Shape(); face.moveTo(-.57, 0); face.absarc(0, 0, .57, Math.PI, 0, true); face.closePath();
      add(g, new T.ShapeGeometry(face, 20), glow('#ffcf6e'), 0, 3.17, .215);
      for (let i = 1; i < 8; i++) { const a = Math.PI * i / 8; B(g, walnut, .025, .12, .02, Math.cos(a) * .47, 3.17 + Math.sin(a) * .47, .22).rotation.z = a - Math.PI / 2; }
      const needle = G(g, 0, 3.17, .24); B(needle, '#c23b2b', .04, .48, .02, 0, .24, 0);
      anim((t) => { needle.rotation.z = Math.sin(t * .5) * .8 + Math.sin(t * 1.7) * .14; });
      // An arched door between two tuning knobs.
      door(g, 0, '#2f7f78', .06, 1.12);
      B(g, honey, .16, 2.2, .18, -.72, 1.1, .1); B(g, honey, .16, 2.2, .18, .72, 1.1, .1);
      B(g, honey, 1.62, .17, .22, 0, 2.22, .1);
      for (const x of [-1.5, 1.5]) {
        C(g, walnut, .5, .54, .14, x, 1.35, .1, 20).rotation.x = Math.PI / 2;
        C(g, cream, .37, .42, .3, x, 1.35, .24, 12).rotation.x = Math.PI / 2;
        C(g, honey, .2, .22, .1, x, 1.35, .42, 16).rotation.x = Math.PI / 2;
        B(g, walnut, .06, .3, .05, x, 1.5, .47);
      }
      plaque(g, mark, .8, 2.0, 2.45, .3, 0);
      // Lit portholes down each side.
      for (const side of [-1, 1]) for (const z of [-1.1, -2.7]) win(g, side * (W + .16), 1.55, z, side * Math.PI / 2, 1.15, honey, true);
      // ON AIR, blinking.
      const onAir = art(120, 44, (c) => { rect(c, '#5a0f14', 0, 0, 120, 44); text(c, 'ON AIR', 60, 23, '#fff4e0', 30); }, false);
      const airSign = PL(g, onAir, 1.15, 0.42, 0, 2.62, 0.24);
      anim((t) => { airSign.material.color.setScalar(Math.sin(t * 3) > -0.3 ? 1.6 : 0.5); });
      // The mast, its blinking tip and the signal going out.
      const mast = still(G(g, 0, 5.75, -2.2));
      for (let i = 0; i < 4; i++) tilt(B(mast, '#c9c2d8', 0.07, 4.6, 0.07, Math.cos(i * 1.57 + 0.78) * 0.3, 2.3, Math.sin(i * 1.57 + 0.78) * 0.3), Math.sin(i * 1.57 + 0.78) * -0.12, 0, Math.cos(i * 1.57 + 0.78) * 0.12);
      for (let i = 0; i < 5; i++) B(mast, '#c9c2d8', 0.6 - i * 0.1, 0.05, 0.6 - i * 0.1, 0, 0.6 + i * 0.9, 0);
      const tip = add(mast, new T.IcosahedronGeometry(0.14, 1), new T.MeshBasicMaterial({ color: RED }), 0, 4.7, 0);
      const rings = [0, 1, 2].map(() => {
        const r = add(mast, new T.TorusGeometry(0.5, 0.035, 5, 20), glass(GOLD, 0.8), 0, 4.7, 0);
        r.castShadow = false;
        return r;
      });
      anim((t) => {
        tip.material.color.set(Math.sin(t * 4) > 0 ? '#ff4a3a' : '#5a1a1a');
        rings.forEach((r, i) => {
          const k = (t * 0.5 + i / 3) % 1;
          r.scale.setScalar(0.3 + k * 4);
          r.material.opacity = (1 - k) * 0.8;
          r.rotation.y = t * 0.3;
        });
      });
      // The broadcast runs for ten minutes. One light per story.
      const studio = G(g, 2.5, 0, 1.57, -.39);
      B(studio, DWOOD, 1.84, 1.07, .87, 0, .54, 0);
      B(studio, GOLD, 1.94, .09, .99, 0, 1.09, 0);
      PL(studio, art(120, 45, c => {
        rect(c, INK, 0, 0, 120, 45);
        text(c, '10:00', 60, 23, '#ffcf72', 36);
      }, false), 1.53, .57, 0, .65, .45);
      K.bulbs(studio, '#ffc060', 5, .29, .21, .46);
      C(studio, INK, .24, .38, .16, 0, 1.2, 0);
      C(studio, GOLD, .055, .06, .74, 0, 1.58, 0);
      S(studio, '#ecddc6', .4, 0, 2.17, 0, 1, 1.5, 1);
      for (let i = -2; i <= 2; i++) R(studio, INK, .405 - i*i*.013, .034, 0, 2.17 + i*.125, 0).rotation.x = Math.PI/2;
      for (const x of [-.45, .45]) B(studio, GOLD, .08, .69, .1, x, 1.9, 0);
      B(studio, GOLD, .95, .09, .1, 0, 1.55, 0);
      K.batchScenery(studio);
      B(g, DWOOD, 0.1, 1.1, 0.1, 2.3, 0.55, 2.7);
      R(g, INK, 0.2, 0.035, 2.3, 1.2, 2.7);
      S(g, RED, 0.1, 2.1, 1.12, 2.7);
      S(g, RED, 0.1, 2.5, 1.12, 2.7);
      barrel(g, -1.6, 2.8);
      if (blockScenery) {
        blockScenery(-1.6, 2.8, 0.45);
        blockScenery(2.3, 2.7, 0.30);
      }
      K.batchScenery(g, K.vertexPaint, false);
      return 7.2;
    },

    // ownthread: the tailor's.
    ownthread(lot, mark, blockScenery) {
      const g = G(lot);
      const oak = skin('plank', '#836548', '#614b39', 1, 2);
      block(g, 5, 3, 4.2, 'plaster', '#e5ccaa', '#ae9074');
      roof(g, 5, 4.2, 1.9, '#777b78', 3, 'z');
      const gable = new T.Shape();
      gable.moveTo(-2.67, 3.01); gable.lineTo(0, 4.82); gable.lineTo(2.67, 3.01); gable.closePath();
      add(g, new T.ShapeGeometry(gable), mat('#dbc29d'), 0, 0, .367);
      for (const side of [-1, 1]) {
        const x = side * 2.43;
        B(g, oak, .19, 3.08, .17, x, 1.54, .049);
        const rafter = B(g, oak, 3.39, .16, .22, side * 1.35, 3.93, .385);
        rafter.rotation.z = -side * .594;
        B(g, oak, .14, 1.03, .13, side * 1.35, 3.49, .374);
        for (let i = 0; i < 6; i++) B(g, oak, .38, .17, .13, side*2.52, 2.94, .1 - i*.77);
      }
      B(g, oak, 5.55, .19, .24, 0, 3.04, .37);
      B(g, oak, .17, 2.9, .17, .65, 1.48, .049);
      block(g, 5.04, .31, 4.23, 'stone', '#c4b398', '#917e67', 0, 0, .025);
      win(g, -.04, 3.75, .40, 0, .76, '#a7855b');
      planter(G(g, -.04, 3.17, .5), 0, 0, 1.05);
      door(g, 1.48, '#607e77', .09, 1.12);
      win(g, -.87, 1.55, .11, 0, 1.66, '#b69870');
      awning(g, 2.58, -.87, 2.74, .07, '#a85a4c', '#e5cfad');
      chimney(g, 1.36, 4.26, -3.27, false);
      addChimneySmoke(g, 1.36, 4.98, -3.27);
      plaque(g, mark, .54, 2.15, 2.20, .12, 0, '#a88b65');
      hangSign(g, 2.4, 2.63, 0, (c) => { line(c, '#e9e4d5', 4, 3, 11, 10, 2); line(c, '#e9e4d5', 11, 3, 4, 10, 2); disc(c, RED, 4, 11, 2); disc(c, RED, 11, 11, 2); });
      // Dress forms; one turns on its stand.
      const forms = [
        window.TownModels.place(g, 'LinenForm', -2.5, 0, 1.2),
        window.TownModels.place(g, 'OchreForm', -1.7, 0, 2.3),
      ];
      anim((t) => { forms[0].rotation.y = t * 0.5; forms[1].rotation.y = Math.sin(t * 0.6) * 0.5; });
      // Bolts of cloth.
      ['#b48cff', GOLD, '#7ee787', '#ff9bce'].forEach((c, i) => tilt(C(g, c, 0.14, 0.14, 1.0, -2.75 + (i % 2) * 0.3, 0.16 + Math.floor(i / 2) * 0.28, 2.9, 8), Math.PI / 2, 0, 0));
      if (blockScenery) blockScenery(-2.2, 2.5, 0.85);
      // Button stepping stones.
      [[-0.8, 2.6, RED], [0.75, 1.9, BLUE], [-0.7, 1.2, GOLD]].forEach(([x, z, c]) => C(g, c, 0.3, 0.3, 0.05, x, 0.03, z, 10));
      K.batchScenery(g);
      return 4.9;
    },

    // Espresso Map: a neighborhood espresso bar and city-by-city coffee directory.
    beanmap(lot, mark) {
      const g = G(lot);
      block(g, 5.0, 3.1, 4.2, 'brick', '#b86848', '#7c412c');
      roof(g, 5.0, 4.2, 1.7, '#3f524c', 3.1);
      chimney(g, -1.6, 4.3, -2.5, false);
      addChimneySmoke(g, -1.6, 5.02, -2.5);
      door(g, -1.35, '#3f524c', 0.04, 1.12);
      win(g, 0.95, 1.55, 0.05, 0, 1.65, '#ffe7b3', true);
      awning(g, 2.4, 0.95, 2.68, 0.08, '#9c4c36', '#f6e7c8');
      plaque(g, mark, 1.35, 0.95, 3.55, 0.16);
      hangSign(g, 2.35, 2.55, 0, (c) => {
        rect(c, '#fff6dc', 3, 5, 8, 6);
        rect(c, '#5c3422', 4, 6, 6, 2);
        rect(c, '#fff6dc', 11, 6, 2, 4);
        rect(c, GOLD, 2, 11, 10, 2);
      });
      // Bistro table with two steaming espresso cups on the sunny side.
      const table = still(G(g, 2.35, 0, 1.75));
      C(table, INK, 0.42, 0.48, 0.08, 0, 0.04, 0, 10);
      C(table, INK, 0.06, 0.08, 0.72, 0, 0.4, 0, 8);
      C(table, '#efe5cf', 0.62, 0.62, 0.07, 0, 0.78, 0, 16);
      const puffs = [];
      for (const [cx, cz] of [[-0.2, 0.1], [0.22, -0.08]]) {
        C(table, '#fffaf0', 0.11, 0.09, 0.14, cx, 0.89, cz, 10);
        C(table, '#4f2c1d', 0.09, 0.09, 0.02, cx, 0.95, cz, 10);
        for (let i = 0; i < 2; i++) {
          const s = S(table, glass('#fff8e8', 0.65), 0.06, cx, 1.05, cz);
          s.castShadow = false;
          puffs.push({ s, cx, cz, i });
        }
      }
      anim((t) => puffs.forEach(({ s, cx, cz, i }) => {
        const k = (t * 0.45 + i * 0.5 + cx) % 1;
        s.position.set(cx + Math.sin(k * 7 + i) * 0.06, 1.02 + k * 0.65, cz);
        s.scale.setScalar(0.55 + k * 0.9);
        s.material.opacity = (1 - k) * 0.6;
      }));
      // Two café chairs and burlap sacks of roasted beans.
      for (const [x, z, ry] of [[1.55, 2.15, 0.5], [3.15, 1.45, -2.5]]) {
        const ch = still(G(g, x, 0, z, ry));
        C(ch, WOOD, 0.24, 0.24, 0.05, 0, 0.45, 0, 10);
        for (const [lx, lz] of [[-0.14, -0.14], [0.14, -0.14], [-0.14, 0.14], [0.14, 0.14]]) B(ch, INK, 0.04, 0.45, 0.04, lx, 0.225, lz);
        B(ch, WOOD, 0.42, 0.4, 0.05, 0, 0.72, -0.2);
      }
      for (let i = 0; i < 3; i++) {
        S(g, i % 2 ? '#c49d6b' : '#b28858', 0.32, 2.65 - (i % 2) * 0.48, 0.26 + (i === 2 ? 0.38 : 0), 0.55 + (i === 1 ? 0.22 : 0), 1.15, 0.85, 0.9);
      }
      // A chalkboard A-frame with today's house espresso.
      const board = still(G(g, 1.45, 0, 2.85, -0.35));
      tilt(B(board, DWOOD, 0.78, 1.05, 0.06, 0, 0.52, -0.1), 0.18);
      tilt(B(board, DWOOD, 0.78, 1.05, 0.06, 0, 0.52, 0.1), -0.18);
      tilt(PL(board, art(64, 74, (c) => {
        rect(c, '#253532', 0, 0, 64, 74);
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.font = 'bold 11px monospace';
        c.fillStyle = '#f3d69b';
        c.fillText('ESPRESSO', 32, 24, 56);
        c.font = 'bold 14px monospace';
        c.fillStyle = '#fff6dc';
        c.fillText('MAP', 32, 44, 56);
        rect(c, '#a66242', 10, 58, 44, 5);
      }), 0.68, 0.9, 0, 0.54, 0.14), -0.18);
      planter(g, 0.95, 0.35, 1.5);
      K.batchScenery(g);
      return 4.8;
    },

    // TsukiLand: the town studio and overlook pavilion for the homepage itself.
    tsukiland(lot, mark) {
      const g = G(lot);
      block(g, 5.2, 3.2, 4.4, 'plaster', '#f1e7cf', '#9d8768');
      hip(g, 5.2, 4.4, 1.75, '#3b736c', 3.2);
      block(g, 5.26, 0.32, 4.46, 'stone', '#c4b89e', '#8f836d', 0, 0, 0.03);
      door(g, 0, '#a85a4c', 0.05, 1.2);
      win(g, -1.7, 1.65, 0.05, 0, 1.05, '#ffe8b8', true);
      win(g, 1.7, 1.65, 0.05, 0, 1.05, '#ffe8b8', true);
      plaque(g, mark, 1.35, 0, 3.05, 0.25);
      // Cupola and golden hilltop weathervane.
      const cup = still(G(g, 0, 4.85, -2.2));
      C(cup, '#f1e7cf', 0.65, 0.72, 0.75, 0, 0.38, 0, 8);
      N(cup, '#3b736c', 0.86, 0.65, 0, 1.05, 0, 8);
      const vane = G(cup, 0, 1.45, 0);
      C(vane, INK, 0.035, 0.035, 0.7, 0, 0.35, 0, 6);
      B(vane, GOLD, 0.95, 0.06, 0.06, 0, 0.65, 0);
      S(vane, GOLD, 0.11, -0.46, 0.65, 0);
      S(vane, GOLD, 0.11, 0.46, 0.65, 0);
      anim((t) => { vane.rotation.y = Math.sin(t * 0.45) * 0.9; });
      // Architect's drafting table with blueprints on the left side.
      const draft = still(G(g, -2.35, 0, 1.65, 0.45));
      for (const [x, z] of [[-0.5, -0.35], [0.5, -0.35], [-0.5, 0.35], [0.5, 0.35]]) B(draft, DWOOD, 0.08, 0.8, 0.08, x, 0.4, z);
      tilt(B(draft, WOOD, 1.35, 0.08, 0.95, 0, 0.86, 0), 0.24);
      tilt(PL(draft, art(24, 16, (c) => {
        rect(c, '#2d5a7b', 0, 0, 24, 16);
        rect(c, '#dceeff', 2, 2, 20, 1);
        rect(c, '#dceeff', 2, 13, 20, 1);
        rect(c, '#dceeff', 11, 2, 2, 12);
        disc(c, '#f3d69b', 12, 8, 2);
        rect(c, '#dceeff', 4, 6, 4, 3);
        rect(c, '#dceeff', 16, 6, 4, 3);
      }), 1.15, 0.78, 0, 0.92, 0.01), -Math.PI / 2 + 0.24);
      // Rolled-up town maps in a cooper's barrel.
      barrel(g, -2.75, 0.55);
      for (let i = 0; i < 3; i++) tilt(C(g, '#fff6dc', 0.06, 0.06, 0.7, -2.85 + i * 0.11, 1.05, 0.55 + (i % 2) * 0.08, 8), 0.12 * (i - 1), 0, 0.18 * (i - 1));
      // A three-way town signpost.
      const post = G(g, -1.6, 0, 2.75);
      C(post, DWOOD, 0.07, 0.09, 2.1, 0, 1.05, 0, 6);
      tilt(B(post, '#f1e7cf', 0.95, 0.22, 0.06, 0.32, 1.9, 0), 0, 0.3, 0);
      tilt(B(post, '#d5ae72', 0.95, 0.22, 0.06, -0.32, 1.58, 0), 0, -0.35, 0);
      tilt(B(post, '#c9785d', 0.95, 0.22, 0.06, 0.28, 1.26, 0), 0, -0.2, 0);
      planter(g, -1.7, 0.35, 1.0);
      planter(g, 1.7, 0.35, 1.0);
      K.batchScenery(g);
      return 6.4;
    },

    // A tide station, with a striped gauge and a little boat that rides the water.
    ebb(g, mark) {
      const house = G(g), teal = '#117e89', cream = '#fff0cd', red = '#d75239';
      block(house, 4.4, 2.92, 3.9, 'plank', '#83c9c1', '#459999');
      roof(house, 4.4, 3.9, 1.4, teal, 2.92, 'z');
      for (const s of [-1, 1]) {
        const x = s * 1.45;
        B(house, cream, .17, 2.95, .16, s * 2.13, 1.47, .02);
        C(house, INK, .48, .48, .16, x, 1.63, .08, 24).rotation.x = Math.PI/2;
        C(house, '#88d9ee', .39, .39, .16, x, 1.63, .11, 24).rotation.x = Math.PI/2;
        R(house, GOLD, .47, .07, x, 1.63, .16);
        B(house, cream, .06, .8, .08, x, 1.63, .23);
        B(house, cream, .8, .06, .08, x, 1.63, .23);
        for (const z of [-.6, -1.85, -3.1]) win(house, s*2.22, 1.55, z, s*Math.PI/2, .81);
      }
      door(house, 0, teal);
      plaque(house, mark, 1.44, 0, 3.02, .51);
      const dock = G(house, 2.5, 0, 1.65, -.44);
      C(dock, WOOD, 1.06, .94, .48, 0, .26, 0, 16);
      C(dock, '#41afc3', .99, .99, .04, 0, .52, 0, 32);
      for (let i = 0; i < 10; i++) {
        const y = .16 + i * .27;
        C(dock, i%2 ? red : cream, .105, .105, .27, .71, y, -.37);
        B(dock, INK, .16, .036, .06, .68, y, -.26);
      }
      S(dock, GOLD, .16, .71, 2.74, -.37);
      const boat = G(dock, -.16, .54, .08, .1);
      const hull = C(boat, red, .73, .48, .31, 0, .09, 0, 12);
      hull.scale.z = .51;
      B(boat, DWOOD, .057, 1.64, .057, 0, .99, 0);
      PL(boat, art(96, 96, c => {
        for (let i = 0; i < 85; i++) {
          rect(c, cream, 44-i*.47, i+4, i*.47, 1);
          rect(c, teal, 51, i+4, i*.51, 1);
        }
      }), 1.34, 1.34, 0, 1.02, .02);
      B(boat, red, .44, .19, .04, .2, 1.85, 0);
      anim(t => { boat.position.y = .55 + .043*Math.sin(t*1.8); boat.rotation.z = .11*Math.sin(t*1.8); });
      K.batchScenery(house);
      return 4.4;
    },

    // Launchmas. An alpine gift workshop at the end of Workshop Row.
    launchmas(g, mark) {
      const lodge = G(g), berry = '#ae3634', fir = '#1c6252', snow = '#fff3d9';
      block(lodge, 4.5, 3, 4, 'plank', berry, '#872a32');
      roof(lodge, 4.5, 4, 1.87, fir, 3, 'z');
      chimney(lodge, 1.52, 3.86, -2.76);
      for (const side of [-1,1]) {
        const x = side*1.46;
        B(lodge, snow, 3.32, .16, .24, side*1.3, 3.99, .41).rotation.z = -side*.61;
        B(lodge, DWOOD, .19, 3.03, .18, side*2.16, 1.5, .04);
        win(lodge, x, 1.5, .07, 0, .85, snow, true);
        B(lodge, fir, 1.06, .23, .44, x, .91, .24);
        for (let i = -2; i<=2; i++) S(lodge, i%2 ? GOLD : berry, .09, x+i*.18, .98, .49);
        for (const z of [-1,-2.7]) win(lodge, side*2.27, 1.6, z, side*Math.PI/2, .94, snow, true);
      }
      door(lodge, 0, fir);
      R(lodge, fir, .35, .085, 0, 1.42, .15);
      S(lodge, berry, .12, 0, 1.11, .22);
      plaque(lodge, mark, 1.42, 0, 3.51, .54);
      B(lodge, DWOOD, 4.96, .14, .21, 0, 2.78, .31);
      K.bulbs(lodge, '#ffe9a5', 19, .26, 2.71, .42);
      // Baubles spiral up the fir, ending just under the star.
      const tree = G(lodge, 2.48, 0, 1.68);
      C(tree, DWOOD, .18, .23, .67, 0, .34, 0);
      for (let i=0; i<3; i++) {
        const r=1.13-i*.22, y=1.22+i*.78;
        N(tree, i%2 ? '#24745a' : fir, r, 1.61, 0, y, 0, 12);
        N(tree, snow, r*.69, 1.16, 0, y+.28, 0, 12);
        for (let j=0; j<10; j++) {
          const a=j*.628+i*.5;
          S(tree, [berry,GOLD,'#61c9c0'][(i+j)%3], .105, r*.89*Math.cos(a), y-.64, r*.89*Math.sin(a));
        }
      }
      for (let i=0;i<4;i++) B(tree, glow('#ffe688'), .1, .72, .13, 0, 3.67, 0).rotation.z=i*Math.PI/4;
      const starHalo = K.lanternHalo(1.25, '#ffe794', 0.5);
      starHalo.position.set(0, 3.67, 0);
      starHalo.raycast = () => {};
      tree.add(starHalo);
      for (const [x,z,col] of [[-.55,.7,berry],[.16,.93,'#ce8241'],[.75,.56,'#338986']]) {
        B(tree,col,.6,.53,.61,x,.29,z);
        B(tree,snow,.1,.55,.63,x,.29,z);
        B(tree,GOLD,.64,.11,.64,x,.5,z);
        for (const s of [-1,1]) R(tree,GOLD,.1,.028,x+.096*s,.65,z);
      }
      K.batchScenery(lodge);
      return 5;
    },

    // The Well: where the source comes from.
    github(g, mark) {
      const well = G(g, 0, 0, -1.6);
      window.TownModels.place(well, 'VillageWell');
      C(well, '#394d5b', 1.01, 1.01, .04, 0, .78, 0, 32);
      const axle = tilt(C(well, DWOOD, 0.07, 0.07, 2.3, 0, 1.95, 0, 6), 0, 0, Math.PI / 2);
      const crank = G(well, 1.2, 1.95, 0);
      B(crank, INK, 0.05, 0.36, 0.05, 0, 0.18, 0);
      B(crank, INK, 0.2, 0.05, 0.05, 0.1, 0.36, 0);
      const rope = B(well, '#e9dcae', 0.04, 1, 0.04, 0, 1.5, 0);
      const bucket = G(well, 0, 1, 0);
      C(bucket, WOOD, 0.24, 0.19, 0.36, 0, 0, 0, 8);
      C(bucket, '#79c0ff', 0.2, 0.2, 0.04, 0, 0.16, 0, 8);
      anim((t) => {
        const k = 0.5 + 0.5 * Math.sin(t * 0.7);
        bucket.position.y = 0.75 + k * 0.85;
        rope.scale.y = 1.9 - bucket.position.y;
        rope.position.y = (1.95 + bucket.position.y + 0.15) / 2;
        crank.rotation.x = t * 0.7 * 6;
        axle.rotation.x = t * 0.7 * 6;
      });
      // A branch tree: main line, feature branch, and a merge.
      const tree = G(g, -2.2, 0, 1.4);
      C(tree, '#5a5a6a', 0.06, 0.08, 2.9, 0, 1.45, 0, 6);
      tilt(B(tree, '#5a5a6a', 0.06, 1.3, 0.06, 0.42, 1.55, 0), 0, 0, -0.7);
      tilt(B(tree, '#5a5a6a', 0.06, 1.0, 0.06, 0.5, 2.3, 0), 0, 0, 0.9);
      const nodes = [[0, 0.7, '#7ee787'], [0, 1.2, '#7ee787'], [0.84, 2.0, '#79c0ff'], [0, 2.6, '#7ee787'], [0.45, 1.6, '#79c0ff'], [0, 3.0, '#ff9bce']].map(([x, y, c]) => S(tree, c, 0.15, x, y, 0));
      anim((t) => nodes.forEach((n, i) => n.scale.setScalar(1 + Math.max(0, Math.sin(t * 2 - i * 0.9)) * 0.5)));
      // Crates of commits, and the cat that guards them.
      crate(g, 2.3, 1.1, 0.8);
      crate(g, 2.9, 1.9, 0.6);
      crate(g, 2.35, 1.15, 0.5, 0.8, '#c99a66');
      const cat = G(g, 2.9, 0.6, 1.9, -0.6);
      S(cat, INK, 0.2, 0, 0.18, 0, 1, 1.1, 1.2);
      S(cat, INK, 0.15, 0, 0.45, 0.14);
      N(cat, INK, 0.06, 0.14, -0.08, 0.6, 0.14);
      N(cat, INK, 0.06, 0.14, 0.08, 0.6, 0.14);
      B(cat, GOLD, 0.04, 0.03, 0.02, -0.06, 0.47, 0.28);
      B(cat, GOLD, 0.04, 0.03, 0.02, 0.06, 0.47, 0.28);
      const tail = G(cat, 0, 0.1, -0.2);
      B(tail, INK, 0.05, 0.4, 0.05, 0, 0.2, 0);
      anim((t) => { tail.rotation.z = Math.sin(t * 2.2) * 0.6; tail.rotation.x = -0.5; });
      easel(g, mark, 1.9, -0.6, -0.3);
      barrel(g, -2.6, 0.2);
      bush(g, -1.9, -2.0, 0.6);
      B(g, DWOOD, 0.1, 1.5, 0.1, -1.4, 0.75, 2.8);
      tilt(B(g, WOOD, 0.9, 0.26, 0.06, -1.4, 1.4, 2.8), 0, 0.3, 0);
      tilt(B(g, WOOD, 0.9, 0.26, 0.06, -1.4, 1.05, 2.8), 0, -0.5, 0);
      return 3.6;
    },

    // A lacquered tournament pavilion behind the board.
    crossboard(lot, mark, reserve) {
      const g = G(lot, 0, 0, -1.45);
      const jade = '#17454a', oxblood = '#983b2b', gilt = '#ffc359';
      block(g, 7.7, 4.8, 2.4, 'plank', '#6c3931', DWOOD);
      B(g, jade, 7.8, 4.65, .1, 0, 2.5, .05);
      B(g, DWOOD, 8.2, .46, 2.9, 0, .26, -.96);
      // A sunburst behind the referee, with the players' colours on each wing.
      PL(g, art(512,512,c => {
        c.translate(256,256);
        for (let i=0; i<32; i++) {
          c.rotate(Math.PI/16);
          c.fillStyle = '#34716b';
          c.beginPath(); c.moveTo(0,0); c.lineTo(-11,-250); c.lineTo(11,-250); c.fill();
        }
        for (const [r, color] of [[202,gilt],[194,oxblood],[176,gilt],[173,'#cd4b2e']]) disc(c,color,0,0,r);
      }), 4.5,4.5,0,3.3,.12);
      for (const s of [-1, 1]) {
        const x = s * 3.85;
        reserve(x, -2.28, 1.45, true);
        reserve(s*4.86, .67, 1.42);
        bush(lot,s*4.8,.05,1.21,'#49795b');
        bush(lot,s*5.66,.6,.76);
        planter(lot,s*4.76,1.5,1.88).rotation.y=-s*.17;
        C(g, oxblood, .19,.24,4.92,x,2.5,0,12);
        for (const y of [.32, .75, 4.28, 4.65]) C(g,gilt,.27,.27,.12,x,y,0,12);
        B(g, '#c29c73',.76,.52,.8,x,.26,0);
        const silk = s < 0 ? '#23468a' : '#127568';
        B(g, gilt, 1.45, 3.97, .08, s*2.72, 2.64, .17);
        B(g, silk, 1.33, 3.91, .08, s*2.72, 2.66, .22);
        PL(g, art(128,128,c => text(c, s < 0 ? '♞' : '歩',64,68,'#ffdc86',94),false),1.14,1.14,s*2.72,4.09,.27);
        // Ribbed paper lanterns hanging beneath the swept tips of the roof.
        const lamp = still(G(g, s*4.62,4.06,.32));
        C(lamp, DWOOD,.035,.035,1.28,0,.52,0);
        const frontGlobe = S(lamp, K.toon({ color: '#ff7a3e', emissive: '#8f300a' }), .35, 0, 0, 0, 1, 1.43, 1);
        frontGlobe.name = 'CrossboardLanternGlobe';
        for (let i=-2; i<=2; i++) {
          const r = .355*Math.sqrt(1-(i*.34)**2);
          C(lamp,i%2 ? oxblood : gilt,r,r,.034,0,i*.17,0,20);
        }
        for (const y of [-.47,.47]) C(lamp,gilt,.19,.19,.11,0,y,0,16);
        C(lamp,oxblood,.055,.115,.32,0,-.67,0);
        const frontHalo = K.lanternHalo(1.85, '#ffbe6e', s * 1.1);
        frontHalo.raycast = () => {};
        lamp.add(frontHalo);
      }
      for (const [y,w,h,d,col] of [[4.67,8.9,.24,1.1,oxblood],[4.86,9.2,.11,1.32,gilt],[5.04,9.28,.26,1.36,jade]]) {
        B(g,col,w,h,d,0,y,.14);
        for (const s of [-1,1]) B(g,col,1.04,h,d,s*(w/2+.44),y+.18,.14).rotation.z=s*.35;
      }
      const roof = new T.BoxGeometry(9.2,1.15,4.25);
      const vertices = roof.attributes.position;
      for (let i=0; i<vertices.count; i++) {
        if (vertices.getY(i)>0) vertices.setXYZ(i,vertices.getX(i)*.58,vertices.getY(i),vertices.getZ(i)*.05);
      }
      roof.computeVertexNormals();
      add(g,roof,skin('shingle',jade,null,6,1),0,5.69,-1.04);
      B(g, gilt, 5.5,.14,.22,0,6.27,-.94);

      // Dressed back elevation (z = -2.40, facing -z toward Ownthread and the welcome arch):
      // limestone plinth, half-timbered plaster bays, pent eave, glowing lattice windows,
      // hanging eaves lanterns, and climbing painterly ivy with blossoms.
      const hasGroundAO = Boolean(K.atmosphere && K.atmosphere.uDusk);
      const plinthMat = K.toon({
        color: '#cfc4ac',
        map: K.paintedTexture('masonry', 4, 1),
        ...(hasGroundAO ? { groundAO: true } : {}),
      });
      add(g, new T.BoxGeometry(7.92, 0.94, 0.18), plinthMat, 0, 0.47, -2.40);
      B(g, '#dfd5be', 8.04, 0.11, 0.26, 0, 0.99, -2.42);
      for (const s of [-1, 1]) {
        for (const y of [0.24, 0.68]) B(g, '#dcd1b9', 0.26, 0.28, 0.22, s * 3.88, y, -2.43);
      }
      // Recessed warm plaster upper bays over the dark core wall.
      const backPlaster = skin('plaster', '#e8d7b7', '#ab8f6c', 4, 2);
      add(g, new T.BoxGeometry(7.52, 3.60, 0.05), backPlaster, 0, 2.84, -2.415);
      // Framed timber pilasters, girts, and diagonal village cross-braces.
      const timber = '#6b452e', timberLt = '#7e5538';
      for (const x of [-3.76, -1.28, 1.28, 3.76]) B(g, timber, 0.24, 3.74, 0.14, x, 2.91, -2.47);
      B(g, timber, 7.82, 0.13, 0.14, 0, 1.11, -2.47);
      B(g, timber, 7.86, 0.16, 0.16, 0, 2.09, -2.48);
      B(g, timber, 7.94, 0.18, 0.16, 0, 4.58, -2.48);
      for (const s of [-1, 1]) {
        B(g, timber, 0.14, 0.96, 0.11, s * 2.52, 1.59, -2.46);
        tilt(B(g, timberLt, 1.32, 0.10, 0.09, s * 3.12, 1.59, -2.46), 0, 0, s * 0.66);
        tilt(B(g, timberLt, 1.32, 0.10, 0.09, s * 1.92, 1.59, -2.46), 0, 0, -s * 0.66);
        tilt(B(g, timberLt, 0.72, 0.09, 0.09, s * 3.43, 4.28, -2.46), 0, 0, -s * 0.76);
        tilt(B(g, timberLt, 0.72, 0.09, 0.09, s * 1.61, 4.28, -2.46), 0, 0, s * 0.76);
      }
      // Recessed center lacquer wainscot panel tying back wall to front pavilion palette.
      B(g, jade, 2.26, 0.78, 0.06, 0, 1.59, -2.45);
      B(g, gilt, 2.02, 0.56, 0.05, 0, 1.59, -2.47);
      B(g, oxblood, 1.88, 0.44, 0.05, 0, 1.59, -2.48);
      // Two warm carved lattice / mullioned upper windows using Kit.WINDOW (glow warmly at dusk).
      for (const s of [-1, 1]) {
        const wx = s * 2.52;
        win(g, wx, 3.06, -2.465, Math.PI, 1.16, '#e6cc9b', true);
        for (const dx of [-0.57, 0.57]) B(g, timber, 0.10, 1.26, 0.12, wx + dx, 3.06, -2.48);
        B(g, timber, 1.38, 0.12, 0.16, wx, 3.72, -2.49);
        B(g, gilt, 1.20, 0.04, 0.13, wx, 3.79, -2.49);
        B(g, timberLt, 1.36, 0.11, 0.24, wx, 2.40, -2.53);
        for (const dx of [-0.46, 0.46]) B(g, timber, 0.10, 0.16, 0.16, wx + dx, 2.29, -2.51);
        // Fine 3D outer lattice muntin relief.
        B(g, timber, 0.04, 1.12, 0.04, wx, 3.05, -2.485);
        B(g, timber, 1.02, 0.04, 0.04, wx, 3.16, -2.485);
        B(g, timber, 1.02, 0.04, 0.04, wx, 2.78, -2.485);
        // Tiny sill flower box with greenery and coral/cream blooms.
        B(g, '#8a5d3b', 0.96, 0.14, 0.18, wx, 2.52, -2.56);
        for (let k = -2; k <= 2; k++) {
          S(g, k % 2 ? '#4d7c46' : '#6c964c', 0.10, wx + k * 0.19, 2.63, -2.57, 1.1, 0.85, 0.9);
          if (k !== 0) S(g, k % 2 ? '#f37d6b' : '#fff2d0', 0.048, wx + k * 0.19, 2.71, -2.60);
        }
      }
      // Subtle frieze crest above the centered plaque.
      B(g, jade, 2.24, 0.14, 0.10, 0, 3.92, -2.47);
      B(g, gilt, 2.04, 0.05, 0.11, 0, 3.92, -2.49);
      // Projecting jade-shingle pent eave with gilt drip trim and carved timber corbels.
      const pentEave = add(g, new T.BoxGeometry(8.16, 0.11, 1.02), skin('shingle', jade, null, 6, 1), 0, 4.44, -2.84);
      pentEave.rotation.x = 0.36;
      B(g, gilt, 8.24, 0.07, 0.08, 0, 4.24, -3.32);
      B(g, oxblood, 8.12, 0.11, 0.10, 0, 4.18, -3.24);
      for (const x of [-3.76, -1.28, 1.28, 3.76]) {
        B(g, timber, 0.14, 0.12, 0.72, x, 4.30, -2.80);
        tilt(B(g, timberLt, 0.11, 0.62, 0.11, x, 4.06, -2.72), -0.72);
      }
      // Two hanging eaves lanterns under the pent eave with warm Kit.lanternHalo glow.
      const backLanternMat = K.toon({ color: '#ff9648', emissive: '#943c0c' });
      for (const s of [-1, 1]) {
        const backLamp = G(g, s * 3.40, 4.16, -3.02);
        C(backLamp, DWOOD, 0.024, 0.024, 0.50, 0, -0.25, 0, 6);
        const backGlobe = S(backLamp, backLanternMat, 0.23, 0, -0.58, 0, 1, 1.35, 1);
        backGlobe.name = 'CrossboardLanternGlobe';
        for (const dy of [-0.14, 0, 0.14]) {
          const r = 0.235 * Math.sqrt(1 - (dy / 0.31) ** 2);
          C(backLamp, dy === 0 ? gilt : oxblood, r, r, 0.028, 0, -0.58 + dy, 0, 14);
        }
        for (const dy of [-0.30, 0.30]) C(backLamp, gilt, 0.13, 0.13, 0.08, 0, -0.58 + dy, 0, 12);
        C(backLamp, oxblood, 0.036, 0.075, 0.20, 0, -0.99, 0, 8);
        const backHalo = K.lanternHalo(1.55, '#ffd480', s * 1.7 + 0.5);
        backHalo.position.set(0, -0.58, 0);
        backHalo.raycast = () => {};
        backLamp.add(backHalo);
        anim((t) => {
          backLamp.rotation.z = Math.sin(t * 2.1 + s * 1.4) * 0.055;
          backLamp.rotation.x = Math.cos(t * 1.7 + s) * 0.035;
        });
      }
      // Climbing painterly ivy and cream/coral blossoms along the outer pilasters and limestone plinth.
      const ivyGreens = ['#375f39', '#4c7b43', '#6b9749', '#87ad56'];
      const blossomCols = ['#fff4d6', '#f27c68', '#ffa189'];
      const addVine = (pts) => {
        for (let i = 0; i < pts.length; i++) {
          const [vx, vy, vz, rad] = pts[i];
          if (i > 0) {
            const [px, py, pz] = pts[i - 1];
            const dx = vx - px, dy = vy - py;
            const segLen = Math.hypot(dx, dy);
            const stem = B(g, '#455933', 0.042, segLen, 0.036, (vx + px) * 0.5, (vy + py) * 0.5, (vz + pz) * 0.5 + 0.02);
            stem.rotation.z = Math.atan2(-dx, dy);
          }
          // Cluster 3 overlapping asymmetrical foliage lobes per node for an organic painted ivy silhouette.
          for (let j = 0; j < 3; j++) {
            const ang = i * 2.17 + j * 2.1;
            const ox = Math.cos(ang) * rad * 0.62;
            const oy = Math.sin(ang) * rad * 0.48;
            const leaf = S(g, ivyGreens[(i + j) % 4], rad * (0.72 - j * 0.10), vx + ox, vy + oy, vz - j * 0.015, 1.18, 0.78, 0.48);
            leaf.rotation.z = ang * 0.5;
          }
          if (i % 2 === 1) {
            const bx = vx + ((i % 4) - 1.5) * 0.05;
            const by = vy + 0.035;
            S(g, blossomCols[i % 3], 0.046, bx, by, vz - 0.055);
            S(g, blossomCols[(i + 1) % 3], 0.034, bx + 0.055, by - 0.03, vz - 0.052);
          }
        }
      };
      // Left pilaster climbing ivy + plinth drift.
      addVine([
        [-3.68, 0.24, -2.53, 0.16], [-3.82, 0.50, -2.54, 0.15], [-3.68, 0.78, -2.55, 0.16],
        [-3.78, 1.05, -2.55, 0.15], [-3.66, 1.34, -2.55, 0.14], [-3.80, 1.66, -2.55, 0.14],
        [-3.67, 1.98, -2.55, 0.13], [-3.78, 2.30, -2.55, 0.13], [-3.66, 2.64, -2.55, 0.12],
        [-3.76, 2.98, -2.55, 0.11], [-3.64, 3.30, -2.54, 0.10], [-3.46, 3.58, -2.53, 0.09],
      ]);
      addVine([
        [-3.64, 1.03, -2.56, 0.13], [-3.36, 1.05, -2.56, 0.12], [-3.08, 1.01, -2.56, 0.11],
        [-2.80, 1.04, -2.55, 0.09], [-2.54, 0.99, -2.55, 0.08],
      ]);
      // Right pilaster climbing ivy + plinth drift.
      addVine([
        [3.70, 0.24, -2.53, 0.16], [3.82, 0.52, -2.54, 0.15], [3.66, 0.80, -2.55, 0.16],
        [3.78, 1.08, -2.55, 0.15], [3.68, 1.38, -2.55, 0.14], [3.80, 1.72, -2.55, 0.14],
        [3.68, 2.06, -2.55, 0.13], [3.78, 2.40, -2.55, 0.12], [3.66, 2.74, -2.55, 0.11],
        [3.74, 3.06, -2.54, 0.10], [3.56, 3.34, -2.53, 0.09],
      ]);
      addVine([
        [3.64, 1.03, -2.56, 0.13], [3.34, 1.05, -2.56, 0.12], [3.04, 1.01, -2.56, 0.11],
        [2.74, 1.04, -2.55, 0.09], [2.46, 0.99, -2.55, 0.08],
      ]);
      // Small flowering sprig climbing the inner-left pilaster base.
      addVine([
        [-1.30, 0.26, -2.53, 0.14], [-1.20, 0.56, -2.54, 0.13], [-1.34, 0.88, -2.55, 0.14],
        [-1.24, 1.18, -2.55, 0.12], [-1.35, 1.48, -2.55, 0.11], [-1.24, 1.78, -2.54, 0.10],
        [-1.33, 2.04, -2.54, 0.08],
      ]);

      plaque(g, mark, 1.65, 0, 2.94, -2.50, Math.PI, gilt);
      K.batchScenery(g);
      return 6.35;
    },

    // Commander: a field tent where orders are shouted.
    commander(lot, mark) {
      const g = G(lot);
      add(g, prism(4.6, 3.0, 4.2), skin('canvas', '#7f9a5a', '#5f7a42', 3, 3), 0, 0, -2.2);
      tilt(PL(g, mat('#2f3a24'), 1.3, 1.9, 0, 0.95, -0.08), 0, 0, 0);
      tilt(B(g, '#93ad6a', 0.9, 2.0, 0.05, -0.75, 1.0, 0.0), 0, 0, 0.28);
      tilt(B(g, '#93ad6a', 0.9, 2.0, 0.05, 0.75, 1.0, 0.0), 0, 0, -0.28);
      C(g, DWOOD, 0.06, 0.06, 3.5, 0, 1.75, -0.05, 6);
      flag(g, 0, -0.05, 4.5, RED, GOLD, 1.0);
      plaque(g, mark, 1.1, 0, 2.5, 0.06);
      for (const s of [-1, 1]) { B(g, '#e9dcae', 0.03, 1.6, 0.03, s * 2.7, 0.7, -1.0).rotation.z = s * 0.9; C(g, DWOOD, 0.05, 0.03, 0.4, s * 3.3, 0.15, -1.0, 5); }
      // A megaphone, for the voice commands.
      const horn = G(g, -2.3, 0, 1.2, 0.6);
      for (let i = 0; i < 3; i++) tilt(B(horn, DWOOD, 0.06, 1.3, 0.06, Math.cos(i * 2.09) * 0.25, 0.6, Math.sin(i * 2.09) * 0.25), Math.sin(i * 2.09) * 0.35, 0, -Math.cos(i * 2.09) * 0.35);
      const cone = N(horn, '#ff9f3a', 0.4, 0.9, 0, 1.4, 0.2, 10);
      tilt(cone, -Math.PI / 2 + 0.3);
      const shouts = [0, 1, 2].map(() => {
        const r = add(horn, new T.TorusGeometry(0.3, 0.04, 5, 14, Math.PI), glass('#ffffff', 0.9), 0, 1.5, 0.8);
        r.castShadow = false;
        return r;
      });
      anim((t) => shouts.forEach((r, i) => {
        const k = (t * 0.8 + i / 3) % 1;
        r.position.set(0, 1.55 + k * 0.5, 0.8 + k * 1.3);
        r.scale.setScalar(0.5 + k * 1.6);
        r.material.opacity = 1 - k;
      }));
      // The map table. The little army mostly does as it is told.
      const table = G(g, 2.2, 0, 1.4, -0.4);
      B(table, WOOD, 1.5, 0.08, 1.0, 0, 0.7, 0);
      for (const [x, z] of [[-0.6, -0.4], [0.6, -0.4], [-0.6, 0.4], [0.6, 0.4]]) B(table, DWOOD, 0.08, 0.7, 0.08, x, 0.35, z);
      tilt(PL(table, art(16, 12, (c) => { rect(c, '#9ac67e', 0, 0, 16, 12); rect(c, '#79c0ff', 0, 5, 16, 2); rect(c, '#e9dcae', 6, 0, 2, 12); disc(c, '#5f9a4a', 12, 3, 2); }), 1.3, 0.85, 0, 0.75, 0), -Math.PI / 2);
      const units = [0, 1, 2, 3, 4].map((i) => B(table, i < 3 ? BLUE : RED, 0.1, 0.12, 0.1, 0, 0.81, 0));
      units.forEach((unit, i) => { unit.name = 'MapPiece' + i; });
      anim((t) => units.forEach((u, i) => {
        if (i < 3) u.position.set(-0.5 + ((t * 0.12 + i * 0.07) % 1) * 0.6, 0.81, -0.2 + i * 0.2 + (i === 2 ? Math.sin(t * 2) * 0.12 : 0));
        else u.position.set(0.45, 0.81 + Math.abs(Math.sin(t * 4 + i)) * 0.05, -0.15 + (i - 3) * 0.3);
      }));
      // Toy soldiers drilling in the yard.
      const troop = [0, 1, 2, 3].map((i) => {
        const s = G(g, 0, 0, 0);
        B(s, BLUE, 0.22, 0.34, 0.16, 0, 0.3, 0);
        S(s, '#f6c79b', 0.1, 0, 0.56, 0);
        B(s, INK, 0.22, 0.12, 0.2, 0, 0.68, 0);
        B(s, DWOOD, 0.03, 0.5, 0.03, 0.14, 0.45, 0);
        return s;
      });
      anim((t) => troop.forEach((s, i) => {
        const k = (t * 0.18) % 1;
        const u = k < 0.5 ? k * 2 : 2 - k * 2;
        s.position.set(-3.1 + u * 1.4, Math.abs(Math.sin(t * 6 + i)) * 0.06, 2.9 - i * 0.34);
        s.rotation.y = k < 0.5 ? Math.PI / 2 : -Math.PI / 2;
      }));
      // Radar, sandbags and a crate of orders.
      const dish = G(g, 2.9, 0, -0.2);
      C(dish, '#5a5a6a', 0.06, 0.1, 1.5, 0, 0.75, 0, 6);
      const head = G(dish, 0, 1.55, 0);
      tilt(S(head, '#cfd6e0', 0.4, 0, 0, 0.1, 1, 1, 0.3), 0.3);
      B(head, RED, 0.04, 0.04, 0.4, 0, 0, 0.3);
      anim((t) => { head.rotation.y = t * 1.2; });
      for (let i = 0; i < 5; i++) S(g, '#d9c9a0', 0.26, -2.9 + (i % 3) * 0.48 + (i > 2 ? 0.24 : 0), 0.15 + (i > 2 ? 0.26 : 0), 0.2, 1.1, 0.6, 0.8);
      crate(g, 1.4, 2.8, 0.6, 0, '#7f9a5a');
      K.batchScenery(g);
      return 4.9;
    },

    // Crash School: crash courses, graded by an LLM.
    crash(lot, mark) {
      const g = G(lot);
      block(g, 5.2, 3.1, 4.4, 'brick', '#d9534a', '#8a2f2f');
      roof(g, 5.2, 4.4, 1.8, '#3a3a52', 3.1);
      door(g, 0, '#fff6dc', 0.04, 1.15);
      win(g, -1.8, 1.6, 0.04, 0, 1.1);
      win(g, 1.8, 1.6, 0.04, 0, 1.1);
      plaque(g, mark, 1.2, 0, 2.95, 0.3);
      // The bell that starts every lesson.
      const belfry = G(g, 0, 4.9, -2.2);
      B(belfry, '#fff6dc', 1.1, 0.2, 1.1, 0, 0, 0);
      for (const [x, z] of [[-0.45, -0.45], [0.45, -0.45], [-0.45, 0.45], [0.45, 0.45]]) B(belfry, '#fff6dc', 0.14, 1.0, 0.14, x, 0.6, z);
      hip(belfry, 1.1, 1.1, 0.8, '#3a3a52', 1.1, 0, 0.55);
      const bell = G(belfry, 0, 1.0, 0);
      N(bell, GOLD, 0.3, 0.5, 0, -0.3, 0, 10);
      S(bell, DWOOD, 0.07, 0, -0.58, 0);
      anim((t) => { bell.rotation.z = Math.sin(t * 2.4) * 0.5; });
      // Today's lesson, on the board.
      const board = G(g, -2.5, 0, 1.5, 0.55);
      B(board, DWOOD, 0.08, 1.9, 0.08, -0.6, 0.95, -0.1).rotation.x = 0.12;
      B(board, DWOOD, 0.08, 1.9, 0.08, 0.6, 0.95, -0.1).rotation.x = 0.12;
      B(board, DWOOD, 1.5, 1.05, 0.06, 0, 1.3, 0);
      PL(board, art(28, 18, (c) => {
        rect(c, '#2f5a48', 0, 0, 28, 18);
        text(c, 'A+', 21, 6, '#dabb77', 9);
        for (let i = 0; i < 4; i++) rect(c, '#e9f5e9', 2, 3 + i * 3, 12 - (i % 2) * 4, 1);
        line(c, '#ff9bce', 3, 15, 24, 13);
      }), 1.4, 0.95, 0, 1.3, 0.04);
      B(board, '#fffaf0', 0.2, 0.05, 0.05, 0.3, 0.76, 0.08);
      // Desks, books, and an apple for the grader.
      for (const z of [1.3, 2.4]) { B(g, WOOD, 0.8, 0.07, 0.5, -1.55, 0.55, z + 0.9); B(g, DWOOD, 0.07, 0.55, 0.4, -1.9, 0.27, z + 0.9); B(g, DWOOD, 0.07, 0.55, 0.4, -1.2, 0.27, z + 0.9); }
      books(g, -1.55, 0.58, 2.2, 3);
      S(g, RED, 0.1, -1.55, 0.98, 2.2);
      // One prop per course: robotics, research, atelier, iOS.
      const arm = G(g, 2.2, 0, 1.2);
      C(arm, '#5a5a6a', 0.3, 0.36, 0.2, 0, 0.1, 0);
      const lower = G(arm, 0, 0.2, 0);
      B(lower, '#ff9f3a', 0.16, 0.9, 0.16, 0, 0.45, 0);
      const upper = G(lower, 0, 0.9, 0);
      B(upper, '#ff9f3a', 0.13, 0.7, 0.13, 0, 0.35, 0);
      const claw = G(upper, 0, 0.7, 0);
      B(claw, INK, 0.05, 0.2, 0.05, -0.08, 0.1, 0);
      B(claw, INK, 0.05, 0.2, 0.05, 0.08, 0.1, 0);
      anim((t) => { arm.rotation.y = Math.sin(t * 0.6) * 1.2; lower.rotation.z = Math.sin(t * 1.1) * 0.4; upper.rotation.z = 0.7 + Math.sin(t * 1.7) * 0.6; claw.rotation.y = t * 3; });
      const flask = G(g, 2.9, 0, 2.2);
      crate(flask, 0, 0, 0.6);
      N(flask, glass('#7ee787', 0.75), 0.2, 0.34, 0, 0.78, 0, 8);
      C(flask, glass('#e9f5ff', 0.7), 0.05, 0.05, 0.2, 0, 1.02, 0, 6);
      const bubbles = [0, 1, 2].map(() => { const b = S(flask, glow('#b9f2a0'), 0.05, 0, 1.1, 0); b.castShadow = false; return b; });
      anim((t) => bubbles.forEach((b, i) => { const k = (t * 0.6 + i / 3) % 1; b.position.set(Math.sin(k * 9 + i) * 0.08, 1.1 + k * 0.7, 0); b.scale.setScalar(1 - k); }));
      N(g, '#ff9bce', 0.26, 0.5, 1.5, 0.62, 2.7, 10);
      S(g, '#ff9bce', 0.16, 1.5, 0.98, 2.7, 1, 1.2, 0.8);
      C(g, DWOOD, 0.03, 0.03, 0.4, 1.5, 0.2, 2.7, 5);
      const phone = B(g, INK, 0.3, 0.56, 0.05, 2.25, 0.9, 2.95, -0.4);
      B(g, DWOOD, 0.36, 0.6, 0.3, 2.25, 0.3, 2.95, -0.4);
      B(g, glow('#79c0ff'), 0.24, 0.46, 0.02, 2.24, 0.9, 2.98, -0.4);
      void phone;
      pennants(g, [[-2.6, 3.0, 0.25, 2.6, 3.0, 0.25]], 8, 0.25);
      // A mortarboard on the gatepost.
      B(g, '#fff6dc', 0.2, 1.0, 0.2, 1.3, 0.5, 3.0);
      B(g, INK, 0.5, 0.05, 0.5, 1.3, 1.1, 3.0, 0.4);
      B(g, INK, 0.24, 0.12, 0.24, 1.3, 1.03, 3.0);
      B(g, GOLD, 0.03, 0.26, 0.03, 1.5, 0.98, 3.1);
      K.batchScenery(g);
      return 6.6;
    },

    // The Bench: models, a planted bit of bad advice, and two blind judges.
    bench(g, mark) {
      for (const [x, z] of [[-2.2, -0.3], [2.2, -0.3], [-2.2, -3.2], [2.2, -3.2]]) B(g, DWOOD, 0.2, z < -1 ? 2.4 : 3.0, 0.2, x, z < -1 ? 1.2 : 1.5, z);
      tilt(B(g, skin('shingle', '#c98a4a', '#8a5a3a', 3, 2), 5.2, 0.14, 3.8, 0, 2.85, -1.75), -0.2);
      block(g, 4.4, 2.2, 0.2, 'plank', '#b98a56', '#6f4a32', 0, 0, -3.2);
      // Anonymous reviews on the back wall. One piece of advice is suspect.
      const court = G(g);
      for (const side of [-1, 1]) {
        const review = G(court, side * .85, 1.12, -3.04);
        B(review, '#fff0c9', 1.34, 1.68, .12, 0, 0, 0);
        B(review, GOLD, .52, .22, .17, 0, .79, .07);
        B(review, INK, .89, .18, .04, 0, .51, .07);
        for (let i = 0; i < 4; i++) B(review, BLUE, i%2 ? .78 : 1, .05, .04, -.04, .27-i*.155, .07);
        if (side < 0) {
          B(review, '#197862', .31, .1, .05, -.23, -.57, .08).rotation.z = -.75;
          B(review, '#197862', .66, .1, .05, .09, -.45, .08).rotation.z = .76;
        } else {
          for (const a of [-.78, .78]) B(review, RED, .66, .11, .05, 0, -.48, .08).rotation.z = a;
        }
      }
      // Recess the filing counter behind the gap between the two booth colliders.
      const counter = G(court, 0, 0, -1.16);
      B(counter, WOOD, 4.32, .62, .52, 0, .34, -.44);
      B(counter, DWOOD, 4.54, .12, .71, 0, .7, -.44);
      for (const x of [-1.53, -.51, .51, 1.53]) {
        B(counter, '#ac7650', .92, .46, .08, x, .35, -.17);
        B(counter, GOLD, .29, .085, .11, x, .36, -.1);
      }
      plaque(court, mark, 1.2, 0, 3.2, .1).rotation.x = .2;
      window.TownModels.place(court, 'JudgesScales', 2.48, .04, 1.68, -.48).scale.setScalar(.94);
      K.batchScenery(court);
      return 4.2;
    },

    // Lens. A picture house projects one film at a time.
    lens(g, mark) {
      const teal = '#226565', brass = '#edb456', ruby = '#af3840';
      const house = G(g);
      block(house, 4, 3.1, 3.65, 'plaster', '#36817b', teal);
      door(house, 0, ruby);
      B(house, teal, 4.38, .24, 3.95, 0, 3.1, -1.8);
      for (const side of [-1, 1]) {
        for (let i = 0; i < 3; i++) {
          const y = 3.27 + i * .27;
          B(house, i % 2 ? teal : brass, .39, y, .28, side * (1.85 - .35*i), y/2, .06);
        }
        PL(house, art(72, 96, c => {
          rect(c, '#fff1c9', 0, 0, 72, 96);
          c.drawImage(window.Paintings.painting({id: side < 0 ? 'ownthread' : 'tsukiland'}), 4, 14, 64, 48);
          rect(c, ruby, 8, 68, 56, 7);
          rect(c, teal, 14, 80, 44, 3);
        }), .88, 1.17, side * 1.41, 1.18, .21);
      }
      B(house, ruby, 4.6, .52, 1.2, 0, 2.41, .52);
      for (const y of [2.12, 2.7]) {
        B(house, brass, 4.74, .12, 1.26, 0, y, .52);
        K.bulbs(house, '#ffed9a', 17, .27, y, 1.16);
      }
      PL(house, art(192, 32, c => text(c, 'L E N S', 96, 17, '#fff3c7', 29), false), 2.64, .44, 0, 2.41, 1.135);
      B(house, teal, 2.05, 1.28, .42, 0, 3.38, 0);
      plaque(house, mark, 1.48, 0, 3.42, .34, 0, brass);
      // Twin spools feed the brass projector beside the entrance.
      const projector = G(house, 2.52, 0, 1.79, -.55);
      for (const side of [-1, 1]) {
        for (const z of [-.32, .32])
          tilt(B(projector, DWOOD, .13, 1.24, .13, side * .41, .62, z), 0, 0, side * .32);
        const reel = G(projector, side * .48, 2.29, .07);
        for (const z of [-.2, .2]) R(reel, brass, .44, .05, 0, 0, z);
        tilt(C(reel, INK, .4, .4, .34, 0, 0, 0, 20), Math.PI/2);
        for (let i = 0; i < 3; i++) tilt(B(reel, brass, .89, .07, .045, 0, 0, .2), 0, 0, i * Math.PI/3);
        S(reel, ruby, .12, 0, 0, .23);
        anim(t => { reel.rotation.z = -t * .83; });
      }
      B(projector, brass, 1.45, .13, .89, 0, 1.18, 0);
      B(projector, teal, 1.35, .79, .86, 0, 1.64, 0);
      for (let i = 0; i < 5; i++) B(projector, INK, .06, .42, .05, .46 - .14*i, 1.64, .43);
      const lens = G(projector, -.76, 1.62, 0, -Math.PI/2);
      tilt(C(lens, brass, .38, .24, .56, 0, 0, .11, 16), Math.PI/2);
      S(lens, '#82cece', .32, 0, 0, .4, 1, 1, .44);
      R(lens, INK, .34, .05, 0, 0, .41);
      K.batchScenery(house);
      return 4.4;
    },

    // LanternOS: the brilliant dumbphone — an intentional, agent-first Android launcher.
    lanternos(g, mark) {
      // The phone box.
      const boxG = G(g, 0, 0, -1.4);
      B(boxG, '#c9342f', 1.5, 0.2, 1.5, 0, 0.1, 0);
      block(boxG, 1.3, 2.7, 1.3, 'plaster', RED, '#8a1f24', 0, 0.2, 0.65);
      for (const [x, z, ry] of [[0, 0.67, 0], [0.67, 0, Math.PI / 2], [-0.67, 0, -Math.PI / 2]]) {
        PL(boxG, art(10, 18, (c) => { rect(c, '#8a1f24', 0, 0, 10, 18); for (let y = 0; y < 4; y++) for (let x2 = 0; x2 < 2; x2++) rect(c, '#bfe6ff', 1 + x2 * 4.5, 1 + y * 4.2, 3.5, 3.4); }), 0.9, 1.9, x, 1.5, z, ry);
      }
      B(boxG, '#fff6dc', 1.1, 0.3, 1.36, 0, 2.75, 0);
      S(boxG, '#c9342f', 0.9, 0, 2.9, 0, 0.8, 0.35, 0.8);
      plaque(g, mark, 1.0, 0, 3.9, -1.4);
      B(g, DWOOD, 0.08, 0.5, 0.08, 0, 3.35, -1.4);
      // Wind Down gathers the overnight messages into one morning delivery.
      const post = G(g, 2.46, 0, 1.71, -.42);
      C(post, DWOOD, .38, .66, .8, 0, .4, 0);
      C(post, GOLD, .93, .83, .14, 0, .87, 0, 16);
      const mint = '#388576', cream = '#fff0cd';
      for (const side of [-1, 1]) {
        tilt(B(post, INK, .14, .44, .14, side * .49, 1.12, 0), 0, 0, side * .4);
        tilt(S(post, mint, .36, side * .61, 2.53, 0, 1.2, .63, 1), 0, 0, -side * .63);
      }
      tilt(C(post, mint, .86, .86, .58, 0, 1.86, 0, 32), Math.PI/2);
      tilt(C(post, cream, .76, .76, .05, 0, 1.86, .3, 32), Math.PI/2);
      R(post, GOLD, .78, .045, 0, 1.86, .34);
      for (let i = 0; i < 12; i++) {
        const a = i * Math.PI/6;
        tilt(B(post, INK, .046, .11, .03, Math.sin(a)*.64, 1.86 + Math.cos(a)*.64, .35), 0, 0, -a);
      }
      B(post, INK, .06, .59, .04, 0, 2.13, .37);
      tilt(B(post, RED, .46, .085, .04, -.17, 1.76, .4), 0, 0, Math.PI/6);
      S(post, GOLD, .084, 0, 1.86, .43);
      for (let i = 0; i < 4; i++) B(post, i % 2 ? cream : '#f1bd85', 1, .093, .62, .11*i, .14*i + .1, .71, i*.09);
      PL(post, art(80, 52, c => {
        rect(c, cream, 0, 0, 80, 52);
        for (const x of [0, 79]) line(c, DWOOD, x, 0, 40, 30, 3);
        disc(c, RED, 40, 30, 7);
      }), 1, .65, .35, .48, 1.12).rotation.x = -.26;
      K.batchScenery(post);
      return 4.4;
    },

    // Mockfinch: an acoustic rehearsal studio and songbird audition house.
    mockfinch(lot, mark) {
      const g = G(lot);
      block(g, 5.0, 3.2, 4.2, 'plank', '#e8d7b7', '#9c7852');
      roof(g, 5.0, 4.2, 1.75, '#b8643a', 3.2);
      block(g, 5.06, 0.3, 4.26, 'stone', '#c9beaa', '#948977', 0, 0, 0.03);
      door(g, -1.25, '#3b5b5c', 0.05, 1.12);
      win(g, 1.0, 1.65, 0.05, 0, 1.72, '#ffe5b0', true);
      awning(g, 2.35, 1.0, 2.75, 0.08, '#c47746', '#f4e6c6');
      plaque(g, mark, 1.35, 1.0, 3.6, 0.16);
      hangSign(g, -2.35, 2.55, 0, (c) => {
        disc(c, '#c47746', 7, 9, 4);
        disc(c, '#fff6dc', 9, 6, 2);
        rect(c, GOLD, 11, 5, 3, 2);
        rect(c, INK, 4, 11, 6, 2);
      });
      // Tally sign above the studio door.
      const tally = PL(g, art(28, 10, (c) => {
        rect(c, '#5c1f14', 0, 0, 28, 10);
        text(c, 'PRACTICE', 14, 6, '#fff6dc', 5);
      }, false), 1.05, 0.38, -1.25, 2.48, 0.08);
      anim((t) => { tally.material.color.setScalar(Math.sin(t * 2.4) > -0.25 ? 1.45 : 0.65); });
      // Rooftop dovecote cupola with a sculpted finch perched out front.
      const cote = G(g, 0, 4.9, -2.1);
      B(cote, '#f1e5ca', 1.15, 0.9, 1.0, 0, 0.45, 0);
      roof(cote, 1.25, 1.1, 0.65, '#3b5b5c', 0.9);
      C(cote, INK, 0.18, 0.18, 0.06, 0, 0.48, 0.52, 12).rotation.x = Math.PI / 2;
      B(cote, WOOD, 0.12, 0.08, 0.42, 0, 0.28, 0.66);
      const roofFinch = G(cote, 0, 0.42, 0.78);
      S(roofFinch, '#c47746', 0.18, 0, 0.12, 0, 0.95, 1.0, 1.2);
      S(roofFinch, '#486073', 0.14, 0, 0.28, 0.1);
      N(roofFinch, GOLD, 0.055, 0.16, 0, 0.26, 0.26, 6).rotation.x = Math.PI / 2;
      B(roofFinch, '#486073', 0.1, 0.05, 0.24, 0, 0.09, -0.22).rotation.x = 0.28;
      anim((t) => {
        roofFinch.rotation.y = Math.sin(t * 1.4) * 0.45;
        roofFinch.position.y = 0.42 + Math.abs(Math.sin(t * 3.2)) * 0.04;
      });
      // Left-side rehearsal mic with pulsing acoustic rings (clear of the +x exhibit).
      const mic = G(g, -2.35, 0, 1.75, 0.42);
      C(mic, INK, 0.34, 0.42, 0.1, 0, 0.05, 0, 12);
      C(mic, '#5a5a6a', 0.05, 0.05, 1.45, 0, 0.78, 0, 8);
      S(mic, '#e8e2d5', 0.22, 0, 1.62, 0, 0.9, 1.35, 0.9);
      for (let i = 0; i < 3; i++) R(mic, GOLD, 0.23, 0.02, 0, 1.48 + i * 0.14, 0).rotation.x = Math.PI / 2;
      const waves = [0, 1, 2].map(() => {
        const ring = add(mic, new T.TorusGeometry(0.28, 0.025, 5, 16), glass('#ffd98a', 0.8), 0, 1.62, 0.3);
        ring.castShadow = false;
        return ring;
      });
      anim((t) => waves.forEach((r, i) => {
        const k = (t * 0.65 + i / 3) % 1;
        r.position.z = 0.28 + k * 0.85;
        r.scale.setScalar(0.45 + k * 1.35);
        r.material.opacity = (1 - k) * 0.75;
      }));
      // Acoustic timber slats beside the window and a planter under the sill.
      for (let i = 0; i < 4; i++) B(g, '#b87648', 0.1, 1.25, 0.08, 2.25 + i * 0.16, 1.6, 0.06);
      planter(g, 1.0, 0.35, 1.45);
      K.batchScenery(g);
      bush(g, -2.85, 0.4, 0.48);
      return 6.4;
    },

    // LikeSo: a live-preview prototype workshop where visitors try feature ideas in chat.
    likeso(lot, mark, blockScenery) {
      const g = G(lot);
      block(g, 5.2, 3.1, 4.2, 'plaster', '#eef0e8', '#7d9296');
      hip(g, 5.2, 4.2, 1.7, '#3e7382', 3.1);
      block(g, 5.26, 0.3, 4.26, 'stone', '#c8c7be', '#92968f', 0, 0, 0.03);
      door(g, 1.45, '#c47746', 0.05, 1.12);
      win(g, -0.95, 1.6, 0.05, 0, 1.78, '#e8f6f5', true);
      awning(g, 2.5, -0.95, 2.72, 0.08, '#4c8696', '#f4ebd4');
      plaque(g, mark, 1.35, -0.95, 3.58, 0.16);
      hangSign(g, 2.4, 2.55, 0, (c) => {
        disc(c, INK, 7, 6, 4);
        disc(c, '#bfe6ff', 7, 6, 2.5);
        line(c, GOLD, 10, 9, 13, 12, 2);
      });
      // Rooftop drafting skylight with turning brass dividers.
      const lantern = G(g, 0, 4.7, -2.1);
      B(lantern, '#eef0e8', 1.25, 0.55, 1.05, 0, 0.28, 0);
      B(lantern, glass('#bfe6ff', 0.5), 1.05, 0.36, 0.85, 0, 0.28, 0);
      hip(lantern, 1.38, 1.18, 0.48, '#3e7382', 0.55);
      const compass = G(lantern, 0, 1.1, 0);
      C(compass, GOLD, 0.035, 0.035, 0.55, 0, 0.28, 0, 6);
      tilt(B(compass, GOLD, 0.05, 0.62, 0.05, -0.14, 0.5, 0), 0, 0, -0.28);
      tilt(B(compass, GOLD, 0.05, 0.62, 0.05, 0.14, 0.5, 0), 0, 0, 0.28);
      anim((t) => { compass.rotation.y = t * 0.55; });
      // Right-side yard: storefront before/after easel and Team Inbox postbox (clear of -x exhibit).
      const board = G(g, 2.35, 0, 1.65, -0.45);
      B(board, DWOOD, 0.08, 1.85, 0.08, -0.62, 0.92, -0.12).rotation.x = 0.14;
      B(board, DWOOD, 0.08, 1.85, 0.08, 0.62, 0.92, -0.12).rotation.x = 0.14;
      B(board, DWOOD, 1.54, 1.06, 0.07, 0, 1.32, 0);
      PL(board, art(32, 20, (c) => {
        rect(c, '#213a42', 0, 0, 16, 20);
        rect(c, '#f6eed9', 16, 0, 16, 20);
        rect(c, '#70b8c4', 2, 3, 12, 3);
        rect(c, '#4c8696', 18, 3, 12, 3);
        rect(c, '#d8e9e8', 2, 9, 10, 8);
        rect(c, '#c47746', 18, 9, 11, 8);
      }), 1.4, 0.92, 0, 1.32, 0.045);
      const seam = G(board, 0, 1.32, 0.065);
      B(seam, GOLD, 0.05, 0.96, 0.04, 0, 0, 0);
      S(seam, GOLD, 0.09, 0, 0, 0.02);
      anim((t) => { seam.position.x = Math.sin(t * 1.1) * 0.52; });
      // Team inbox postbox with popping flag.
      const inbox = G(g, 1.65, 0, 2.75, -0.25);
      B(inbox, DWOOD, 0.1, 0.95, 0.1, 0, 0.48, 0);
      B(inbox, '#3e7382', 0.44, 0.34, 0.56, 0, 1.05, 0);
      B(inbox, '#fffaf0', 0.36, 0.06, 0.18, 0, 1.12, 0.32);
      const flagArm = G(inbox, 0.24, 1.08, 0.06);
      B(flagArm, GOLD, 0.04, 0.36, 0.08, 0, 0.18, 0);
      B(flagArm, RED, 0.04, 0.12, 0.18, 0, 0.32, 0.08);
      anim((t) => { flagArm.rotation.x = Math.max(0, Math.sin(t * 0.9 + 0.6)) * -1.35; });
      planter(g, -0.95, 0.35, 1.5);
      K.batchScenery(g);
      bush(g, 2.95, 0.4, 0.46);
      if (blockScenery) blockScenery(1.65, 2.75, 0.48);
      return 5.8;
    },
  };

  return { BUILD, update: updateSmoke };
})();
