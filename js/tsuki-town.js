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
      const walls = slab([new T.Vector2(-W, 0), ...rake(W, -.03), new T.Vector2(W, 0)], DEEP, skin('plank', berry, null, .5, .5), -DEEP);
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
      add(g, new T.BoxGeometry(5.3, 4.3, 2.1), skin('plaster', '#f2dfba', '#c9ab80', 4, 3), 0, 2.45, middle);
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
