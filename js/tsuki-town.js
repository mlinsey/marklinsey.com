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

  // A thick shape whose front and back edges are rounded over, with soft shading round the bend.
  const plump = (shape, depth, round, steps) => {
    const geo = new T.ExtrudeGeometry(shape, { depth: depth - 2 * round, bevelThickness: round, bevelSize: round, bevelOffset: -round, bevelSegments: steps, curveSegments: 8 });
    geo.translate(0, 0, round - depth / 2);
    const { position, normal } = geo.attributes, bends = new Map(), corner = [0, 1, 2].map(() => new T.Vector3());
    const at = i => Array.from({ length: 3 }, (_, k) => Math.round(position.array[i * 3 + k] * 500)).join();
    for (let i = 0; i < position.count; i += 3) {
      corner.forEach((v, k) => v.fromBufferAttribute(position, i + k));
      const [a, b, c] = corner, out = b.sub(a).cross(c.sub(a));
      // The flat faces win, so they stay flat.
      if (Math.abs(normal.getZ(i)) > .999) out.set(0, 0, Math.sign(normal.getZ(i)) * 1e3);
      for (let k = 0; k < 3; k++) bends.set(at(i + k), (bends.get(at(i + k)) || new T.Vector3()).add(out));
    }
    for (let i = 0; i < position.count; i++) normal.setXYZ(i, ...bends.get(at(i)).normalize().toArray());
    return geo;
  };

  // Every shop stands on two round colliders. These cover the corners and the back wall they miss.
  const square = (reserve, half, rear, front = 0) => {
    for (const s of [-1, 1]) for (const z of [rear + .6, front - .6]) reserve(s * (half - .6), z, .6);
    reserve(0, rear + .6, .6);
  };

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

    // Lantern Reader: a street lantern big enough to read in.
    'lantern-reader'(g, mark, blockScenery) {
      const brass = '#e3a647', bronze = '#a9672f', iron = '#3a5148';
      const stones = ['#e2c996', '#d4b985', '#edd8aa', '#c8ac7a'], copper = ['#6cc0a6', '#7dcfb3', '#5fb29a', '#8fdac0', '#74c6ac'];
      const MID = -.15, BACK = -1.95, FOOT = .5, SILL = .8, EAVE = 3.35, LOW = 1.6, HIGH = 2.3;
      const body = still(G(g, MID, 0, BACK));
      // Everything has six sides. The first one faces the street.
      const corner = (i, r) => { const a = (i - .5) * Math.PI / 3; return [Math.sin(a) * r, Math.cos(a) * r]; };
      const at = (i, u, r, y) => { const [x0, z0] = corner(i, r), [x1, z1] = corner(i + 1, r); return [x0 + (x1 - x0) * u, y, z0 + (z1 - z0) * u]; };
      // A moulding, stone or tile along part of one side. Its section is [radius, height] points, up the outside first.
      const run = (paint, i, u0, u1, section) => {
        const points = [], end = (u, k) => at(i, u, ...section[k]);
        section.forEach((_, k) => { const n = (k + 1) % section.length; points.push(end(u0, k), end(u1, k), end(u1, n), end(u0, k), end(u1, n), end(u0, n)); });
        for (let k = 1; k < section.length - 1; k++) points.push(end(u0, 0), end(u0, k), end(u0, k + 1), end(u1, 0), end(u1, k + 1), end(u1, k));
        const geo = new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(points.flat(), 3));
        geo.computeVertexNormals();
        return add(body, geo, mat(paint));
      };
      const ring = (paint, section) => { for (let i = 0; i < 6; i++) run(paint, i, 0, 1, section); };
      // A bar up one of the six corners, between two [radius, height] points.
      const strut = (paint, i, w, d, [r0, y0], [r1, y1]) => {
        const post = still(G(body, 0, 0, 0, (i - .5) * Math.PI / 3));
        B(post, paint, w, Math.hypot(r1 - r0, y1 - y0) + .03, d, 0, (y0 + y1) / 2, (r0 + r1) / 2).rotation.x = Math.atan2(r1 - r0, y1 - y0);
      };

      // Two courses of stone, and steps up to the door.
      for (const [r, y, n] of [[2.42, 0, 5], [2.08, FOOT / 2, 4]]) {
        for (let i = 0; i < 6; i++) for (let j = 0; j < n; j++) {
          run(stones[(i * 3 + j * 7 + n) % 4], i, j / n + .008, (j + 1) / n - .008, [[r, y], [r, y + .21], [r - .04, y + .25], [0, y + .25], [0, y]]);
        }
      }
      B(g, stones[2], 2, .13, .5, MID, .065, .32);
      B(g, stones[1], 1.8, .13, .4, MID, .315, 0);

      // The glass flares outward from a brass sill to the eaves.
      const flare = y => LOW + (HIGH - LOW) * (y - SILL) / (EAVE - SILL);
      ring(iron, [[1.88, FOOT], [1.88, .58], [1.74, .67], [0, .67], [0, FOOT]]);
      ring(brass, [[1.76, .67], [1.8, .73], [1.7, SILL + .05], [1.1, SILL + .05], [1.1, .67]]);
      const panes = (quads, paint) => {
        const spots = [], uvs = [];
        for (const [i, inset, ...square] of quads) for (const k of [0, 1, 2, 0, 2, 3]) {
          const [u, y] = square[k];
          spots.push(...at(i, u, flare(y) - inset, y)); uvs.push(u, (y - SILL) / (EAVE - SILL));
        }
        const geo = new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(spots, 3)).setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
        geo.computeVertexNormals();
        const m = add(body, geo, paint); m.castShadow = m.receiveShadow = false; return m;
      };
      const [canvas, wash] = window.Play.kit.canvasOf(128, 160);
      const fall = wash.createLinearGradient(0, 0, 0, 160);
      fall.addColorStop(0, '#f0b765'); fall.addColorStop(.5, '#ffe0a0'); fall.addColorStop(1, '#eda850');
      wash.fillStyle = fall; wash.fillRect(0, 0, 128, 160);
      const flame = wash.createRadialGradient(64, 84, 4, 64, 84, 82);
      flame.addColorStop(0, '#fffbe6'); flame.addColorStop(.4, '#fff0c4cc'); flame.addColorStop(1, '#fff0c400');
      wash.fillStyle = flame; wash.fillRect(0, 0, 128, 160);
      const light = new T.MeshBasicMaterial({ map: K.pixelTexture(canvas), alphaTest: .5 });
      const six = [0, 1, 2, 3, 4, 5];
      panes(six.map(i => [i, .34, [0, SILL], [1, SILL], [1, EAVE], [0, EAVE]]), light);
      panes(six.flatMap(i => [[i, .03, [.12, 1.5], [.3, 1.5], [.62, 3.1], [.44, 3.1]], [i, .03, [.4, 1.5], [.46, 1.5], [.78, 3.1], [.72, 3.1]]]), glass('#ffffff', .24));
      const day = new T.Color(.96, .92, .82), dusk = new T.Color(1.12, .97, .7);
      anim(t => { light.color.lerpColors(day, dusk, getAtm().uDusk.value).multiplyScalar(1 + .025 * Math.sin(t * 2.3) + .015 * Math.sin(t * 5.1)); });

      // Dark bars between brass posts, with the day's papers and a shelf of books behind them.
      const lean = Math.atan2((HIGH - LOW) * .866, EAVE - SILL), LONG = Math.hypot((HIGH - LOW) * .866, EAVE - SILL);
      const bindings = ['#9c3f35', '#2f6b67', '#c07a35', '#5b4468', '#38597d'];
      for (let i = 0; i < 6; i++) {
        const side = still(G(body, 0, 0, 0, i * Math.PI / 3));
        const leaf = still(G(side, 0, SILL, LOW * .866));
        leaf.rotation.x = lean;
        const half = y => (LOW + (HIGH - LOW) * y / LONG) / 2;
        for (const [y, h] of [[.95, .12], [1.85, .1]]) B(leaf, iron, half(y) * 2, h, .13, 0, y, 0);
        strut(brass, i, .22, .22, [LOW + .02, SILL - .05], [HIGH + .02, EAVE]);
        if (!i) { B(leaf, iron, .1, .6, .12, 0, LONG - .3, 0); continue; }
        B(leaf, iron, .1, LONG, .12, 0, LONG / 2, 0);
        const hand = i % 2 ? 1 : -1;
        for (let k = 0; k < 4 + i % 3; k++) B(leaf, k % 3 ? '#f1e2bf' : '#d8c08f', .56 - k * 7 % 3 * .03, .1, .2, -hand * .37 + (k * 5 % 3 - 1) * .02, .1 + k * .105, -.16);
        for (let k = 0; k < 3 + i % 2; k++) B(leaf, bindings[(i + k) % 5], .5 - k * .05, .12, .2, hand * .38, .1 + k * .125, -.16);
        for (let k = 0; k < 5; k++) { const h = .32 + (k * 5 + i * 3) % 4 * .06; B(leaf, bindings[(i * 2 + k) % 5], .12, h, .2, hand * (.78 - k * .135), 1.01 + h / 2, -.16); }
      }

      // Brass cornice, dentils and a copper gutter.
      ring(brass, [[2.33, EAVE - .06], [2.44, EAVE - .02], [2.44, EAVE + .1], [2.6, EAVE + .22], [1.7, EAVE + .22], [1.7, EAVE - .06]]);
      for (let i = 0; i < 6; i++) for (let j = 0; j < 7; j++) run(bronze, i, (j + .3) / 7, (j + .7) / 7, [[2.52, EAVE + .01], [2.54, EAVE + .13], [2.4, EAVE + .13], [2.4, EAVE + .01]]);
      ring(copper[2], [[2.64, EAVE + .18], [2.8, EAVE + .23], [2.84, EAVE + .33], [1.7, EAVE + .33], [1.7, EAVE + .18]]);
      // The roof sweeps up in rows of copper tiles, with a brass rib on each corner.
      const sweep = t => [.62 + 2.18 * (1 - t) ** 1.6, EAVE + .3 + 1.35 * t];
      for (let row = 0; row < 7; row++) {
        const [r0, y0] = sweep(row / 7), [r1, y1] = sweep((row + 1) / 7), n = Math.max(2, Math.round(r0 / .42));
        C(body, copper[2], r1, r0, y1 - y0, 0, (y0 + y1) / 2, 0, 6).rotation.y = Math.PI / 6;
        for (let i = 0; i < 6; i++) {
          for (let j = 0; j <= n; j++) {
            const a = Math.max(0, j - row % 2 / 2), b = Math.min(n, j + 1 - row % 2 / 2);
            if (b > a) run(copper[(row * 3 + i * 5 + j * 7 + (j * j + row) % 3) % 5], i, a / n + .008, b / n - .008, [[r0 + .05, y0 - .02], [r0 + .08, y0 + .08], [r1, y1 + .06], [r1 - .02, y1 - .03]]);
          }
          strut(brass, i, .15, .13, [r0 + .1, y0 + .06], [r1 + .06, y1 + .08]);
        }
      }
      // A lit vent, a little cap, and the ring to carry it by.
      const TOP = EAVE + 1.65;
      ring(brass, [[.74, TOP - .05], [.78, TOP + .05], [0, TOP + .05], [0, TOP - .05]]);
      C(body, glow('#ffd987'), .48, .48, .32, 0, TOP + .19, 0, 6).rotation.y = Math.PI / 6;
      for (let i = 0; i < 6; i++) strut(iron, i, .12, .12, [.53, TOP + .04], [.53, TOP + .36]);
      const cap = [[.88, TOP + .34], [.52, TOP + .48], [.26, TOP + .64], [.09, TOP + .82]];
      ring(brass, [[.84, TOP + .3], [.91, TOP + .37], [0, TOP + .37], [0, TOP + .3]]);
      for (let k = 0; k < 3; k++) {
        const [r0, y0] = cap[k], [r1, y1] = cap[k + 1];
        for (let i = 0; i < 6; i++) { run(copper[(k + i) % 5], i, 0, 1, [[r0, y0], [r1, y1], [0, y1], [0, y0]]); strut(brass, i, .09, .08, [r0 + .02, y0 + .03], [r1 + .02, y1 + .03]); }
      }
      S(body, brass, .14, 0, TOP + .87, 0);
      const handle = R(body, brass, .32, .07, 0, TOP + 1.28, 0); handle.rotation.y = .5;

      // The door stands upright in the leaning glass, under the picture sign.
      const porch = still(G(g, MID, FOOT, -.12));
      B(porch, iron, 1.5, 1.95, .7, 0, .97, -.37);
      door(porch, 0, '#c04a30', .02, .95);
      for (const x of [-.66, .66]) { B(porch, brass, .19, 1.88, .2, x, .94, .04); B(porch, bronze, .27, .15, .28, x, .075, .06); }
      B(porch, brass, 1.76, .17, .36, 0, 1.94, .08);
      B(porch, brass, .64, .62, .05, 0, 1.36, .03);
      const peep = PL(porch, light, .52, .5, 0, 1.36, .062);
      B(porch, brass, .05, .5, .03, 0, 1.36, .07);
      plaque(porch, mark, .72, 0, 2.38, .16, 0, brass).rotation.x = lean;
      // Its light reaches out over the paving at dusk.
      const shine = K.lanternHalo(6.4, '#ffd98a', .4), spill = K.lanternHalo(3.6, '#ffcf7d', 1.9);
      shine.position.set(MID, 2.4, BACK); spill.position.set(MID, 2.6, .5);
      g.add(shine, spill);
      if (blockScenery) blockScenery(MID, -.35, .9);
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
      const news = G(g, -2.95, 0, 1.7, .42);
      news.scale.setScalar(.74);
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
      // The reading desk clears this corner when it arrives.
      bench(g, 2.3, 1.7, -0.5);
      lamp(g, 3.0, 2.9, 2.2);
      if (blockScenery) blockScenery(3.0, 2.9, 0.28);
      bush(g, -2.9, 0.5, 0.5);
      K.batchScenery(g, undefined, false);
      return 6.6;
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
      mast.scale.setScalar(.7);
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
      K.batchScenery(g, undefined, false);
      return 9;
    },

    // ownthread: a sewing machine big enough to be the tailor's shop.
    ownthread(lot, mark, blockScenery) {
      square(blockScenery, 2.88, -4.5, .25);
      const BED = 2.84, MID = -1.75, FACE = .9, NEEDLE = -1.5;
      const emerald = '#13694f', gold = '#f2b844', oak = '#8d4f2e', honey = '#d99a55', birch = '#f3d19a', cream = '#fff0d2', coral = '#e2604a', steel = '#dfe7ea';
      // The oak case is the shop. The machine stands on it and lands a moment later when the town pops up.
      const g = G(lot), top = G(lot, 0, BED, 0), panes = [];
      const pane = (geo, x, y, z, ry, s = 1) => panes.push([geo, new T.Matrix4().makeRotationY(ry).setPosition(x, y, z).multiply(new T.Matrix4().makeScale(s, s, s))]);
      const card = new T.PlaneGeometry(.95, 1.07);

      // Wooden spools wound with thread. Four pairs hold up the corners and the big one feeds the needle.
      const spool = (parent, x, y, z, r, h, thread, ridges, sides) => {
        const rim = h * .13, wound = [];
        for (let i = 0; i <= ridges * 2; i++) wound.push(new T.Vector2(r * (i % 2 ? .84 : .74), rim + (h - 2 * rim) * i / ridges / 2));
        add(parent, new T.LatheGeometry(wound, sides), mat(thread), x, y, z);
        for (const v of [rim / 2, h - rim / 2]) C(parent, birch, r, r, rim, x, y + v, z, sides);
      };
      block(g, 5.2, 2.5, 4.2, 'plank', '#d08f56');
      [coral, gold, '#2f8f86', cream].forEach((c, i) => {
        const x = i % 2 ? 2.58 : -2.58, z = i < 2 ? -.04 : -4.16;
        spool(g, x, .34, z, .3, .97, c, 4, 14);
        spool(g, x, 1.31, z, .3, .97, [cream, '#2f8f86', gold, coral][i], 4, 14);
      });
      // A stone foot, a tape measure for a frieze, and drawers down both sides.
      const wall = (ry, w, d) => still(G(g, Math.sin(ry) * d, 0, Math.cos(ry) * d - 2.1, ry));
      [[0, 5.2, 2.1], [Math.PI / 2, 4.2, 2.6], [Math.PI, 5.2, 2.1], [-Math.PI / 2, 4.2, 2.6]].forEach(([ry, w, d], side) => {
        const face = wall(ry, w, d), n = Math.round(w / .58);
        for (let i = 0; i <= n; i++) {
          const x = (i - n / 2) * w / n;
          if (side || Math.abs(x - .72) > .8) B(face, ['#cdbd9c', '#bdab8a', '#d9c9a8'][(i + side) % 3], w / n - .03, .34 + (i % 2) * .05, .32, x, .17, .06);
        }
        B(face, '#ffdb7d', w + .16, .24, .1, 0, 2.37, .05);
        for (let i = 1; i < w / .2; i++) B(face, oak, .05, i % 3 ? .09 : .17, .03, i * .2 - w / 2, i % 3 ? 2.445 : 2.405, .1);
      });
      for (const side of [-1, 1]) {
        const face = wall(side * Math.PI / 2, 4.2, 2.6);
        pane(card, side * 2.68, 1.4, -.98 , side * Math.PI / 2, 1.2);
        const at = side * -1.12, chest = side * .85;
        for (const x of [-.62, .62]) B(face, cream, .1, 1.36, .12, at + x, 1.4, .08);
        for (const y of [.74, 2.06]) B(face, cream, 1.42, .12, .18, at, y, .1);
        B(face, oak, 1.72, 1.72, .1, chest, 1.24, .04);
        for (let i = 0; i < 3; i++) {
          const out = i === 1 ? .26 : 0;
          B(face, honey, 1.52, .48, .14 + out, chest, .68 + i * .55, .1 + out / 2);
          for (const x of [-.4, .4]) S(face, gold, .075, chest + x, .68 + i * .55, .2 + out);
        }
        B(face, side < 0 ? coral : '#2f8f86', .6, .34, .05, chest + .1, 1.2, .39);
      }
      for (const x of [-1.4, 1.4]) pane(card, x, 1.35, -4.3, Math.PI, 1.3);

      // The shop window, with the lamps on over the rail.
      const shop = art(380, 260, c => {
        rect(c, '#ffc766', 0, 0, 380, 260); rect(c, '#ffdf96', 0, 40, 380, 120); rect(c, '#c97a3f', 0, 206, 380, 54);
        rect(c, '#9a5530', 24, 52, 332, 6);
        const shirt = (x, c1, c2, long) => {
          line(c, '#7a452c', x, 55, x, 66, 3);
          c.fillStyle = c1; c.beginPath();
          for (const [dx, y] of [[-12, 66], [12, 66], [40, 86], [30, 106], [22, 98], [long ? 34 : 23, long ? 188 : 158], [long ? -34 : -23, long ? 188 : 158], [-22, 98], [-30, 106], [-40, 86]]) c.lineTo(x + dx, y);
          c.fill(); disc(c, c2, x, 66, 9); for (let i = 0; i < 3; i++) disc(c, c2, x, 90 + i * 20, 3);
        };
        shirt(75, '#d9553f', '#fff0d2'); shirt(152, '#1d7a5e', '#f2b844', true); shirt(230, '#fff3da', '#d9553f'); shirt(306, '#35869a', '#fff0d2', true);
        for (let i = 0; i < 9; i++) rect(c, ['#d9553f', '#1d7a5e', '#fff0d2', '#35869a', '#f2b844'][i % 5], 18 + Math.floor(i / 3) * 122, 194 + i % 3 * 13, 100, 11);
      }, false);
      PL(g, shop, 1.9, 1.3, NEEDLE, 1.4, .06);
      for (const x of [-1, -.33, .33, 1]) B(g, cream, Math.abs(x) < 1 ? .06 : .14, 1.36, .16, NEEDLE + x, 1.4, .1);
      for (const [y, h] of [[.72, .14], [1.72, .06], [2.1, .14]]) B(g, cream, 2.14, h, .18, NEEDLE, y, .1);
      planter(G(g, NEEDLE, .3, .3), 0, 0, 1.5);
      // The door.
      door(g, .72, '#d4573f', .09, 1.1);
      for (const x of [.03, 1.41]) B(g, cream, .15, 2.12, .2, x, 1.06, .1);
      B(g, cream, 1.7, .16, .26, .72, 2.14, .12);

      // Enamel, with its corners rounded over.
      const slab = (w, d, r) => {
        const s = new T.Shape(), x = w / 2, y = d / 2;
        s.moveTo(x - r, -y); s.absarc(x - r, r - y, r, -Math.PI / 2, 0); s.absarc(x - r, y - r, r, 0, Math.PI / 2);
        s.absarc(r - x, y - r, r, Math.PI / 2, Math.PI); s.absarc(r - x, r - y, r, Math.PI, Math.PI * 1.5); s.closePath(); return s;
      };
      add(g, plump(slab(5.76, 4.7, .4), .3, .11, 3), mat(emerald), 0, BED - .15, -2.1).rotation.x = Math.PI / 2;
      add(g, plump(slab(5.6, 4.54, .4), .1, .04, 1), mat(gold), 0, BED - .31, -2.1).rotation.x = Math.PI / 2;
      const body = new T.Shape();
      body.moveTo(2.5, -.4); body.lineTo(2.5, .05);
      for (const p of [[2.36, .2, 2.3, .4, 2.3, .8], [2.3, 1, 2.3, 1.6, 2.3, 1.9], [2.3, 2.5, 2.05, 2.78, 1.5, 2.78], [.8, 2.78, .2, 2.58, -.5, 2.58], [-.8, 2.58, -1.2, 2.58, -1.5, 2.58],
        [-2, 2.58, -2.2, 2.35, -2.2, 1.9], [-2.2, 1.6, -2.2, 1.4, -2.2, 1.14], [-2.2, .92, -2.06, .78, -1.84, .78], [-1.6, .78, -1.4, .78, -1.16, .78], [-.92, .78, -.82, .92, -.8, 1.1],
        [-.78, 1.34, -.62, 1.44, -.4, 1.44], [-.1, 1.44, .2, 1.44, .5, 1.44], [.85, 1.44, 1.05, 1.24, 1.05, .9], [1.05, .4, .98, .2, .8, .05]]) body.bezierCurveTo(...p);
      body.lineTo(.8, -.4); body.closePath();
      add(top, plump(body, 2 * FACE, .26, 4), mat(emerald), 0, 0, MID);
      // Gold leaf: a line that follows the edge, and scrolls curled between the round windows.
      const edge = body.getPoints(8).slice(0, -1);
      const inset = by => edge.map(({x, y}, i) => {
        const a = edge[(i || edge.length) - 1], b = edge[(i + 1) % edge.length], l = Math.hypot(b.x - a.x, b.y - a.y);
        return new T.Vector2(x - (b.y - a.y) / l * by, y + (b.x - a.x) / l * by);
      });
      const outer = inset(.26), inner = inset(.34), leaf = new T.BufferGeometry(), gilt = [];
      for (const side of [1, -1]) for (let i = 1; i < edge.length; i++) {
        const [a, b, c, d] = [outer[i - 1], outer[i], inner[i], inner[i - 1]];
        for (const {x, y} of side > 0 ? [a, b, c, a, c, d] : [a, c, b, a, d, c]) gilt.push(x, y, side * (FACE + .015));
      }
      leaf.setAttribute('position', new T.Float32BufferAttribute(gilt, 3));
      leaf.computeVertexNormals();
      add(top, leaf, mat(gold), 0, 0, MID);
      const scroll = (parent, x, y, z, size, turn, flip = 1, r = .036) => {
        const points = [];
        for (let i = -16, u = 0, v = 0; i <= 16; i++) {
          const a = flip * 5.2 * (i / 16) ** 3;
          points.push(new T.Vector3(u, v, 0)); u += Math.cos(a) * size; v += Math.sin(a) * size;
        }
        const mid = points[16].clone(); for (const p of points) p.sub(mid);
        const curl = add(parent, new T.TubeGeometry(new T.CatmullRomCurve3(points), 30, r, 5), mat(gold), x, y, z);
        curl.rotation.z = turn;
        for (const i of [0, 32]) S(curl.parent, gold, r * 1.9, ...points[i].applyAxisAngle(new T.Vector3(0, 0, 1), turn).add(curl.position).toArray());
      };
      const port = new T.CircleGeometry(.4, 28);
      for (let i = 0, uv = port.attributes.uv; i < uv.count; i++) uv.setXY(i, .5 + (uv.getX(i) - .5) * .68, .507 + (uv.getY(i) - .5) * .56);
      for (const side of [1, -1]) {
        const face = still(G(top, 0, 0, MID + side * FACE, side < 0 ? Math.PI : 0));
        for (const x of [-.38, 1.68]) {
          pane(port, x, BED + 2, MID + side * (FACE + .03), side < 0 ? Math.PI : 0);
          R(face, gold, .42, .075, side * x, 2, .03);
          R(face, emerald, .51, .05, side * x, 2, .01);
        }
        for (const flip of [-1, 1]) {
          scroll(face, side * .65 + flip * .1, 2.02, .03, .05, flip * Math.PI / 2, -flip);
        }
      }
      // The spool on its pin, and the thread down to the needle.
      C(top, '#b23f33', .62, .62, .1, .72, 2.72, MID, 24);
      spool(top, .72, 2.76, MID, .72, 1.35, coral, 8, 24);
      C(top, gold, .07, .07, .24, .72, 4.2, MID); S(top, gold, .13, .72, 4.36, MID);

      // The handwheel turns once for every three stitches.
      C(top, gold, .5, .42, .34, 2.4, 1.9, MID, 20).rotation.z = Math.PI / 2;
      const wheel = G(top, 2.74, 1.9, MID);
      R(wheel, gold, 1, .12, 0, 0, 0).rotation.y = Math.PI / 2;
      for (let i = 0; i < 6; i++) B(wheel, gold, .1, .84, .16, 0, .52 * Math.cos(i * Math.PI / 3), .52 * Math.sin(i * Math.PI / 3)).rotation.x = i * Math.PI / 3;
      C(wheel, coral, .24, .3, .3, .02, 0, 0, 16).rotation.z = -Math.PI / 2;
      C(wheel, oak, .13, .1, .34, .24, .82, 0, 12).rotation.z = -Math.PI / 2;
      const bar = G(top, NEEDLE, 0, MID);
      C(bar, steel, .1, .1, .8, 0, .78, 0, 12); C(bar, gold, .16, .16, .18, 0, .4, 0, 12);
      N(bar, steel, .07, .34, 0, .16, 0, 8).rotation.x = Math.PI;
      anim(t => { wheel.rotation.x = t * .8; bar.position.y = .14 - .13 * Math.cos(t * 2.4); });
      // The presser foot.
      C(top, steel, .08, .08, .7, NEEDLE + .3, .55, MID - .1, 10);
      for (const x of [-.13, .13]) B(top, steel, .15, .07, .6, NEEDLE + x, .09, MID + .1);
      B(top, steel, .52, .12, .2, NEEDLE + .06, .13, MID - .18);

      // Striped cloth comes off the bolt, under the needle and out over the window as the awning.
      const run = [[-3.72, .05], [-3.2, .04], [-1.75, .04], [-1, .04], [-.7, .09], [-.4, .04], [-.1, .07], [.16, .05], [.3, -.03], [.55, -.2], [.85, -.4], [1.14, -.52]];
      const cloth = [], dye = [], stripes = 7, wide = 2.3;
      for (let i = 0; i < stripes; i++) {
        const x0 = NEEDLE + wide * (i / stripes - .5), x1 = x0 + wide / stripes, tint = new T.Color(i % 2 ? cream : coral);
        const quad = (a, b, c, d) => { cloth.push(...a, ...b, ...c, ...a, ...c, ...d); for (let k = 0; k < 6; k++) dye.push(tint.r, tint.g, tint.b); };
        for (let j = 1; j < run.length; j++) {
          const [z0, y0] = run[j - 1], [z1, y1] = run[j];
          quad([x0, y0, z0], [x0, y1, z1], [x1, y1, z1], [x1, y0, z0]);
        }
        const [z, y] = run[run.length - 1], mid = (x0 + x1) / 2;
        quad([x0, y, z], [x0, y - .14, z], [mid, y - .24, z + .03], [x1, y, z]);
        quad([x1, y, z], [mid, y - .24, z + .03], [x1, y - .14, z], [x1, y, z]);
      }
      const sheet = new T.BufferGeometry();
      sheet.setAttribute('position', new T.Float32BufferAttribute(cloth, 3));
      sheet.setAttribute('color', new T.Float32BufferAttribute(dye, 3));
      sheet.computeVertexNormals();
      add(top, sheet, K.toon({ vertexColors: true, side: T.DoubleSide }));
      for (let i = 0; i < stripes; i++) C(top, i % 2 ? cream : coral, .3, .3, wide / stripes, NEEDLE + wide * ((i + .5) / stripes - .5), .33, -3.75, 16).rotation.z = Math.PI / 2;
      C(top, birch, .12, .12, wide + .3, NEEDLE, .33, -3.75, 10).rotation.z = Math.PI / 2;

      add(g, K.fuse(panes), K.WINDOW(cream, true)).castShadow = false;
      plaque(top, mark, .62, 1.68, .95, MID + FACE + .02, 0, gold);
      // Dress forms; one turns on its stand.
      const forms = [
        window.TownModels.place(g, 'LinenForm', -2.5, 0, 1.2),
        window.TownModels.place(g, 'OchreForm', -1.7, 0, 2.3),
      ];
      anim((t) => { forms[0].rotation.y = t * 0.5; forms[1].rotation.y = Math.sin(t * 0.6) * 0.5; });
      // Bolts of cloth.
      [coral, '#2f8f86', gold].forEach((c, i) => {
        const x = -2.9 + i * .34 - (i > 1 ? .51 : 0), y = i > 1 ? .46 : .17;
        C(g, c, .17, .17, .92, x, y, 2.9, 14).rotation.x = Math.PI / 2;
        C(g, birch, .07, .07, 1.04, x, y, 2.9, 8).rotation.x = Math.PI / 2;
      });
      if (blockScenery) blockScenery(-2.2, 2.5, 0.85);
      // Button stepping stones.
      [[-0.8, 2.6, coral], [0.75, 1.9, '#2f8f86'], [-0.7, 1.2, gold]].forEach(([x, z, c]) => {
        C(g, c, .3, .3, .05, x, .03, z, 20);
        for (const [u, v] of [[-.08, -.08], [.08, -.08], [-.08, .08], [.08, .08]]) C(g, oak, .035, .035, .02, x + u, .055, z + v, 8);
      });
      for (const part of [g, top]) K.batchScenery(part, undefined, false);
      return 7.2;
    },

    // Espresso Map: a stovetop moka pot, big enough to sit down in.
    beanmap(lot, mark, reserve) {
      reserve(0, -4.15, .7);
      const g = G(lot);
      const copper = ['#df8248', '#d5763d', '#e58c52', '#cf7039'], shine = '#ffbd8a', deep = '#a4502b', brass = '#f4ae46', bakelite = '#4a3439', cream = '#fff0cf', teal = '#1f7a70', red = '#d9402f';
      // The pot has eight sides about MID. Side 0 faces the street, and they count round to the right.
      const MID = -2.3, TURN = Math.PI / 4, HALF = Math.tan(TURN / 2);
      const pot = (parent, rows, paints, gloss, x = 0, z = MID) => {
        // A polished streak runs up the left of every side.
        const strips = (gloss ? [[-1, -.88], [-.88, -.72], [-.72, 1]] : [[-1, 1]]).map(([a, b]) => {
          const spots = [], at = (u, [r, y]) => [u * r * HALF, y, r];
          for (let k = 1; k < rows.length; k++) {
            const [p, q, s, t] = [at(a, rows[k - 1]), at(b, rows[k - 1]), at(b, rows[k]), at(a, rows[k])];
            spots.push(...p, ...q, ...s, ...p, ...s, ...t);
          }
          const side = new T.BufferGeometry();
          side.setAttribute('position', new T.Float32BufferAttribute(spots, 3)); side.computeVertexNormals();
          return side;
        });
        for (let i = 0; i < 8; i++) strips.forEach((side, n) => { add(parent, side, mat(n === 1 ? gloss : paints[i % paints.length]), x, 0, z).rotation.y = i * TURN; });
      };
      const rod = (parent, paint, r, a, b) => {
        const m = C(parent, paint, r, r, 1, 0, 0, 0, 6), run = new T.Vector3().subVectors(b, a);
        m.position.addVectors(a, b).multiplyScalar(.5); m.scale.y = run.length();
        m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), run.normalize());
      };
      const corner = (i, [r, y], x = 0, z = MID) => new T.Vector3(x + Math.sin((i + .5) * TURN) * r / Math.cos(TURN / 2), y, z + Math.cos((i + .5) * TURN) * r / Math.cos(TURN / 2));
      // Rounded edges catch the light where two sides meet.
      const edges = (parent, rows, x, z) => {
        for (let i = 0; i < 8; i++) for (let k = 1; k < rows.length; k++) rod(parent, shine, .055, corner(i, rows[k - 1], x, z), corner(i, rows[k], x, z));
      };
      const LOWER = [[2.3, .3], [2.06, 2.62]], UPPER = [[1.5, 3.3], [2.24, 4.92]];
      // A frame lying flat on one side, leaning with the metal.
      const on = (i, y, [[r0, y0], [r1, y1]]) => {
        const lean = (r1 - r0) / (y1 - y0), r = r0 + lean * (y - y0), a = i * TURN;
        const f = still(G(g, Math.sin(a) * r, y, MID + Math.cos(a) * r, a));
        f.rotation.order = 'YXZ'; f.rotation.x = Math.atan(lean);
        return f;
      };

      // The water chamber, with a rolled foot and a sloping shoulder.
      const chamber = [...LOWER, [1.92, 2.8], [1.5, 2.9]];
      pot(g, chamber, copper, shine);
      edges(g, chamber);
      pot(g, [[2.28, .3], [2.4, .32], [2.4, .46], [2.27, .54]], [deep]);
      // It stands on a ring of stones, open at the front door.
      pot(g, [[2.34, 0], [2.34, .32], [2, .32]], ['#a99877']);
      for (let i = 0; i < 8; i++) {
        const f = still(G(g, 0, 0, MID, i * TURN));
        for (let k = 0; k < 4; k++) if (i || k % 3 === 0) B(f, ['#cdbd9c', '#bdab8a', '#d9c9a8'][(i + k) % 3], .47, .3, .28, (k - 1.5) * .5, .15, 2.38);
      }
      // A brass screw collar grips the waist.
      C(g, deep, 1.52, 1.52, .5, 0, 3.05, MID, 24);
      for (const y of [2.89, 3.24]) R(g, brass, 1.56, .085, 0, y, MID).rotation.x = Math.PI / 2;
      for (let i = 0; i < 20; i++) B(g, i % 2 ? brass : '#d98f35', .32, .24, .14, Math.sin(i * TURN / 2.5) * 1.55, 3.065, MID + Math.cos(i * TURN / 2.5) * 1.55, i * TURN / 2.5);
      // The flared top, with a rolled rim.
      pot(g, UPPER, copper, shine);
      edges(g, UPPER);
      pot(g, [[2.22, 4.88], [2.37, 4.92], [2.37, 5.08], [2.1, 5.1]], [deep]);

      // Arched windows, lit from inside, in proud cream frames.
      const arch = (w, h, r) => {
        const s = new T.Shape(); s.moveTo(-w, -h); s.lineTo(w, -h); s.lineTo(w, h - r);
        s.quadraticCurveTo(w * .8, h, 0, h); s.quadraticCurveTo(-w * .8, h, -w, h - r); s.closePath();
        return s;
      };
      const frame = arch(.47, .52, .27); frame.holes.push(arch(.385, .435, .22));
      const surround = new T.ExtrudeGeometry(frame, { depth: .1, bevelEnabled: false, curveSegments: 5 });
      const panes = [], within = (f, m) => { f.updateMatrix(); m.updateMatrix(); return [m, f.matrix.clone().multiply(m.matrix)]; };
      const lit = (i, y, s, wall) => {
        const f = on(i, y, wall);
        panes.push(within(f, win(f, 0, 0, .03, 0, s, cream, true)));
        add(f, surround, mat(cream)).scale.set(s, s, 1);
        B(f, brass, 1.12 * s, .11, .24, 0, -.52 * s, .1);
        return f;
      };
      const cafe = lit(1, 1.5, 1.25, LOWER);
      for (const i of [3, 5, 7]) lit(i, 1.5, 1.25, LOWER);
      for (const i of [1, 3, 4, 5, 7]) lit(i, 4.12, .92, UPPER);
      K.join(g, panes, panes[0][0].material, false);
      const shade = still(G(cafe, 0, .74, .04)); shade.scale.setScalar(.85);
      awning(shade, 1.75, 0, 0, 0, red, cream);

      // The front door, under a glowing fanlight.
      const porch = (r, top) => { const s = new T.Shape(); s.moveTo(-r, 0); s.lineTo(-r, top); s.absarc(0, top, r, Math.PI, 0, true); s.lineTo(r, 0); s.closePath(); return s; };
      const hoop = porch(.66, 1.64); hoop.holes.push(porch(.5, 1.64));
      add(g, new T.ExtrudeGeometry(porch(.6, 1.64), { depth: .42, bevelEnabled: false }), mat(teal), 0, 0, -.3);
      add(g, new T.ExtrudeGeometry(hoop, { depth: .55, bevelEnabled: false }), mat(cream), 0, 0, -.33);
      door(g, 0, teal, .13, .87);
      const lamps = [within(g, add(g, new T.CircleGeometry(.5, 12, 0, Math.PI), glow('#ffcf7a'), 0, 1.66, .13))];
      lamps[0][1] = lamps[0][0].matrix;
      for (const a of [-.9, 0, .9]) B(g, teal, .05, .5, .06, -Math.sin(a) * .25, 1.66 + Math.cos(a) * .25, .15).rotation.z = a;
      B(g, teal, 1, .08, .08, 0, 1.66, .15);
      // Light bulbs hang under the rim, one at each corner.
      for (let i = 0; i < 8; i++) { const bulb = S(g, glow('#ffcf7a'), .11, ...corner(i, [2.3, 4.76]).toArray()); bulb.updateMatrix(); lamps.push([bulb, bulb.matrix]); }
      for (const [m] of lamps) m.castShadow = false;
      K.join(g, lamps, glow('#ffcf7a'), false);
      // The brass safety valve sits over it like a doorbell.
      const valve = on(0, 2.5, LOWER);
      C(valve, brass, .25, .25, .16, 0, 0, .06, 6).rotation.x = Math.PI / 2;
      C(valve, '#d98f35', .13, .16, .22, 0, 0, .2, 10).rotation.x = Math.PI / 2;
      plaque(on(0, 4.14, UPPER), mark, 1.05, 0, 0, .06, 0, brass);

      // The spout sweeps out over the lane side, brimful of coffee.
      const beak = still(G(g, 0, 0, MID, 6 * TURN)), hull = [], LIP = 5.12;
      const lip = t => { const y = 3.6 + t * (LIP - 3.6); return [.1 + .68 * t ** .8, y, 1.5 + (y - 3.3) * .457, 1.3 * t ** 1.5]; };
      for (let k = 0; k < 6; k++) for (const s of [-1, 1]) {
        const [w0, y0, r0, e0] = lip(k / 6), [w1, y1, r1, e1] = lip((k + 1) / 6);
        const quad = [[0, y0, r0 + e0], [s * w0, y0, r0], [s * w1, y1, r1], [0, y1 + (k === 5 ? .22 : 0), r1 + e1]];
        for (const v of s > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) hull.push(...quad[v]);
      }
      const spout = new T.BufferGeometry(); spout.setAttribute('position', new T.Float32BufferAttribute(hull, 3)); spout.computeVertexNormals();
      add(beak, spout, mat(copper[2]));
      const [half, , back, out] = lip(1), tip = new T.Vector3(0, LIP + .22, back + out);
      for (const s of [-1, 1]) rod(beak, shine, .08, new T.Vector3(s * half, LIP, back), tip);
      const brew = new T.Shape(); brew.moveTo(-half, -back); brew.lineTo(half, -back); brew.lineTo(0, -back - out); brew.closePath();
      add(beak, new T.ShapeGeometry(brew), mat('#5a3020'), 0, LIP - .03, 0).rotation.x = -Math.PI / 2;
      addChimneySmoke(g, -back - out + .15, LIP + .1, MID);

      // The big black handle, bolted under the hinge.
      const grip = new T.Shape(); grip.moveTo(2, 5.02); grip.lineTo(2.85, 5.14);
      grip.bezierCurveTo(3.8, 5.2, 4.05, 4.55, 3.95, 3.85); grip.lineTo(3.76, 2.8);
      grip.bezierCurveTo(3.66, 2.36, 3.06, 2.44, 3.12, 2.88); grip.lineTo(3.32, 3.95);
      grip.bezierCurveTo(3.38, 4.4, 3.2, 4.52, 2.8, 4.48); grip.lineTo(2, 4.36); grip.closePath();
      add(g, new T.ExtrudeGeometry(grip, { depth: .36, bevelEnabled: true, bevelThickness: .1, bevelSize: .08, bevelSegments: 2, curveSegments: 8 }), mat(bakelite), 0, 0, MID - .18);
      for (const s of [-1, 1]) C(g, brass, .14, .14, .1, 2.66, 4.78, MID + s * .29, 10).rotation.x = Math.PI / 2;
      C(g, brass, .13, .13, 1.1, 2.4, 5.2, MID, 10).rotation.x = Math.PI / 2;

      // The hinged lid lifts a little each time the coffee comes to the boil, and lets the light out.
      const crema = add(g, new T.CircleGeometry(2.2, 8, TURN / 2), glow('#ffb95c'), 0, 5.09, MID);
      crema.rotation.x = -Math.PI / 2; crema.castShadow = false;
      const lid = G(g, 2.34, 5.13, MID), roofing = [[2.42, .02], [2.42, .13], [1.5, .42], [.46, .7]];
      pot(lid, [[0, 0], [2.3, 0], ...roofing, [0, .72]], copper, null, -2.34, 0);
      edges(lid, roofing.slice(1), -2.34, 0);
      // Its knob is a map pin, and the hole in it lights up.
      C(lid, brass, .3, .44, .16, -2.34, .76, 0, 16);
      C(lid, red, .46, .1, .72, -2.34, 1.14, 0, 20);
      add(lid, new T.SphereGeometry(.5, 24, 16), mat(red), -2.34, 1.69, 0);
      C(lid, glow('#ffe3a6'), .22, .22, 1.03, -2.34, 1.72, 0, 20).rotation.x = Math.PI / 2;
      anim((t) => { lid.rotation.z = Math.max(0, Math.sin(t * .8)) ** 4 * -(.05 + .008 * Math.sin(t * 13)); });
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
        S(g, i % 2 ? '#c49d6b' : '#b28858', 0.32, 2.75 - (i % 2) * 0.32, 0.26 + (i === 2 ? 0.38 : 0), -1.1 + (i % 2) * 0.5, 1.15, 0.85, 0.9);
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
      planter(G(g, 1.94, 0, -0.36, Math.PI / 4), 0, 0, 1.5);
      K.batchScenery(g);
      return 7.3;
    },

    // TsukiLand: a cottage under a giant storybook, laid face down with Tsuki's ears through the cover.
    tsukiland(lot, mark, reserve) {
      square(reserve, 2.78, -4.6);
      const g = G(lot);
      const cloth = '#123f33', panel = '#1b5a47', gold = '#eab54a', brass = '#c98f35', red = '#cf3643', oak = '#8a5836', plaster = '#eebf8a';
      // The covers rise from the eaves at the front and back to the spine over the middle.
      const MID = -2.2, RUN = 2.95, EAVE = 3.2, RIDGE = 6.4, HALF = 3.15;
      const pitch = Math.atan2(RIDGE - EAVE, RUN), LONG = Math.hypot(RIDGE - EAVE, RUN);
      const slab = (parent, shape, depth, paint, x = 0, y = 0, z = 0) =>
        add(parent, new T.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 8 }), mat(paint), x, y, z);
      const trace = points => new T.Shape(points.map(([x, y]) => new T.Vector2(x, y)));
      // A shape drawn from the side, stretched across the house.
      const across = (points, half, paint) => {
        const m = slab(g, trace(points), half * 2, paint, half, 0, MID);
        m.rotation.y = -Math.PI / 2;
      };
      // Plaster walls with round corners.
      B(g, plaster, 5.2, 3.2, 3.6, 0, 1.6, MID);
      B(g, plaster, 4.4, 3.2, 4.4, 0, 1.6, MID);
      for (const x of [-2.2, 2.2]) for (const z of [-4, -.4]) C(g, plaster, .4, .4, 3.2, x, 1.6, z, 24);
      // A foot of rough stones all the way round, open at the door.
      const stones = ['#a8977c', '#8f8272', '#bfae90', '#9d8c74'];
      for (let i = 0; i < 9; i++) for (const z of [-4.42, .02])
        if (z < 0 || Math.abs(i - 4) > 1) B(g, stones[(i * 3 + (z > 0)) % 4], .5, .36 + i % 3 * .06, .3, -2.24 + i * .56, .2, z);
      for (let i = 0; i < 7; i++) for (const s of [-1, 1]) B(g, stones[(i * 3 + s + 1) % 4], .3, .36 + i % 2 * .09, .5, s * 2.62, .2, -3.88 + i * .56);
      for (const x of [-2.4, 2.4]) for (const z of [-4.2, -.2]) C(g, stones[x * z > 0 ? 2 : 0], .32, .37, .5, x, .25, z, 9);

      // The pages lie under the cover, tight at the spine. The last few have come loose and curl away at the eaves.
      const under = (deep, s) => EAVE + (RUN - s) * Math.tan(pitch) - deep / Math.cos(pitch);
      const leaf = (top, thick, end, half, paint, curl = 0) => {
        const edge = [];
        for (const deep of [top, top + thick]) {
          const side = [];
          for (let j = -8; j <= 8; j++) { const s = Math.abs(j) * end / 8; side.push([j * end / 8, under(deep + curl * (s / RUN) ** 4, s)]); }
          edge.push(...(deep > top ? side.reverse() : side));
        }
        across(edge, half, paint);
      };
      for (let i = 0; i < 6; i++) leaf(.16 + i * .065, .067, RUN - [.14, .22][i % 2], HALF - [.14, .2][i % 2], ['#fff4d6', '#d9b77c'][i % 2]);
      for (let i = 0; i < 3; i++) leaf(.55, .07, RUN - .27 - i * .13, HALF - .16 - i * .05, ['#fff4d6', '#f2dcae', '#fff4d6'][i], .13 + i * .15);
      // The gables fill the tent below them.
      const tent = [[2.2, 3.15]];
      for (let j = 6; j >= -6; j--) tent.push([j * 2.2 / 6, under(.5, Math.abs(j) * 2.2 / 6)]);
      across([...tent, [-2.2, 3.15]], 2.6, plaster);

      // Each cover is a cloth board with a gold rule and metal corners. x runs along the spine, y up the slope.
      const board = inset => {
        const s = new T.Shape(), w = HALF - inset, h = LONG - .3 - inset * .6, r = .2;
        s.moveTo(-w + r, inset); s.lineTo(w - r, inset); s.quadraticCurveTo(w, inset, w, inset + r);
        s.lineTo(w, h - r); s.quadraticCurveTo(w, h, w - r, h); s.lineTo(-w + r, h); s.quadraticCurveTo(-w, h, -w, h - r);
        s.lineTo(-w, inset + r); s.quadraticCurveTo(-w, inset, -w + r, inset);
        return s;
      };
      const rule = board(.28); rule.holes.push(board(.4));
      const corner = new T.Shape();
      corner.moveTo(.05, .18); corner.quadraticCurveTo(.05, -.05, -.18, -.05); corner.lineTo(-.95, -.05);
      corner.quadraticCurveTo(-.38, .38, .05, .95); corner.closePath();
      const star = r => trace(Array.from({ length: 10 }, (_, i) => {
        const a = Math.PI * i / 5, d = i % 2 ? r * .48 : r;
        return [Math.sin(a) * d, Math.cos(a) * d];
      }));
      const crescent = r => {
        const s = new T.Shape(), a = Math.acos(.58), b = Math.atan2(Math.sin(a), .16);
        s.absarc(0, 0, r, a, Math.PI * 2 - a, false); s.absarc(r * .42, 0, r * Math.hypot(Math.sin(a), .16), Math.PI * 2 - b, b, true);
        return s;
      };
      const title = art(512, 96, c => {
        c.font = 'bold 86px Georgia, serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillStyle = '#ffd97a'; c.fillText('TsukiLand', 256, 50, 500);
      }, false);
      for (const s of [1, -1]) {
        const cover = still(G(g, 0, EAVE, MID + s * RUN, s < 0 ? Math.PI : 0));
        cover.rotation.order = 'YXZ'; cover.rotation.x = pitch - Math.PI / 2;
        slab(cover, board(0), .17, cloth, 0, 0, -.17);
        slab(cover, board(.34), .03, panel);
        slab(cover, rule, .06, gold);
        for (const side of [-1, 1]) {
          const cap = slab(cover, corner, .27, gold, side * HALF, 0, side > 0 ? -.22 : .05);
          if (side < 0) cap.rotation.y = Math.PI;
          S(cover, brass, .1, side * (HALF - .26), .24, .05, 1, 1, .6);
        }
        // A gold moon and stars. The front ones shine after dark.
        const lit = [];
        const stamp = (shape, x, y, turn, deep) => {
          slab(cover, shape, deep, gold, x, y, .02).rotation.z = turn;
          if (s < 0) return;
          const face = add(cover, new T.ShapeGeometry(shape, 8), glow('#ffd66b'), x, y, deep + .03);
          face.rotation.z = turn; face.castShadow = false; face.updateMatrix();
          lit.push([face, face.matrix]);
        };
        if (s < 0) stamp(crescent(1.1), 0, 2.2, .45, .12);
        else stamp(crescent(.58), .06, 3, .45, .12);
        for (const [x, y, r] of s > 0
          ? [[2.35, 1.45, .24], [-2.4, 1.6, .22], [1.3, 1.75, .15], [-1.25, 1.25, .16], [2.62, 2.5, .14], [-2.62, 2.7, .14]]
          : [[2.2, 3.1, .26], [-2, 3.3, .2], [1.7, 1.5, .2], [-1.9, 1.3, .27], [2.45, 1.1, .15], [.35, 2.3, .22], [-1.45, 2.4, .14]]) stamp(star(r), x, y, x, .07);
        if (s < 0) continue;
        K.join(cover, lit, glow('#ffd66b'), false);
        // The cover picture is Tsuki herself, over the title.
        plaque(cover, mark, 1.15, 0, 1.72, .05, 0, gold);
        PL(cover, title, 2.9, .54, 0, .78, .05);
      }
      // The round spine is the ridge, with raised gold bands and striped headbands.
      const roll = (paint, r, wide, x) => { C(g, paint, r, r, wide, x, RIDGE - .16, MID, 24).rotation.z = Math.PI / 2; };
      roll(cloth, .44, HALF * 2, 0);
      for (const x of [-2.9, -2.3, 2.3, 2.9]) roll(gold, .49, .15, x);
      roll('#fff4d6', .3, HALF * 2 + .06, 0); roll(red, .16, HALF * 2 + .12, 0);

      // Paper hills and pines pop up along the spine.
      const paper = (points, z, paint) => { slab(g, trace(points), .07, paint, 0, RIDGE + .1, MID + z); };
      paper([[-2.1, 0], [-1.75, .3], [-1.3, .42], [-.75, .95], [-.45, .7], [-.05, 1.2], [.4, .72], [.7, .9], [1.3, .4], [1.8, .32], [2.1, 0]], -.2, '#7fb6d6');
      for (const [x, y, w] of [[-.05, 1.2, .24], [-.75, .95, .17]]) paper([[x - w, y - w * 1.1], [x, y + .02], [x + w, y - w * 1.1], [x + w * .3, y - w * .8], [x, y - w * 1.25], [x - w * .4, y - w * .8]], -.17, '#ffffff');
      paper([[-2.15, 0], [-1.7, .36], [-1.2, .3], [-.7, .5], [-.2, .34], [.3, .56], [.9, .36], [1.4, .52], [1.9, .3], [2.15, 0]], 0, '#8cc45c');

      // Tsuki's ears stand up through the front cover.
      const ears = [-1, 1].map(s => {
        const ear = G(g, s * 1.62, 4.75, -1.05, s * .14), H = 2.3, rows = 12;
        const wide = t => .92 * (1 - t ** 3) ** .5 * (1 - .2 * t);
        const loft = (paint, n, flip, point) => {
          const at = [], index = [];
          for (let i = 0; i <= rows; i++) for (let j = 0; j <= n; j++) at.push(...point(1 - (1 - i / rows) ** 1.7, j));
          for (let i = 0; i < rows; i++) for (let j = 0; j < n; j++) {
            const a = i * (n + 1) + j, b = a + 1, c = a + n + 1, d = c + 1;
            index.push(...(flip ? [a, c, b, b, c, d] : [a, b, c, b, d, c]));
          }
          const shape = new T.BufferGeometry();
          shape.setAttribute('position', new T.Float32BufferAttribute(at, 3)); shape.setIndex(index); shape.computeVertexNormals();
          return add(ear, shape, paint);
        };
        // The furry back curls round into a thick rim.
        loft(mat('#8b8b93'), 16, false, (t, j) => {
          const w = wide(t);
          if (j < 2 || j > 14) { const e = j < 8 ? 1 : -1, inner = j % 16 === 0; return [e * w * (inner ? .7 : .88), H * t * (inner ? .9 : .96), inner ? .02 : .1]; }
          const a = Math.PI * (j - 2) / 12;
          return [Math.cos(a) * w, H * t, -Math.sin(a) * w * .7];
        });
        loft(glow('#f3a39c'), 10, true, (t, j) => { const a = Math.PI * j / 10; return [Math.cos(a) * wide(t) * .72, H * t * .9, .02 - Math.sin(a) * wide(t) * .34]; }).castShadow = false;
        return ear;
      });
      // Every few seconds they twitch at something.
      anim(t => ears.forEach((ear, i) => {
        const s = i ? 1 : -1, k = (t * .19 + i * .37) % 1;
        ear.rotation.z = -s * (.13 + .02 * Math.sin(t * .8 + i) + (k < .12 ? Math.sin(k / .12 * Math.PI * 3) * .06 : 0));
      }));

      // The front door, with a lit window either side.
      door(g, 0, '#b4502f', .06, 1.05);
      for (const x of [-.69, .69]) B(g, oak, .18, 2.05, .2, x, 1.02, .09);
      B(g, oak, 1.7, .2, .26, 0, 2.12, .11);
      const panes = [];
      const pane = (x, y, z, ry, size) => {
        const m = win(g, x, y, z, ry, size, '#fff6dc', true);
        m.updateMatrix(); panes.push([m, m.matrix]);
      };
      for (const s of [-1, 1]) {
        pane(s * 1.78, 1.62, .05, 0, 1.02);
        B(g, oak, 1.16, .12, .22, s * 1.78, 1.04, .08);
        planter(g, s * 1.78, .35, .95);
        // Two windows down each side, and a round one up in the gable.
        for (const z of [-1.32, -3.08]) {
          pane(s * 2.65, 1.7, z, s * Math.PI / 2, 1.1);
          B(g, oak, .22, .12, 1.25, s * 2.66, 1.08, z);
          for (const d of [-.67, .67]) B(g, '#2b7a64', .08, 1.1, .28, s * 2.64, 1.7, z + d);
        }
        B(g, oak, .2, .2, 4.3, s * 2.63, 3.15, MID);
        const eye = still(G(g, s * 2.62, 4.2, MID, s * Math.PI / 2));
        C(eye, oak, .62, .62, .12, 0, 0, .03, 24).rotation.x = Math.PI / 2;
        C(eye, glow('#ffd98a'), .48, .48, .12, 0, 0, .05, 24).rotation.x = Math.PI / 2;
        B(eye, oak, .07, .96, .06, 0, 0, .12); B(eye, oak, .96, .07, .06, 0, 0, .12);
        // And two at the back.
        pane(s * 1.25, 1.7, -4.45, Math.PI, 1.1);
        B(g, oak, 1.25, .12, .22, s * 1.25, 1.08, -4.46);
        for (const d of [-.67, .67]) B(g, '#2b7a64', .28, 1.1, .08, s * 1.25 + d, 1.7, -4.44);
      }
      K.join(g, panes, panes[0][0].material, false);
      // A red ribbon marks the page beside the door, rippling a little as it falls.
      const ripple = Array.from({ length: 9 }, (_, i) => -i * .2);
      const ribbon = slab(g, trace([...ripple.map(y => [-.14, y]), [0, -1.42], ...ripple.reverse().map(y => [.14, y])]), .05, red, 1.03, 2.75, .42);
      const folds = ribbon.geometry.attributes.position;
      for (let i = 0; i < folds.count; i++) folds.setZ(i, folds.getZ(i) + Math.sin(folds.getY(i) * 4.4) * .06);
      ribbon.geometry.computeVertexNormals();

      // Three more giant books wait to be read.
      const pile = G(g, 2.4, 0, 1.45, -.3);
      [['#3f6f9c', 1.35, .95, 0], ['#8a4470', 1.2, .85, .2], ['#d08a34', 1.05, .75, -.16]].forEach(([paint, w, d, turn], i) => {
        const book = still(G(pile, 0, i * .27, 0, turn));
        for (const y of [.03, .24]) B(book, paint, w, .06, d, 0, y, 0);
        B(book, paint, .07, .27, d, -w / 2 + .01, .135, 0);
        B(book, '#fff1cc', w - .1, .16, d - .12, .02, .135, 0);
        B(book, gold, .09, .285, .1, -w / 2 + .01, .135, d * .28); B(book, gold, .09, .285, .1, -w / 2 + .01, .135, -d * .28);
      });
      K.batchScenery(pile);
      K.batchScenery(g, undefined, false);
      return 7.2;
    },

    // Ebb: a boathouse roofed with an upturned boat.
    ebb(g, mark, reserve) {
      square(reserve, 2.3, -4.7, -.4);
      const house = G(g), white = '#fff3d8', oak = '#a9653a', tar = '#6f412b', brass = '#e6ae4c', rope = '#ecd5a0', coral = '#de5c40';
      const teals = ['#3aa79d', '#329890', '#45b3a6', '#37a098'], decks = ['#cf8a4c', '#c27d43', '#d99654'], stones = ['#cdbd9c', '#bdab8a', '#d9c9a8'];
      const V = (...p) => new T.Vector3(...p), { lerp } = T.MathUtils, sides = [-1, 1];
      const bend = (t, a, b, c, d) => (1 - t) ** 3 * a + 3 * t * (1 - t) ** 2 * b + 3 * t * t * (1 - t) * c + t ** 3 * d;
      const steps = (n, at) => Array.from({ length: n + 1 }, (_, i) => at(i / n));
      // A skin stretched over matching lines. Each line is a crisp edge.
      const loft = (lines, paint, parent = house) => {
        const at = [], index = [], skin = new T.BufferGeometry();
        for (let k = 1; k < lines.length; k++) lines[k].forEach((p, i) => {
          const n = at.length / 3;
          at.push(...lines[k - 1][i], ...p);
          if (i) index.push(n - 2, n - 1, n, n - 1, n + 1, n);
        });
        skin.setAttribute('position', new T.Float32BufferAttribute(at, 3));
        skin.setIndex(index); skin.computeVertexNormals();
        return add(parent, skin, typeof paint === 'string' ? mat(paint) : paint);
      };
      // A squared timber bent along a row of [point, outward direction, depth] stops.
      const timber = (stops, wide, paint, parent) => loft([[1, -1], [1, 1], [-1, 1], [-1, -1], [1, -1]].map(([a, c]) => stops.map(([p, out, deep], i) => {
        const along = stops[Math.min(i + 1, stops.length - 1)][0].clone().sub(stops[Math.max(i - 1, 0)][0]);
        return p.clone().addScaledVector(out, a * deep / 2).addScaledVector(along.cross(out).normalize(), c * wide / 2);
      })), paint, parent);

      // The boat, keel up. u runs from stern to bow, v from the gunwale up to the keel.
      const STERN = -4.75;
      const beam = u => 2.9 * (1 - (u > .4 ? ((u - .4) / .6) ** 1.8 : .14 * (1 - u / .4) ** 2));
      const hull = (u, v) => V(
        beam(u) * bend(v, 1, lerp(1.05, .9, u), lerp(.78, .4, u), 0),
        lerp(2.5 + 1.1 * u ** 1.9, 5.7 + .4 * u, bend(v, 0, .5, .86, 1)),
        lerp(STERN, bend(v, 1.55, 1.35, .5, -.9), u));
      const facing = (u, v) => {
        const p = hull(u, v);
        return hull(u, v + .001).sub(p).cross(hull(u + .001, v).sub(p)).normalize();
      };
      const on = (side, u, v, out = 0) => hull(u, v).addScaledVector(facing(u, v), out).multiply(V(side, 1, 1));
      // Nine lapped strakes a side: white rim, teal topsides, white waterline, varnished bottom.
      const ROWS = 9;
      for (const s of sides) for (let i = 0; i < ROWS; i++) {
        const v0 = i / ROWS, v1 = (i + 1) / ROWS, cuts = [0, .24 + i * 5 % 7 * .035, .6 + i * 3 % 5 * .05, 1];
        for (let k = 0; k < 3; k++) {
          const paint = i === 0 || i === 4 ? white : i < 4 ? teals[(i * 3 + k) % 4] : decks[(i + k) % 3];
          const line = (v, out) => steps(8, t => { const u = lerp(cuts[k], cuts[k + 1], t); return on(s, u, v, out * (1 - .6 * u ** 4)); });
          const lines = [line(v0, -.04), line(v0, .1), line(v1, .02)];
          loft(s > 0 ? lines : lines.reverse(), paint);
        }
      }
      // Lamplight fills the inside of the hull, between the ribs.
      loft([-1, 1].flatMap(s => steps(7, t => steps(16, u => on(s, u, s < 0 ? t : 1 - t, -.06)))), glow('#d98d49'));
      for (const s of sides) for (const u of [.68, .77, .86]) timber(steps(ROWS, v => [on(s, u, v, -.2), facing(u, v).multiply(V(s, 1, 1)), .14]), .15, tar);
      // The gunwale, then one long timber for the stem and keel. It deepens into a skeg at the stern.
      for (const s of sides) timber(steps(20, u => [on(s, u, 0, .06), facing(u, 0).multiply(V(s, 1, 1)), .26]), .2, oak);
      const spine = [...steps(12, t => hull(1, lerp(-.07, 1, t))), ...steps(10, t => hull(1 - t, 1)).slice(1)];
      timber(spine.map((p, i) => {
        const along = spine[Math.min(i + 1, spine.length - 1)].clone().sub(spine[Math.max(i - 1, 0)]);
        const deep = .4 + .5 * Math.max(0, (-3.2 - p.z) / 1.5);
        const out = V(0, -along.z, along.y).normalize();
        return [p.addScaledVector(out, deep / 2 - .1), out, deep];
      }), .32, tar);

      // The flat stern, its frame, and a rudder still on its pins.
      for (let i = 0; i < 6; i++) {
        const plank = new T.Shape(), edge = [0, .5, 1].map(t => hull(0, (i + t) / 6));
        [...edge, ...edge.reverse().map(p => V(-p.x, p.y, 0))].forEach((p, k) => k ? plank.lineTo(p.x, p.y) : plank.moveTo(p.x, p.y));
        add(house, new T.ExtrudeGeometry(plank, { depth: .12, bevelEnabled: false }), mat(decks[i % 3]), 0, 0, STERN - .1 + i % 2 * .03);
      }
      timber([...steps(ROWS, v => [1, v]), ...steps(ROWS, v => [-1, 1 - v]).slice(1)].map(([s, v]) => {
        const out = v === 1 ? V(0, 1, 0) : facing(0, v).multiply(V(s, 1, 0)).normalize();
        return [on(s, 0, v).setZ(STERN - .06), out, .26];
      }), .3, oak);
      B(house, coral, .16, 2.5, .62, 0, 5, STERN - .56); B(house, white, .18, .3, .64, 0, 5.85, STERN - .56);
      for (const y of [4.1, 5.2]) B(house, brass, .24, .14, .5, 0, y, STERN - .36);

      // Rope runs along the gunwale, up and down past a week of floats.
      for (const s of sides) {
        const line = steps(42, u => on(s, .05 + u * .86, .062 + .028 * Math.sin(u * 22), .15));
        add(house, new T.TubeGeometry(new T.CatmullRomCurve3(line), 42, .035, 5), mat(rope));
        for (let i = 0; i < 7; i++) {
          const p = on(s, .05 + (i + .5) / 7 * .86, .062 + (i % 2 ? .028 : -.028), .17);
          add(house, new T.IcosahedronGeometry(.13, 1), mat(i % 2 ? coral : '#f2b84b'), p.x, p.y, p.z);
        }
      }

      // Board walls on a stone foot.
      const FRONT = -.6, REAR = -4.45, HALF = 2.05;
      B(house, '#c9b48a', HALF * 2, 3.3, FRONT - REAR, 0, 1.75, (FRONT + REAR) / 2);
      for (const [x, z, turn, w] of [[0, FRONT, 0, HALF * 2], [0, REAR, Math.PI, HALF * 2], [HALF, (FRONT + REAR) / 2, Math.PI / 2, FRONT - REAR], [-HALF, (FRONT + REAR) / 2, -Math.PI / 2, FRONT - REAR]]) {
        const wall = still(G(house, x, 0, z, turn));
        for (let i = 0; i < 10; i++) {
          B(wall, ['#fff1d6', '#f6e5c4', '#fff8e6', '#efdcb8'][(i * 3 + (x > 0)) % 4], w / 10 - .035, 3.3, .1, (i - 4.5) * w / 10, 1.78, .03);
          B(wall, stones[i % 3], w / 9 - .02, .36, .3, (i - 4.5) * w / 9.6, .18, .08);
        }
        // The tide has left its line on the boards.
        const wave = (h, z) => steps(24, t => [(t - .5) * w, h && h + .07 * Math.sin(t * w * 4.6), z]);
        loft([wave(.86, .1), wave(0, .1)], teals[1], wall);
        loft([wave(1, .12), wave(.84, .12)], '#fffaf0', wall);
      }
      for (const x of [-HALF, HALF]) for (const z of [FRONT, REAR]) B(house, oak, .3, 3.1, .3, x, 1.88, z);

      // Brass portholes, all lit by one pane of glass.
      const panes = [], glassy = new T.CircleGeometry(1, 20), uv = glassy.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, .208 + uv.getX(i) * .217, .413 + uv.getY(i) * .181);
      const porthole = (p, out, r) => {
        const port = still(G(house, p.x, p.y, p.z));
        port.quaternion.setFromUnitVectors(V(0, 0, 1), out);
        C(port, tar, r + .13, r + .15, .12, 0, 0, .02, 20).rotation.x = Math.PI / 2;
        R(port, brass, r + .03, .085, 0, 0, .09);
        for (let i = 0; i < 6; i++) B(port, white, .07, .07, .06, Math.sin(i * Math.PI / 3) * (r + .04), Math.cos(i * Math.PI / 3) * (r + .04), .17);
        panes.push([glassy, new T.Matrix4().compose(p.clone().addScaledVector(out, .1), port.quaternion, V(r, r, r))]);
      };
      for (const s of sides) {
        porthole(V(s * 1.42, 1.62, FRONT + .08), V(0, 0, 1), .36);
        for (const z of [-1.55, -3.45]) porthole(V(s * (HALF + .08), 1.62, z), V(s, 0, 0), .36);
        for (const u of [.18, .42, .82]) porthole(on(s, u, .3, .05), facing(u, .3).multiply(V(s, 1, 1)), .29);
      }
      add(house, K.fuse(panes), K.WINDOW(white, false));
      door(house, 0, coral, FRONT + .11, 1.1);
      plaque(house, mark, 1.0, 0, 2.62, FRONT + .14);

      // Pilings hold up the gunwale, lashed with rope and crusted with barnacles.
      for (const s of sides) for (const u of [.12, .43, .7]) {
        const top = on(s, u, 0, -.1), h = top.y - .02;
        C(house, oak, .16, .2, h, top.x, h / 2, top.z, 10);
        for (let i = 0; i < 3; i++) C(house, rope, .22, .22, .09, top.x, h - .5 + i * .1, top.z, 10);
        for (let i = 0; i < 7; i++) C(house, white, .035, .08, .09, top.x + Math.cos(i * 2.4) * .2, .12 + i * .06, top.z + Math.sin(i * 2.4) * .2, 6);
      }

      // A bell buoy rocks on the keel, with its lamp lit.
      const buoy = G(g, 0, 6.15, -2.3);
      C(buoy, coral, .5, .62, .3, 0, .2, 0, 16); C(buoy, white, .52, .52, .12, 0, .4, 0, 16); C(buoy, coral, .3, .5, .16, 0, .54, 0, 16);
      for (let i = 0; i < 4; i++) tilt(B(buoy, tar, .07, .95, .07, Math.cos(i * 1.57 + .78) * .24, 1, Math.sin(i * 1.57 + .78) * .24), Math.sin(i * 1.57 + .78) * -.2, 0, Math.cos(i * 1.57 + .78) * .2);
      C(buoy, brass, .08, .22, .3, 0, 1.02, 0, 12); S(buoy, tar, .07, 0, .84, 0);
      C(buoy, coral, .2, .24, .08, 0, 1.48, 0, 12); S(buoy, glow('#ffd36b'), .16, 0, 1.62, 0); N(buoy, coral, .2, .2, 0, 1.84, 0, 12);
      const halo = K.lanternHalo(1.8, '#ffe794', .5);
      halo.position.set(0, 1.62, 0); buoy.add(halo);
      // A toy boat rides the tide in a tub, beside a striped gauge.
      const dock = G(g, 2.5, 0, 1.65, -.44);
      C(dock, oak, 1.06, .94, .48, 0, .26, 0, 16);
      C(dock, '#41afc3', .99, .99, .04, 0, .52, 0, 32);
      for (let i = 0; i < 10; i++) {
        const y = .16 + i * .27;
        C(dock, i % 2 ? coral : white, .105, .105, .27, .71, y, -.37);
        B(dock, INK, .16, .036, .06, .68, y, -.26);
      }
      S(dock, brass, .16, .71, 2.74, -.37);
      const boat = G(dock, -.16, .54, .08, .1);
      C(boat, coral, .73, .48, .31, 0, .09, 0, 12).scale.z = .51;
      B(boat, tar, .057, 1.64, .057, 0, .99, 0);
      PL(boat, art(96, 96, c => {
        for (let i = 0; i < 85; i++) {
          rect(c, white, 44 - i * .47, i + 4, i * .47, 1);
          rect(c, teals[1], 51, i + 4, i * .51, 1);
        }
      }), 1.34, 1.34, 0, 1.02, .02);
      B(boat, coral, .44, .19, .04, .2, 1.85, 0);
      for (const part of [dock, buoy, house]) K.batchScenery(part);
      anim(t => {
        buoy.rotation.z = .11 * Math.sin(t * 1.3); buoy.rotation.x = .05 * Math.sin(t * .9);
        boat.position.y = .55 + .043 * Math.sin(t * 1.8); boat.rotation.z = .11 * Math.sin(t * 1.8);
      });
      return 8;
    },

    // Launchmas. A snowed-in town house that is an advent calendar, with a little door for each launch.
    launchmas(g, mark, reserve) {
      square(reserve, 2.75, -4.45);
      const lodge = G(g), berry = '#ae3634', fir = '#1c6252', holly = '#2f7d4c', cream = '#fff3d9', snow = '#fffaf0';
      const launches = ['bench', 'lantern-reader', 'ebb', 'lantern-podcasts', 'crossboard', 'beanmap',
        'lens', 'commander', 'mockfinch', 'likeso', null, 'lanternos'];
      const launched = launches.map(id => window.SITE.landmarks.find(landmark => landmark.id === id));
      const upcoming = launched.indexOf(undefined);
      const W = 2.4, DEEP = 4.2, sides = [-1, 1];
      // The roof sweeps out as it falls from the ridge.
      const fall = x => 7.55 - 1.62 * x + .16 * x * x;
      const rake = (reach, lift) => Array.from({ length: 25 }, (_, i) => {
        const x = (i / 12 - 1) * reach;
        return new T.Vector2(x, fall(Math.abs(x)) + lift);
      });
      const slab = (points, depth, paint, z) =>
        add(lodge, new T.ExtrudeGeometry(new T.Shape(points), { depth, bevelEnabled: false }), paint, 0, 0, z);
      const band = (reach, high, low, depth, color, z) =>
        slab([...rake(reach, high), ...rake(reach, low).reverse()], depth, mat(color), z);
      const walls = slab([new T.Vector2(-W, 0), ...rake(W, -.03), new T.Vector2(W, 0)], DEEP, skin('plank', berry, null, .5, .5, true), -DEEP);
      const { position, normal, uv } = walls.geometry.attributes;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, Math.abs(normal.getZ(i)) > .9 ? position.getX(i) : position.getZ(i), position.getY(i));
      band(2.95, .07, -.1, 5, DWOOD, -4.6);
      for (const z of [.4, -4.74]) band(3, .1, -.24, .14, fir, z);
      for (const z of [.42, -4.72]) band(2.92, -.24, -.33, .1, GOLD, z);

      // Snow lies in soft blankets with a rolled lip. at(u, v) is the slope beneath one.
      const blanket = (at, rows, columns, deep) => {
        const spots = [], order = [], e = .004, inside = k => Math.min(1 - e, Math.max(e, k));
        const soft = (k, lip) => Math.sqrt(1 - (1 - Math.min(1, k / lip, (1 - k) / lip)) ** 2);
        for (let i = 0; i <= rows; i++) for (let j = 0; j <= columns; j++) {
          const u = .5 - .5 * Math.cos(Math.PI * i / rows), v = j / columns - .1 * Math.sin(2 * Math.PI * j / columns);
          const u0 = inside(u), v0 = inside(v), k = i * (columns + 1) + j;
          const up = at(u0 + e, v0).sub(at(u0 - e, v0)).cross(at(u0, v0 + e).sub(at(u0, v0 - e))).normalize();
          spots.push(...at(u, v).addScaledVector(up, deep * soft(u, .14) * soft(v, .06)).toArray());
          if (i < rows && j < columns) order.push(k, k + columns + 1, k + 1, k + 1, k + columns + 1, k + columns + 2);
        }
        const drift = new T.BufferGeometry();
        drift.setAttribute('position', new T.Float32BufferAttribute(spots, 3));
        drift.setIndex(order);
        drift.computeVertexNormals();
        add(lodge, drift, mat(snow));
      };
      const scallop = k => Math.abs(Math.sin(Math.PI * k)) ** .7 * (.8 + .2 * Math.sin(9 * k));
      blanket((u, v) => {
        const k = 2 * u - 1, x = k * (2.02 + .38 * scallop(6 * v + (k < 0 ? .4 : 0)));
        return new T.Vector3(x, fall(Math.hypot(x, .12)) + .1, .52 - 5.24 * v);
      }, 22, 48, .3);
      // Evergreen tiles show where it has slipped.
      const tiles = [fir, '#26705a', '#175347', holly];
      for (const s of sides) for (let row = 0; row < 4; row++) {
        const a = 1.72 + row * .31, b = a + .31, pitch = Math.atan2(fall(b) - fall(a), .31);
        for (let i = 0; i < 10; i++) {
          B(lodge, tiles[(row * 3 + i * i) % 4], .5, .1, .49, s * (a + b) / 2, (fall(a) + fall(b)) / 2 + .1, .15 - i * .5).rotation.z = s * (pitch + .1);
        }
      }
      const heap = new T.SphereGeometry(1, 10, 4, 0, 2 * Math.PI, 0, Math.PI / 2);
      const loaf = (w, h, d, x, y, z) => add(lodge, heap, mat(snow), x, y, z).scale.set(w / 2, h, d / 2);

      // Corner boards, a belt and a stone foot run all the way round.
      const stones = ['#cdbd9c', '#bdab8a', '#d9c9a8'];
      for (const s of sides) {
        for (const z of [0, -DEEP]) B(lodge, cream, .26, 4.44, .26, s * W, 2.22, z);
        B(lodge, cream, .14, .16, DEEP, s * (W + .02), 2.6, -DEEP / 2);
        for (let i = 0; i < 7; i++) B(lodge, stones[(i + 1) % 3], .3, .34, .59, s * (W + .1), .17, -.33 - i * .59);
      }
      B(lodge, cream, 2 * W, .16, .14, 0, 2.6, -DEEP - .02);
      for (let i = 0; i < 9; i++) for (const z of [.06, -DEEP - .06]) B(lodge, stones[i % 3], .6, .34, .3, -2.4 + i * .6, .17, z);

      // A tiled hood keeps the snow off the step.
      tilt(B(lodge, DWOOD, 5.3, .1, .8, 0, 2.7, .36), .42);
      B(lodge, cream, 5.36, .15, .1, 0, 2.5, .74);
      for (let i = 0; i < 11; i++) tilt(B(lodge, tiles[i * 3 % 4], .47, .09, .4, -2.4 + i * .48, 2.65, .6), .5);
      blanket((u, v) => {
        const d = -.3 + u * (.86 + .2 * scallop(7 * v));
        return new T.Vector3(-2.68 + 5.36 * v, 2.88 - .42 * d, d);
      }, 10, 48, .2);
      for (const x of [-2.3, -.98, .98, 2.3]) tilt(B(lodge, DWOOD, .13, .13, .74, x, 2.3, .3), -.62);

      // The front door wears a wreath.
      door(lodge, 0, fir, .22, 1.08);
      const pip = new T.IcosahedronGeometry(1, 1);
      R(lodge, holly, .32, .09, 0, 1.4, .3);
      for (let i = 0; i < 6; i++) add(lodge, pip, mat(berry), Math.cos(i * 1.047) * .32, 1.4 + Math.sin(i * 1.047) * .32, .38).scale.setScalar(.055);
      for (const s of sides) tilt(B(lodge, GOLD, .22, .13, .06, s * .11, 1.07, .4), 0, 0, s * .45);

      // Pictures and numbers share one sheet of paint, four cells across. The last cell is the light behind a door.
      const sheet = art(768, 640, c => {
        const warm = (x, y) => {
          const light = c.createRadialGradient(x, y, 20, x, y, 120);
          light.addColorStop(0, '#fff2bd');
          light.addColorStop(1, '#f3a93f');
          c.fillStyle = light;
        };
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.lineJoin = 'round';
        for (let i = 0; i < 13; i++) {
          const x = i % 4 * 192 + 96, y = Math.floor(i / 4) * 160 + 80;
          warm(x, y);
          if (i === 12) {
            c.fillRect(x - 96, y - 80, 192, 160);
            c.fillStyle = '#fffdf2';
            c.beginPath();
            for (let k = 0; k < 10; k++) c.lineTo(x + Math.sin(k * Math.PI / 5) * (k % 2 ? 23 : 52), y - Math.cos(k * Math.PI / 5) * (k % 2 ? 23 : 52));
            c.fill();
          } else if (launched[i]) {
            c.fillRect(x - 96, y - 80, 192, 160);
            rect(c, '#7b4524', x - 83, y - 65, 166, 130);
            c.drawImage(window.Paintings.painting(launched[i]), x - 78, y - 60, 156, 120);
          } else {
            c.font = 'bold 118px Georgia';
            c.lineWidth = 12;
            c.strokeStyle = '#6d4413';
            c.strokeText(i + 1, x, y + 4);
            c.fillStyle = '#ffd36a';
            c.fillText(i + 1, x, y + 4);
          }
        }
      }, false);
      const cell = (n, w, h) => {
        const plane = new T.PlaneGeometry(w, h), { uv } = plane.attributes;
        for (let i = 0; i < 4; i++) uv.setXY(i, (n % 4 + .01 + uv.getX(i) * .98) / 4, (3 - Math.floor(n / 4) + .01 + uv.getY(i) * .98) / 4);
        return plane;
      };
      const at = (x, y, z) => new T.Matrix4().makeTranslation(x, y, z);
      const cards = [];
      plaque(lodge, mark, .74, 0, 6.3, .04, 0, GOLD);

      // Shuffled like a real calendar, so lit doors and shut ones alternate over the front.
      const w = .82, h = .68;
      for (const [n, x, y] of [[4, -1.62, 1.42], [9, 1.62, 1.42], [7, -1.62, 3.36], [1, -.54, 3.36], [10, .54, 3.36], [6, 1.62, 3.36],
        [5, -1.62, 4.34], [8, -.54, 4.34], [2, .54, 4.34], [12, 1.62, 4.34], [11, -.54, 5.32], [3, .54, 5.32]]) {
        const i = n - 1, paint = i % 2 ? holly : fir;
        for (const s of sides) {
          B(lodge, cream, .09, h + .18, .18, x + s * (w / 2 + .045), y, .06);
          B(lodge, cream, w, .09, .18, x, y + s * (h / 2 + .045), .06);
        }
        loaf(w + .26, .11, .3, x, y + h / 2 + .08, .08);
        const leaf = G(lodge, x - w / 2, y, .12);
        B(leaf, paint, w - .02, h - .02, .06, w / 2, 0, 0);
        B(leaf, light(paint, .16), w - .18, h - .18, .03, w / 2, 0, .035);
        B(leaf, cream, w - .16, h - .16, .02, w / 2, 0, -.035);
        for (const s of sides) B(leaf, GOLD, .16, .07, .03, .08, s * .22, .04);
        if (launched[i]) {
          still(leaf).rotation.y = -1.88;
          cards.push([cell(i, w, h), at(x, y, .03)]);
        } else if (i === upcoming) {
          // The next launch cannot wait. Its door keeps creaking open.
          cards.push([cell(12, w, h), at(x, y, .03)]);
          add(leaf, cell(i, w, h), sheet, w / 2, 0, .056).castShadow = false;
          anim(t => { leaf.rotation.y = -.07 - .6 * Math.max(0, Math.sin(t * .7)) ** 2; });
        } else {
          still(leaf);
          cards.push([cell(i, w, h), at(x, y, .176)]);
        }
      }
      add(lodge, K.fuse(cards), sheet).castShadow = false;

      // Twelve bulbs under the hood count the launches.
      const lit = [];
      B(lodge, INK, 4.9, .04, .04, 0, 2.4, .74);
      for (let i = 0; i < 12; i++) {
        const x = (i - 5.5) * .42;
        C(lodge, GOLD, .05, .06, .09, x, 2.36, .74);
        if (launched[i]) lit.push([pip, at(x, 2.23, .74).scale(new T.Vector3(.09, .125, .09))]);
        else add(lodge, pip, mat('#5d6b66'), x, 2.23, .74).scale.set(.09, .125, .09);
      }
      if (lit.length) add(lodge, K.fuse(lit), glow('#ffd977')).castShadow = false;

      // A star stands over the gable.
      const point = new T.Shape(Array.from({ length: 10 }, (_, i) =>
        new T.Vector2(Math.sin(i * Math.PI / 5), Math.cos(i * Math.PI / 5)).multiplyScalar(i % 2 ? .19 : .42)));
      add(lodge, new T.ExtrudeGeometry(point, { depth: .12, bevelEnabled: false }), glow('#ffe07a'), 0, 7.86, .5);

      // Lamplit windows down both sides and across the back, with shutters and snow on the sills.
      const panes = [], pane = new T.PlaneGeometry(.95, 1.07);
      const window_ = (x, y, z, ry, size) => {
        const wall = still(G(lodge, x, y, z, ry));
        panes.push([pane, new T.Matrix4().makeRotationY(ry).setPosition(x, y, z).multiply(at(0, 0, .03)).scale(new T.Vector3(size, size, 1))]);
        B(wall, cream, 1.1 * size, .12, .3, 0, -.54 * size, .1);
        const drift = add(wall, heap, mat(snow), 0, -.54 * size + .05, .13);
        drift.scale.set(.53 * size, .1, .15);
        for (const s of sides) {
          B(wall, fir, .34 * size, 1.02 * size, .08, s * .68 * size, 0, .04);
          for (const d of sides) B(wall, holly, .22 * size, .36 * size, .04, s * .68 * size, d * .23 * size, .08);
        }
      };
      for (const s of sides) for (const z of [-1.1, -3.1]) {
        window_(s * W, 1.4, z, s * Math.PI / 2, 1.05);
        window_(s * W, 3.5, z, s * Math.PI / 2, .82);
        window_(-s * 1.1, z < -2 ? 1.4 : 3.6, -DEEP, Math.PI, z < -2 ? 1.05 : .9);
      }
      window_(0, 5.5, -DEEP, Math.PI, .9);
      add(lodge, K.fuse(panes), K.WINDOW(cream, true)).castShadow = false;

      // The chimney has a cap of its own.
      B(lodge, '#9c5847', .74, 2, .74, 1.3, 5.9, -2.9);
      chimney(lodge, 1.3, 7.2, -2.9);
      loaf(.72, .16, .72, 1.3, 7.88, -2.9);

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
      return 8.2;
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

    // Crossboard: a pagoda hall between two giant chess pieces, with the other games along its ridge.
    crossboard(lot, mark, reserve) {
      square(reserve, 2.9, -4.8, -1);
      const g = G(lot), sides = [-1, 1], turn = Math.PI * 2;
      const night = '#174a4d', jade = '#17695f', lacquer = '#b93d29', gilt = '#ffc359', ivory = '#ffeac6', oak = '#7b3426';
      const stones = ['#cdbd9c', '#bdab8a', '#d9c9a8'], shingles = ['#1f8071', '#1a7266', '#268a78', '#17665d', '#1d7a70'];
      const turned = (at, paint, profile, n = 24) => add(at, new T.LatheGeometry(profile.map(([r, y]) => new T.Vector2(r, y)), n), mat(paint));
      const flat = (points) => { const s = new T.Shape(); points.forEach(([x, y], i) => i ? s.lineTo(x, y) : s.moveTo(x, y)); s.closePath(); return s; };
      // A rounded solid carved through oval slices: middle, lean, half length and half width.
      const carve = (at, paint, slices, n = 16) => {
        const points = [], faces = [], last = slices.length - 1;
        slices.forEach(([x, y, lean, long, wide], i) => {
          for (let j = 0; j < n; j++) {
            const a = j / n * turn, u = Math.cos(a) * long, here = i * n + j, next = i * n + (j + 1) % n;
            points.push(x + u * Math.cos(lean), y + u * Math.sin(lean), Math.sin(a) * wide);
            if (i) faces.push(here - n, here, next, here - n, next, next - n);
            else faces.push(slices.length * n, here, next);
            if (i === last) faces.push(slices.length * n + 1, next, here);
          }
        });
        for (const [x, y] of [slices[0], slices[last]]) points.push(x, y, 0);
        const shape = new T.BufferGeometry();
        shape.setAttribute('position', new T.Float32BufferAttribute(points, 3));
        shape.setIndex(faces);
        shape.computeVertexNormals();
        return add(at, shape, mat(paint));
      };

      // The hall: plaster between lacquered posts, on a stone foot.
      const front = -2.3, rear = -4.4, middle = (front + rear) / 2;
      add(g, new T.BoxGeometry(5.3, 4.3, 2.1).translate(0, 2.15, 0), skin('plaster', '#f2dfba', '#c9ab80', 4, 3, true), 0, .3, middle);
      B(g, stones[1], 5.5, .5, 2.3, 0, .25, middle);
      for (let row = 0; row < 2; row++) {
        for (let i = 0; i < 9; i++) B(g, stones[(i * 2 + row) % 3], .6, .27, .16, (i - 4) * .63 + (row ? .06 : -.06), .14 + row * .28, rear - .12);
        for (const s of sides) for (let i = 0; i < 4; i++) B(g, stones[(i + row) % 3], .16, .27, .52, s * 2.77, .14 + row * .28, rear + .2 + i * .55);
      }
      B(g, night, 5.38, .62, 2.18, 0, .86, middle);
      for (const [y, h, w, paint] of [[.58, .1, 5.5, gilt], [1.2, .12, 5.48, oak], [3.98, .14, 5.5, oak], [4.56, .16, 5.6, lacquer]]) B(g, paint, w, h, w - 3.2, 0, y, middle);
      for (const x of [-2.66, -.98, .98, 2.66]) {
        C(g, lacquer, .15, .16, 4.1, x, 2.5, rear - .04, 12);
        for (const y of [.62, 3.8]) C(g, gilt, .2, .2, .1, x, y, rear - .04, 12);
      }

      // A chessboard frieze runs right round, under the eaves.
      B(g, ivory, 5.44, .46, 2.24, 0, 4.26, middle);
      for (let i = 0; i < 24; i++) for (const s of sides) B(g, night, .226, .21, .04, (i - 11.5) * .226, 4.155 + i % 2 * .21, middle + s * 1.12);
      for (let i = 0; i < 9; i++) for (const s of sides) B(g, night, .04, .21, .24, s * 2.72, 4.155 + i % 2 * .21, middle + (i - 4) * .24);

      // Swept eaves with their tiles laid one by one.
      const ridge = 5.95, half = 1.85, reach = 3.6;
      const lift = x => .62 * Math.abs(x / reach) ** 3, slope = d => ridge - 1.18 * d + .19 * d * d;
      const profile = [];
      for (let i = -8; i <= 8; i++) profile.push([i * half / 8, slope(Math.abs(i) * half / 8)]);
      for (let i = 8; i >= -8; i--) profile.push([i * half / 8, slope(Math.abs(i) * half / 8) - .2]);
      const deck = new T.ExtrudeGeometry(flat(profile), { depth: reach * 2, steps: 16, bevelEnabled: false }).rotateY(Math.PI / 2).translate(-reach, 0, middle);
      const spots = deck.attributes.position;
      for (let i = 0; i < spots.count; i++) spots.setY(i, spots.getY(i) + lift(spots.getX(i)));
      deck.computeVertexNormals();
      add(g, deck, mat(oak));
      for (const s of sides) for (let row = 0; row < 5; row++) {
        const d0 = row * half / 5, d1 = d0 + half / 5, d = (d0 + d1) / 2, pitch = Math.atan2(slope(d0) - slope(d1), d1 - d0);
        for (let i = 0; i < 17 + row % 2; i++) {
          const x0 = Math.max(0, i - .5 * (row % 2)), x1 = Math.min(17, i + 1 - .5 * (row % 2)), step = reach * 2 / 17, x = ((x0 + x1) / 2 - 8.5) * step;
          const roll = Math.atan2(lift(x + .1) - lift(x - .1), .2);
          tilt(B(g, shingles[(i * 7 + row * 3) % 5], (x1 - x0) * step - .02, .1, half / 5 + .16, x, slope(d) + lift(x) + .08, middle + s * d), s * (pitch - .13), 0, roll);
          if (row === 4) tilt(B(g, gilt, step + .02, .12, .1, x, slope(half) + lift(x) - .08, middle + s * (half + .02)), 0, 0, roll);
        }
        for (const t of sides) tilt(B(g, lacquer, .13, .34, half / 5 + .08, t * (reach + .02), slope(d) + lift(reach) - .04, middle + s * d), s * pitch);
      }
      for (let i = 0; i < 15; i++) {
        const step = reach * 2 / 15, x = (i - 7) * step, roll = Math.atan2(lift(x + .1) - lift(x - .1), .2);
        tilt(B(g, night, step + .03, .34, .36, x, ridge + lift(x) + .1, middle), 0, 0, roll);
        tilt(B(g, gilt, step + .03, .09, .44, x, ridge + lift(x) + .28, middle), 0, 0, roll);
      }
      for (const s of sides) S(g, gilt, .2, s * (reach + .06), ridge + lift(reach) + .3, middle);
      // Gable ends under the roof.
      const gable = [[1.05, 4.5], [-1.05, 4.5]];
      for (let i = -4; i <= 4; i++) gable.push([i * .2625, slope(Math.abs(i) * .2625) + lift(2.6) - .1]);
      for (const s of sides) add(g, new T.ExtrudeGeometry(flat(gable), { depth: .1, bevelEnabled: false }), mat(ivory), s * 2.6, 0, middle).rotation.y = s * Math.PI / 2;

      // Both towers stand on a ring of stones and wear the frieze as a collar.
      const lights = [];
      const tower = (s, paint, band) => {
        const t = still(G(g, s * 2.05, 0, -1.95));
        for (let i = 0; i < 12; i++) B(t, stones[i % 3], .42, .34, .24, Math.sin(i / 12 * turn) * .74, .17, Math.cos(i / 12 * turn) * .74, i / 12 * turn);
        turned(t, paint, [[.84, .3], [.86, .46], [.84, .66], [.74, .8], [.74, .9], [.78, 1], [.76, 1.12], [.66, 1.3], [.61, 1.7], [.59, 2.6], [.59, 3.6], [.63, 4], [.63, 4.02]]);
        for (const [r, y] of [[.79, .82], [.7, 1.22], [.67, 3.94], [.73, 4.52]]) C(t, band, r, r, .1, 0, y, 0, 24);
        C(t, ivory, .68, .68, .46, 0, 4.22, 0, 24);
        for (let i = 0; i < 18; i++) B(t, night, .225, .21, .06, Math.sin(i / 18 * turn) * .67, 4.115 + i % 2 * .21, Math.cos(i / 18 * turn) * .67, i / 18 * turn);
        for (const a of [0, s * Math.PI / 2]) slit(t, a, .6, 3.3);
        return t;
      };
      const slit = (t, a, r, y) => {
        const pane = still(G(t, Math.sin(a) * r, y, Math.cos(a) * r, a));
        B(pane, gilt, .36, .72, .12, 0, 0, 0);
        lights.push(B(pane, glow('#ffd27a'), .2, .54, .06, 0, 0, .05));
      };

      // The rook: a flared crown with six merlons and a lamp inside.
      const rook = tower(1, lacquer, gilt);
      turned(rook, lacquer, [[.66, 4.5], [.72, 4.7], [.9, 5], [.92, 5.02], [.92, 6], [.5, 6.02], [0, 6.02]]);
      for (const y of [5.06, 6.02]) C(rook, gilt, .97, .97, .1, 0, y, 0, 24);
      const merlon = new T.Shape();
      merlon.absarc(0, 0, .95, -.32, .32); merlon.absarc(0, 0, .62, .32, -.32, true); merlon.closePath();
      const tooth = new T.ExtrudeGeometry(merlon, { depth: .56, bevelEnabled: false, curveSegments: 5 }).rotateX(-Math.PI / 2);
      for (let i = 0; i < 6; i++) add(rook, tooth, mat(lacquer), 0, 6.02, 0).rotation.y = i / 6 * turn;
      for (let i = 0; i < 4; i++) slit(rook, i * Math.PI / 2, .9, 5.52);

      // The knight: an arched neck, a long carved face and a cropped mane.
      const knight = tower(-1, ivory, lacquer);
      turned(knight, ivory, [[.66, 4.5], [.7, 4.62], [.82, 4.8], [.84, 4.9], [.8, 5], [0, 5]]);
      const horse = still(G(knight, 0, 4.95, 0, Math.PI));
      carve(horse, ivory, [[0, 0, 0, .74, .56], [-.02, .3, 0, .72, .55], [-.08, .75, -.07, .6, .47], [-.08, 1.2, -.17, .52, .41], [.02, 1.65, -.4, .46, .36], [.16, 1.95, -.7, .36, .3]]);
      const face = -2.25;
      carve(horse, ivory, [[.02, 2.06, face, .24, .2], [.18, 1.96, face, .43, .34], [.42, 1.78, face, .49, .38], [.7, 1.56, face, .38, .31], [.94, 1.36, face, .3, .26], [1.14, 1.2, face, .3, .28], [1.27, 1.09, face, .2, .19]]);
      const crest = [[-.74, .05], [-.76, .42], [-.72, .8], [-.66, 1.18], [-.54, 1.56], [-.34, 1.92], [-.04, 2.24], [.3, 2.4]];
      const mane = new T.Shape(); mane.moveTo(-.4, .05); mane.lineTo(...crest[0]);
      for (let i = 1; i < crest.length; i++) {
        const [x0, y0] = crest[i - 1], [x1, y1] = crest[i], k = .34 / Math.hypot(x1 - x0, y1 - y0);
        mane.quadraticCurveTo((x0 + x1) / 2 - (y1 - y0) * k, (y0 + y1) / 2 + (x1 - x0) * k + .1, x1, y1);
      }
      mane.lineTo(.1, 1.9); mane.lineTo(-.2, 1.2); mane.closePath();
      add(horse, new T.ExtrudeGeometry(mane, { depth: .3, bevelEnabled: false, curveSegments: 5 }), mat(lacquer), 0, 0, -.15);
      for (const s of sides) {
        tilt(N(horse, ivory, .15, .5, .2, 2.5, s * .2, 8), s * .16, 0, -.1);
        S(horse, '#23283f', .1, .5, 1.93, s * .33, 1, 1.2, .6);
        S(horse, '#23283f', .06, 1.16, 1.27, s * .25, 1.3, 1, .6);
        C(horse, gilt, .13, .13, .1, .5, 1.52, s * .36, 12).rotation.x = Math.PI / 2;
      }
      carve(horse, lacquer, [[.84, 1.44, face, .37, .31], [.93, 1.365, face, .345, .295]]);

      // On the ridge, a shogi pawn and a xiangqi general that slowly changes sides.
      for (const s of sides) {
        B(g, lacquer, .72, .2, .5, s * .62, ridge + .38, middle);
        B(g, gilt, .84, .09, .6, s * .62, ridge + .5, middle);
      }
      add(g, new T.ExtrudeGeometry(flat([[-.48, 0], [.48, 0], [.39, .8], [0, 1.02], [-.39, .8]]), { depth: .3, bevelEnabled: false }), mat('#eeb055'), .62, ridge + .54, middle - .15);
      const faces = (at, w, h, depth, y, draw) => {
        const sheet = art(512, 256, c => { for (const i of [0, 1]) { c.save(); c.translate(128 + i * 256, 128); draw(c, i); c.restore(); } });
        const card = add(at, K.twoFaced(w, h, depth), sheet, 0, y, 0), { uv } = card.geometry.attributes;
        for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) / 2 + (i < 4 ? .5 : 0));
        card.castShadow = false;
      };
      faces(still(G(g, .62, ridge + .54, middle)), .9, .9, .16, .45, (c, i) => K.glyph(c, i ? 'と' : '歩', 0, 0, i ? '#b32a1d' : '#2b2030', 190));
      const general = G(g, -.62, ridge + 1.14, middle);
      C(general, '#eeb055', .56, .56, .28, 0, 0, 0, 24).rotation.x = Math.PI / 2;
      faces(general, 1, 1, .15, 0, (c, i) => {
        disc(c, i ? '#1d2c3a' : '#b32a1d', 0, 0, 122); disc(c, '#ffe9bf', 0, 0, 108);
        K.glyph(c, i ? '將' : '帥', 0, 0, i ? '#1d2c3a' : '#b32a1d', 150);
      });
      anim((t) => { const k = t / 7; general.rotation.y = Math.PI * (Math.floor(k) + T.MathUtils.smoothstep(k % 1, .8, 1)); });

      // Windows on every side, a door behind the board, and the project's sign at the back.
      door(g, 0, '#2f7f78', front + .06, 1.1);
      for (const s of sides) {
        win(g, s * .58, 3.3, front + .06, 0, 1, '#e3a650', true);
        win(g, s * 1.82, 2.4, rear - .06, Math.PI, 1.3, '#e3a650', true);
        win(g, s * 2.72, 2.3, middle - .2, s * Math.PI / 2, 1.25, '#e3a650', true);
        // A checkers man over each side window.
        for (const [r, d, paint] of [[.4, .14, s < 0 ? night : lacquer], [.29, .2, gilt], [.23, .22, s < 0 ? night : lacquer]]) C(g, paint, r, r, d, s * 2.7, 3.42, middle - .2, 20).rotation.z = Math.PI / 2;
      }
      plaque(g, mark, 1.4, 0, 2.5, rear - .12, Math.PI, gilt);

      // Paper lanterns hang from the four tips of the roof.
      for (const s of sides) {
        reserve(s * 4.86, .67, 1.42);
        bush(lot, s * 4.8, .05, 1.21, '#49795b');
        bush(lot, s * 5.66, .6, .76);
        planter(lot, s * 4.76, 1.5, 1.88).rotation.y = -s * .17;
        for (const t of sides) {
          const lamp = still(G(g, s * 3.4, slope(half) + lift(3.4) - .85, middle + t * (half - .1)));
          C(lamp, oak, .03, .03, .5, 0, .6, 0);
          S(lamp, K.toon({ color: '#ff7a3e', emissive: '#8f300a' }), .3, 0, 0, 0, 1, 1.3, 1).name = 'CrossboardLanternGlobe';
          for (const y of [-.38, .38]) C(lamp, gilt, .17, .17, .1, 0, y, 0, 12);
          for (const y of [-.16, 0, .16]) { const r = .305 * Math.sqrt(1 - (y / .39) ** 2); C(lamp, y ? gilt : lacquer, r, r, .035, 0, y, 0, 16); }
          C(lamp, lacquer, .04, .1, .26, 0, -.54, 0);
          const halo = K.lanternHalo(1.7, '#ffbe6e', s * 1.1 + t);
          halo.raycast = () => {};
          lamp.add(halo);
        }
      }
      K.batchScenery(g);
      g.updateWorldMatrix(true, true);
      const home = g.matrixWorld.clone().invert();
      K.join(g, lights.map(pane => [pane, home.clone().multiply(pane.matrixWorld)]), glow('#ffd27a'), false);
      return 7.7;
    },

    // Commander: a wind-up tin robot for a headquarters.
    commander(lot, mark, reserve) {
      square(reserve, 2.85, -4.35);
      reserve(0, -.9, .6); // the door, where the two big colliders meet
      const red = '#e6543b', wine = '#8f2b22', teal = '#1f8d86', pine = '#15595f', cream = '#fff0cf', brass = '#eeb046', bronze = '#bd7a24', ink = '#1f343d', stone = ['#cdbd9c', '#bdab8a', '#d9c9a8'];
      const FLOOR = .3, TOP = 2.92, MID = -1.8, DEEP = 1.4, WIDE = 1.75, BELT = 1.9, CHEST = 2.42, sides = [-1, 1], up = new T.Vector3(0, 1, 0);
      // The head has its own group, so it lands last when the town pops up.
      const g = G(lot), neck = G(lot, 0, TOP + .18, -1.62), head = G(neck), panes = [], lamps = [], eyes = [];
      const shine = (list, geo, x, y, z, ry = 0) => list.push([geo, new T.Matrix4().makeRotationY(ry).setPosition(x, y, z)]);

      // Pressed tin: a box with every edge rolled over. A tray is one lying flat, a puck is a round one facing out.
      const tin = (parent, paint, w, h, d, x, y, z, r = .1, steps = 1, turns = 3) => {
        const at = [];
        for (let i = 0; i < 4; i++) for (let k = 0; k <= turns; k++) {
          const a = (i + k / turns) * Math.PI / 2;
          at.push(new T.Vector2((i % 3 ? -1 : 1) * (w / 2 - r) + Math.cos(a) * r, (i < 2 ? 1 : -1) * (h / 2 - r) + Math.sin(a) * r));
        }
        return add(parent, plump(new T.Shape(at), d, Math.min(r, d / 2) * .8, steps), mat(paint), x, y, z);
      };
      const tray = (parent, paint, w, d, h, y, z, r = .3) => { tin(parent, paint, w, d, h, 0, y, z, r).rotation.x = Math.PI / 2; };
      const puck = (parent, paint, r, h, x, y, z, n = 16) => { C(parent, paint, r, r, h, x, y, z, n).rotation.x = Math.PI / 2; };
      const hoop = (parent, paint, r, tube, x, y, z, arc = Math.PI * 2) => add(parent, new T.TorusGeometry(r, tube, 5, Math.ceil(arc * (r < .3 ? 1.6 : 2.7)), arc), mat(paint), x, y, z);
      const dome = new T.SphereGeometry(1, 6, 2, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2);
      const rivet = (face, x, y, z = 0, r = .07, paint = brass) => add(face, dome, mat(paint), x, y, z).scale.setScalar(r);
      const wall = (ry, out, mid = MID) => still(G(g, Math.sin(ry) * out, 0, Math.cos(ry) * out + mid, ry));

      // A stone foot, open where the step comes up to the door.
      B(g, '#b9a684', 5.5, FLOOR, 3.9, 0, FLOOR / 2, -2.25);
      B(g, stone[2], 2.1, .15, .62, 0, .075, -.12);
      [[0, 5.7, 2.17], [Math.PI / 2, 4.34, 2.85], [Math.PI, 5.7, 2.17], [-Math.PI / 2, 4.34, 2.85]].forEach(([ry, w, d], side) => {
        const face = wall(ry, d, -2.17), n = Math.round(w / .62);
        for (let i = 0; i < n; i++) {
          const x = (i + .5 - n / 2) * w / n;
          if (side || Math.abs(x) > 1.1) B(face, stone[(i * 2 + side) % 3], w / n - .03, FLOOR + .03 + i % 2 * .04, .36, x, .17, -.18);
        }
      });

      // The body, with a belt round its middle and a yoke across its shoulders.
      tin(g, red, 2 * WIDE, TOP - FLOOR + .1, 2 * DEEP, 0, (TOP + FLOOR) / 2, MID, .3, 3, 5);
      tray(g, wine, 3.72, 2.96, .34, FLOOR + .13, MID);
      tray(g, brass, 3.66, 2.96, .28, BELT, MID);
      tray(g, cream, 3.72, 3.02, .16, BELT, MID);
      tray(g, brass, 3.68, 2.98, .1, TOP - .06, MID);
      tray(g, teal, 3.82, 3.12, .2, TOP + .06, MID, .36);
      const front = wall(0, DEEP), back = wall(Math.PI, DEEP), flank = sides.map(s => wall(s * Math.PI / 2, WIDE));

      // The belly door, in a riveted cream frame.
      tin(front, brass, 1.74, 1.56, .12, 0, 1, .05, .3, 1, 5);
      tin(front, cream, 1.62, 1.47, .16, 0, .99, .07, .26, 1, 5);
      for (const s of sides) {
        tin(front, teal, .6, 1.26, .12, s * .31, .93, .14, .05, 1, 1);
        tin(front, pine, .42, .36, .05, s * .31, .55, .2, .06, 1, 1);
        puck(front, brass, .2, .08, s * .31, 1.17, .2);
        shine(lamps, new T.CircleGeometry(.145, 16), s * .31, 1.17, MID + DEEP + .25);
        C(front, brass, .05, .05, .34, s * .09, .87, .26, 8);
        for (const y of [.48, .9, 1.32, 1.6]) rivet(front, s * .72, y, .14, .05);
      }

      // The chest panel: a dial, the painting, and the speaker it gives its orders through.
      tin(front, brass, 3.06, .92, .1, 0, CHEST, .02, .2);
      tin(front, pine, 2.92, .79, .14, 0, CHEST, .04, .15);
      plaque(front, mark, .74, 0, CHEST, .12, 0, brass);
      for (const s of sides) puck(front, brass, .36, .1, s * .98, CHEST, .13, 20);
      shine(lamps, new T.CircleGeometry(.285, 20), -.98, CHEST, MID + DEEP + .205);
      for (let i = -3; i <= 3; i++) B(front, ink, .035, .09, .02, -.98 + Math.sin(i * .7) * .225, CHEST + Math.cos(i * .7) * .225, .21).rotation.z = -i * .7;
      B(front, wine, .05, .25, .03, -.92, CHEST + .06, .225).rotation.z = -.8;
      rivet(front, -.98, CHEST, .21, .06, ink);
      puck(front, ink, .29, .12, .98, CHEST, .15, 20);
      for (const y of [-.18, -.06, .06, .18]) B(front, brass, 2 * Math.sqrt(.084 - y * y) - .02, .055, .05, .98, CHEST + y, .22);
      // Lamps along the belt.
      for (let i = -3; i <= 3; i++) shine(lamps, new T.SphereGeometry(.08, 10, 2, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2), i * .44, BELT, MID + DEEP + .1);

      for (const s of sides) {
        // Round-toed feet either side of the step, with a cream stripe over each.
        for (const [paint, r, w] of [[teal, .46, .8], [cream, .48, .2]]) add(g, new T.CylinderGeometry(r, r, w, 12, 1, false, 0, Math.PI), mat(paint), s * 1.3, FLOOR + .1, -.48).rotation.z = Math.PI / 2;
        tin(g, brass, .88, .14, .9, s * 1.3, FLOOR + .07, -.42, .06, 1, 1);
        // A round shoulder, a ribbed arm, and a fist planted on the corner.
        add(g, new T.SphereGeometry(.76, 16, 10), mat(teal), s * 1.96, 2.48, -1.72);
        const cap = still(G(g, s * 2.62, 2.5, -1.72, s * Math.PI / 2));
        puck(cap, brass, .34, .2, 0, 0, 0); puck(cap, red, .24, .2, 0, 0, .04); rivet(cap, 0, 0, .13, .1);
        const arm = new T.CubicBezierCurve3(...[[2.1, 2.2, -1.76], [2.62, 1.95, -2.3], [2.58, 1.66, -1.16], [2.4, 1.15, -.74]].map(([x, y, z]) => new T.Vector3(s * x, y, z)));
        const ring = (t, paint, rt, rb, h) => {
          const m = C(g, paint, rt, rb, h, ...arm.getPoint(t).toArray(), 12);
          m.quaternion.setFromUnitVectors(up, arm.getTangent(t).negate());
        };
        add(g, new T.TubeGeometry(arm, 8, .31, 8), mat(red));
        for (let i = 0; i < 5; i++) ring(.3 + i * .11, cream, .39, .39, .14);
        ring(.85, brass, .44, .46, .13); ring(.97, cream, .41, .5, .3);
        const fist = still(G(g, s * 2.36, FLOOR, -.62));
        tin(fist, '#c2402b', .88, .7, .74, 0, .38, 0, .18); add(fist, new T.SphereGeometry(.37, 10, 6), mat(red), 0, .74, -.05);
        for (let i = -1; i <= 1; i++) {
          tin(fist, red, .28, .3, .5, i * .3, .56, .33, .12, 1, 2); tin(fist, red, .28, .5, .3, i * .3, .26, .42, .12, 1, 2);
        }
        tin(fist, red, .25, .64, .26, -s * .19, .42, .54, .12, 1, 2).quaternion.setFromUnitVectors(up, new T.Vector3(-s * .5, .28, -.16).normalize());
      }

      // Rivets and round windows on the sides and back.
      const port = new T.CircleGeometry(.36, 20);
      for (let i = 0, uv = port.attributes.uv; i < uv.count; i++) uv.setXY(i, .5 + (uv.getX(i) - .5) * .68, .507 + (uv.getY(i) - .5) * .56);
      const porthole = (face, x, y, ry, out) => {
        hoop(face, brass, .38, .075, x, y, .02);
        const at = new T.Vector3(x, y, out + .03).applyAxisAngle(up, ry);
        shine(panes, port, at.x, at.y, at.z + MID, ry);
      };
      const studs = [.7, 1.15, 1.6, 2.2, 2.65];
      sides.forEach((s, i) => {
        porthole(flank[i], s * .75, 1.1, s * Math.PI / 2, WIDE);
        porthole(back, s * 1.05, 1.06, Math.PI, DEEP);
        for (const y of studs) { rivet(flank[i], -1.25, y); rivet(flank[i], 1.25, y); rivet(back, s * 1.58, y); }
        for (const y of [1.2, 1.6]) rivet(front, s * 1.58, y);
      });

      // The key in its back winds the whole headquarters up again.
      puck(back, cream, .74, .1, 0, 2.12, .03, 24); puck(back, brass, .6, .16, 0, 2.12, .05, 24); puck(back, teal, .32, .3, 0, 2.12, .1);
      for (let i = 0; i < 8; i++) rivet(back, Math.cos(i * Math.PI / 4) * .67, 2.12 + Math.sin(i * Math.PI / 4) * .67, .07, .05);
      const key = G(g, 0, 2.12, MID - DEEP - .2);
      puck(key, brass, .16, .5, 0, 0, -.2, 12); puck(key, bronze, .25, .14, 0, 0, -.2, 14);
      for (const s of sides) hoop(key, brass, .44, .155, s * .6, 0, -.6).rotation.x = Math.PI / 2;
      tin(key, brass, .44, .3, .66, 0, 0, -.57, .1);
      anim(t => { key.rotation.z = t * .4; });

      // The lookout: two lamps for eyes, a smile and a commander's star.
      C(neck, brass, .9, .9, .1, 0, -.04, 0, 20); C(neck, pine, .74, .74, .2, 0, 0, 0, 20);
      tin(head, cream, 2.44, 1.68, 1.9, 0, .9, 0, .26, 3, 4);
      tray(head, brass, 2.52, 1.98, .12, .14, 0, .26);
      tray(head, brass, 2.54, 2, .1, 1.68, 0, .28);
      tray(head, teal, 2.66, 2.12, .2, 1.8, 0, .32);
      const EYES = .84, face = still(G(head, 0, 0, .95)), nape = still(G(head, 0, 0, -.95, Math.PI));
      tin(face, brass, 2.12, .92, .12, 0, EYES, -.02, .36, 1, 5);
      tin(face, ink, 2, .8, .14, 0, EYES, 0, .3, 1, 5);
      const lens = new T.SphereGeometry(.42, 18, 4, 0, Math.PI * 2, 0, .95).rotateX(Math.PI / 2);
      for (const s of sides) {
        hoop(face, brass, .35, .065, s * .49, EYES, .08);
        shine(eyes, lens, s * .49, EYES, .8);
        puck(face, ink, .13, .06, s * .49, EYES - .02, .25, 14); puck(face, cream, .045, .02, s * .49 + .06, EYES + .04, .28, 8);
        hoop(face, red, .42, .075, s * .49, EYES, .13, 2.2).rotation.z = Math.PI / 2 - 1.1 - s * .16;
        const ear = still(G(head, s * 1.22, EYES + .04, 0, s * Math.PI / 2));
        puck(ear, red, .42, .24, 0, 0, .06); puck(ear, brass, .28, .36, 0, 0, .08, 14);
        C(ear, bronze, .07, .13, .2, 0, 0, .34, 10).rotation.x = Math.PI / 2; add(ear, new T.SphereGeometry(.13, 10, 6), mat(brass), 0, 0, .48);
        for (const f of [face, nape]) for (const y of [.32, 1.48]) rivet(f, s * 1.06, y, 0);
      }
      hoop(face, ink, .5, .04, 0, .78, .01, 1.2).rotation.z = Math.PI * 1.5 - .6;
      const star = new T.Shape(Array.from({ length: 10 }, (_, i) => new T.Vector2(Math.sin(i * Math.PI / 5), Math.cos(i * Math.PI / 5)).multiplyScalar(i % 2 ? .085 : .18)));
      add(face, new T.ExtrudeGeometry(star, { depth: .06, bevelEnabled: false }), mat(brass), 0, 1.46, .02);
      puck(face, teal, .22, .06, 0, 1.46, 0);
      // Cooling slots behind, and an aerial on top.
      tin(nape, brass, 1.3, .8, .1, 0, .9, 0, .16); tin(nape, pine, 1.16, .66, .14, 0, .9, 0, .12);
      for (const y of [.72, .9, 1.08]) B(nape, cream, .92, .08, .06, 0, y, .09).rotation.x = .5;
      add(head, new T.SphereGeometry(.62, 16, 3, 0, Math.PI * 2, 0, Math.PI / 2), mat(red), 0, 1.88, 0).scale.y = .55;
      for (let i = 0; i < 3; i++) hoop(head, brass, .21 - i * .04, .055, 0, 2.26 + i * .1, 0).rotation.x = Math.PI / 2;
      C(head, brass, .05, .065, 1, 0, 2.86, 0, 8); add(head, new T.SphereGeometry(.18, 12, 8), mat(red), 0, 3.44, 0);
      anim(t => { head.rotation.y = .45 * (Math.sin(t * .35) + Math.sin(t * 1.05) / 6); });

      // An oil can and spare cogs stand ready behind it.
      const can = still(G(g, 2.3, FLOOR, -3.75, .7));
      C(can, teal, .3, .34, .42, 0, .21, 0, 14); C(can, cream, .345, .345, .08, 0, .2, 0, 14); C(can, teal, .09, .3, .22, 0, .53, 0, 14); C(can, brass, .1, .1, .1, 0, .66, 0, 10);
      const spout = C(can, brass, .03, .07, .62, .2, .92, 0, 8); spout.rotation.z = -.7;
      [[bronze, .42], [brass, .28]].forEach(([paint, r], i) => {
        C(g, paint, r, r, .15, -2.28 + i * .05, FLOOR + .08 + i * .15, -3.72, 12); C(g, wine, .1, .1, .05, -2.28 + i * .05, FLOOR + .16 + i * .15, -3.72, 8);
        for (let k = 0; k < 4; k++) B(g, paint, 2 * r + .22, .13, .17, -2.28 + i * .05, FLOOR + .08 + i * .15, -3.72, k * Math.PI / 4 + i * .3);
      });

      add(g, K.fuse(panes), K.WINDOW(cream, true)).castShadow = false;
      for (const [part, list] of [[g, lamps], [head, eyes]]) add(part, K.fuse(list), glow('#ffc247')).castShadow = false;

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
        add(s, new T.SphereGeometry(0.1, 10, 7), mat('#f6c79b'), 0, 0.56, 0);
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
      // A crate of orders.
      crate(g, 1.4, 2.8, 0.6, 0, '#7f9a5a');
      for (const part of [g, neck]) K.batchScenery(part);
      return 6.7;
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

    // Ownbench: a small, pompous courthouse held up by four sharpened pencils.
    bench(g, mark, reserve) {
      square(reserve, 2.8, -4.55);
      const stone = ['#dcbf8c', '#cfae78', '#c4a26c', '#d6b782'], trim = '#f0d9ab', navy = '#28566f', brass = '#e2992c', bronze = '#b8761f', red = '#b8321f', ink = '#2b3440';
      const copper = ['#3f8f7f', '#4c9f8d', '#388373'], clay = ['#c25235', '#ae442d', '#cc6240', '#b74c31'], walnut = '#6d3722', cherry = '#96492b', amber = glow('#ffcf6e');
      const sides = [-1, 1], FLOOR = .42, EAVES = 3.2, DOME = -2.45;
      const court = G(g), top = G(g, 0, EAVES, 0), panes = [];
      const ball = new T.SphereGeometry(1, 12, 8);
      const blob = (p, c, x, y, z, rx, ry = rx, rz = rx) => { const m = add(p, ball, typeof c === 'string' ? mat(c) : c, x, y, z); m.scale.set(rx, ry, rz); return m; };
      const lit = (...at) => panes.push(win(court, ...at, trim, true));
      // Merge parts that share a flat paint into one draw.
      const one = parts => K.join(parts[0].parent, parts.map(m => (m.updateMatrix(), [m, m.matrix])), parts[0].material, false);

      // Three broad steps run round all four sides.
      for (let i = 0; i < 3; i++) {
        const w = 5.8 - i * .26, front = .2 - i * .27, back = -4.6 + i * .06;
        B(court, stone[2], w, .14, front - back - .04, 0, .07 + i * .14, (front + back) / 2 - .02);
        for (let k = 0; k < 7; k++) B(court, stone[(k * 3 + i) % 4], w / 7 - .02, .13, .3, (k - 3) * w / 7, .07 + i * .14, front - .15);
      }
      // Ashlar walls, laid in courses round the sides and back.
      B(court, '#a98955', 4.72, 2.3, 2.9, 0, 1.57, -2.86);
      for (let row = 0; row < 5; row++) {
        const y = FLOOR + .23 + row * .46, laid = (from, to, n, put) => {
          const step = (to - from) / n;
          for (let i = 0; i <= n; i++) {
            const a = Math.max(from, from + (i - (row % 2) / 2) * step), b = Math.min(to, from + (i + 1 - (row % 2) / 2) * step);
            if (b - a > .1) put((a + b) / 2, b - a - .025, stone[(i * 3 + row * 2) % 4]);
          }
        };
        for (const s of sides) laid(-4.36, -1.36, 3, (z, l, c) => B(court, c, .12, .435, l, s * 2.36, y, z));
        laid(-2.42, 2.42, 5, (x, l, c) => B(court, c, l, .435, .12, x, y, -4.3));
      }
      for (const s of sides) {
        for (const z of [-2.1, -3.55]) {
          lit(s * 2.45, 1.74, z, s * Math.PI / 2, 1.1);
          B(court, trim, .2, .11, 1.24, s * 2.46, 1.1, z);
          B(court, trim, .16, .3, .24, s * 2.46, 2.36, z);
        }
        lit(s * 1.2, 1.74, -4.38, Math.PI, 1.1);
        B(court, trim, 1.24, .11, .2, s * 1.2, 1.1, -4.39);
        B(court, trim, .24, .3, .16, s * 1.2, 2.36, -4.39);
      }

      // The porch: a painted wall, double doors under a lit fanlight, and a globe lamp either side.
      B(court, navy, 4.7, 2.3, .06, 0, 1.57, -1.39);
      const arch = new T.Shape(); arch.absarc(0, 0, .78, 0, Math.PI); arch.absarc(0, 0, .6, Math.PI, 0, true);
      add(court, new T.ExtrudeGeometry(arch, { depth: .16, bevelEnabled: false, curveSegments: 12 }), mat(trim), 0, 1.9, -1.36);
      const lamps = [add(court, new T.CircleGeometry(.6, 20, 0, Math.PI), amber, 0, 1.92, -1.33)];
      for (const s of sides) {
        B(court, trim, .18, 1.48, .16, s * .69, FLOOR + .74, -1.28);
        B(court, red, .585, 1.46, .1, s * .3, FLOOR + .73, -1.31);
        for (const y of [.42, 1.06]) { B(court, '#8c2417', .4, .54, .03, s * .3, FLOOR + y, -1.25); B(court, '#cc4630', .28, .42, .03, s * .3, FLOOR + y, -1.235); }
        C(court, brass, .06, .06, .1, s * .08, FLOOR + .74, -1.22, 10).rotation.x = Math.PI / 2;
        lit(s * 1.75, 1.66, -1.34, 0, .86);
        B(court, trim, .98, .11, .18, s * 1.75, 1.16, -1.3);
        B(court, bronze, .05, .2, .05, s * 1.74, 2.64, -.74); C(court, bronze, .06, .13, .08, s * 1.74, 2.52, -.74, 10);
        lamps.push(blob(court, amber, s * 1.74, 2.37, -.74, .14));
      }
      B(court, brass, 1.24, .08, .14, 0, 1.9, -1.29);
      for (let i = 1; i < 6; i++) { const a = i * Math.PI / 6; B(court, trim, .05, .6, .05, Math.cos(a) * .3, 1.92 + Math.sin(a) * .3, -1.3).rotation.z = a - Math.PI / 2; }
      C(court, brass, .17, .17, .1, 0, 1.94, -1.28, 16).rotation.x = Math.PI / 2;

      // The columns: an eraser for a foot, six painted flats, a scalloped wood cone and the lead.
      const skirt = (low, high) => {
        const at = [];
        for (let i = 0; i < 24; i++) {
          const [p, q] = [i, i + 1].map(k => [low(k), high(k)].map(([r, y]) => [Math.sin(k * Math.PI / 12) * r, y, Math.cos(k * Math.PI / 12) * r]));
          at.push(...p[0], ...q[0], ...q[1], ...p[0], ...q[1], ...p[1]);
        }
        const shell = new T.BufferGeometry(); shell.setAttribute('position', new T.Float32BufferAttribute(at, 3)); shell.computeVertexNormals(); return shell;
      };
      const flat = k => Math.abs(k % 4 - 2) / 2, hex = k => .31 * Math.cos(Math.PI / 6) / Math.cos((1 - flat(k)) * Math.PI / 6);
      const cut = k => [hex(k), 1.2 + .19 * flat(k) ** .7], ring = (r, y) => () => [r, y];
      const parts = [[skirt(k => [hex(k), .44], cut), '#f0a313'], [skirt(cut, ring(.13, 1.78)), '#dda76a'], [skirt(ring(.13, 1.78), ring(.02, 2.1)), ink]];
      for (const x of [-2.27, -1.2, 1.2, 2.27]) {
        const pencil = still(G(court, x, FLOOR, -.74));
        B(pencil, trim, .74, .09, .74, 0, .045, 0);
        C(pencil, '#e0695f', .31, .31, .17, 0, .17, 0, 14);
        C(pencil, brass, .33, .33, .22, 0, .355, 0, 14);
        for (const y of [.285, .425]) C(pencil, bronze, .355, .355, .055, 0, y, 0, 14);
        for (const [shape, paint] of parts) add(pencil, shape, mat(paint));
        C(pencil, brass, .24, .1, .1, 0, 2.11, 0, 14);
        B(pencil, trim, .7, .14, .7, 0, 2.23, 0);
      }

      // The entablature carries the name.
      B(court, trim, 5.16, .16, 3.98, 0, 2.8, -2.37);
      B(court, navy, 5.04, .34, 3.86, 0, 3.04, -2.37);
      PL(court, art(640, 80, c => {
        c.font = 'bold 66px Georgia, serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#ffd27a';
        [...'OWNBENCH'].forEach((l, i) => c.fillText(l, 320 + (i - 3.5) * 74, 42));
      }, false), 2.4, .3, 0, 2.985, -.43);

      // Cornice, with a course of square teeth under it.
      B(top, trim, 5.7, .15, 4.5, 0, .075, -2.37);
      for (let i = 0; i < 18; i++) for (const z of [-.4, -4.34]) B(top, trim, .15, .1, .12, (i - 8.5) * .3, -.04, z);
      for (let i = 0; i < 13; i++) for (const s of sides) B(top, trim, .12, .1, .15, s * 2.55, -.04, -.57 - i * .3);
      // The gable, its heavy raking mouldings and overlapping clay tiles.
      const gable = new T.Shape(); gable.moveTo(-2.75, .12); gable.lineTo(2.75, .12); gable.lineTo(0, 1.5); gable.closePath();
      add(top, new T.ExtrudeGeometry(gable, { depth: 3.8, bevelEnabled: false }), mat(navy), 0, 0, -4.27);
      const pitch = Math.atan(.5), run = 2.9 / Math.cos(pitch);
      for (const s of sides) {
        for (const [z, d] of [[-.36, .44], [-4.4, .36]]) {
          B(top, trim, run + .06, .24, d, s * 1.45, .82, z).rotation.z = -s * pitch;
          B(top, brass, run - .3, .07, d - .1, s * 1.36, .7, z).rotation.z = -s * pitch;
        }
        for (let row = 0; row < 6; row++) for (let i = 0; i < 8 + row % 2; i++) {
          const a = Math.max(0, i - row % 2 / 2), b = Math.min(8, i + 1 - row % 2 / 2), u = (row + .5) / 6;
          B(top, clay[(i * 5 + row * 3) % 4], run / 6 + .1, .1, (b - a) * .46 - .015, s * u * 2.9, 1.66 - u * 1.45, -.55 - (a + b) / 2 * .46).rotation.z = -s * (pitch - .1);
        }
        // A blindfolded owl keeps each corner.
        const owl = still(G(top, s * 2.58, .15, -.36, s * .3));
        B(owl, trim, .54, .36, .54, 0, .18, 0);
        blob(owl, brass, 0, .62, 0, .26, .32, .24); blob(owl, brass, 0, 1.02, .01, .27, .23, .24);
        for (const e of sides) {
          N(owl, bronze, .1, .26, e * .17, 1.27, 0).rotation.z = -e * .3;
          blob(owl, bronze, e * .22, .6, -.02, .09, .29, .2);
          C(owl, '#fff0cf', .125, .125, .05, e * .11, 1.02, .235, 12).rotation.x = Math.PI / 2;
        }
        C(owl, ink, .285, .285, .1, 0, 1.07, .01, 14);
        N(owl, red, .06, .15, 0, .93, .26).rotation.x = Math.PI;
      }
      for (let i = 0; i < 8; i++) C(top, clay[i % 2], .13, .13, .44, 0, 1.66, -.84 - i * .46, 8).rotation.x = Math.PI / 2;
      blob(top, brass, 0, 1.74, -.36, .15);
      // A gold tick and a red cross: the verdict.
      const tick = still(G(top, -.55, .6, -.42)), cross = still(G(top, .55, .66, -.42));
      B(tick, brass, .15, .38, .14, -.18, .0, 0).rotation.z = .8; B(tick, brass, .15, .76, .14, .1, .1, 0).rotation.z = -.62;
      for (const s of sides) B(cross, '#e8553a', .16, .74, .14, 0, 0, 0).rotation.z = s * .78;

      // The drum: twelve lit windows between stone piers.
      C(top, stone[1], 1.62, 1.62, 1, 0, 1.22, DOME, 28); C(top, trim, 1.76, 1.76, .1, 0, 1.76, DOME, 28);
      C(top, navy, 1.42, 1.42, .64, 0, 2.12, DOME, 24);
      const pane = new T.Shape(); pane.moveTo(-.15, -.22); pane.lineTo(.15, -.22); pane.lineTo(.15, .06); pane.absarc(0, .06, .15, 0, Math.PI); pane.closePath();
      const arched = new T.ShapeGeometry(pane, 5), lights = [];
      for (let i = 0; i < 12; i++) {
        const a = i * Math.PI / 6, b = a + Math.PI / 12, x = Math.sin(b), z = Math.cos(b);
        B(top, trim, .24, .62, .22, x * 1.46, 2.12, DOME + z * 1.46, b); B(top, trim, .34, 1, .14, x * 1.62, 1.22, DOME + z * 1.62, b);
        const light = add(top, arched, amber, Math.sin(a) * 1.44, 2.12, DOME + Math.cos(a) * 1.44); light.rotation.y = a; lights.push(light);
      }
      C(top, trim, 1.72, 1.6, .13, 0, 2.49, DOME, 28); C(top, brass, 1.6, 1.6, .08, 0, 2.59, DOME, 28);
      // A dome of green copper, sheet by sheet, with a rib over each seam.
      for (let i = 0; i < 16; i++) add(top, new T.SphereGeometry(1.52, 2, 8, i * Math.PI / 8, Math.PI / 8, 0, Math.PI / 2), mat(copper[i % 3]), 0, 2.6, DOME).scale.y = .86;
      const seam = new T.TorusGeometry(1.52, .045, 4, 8, Math.PI / 2);
      for (let i = 0; i < 8; i++) { const rib = add(top, seam, mat('#79bfa8'), 0, 2.6, DOME); rib.scale.y = .86; rib.rotation.y = i * Math.PI / 4 + .2; }
      // Order, order! A giant gavel leans on the dome, lifts and raps twice on its block.
      C(top, brass, .56, .7, .14, 0, 3.89, DOME, 20); C(top, walnut, .5, .5, .14, 0, 3.98, DOME, 20);
      const crown = G(top, 0, 4.05, DOME, -.35), gavel = G(crown, 1.56, -.84, 0), rest = -.75;
      C(gavel, cherry, .34, .34, .5, -2.15, 0, 0, 16);
      for (const s of sides) { C(gavel, brass, .37, .37, .09, -2.15, s * .24, 0, 16); C(gavel, walnut, .4, .4, .2, -2.15, s * .38, 0, 16); }
      C(gavel, cherry, .08, .12, 2, -1, 0, 0, 10).rotation.z = Math.PI / 2;
      C(gavel, brass, .13, .15, .16, -1.76, 0, 0, 10).rotation.z = Math.PI / 2;
      blob(gavel, brass, 0, 0, 0, .16);
      gavel.rotation.z = rest;
      anim(t => {
        const beat = t % 7, u = beat < .6 ? beat / .6 : beat < 1.2 ? beat / .6 - 1 : 0;
        gavel.rotation.z = rest - .26 * Math.sin(Math.PI * u ** .6);
      });

      plaque(top, mark, .74, 0, 2.12, DOME + 1.5);
      for (const flats of [panes, lamps, lights]) one(flats);
      window.TownModels.place(g, 'JudgesScales', 2.75, .04, 1.7, -.48).scale.setScalar(.86);
      for (const part of [court, top]) K.batchScenery(part);
      return 8.4;
    },

    // Lens. A picture palace whose front is a brass magnifying glass, with one film in focus.
    lens(g, mark, reserve) {
      const WALL = -.45, REAR = -4.5, HALF = 2.7, MID = (WALL + REAR) / 2, ROOF = 2.8, REEL = 4.4, X = -.25, EYE = 5.12, FOOT = 2.45, Q = Math.PI / 2;
      square(reserve, HALF, REAR, WALL);
      reserve(0, -.95, .6); reserve(2.3, -.1, .6);
      const teal = '#2f8a83', deep = '#1c5a5c', cream = '#fff0cf', brass = '#f7b944', bronze = '#b9771f', ruby = '#b92f38', wine = '#7d1f2b', ink = '#1f2b3b', wood = '#94482a';
      const stones = ['#cdbd9c', '#bdab8a', '#d9c9a8'], amber = K.cutaway(glow('#ffb84c')), sides = [-1, 1];
      const house = G(g), hall = G(g, 0, ROOF, 0), loupe = G(g, X, EYE, .1), lamps = [];
      const bulb = new T.IcosahedronGeometry(.078, 1);
      const lit = (parent, geo, x, y, z, turn = 0) => { const m = add(parent, geo, amber, x, y, z); m.rotation.y = turn; lamps.push(m); return m; };
      loupe.rotation.x = .05; // It leans out over the street a little.

      // The auditorium has rounded corners, so every course of it is cut from one plan.
      const plan = grow => {
        const s = new T.Shape(), x = HALF + grow, y = (WALL - REAR) / 2 + grow, r = .75 + grow, k = .45 * r;
        s.moveTo(x - r, -y); s.bezierCurveTo(x - k, -y, x, k - y, x, r - y); s.lineTo(x, y - r); s.bezierCurveTo(x, y - k, x - k, y, x - r, y);
        s.lineTo(r - x, y); s.bezierCurveTo(k - x, y, -x, y - k, -x, y - r); s.lineTo(-x, r - y); s.bezierCurveTo(-x, k - y, k - x, -y, r - x, -y); s.closePath(); return s;
      };
      const course = (paint, grow, y, h, edge = .03) => add(house, plump(plan(grow), h, edge, 1), mat(paint), 0, y + h / 2, MID).rotation.x = Q;
      const around = (grow, count, put) => {
        const ring = plan(grow).getSpacedPoints(count);
        for (let i = 0; i < count; i++) {
          const a = ring[i], b = ring[i + 1];
          put((a.x + b.x) / 2, MID + (a.y + b.y) / 2, Math.atan2(a.y - b.y, b.x - a.x), i);
        }
      };
      // Stone blocks for the foot, tiled walls, then cream speed lines and a stepped cornice.
      around(.03, 40, (x, z, turn, i) => B(house, stones[i * 5 % 3], .43, .3 + i % 2 * .04, .24, x, .16, z, turn));
      course(deep, .02, .1, .86); course(brass, .07, .94, .08); course(teal, 0, 1, 1.4);
      for (const y of [2.04, 2.17, 2.3]) course(cream, .05, y, .07, .02);
      course(ruby, .1, 2.38, .06, .02); course(cream, .16, 2.44, .14, .04); course(teal, -.1, 2.56, .16); course(cream, -.24, 2.7, .1);

      // Lamplight shows through glass bricks at the corners and along the back.
      for (const s of sides) for (const [z, from] of [[WALL - .75, s > 0 ? 0 : -Q], [REAR + .75, s > 0 ? Q : 2 * Q]]) {
        const x = s * (HALF - .75);
        lit(house, new T.CylinderGeometry(.77, .77, .98, 6, 1, true, from, Q), x, 1.52, z);
        for (let i = 0; i < 5; i++) add(house, new T.CylinderGeometry(.81, .81, .05, 6, 1, false, from, Q), mat(cream), x, 1.05 + i * .235, z);
        for (let i = 0; i < 4; i++) { const a = from + Q * i / 3; B(house, cream, .06, .98, .05, x + Math.sin(a) * .785, 1.52, z + Math.cos(a) * .785, a); }
      }
      for (const s of sides) {
        lit(house, new T.PlaneGeometry(1.35, .98), s * 1.3, 1.52, REAR - .02, 2 * Q);
        for (let i = 0; i < 5; i++) B(house, cream, 1.35, .05, .06, s * 1.3, 1.05 + i * .235, REAR - .03);
        for (let i = 1; i < 4; i++) B(house, cream, .06, .98, .05, s * (.62 + i * .33), 1.52, REAR - .03);
      }

      // The doors, with a round window in each, under a lit fan.
      for (const s of sides) {
        const x = X + s * .29;
        B(house, ruby, .56, 1.86, .1, x, 1.05, WALL + .06);
        B(house, wine, .4, .62, .03, x, .62, WALL + .12); B(house, '#d4484a', .3, .52, .03, x, .62, WALL + .135);
        lit(house, new T.CircleGeometry(.17, 20), x, 1.5, WALL + .125);
        add(house, new T.TorusGeometry(.18, .035, 6, 20), mat(brass), x, 1.5, WALL + .125);
        B(house, brass, .05, .5, .07, X + s * .08, 1.05, WALL + .15);
        B(house, cream, .16, 2.3, .22, X + s * .67, 1.2, WALL + .08); B(house, brass, .05, 2.2, .05, X + s * .67, 1.2, WALL + .2);
        B(house, brass, .07, .035, 1.7, X + s * .53, .055, .95);
      }
      B(house, brass, 1.2, .07, .16, X, 2.01, WALL + .08);
      lit(house, new T.PlaneGeometry(1.16, .34), X, 2.2, WALL + .08);
      for (let i = 1; i < 6; i++) { const a = i * Q / 3; B(house, cream, .045, .5, .05, X + Math.cos(a) * .27, 2.04 + Math.sin(a) * .2, WALL + .1).rotation.z = a - Q; }
      B(house, stones[2], 1.7, .14, .5, X, .08, WALL + .3);
      B(house, ruby, 1.06, .03, 1.7, X, .055, .95);
      // A framed painting to the left, and a ticket window tucked in by the handle.
      plaque(house, mark, .7, -1.46, 1.52, WALL + .06, 0, brass);
      const hatch = new T.Shape(); hatch.moveTo(-.24, 0); hatch.lineTo(.24, 0); hatch.lineTo(.24, .5); hatch.absarc(0, .5, .24, 0, 2 * Q); hatch.closePath();
      add(house, plump(hatch, .1, .02, 1), mat(cream), .9, 1.16, WALL + .03).scale.set(1.3, 1.14, 1);
      lit(house, new T.ShapeGeometry(hatch, 8), .9, 1.2, WALL + .1);
      for (const s of [-1, 0, 1]) B(house, brass, .03, .56, .04, .9 + s * .12, 1.56, WALL + .11);
      B(house, brass, .7, .07, .26, .9, 1.14, WALL + .13); B(house, brass, .5, .04, .05, .9, 1.42, WALL + .11);

      // A red marquee, bowed like a theatre balcony, with bulbs along both edges.
      const bow = (paint, w, d, y, h, edge = .03) => {
        const s = new T.Shape(); s.absellipse(0, 0, w, d, 0, Math.PI); s.closePath();
        return add(house, plump(s, h, edge, 1), mat(paint), X, y + h / 2, WALL).rotation.x = Q;
      };
      bow(brass, 1.5, 1.04, 2.4, .1); bow(ruby, 1.42, .97, 2.46, .5); bow(brass, 1.5, 1.04, 2.92, .1); bow(cream, 1.2, .8, 2.98, .1);
      const soffit = new T.Shape(); soffit.absellipse(0, 0, 1.25, .84, 0, Math.PI);
      lit(house, new T.ShapeGeometry(soffit), X, 2.39, WALL).rotation.x = Q;
      // The bulbs stop where the handle crosses.
      for (const y of [2.45, 2.97]) for (let i = y < 2.5 ? 5 : 6; i < 17; i++) { const a = i * Q / 8.5; lit(house, bulb, X + Math.cos(a) * 1.52, y, WALL + Math.sin(a) * 1.06); }
      const name = new T.PlaneGeometry(1.9, .4, 12, 1), at = name.attributes.position;
      for (let i = 0; i < at.count; i++) at.setZ(i, .985 * Math.sqrt(1 - (at.getX(i) / 1.435) ** 2));
      add(house, name, art(380, 80, c => {
        c.font = 'bold 72px Georgia, serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#fff1c4';
        [...'LENS'].forEach((l, i) => c.fillText(l, 190 + (i - 1.5) * 86, 43));
      }, false), X, 2.72, WALL).castShadow = false;

      // The hall steps up to a round roof, with a film wound over it.
      const loaf = (paint, r, w, x) => {
        const s = new T.Shape(); s.moveTo(-r, ROOF - REEL - .1); s.lineTo(r, ROOF - REEL - .1); s.absarc(0, 0, r, 0, Math.PI); s.closePath();
        add(hall, plump(s, w, .05, 1), mat(paint), x, REEL - ROOF, MID).rotation.y = Q;
      };
      loaf(teal, 1.5, 1.5, 0);
      for (const s of sides) { loaf(cream, 1.42, .16, s * .8); loaf(teal, 1.38, .5, s * 1.1); loaf(cream, 1.3, .16, s * 1.4); loaf(deep, 1.26, .7, s * 1.75); }
      // The front rises in steps behind the glass.
      for (const [w, top] of [[2.45, 3.5], [2.1, 4.2], [1.72, 5], [1.2, 5.7]]) {
        B(hall, teal, w * 2, top - ROOF, .4, 0, (top - ROOF) / 2, WALL - .3); B(hall, cream, w * 2 + .1, .12, .5, 0, top - ROOF, WALL - .3);
        for (const s of sides) { lit(hall, bulb, s * (w - .06), top - ROOF + .12, WALL - .16); for (const k of [.12, .3]) B(hall, k < .2 ? cream : brass, .08, top - ROOF, .06, s * (w - k), (top - ROOF) / 2, WALL - .09); }
      }

      // Film reels close the two ends, and turn while the film runs.
      const spokes = new T.Shape(); for (let i = 0; i < 3; i++) spokes.absarc(0, 0, 1.6, i * Q * 4 / 3, (i + 1) * Q * 4 / 3);
      for (let i = 0; i < 5; i++) {
        const a = i * Q * .8, hole = new T.Path();
        spokes.holes.push(hole.absarc(Math.cos(a) * .98, Math.sin(a) * .98, .42, 0, 4 * Q));
      }
      const plate = plump(spokes, .16, .04, 1);
      const reels = sides.map(s => {
        const reel = G(hall, s * 2.24, REEL - ROOF, MID);
        C(reel, cream, 1.52, 1.52, .04, s * -.11, 0, 0, 24).rotation.z = Q; C(reel, ink, 1.5, 1.5, .04, s * -.08, 0, 0, 24).rotation.z = Q;
        for (let i = 0; i < 5; i++) {
          const a = i * Q * .8, b = a + Q * .4;
          lit(reel, new T.CircleGeometry(.29, 16), s * -.03, Math.sin(a) * .98, Math.cos(a) * -.98, s * Q);
          C(reel, brass, .09, .09, .08, s * .08, Math.sin(b) * 1.2, Math.cos(b) * -1.2, 10).rotation.z = Q;
        }
        add(reel, plate, mat(cream)).rotation.y = Q;
        add(reel, new T.TorusGeometry(1.58, .09, 6, 40), mat(brass)).rotation.y = Q;
        C(reel, brass, .36, .36, .1, s * .1, 0, 0, 20).rotation.z = Q; C(reel, ruby, .22, .26, .12, s * .18, 0, 0, 16).rotation.z = -s * Q;
        return reel;
      });

      // The film: a dark strip with holes down both edges and the same picture in every frame.
      const poster = art(192, 128, c => {
        c.imageSmoothingEnabled = false;
        ['ownthread', 'tsukiland'].forEach((id, i) => {
          rect(c, cream, i * 96, 0, 96, 128); c.drawImage(window.Paintings.painting({id}), i * 96 + 4, i ? 57 : 5, 88, 66);
          for (const [paint, x, y, w, h] of [[i ? teal : ruby, 10, 80, 76, 14], [ink, 22, 102, 52, 6], [ink, 32, 113, 32, 5]]) rect(c, paint, i * 96 + x, y - i * 74, w, h);
        });
      }, false);
      const cards = [], card = (w, h, i, low, high, matrix) => {
        const geo = new T.PlaneGeometry(w, h), uv = geo.attributes.uv;
        for (let k = 0; k < uv.count; k++) uv.setXY(k, (i * 96 + 4 + uv.getX(k) * 88) / 192, low + uv.getY(k) * (high - low));
        cards.push([geo, matrix]);
      };
      const path = Array.from({ length: 9 }, (_, i) => [REEL + Math.sin(.9 + i * .28) * 1.55, MID + Math.cos(.9 + i * .28) * 1.55]);
      path.push([3.4, MID - 1.56], [2.95, MID - 1.62], [2.68, REAR - .2], [2.4, REAR - .27], [1.95, REAR - .14], [1.4, REAR - .1], [.4, REAR - .1]);
      const reelOff = new T.CatmullRomCurve3(path.map(([y, z]) => new T.Vector3(0, y, z))).getSpacedPoints(42), across = new T.Vector3(-1, 0, 0);
      for (let i = 0; i < 42; i++) {
        const a = reelOff[i], b = reelOff[i + 1], up = a.clone().sub(b).normalize(), out = across.clone().cross(up);
        const long = a.distanceTo(b), turn = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(across, up, out));
        const place = (paint, w, h, d, x, lift) => {
          const m = B(house, paint, w, h, d, 0, 0, 0);
          m.position.copy(a).lerp(b, .5).addScaledVector(out, lift).setX(x); m.quaternion.copy(turn); return m;
        };
        place(ink, 1.3, long + .02, .08, 0, 0);
        for (const s of sides) place(cream, .1, long * .5, .04, s * .53, .035);
        if (i % 4 === 2) card(.84, .6, 0, 57 / 128, 123 / 128, new T.Matrix4().compose(a.clone().lerp(b, .5).addScaledVector(out, .06), turn, new T.Vector3(1, 1, 1)));
      }

      // Down each side, blinds cover the films that are off the subject.
      for (const s of sides) {
        const wall = still(G(house, s * HALF, 0, MID, s * Q)); wall.updateMatrix();
        for (let i = -1; i < 2; i++) {
          const x = i * .84, on = i === -s, drop = on ? .1 : i ? .9 : .5;
          B(wall, brass, .76, 1.02, .08, x, 1.52, .03); B(wall, ink, .66, .92, .04, x, 1.52, .06);
          if (i !== s) card(.62, .88, on ? 0 : 1, 0, 1, new T.Matrix4().makeTranslation(x, 1.52, .085).premultiply(wall.matrix));
          for (let k = 0; k < drop / .1 - .5; k++) B(wall, k % 2 ? ruby : '#cf4146', .68, .1, .05, x, 1.95 - k * .1, .1);
          B(wall, brass, .7, .05, .08, x, 1.98 - drop, .11);
        }
      }
      add(house, K.fuse(cards), K.cutaway(poster)).castShadow = false;

      // The glass bulges out of a thick brass rim.
      const spin = (parent, points, paint, n = 20) => add(parent, new T.LatheGeometry(points.map(p => new T.Vector2(...p)), n), mat(paint));
      spin(loupe, [[1.76, -.2], [1.8, -.34], [1.95, -.4], [2.14, -.38], [2.26, -.3], [2.32, -.14], [2.32, .14], [2.26, .3], [2.14, .38], [2, .4], [1.88, .34], [1.82, .22], [1.76, .1]], brass, 56).rotation.x = Q;
      for (const [r, z] of [[2.31, -.2], [2.31, .2], [1.84, .33]]) add(loupe, new T.TorusGeometry(r, .04, 4, 48), mat(bronze), 0, 0, z);
      lit(loupe, new T.TorusGeometry(2.12, .035, 4, 48), 0, 0, .4); // A neon tube.
      const dish = (sweep = 4 * Q, lift = 0) => {
        const geo = new T.RingGeometry(.001, 1.8, Math.ceil(sweep * 7.6), 5, 0, sweep), { position } = geo.attributes;
        for (let i = 0; i < position.count; i++) position.setZ(i, .15 + lift + .8 * (1 - (position.getX(i) ** 2 + position.getY(i) ** 2) / 3.24));
        return geo;
      };
      add(loupe, dish(), art(512, 512, c => {
        const warm = c.createRadialGradient(256, 256, 20, 256, 256, 256);
        warm.addColorStop(0, '#fffbe6'); warm.addColorStop(.62, '#ffe9ac'); warm.addColorStop(.9, '#ffc965'); warm.addColorStop(1, '#e39a35');
        disc(c, warm, 256, 256, 256);
        c.strokeStyle = '#f0b954'; c.lineWidth = 7;
        for (const r of [160, 212]) { c.beginPath(); c.arc(256, 256, r, 0, 7); c.stroke(); }
        rect(c, '#f0b954', 254, 0, 4, 512); rect(c, '#f0b954', 0, 254, 512, 4);
        c.strokeStyle = '#ffffff'; c.lineCap = 'round'; c.lineWidth = 20;
        for (const [a, b] of [[3.5, 4.25], [4.42, 4.5]]) { c.beginPath(); c.arc(256, 256, 232, a, b); c.stroke(); }
      }, false)).castShadow = false;
      lit(loupe, new T.CircleGeometry(1.8, 40), 0, 0, -.22, 2 * Q);
      for (const turn of [0, Q]) B(loupe, brass, 3.6, .09, .08, 0, 0, -.26).rotation.z = turn;
      // A hand sweeps round as it does on the countdown before a film. Slices laid over each other make it fade.
      const sweep = add(loupe, K.fuse([.04, .3, .6, .9, 1.2].map(a => [dish(a, .025), new T.Matrix4()])), glass('#f08a1d', .2)); sweep.castShadow = false;
      // One film is in focus.
      const button = new T.Shape();
      button.absarc(.5, -.25, .32, -Q, 0); button.absarc(.5, .25, .32, 0, Q); button.absarc(-.5, .25, .32, Q, 2 * Q); button.absarc(-.5, -.25, .32, 2 * Q, 3 * Q); button.closePath();
      add(loupe, plump(button, .4, .08, 2), mat(ruby), 0, 0, .86);
      PL(loupe, art(288, 200, c => {
        // A thick line with round joins rounds the corners.
        const cushion = (paint, wide, ...points) => {
          c.fillStyle = c.strokeStyle = paint; c.lineJoin = 'round'; c.lineWidth = wide; c.beginPath();
          for (const p of points) c.lineTo(...p);
          c.closePath(); c.fill(); c.stroke();
        };
        cushion('#ee3530', 100, [50, 50], [238, 50], [238, 150], [50, 150]);
        cushion('#ff6a55', 14, [46, 22], [242, 22]);
        cushion('#fff9ea', 14, [112, 54], [196, 104], [112, 154]);
      }, false), 1.54, 1.07, 0, 0, 1.09);

      // Its handle leans on the pavement like a buttress.
      const stick = still(G(loupe)); stick.rotation.z = Math.atan((FOOT - X) / EYE);
      spin(stick, [[0, -5.74], [.36, -5.74], [.46, -5.62], [.47, -5.42], [.4, -5.27]], brass);
      spin(stick, [[.37, -5.28], [.42, -5.02], [.44, -4.6], [.41, -4.1], [.35, -3.6], [.33, -3.4]], wood);
      for (const [paint, r, h, y] of [[wine, .45, .05, -4.72], [wine, .447, .05, -4.6], [wine, .443, .05, -4.48], [brass, .42, .16, -3.36], [brass, .32, .5, -2.98], [brass, .45, .5, -2.44]]) C(stick, paint, r, r, h, 0, y, 0, 20);
      for (const [r, y] of [[.43, -5.23], [.38, -3.25], [.39, -2.72]]) lit(stick, new T.CylinderGeometry(r, r, .06, 20), 0, y, 0);
      C(house, stones[1], .6, .64, .2, 2.28, .1, -.14, 20); C(house, stones[2], .55, .58, .1, 2.28, .25, -.14, 20);

      // Twin spools feed the brass projector beside the entrance.
      const projector = G(g, 3.85, 0, 2, -.55);
      reserve(3.85, 1.9, .9);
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
      anim(t => { for (const reel of reels) reel.rotation.x = -t * .22; sweep.rotation.z = -t * .5; });
      // Everything lit in one group is drawn as one mesh.
      for (const parent of new Set(lamps.map(m => m.parent)))
        K.join(parent, lamps.filter(m => m.parent === parent).map(m => (m.updateMatrix(), [m, m.matrix])), amber, false).castShadow = false;
      for (const part of [house, hall, loupe, projector]) K.batchScenery(part);
      return 8;
    },

    // LanternOS: a phone put to bed. It stands in a wooden dock, and its apps close their shutters for the night.
    lanternos(g, mark, reserve) {
      square(reserve, 2.7, -4.5); reserve(0, -.75, .6);
      const enamel = '#ffe3aa', sage = '#7fb09a', brass = '#e6ab45', oak = '#ab6a3b', honey = '#d2935a', walnut = '#7a4429', night = '#2c3668', coral = '#e2604a', plum = '#76509f', lilac = '#f0dcc8';
      const leaves = ['#5c9a58', '#4a864f', '#78b064'], stones = ['#dcbf8c', '#cbaa75', '#e2c996'], sides = [-1, 1];
      const W = 3.5, H = 6.3, DEEP = 2.3, LEAN = .14, V = (...p) => new T.Vector3(...p);
      const bed = G(g), phone = G(g, 0, .32, -1);
      phone.rotation.x = -LEAN;
      const flat = m => tilt(m, Math.PI / 2), ball = new T.SphereGeometry(1, 10, 6), bead = new T.SphereGeometry(1, 7, 5);
      const blob = (p, c, x, y, z, rx, ry = rx, rz = rx) => { const m = add(p, rx < .12 ? bead : ball, typeof c === 'string' ? mat(c) : c, x, y, z); m.scale.set(rx, ry, rz); return m; };
      // Rounded tiles make the phone, its screen and its apps. A tile with a hole in it makes a frame.
      const tile = (w, h, r, y = 0) => {
        const s = new T.Shape();
        [[1, 1], [-1, 1], [-1, -1], [1, -1]].forEach(([a, b], i) => s.absarc(a * (w / 2 - r), y + b * (h / 2 - r), r, i * Math.PI / 2, (i + 1) * Math.PI / 2));
        return s;
      };
      const frame = (w, h, r, rim, depth) => {
        const s = tile(w, h, r); s.holes.push(tile(w - 2 * rim, h - 2 * rim, r - rim * .7));
        return new T.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 5 });
      };
      const moon = r => {
        const s = new T.Shape(), a = .75, c = r * .45, x = r * Math.cos(a) - c, y = r * Math.sin(a), b = Math.atan2(y, x);
        s.absarc(0, 0, r, a, 2 * Math.PI - a); s.absarc(c, 0, Math.hypot(x, y), 2 * Math.PI - b, b, true);
        return new T.ExtrudeGeometry(s, { depth: .07, bevelEnabled: false, curveSegments: 12 });
      };

      // The case: cream enamel in front, a brass band, and a sage back.
      add(phone, plump(tile(W, H, .62, H / 2), 1, .2, 4), mat(enamel), 0, 0, -.5);
      add(phone, plump(tile(W + .12, H + .12, .68, H / 2), .42, .05, 1), mat(brass), 0, 0, -.92);
      add(phone, plump(tile(W, H, .62, H / 2), 1.45, .22, 4), mat(sage), 0, 0, .725 - DEEP);

      // The screen, with a brass rim and a tray for the bottom row.
      const LOW = 1.86, TALL = 3.94, ROW = LOW + .54, STEP = .9;
      add(phone, plump(tile(3, TALL, .3, LOW + TALL / 2), .1, .03, 1), mat(night));
      add(phone, frame(3.12, TALL + .12, .36, .1, .1), mat(brass), 0, LOW + TALL / 2, 0);
      add(phone, plump(tile(2.86, .88, .26, ROW), .06, .02, 1), mat('#4d5a99'), 0, 0, .05);
      // The earpiece and the front camera.
      add(phone, plump(tile(.9, .13, .06, H - .25), .06, .02, 1), mat(walnut));
      flat(C(phone, night, .08, .08, .06, -.68, H - .25, 0, 12));

      // Six lit pictures and a warm lamp share one canvas and one mesh.
      const [canvas, c] = window.Play.kit.canvasOf(512, 256), SIZE = 128;
      const picture = (i, sky, draw) => {
        c.save(); c.translate(i % 4 * SIZE, Math.floor(i / 4) * SIZE); c.beginPath(); c.rect(0, 0, SIZE, SIZE); c.clip();
        rect(c, sky, 0, 0, SIZE, SIZE);
        const lamp = c.createRadialGradient(64, 64, 6, 64, 64, 80);
        lamp.addColorStop(0, '#fff3c866'); lamp.addColorStop(1, '#fff3c800'); c.fillStyle = lamp; c.fillRect(0, 0, SIZE, SIZE);
        draw(); c.restore();
      };
      picture(0, '#4fb0de', () => { for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; line(c, '#f7a823', 64 + Math.cos(a) * 34, 60 + Math.sin(a) * 34, 64 + Math.cos(a) * 46, 60 + Math.sin(a) * 46, 8); } disc(c, '#ffc53a', 64, 60, 27); });
      picture(1, '#ee6f4e', () => { rect(c, '#fffaf0', 24, 38, 80, 54); line(c, '#c98a63', 24, 38, 64, 70, 5); line(c, '#c98a63', 104, 38, 64, 70, 5); disc(c, '#d9432f', 64, 70, 9); });
      picture(2, '#f7b52e', () => { rect(c, '#fffaf0', 34, 24, 60, 80); for (let i = 0; i < 4; i++) rect(c, '#c9a05a', 43, 38 + i * 15, i === 3 ? 24 : 42, 6); line(c, '#d9553f', 72, 96, 100, 60, 9); });
      picture(3, '#6fbd5e', () => { line(c, '#fff3d0', 18, 108, 56, 74, 13); line(c, '#fff3d0', 56, 74, 112, 88, 13); c.fillStyle = '#d9432f'; c.beginPath(); for (const p of [[46, 50], [82, 50], [64, 84]]) c.lineTo(...p); c.fill(); disc(c, '#d9432f', 64, 44, 20); disc(c, '#fffaf0', 64, 44, 8); });
      picture(4, '#b07fd6', () => { disc(c, '#51357a', 46, 88, 14); disc(c, '#51357a', 88, 80, 14); line(c, '#51357a', 56, 88, 56, 38, 8); line(c, '#51357a', 98, 80, 98, 30, 8); line(c, '#51357a', 54, 40, 100, 32, 13); });
      picture(5, '#3fae9f', () => { rect(c, '#2c4a56', 24, 44, 80, 52); rect(c, '#2c4a56', 48, 34, 32, 14); disc(c, '#fffaf0', 64, 70, 21); disc(c, '#3b8ea0', 64, 70, 13); disc(c, '#ffc53a', 93, 55, 5); });
      picture(6, '#ffb442', () => {});
      const lit = [], shining = new T.MeshBasicMaterial({ map: K.pixelTexture(canvas), alphaTest: .5 });
      const pane = (i, x, y, z, size) => {
        const card = new T.PlaneGeometry(size, size), { uv } = card.attributes;
        for (let k = 0; k < 4; k++) uv.setXY(k, (i % 4 + .03 + uv.getX(k) * .94) / 4, (1 - Math.floor(i / 4) + .03 + uv.getY(k) * .94) / 2);
        lit.push([card, new T.Matrix4().makeTranslation(x, y, z)]);
      };
      // The apps are windows. Some are up late, the rest have their shutters down.
      const casing = frame(.8, .8, .22, .1, .16), crescent = moon(.14);
      const shutter = (paint, x, y) => {
        const blind = G(phone, x, y + .31, .125);
        for (let i = 0; i < 5; i++) tilt(B(blind, i % 2 ? light(paint, .14) : dark(paint, .12), .61, .13, .03, 0, -.06 - i * .122, 0), -.2);
        B(blind, brass, .62, .05, .07, 0, -.62, .01); add(blind, crescent, mat(enamel), .03, -.31, .02).rotation.z = .5;
        return blind;
      };
      const grid = [[4, 'sign', '#e9a92f'], ['#3f9f8f', 3, 5], [1, '#76509f', 2], ['#e2604a', 0, '#5b8fd0']];
      let sleepy;
      grid.forEach((row, r) => row.forEach((app, k) => {
        const x = (k - 1) * .98, y = ROW + r * STEP;
        if (app === 'sign') { plaque(phone, mark, .72, x, y, .1, 0, brass); return; }
        add(phone, casing, mat(enamel), x, y, .04);
        if (typeof app === 'string') still(shutter(app, x, y)); else pane(app, x, y, .092, .66);
        if (app === 5) sleepy = shutter('#2f8f86', x, y);
      }));

      // The home button is the front door.
      const home = still(G(phone, 0, .98, 0));
      R(home, brass, .8, .1, 0, 0, .04); flat(C(home, coral, .76, .76, .12, 0, 0, .02, 28));
      for (const x of [-.36, 0, .36]) B(home, '#b8432f', .035, 1.4 - Math.abs(x) * .5, .02, x, 0, .08);
      add(home, frame(.62, .62, .18, .1, .1), mat(enamel), 0, .12, .06); pane(6, 0, 1.1, .11, .48);
      for (const y of [-.3, .3]) B(home, brass, .42, .1, .05, -.52, y, .1);
      blob(home, brass, .54, -.08, .16, .1);
      // Back and Recents sit either side of it, as they do on every Android phone.
      const back = new T.Shape([[-.24, 0], [.16, -.23], [.16, .23]].map(p => new T.Vector2(...p)));
      for (const [s, shape] of [[-1, back], [1, tile(.4, .4, .1)]]) {
        add(phone, new T.ExtrudeGeometry(shape, { depth: .02, bevelThickness: .03, bevelSize: .05, bevelSegments: 1, curveSegments: 3 }), mat(brass), s * 1.3, 1.36, .02);
        const glint = new T.ShapeGeometry(shape, 3), { uv } = glint.attributes;
        for (let k = 0; k < uv.count; k++) uv.setXY(k, .625, .25);
        lit.push([glint, new T.Matrix4().makeTranslation(s * 1.3, 1.36, .075)]);
      }
      add(phone, K.fuse(lit), shining).castShadow = false;

      // Round windows in the sides and the camera bump.
      const round = [], glassy = new T.CircleGeometry(1, 20), uv = glassy.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, .208 + uv.getX(i) * .217, .413 + uv.getY(i) * .181);
      const porthole = (x, y, z, turn, r) => {
        const port = still(G(phone, x, y, z, turn));
        flat(C(port, walnut, r + .13, r + .15, .1, 0, 0, .02, 20)); R(port, brass, r + .03, .08, 0, 0, .08);
        round.push([glassy, new T.Matrix4().compose(V(x, y, z).add(V(Math.sin(turn), 0, Math.cos(turn)).multiplyScalar(.09)), port.quaternion, V(r, r, r))]);
      };
      add(phone, plump(tile(1.75, 1.75, .5), .34, .1, 2), mat('#5f937f'), -.62, 4.95, -DEEP);
      porthole(-.95, 5.28, -DEEP - .17, Math.PI, .34); porthole(-.3, 4.62, -DEEP - .17, Math.PI, .34);
      flat(C(phone, '#ffe9a8', .13, .13, .06, -.3, 5.3, -DEEP - .18, 12)); flat(C(phone, night, .13, .13, .06, -.95, 4.6, -DEEP - .18, 12));
      for (const y of [2.5, 4.1]) porthole(W / 2, y, -1.62, Math.PI / 2, .32);
      porthole(-W / 2, 4.6, -1.62, -Math.PI / 2, .32);
      add(phone, K.fuse(round), K.WINDOW(enamel, false));
      // Volume and power buttons.
      for (const [y, h] of [[4.75, 1.1], [3.5, .62]]) add(phone, plump(tile(.3, h, .15), .3, .06, 2), mat(coral), W / 2 + .08, y, -.92).rotation.y = Math.PI / 2;

      // The nightcap tips over one corner. Each stripe is a ring of the same bent cone.
      const bend = new T.CatmullRomCurve3([V(1.08, 5.75, -1.15), V(1.42, 6.17, -1.15), V(1.72, 6.75, -1.12), V(2, 7.25, -1.05), V(2.42, 7.28, -.95), V(2.6, 6.8, -.85), V(2.57, 5.75, -.8)]);
      const girth = u => T.MathUtils.lerp(.12, 1.04, 1 - T.MathUtils.smoothstep(u, .1, .72));
      const BANDS = 9, FINE = 3, AROUND = 20;
      for (let b = 0; b < BANDS; b++) {
        const at = [], out = [], index = [];
        for (let k = 0; k <= FINE; k++) {
          const u = (b + k / FINE) / BANDS, p = bend.getPointAt(u), along = bend.getTangentAt(u), across = V(along.y, -along.x, 0).normalize(), rx = girth(u), rz = rx * (1.24 - .24 * u);
          for (let i = 0; i <= AROUND; i++) {
            const a = i / AROUND * 2 * Math.PI, s = Math.sin(a), q = Math.cos(a);
            at.push(p.x + across.x * q * rx, p.y + across.y * q * rx, p.z + s * rz);
            out.push(...V(across.x * q / rx, across.y * q / rx, s / rz).normalize().toArray());
            if (k && i) { const n = at.length / 3 - 1, m = n - AROUND - 1; index.push(m - 1, n - 1, m, m, n - 1, n); }
          }
        }
        const band = new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(at, 3)).setAttribute('normal', new T.Float32BufferAttribute(out, 3));
        band.setIndex(index); add(phone, band, mat(b % 2 ? lilac : plum));
      }
      const brim = add(phone, new T.TorusGeometry(1, .24, 8, 24), mat(enamel), 1.08, 5.75, -1.15);
      brim.scale.set(1.27, 1.03, 1.1); brim.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(V(0, 0, 1), V(.77, -.64, 0).normalize(), V(.64, .77, 0).normalize()));
      blob(phone, brass, 2.57, 5.55, -.8, .31);

      // A brass crook holds the lantern out over the garden.
      const crook = new T.CatmullRomCurve3([V(-.95, 6.2, -1.1), V(-1, 6.95, -1.1), V(-1.45, 7.45, -1.1), V(-2.05, 7.35, -1.1), V(-2.36, 6.95, -1.1)]);
      add(phone, new T.TubeGeometry(crook, 18, .13, 8), mat(brass)); C(phone, brass, .24, .34, .22, -.95, 6.38, -1.1, 12); blob(phone, brass, -2.36, 6.93, -1.1, .19);
      const lantern = G(phone, -2.36, 6.86, -1.1);
      lantern.rotation.x = LEAN;
      C(lantern, brass, .05, .05, .3, 0, -.12, 0, 6); N(lantern, plum, .5, .44, 0, -.42, 0, 6); C(lantern, brass, .5, .5, .1, 0, -.67, 0, 6);
      C(lantern, glow('#ffc552'), .34, .34, .72, 0, -1.06, 0, 6);
      for (let i = 0; i < 6; i++) B(lantern, brass, .08, .76, .08, Math.sin(i * Math.PI / 3) * .39, -1.06, Math.cos(i * Math.PI / 3) * .39, i * Math.PI / 3);
      C(lantern, brass, .47, .4, .14, 0, -1.47, 0, 6); blob(lantern, brass, 0, -1.58, 0, .1);
      const halo = K.lanternHalo(3, '#ffdf90', .8); halo.position.y = -1.06; lantern.add(halo);

      // White flowers grow on the vine and in the bed.
      const bloom = (p, x, y, z, turn = 0) => {
        const flower = still(G(p, x, y, z)); flower.rotation.z = turn;
        C(flower, '#fffaf0', .15, .03, .12, 0, 0, 0, 7); blob(flower, brass, 0, .06, 0, .055);
      };
      // The charging cable leaves the plug and comes up out of the flowers as a vine.
      const run = new T.CatmullRomCurve3([[-1.9, 1.75, -1.65], [-2.5, 1.72, -1.65], [-2.72, 1.3, -1.4], [-2.5, .95, -.9], [-2.02, 1.2, -.5], [-1.88, 1.9, -.5], [-1.9, 2.6, -1], [-1.86, 3.4, -1.75], [-1.92, 4.1, -1.0], [-1.86, 4.9, -.5],
        [-1.86, 5.6, -.9], [-1.62, 6.18, -1.1], [-1.1, 6.42, -1.0]].map(p => V(...p))), CORD = .32;
      const stretch = (from, to, n) => new T.CatmullRomCurve3(Array.from({ length: n + 1 }, (_, i) => run.getPointAt(from + (to - from) * i / n)));
      add(phone, new T.TubeGeometry(stretch(0, CORD, 14), 24, .09, 7), mat('#fff6e2')); add(phone, new T.TubeGeometry(stretch(CORD, 1, 30), 48, .07, 6), mat(leaves[1]));
      B(phone, brass, .1, .52, .7, -1.76, 1.75, -1.65); B(phone, '#fff6e2', .42, .36, .52, -1.98, 1.75, -1.65);
      for (let i = 0; i < 3; i++) C(phone, coral, .16 - i * .015, .16 - i * .015, .07, -2.24 - i * .1, 1.75, -1.65, 10).rotation.z = Math.PI / 2;
      const leaf = new T.OctahedronGeometry(1);
      for (let i = 0; i < 34; i++) {
        const u = CORD + .02 + (i + .5) / 34 * (.97 - CORD), p = run.getPointAt(u), way = i % 2 ? 1 : -1;
        const m = add(phone, leaf, mat(leaves[i % 3]), p.x - .06, p.y + .05, p.z + way * .17);
        m.scale.set(.06, .13, .2).multiplyScalar(.9 + i * 7 % 5 * .12); m.rotation.x = way * (.3 + i * 5 % 4 * .3);
        if (i % 5 === 2) bloom(phone, p.x - .14, p.y, p.z - way * .1, Math.PI / 2);
      }

      // The dock is a bed: a stone foot, oak rails, brass knobs on the posts, and a porch with a lamp on either side.
      B(bed, walnut, 5.1, .36, 4.1, 0, .18, -2.35);
      const rails = [[0, -.18, 0, 5.2], [Math.PI / 2, 2.6, -2.35, 4.2], [Math.PI, -4.44, 0, 5.2], [-Math.PI / 2, 2.6, -2.35, 4.2]];
      rails.forEach(([turn, d, mid, w], i) => {
        const face = still(G(bed, i % 2 ? Math.sin(turn) * d : 0, 0, i % 2 ? mid : d, turn));
        for (let k = 0; k < 8; k++) if (i || Math.abs(k - 3.5) > 1.6) B(face, stones[k * 5 % 3], w / 8 - .02, .24, .3, (k - 3.5) * w / 8, .12, -.02);
        if (i) B(face, oak, w, .4, .2, 0, .44, 0); if (i) B(face, honey, w, .08, .26, 0, .66, 0);
      });
      const globes = [];
      for (const s of sides) {
        B(bed, '#5b3b2c', .82, .2, 3.9, s * 2.15, .45, -2.35);
        for (const [x, z, tall, r] of [[2.55, -.2, 1.2, .17], [1.22, -.2, .95, .13]]) {
          C(bed, honey, r, r, tall, s * x, tall / 2, z, 12);
          for (const y of [.3, tall - .16]) C(bed, walnut, r + .05, r + .05, .08, s * x, y, z, 12);
          if (x > 2) blob(bed, brass, s * x, tall + r, z, r * 1.3); else globes.push(blob(bed, glow('#ffc552'), s * x, tall + r, z, .19));
        }
        B(bed, oak, 1.2, .5, .12, s * 1.88, .55, -.2); B(bed, honey, 1.2, .1, .18, s * 1.88, .84, -.2); B(bed, honey, .84, .24, .06, s * 1.88, .54, -.13);
        C(bed, honey, .19, .19, 3, s * 2.42, 1.5, -4.34, 12); for (const y of [.8, 2.2, 2.86]) C(bed, walnut, .25, .25, .1, s * 2.42, y, -4.34, 12);
        blob(bed, brass, s * 2.42, 3.2, -4.34, .27);
      }
      for (let i = 0; i < 5; i++) B(bed, i % 2 ? honey : '#dba268', .44, .08, 1.0, (i - 2) * .45, .4, -.55);
      B(bed, stones[2], 2.3, .22, .34, 0, .11, .02);
      // A patchwork quilt hangs over each side.
      const patches = ['#8a63b0', '#3f9f8f', coral, '#f0b13c'];
      for (const s of sides) {
        for (let i = 0; i < 6; i++) for (let k = 0; k < 3; k++) {
          const paint = (i + k) % 2 ? '#fff0d2' : patches[(i + k * 3 + (s > 0)) / 2 % 4 | 0], z = -1.1 - i * .46;
          if (k) B(bed, paint, .1 + (i + k) % 2 * .03, .29, .44, s * 2.74, .86 - k * .29, z); else B(bed, paint, .4, .1, .44, s * 2.59, .75, z);
        }
        B(bed, plum, .15, .07, 2.78, s * 2.74, .13, -2.25);
      }
      // The headboard, with a moon and a snore on the back, and a pillow behind the phone.
      const board = new T.Shape(); board.moveTo(-2.4, .3); board.lineTo(2.4, .3); board.lineTo(2.4, 2.55); board.bezierCurveTo(1.5, 2.6, 1.2, 3.3, 0, 3.3); board.bezierCurveTo(-1.2, 3.3, -1.5, 2.6, -2.4, 2.55);
      add(bed, plump(board, .24, .06, 2), mat(oak), 0, 0, -4.38);
      const roll = new T.CatmullRomCurve3([[-2.4, 2.55], [-1.75, 2.66], [-1, 3.06], [0, 3.28], [1, 3.06], [1.75, 2.66], [2.4, 2.55]].map(([x, y]) => V(x, y, -4.38)));
      add(bed, new T.TubeGeometry(roll, 22, .13, 7), mat(walnut));
      for (let i = 0; i < 7; i++) B(bed, i % 2 ? '#8f5635' : '#9d623e', .55, 1.5 + .45 * Math.cos((i - 3) * .42) ** 2, .08, (i - 3) * .57, 1.45 + .22 * Math.cos((i - 3) * .42) ** 2, -4.51);
      add(bed, moon(.5), mat(brass), .55, 1.62, -4.54).rotation.y = Math.PI;
      for (const [x, y, size] of [[-.25, 1.5, .26], [-.75, 1.85, .34]]) {
        const snore = still(G(bed, x, y, -4.57));
        for (const v of [-1, 1]) B(snore, brass, size, size * .24, .07, 0, v * size / 2, 0);
        B(snore, brass, size * 1.25, size * .24, .06, 0, 0, 0).rotation.z = -.85;
      }
      const soft = (from, to, paint, rings) => {
        const band = new T.SphereGeometry(1, 18, rings, 0, 2 * Math.PI, from, to - from).rotateZ(Math.PI / 2), { position, normal } = band.attributes, size = [2.05, .95, .46];
        for (let i = 0; i < position.count; i++) {
          const p = [position.getX(i), position.getY(i), position.getZ(i)], by = p.reduce((n, v) => n + v ** 4, 0) ** -.25;
          position.setXYZ(i, ...p.map((v, k) => v * by * size[k])); normal.setXYZ(i, ...V(...p.map((v, k) => (v * by) ** 3 / size[k])).normalize().toArray());
        }
        tilt(add(bed, band, mat(paint), 0, 2.75, -3.88), -.1);
      };
      const END = .78, STRIPE = (Math.PI - 2 * END) / 9;
      for (const from of [0, Math.PI - END]) soft(from, from + END, '#fff8e8', 4);
      for (let i = 0; i < 9; i++) soft(END + i * STRIPE, END + (i + 1) * STRIPE, i % 2 ? '#fff8e8' : '#8fa8d6', 2);
      // Lavender fills the bed, with a few of the white flowers.
      for (const s of sides) for (let i = 0; i < 9; i++) {
        const x = s * (2.16 + (i % 2 - .5) * .3), z = -.55 - i * .43;
        blob(bed, leaves[i % 3], x, .62, z, .34, .28, .3);
        for (let k = 0; k < 4; k++) { const a = k * 1.7 + i; N(bed, k % 2 ? '#8a6cc4' : '#a78ade', .075, .42, x + Math.cos(a) * .17, 1 + k % 3 * .06, z + Math.sin(a) * .17, 6); }
        if (i % 2) for (let k = 0; k < 2; k++) bloom(bed, x + s * .14 - k * .26, .95, z + .16 - k * .3, -s * .35);
      }
      K.join(bed, globes.map(m => (m.updateMatrix(), [m, m.matrix])), globes[0].material, false);
      for (const part of [bed, phone]) K.batchScenery(part);
      const day = new T.Color(.97, .94, .86), dusk = new T.Color(1.12, .98, .74);
      anim(t => {
        shining.color.lerpColors(day, dusk, getAtm().uDusk.value);
        sleepy.scale.y = T.MathUtils.clamp(.55 + .8 * Math.sin(t * .4), .14, 1);
        lantern.rotation.z = .045 * Math.sin(t * 1.1);
      });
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
      return 7.8;
    },

    // Mockfinch: a birdhouse for a theatre. The round hole is the stage and a finch has the floor.
    mockfinch(lot, mark, reserve) {
      const FRONT = -.4, REAR = -4.3, MID = (FRONT + REAR) / 2, LONG = FRONT - REAR, EAVES = 3.4, CY = 3.62, HOLE = 1;
      square(reserve, 2.6, REAR - .1, FRONT + .15);
      const cream = '#fff0d0', sand = '#f3d6a0', gold = '#f3b53c', walnut = '#6b3720', red = '#c62f2a', navy = '#1f3f66', ink = '#22303d', coral = '#ea6a3a';
      const honey = ['#cf8a45', '#c27c39', '#d99752', '#b87033'], stone = ['#cdbd9c', '#bdab8a', '#d9c9a8'], blues = ['#2d63a0', '#3673b3', '#28578f'];
      const g = G(lot), top = G(lot, 0, EAVES, 0), sides = [-1, 1], panes = [];
      const V = (...p) => new T.Vector3(...p), { lerp } = T.MathUtils;
      const steps = (n, at) => Array.from({ length: n + 1 }, (_, i) => at(i / n));
      const bend = (t, a, b, c, d) => (1 - t) ** 3 * a + 3 * t * (1 - t) ** 2 * b + 3 * t * t * (1 - t) * c + t ** 3 * d;
      // A skin stretched over matching lines. Each line is a crisp edge.
      const stretch = lines => {
        const at = [], index = [], skin = new T.BufferGeometry();
        for (let k = 1; k < lines.length; k++) lines[k].forEach((p, i) => {
          const n = at.length / 3;
          at.push(...lines[k - 1][i], ...p);
          if (i) index.push(n - 2, n - 1, n, n - 1, n + 1, n);
        });
        skin.setAttribute('position', new T.Float32BufferAttribute(at, 3));
        skin.setIndex(index); skin.computeVertexNormals();
        return skin;
      };
      const loft = (parent, paint, lines) => add(parent, stretch(lines), typeof paint === 'string' ? mat(paint) : paint);

      const orb = new T.SphereGeometry(1, 10, 7), bulbs = [];
      const ball = (parent, c, r, x, y, z) => { const m = add(parent, orb, mat(c), x, y, z); m.scale.setScalar(r); return m; };
      const hoop = (parent, c, r, tube, x, y, z) => add(parent, new T.TorusGeometry(r, tube, 6, 20), mat(c), x, y, z);
      const cutout = (parent, c, points, deep, x, y, z) => add(parent, new T.ExtrudeGeometry(new T.Shape(points.map(p => new T.Vector2(...p))), { depth: deep, bevelEnabled: false }), mat(c), x, y, z);

      // One slope of the roof: u runs from the ridge to the eaves, w from the front to the back.
      const over = (s, u, w, out = 0) => {
        const at = u => V(bend(u, 0, .7, 1.9, 3.05), bend(u, 6.95, 5.35, 4, 3.5), 0), p = at(u), q = at(u + .01).sub(p).normalize();
        return V(s * Math.max(0, p.x - q.y * out), p.y + q.x * out + .3 * (2 * w - 1) ** 2 * (1 - .6 * u) - EAVES, lerp(lerp(.6, .05, u), lerp(-5.05, -4.75, u), w));
      };
      // How high a wall can rise before it meets that slope.
      const under = (x, w) => {
        let u = .5;
        for (let i = 2; i < 12; i++) u += (over(1, u, w, -.15).x < x ? 1 : -1) / 2 ** i;
        return over(1, u, w, -.15).y + EAVES;
      };
      // Feathers for tiles: each has a raised quill and a rounded tip, and overlaps the row below.
      const blade = (at, shut) => [[-1, -.1], [-1, 0], [0, .05], [1, 0], [1, -.1], ...shut ? [[-1, -.1]] : []].map(([side, out]) => [[0, 1], [.5, 1], [.74, .86], [.9, .55], [1, .08]].map(([t, wide]) => at(side * wide, t, out)));
      const feather = (s, u0, u1, w, half, paint) => {
        loft(top, paint, blade((side, t, out) => over(s, lerp(u0, u1, t), w - s * side * half, lerp(.01, .1, t) + out), u1 > 1));
      };
      // The same feather lying flat, for trimmings.
      const flat = stretch(blade((x, t, out) => V(-x, -t, out), true));
      const plume = (parent, paint, w, l, x, y, z, turn = 0) => { const m = add(parent, flat, mat(paint), x, y, z); m.scale.set(w, l, 1); m.rotation.z = turn; return m; };
      const rows = [[0, .2, 9], [.1, .34, 9], [.24, .48, 9], [.38, .6, 9], [.5, .8, 8], [.68, 1.07, 8]];
      for (const s of sides) rows.forEach(([u0, u1, n], row) => {
        for (let i = 0; i <= n - (row + 1) % 2; i++) {
          const w = (i + (row + 1) % 2 / 2) / n;
          feather(s, u0, u1, T.MathUtils.clamp(w, .03, .97), .56 / n, row === 3 ? [gold, '#ffc85c'][i % 2] : row > 3 ? [navy, '#24507d', '#1c3a5e'][(i + row) % 3] : blues[(i * 2 + row) % 3]);
        }
      });
      // The boards under them.
      const deck = out => [.02, .25, .5, .75, .98].map(w => [...steps(8, t => over(-1, 1 - t, w, out)), ...steps(8, t => over(1, t, w, out)).slice(1)]);
      loft(top, navy, deck(-.04).reverse()); loft(top, walnut, deck(-.24));
      // A squared timber bent along a row of [point, outward direction] stops.
      const timber = (parent, stops, deep, wide, paint) => loft(parent, paint, [[1, -1], [1, 1], [-1, 1], [-1, -1], [1, -1]].map(([a, c]) => stops.map(([p, out], i) => {
        const along = stops[Math.min(i + 1, stops.length - 1)][0].clone().sub(stops[Math.max(i - 1, 0)][0]);
        return p.clone().addScaledVector(out, a * deep / 2).addScaledVector(along.cross(out).normalize(), c * wide / 2);
      })));
      // Gold along the ridge, the eaves and both gables, with bulbs up the gables.
      timber(top, steps(8, w => [over(1, 0, w).setX(0).add(V(0, .12, 0)), V(0, 1, 0)]), .3, .3, gold);
      for (const s of sides) timber(top, steps(4, w => [over(s, 1, w, -.14), V(0, 1, 0)]), .22, .14, gold);
      for (const w of [0, 1]) {
        const out = w ? -1 : 1, face = still(G(top, 0, 0, 0, w ? Math.PI : 0));
        for (const s of sides) {
          const rake = (deep, z) => steps(10, u => { const p = over(s, u, w, deep); return [p.clone().setZ(p.z + z * out), over(s, u, w, deep + 1).sub(p).normalize()]; });
          timber(top, rake(-.02, .06), .36, .3, navy);
          timber(top, rake(-.25, .05), .14, .2, gold);
          for (let i = 0; i < 11; i++) {
            bulbs.push(over(s, (i + .5) / 11, w, -.25).add(V(0, EAVES, .16 * out)));
          }
          ball(top, gold, .17, ...over(s, 1.02, w, -.08).add(V(0, 0, .06 * out)));
          // Feathers run down the edge of the wing.
          for (let i = 0; i < 7; i++) {
            const u = i / 7.2, p = over(s, u, w, -.03), q = over(s, u + .12, w, -.03);
            plume(face, [blues[1], navy, blues[0]][i % 3], .23, Math.min(.98, 4.7 * (1 - u)), p.x * out, p.y, p.z * out + .2 + i % 2 * .02, Math.atan2((q.x - p.x) * out, p.y - q.y));
          }
        }
        S(top, gold, .24, 0, over(1, 0, w).y + .16, w ? -5.05 : .6);
      }

      // Plank walls that lean out a little as they rise. A round hole is sawn through each gable.
      const half = y => 2.2 + .07 * y;
      const gable = (wall, w, cy, r, n, z, paint) => {
        const fine = n > 1 ? 3 : 24;
        for (let i = 0; i < n; i++) {
          const a = 2 * i / n - .995, b = 2 * (i + 1) / n - 1.005, foot = [[a * half(0), 0], [b * half(0), 0]];
          const rim = side => steps(fine, t => { const x = lerp(a, b, t) * half(cy); return [x, cy + side * Math.sqrt(Math.max(0, r * r - x * x))]; });
          const head = steps(fine, t => {
            const k = lerp(b, a, t); let y = 4;
            for (let j = 0; j < 4; j++) y = under(Math.abs(k * half(y)), w);
            return [k * half(y), y];
          });
          for (const line of Math.abs(a + b) / 2 * half(cy) < r ? [[...foot, ...rim(-1).reverse()], [...rim(1), ...head]] : [[...foot, ...head]]) cutout(wall, paint[i * 3 % 4], line, .08, 0, 0, z);
        }
      };
      const front = still(G(g, 0, 0, FRONT)), back = still(G(g, 0, 0, REAR, Math.PI));
      for (const [wall, w, cy, r] of [[front, .18, CY, HOLE + .12], [back, .88, 3.9, .56]]) {
        gable(wall, w, cy, r, 11, -.03, honey); gable(wall, w, cy, r, 1, -.12, [walnut]);
      }
      // Round windows with perches, all lit by one pane of glass.
      const ports = new T.CircleGeometry(1, 20);
      for (let i = 0, { uv } = ports.attributes; i < uv.count; i++) uv.setXY(i, .5 + (uv.getX(i) - .5) * .68, .507 + (uv.getY(i) - .5) * .56);
      const glaze = (wall, shape, x, y, z, r = 1) => {
        wall.updateWorldMatrix(true, false);
        panes.push([shape, lot.matrixWorld.clone().invert().multiply(wall.matrixWorld).multiply(new T.Matrix4().makeTranslation(x, y, z)).scale(V(r, r, r))]);
      };
      const nook = (wall, x, y, z, r) => {
        C(wall, walnut, r + .21, r + .21, .1, x, y, z, 24).rotation.x = Math.PI / 2;
        hoop(wall, sand, r + .07, .1, x, y, z + .05);
        glaze(wall, ports, x, y, z + .06, r);
        C(wall, walnut, .06, .06, .44, x, y - r - .26, z + .2, 10).rotation.x = Math.PI / 2; ball(wall, gold, .09, x, y - r - .26, z + .43);
      };
      // The sides and corner posts lean too. Field stones hold them up.
      for (const s of sides) {
        const wall = still(G(g, s * half(0), 0, MID, s * Math.PI / 2));
        const lean = still(G(wall)); lean.rotation.x = .07;
        B(lean, walnut, LONG, 3.6, .1, 0, 1.8, -.08);
        for (let i = 0; i < 8; i++) B(lean, honey[(i * 3 + 3) % 4], LONG / 8 - .024, 3.62, .08, (i - 3.5) * LONG / 8, 1.81, .01);
        for (const x of [-.95, .95]) nook(lean, x, 1.95, .06, .42);
        for (const z of [FRONT, REAR]) B(g, walnut, .34, 3.76, .34, s * half(1.9), 1.9, z).rotation.z = -s * .07;
      }
      for (const [ry, w, d] of [[0, 4.4, LONG / 2], [Math.PI / 2, LONG, 2.2], [Math.PI, 4.4, LONG / 2], [-Math.PI / 2, LONG, 2.2]]) {
        const foot = still(G(g, Math.sin(ry) * d, 0, MID + Math.cos(ry) * d, ry)), n = Math.round(w / .62);
        for (let i = 0; i <= n; i++) {
          const x = (i - n / 2) * w / n;
          if (ry || Math.abs(x) > .7) B(foot, stone[(i * 2 + Math.round(d * 5)) % 3], w / n - .03, .4 + i % 2 * .07, .36, x, .21, .06);
        }
      }

      // The stage: a lit drum with a sunburst at the back of it.
      const stage = still(G(g, 0, CY, FRONT)), beams = [glow('#ffcf57'), glow('#ff9d2e')], lights = [[], []];
      for (let i = 0; i < 24; i++) lights[i % 2].push(add(stage, new T.CircleGeometry(1.2, 1, i * Math.PI / 12, Math.PI / 12), beams[i % 2], 0, 0, -.95));
      lights[1].push(loft(stage, beams[1], [-.95, 0].map(z => steps(28, t => V(Math.cos(t * 2 * Math.PI) * 1.15, Math.sin(t * 2 * Math.PI) * 1.15, z)))));
      // Red curtains, tied back, under a valance with a gold fringe.
      for (const s of sides) {
        const fold = k => steps(14, t => {
          const y = lerp(1.08, -1.08, t), rim = Math.sqrt(1.1 ** 2 - y * y), tie = Math.exp(-(((t - .62) / .2) ** 2));
          const inner = Math.min(rim, lerp(.24, .74, Math.min(1, t * 1.7) ** 1.4) + .12 * tie);
          return V(s * lerp(rim, inner, k), y, -.24 + .06 * Math.sin(k * 5 * 2 * Math.PI) - .1 * tie);
        });
        for (let i = 0; i < 10; i++) loft(stage, i % 3 === 1 ? '#a32222' : red, (s > 0 ? [i, i + 1] : [i + 1, i]).map(k => fold(k / 10)));
        B(stage, gold, .34, .1, .12, s * .9, -.24, -.2).rotation.z = s * .25;
      }
      const swag = drop => steps(40, t => { const x = lerp(-1.05, 1.05, t), rim = Math.sqrt(1.1 ** 2 - x * x); return V(x, drop ? Math.min(rim, .84 - drop - .12 * Math.abs(Math.sin(t * 5 * Math.PI))) : rim, -.08); });
      loft(stage, red, [swag(0), swag(.01)]); loft(stage, gold, [swag(.01), swag(.07)]);
      // The proscenium, ringed with bulbs, and a lamp either side of the door.
      for (const [c, r, deep] of [[walnut, .47, .1], [red, .3, .2]]) {
        const rim = new T.Shape(), eye = new T.Path(); rim.absarc(0, 0, HOLE + r, 0, Math.PI * 2); eye.absarc(0, 0, HOLE, 0, Math.PI * 2, true); rim.holes.push(eye);
        add(stage, new T.ExtrudeGeometry(rim, { depth: deep, bevelEnabled: false, curveSegments: 22 }), mat(c));
      }
      for (const [c, r, tube, z] of [[sand, .31, .1, .16], [gold, .02, .065, .2]]) add(stage, new T.TorusGeometry(HOLE + r, tube, 7, 44), mat(c), 0, 0, z);
      for (let i = 0; i < 20; i++) { const a = (i + .5) * Math.PI / 10; bulbs.push(V(Math.sin(a) * (HOLE + .17), CY + Math.cos(a) * (HOLE + .17), FRONT + .22)); }
      for (const s of sides) {
        bulbs.push(V(s * 1.02, 1.98, FRONT + .22));
        C(stage, gold, .05, .13, .09, s * 1.02, 2.1 - CY, .22, 10); B(stage, gold, .06, .06, .24, s * 1.02, 2.16 - CY, .12);
      }
      for (const flats of lights) K.join(stage, flats.map(m => (m.updateMatrix(), [m, m.matrix])), flats[0].material, false).castShadow = false;
      const strip = new T.InstancedMesh(new T.SphereGeometry(.066, 7, 5), glow('#ffe08a'), bulbs.length), size = i => i < bulbs.length - 2 ? 1 : 1.7;
      bulbs.forEach((p, i) => strip.setMatrixAt(i, new T.Matrix4().makeScale(size(i), size(i), size(i)).setPosition(p)));
      still(strip); g.add(strip);
      // The perch.
      C(stage, walnut, .12, .12, 1.2, 0, -HOLE - .15, .55, 12).rotation.x = Math.PI / 2; ball(stage, gold, .17, 0, -HOLE - .15, 1.16);

      // Downstairs: the door, a playbill, and the box office with its flowers.
      door(front, 0, '#2a6cab', .09, 1);
      for (const s of sides) B(front, cream, .15, 1.95, .2, s * .63, .97, .1);
      B(front, cream, 1.62, .17, .28, 0, 2, .12);
      plaque(front, mark, .84, -1.42, 1.42, .1);
      const sash = new T.PlaneGeometry(.88, .99);
      for (const [wall, x] of [[front, 1.42], [back, -1.1], [back, 1.1]]) {
        glaze(wall, sash, x, 1.48, .08);
        B(wall, cream, 1.1, .12, .26, x, .94, .12);
      }
      B(front, walnut, 1.06, .26, .3, 1.42, .76, .2); B(front, '#5c9445', .98, .14, .24, 1.42, .92, .2);
      for (let i = 0; i < 6; i++) ball(front, [coral, gold, cream][i % 3], .1, 1.02 + i * .16, .98 + i % 2 * .05, .25);
      nook(back, 0, 3.9, .06, .5); B(back, walnut, 4.7, .17, .14, 0, 2.55, .08);
      // A crest of feathers over the stage.
      [blues[1], coral, gold, coral, blues[1]].forEach((c, i) => plume(front, c, .17, i % 4 ? 1.05 - .1 * Math.abs(i - 2) : .72, 0, CY + 1.3, .1 + .03 * (2 - Math.abs(i - 2)), Math.PI + (i - 2) * .42));
      ball(front, red, .2, 0, CY + 1.42, .2);

      // A big old microphone for warming up.
      const mic = still(G(g, -2.4, 0, 1.7, .4));
      C(mic, navy, .44, .52, .14, 0, .07, 0, 18); C(mic, gold, .32, .4, .08, 0, .18, 0, 18); C(mic, gold, .07, .09, 1.2, 0, .8, 0, 10);
      const pill = still(G(mic, 0, 1.82, 0)); pill.rotation.x = -.2;
      C(pill, '#d3dcdc', .3, .3, .34, 0, 0, 0, 18); for (const s of sides) S(pill, '#d3dcdc', .3, 0, s * .17, 0);
      for (const y of [-.27, -.09, .09, .27]) hoop(pill, navy, Math.abs(y) > .2 ? .27 : .29, .035, 0, y, 0).rotation.x = Math.PI / 2;
      add(mic, new T.TorusGeometry(.45, .06, 6, 14, Math.PI), mat(gold), 0, 1.82, 0).rotation.z = Math.PI;
      reserve(-2.4, 1.7, .5);

      // The finch, dressed for the interview.
      const finch = G(g, 0, CY - HOLE - .03, FRONT + .72);
      S(finch, coral, .42, 0, .5, 0, .95, 1.05, 1); S(finch, cream, .3, 0, .6, .2, .88, 1.12, .86);
      for (const s of sides) {
        tilt(S(finch, '#2d63a0', .3, s * .38, .52, -.08, .42, 1.1, 1.1), .3, 0, s * .16);
        B(finch, gold, .1, .1, .26, s * .13, .03, .06);
      }
      tilt(B(finch, navy, .34, .1, .7, 0, .28, -.56), .5);
      tilt(B(finch, red, .13, .11, .1, 0, .8, .43), -.3);
      cutout(finch, red, [[-.05, 0], [.05, 0], [.12, -.36], [0, -.48], [-.12, -.36]], .05, 0, .77, .45);
      finch.scale.setScalar(1.1);
      const head = G(finch, 0, 1.08, .06);
      S(head, '#2d63a0', .31, 0, 0, 0);
      for (const s of sides) { ball(head, cream, .15, s * .16, -.1, .16); ball(head, ink, .07, s * .15, .07, .25); ball(head, '#ffffff', .024, s * .13, .1, .31); }
      N(head, gold, .11, .28, 0, -.03, .4, 8).rotation.x = Math.PI / 2;

      // A nest on one eave, with two chicks in the gods.
      const perch = over(1, .8, .2), nest = still(G(top, perch.x, perch.y + .1, perch.z));
      for (const [r, y, c] of [[.36, 0, '#8a5a2e'], [.42, .12, '#b07a3f'], [.44, .25, '#8f5f33']]) hoop(nest, c, r, .12, 0, y, 0).rotation.x = Math.PI / 2;
      C(nest, '#5c3a20', .4, .34, .1, 0, .12, 0, 12);
      for (const s of sides) {
        ball(nest, blues[1], .19, s * .19, .38, s * .08); ball(nest, cream, .13, s * .19, .35, s * .08 + .1);
        N(nest, gold, .06, .16, s * .19, .4, s * .08 + .24, 6).rotation.x = Math.PI / 2;
        for (const e of sides) ball(nest, ink, .035, s * .19 + e * .08, .46, s * .08 + .15);
      }
      // On the other side, a small birdhouse for a dormer.
      const at = over(-1, .72, .5), dormer = still(G(top, at.x, at.y - .1, at.z, -Math.PI / 2));
      cutout(dormer, honey[2], [[-.55, 0], [.55, 0], [.62, .85], [0, 1.6], [-.62, .85]], 1.7, 0, 0, -1.6);
      nook(dormer, 0, .78, .1, .27);
      for (const s of sides) {
        const pitch = still(G(dormer, 0, 1.72, 0)), fall = V(-s * .637, .771, 0), face = V(s * .771, .637, 0);
        pitch.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(V(0, 0, -s), fall, face));
        B(pitch, navy, 1.7, 1.1, .07, s * .55, -.5, 0);
        for (let i = 0; i < 10; i++) plume(pitch, i > 4 ? blues[i % 3] : [navy, '#24507d'][i % 2], .19, .75, s * (i % 5 * .34 - .13), i > 4 ? .04 : -.42, i > 4 ? .1 : .04);
      }
      B(dormer, blues[0], .17, .14, 1.5, 0, 1.8, -.36); ball(dormer, gold, .12, 0, 1.84, .4);

      // The weathervane over the street is a score card.
      const vane = G(top, 0, over(1, 0, 0).y + .36, .6);
      C(vane, gold, .05, .07, .3, 0, .08, 0, 10); B(vane, gold, 1.3, .08, .08, .06, .2, 0); N(vane, gold, .18, .34, .86, .2, 0, 8).rotation.z = -Math.PI / 2;
      B(vane, cream, .72, .52, .12, 0, .52, 0); B(vane, red, .72, .12, .15, 0, .74, 0);
      for (const s of sides) {
        const tick = still(G(vane, 0, .48, s * .07, s > 0 ? 0 : Math.PI));
        B(tick, '#2f9a5b', .08, .18, .04, -.13, -.02, 0).rotation.z = .8; B(tick, '#2f9a5b', .08, .36, .04, .05, .04, 0).rotation.z = -.65;
        for (const e of sides) tilt(plume(vane, red, .11, .42, -.42, .2, 0), 0, s > 0 ? 0 : Math.PI, -s * Math.PI / 2 + e * .3).scale.z = .4;
      }

      add(g, K.fuse(panes), K.WINDOW(cream, true)).castShadow = false;
      // Every so often the finch takes a bow.
      anim(t => {
        const beat = t % 9, bow = beat < 2.4 ? Math.sin(beat / 2.4 * Math.PI) ** 2 : 0;
        finch.rotation.x = .5 * bow; head.rotation.y = .4 * Math.sin(t * .8) * (1 - bow);
        vane.rotation.y = -.3 + .5 * Math.sin(t * .4);
      });
      for (const part of [g, top]) K.batchScenery(part);
      return 8.4;
    },

    // LikeSo: a chat bubble you can walk into. An idea goes in at the door and the working prototype is the reply.
    likeso(lot, mark, reserve) {
      const cream = '#ffecb4', coral = '#f05a3e', teal = '#17a294', deep = '#0f7a78', navy = '#1f4a63', gold = '#ffb52e';
      const tiles = ['#e2543b', '#d54a33', '#ee6a4c', '#cc4530'], stones = ['#cdbd9c', '#bdab8a', '#d9c9a8'];
      const MID = 3.4, SWITCH = 3, sides = [-1, 1], { PI } = Math;
      // The reply stands in its own group, so it lands a moment after the message when the town pops up.
      const g = G(lot), house = still(G(g)), top = G(lot, -.95, 6.88);
      const slab = (parent, shape, depth, round, color, x, y, z) =>
        add(parent, plump(Array.isArray(shape) ? new T.Shape(shape) : shape, depth, round, 2), mat(color), x, y, z);
      const pill = (w, h) => {
        const s = new T.Shape(), x = (w - h) / 2;
        s.absarc(x, 0, h / 2, -PI / 2, PI / 2); s.absarc(-x, 0, h / 2, PI / 2, PI * 1.5);
        return s;
      };

      // A bubble is a puffy square, drawn anticlockwise. Its tail closes the gap that a short sweep leaves.
      const bubble = (w, h, start = 0, sweep = 2 * PI, tail = []) => {
        const n = 48, swell = v => Math.sign(v) * Math.abs(v) ** .62;
        const path = Array.from({ length: n + !!tail.length }, (_, i) => {
          const a = start + sweep * i / n;
          return new T.Vector2(w * swell(Math.cos(a)), h * swell(Math.sin(a)));
        });
        const [first] = path;
        for (const [a, b, c, d, x = first.x, y = first.y] of tail) {
          const bend = new T.CubicBezierCurve(path.at(-1), new T.Vector2(a, b), new T.Vector2(c, d), new T.Vector2(x, y));
          path.push(...bend.getPoints(9).slice(1));
        }
        if (tail.length) path.pop();
        return path;
      };
      // The same outline drawn further in. It stops short of a tip that is narrower than `room` either side.
      const inset = (path, by, room = by + .1) => path.flatMap((p, i) => {
        const { x, y } = path[(i + 1) % path.length].clone().sub(path.at(i - 1)).normalize();
        const move = d => new T.Vector2(p.x - y * d, p.y + x * d), deep = move(room);
        return path.every(q => deep.distanceTo(q) > room * .94) ? [move(by)] : [];
      });

      // The message: a cream cushion in a thick coral rim, front and back, with a round house in between.
      const body = bubble(2.7, 2.2);
      const front = bubble(2.7, 2.2, -.32, 5.24, [[1.4, -2.2, 1.5, -3.2, 2.42, -3.38], [2.74, -3.43, 2.98, -3.26, 2.84, -3.02], [2.32, -2.66, 2.38, -1.95]]);
      slab(house, front, .7, .17, coral, 0, MID, -.45);
      slab(house, inset(front, .32), .5, .1, cream, 0, MID, -.21);
      slab(house, inset(body, .14), 3.5, .05, cream, 0, MID, -2.3);
      slab(house, body, .6, .17, coral, 0, MID, -4.1);
      slab(house, inset(body, .32), .5, .14, cream, 0, MID, -4.23);
      // Bulbs follow the rim, so the bubble still reads after dark.
      const wire = new T.CatmullRomCurve3(inset(front, .15, .16).map(({ x, y }) => new T.Vector3(x, y, 0)), true);
      const bulb = new T.SphereGeometry(.08, 12, 2, 0, 2 * PI, 0, PI / 2).rotateX(PI / 2);
      const strip = new T.InstancedMesh(bulb, glow('#ffc54a'), 34);
      wire.getSpacedPoints(34).slice(1).forEach(({ x, y }, i) => strip.setMatrixAt(i, new T.Matrix4().makeTranslation(x, MID + y, -.08)));
      strip.userData.still = true;
      house.add(strip);

      // Scalloped tiles run over the top, from one gutter to the other.
      const scallop = new T.Shape();
      scallop.moveTo(-.34, -.25); scallop.lineTo(.08, -.25); scallop.absarc(.08, 0, .25, -PI / 2, PI / 2); scallop.lineTo(-.34, .25);
      const tile = new T.ExtrudeGeometry(scallop, { depth: .1, bevelEnabled: false, curveSegments: 4 }).rotateX(PI / 2);
      const slope = new T.CatmullRomCurve3(bubble(2.7, 2.2, .3, PI / 2 - .3).map(({ x, y }) => new T.Vector3(x, y, 0)));
      for (let row = 0; row < 9; row++) {
        const u = (row + .4) / 9, p = slope.getPointAt(u), along = slope.getTangentAt(u), odd = row % 2;
        for (const s of sides) for (let i = 0; i < 6 + odd; i++) {
          add(house, tile, mat(tiles[(row * 3 + i * 5) % 4]), s * p.x, MID + p.y, -1.04 - (i - odd / 2) * .52)
            .rotation.set(0, s > 0 ? 0 : PI, Math.atan2(-along.y, -along.x) + .1);
        }
      }
      C(house, tiles[3], .2, .2, 3.2, 0, MID + 2.14, -2.3, 10).rotation.x = PI / 2;

      // A stone foot, laid in courses.
      B(house, stones[1], 4.3, 1.9, 3.4, 0, .95, -2.45);
      [[0, 4.4, 1.7], [PI / 2, 3.4, 2.2], [PI, 4.4, 1.7], [-PI / 2, 3.4, 2.2]].forEach(([ry, w, d], side) => {
        const wall = still(G(house, Math.sin(ry) * d, 0, Math.cos(ry) * d - 2.45, ry)), n = side % 2 ? 4 : 5;
        for (let row = 0; row < 4; row++) for (let i = 0; i <= n; i++) {
          const a = Math.max(0, i - row % 2 / 2), b = Math.min(n, i + 1 - row % 2 / 2), out = row ? 0 : .08, l = (w + 2 * out) / n;
          if (b > a) B(wall, stones[(i * 2 + row) % 3], (b - a) * l - .03, .4, .16, ((a + b) / 2 - n / 2) * l, .2 + row * .42, out + .02);
        }
      });

      // The rim comes down round the door.
      const frame = (s, w, h, r) => {
        s.moveTo(w, 0); s.lineTo(w, h - r); s.absarc(w - r, h - r, r, 0, PI / 2); s.absarc(r - w, h - r, r, PI / 2, PI); s.lineTo(-w, 0);
        return s;
      };
      const arch = frame(new T.Shape(), .84, 2.2, .5);
      arch.holes.push(frame(new T.Path(), .52, 1.84, .24));
      slab(house, arch, .5, .1, coral, 0, 0, -.02);
      door(house, 0, deep, .1, 1);

      // Lamplight, all in one mesh. The left of the picture is a round window and the right a plain warm fade.
      const lamplight = art(192, 128, c => {
        const round = c.createRadialGradient(64, 76, 6, 64, 64, 66), fade = c.createLinearGradient(0, 0, 0, 128);
        for (const paint of [round, fade]) { paint.addColorStop(0, '#fff0ac'); paint.addColorStop(1, '#f79a2a'); }
        rect(c, round, 0, 0, 128, 128); rect(c, fade, 128, 0, 64, 128);
        rect(c, navy, 58, 0, 12, 128); rect(c, navy, 0, 58, 128, 12);
      }, false), lamps = [];
      const lit = (shape, x, y, z, ry, picture) => {
        const { uv } = shape.attributes;
        for (let i = 0; i < uv.count; i++) uv.setXY(i, ...picture(uv.getX(i), uv.getY(i)));
        lamps.push([shape, new T.Matrix4().makeRotationY(ry).setPosition(x, y, z)]);
      };
      // Three round windows are the dots of someone typing.
      for (const x of [-1.32, 0, 1.32]) {
        R(house, navy, .48, .11, x, 4.32, .06);
        lit(new T.CircleGeometry(.44, 24), x, 4.32, .08, 0, (u, v) => [u * 2 / 3, v]);
      }
      // The back of the bubble is written on, in lit words.
      const back = still(G(house, 0, 0, -4.5, PI));
      for (const [y, w, gaps] of [[4.55, 3.5, [-.9, .35]], [3.7, 3.7, [-.25, .95]], [2.85, 2.3, [.15]]]) {
        const x = w / 2 - 1.9;
        slab(back, pill(w, .62), .2, .07, navy, x, y, -.02);
        lit(new T.ShapeGeometry(pill(w - .2, .42), 8), -x, y, -4.59, PI, (u, v) => [.85, .5 + v * 2]);
        for (const gap of gaps) B(back, navy, .14, .5, .1, x + gap, y, .06);
      }
      // A big push button on the roof.
      const cap = [[.6, .3], [.6, .68], [.54, .82], [.38, .92], [0, .97]].map(p => new T.Vector2(...p));
      C(house, navy, .84, 1, .6, 1.5, 5.5, -1.75, 28);
      C(house, coral, .72, .72, .12, 1.5, 5.84, -1.75, 28);
      lit(new T.LatheGeometry(cap, 28), 1.5, 5.5, -1.75, 0, (u, v) => [.85, v]);
      add(house, K.fuse(lamps), lamplight).castShadow = false;

      // The slide switch keeps the rain off the step. It lights up as it slides on.
      const on = glow('#109581'), knob = G(g, 0, SWITCH, .5);
      slab(house, pill(2.96, 1.1), .62, .14, navy, 0, SWITCH, .16);
      slab(house, pill(2.68, .82), .1, .04, '#ffbd82', 0, SWITCH, .46);
      C(house, on, .4, .4, .04, -.94, SWITCH, .52, 28).rotation.x = PI / 2;
      const beam = B(G(g, -.94, SWITCH, .53), on, 1, .8, .02, 0, 0, 0);
      C(knob, gold, .43, .47, .3, 0, 0, .12, 28).rotation.x = PI / 2;
      C(knob, cream, .36, .43, .06, 0, 0, .3, 28).rotation.x = PI / 2;
      for (const x of [-.13, 0, .13]) B(knob, coral, .06, .34, .06, x, 0, .34);
      anim(t => {
        knob.position.x = .94 * T.MathUtils.clamp(1.5 * Math.sin(t * .55 + .8), -1, 1);
        beam.scale.x = knob.position.x + .95; beam.position.x = beam.scale.x / 2;
      });
      // Four toy screws hold the panel on.
      for (const s of sides) for (const [x, y, turn] of [[1.87, 4.88, .5], [1.88, 2.14, 1.1]]) {
        const screw = still(G(house, s * x, y, .06)); screw.rotation.z = s * turn;
        C(screw, gold, .13, .15, .08, 0, 0, 0, 14).rotation.x = PI / 2;
        B(screw, navy, .2, .05, .03, 0, 0, .04);
      }

      // Down each side: a pair of lit windows, shutters, a box of flowers and a gold gutter.
      const ball = new T.IcosahedronGeometry(1, 1), card = new T.PlaneGeometry(.95, 1.07), panes = [];
      const flowers = (parent, w, x, y, z) => {
        const box = still(G(parent, x, y, z)), n = Math.round(w / .27);
        B(box, coral, w, .26, .3, 0, 0, 0); B(box, gold, w + .08, .07, .36, 0, .13, 0);
        for (let i = 0; i < n; i++) {
          const at = (i + .5) / n * w - w / 2;
          add(box, ball, mat(i % 2 ? '#3f8f4d' : '#57a552'), at, .2, 0).scale.set(.17, .12, .15);
          add(box, ball, mat([gold, '#ff8a70', '#fff6de'][i % 3]), at, .32 + i % 2 * .07, .04).scale.setScalar(.08);
        }
      };
      for (const s of sides) {
        C(house, gold, .1, .1, 3, s * 2.72, MID + .66, -2.3, 10).rotation.x = PI / 2;
        const wall = still(G(house, s * 2.5, 2.92, -2.3, s * PI / 2));
        B(wall, navy, 2.08, 1.14, .1, 0, 0, .08);
        for (const k of sides) {
          panes.push([card, new T.Matrix4().makeRotationY(s * PI / 2).setPosition(s * 2.66, 2.92, -2.3 + k * .52)]);
          B(wall, teal, .4, 1.16, .14, k * 1.24, 0, .08);
          for (const y of [-.36, 0, .36]) B(wall, deep, .28, .24, .04, k * 1.24, y, .16);
        }
        flowers(wall, 2.1, 0, -.68, .16);
      }
      add(house, K.fuse(panes), K.WINDOW('#fff6dc', true)).castShadow = false;
      flowers(house, 1.16, -1.56, .24, -.34);

      // The reply is teal and leans over the eave. The prototype is on the front, ready to play on the back.
      top.rotation.z = .045;
      const answer = bubble(1.66, 1.06);
      const reply = bubble(1.66, 1.06, -.3, 5.2, [[.95, -1.1, 1.15, -1.72, 1.72, -1.84], [1.95, -1.88, 2.02, -1.76, 1.92, -1.62], [1.6, -1.25, 1.6, -.8]])
        .map(({ x, y }) => new T.Vector2(-x, y)).reverse();
      for (const [path, z, s] of [[reply, -1.25, 1], [answer, -3, -1]]) {
        slab(top, path, .5, .13, cream, 0, 0, z);
        slab(top, inset(path, .2, .32), .5, .12, teal, 0, 0, z + s * .13);
      }
      slab(top, inset(answer, .1), 1.6, .05, teal, 0, 0, -2.1);
      slab(top, pill(1.9, .9), 1.7, .1, navy, 0, -1.15, -2.1);
      const play = new T.Shape(); play.moveTo(-.56, 0); play.lineTo(.38, -.5); play.lineTo(.38, .5); play.closePath();
      slab(top, play, .3, .08, gold, 0, 0, -3.4);
      plaque(top, mark, 1.6, 0, .02, -.84, 0, gold);
      // Someone liked it.
      const heart = new T.Shape(), liked = still(G(top, 1.52, .86, -1.02));
      heart.moveTo(0, -.27); heart.bezierCurveTo(-.5, .05, -.27, .36, 0, .14); heart.bezierCurveTo(.27, .36, .5, .05, 0, -.27);
      C(liked, navy, .47, .47, .3, 0, 0, 0, 24).rotation.x = PI / 2;
      C(liked, cream, .38, .38, .36, 0, 0, 0, 24).rotation.x = PI / 2;
      slab(liked, heart, .5, .05, coral, 0, 0, 0);

      // Out front: a board to compare before with after, and the team's inbox.
      const board = G(g, 5.75, 0, 3.1, -.75);
      for (const x of [-.62, .62]) B(board, DWOOD, .1, 1.9, .1, x, .93, -.12).rotation.x = .14;
      B(board, DWOOD, 1.56, 1.08, .08, 0, 1.32, 0);
      PL(board, art(32, 20, c => {
        rect(c, '#213a42', 0, 0, 16, 20); rect(c, '#f6eed9', 16, 0, 16, 20);
        rect(c, '#70b8c4', 2, 3, 12, 3); rect(c, teal, 18, 3, 12, 3);
        rect(c, '#d8e9e8', 2, 9, 10, 8); rect(c, coral, 18, 9, 11, 8);
      }), 1.4, .92, 0, 1.32, .045);
      const seam = G(board, 0, 1.32, .065);
      B(seam, gold, .05, .96, .04, 0, 0, 0); S(seam, gold, .09, 0, 0, .02);
      const inbox = G(g, 1.4, 0, 2.6, -.2), arm = G(inbox, .26, 1.08, .06);
      B(inbox, DWOOD, .12, .95, .12, 0, .48, 0); B(inbox, teal, .46, .36, .58, 0, 1.05, 0); B(inbox, cream, .36, .06, .18, 0, 1.12, .32);
      B(arm, gold, .04, .36, .08, 0, .18, 0); B(arm, coral, .05, .14, .2, 0, .32, .08);
      anim(t => {
        seam.position.x = .52 * Math.sin(t * 1.1);
        arm.rotation.x = -1.35 * Math.max(0, Math.sin(t * .9 + .6));
      });

      reserve(5.75, 3.1, .6); reserve(1.4, 2.6, .3);
      // The door frame, the tail and the middle of the back wall reach past the two round colliders.
      for (const s of sides) reserve(s * .45, -.35, .6);
      reserve(2.35, -.4, .45); reserve(0, -3.75, .6);
      for (const part of [g, top]) K.batchScenery(part);
      return 8.3;
    },
  };

  return { BUILD, update: updateSmoke };
})();
