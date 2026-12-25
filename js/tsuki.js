// Tsuki's town: a third-person walk round a hilltop town through the grounds of each project.
// The kit is in tsuki-kit.js and the buildings in tsuki-town.js.
Promise.resolve().then(async () => {
  'use strict';
  const T = window.THREE;
  const SITE = window.SITE;
  const K = window.Kit;
  const ATMO = K.atmosphere || (K.atmosphere = {});
  if (!ATMO.uTime) ATMO.uTime = { value: 0 };
  if (!ATMO.uSunDir) ATMO.uSunDir = { value: new T.Vector3(-40, 43, -10).normalize() };
  if (!ATMO.uShadowTint) ATMO.uShadowTint = { value: new T.Color(0.76, 0.85, 1.06) };
  if (!ATMO.uSunTint) ATMO.uSunTint = { value: new T.Color(1.06, 1.02, 0.93) };
  if (!ATMO.uRimColor) ATMO.uRimColor = { value: new T.Color(0.20, 0.17, 0.11) };
  if (!ATMO.uHazeTint) ATMO.uHazeTint = { value: new T.Color(0.97, 0.91, 0.78) };
  if (!ATMO.uSkyTint) ATMO.uSkyTint = { value: new T.Color(1.0, 1.0, 1.0) };
  if (!ATMO.uDusk) ATMO.uDusk = { value: 0.0 };
  if (!ATMO.uSunbeam) ATMO.uSunbeam = { value: 0.65 };
  if (!ATMO.uHaloBoost) ATMO.uHaloBoost = { value: 1.0 };
  const { mulberry, clamp, canvasOf, rect } = window.Play.kit;
  const { anim, ticks, solids, mat, glow, glass, skin, add, B, C, S, N, G, lamp, bench, planter, bush } = K;
  const props = window.TownModels;
  const rand = mulberry(11);
  const $ = (sel) => document.querySelector(sel);
  const stage = $('#stage');
  const canvas = $('#scene');
  const overlay = $('#world');
  const talk = $('#talk');
  const hudEl = $('.hud');
  const tourCta = $('#tour-cta');
  const soundButton = $('#sound-toggle');
  const thoughtEl = $('#tsuki-thought');
  const thoughtText = thoughtEl?.querySelector('.tsuki-thought-text');
  const Sound = window.TsukiSound;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isMobile = !!K.isMobile;
  const hudWhere = $('#hud-where');
  let lastHudWhere = '';
  let cachedPanelTop = 0;
  let panelTopDirty = true;
  function measurePanelTop() {
    if (!talk.hidden && panelTopDirty) {
      cachedPanelTop = talk.offsetTop;
      panelTopDirty = false;
    }
    return cachedPanelTop;
  }
  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(() => { panelTopDirty = true; }).observe(talk);
  }
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => { panelTopDirty = true; });
  }
  talk.addEventListener('toggle', () => { panelTopDirty = true; }, true);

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
  renderer.shadowMap.type = isMobile ? T.PCFShadowMap : T.PCFSoftShadowMap;
  renderer.debug.checkShaderErrors = false;
  // three's ACESFilmicToneMapping on squared colours. Its matrices are written out, because every
  // shader has this code and Metal compiles matrices slowly.
  T.ShaderChunk.tonemapping_pars_fragment = T.ShaderChunk.tonemapping_pars_fragment.replace(
    'vec3 CustomToneMapping( vec3 color ) { return color; }',
    `vec3 CustomToneMapping( vec3 color ) {
      color = pow( max( color, vec3( 0.0 ) ), vec3( 2.0 ) ) * ( toneMappingExposure / 0.6 );
      color = RRTAndODTFit( color.r * vec3( 0.59719, 0.07600, 0.02840 ) +
        color.g * vec3( 0.35458, 0.90834, 0.13383 ) + color.b * vec3( 0.04823, 0.01566, 0.83777 ) );
      color = color.r * vec3( 1.60475, -0.10208, -0.00327 ) +
        color.g * vec3( -0.53108, 1.10813, -0.07276 ) + color.b * vec3( -0.07367, -0.00605, 1.07602 );
      return pow( saturate( color ), vec3( 0.5 ) );
    }`,
  );
  renderer.toneMapping = T.CustomToneMapping;
  renderer.toneMappingExposure = 1.02;

  // Optional URL parameter (?preview=<id> or ?preview=all) unlocks disabled areas
  // on demand without fetching preview data during normal visits.
  const searchParams = new URLSearchParams(location.search);
  const hasPreviewParam = searchParams.has('preview');
  let previewAll = false;
  const previewList = [];
  for (const raw of searchParams.getAll('preview')) {
    const tokens = raw.split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
    if (!tokens.length) { previewAll = true; continue; }
    for (const token of tokens) {
      if (token === 'all' || token === '1' || token === 'true' || token === '*') previewAll = true;
      else if (!previewList.includes(token)) previewList.push(token);
    }
  }
  const previewIds = new Set(previewList);
  const loadPreviewData = () => {
    if (!hasPreviewParam) return Promise.resolve(null);
    if (window.SITE_PREVIEW) return Promise.resolve(window.SITE_PREVIEW);
    return new Promise((resolve) => {
      const script = document.createElement('script');
      script.src = 'js/preview-data.js';
      script.onload = () => resolve(window.SITE_PREVIEW || null);
      script.onerror = () => resolve(null);
      document.head.append(script);
    });
  };

  // The town builds while Tsuki, the largest download, and the painted textures
  // are still arriving. Neither is needed until the first frame.
  const actorReady = window.loadTsukiActor(K, reducedMotion);
  const townReady = props.load();
  const previewPromise = loadPreviewData();
  const setLoadStage = (weight, label) => {
    if (props && typeof props.setStage === 'function') props.setStage(weight, label);
  };
  const paintTick = () => new Promise(resolve => {
    let done = false;
    const finish = () => { if (!done) { done = true; resolve(); } };
    requestAnimationFrame(() => setTimeout(finish, 0));
    setTimeout(finish, 40);
  });
  setLoadStage(1, 'Sculpting the hills…');
  await paintTick();

  // ---------- the lie of the land ----------

  const previewData = await previewPromise;
  const previewPosts = Array.isArray(previewData?.posts) ? previewData.posts : [];
  const existingIds = new Set(SITE.landmarks.map(m => m.id));
  const unlockedLandmarks = Array.isArray(previewData?.landmarks)
    ? previewData.landmarks.filter(m => !existingIds.has(m.id) && (previewAll || previewIds.has(m.id.toLowerCase())))
    : [];
  const activeLandmarks = [...SITE.landmarks, ...unlockedLandmarks];

  const plots = window.TsukiPlots;
  // Four squares with shops around them: the fountain, the ribbon mast on Workshop Row, the
  // landing beside the spring in Brookside, and the windmill. When the north has shops, a
  // cross lane joins its three squares, so a walk never has to turn back.
  const WORK = { x: 61, z: -3 };
  const OLD = { x: -50, z: 13.75, r: 7.4 };
  const MILL = { x: -2, z: -44 };
  const CROSS = -30;
  // A plot faces (nx, nz). Its lane leaves the street at (lx, lz).
  const plot = (x, z, nx, nz, lx, lz) => ({ x, z, nx, nz, lx, lz });
  const PLOTS = {
    // Lead with Ownthread at the end of the entrance path, Lantern Reader across Main Street
    // and Lantern Podcasts just north of it. Later projects gather around the windmill.
    main: i => [
      plot(24, 10, -1, 0, 0, 10), plot(-24, 10, 1, 0, 0, 10),
      plot(-24, -16, 1, 0, 0, -16), plot(24, -17, -1, 0, 0, -17),
      plot(-26, -48, 1, 0, -9, -48), plot(24, -47, -1, 0, 6, -47),
      plot(-15, -79, 0, 1, -15, -60), plot(11, -79, 0, 1, 11, -60),
    ][i] || plot(i % 2 ? 22 : -26, 6 - 26 * Math.floor(i / 2), i % 2 ? -1 : 1, 0, MILL.x, 6 - 26 * Math.floor(i / 2)),
    workshop: i => [
      plot(47, -23, 0, 1, 47, -3), plot(47, 17, 0, -1, 47, -3),
      plot(80, -14.5, -1, 0, 61, -14.5), plot(80, 8.5, -1, 0, 61, 8.5),
    ][i] || plot(i % 2 ? 80 : 44, 5 - 26 * Math.floor(i / 2), i % 2 ? -1 : 1, 0, 61, 5 - 26 * Math.floor(i / 2)),
    brookside: i => {
      const z = [2, 25.5][i] ?? 25.5 - 23.5 * i;
      return plot(-70, z, 1, 0, -50, z);
    },
  };
  const ZONES = { main: 'lawn', workshop: 'work', brookside: 'old' };
  const streetOrder = ['ownthread', 'lantern-reader', 'lantern-podcasts', 'mockfinch', 'likeso', 'blog', 'github'];
  const streetRank = mark => {
    const rank = streetOrder.indexOf(mark.id);
    return rank < 0 ? streetOrder.length : rank;
  };
  const districts = Object.keys(ZONES).map(name => ({
    zone: ZONES[name],
    marks: activeLandmarks.filter(m => m.district === name)
      .sort((a, b) => name === 'main' ? streetRank(a) - streetRank(b) : 0)
      .map((project, i) => ({ project, ...PLOTS[name](i) })),
  }));
  const surveyed = districts.flatMap(d => d.marks);
  const farthest = zone => Math.min(...surveyed.filter(m => ZONES[m.project.district] === zone).map(m => m.z));
  const lastRow = Math.min(...surveyed.map(m => m.z));
  const streetExtension = Math.max(0, -69 - lastRow);
  const EDGE = { x: 4, z: -13 - streetExtension / 2, rx: 145, rz: 104 + streetExtension * .85 };
  // Keep the highlands as scenery. A rounded rectangle follows the last
  // courtyards much more closely than the ellipse of the distant ridgeline.
  const northEdge = Math.min(MILL.z - 9, lastRow - 18);
  const town = { x: 4.5, z: (46 + northEdge) / 2, rx: 91, rz: (46 - northEdge) / 2 };
  const entrance = {x: 0, z: 21, heading: 1.18};
  const startSpot = { x: entrance.x - 6.6 * Math.sin(entrance.heading), z: entrance.z + 6.6 * Math.cos(entrance.heading) };
  const POND = { x: -12, z: 35, r: 3.4 };
  const FACTS = [
    [-4.8, 12.2, 'Tsuki dug up an old logbook. I made Ebb so I could bring my years of entries with me to a new app.'],
    [-5, -10.5, 'You two can help with this house rule. I like taking machinery out when I can. Tsuki, let’s start by putting that wrench down.'],
    [5, -30, 'Good nose, Tsuki. Espresso Map started with over a thousand Manhattan coffee permits, checking the house bean and espresso machine one counter at a time.'],
    [-50, 25.5, 'Hear that hum, you two? My Mac mini runs the checks for every project in town. Good ears, Tsuki.'],
    [-30, -3, 'Good ears, Tsuki. Lantern Podcasts grew out of Lantern Reader after beta testers asked to listen to their morning briefing — five stories and five reactions in ten minutes.'],
    [42, -4.6, 'Good digging, Tsuki. Crossboard runs on a custom Fairy-Stockfish fork so chess, checkers, shogi and xiangqi armies can play by each other’s rules on one board.'],
    [61, -21, 'You found a Launchmas shipping list. I built this series of launches to ship playable tools one after another instead of leaving them half-built on a shelf.'],
    [-12, 41, 'Here’s my house rule for you both. Two different models review each change. By round five, Tsuki, I figure the review itself has a bug.'],
  ].map(([x, z, fact]) => ({ x, z, fact }));
  const smooth = (a, b, x) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const edge = (x, z) => Math.hypot((x - EDGE.x) / EDGE.rx, (z - EDGE.z) / EDGE.rz);
  const brook = window.MillBrook;
  // Walkable grassy hills and knolls tucked throughout the town's meadows.
  const LITTLE_HILLS = [
    // Main Street south & pond meadows (immediately visible past the entrance)
    [13.0, 33.5, 6.8, 5.8, 1.50, 0.35, 1.1],
    [26.0, 36.5, 7.8, 6.6, 1.80, -0.25, 2.4],
    [-23.0, 39.5, 6.6, 5.6, 1.40, 0.50, 3.7],
    [4.5, 40.5, 5.8, 4.9, 1.15, -0.40, 4.9],
    [34.5, 30.0, 5.8, 5.0, 1.10, 0.20, 6.2],
    // Main Street north & flanks
    [16.0, -34.5, 8.2, 7.0, 1.95, 0.30, 7.5],
    [-16.0, -35.5, 8.2, 6.8, 1.85, -0.45, 8.8],
    [25.0, -47.0, 9.6, 8.0, 2.10, 0.15, 10.1],
    [-29.0, -42.0, 9.2, 8.0, 2.15, -0.35, 11.4],
    [27.0, -21.0, 6.2, 6.8, 1.20, 0.10, 12.7],
    [-35.5, -10.0, 6.2, 6.6, 1.15, -0.20, 14.0],
    // Workshop Row meadows
    [48.0, 32.0, 7.4, 6.0, 1.45, 0.40, 15.3],
    [38.0, -38.0, 7.8, 6.8, 1.75, 0.25, 17.9],
    [92.0, -20.0, 7.8, 6.6, 1.65, -0.50, 19.2],
    [64.0, -40.0, 9.6, 8.2, 2.10, 0.18, 20.5],
    // Brookside meadows
    [-56.0, -20.0, 7.6, 6.6, 1.65, -0.22, 24.4],
    [-76.0, -21.0, 8.2, 7.0, 1.85, 0.55, 25.7],
    [-48.0, -36.0, 9.6, 8.2, 2.10, -0.15, 27.0],
    // A smaller hummock beside the brook
    [-29.0, 17.5, 4.6, 4.0, 0.65, 0.50, 30.9],
  ].map(([x, z, rx, rz, h, yaw, seed]) => {
    const maxR = Math.max(rx, rz) * 1.22;
    return {
      x, z, rx, rz, invRx: 1 / rx, invRz: 1 / rz, maxR2: maxR * maxR,
      h, cos: Math.cos(yaw), sin: Math.sin(yaw), seed,
    };
  });
  let rocks = null;
  const smoothDistSq = (dx, dz, a, b, a2, b2, invSpan) => {
    const d2 = dx * dx + dz * dz;
    if (d2 >= b2) return 1;
    if (d2 <= a2) return 0;
    const t = (Math.sqrt(d2) - a) * invSpan;
    return t * t * (3 - 2 * t);
  };
  function flatMask(x, z) {
    let m = smoothDistSq(x, z, 9.6, 14.0, 92.16, 196.0, 1 / 4.4);
    if (m <= 0.0001) return 0;
    m *= smoothDistSq(x - entrance.x, z - entrance.z, 7.5, 11.5, 56.25, 132.25, 1 / 4.0);
    if (m <= 0.0001) return 0;
    m *= smoothDistSq(x - startSpot.x, z - startSpot.z, 4.0, 7.5, 16.0, 56.25, 1 / 3.5);
    if (m <= 0.0001) return 0;
    m *= smoothDistSq(x - POND.x, z - POND.z, 4.2, 8.0, 17.64, 64.0, 1 / 3.8);
    if (m <= 0.0001) return 0;
    m *= smoothDistSq(x - WORK.x, z - WORK.z, 9.8, 14.0, 96.04, 196.0, 1 / 4.2);
    if (m <= 0.0001) return 0;
    m *= smoothDistSq(x + 47, z - 36, 6.5, 10.5, 42.25, 110.25, 1 / 4.0);
    if (m <= 0.0001) return 0;
    m *= smoothDistSq(x + 2, z - MILL.z, 8.5, 13.5, 72.25, 182.25, 1 / 5.0);
    if (m <= 0.0001) return 0;
    const wlx = Math.abs(x + 47) - 4, wlz = Math.abs(z - 25.5) - 2.5;
    if (wlx < 4.5 && wlz < 4.5) {
      const ox = wlx > 0 ? wlx : 0, oz = wlz > 0 ? wlz : 0;
      const d2 = ox * ox + oz * oz;
      if (d2 <= 0) return 0;
      if (d2 < 20.25) {
        const t = Math.sqrt(d2) / 4.5;
        m *= t * t * (3 - 2 * t);
        if (m <= 0.0001) return 0;
      }
    }
    const elx = Math.abs(x + 30) - 3;
    if (elx < 4.5 && wlz < 4.5) {
      const ox = elx > 0 ? elx : 0, oz = wlz > 0 ? wlz : 0;
      const d2 = ox * ox + oz * oz;
      if (d2 <= 0) return 0;
      if (d2 < 20.25) {
        const t = Math.sqrt(d2) / 4.5;
        m *= t * t * (3 - 2 * t);
        if (m <= 0.0001) return 0;
      }
    }
    // Keep the mobile south-tap corridor gently low so the far southern meadow stays visible.
    const scx = Math.abs(x + 5.0) - 3.5, scz = Math.abs(z - 35.0) - 10.0;
    if (scx < 4.5 && scz < 4.5) {
      const ox = scx > 0 ? scx : 0, oz = scz > 0 ? scz : 0;
      const d2 = ox * ox + oz * oz;
      if (d2 < 20.25) {
        const t = Math.sqrt(d2) / 4.5;
        m *= 0.22 + 0.78 * t * t * (3 - 2 * t);
      }
    }
    if (m <= 0.0001) return 0;
    for (let i = 0; i < marks.length; i++) {
      const mk = marks[i];
      const dx = x - mk.x, dz = z - mk.z;
      const across = dx * mk.nz - dz * mk.nx;
      const along = dx * mk.nx + dz * mk.nz;
      const ax = Math.abs(across) - 10.6;
      if (ax >= 4.5) continue;
      const al = along < -7.6 ? -7.6 - along : along > 13.6 ? along - 13.6 : 0;
      if (al >= 4.5) continue;
      if (ax <= 0 && al <= 0) return 0;
      const ox = ax > 0 ? ax : 0;
      const d2 = ox * ox + al * al;
      if (d2 >= 20.25) continue;
      const t = Math.sqrt(d2) / 4.5;
      m *= t * t * (3 - 2 * t);
      if (m <= 0.0001) return 0;
    }
    return m;
  }
  function hillDeltaAt(x, z, te, shore) {
    if (!marks.length) return 0;
    const inside = 1 - smooth(0.95, 1.02, te);
    if (inside <= 0.0001) return 0;
    const shoreFade = smooth(1.5, 6.5, shore);
    if (shoreFade <= 0.0001) return 0;
    const mask = flatMask(x, z);
    if (mask <= 0.0001) return 0;
    const crossRoad = (x > OLD.x && x < 4) ? smooth(2.6, 5.8, Math.abs(z - 25.5)) : 1;
    const roadFactor = crossRoad * (0.18 + 0.82 * smooth(1.4, 5.0, toPathNear(x, z)));
    if (roadFactor <= 0.0001) return 0;
    let sum = 0.34 * Math.sin(x * 0.14 + z * 0.09)
      + 0.24 * Math.cos(x * 0.08 - z * 0.16 + 1.1)
      + 0.14 * Math.sin(x * 0.29 - z * 0.23 + 0.5);
    for (let i = 0; i < LITTLE_HILLS.length; i++) {
      const hill = LITTLE_HILLS[i];
      const dx = x - hill.x, dz = z - hill.z;
      if (dx * dx + dz * dz >= hill.maxR2) continue;
      const lx = dx * hill.cos + dz * hill.sin;
      const lz = -dx * hill.sin + dz * hill.cos;
      const nx = lx * hill.invRx, nz = lz * hill.invRz;
      const a = Math.atan2(nz, nx);
      const warp = 1 + 0.13 * Math.sin(2 * a + hill.seed) + 0.07 * Math.cos(3 * a - hill.seed);
      const u = Math.sqrt(nx * nx + nz * nz) / warp;
      if (u < 1) sum += hill.h * (1 - u * u * (3 - 2 * u));
    }
    return sum * mask * roadFactor * shoreFade * inside;
  }
  function hillDelta(x, z) {
    return hillDeltaAt(x, z, townEdge(x, z), brook.shore(x, z));
  }
  // Both the picker mesh and walking surface share this level landing.
  // The four slopes meet the plaza, project fences and pond at their old grades.
  function terraces(x, z) {
    const valley = 1.5 * smooth(31, 37, x) - 1.3 * (1 - smooth(-43, -33, x));
    if (x <= -11 || x >= 11 || z <= 10 || z >= 32) return valley;
    return valley + 3.4 * smooth(-11, -7, x) * (1 - smooth(1.9, 11, x))
      * smooth(10, 16, z) * (1 - smooth(26.8, 32, z));
  }
  function terrain(x, z) {
    // The broad terraces are level under every plot. Little walkable hills and
    // rolling swells sculpt the meadows between courtyards and lanes.
    let y = terraces(x, z);
    y += 3.4 * (1 - smooth(1.8, 8, Math.hypot(x + 2, z - MILL.z)));
    y += hillDelta(x, z);
    const e = edge(x, z);
    // Surround the town with folded hills. Keep the windmill,
    // project terraces and the mill pond on their surveyed foundations.
    const shore = brook.shore(x, z);
    const hills = smooth(.98, 1.16, townEdge(x,z)) * smooth(.72, .94, e) * Math.max(smooth(29, 48, Math.abs(z)), smooth(108, 126, Math.abs(x)));
    y += smooth(0, 15, shore) * (
      hills * (6 + 3.4 * Math.cos(x * .115 + z * .08) + 2.2 * Math.sin(z * .21))
      + smooth(43, 65, z) * (3 + Math.sin(x * .15) * 2) * (1 - smooth(.74, .86, e)));
    y -= (y + 2.6) * (1 - smooth(-1, .3, shore));
    if (e > 1) y -= Math.min(16, (e - 1) * 70);
    return y;
  }
  const supportHeight = (x, z, refY = Infinity) => {
    const g = brook.onBridge(x, z) ? brook.deck(x) : terrain(x, z);
    const r = rocks ? rocks.topAt(x, z, refY) : -Infinity;
    return Math.max(g, r);
  };
  const height = (x, z) => supportHeight(x, z);
  const zoneOf = (p) => p.x > 34 ? 'work' : p.x < -38 ? 'old' : 'lawn';
  const ZONE_NAMES = { lawn: 'Main Street', work: 'Workshop Row', old: 'Brookside' };
  const ZONE_SUBS = { lawn: 'startup ideas', work: 'fun stuff', old: 'personal software' };

  // ---------- scene ----------

  const scene = new T.Scene();
  scene.background = new T.Color('#c8dff2');
  scene.fog = new T.Fog('#c8dff2', 32, isMobile ? 124 : 168);
  const camera = new T.PerspectiveCamera(50, 1, 0.3, 500);
  const hemi = new T.HemisphereLight('#b2d6ff', '#dfa182', 0.64);
  scene.add(hemi);
  const sun = new T.DirectionalLight('#ffefc8', 0.86);
  sun.position.set(-38 + EDGE.x, 42, 18);
  sun.target.position.set(EDGE.x, 0, 0);
  scene.add(sun.target);
  sun.castShadow = true;
  const shadowPixels = (isMobile || innerWidth < 650) ? 1024 : 2048;
  sun.shadow.mapSize.set(shadowPixels, shadowPixels);
  Object.assign(sun.shadow.camera, { left: -19, right: 19, top: 18, bottom: -18, near: 10, far: 112 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.00035;
  sun.shadow.normalBias = 0.024;
  scene.add(sun);
  // On a first visit the driver takes seconds to build the town's programs. three waits for each one
  // it links, so link them in the background instead, starting while the town goes up. Keep only 16
  // in flight: Safari loses the context with all 85.
  const queue = [], jobs = new Map(), begun = [], linking = {};
  let linked = 0, drawn = 0;
  function queuePrograms(early = false) {
    // While the town is still going up, only pick paint already sure to be instanced, or sure not to be.
    const copies = new Set(), unsure = new Set();
    if (early) for (const nodes of K.sortMeshes(scene).painted.values()) {
      for (const node of nodes) (K.worthInstancing(nodes) ? copies : unsure).add(node);
    }
    scene.traverse(node => {
      if (unsure.has(node)) return;
      const {material: paint = [], castShadow, geometry, isSkinnedMesh, layers} = node;
      const isInstancedMesh = node.isInstancedMesh || copies.has(node), painted = layers.test(camera.layers);
      const instanceColor = node.instanceColor || early && isInstancedMesh && K.tinted(paint) || null;
      const add = (look, make, fog) => {
        const key = [look, isInstancedMesh, !!instanceColor, isSkinnedMesh, geometry.morphAttributes.position?.length].join();
        if (!jobs.has(key)) {
          // A stand-in, because giving the real object a child would slow three's later reads of it.
          const job = {fog, mesh: {material: make(), geometry, isInstancedMesh, instanceColor, isSkinnedMesh}};
          jobs.set(key, job);
          queue.push(job);
        }
        if (!early) jobs.get(key).node ??= node;
      };
      for (const material of [paint].flat()) {
        const {map, alphaTest} = material, side = [T.BackSide, T.FrontSide, T.DoubleSide][material.side];
        if (castShadow && !early) add([!!map, alphaTest > 0, side], () => Object.assign(new T.MeshDepthMaterial({depthPacking: T.RGBADepthPacking}), {map, alphaTest, side}), null);
        if (painted) add(material.uuid, () => material, scene.fog);
      }
    });
  }
  function linkPrograms(polling = true) {
    const gl = renderer.getContext(), {getProgramParameter} = gl, {traverse, fog} = scene, {programs} = renderer.info;
    const parallel = gl.getExtension('KHR_parallel_shader_compile');
    const ready = ({program}) => !parallel || !polling || gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR);
    while (linked < begun.length && ready(begun[linked].program)) begun[linked++].program.getUniforms();
    gl.getProgramParameter = () => { throw linking; }; // three's first question about a new program
    scene.traverse = visit => {
      while (queue.length && begun.length < linked + 16) {
        const job = queue.shift(), {material} = job.mesh, {side} = material, {length} = programs;
        scene.fog = job.fog;
        try { visit(job.mesh); }
        catch (error) { if (error !== linking) throw error; }
        material.side = side; // three flips it while linking a see-through two-sided material
        // Paint that shares a program waits with the newest one, unless that has been drawn already.
        if (programs.length > length || drawn === begun.length) begun.push({program: programs[programs.length - 1], jobs: []});
        begun[begun.length - 1].jobs.push(job);
      }
    };
    try { renderer.compile(scene, camera); }
    finally { Object.assign(gl, {getProgramParameter}); Object.assign(scene, {traverse, fog}); } // deleting them would slow every later frame
  }
  function linkEarly() {
    queuePrograms(true);
    linkPrograms();
  }
  // The driver only finishes a program when something is drawn with it, and holds up everything else
  // meanwhile. So draw one thing with each behind the cover, a few at a time, even if it is hidden like the
  // stars or stands out of view across town.
  function drawPrograms(count) {
    const {children, onBeforeRender} = scene, next = begun.slice(drawn, Math.min(linked, drawn + count));
    const nodes = next.flatMap(({jobs}) => jobs.flatMap(({node}) => node || []));
    const before = nodes.map(({visible, frustumCulled, count}) => ({visible, frustumCulled, ...count >= 0 && {count}}));
    drawn += next.length;
    scene.children = [hemi, sun, ...nodes];
    for (const node of nodes) node.frustumCulled = false;
    scene.onBeforeRender = (...args) => {
      onBeforeRender(...args); // This hides the batches that are out of view.
      for (const node of nodes) {
        node.visible = true;
        if (node.isInstancedMesh) node.count ||= 1;
      }
    };
    try { if (nodes.length) renderer.render(scene, camera); }
    finally {
      Object.assign(scene, {children, onBeforeRender});
      nodes.forEach((node, i) => Object.assign(node, before[i]));
    }
    return drawn < begun.length || queue.length;
  }
  // Only the street scenery can stand between a visitor and a sign.
  // Keep the sky, mountain ranges and distant forest out of pointer tests.
  const streets = G(scene);
  const site = (x, z, rotY = 0) => G(streets, x, height(x, z), z, rotY);

  // Latitude maps the seamlessly cross-faded valley panorama onto a dome (no mirror seam).
  let skyMat;
  {
    const dome = new T.SphereGeometry(380, isMobile ? 48 : 64, isMobile ? 24 : 32);
    const uv = dome.attributes.uv;
    const pos = dome.attributes.position;
    for (let i = 0; i < uv.count; i++) {
      const elevation = Math.asin(clamp(pos.getY(i) / 380, -1, 1));
      uv.setXY(i, uv.getX(i) * 3 + 0.35, clamp(0.065 + elevation * 1.35, 0.002, 0.998));
    }
    skyMat = new T.MeshBasicMaterial({
      map: K.seamlessSkyTexture('valley'), side: T.BackSide, fog: false, depthWrite: false, toneMapped: false,
    });
    K.composeShader(skyMat, 'sky-mood', shader => {
      shader.uniforms.uSunDir = ATMO.uSunDir;
      shader.uniforms.uDusk = ATMO.uDusk;
      shader.vertexShader = 'varying vec3 vSkyDir;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>', '#include <begin_vertex>\n vSkyDir = normalize((modelMatrix * vec4(position, 0.0)).xyz);');
      shader.fragmentShader = 'uniform vec3 uSunDir; uniform float uDusk; varying vec3 vSkyDir;\n' + shader.fragmentShader.replace(
        '#include <output_fragment>', `
          float elev = clamp(vSkyDir.y, 0.0, 1.0);
          float goldenMix = smoothstep(0.0, 0.38, uDusk) * (1.0 - smoothstep(0.38, 0.85, uDusk));
          float nightMix = smoothstep(0.42, 1.0, uDusk);
          if (goldenMix > 0.001) {
            float sunGlow = pow(max(0.0, dot(normalize(vSkyDir), uSunDir)), 4.0);
            float horizonBand = pow(1.0 - elev, 3.2);
            outgoingLight += (vec3(0.30, 0.16, 0.05) * horizonBand + vec3(0.42, 0.22, 0.07) * sunGlow * (0.45 + 0.55 * horizonBand)) * goldenMix;
          }
          if (nightMix > 0.001) {
            vec3 twilightSky = mix(vec3(0.20, 0.27, 0.48), vec3(0.06, 0.09, 0.22), smoothstep(0.02, 0.62, elev));
            outgoingLight = mix(outgoingLight, mix(outgoingLight, twilightSky, 0.62), nightMix);
          }
          #include <output_fragment>
        `);
    });
    const sky = new T.Mesh(dome, skyMat);
    sky.renderOrder = -1;
    sky.raycast = () => {};
    scene.add(sky);
    if (!reducedMotion) anim(t => { sky.rotation.y = t * 0.004; });
  }

  // Twilight stars across the upper sky dome hemisphere, fading in smoothly with uDusk.
  const starPixelRatio = { value: Math.min(window.devicePixelRatio || 1, 2) };
  const stars = (() => {
    const count = 240;
    const positions = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const tints = new Float32Array(count * 3);
    const elevs = new Float32Array(count);
    const starRand = mulberry(913);
    const palette = [
      [1.0, 0.97, 0.88],
      [0.84, 0.92, 1.0],
      [1.0, 0.90, 0.70],
      [0.98, 0.98, 1.0],
    ];
    for (let i = 0; i < count; i++) {
      // Bias slightly toward the mid-low sky band visible above the mountains in third-person view.
      const sinElev = 0.07 + 0.92 * Math.pow(starRand(), 1.38);
      const cosElev = Math.sqrt(Math.max(0, 1 - sinElev * sinElev));
      const az = starRand() * Math.PI * 2;
      const r = 355;
      positions[i * 3] = Math.cos(az) * cosElev * r;
      positions[i * 3 + 1] = sinElev * r;
      positions[i * 3 + 2] = Math.sin(az) * cosElev * r;
      const bright = starRand();
      sizes[i] = 2.9 + bright * bright * 5.6;
      phases[i] = starRand() * Math.PI * 2;
      elevs[i] = sinElev;
      const c = palette[i % palette.length];
      tints[i * 3] = c[0];
      tints[i * 3 + 1] = c[1];
      tints[i * 3 + 2] = c[2];
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(positions, 3));
    geo.setAttribute('aSize', new T.BufferAttribute(sizes, 1));
    geo.setAttribute('aPhase', new T.BufferAttribute(phases, 1));
    geo.setAttribute('aTint', new T.BufferAttribute(tints, 3));
    geo.setAttribute('aElev', new T.BufferAttribute(elevs, 1));
    const starMat = new T.ShaderMaterial({
      uniforms: {
        uTime: ATMO.uTime,
        uDusk: ATMO.uDusk,
        uPixelRatio: starPixelRatio,
        uAnimate: { value: reducedMotion ? 0.0 : 1.0 },
      },
      vertexShader: `
        attribute float aSize;
        attribute float aPhase;
        attribute vec3 aTint;
        attribute float aElev;
        uniform float uTime;
        uniform float uDusk;
        uniform float uPixelRatio;
        uniform float uAnimate;
        varying vec3 vTint;
        varying float vAlpha;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          float speed = 1.6 + mod(aPhase, 2.2);
          float twinkle = mix(0.92, 0.68 + 0.32 * sin(uTime * speed + aPhase), uAnimate);
          float goldenSparkle = smoothstep(0.18, 0.44, uDusk) * smoothstep(0.26, 0.65, aElev) * 0.32;
          float nightField = smoothstep(0.45, 0.96, uDusk) * smoothstep(0.06, 0.19, aElev);
          vAlpha = clamp(max(goldenSparkle, nightField) * twinkle, 0.0, 1.0);
          vTint = aTint;
          gl_PointSize = clamp(aSize * uPixelRatio * (0.86 + 0.24 * twinkle), 2.0, 18.0);
        }
      `,
      fragmentShader: `
        varying vec3 vTint;
        varying float vAlpha;
        void main() {
          vec2 p = gl_PointCoord - 0.5;
          float d = length(p) * 2.0;
          if (d > 1.0) discard;
          float core = exp(-d * d * 6.5);
          float halo = pow(max(0.0, 1.0 - d), 2.2) * 0.65;
          float alpha = clamp(core + halo, 0.0, 1.0) * vAlpha;
          if (alpha < 0.005) discard;
          gl_FragColor = vec4(vTint, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: T.AdditiveBlending,
      fog: false,
      toneMapped: false,
    });
    const pts = new T.Points(geo, starMat);
    pts.name = 'TwilightStars';
    pts.raycast = () => {};
    pts.frustumCulled = false;
    pts.renderOrder = 0;
    pts.visible = false;
    scene.add(pts);
    return pts;
  })();

  // Time-of-day mood controller: Morning (exact baseline), Golden Hour, Lantern Dusk.
  const MOOD_ORDER = ['morning', 'golden', 'dusk'];
  const MOOD_UI = {
    morning: { label: 'Morning', full: 'Morning', icon: '☀', next: 'Golden Hour' },
    golden: { label: 'Golden', full: 'Golden Hour', icon: '☼', next: 'Lantern Dusk' },
    dusk: { label: 'Dusk', full: 'Lantern Dusk', icon: '☾', next: 'Morning' },
  };
  const MOODS = {
    morning: {
      sunOffset: new T.Vector3(-40, 43, -10),
      sunColor: new T.Color('#ffefc8'), sunIntensity: 0.86,
      hemiSky: new T.Color('#b2d6ff'), hemiGround: new T.Color('#dfa182'), hemiIntensity: 0.64,
      fogColor: new T.Color('#c8dff2'), fogNear: 32, fogFar: isMobile ? 124 : 168,
      skyTint: new T.Color(1.0, 1.0, 1.0),
      bgColor: new T.Color('#c8dff2'),
      exposure: 1.02,
      shadowTint: new T.Color(0.76, 0.85, 1.06),
      sunTint: new T.Color(1.06, 1.02, 0.93),
      rimColor: new T.Color(0.20, 0.17, 0.11),
      hazeTint: new T.Color(0.97, 0.91, 0.78),
      dusk: 0.0, sunbeam: 0.65, haloBoost: 1.0,
    },
    golden: {
      sunOffset: new T.Vector3(-54, 21, -18),
      sunColor: new T.Color('#ffb868'), sunIntensity: 1.08,
      hemiSky: new T.Color('#f7b88d'), hemiGround: new T.Color('#8f647c'), hemiIntensity: 0.58,
      fogColor: new T.Color('#e8b288'), fogNear: 26, fogFar: isMobile ? 114 : 152,
      skyTint: new T.Color(1.04, 0.78, 0.58),
      bgColor: new T.Color('#e6a97c'),
      exposure: 1.00,
      shadowTint: new T.Color(0.66, 0.62, 0.88),
      sunTint: new T.Color(1.18, 0.94, 0.70),
      rimColor: new T.Color(0.36, 0.21, 0.09),
      hazeTint: new T.Color(1.00, 0.79, 0.56),
      dusk: 0.38, sunbeam: 1.0, haloBoost: 1.45,
    },
    dusk: {
      sunOffset: new T.Vector3(-28, 48, 22),
      sunColor: new T.Color('#9ab8f2'), sunIntensity: 0.56,
      hemiSky: new T.Color('#5b74b8'), hemiGround: new T.Color('#474266'), hemiIntensity: 0.68,
      fogColor: new T.Color('#344675'), fogNear: 28, fogFar: isMobile ? 118 : 156,
      skyTint: new T.Color(0.24, 0.31, 0.58),
      bgColor: new T.Color('#283760'),
      exposure: 0.98,
      shadowTint: new T.Color(0.46, 0.54, 0.84),
      sunTint: new T.Color(0.76, 0.86, 1.12),
      rimColor: new T.Color(0.18, 0.26, 0.44),
      hazeTint: new T.Color(0.34, 0.40, 0.66),
      dusk: 1.0, sunbeam: 0.0, haloBoost: 2.35,
    },
  };
  const sunOffset = MOODS.morning.sunOffset.clone();
  const cloneMoodSnap = (m) => ({
    sunOffset: m.sunOffset.clone(),
    sunColor: m.sunColor.clone(), sunIntensity: m.sunIntensity,
    hemiSky: m.hemiSky.clone(), hemiGround: m.hemiGround.clone(), hemiIntensity: m.hemiIntensity,
    fogColor: m.fogColor.clone(), fogNear: m.fogNear, fogFar: m.fogFar,
    skyTint: m.skyTint.clone(), bgColor: m.bgColor.clone(), exposure: m.exposure,
    shadowTint: m.shadowTint.clone(), sunTint: m.sunTint.clone(),
    rimColor: m.rimColor.clone(), hazeTint: m.hazeTint.clone(),
    dusk: m.dusk, sunbeam: m.sunbeam, haloBoost: m.haloBoost,
  });
  const moodState = {
    target: 'morning',
    from: cloneMoodSnap(MOODS.morning),
    to: MOODS.morning,
    elapsed: 1,
    duration: 0.85,
    active: false,
  };
  const moodButton = $('#mood-toggle');
  function syncMoodButton(name) {
    if (!moodButton) return;
    const ui = MOOD_UI[name] || MOOD_UI.morning;
    moodButton.dataset.mood = name;
    moodButton.setAttribute('aria-label', 'Time of day: ' + ui.full + '. Switch to ' + ui.next);
    const iconEl = moodButton.querySelector('.mood-icon, [data-mood-icon]');
    const labelEl = moodButton.querySelector('.mood-label, [data-mood-label]');
    if (iconEl && labelEl) {
      if (!iconEl.querySelector('svg')) iconEl.textContent = ui.icon;
      labelEl.textContent = ui.label;
    } else if (labelEl) {
      labelEl.textContent = ui.label;
    } else {
      moodButton.textContent = ui.icon + ' ' + ui.label;
    }
  }
  function captureCurrentMood(out) {
    out.sunOffset.copy(sunOffset);
    out.sunColor.copy(sun.color);
    out.sunIntensity = sun.intensity;
    out.hemiSky.copy(hemi.color);
    out.hemiGround.copy(hemi.groundColor);
    out.hemiIntensity = hemi.intensity;
    out.fogColor.copy(scene.fog.color);
    out.fogNear = scene.fog.near;
    out.fogFar = scene.fog.far;
    out.skyTint.copy(ATMO.uSkyTint.value);
    out.bgColor.copy(scene.background);
    out.exposure = renderer.toneMappingExposure;
    out.shadowTint.copy(ATMO.uShadowTint.value);
    out.sunTint.copy(ATMO.uSunTint.value);
    out.rimColor.copy(ATMO.uRimColor.value);
    out.hazeTint.copy(ATMO.uHazeTint.value);
    out.dusk = ATMO.uDusk.value;
    out.sunbeam = ATMO.uSunbeam.value;
    out.haloBoost = ATMO.uHaloBoost.value;
  }
  function applyMoodBlend(a, b, k) {
    sunOffset.copy(a.sunOffset).lerp(b.sunOffset, k);
    ATMO.uSunDir.value.copy(sunOffset).normalize();
    sun.color.copy(a.sunColor).lerp(b.sunColor, k);
    sun.intensity = T.MathUtils.lerp(a.sunIntensity, b.sunIntensity, k);
    hemi.color.copy(a.hemiSky).lerp(b.hemiSky, k);
    hemi.groundColor.copy(a.hemiGround).lerp(b.hemiGround, k);
    hemi.intensity = T.MathUtils.lerp(a.hemiIntensity, b.hemiIntensity, k);
    scene.fog.color.copy(a.fogColor).lerp(b.fogColor, k);
    scene.fog.near = T.MathUtils.lerp(a.fogNear, b.fogNear, k);
    scene.fog.far = T.MathUtils.lerp(a.fogFar, b.fogFar, k);
    ATMO.uSkyTint.value.copy(a.skyTint).lerp(b.skyTint, k);
    skyMat.color.copy(ATMO.uSkyTint.value);
    scene.background.copy(a.bgColor).lerp(b.bgColor, k);
    renderer.toneMappingExposure = T.MathUtils.lerp(a.exposure, b.exposure, k);
    ATMO.uShadowTint.value.copy(a.shadowTint).lerp(b.shadowTint, k);
    ATMO.uSunTint.value.copy(a.sunTint).lerp(b.sunTint, k);
    ATMO.uRimColor.value.copy(a.rimColor).lerp(b.rimColor, k);
    ATMO.uHazeTint.value.copy(a.hazeTint).lerp(b.hazeTint, k);
    ATMO.uDusk.value = T.MathUtils.lerp(a.dusk, b.dusk, k);
    ATMO.uSunbeam.value = T.MathUtils.lerp(a.sunbeam, b.sunbeam, k);
    ATMO.uHaloBoost.value = T.MathUtils.lerp(a.haloBoost, b.haloBoost, k);
    stars.visible = ATMO.uDusk.value > 0.02;
  }
  function setMood(name, instant = false) {
    if (!Object.hasOwn(MOODS, name)) return moodState.target;
    moodState.target = name;
    syncMoodButton(name);
    Sound?.setMood(name);
    const next = MOODS[name];
    if (instant || reducedMotion) {
      moodState.to = next;
      moodState.elapsed = moodState.duration;
      moodState.active = false;
      applyMoodBlend(next, next, 1);
      if (typeof player !== 'undefined') lightAt(player.x, player.z);
    } else {
      captureCurrentMood(moodState.from);
      moodState.to = next;
      moodState.elapsed = 0;
      moodState.active = true;
    }
    return moodState.target;
  }
  function updateMood(dt) {
    if (!moodState.active) return;
    moodState.elapsed = Math.min(moodState.duration, moodState.elapsed + dt);
    const u = moodState.elapsed / moodState.duration;
    applyMoodBlend(moodState.from, moodState.to, smooth(0, 1, u));
    if (u >= 1) moodState.active = false;
  }
  syncMoodButton('morning');
  if (moodButton) {
    moodButton.addEventListener('click', (event) => {
      const next = MOOD_ORDER[(MOOD_ORDER.indexOf(moodState.target) + 1) % MOOD_ORDER.length];
      setMood(next, false);
      if (event.detail) moodButton.blur();
    });
  }
  function syncSoundButton() {
    if (!soundButton) return;
    const muted = !!(Sound && Sound.isMuted());
    soundButton.dataset.muted = muted ? 'true' : 'false';
    soundButton.setAttribute('aria-pressed', muted ? 'false' : 'true');
    soundButton.setAttribute('aria-label', muted ? 'Sound muted. Unmute sound' : 'Sound on. Mute sound');
  }
  syncSoundButton();
  if (soundButton) {
    soundButton.addEventListener('click', (event) => {
      Sound?.toggleMute();
      syncSoundButton();
      if (event.detail) soundButton.blur();
    });
  }
  // Terrain colors blend the meadow, clay paths, plaza and cliff strata.
  const PATHS = [];
  function trail(...points) {
    for (let i = 1; i < points.length; i++) PATHS.push([...points[i - 1], ...points[i]]);
  }
  const crossWest = farthest('old') < CROSS + 10, crossEast = farthest('work') < CROSS;
  // Main Street runs from the pond to the windmill.
  trail([0, 31], [0, MILL.z + 6]);
  // The fountain lane crosses it. West of the square it rounds the head of the brook
  // to Brookside, and east of it climbs to the ribbon mast.
  trail([0, -3], [-36, -3], [-44, 0], [OLD.x, 2]);
  trail([0, -3], [WORK.x, -3]);
  // The gate lane crosses Mill Bridge to Ebb, so Brookside is a round trip.
  trail([0, 25.5], [OLD.x, 25.5]);
  // Skirt the knoll from Lantern Reader to the bridge.
  trail([-9.4, 9], [-10.8, 20], [-12.5, 25.5]);
  trail([OLD.x, 25.5], [OLD.x, Math.min(crossWest ? CROSS : 2, farthest('old'))]);
  trail([WORK.x, 8.5], [WORK.x, Math.min(-14.5, farthest('work'))]);
  if (farthest('lawn') < -60) trail([MILL.x, -50], [MILL.x, farthest('lawn') < -90 ? farthest('lawn') : -60]);
  for (const {x, z, lz} of surveyed) if (z < -60 && lz === -60) trail([MILL.x, lz], [x, lz]);
  if (crossWest) trail([OLD.x, CROSS], [0, CROSS]);
  if (crossEast) trail([0, CROSS], [31, CROSS], [38, CROSS - 3.5], [WORK.x, CROSS - 3.5]);
  const marks = [];
  for (const district of districts) {
    for (const {project, x, z, nx, nz, lx, lz} of district.marks) {
      const townMeta = project.town && typeof project.town === 'object' ? project.town : null;
      const [name, area, accent, blurb] = Object.hasOwn(plots.entries, project.id)
        ? plots.entries[project.id]
        : [project.name, townMeta?.area || ZONE_NAMES[district.zone], townMeta?.accent || '#758e7b', townMeta?.blurb || project.blurb];
      marks.push({ ...project, name, area, accent, blurb, zone: district.zone, x, z, nx, nz, lane: {x: lx, z: lz},
        sx: x + nx * 10.7, sz: z + nz * 10.7, yaw: Math.atan2(-nx, nz) });
      PATHS.push([lx, lz, x + nx * plots.front, z + nz * plots.front]);
    }
  }
  // Loop around the pond.
  trail([-23,25.5], [-21,36], [-16,41], [-8,41], [0,34], [0,25.5]);
  // Follow the foot of the knoll. Leave the direct climb to the door open.
  trail(...[[0,10],[-8,7],[-11,1],[-9,-4],[-5,-6],[1,-6],[6,-3],[7,3],[4,8],[0,10]]
    .map(([x,dz]) => [x,MILL.z + dz]));
  // Cut the empty corners back to the last lanes and courtyards.
  // Find the outermost projection on each diagonal and leave a four-metre
  // verge. The resulting convex boundary keeps straight routes inside.
  function corner(south, slope) {
    const reach = (x,z) => south * (z - town.z) + slope * (x - town.x);
    let last = 0;
    for (const [x,z,u,v] of PATHS) last = Math.max(last, reach(x,z), reach(u,v));
    for (const m of marks) {
      for (const along of [plots.front, plots.back]) {
        for (const across of [-plots.halfWidth, plots.halfWidth]) {
          last = Math.max(last, reach(m.x + m.nx * along + m.nz * across, m.z + m.nz * along - m.nx * across));
        }
      }
    }
    const distance = Math.max(town.rz, last + 4 * Math.hypot(1,slope));
    return (x,z) => reach(x,z) / distance;
  }
  const corners = [corner(-1, -.4), corner(-1, .72), corner(1, .35)];
  const invTownRx = 1 / town.rx, invTownRz = 1 / town.rz;
  function townEdge(x, z) {
    const ux = (x - town.x) * invTownRx, uz = (z - town.z) * invTownRz;
    const ux2 = ux * ux, uz2 = uz * uz;
    const round = Math.pow(ux2 * ux2 * ux2 + uz2 * uz2 * uz2, 1 / 6);
    return Math.max(round, corners[0](x, z), corners[1](x, z), corners[2](x, z));
  }
  const PATH_SEGS = PATHS.map(([ax, az, bx, bz]) => {
    const dx = bx - ax, dz = bz - az;
    return {
      ax, az, dx, dz, invLenSq: 1 / (dx * dx + dz * dz),
      minX: ax < bx ? ax : bx, maxX: ax > bx ? ax : bx,
      minZ: az < bz ? az : bz, maxZ: az > bz ? az : bz,
    };
  });
  // Spatial grid for bounded path-distance queries (<= 5.5m) used by terrain, hills, and meadow.
  const toPathNear = (() => {
    const CELL = 8, PAD = 5.5;
    const grid = new Map();
    for (let i = 0; i < PATH_SEGS.length; i++) {
      const s = PATH_SEGS[i];
      const minX = Math.floor((s.minX - PAD) / CELL), maxX = Math.floor((s.maxX + PAD) / CELL);
      const minZ = Math.floor((s.minZ - PAD) / CELL), maxZ = Math.floor((s.maxZ + PAD) / CELL);
      for (let gx = minX; gx <= maxX; gx++) {
        for (let gz = minZ; gz <= maxZ; gz++) {
          const key = (gx + 512) * 1024 + (gz + 512);
          let bucket = grid.get(key);
          if (!bucket) { bucket = []; grid.set(key, bucket); }
          bucket.push(s);
        }
      }
    }
    return (x, z) => {
      const bucket = grid.get((Math.floor(x / CELL) + 512) * 1024 + (Math.floor(z / CELL) + 512));
      if (!bucket) return 6;
      let bestSq = 36;
      for (let i = 0; i < bucket.length; i++) {
        const s = bucket[i];
        const ex = x < s.minX ? s.minX - x : x > s.maxX ? x - s.maxX : 0;
        const ez = z < s.minZ ? s.minZ - z : z > s.maxZ ? z - s.maxZ : 0;
        if (ex * ex + ez * ez >= bestSq) continue;
        let t = ((x - s.ax) * s.dx + (z - s.az) * s.dz) * s.invLenSq;
        if (t < 0) t = 0; else if (t > 1) t = 1;
        const px = x - (s.ax + s.dx * t);
        const pz = z - (s.az + s.dz * t);
        const dSq = px * px + pz * pz;
        if (dSq < bestSq) bestSq = dSq;
      }
      return Math.sqrt(bestSq);
    };
  })();
  const toPath = (x, z) => {
    let bestSq = Infinity;
    for (let i = 0; i < PATH_SEGS.length; i++) {
      const s = PATH_SEGS[i];
      const ex = x < s.minX ? s.minX - x : x > s.maxX ? x - s.maxX : 0;
      const ez = z < s.minZ ? s.minZ - z : z > s.maxZ ? z - s.maxZ : 0;
      if (ex * ex + ez * ez >= bestSq) continue;
      let t = ((x - s.ax) * s.dx + (z - s.az) * s.dz) * s.invLenSq;
      if (t < 0) t = 0; else if (t > 1) t = 1;
      const px = x - (s.ax + s.dx * t);
      const pz = z - (s.az + s.dz * t);
      const dSq = px * px + pz * pz;
      if (dSq < bestSq) bestSq = dSq;
    }
    return Math.sqrt(bestSq);
  };
  let pickTerrain;
  let terrainGridHeight = terrain;
  let terrainGridNormal = (x, z, out) => out.set(
    terrain(x - 0.35, z) - terrain(x + 0.35, z), 0.7,
    terrain(x, z - 0.35) - terrain(x, z + 0.35),
  ).normalize();
  const fastHeight = (x, z) => {
    const g = brook.onBridge(x, z) ? brook.deck(x) : terrainGridHeight(x, z);
    const r = rocks ? rocks.topAt(x, z) : -Infinity;
    return g > r ? g : r;
  };
  const bridge = brook.build(streets);
  const landscape = [...streets.children];
  rocks = window.TsukiRocks.build(scene, terrain, {
    marks, plots, toPath, brook, townEdge, edge, solids,
    POND, WORK, OLD, entrance, startPose: startSpot, FACTS, windmillZ: MILL.z,
  });
  {
    const segX = isMobile ? 220 : 340;
    const segZ = isMobile ? Math.max(176, Math.ceil(EDGE.rz * 1.68)) : Math.max(260, Math.ceil(EDGE.rz * 2.48));
    const geo = new T.PlaneGeometry(350, EDGE.rz * 2.42, segX, segZ);
    geo.rotateX(-Math.PI / 2);
    geo.translate(EDGE.x, 0, EDGE.z);
    const pos = geo.attributes.position;
    const posArr = pos.array;
    const count = pos.count;
    const hillDeltas = new Float32Array(count);
    const shores = new Float32Array(count);
    const edges = new Float32Array(count);
    const gridY = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      // Spend extra columns on the banks and the narrow bridge abutments.
      const idx = i * 3;
      let x = posArr[idx];
      if (x < -67) x = -171 + (x + 171) * 124 / 104;
      else if (x < -7) x = -47 + (x + 67) / 3;
      else x = -27 + (x + 7) * 206 / 186;
      posArr[idx] = x;
      const z = posArr[idx + 2];
      const te = townEdge(x, z);
      const e = edge(x, z);
      const shore = brook.shore(x, z);
      const hd = hillDeltaAt(x, z, te, shore);
      hillDeltas[i] = hd;
      edges[i] = e;
      shores[i] = shore;
      let y = terraces(x, z);
      const wdx = x + 2, wdz = z - MILL.z;
      const wd2 = wdx * wdx + wdz * wdz;
      if (wd2 < 64) y += 3.4 * (1 - smooth(1.8, 8, Math.sqrt(wd2)));
      y += hd;
      if (shore > 0) {
        let extra = 0;
        if (te > .98 && e > .72) {
          const hills = smooth(.98, 1.16, te) * smooth(.72, .94, e) * Math.max(smooth(29, 48, Math.abs(z)), smooth(108, 126, Math.abs(x)));
          if (hills > 0) extra += hills * (6 + 3.4 * Math.cos(x * .115 + z * .08) + 2.2 * Math.sin(z * .21));
        }
        if (z > 43 && e < .86) {
          extra += smooth(43, 65, z) * (3 + Math.sin(x * .15) * 2) * (1 - smooth(.74, .86, e));
        }
        if (extra !== 0) y += smooth(0, 15, shore) * extra;
      }
      if (shore < .3) y -= (y + 2.6) * (1 - smooth(-1, .3, shore));
      if (e > 1) y -= Math.min(16, (e - 1) * 70);
      posArr[idx + 1] = y;
      gridY[i] = y;
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    const norm = geo.attributes.normal;
    const normArr = norm.array;
    const cols1 = segX + 1;
    const gridX = new Float32Array(cols1);
    for (let c = 0; c <= segX; c++) gridX[c] = posArr[c * 3];
    const xMin = EDGE.x - 175, invStepX = segX / 350;
    const zMin = EDGE.z - EDGE.rz * 1.21, invStepZ = segZ / (EDGE.rz * 2.42);
    terrainGridHeight = (x, z) => {
      const x0 = x < -47 ? -171 + (x + 171) * (104 / 124)
        : x < -27 ? -67 + (x + 47) * 3
        : -7 + (x + 27) * (186 / 206);
      const cf = (x0 - xMin) * invStepX;
      const rf = (z - zMin) * invStepZ;
      if (cf < 0 || cf >= segX || rf < 0 || rf >= segZ) return terrain(x, z);
      const c = cf | 0, r = rf | 0;
      const tx = (x - gridX[c]) / (gridX[c + 1] - gridX[c]);
      const tz = rf - r;
      const i00 = r * cols1 + c, i10 = i00 + cols1;
      const y0 = gridY[i00] + (gridY[i00 + 1] - gridY[i00]) * tx;
      const y1 = gridY[i10] + (gridY[i10 + 1] - gridY[i10]) * tx;
      return y0 + (y1 - y0) * tz;
    };
    terrainGridNormal = (x, z, out) => {
      const x0 = x < -47 ? -171 + (x + 171) * (104 / 124)
        : x < -27 ? -67 + (x + 47) * 3
        : -7 + (x + 27) * (186 / 206);
      const cf = (x0 - xMin) * invStepX;
      const rf = (z - zMin) * invStepZ;
      if (cf < 0 || cf >= segX || rf < 0 || rf >= segZ) {
        return out.set(terrain(x - 0.35, z) - terrain(x + 0.35, z), 0.7,
          terrain(x, z - 0.35) - terrain(x, z + 0.35)).normalize();
      }
      const c = cf | 0, r = rf | 0;
      const tx = (x - gridX[c]) / (gridX[c + 1] - gridX[c]);
      const tz = rf - r;
      const i00 = (r * cols1 + c) * 3, i01 = i00 + 3;
      const i10 = i00 + cols1 * 3, i11 = i10 + 3;
      const w00 = (1 - tx) * (1 - tz), w01 = tx * (1 - tz), w10 = (1 - tx) * tz, w11 = tx * tz;
      return out.set(
        normArr[i00] * w00 + normArr[i01] * w01 + normArr[i10] * w10 + normArr[i11] * w11,
        normArr[i00 + 1] * w00 + normArr[i01 + 1] * w01 + normArr[i10 + 1] * w10 + normArr[i11 + 1] * w11,
        normArr[i00 + 2] * w00 + normArr[i01 + 2] * w01 + normArr[i10 + 2] * w10 + normArr[i11 + 2] * w11,
      ).normalize();
    };

    const colors = new Float32Array(count * 3);
    const paving = new Float32Array(count);
    const colBase = new T.Color('#559559');
    const colMeadow = new T.Color('#aabf54');
    const colWash = new T.Color('#b6ca67');
    const colHillSun = new T.Color('#c5d66b');
    const colHillHollow = new T.Color('#4c8356');
    const colEdge = new T.Color('#62894f');
    const colWest = new T.Color('#599971');
    const colEast = new T.Color('#e7b35d');
    const colOld = new T.Color('#4f9a60');
    const colLoam = new T.Color('#9d835d');
    const colRockSoil = new T.Color('#7b7a5a');
    const colPath = new T.Color('#edd3a9');
    const colSq = new T.Color('#c8bb99');
    const colWork = new T.Color('#d2bc98');
    const colPond = new T.Color('#3f8f9a');
    const colCliff1 = new T.Color('#a9825f');
    const colCliff2 = new T.Color('#6f5548');
    let cr, cg, cb;
    const tint = (col, t) => {
      if (t <= 0) return;
      if (t >= 1) { cr = col.r; cg = col.g; cb = col.b; return; }
      cr += (col.r - cr) * t;
      cg += (col.g - cg) * t;
      cb += (col.b - cb) * t;
    };
    const pondOuter2 = (POND.r + 0.3) * (POND.r + 0.3);
    for (let i = 0; i < count; i++) {
      const idx = i * 3;
      const x = posArr[idx], z = posArr[idx + 2];
      const hd = hillDeltas[i];
      const e = edges[i];
      const n = 0.5 + 0.5 * Math.sin(x * 0.9 + Math.sin(z * 0.7) * 2) * Math.cos(z * 0.8);
      cr = colBase.r + (colMeadow.r - colBase.r) * n;
      cg = colBase.g + (colMeadow.g - colBase.g) * n;
      cb = colBase.b + (colMeadow.b - colBase.b) * n;
      tint(colWash, .36 + .22 * Math.sin(.23 * z + x * .11));
      // Sunlit hilltop glow and cool hollow depth give rolling hills crisp 3D read.
      if (hd > 0.05) tint(colHillSun, smooth(0.05, 1.85, hd) * 0.34);
      else if (hd < -0.05) tint(colHillHollow, smooth(0.05, 0.75, -hd) * 0.36);
      if (e > .64) tint(colEdge, .54 * smooth(.64, .82, e));
      if (x < -30) tint(colWest, .47 * (1 - smooth(-55, -30, x)));
      if (x > 40) tint(colEast, .46 * smooth(40, 68, x));
      const odx = x - OLD.x, odz = z - OLD.z;
      const landing = Math.sqrt(odx * odx + odz * odz) + .4 * Math.sin(x * .9 + z * .6);
      if (landing < 13) tint(colOld, .8 * (1 - smooth(OLD.r, 13, landing)));
      // Steeper hillsides show warm earthy loam peeking through the turf.
      const steep = 1 - smooth(0.84, 0.955, normArr[idx + 1]);
      if (steep > 0.01 && shores[i] > 0.5) tint(colLoam, steep * 0.42);
      // Mossy earth under and around climbable rock bases seats boulders into the soil.
      const rockSoil = rocks.isNearBase(x, z);
      if (rockSoil > 0.01) tint(colRockSoil, rockSoil * 0.58);
      const pathD = toPathNear(x, z);
      if (pathD < 3.1) {
        const lane = pathD + .26 * Math.sin(x * 1.7 + z);
        paving[i] = 1 - smooth(.95, 2.3, lane);
        if (lane < 2.8) tint(colPath, (1 - smooth(1.65, 2.8, lane)) * .96);
      }
      if (x * x + z * z < 207.36) tint(colSq, (1 - smooth(13.2, 14.4, Math.sqrt(x * x + z * z))) * 0.85);
      const wdx = x - WORK.x, wdz = z - WORK.z;
      if (wdx * wdx + wdz * wdz < 129.96) tint(colWork, 1 - smooth(10.2, 11.4, Math.sqrt(wdx * wdx + wdz * wdz)));
      if (landing < OLD.r + .6) tint(colWork, 1 - smooth(OLD.r - .6, OLD.r + .6, landing));
      const pdx = x - POND.x, pdz = z - POND.z;
      if (pdx * pdx + pdz * pdz < pondOuter2) tint(colPond, 1 - smooth(POND.r - 0.4, POND.r + 0.3, Math.sqrt(pdx * pdx + pdz * pdz)));
      if (e > 0.985) tint(colCliff1, smooth(0.985, 1.02, e));
      if (e > 1.03) tint(colCliff2, smooth(1.03, 1.2, e));
      colors[idx] = cr;
      colors[idx + 1] = cg;
      colors[idx + 2] = cb;
    }
    geo.setAttribute('color', new T.BufferAttribute(colors, 3));
    geo.setAttribute('paving', new T.BufferAttribute(paving, 1));
    const [tc, tg] = canvasOf(256, 256);
    tg.fillStyle = '#f0f1e7';
    tg.fillRect(0, 0, 256, 256);
    const brush = mulberry(741);
    for (let i = 0; i < 1300; i++) {
      const x = brush() * 256, y = brush() * 256;
      tg.fillStyle = i % 3 ? 'rgba(255,254,229,.34)' : 'rgba(126,139,112,.22)';
      tg.beginPath();
      tg.ellipse(x, y, 1.5 + brush() * 6.8, 0.6 + brush() * 1.6, -0.52 + brush() * 0.6, 0, Math.PI * 2);
      tg.fill();
    }
    // Organic micro-grass wisps and subtle painted 3-leaf clover clusters.
    for (let i = 0; i < 420; i++) {
      const x = brush() * 256, y = brush() * 256;
      const len = 2.2 + brush() * 4.4;
      const ang = -1.15 + brush() * 0.9;
      tg.fillStyle = i % 2 ? 'rgba(253,254,228,.28)' : 'rgba(136,154,116,.20)';
      tg.beginPath();
      tg.ellipse(x, y, len, 0.45 + brush() * 0.45, ang, 0, Math.PI * 2);
      tg.fill();
    }
    for (let i = 0; i < 95; i++) {
      const cx = brush() * 256, cy = brush() * 256;
      const r = 1.45 + brush() * 0.95;
      const rot = brush() * Math.PI * 2;
      tg.fillStyle = i % 3 ? 'rgba(148,166,124,.21)' : 'rgba(164,178,132,.19)';
      for (let k = 0; k < 3; k++) {
        const a = rot + k * 2.0944;
        tg.beginPath();
        tg.arc(cx + Math.cos(a) * r * 0.85, cy + Math.sin(a) * r * 0.85, r, 0, Math.PI * 2);
        tg.fill();
      }
      if (i % 4 === 0) {
        tg.fillStyle = 'rgba(255,253,238,.40)';
        tg.beginPath();
        tg.arc(cx + (brush() - 0.5) * 1.2, cy + (brush() - 0.5) * 1.2, 0.95 + brush() * 0.5, 0, Math.PI * 2);
        tg.fill();
      }
    }
    const tex = K.pixelTexture(tc);
    tex.wrapS = tex.wrapT = T.RepeatWrapping;
    tex.repeat.set(100, 72);
    // Fade the same limestone as the shop yards into the sandy verges.
    // Sample in metres so the tiles keep their scale at the narrow riverbank.
    const surface = K.toon({vertexColors:true, map:tex, rim: 0.22, cloudShadow: 0.85, bounce: 0});
    K.composeShader(surface, 'terrain-lane', shader => {
      shader.uniforms.stone = {value: K.paintedTexture('limestone')};
      shader.vertexShader = 'attribute float paving; varying vec3 lane;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>', '#include <begin_vertex>\n lane = vec3(position.xz / 3.8, paving);');
      shader.fragmentShader = 'uniform sampler2D stone; varying vec3 lane;\n' + shader.fragmentShader.replace(
        '#include <map_fragment>', `
          #include <map_fragment>
          vec3 limestone = texture2D(stone, lane.xy).rgb;
          diffuseColor.rgb *= mix(vec3(1.), limestone * 1.06, lane.z * .84);
        `);
    });
    const ground = new T.Mesh(geo, surface);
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
        best = deck.distance;
        nearest.set(deck.point.x, height(deck.point.x, deck.point.z), deck.point.z);
      }
      const rockHit = rocks.pick(raycaster);
      if (rockHit && rockHit.distance < best) {
        best = rockHit.distance;
        nearest.copy(rockHit.point);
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
        map, color, transparent: true, depthWrite: false, fog: false, toneMapped: false,
      }));
      mesh.name = name;
      mesh.visible = false;
      mesh.renderOrder = 4;
      scene.add(mesh);
      return mesh;
    }
    const hoverRing = ring('walk-hover', '#ffffff');
    const tipRing = ring('walk-tip', '#ffe169');
    const destination = ring('walk-destination', '#ffbf63');
    const up = new T.Vector3(0, 1, 0);
    const normal = new T.Vector3();
    const duration = .85;
    let remaining = 0;
    let confirmBase = 1.12;
    let confirmGrow = .35;

    function place(mesh, point) {
      const {x, y, z} = point;
      // Follow the local hillside or rock crown and sit just above paving and stones.
      const sample = (dx, dz) => {
        const off = height(x + dx, z + dz) - y;
        return Math.abs(off) < 0.45 ? off : 0;
      };
      const sx0 = sample(-.25, 0), sx1 = sample(.25, 0);
      const sz0 = sample(0, -.25), sz1 = sample(0, .25);
      normal.set(sx0 - sx1, .5, sz0 - sz1).normalize();
      mesh.quaternion.setFromUnitVectors(up, normal);
      const liftY = Math.max(y, y + (sx0 + sx1 + sz0 + sz1) * 0.25);
      mesh.position.set(x, liftY + .11, z);
      mesh.visible = true;
    }
    return {
      clear() {
        hoverRing.visible = destination.visible = tipRing.visible = false;
      },
      // Marks a spot worth tapping until Tsuki sets off.
      suggest(point) {
        if (point) place(tipRing, point);
        else tipRing.visible = false;
      },
      hover(point) {
        if (point) place(hoverRing, point);
        else hoverRing.visible = false;
      },
      confirm(point, gallop = false) {
        place(destination, point);
        confirmBase = gallop ? 1.24 : 1.12;
        confirmGrow = gallop ? .58 : .35;
        destination.material.color.set(gallop ? '#ffe169' : '#ffbf63');
        destination.scale.setScalar(confirmBase);
        destination.material.opacity = 1;
        remaining = duration;
      },
      update(dt) {
        if (tipRing.visible && !reducedMotion) tipRing.scale.setScalar(1.25 + .2 * Math.sin(clock * 4));
        if (!destination.visible) return;
        remaining = Math.max(0, remaining - dt);
        destination.visible = remaining > 0;
        if (!reducedMotion) {
          destination.scale.setScalar(confirmBase + confirmGrow * (1 - remaining / duration));
          destination.material.opacity = Math.min(1, remaining / .28);
        }
      },
    };
  })();

  // Worn, half-buried limestone flagstones mark the old approach.
  {
    const stone = window.TsukiStonework.dressedStoneGeometry();
    const stoneMat = K.toon({
      color: '#e5dac3', map: K.paintedTexture('limestone', 1, 1), rim: 0.45, cloudShadow: 0.55,
    });
    const paving = new T.InstancedMesh(stone, stoneMat, 80);
    const transform = new T.Object3D();
    const stoneUp = new T.Vector3(0, 1, 0), stoneN = new T.Vector3();
    const stoneTilt = new T.Quaternion(), stoneSpin = new T.Quaternion();
    const roll = mulberry(187);
    let count = 0;
    for (let row = 0; row < 26; row++) {
      const center = Math.sin(row * 0.42) * 0.33;
      for (let column = -1; column <= 1; column++) {
        if (roll() < 0.24) continue;
        const x = center + column * 0.72 + (roll() - 0.5) * 0.38;
        const z = 9.75 + row * 0.64 + (roll() - 0.5) * 0.18;
        transform.position.set(x, height(x, z) + 0.015, z);
        stoneN.set(terrain(x - 0.3, z) - terrain(x + 0.3, z), 0.6,
          terrain(x, z - 0.3) - terrain(x, z + 0.3)).normalize();
        stoneTilt.setFromUnitVectors(stoneUp, stoneN);
        stoneSpin.setFromAxisAngle(stoneUp, roll() * 6);
        transform.quaternion.copy(stoneTilt).multiply(stoneSpin);
        transform.scale.set(0.42 + roll() * 0.18, 0.055, 0.28 + roll() * 0.17);
        transform.updateMatrix();
        paving.setMatrixAt(count, transform.matrix);
        paving.setColorAt(count++, new T.Color().setScalar(0.88 + roll() * 0.12));
      }
    }
    paving.count = count;
    paving.receiveShadow = true;
    paving.userData.still = true;
    scene.add(paving);
  }

  linkEarly();
  setLoadStage(6, 'Unpacking Tsuki & town…');
  await paintTick();
  await townReady;
  let actor = null, hero, body, head, tail, legs, ears, tongue;
  setLoadStage(8, 'Building the shops…');
  await paintTick();

  // ---------- the project grounds ----------

  for (const mark of marks) {
    const {x, z, nx, nz} = mark;
    const g = site(x, z, Math.atan2(nx, nz));
    const block = (lx, lz, r, tall = false) => solids.push({ x: x + nz * lx + nx * lz, z: z - nx * lx + nz * lz, r, tall });
    mark.group = g;
    plots.ground(g, mark, block, rocks);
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
    // Where a builder leaves one side open the exhibit
    // registers its own footprint farther forward.
    if (!['lens', 'lanternos', 'bench', 'ebb', 'launchmas', 'likeso', 'tsukiland', 'beanmap', 'mockfinch'].includes(mark.id)) block(-2.5, 1.7, 0.9);
    if (!['ownthread', 'mockfinch', 'lens', 'likeso'].includes(mark.id)) block(2.5, 1.7, 0.9);
    mark.exhibit = Object.hasOwn(window.TsukiExhibits, mark.id)
      ? window.TsukiExhibits[mark.id](g, block) : {tick() {}};
    mark.exhibit.tick(-1, 0);
    // Arrive looking between the exhibit and the shop behind it, so a phone shows both.
    const focus = mark.exhibit.focus;
    if (focus) {
      const across = .55 * focus.x, along = .55 * focus.z - 1;
      mark.yaw = Math.atan2(x + nz * across + nx * along - mark.sx, mark.sz - z + nx * across - nz * along);
    }
  }

  const mainStreet = marks.filter(mark => mark.zone === 'lawn');
  const approachYard = mainStreet.find(mark => mark.x > 0 && Math.abs(mark.z - 10) < .01) || mainStreet[0];
  window.TsukiStonework.approach(scene, entrance, approachYard, terrainGridHeight, rocks);
  linkEarly();
  setLoadStage(13, 'Raising the windmill & trees…');
  await paintTick();

  // ---------- the square, the yard and the bits between ----------

  const squareBenches = [];

  {
    // The fountain, with the town lantern standing in it.
    const g = site(0, 0);
    props.place(g, 'HeronBasin');
    // Turn the bill and lantern into silhouette from the road in.
    props.place(g, 'LanternHeron', 0, 0, 0, -.92);
    // Shimmering caustic/ripple fountain water surfaces (mood-reactive via Kit.atmosphere).
    const makeFountainWater = (radius, tier) => {
      const m = new T.MeshLambertMaterial({ color: '#ffffff', emissive: '#0c2426' });
      K.composeShader(m, 'fountain-water', shader => {
        shader.uniforms.uTime = ATMO.uTime;
        shader.uniforms.uSunDir = ATMO.uSunDir;
        shader.uniforms.uSunTint = ATMO.uSunTint;
        shader.uniforms.uSkyTint = ATMO.uSkyTint;
        shader.uniforms.uHazeTint = ATMO.uHazeTint;
        shader.uniforms.uDusk = ATMO.uDusk;
        shader.uniforms.uRadius = { value: radius };
        shader.uniforms.uTier = { value: tier };
        shader.uniforms.uFlow = { value: reducedMotion ? 0.0 : 1.0 };
        shader.vertexShader = 'varying vec2 vBasinXZ; varying vec3 vBasinWorld;\n' + shader.vertexShader.replace(
          '#include <begin_vertex>', `
            #include <begin_vertex>
            vBasinXZ = position.xz;
            vBasinWorld = (modelMatrix * vec4(position, 1.0)).xyz;
          `);
        shader.fragmentShader = `
          uniform float uTime, uDusk, uRadius, uTier, uFlow;
          uniform vec3 uSunDir, uSunTint, uSkyTint, uHazeTint;
          varying vec2 vBasinXZ;
          varying vec3 vBasinWorld;
        ` + shader.fragmentShader.replace('#include <color_fragment>', `
          #include <color_fragment>
          float ft = uTime * uFlow;
          float r = length(vBasinXZ);
          float rn = clamp(r / uRadius, 0.0, 1.0);
          float ang = atan(vBasinXZ.y, vBasinXZ.x);
          // Concentric ripples radiating from pedestal and jet impact ring.
          float centerWave = sin(r * 16.0 - ft * 4.4) * 0.5 + 0.5;
          float jetRing = uTier < 0.5 ? exp(-pow((r - 1.76) * 4.6, 2.0)) : exp(-pow((r - 0.52) * 5.2, 2.0));
          float jetRipples = sin(abs(r - (uTier < 0.5 ? 1.76 : 0.52)) * 28.0 - ft * 6.5 + cos(ang * 8.0) * 1.4) * 0.5 + 0.5;
          // Dual-layer animated caustic light web.
          vec2 p1 = vBasinXZ * 4.2 + vec2(ft * 0.42, -ft * 0.34);
          vec2 p2 = vBasinXZ * 5.6 + vec2(-ft * 0.36, ft * 0.48);
          float c1 = sin(p1.x + sin(p1.y * 1.4 + ft * 0.7)) * cos(p1.y - cos(p1.x * 1.2));
          float c2 = sin(p2.x - cos(p2.y * 1.3 - ft * 0.6)) * cos(p2.y + sin(p2.x * 1.1));
          float caustic = smoothstep(0.28, 0.88, (c1 * 0.5 + 0.5) * 0.55 + (c2 * 0.5 + 0.5) * 0.45);
          vec3 deepCol = mix(vec3(0.26, 0.58, 0.57), vec3(0.14, 0.25, 0.40), smoothstep(0.2, 1.0, uDusk));
          vec3 shallowCol = mix(vec3(0.50, 0.80, 0.74), vec3(0.24, 0.42, 0.58), smoothstep(0.2, 1.0, uDusk));
          vec3 col = mix(deepCol, shallowCol, smoothstep(0.12, 0.92, rn) * 0.72 + centerWave * 0.14);
          // Sky Fresnel reflection & warm sun/caustic shimmer.
          vec3 viewDir = normalize(cameraPosition - vBasinWorld);
          float fresnel = pow(1.0 - clamp(viewDir.y, 0.0, 1.0), 2.5);
          col = mix(col, mix(uHazeTint, uSkyTint, 0.45) * 0.85, fresnel * 0.34);
          col += uSunTint * caustic * (0.28 - 0.10 * uDusk);
          // Splash foam around jet landings and stone rim.
          float rimFoam = smoothstep(0.89, 0.99, rn) * (0.35 + 0.25 * sin(ang * 14.0 + ft * 2.1));
          float splashFoam = jetRing * (0.36 + 0.48 * jetRipples) * (0.55 + 0.45 * cos(ang * 8.0) * cos(ang * 8.0));
          vec3 foamCol = mix(vec3(0.90, 0.99, 0.97), vec3(1.0, 0.90, 0.72), smoothstep(0.15, 0.55, uDusk));
          col = mix(col, foamCol, clamp(splashFoam * 0.68 + rimFoam * 0.46, 0.0, 0.88));
          // Warm heron lantern reflection shimmering across the basin at Golden Hour & Dusk.
          float lanternGlow = smoothstep(0.08, 1.0, uDusk) * exp(-rn * rn * 2.2) * (0.72 + 0.28 * centerWave);
          col += vec3(0.86, 0.54, 0.20) * lanternGlow * 0.78;
          diffuseColor.rgb = col;
        `);
      });
      return m;
    };
    const lowerWater = add(g, new T.CircleGeometry(2.25, 56).rotateX(-Math.PI / 2), makeFountainWater(2.25, 0), 0, 0.623, 0);
    lowerWater.castShadow = false;
    const upperWater = add(g, new T.CircleGeometry(0.95, 40).rotateX(-Math.PI / 2), makeFountainWater(0.95, 1), 0, 1.573, 0);
    upperWater.castShadow = false;
    const jets = [];
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4, x = Math.sin(a), z = Math.cos(a);
      const spout = new T.QuadraticBezierCurve3(
        new T.Vector3(x, 1.59, z), new T.Vector3(x * 1.62, 1.81, z * 1.62),
        new T.Vector3(x * 1.76, .63, z * 1.76));
      jets.push(spout);
      const stream = add(g, new T.TubeGeometry(spout, 12, .028, 6, false), glass('#bef0dc', .84));
      stream.castShadow = false;
      stream.raycast = () => {};
    }
    // Single pooled InstancedMesh for jet droplets, lower-basin splash droplets, and heron spout drops.
    const dropletCount = 56;
    const dropletMat = new T.MeshBasicMaterial({ color: '#ddf7ff', transparent: true, opacity: 0.9, depthWrite: false });
    const droplets = new T.InstancedMesh(new T.IcosahedronGeometry(0.055, 1), dropletMat, dropletCount);
    droplets.castShadow = false;
    droplets.receiveShadow = false;
    droplets.raycast = () => {};
    g.add(droplets);
    // Lightweight soft circular mist sparkles around the splash ring and heron spout.
    const mistCount = 28;
    const mistPos = new Float32Array(mistCount * 3);
    const mistPhase = new Float32Array(mistCount);
    const mistSize = new Float32Array(mistCount);
    const mistRand = mulberry(521);
    for (let i = 0; i < mistCount; i++) {
      if (i < 20) {
        const a = (i % 8) * Math.PI / 4 + (mistRand() - 0.5) * 0.24;
        const rad = 1.64 + mistRand() * 0.26;
        mistPos[i * 3] = Math.sin(a) * rad;
        mistPos[i * 3 + 1] = 0.67 + mistRand() * 0.26;
        mistPos[i * 3 + 2] = Math.cos(a) * rad;
      } else {
        const a = mistRand() * Math.PI * 2;
        const rad = 0.22 + mistRand() * 0.45;
        mistPos[i * 3] = Math.sin(a) * rad;
        mistPos[i * 3 + 1] = 1.62 + mistRand() * 0.28;
        mistPos[i * 3 + 2] = Math.cos(a) * rad;
      }
      mistPhase[i] = mistRand() * Math.PI * 2;
      mistSize[i] = 3.5 + mistRand() * 4.5;
    }
    const mistGeo = new T.BufferGeometry();
    mistGeo.setAttribute('position', new T.BufferAttribute(mistPos, 3));
    mistGeo.setAttribute('aPhase', new T.BufferAttribute(mistPhase, 1));
    mistGeo.setAttribute('aSize', new T.BufferAttribute(mistSize, 1));
    const mistMat = new T.ShaderMaterial({
      uniforms: {
        uTime: ATMO.uTime,
        uSunTint: ATMO.uSunTint,
        uDusk: ATMO.uDusk,
        uPixelRatio: starPixelRatio,
        uFlow: { value: reducedMotion ? 0.0 : 1.0 },
      },
      vertexShader: `
        attribute float aPhase;
        attribute float aSize;
        uniform float uTime, uPixelRatio, uFlow;
        varying float vAlpha;
        void main() {
          float cyc = fract(uTime * 0.58 * uFlow + aPhase * 0.15915);
          vec3 p = position;
          p.y += cyc * 0.34;
          p.x += sin(uTime * 1.4 * uFlow + aPhase) * 0.045;
          p.z += cos(uTime * 1.2 * uFlow + aPhase) * 0.045;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float env = sin(cyc * 3.14159);
          vAlpha = mix(0.45, env * 0.62, uFlow);
          gl_PointSize = clamp(aSize * uPixelRatio * (10.0 / max(1.0, -mv.z)), 2.0, 14.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uSunTint;
        uniform float uDusk;
        varying float vAlpha;
        void main() {
          vec2 p = gl_PointCoord - 0.5;
          float d = length(p) * 2.0;
          if (d > 1.0) discard;
          float glow = pow(1.0 - d, 2.2);
          vec3 tint = mix(vec3(0.86, 0.98, 1.0) * uSunTint, vec3(0.95, 0.84, 0.64), smoothstep(0.25, 1.0, uDusk));
          gl_FragColor = vec4(tint, glow * vAlpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    });
    const mist = new T.Points(mistGeo, mistMat);
    mist.raycast = () => {};
    mist.frustumCulled = false;
    g.add(mist);
    const dropDummy = new T.Object3D();
    const dropPos = new T.Vector3();
    const dropColorDay = new T.Color('#ddf7ff');
    const dropColorGold = new T.Color('#ffebc4');
    const dropColorDusk = new T.Color('#b8d6f6');
    const updateFountainDrops = (t) => {
      const dusk = ATMO.uDusk.value;
      if (dusk < 0.45) dropletMat.color.copy(dropColorDay).lerp(dropColorGold, dusk / 0.45);
      else dropletMat.color.copy(dropColorGold).lerp(dropColorDusk, (dusk - 0.45) / 0.55);
      // 0..15: bright beads sliding down the 8 water jets
      for (let i = 0; i < 16; i++) {
        const k = (t * 0.7 + i / 16) % 1;
        jets[i % 8].getPoint(k, dropPos);
        dropDummy.position.copy(dropPos);
        dropDummy.scale.setScalar(1.05);
        dropDummy.updateMatrix();
        droplets.setMatrixAt(i, dropDummy.matrix);
      }
      // 16..47: bouncing micro splash droplets where the 8 jets strike the lower basin
      for (let i = 0; i < 32; i++) {
        const jetIdx = i % 8;
        const sub = (i / 8) | 0;
        const a = jetIdx * Math.PI / 4;
        const spread = a + (sub - 1.5) * 0.24;
        const age = (t * (1.25 + sub * 0.19) + jetIdx * 0.137 + sub * 0.27) % 1;
        const arc = 4 * age * (1 - age);
        const rad = 1.74 + Math.cos(spread - a) * (0.04 + age * 0.26);
        const side = Math.sin(spread - a) * (0.06 + age * 0.24);
        const bx = Math.sin(a) * rad + Math.cos(a) * side;
        const bz = Math.cos(a) * rad - Math.sin(a) * side;
        dropDummy.position.set(bx, 0.63 + arc * (0.21 + sub * 0.05), bz);
        const s = 0.64 * arc;
        dropDummy.scale.set(s, s * 1.25, s);
        dropDummy.updateMatrix();
        droplets.setMatrixAt(16 + i, dropDummy.matrix);
      }
      // 48..55: gentle falling droplets splashing around the upper basin spout & rim
      for (let i = 0; i < 8; i++) {
        const age = (t * 1.1 + i / 8) % 1;
        const a = (i / 8) * Math.PI * 2 + 0.3;
        const rOut = 0.35 + age * 0.42;
        const arc = 4 * age * (1 - age);
        dropDummy.position.set(Math.sin(a) * rOut, 1.58 + arc * 0.26, Math.cos(a) * rOut);
        const s = 0.52 * arc;
        dropDummy.scale.set(s, s * 1.35, s);
        dropDummy.updateMatrix();
        droplets.setMatrixAt(48 + i, dropDummy.matrix);
      }
      droplets.instanceMatrix.needsUpdate = true;
    };
    updateFountainDrops(0);
    anim((t) => {
      if (player.x * player.x + player.z * player.z > 55 * 55) return;
      updateFountainDrops(t);
    });
    solids.push({ x: 0, z: 0, r: 2.7, tall: true });
    for (let i = 0; i < 4; i++) {
      const a = i * 1.571 + 0.785;
      squareBenches.push(bench(streets, Math.cos(a) * 7.2, Math.sin(a) * 7.2, Math.atan2(-Math.cos(a), -Math.sin(a))));
      solids.push({ x: Math.cos(a) * 7.2, z: Math.sin(a) * 7.2, r: 0.7 });
      if (i > 1) continue;
      const b = i * 1.92 + 0.61;
      lamp(streets, Math.cos(b) * 8.8, Math.sin(b) * 8.8, 3.0);
      solids.push({ x: Math.cos(b) * 8.8, z: Math.sin(b) * 8.8, r: 0.3 });
    }
  }
  {
    // The ribbon mast stands where Workshop Row's four shops can all be seen.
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
    const strings = [];
    for (const degrees of [27, 63, 117, 153, 207, 243, 297, 333]) {
      // Two poles to a corner leave the lanes and the shop fronts open.
      const a = degrees * Math.PI / 180;
      const px = 7.4 * Math.cos(a);
      const pz = 7.4 * Math.sin(a);
      C(g, '#8a5a3a', 0.08, 0.1, 4.4, px, 2.2, pz, 6);
      strings.push([0, 6.4, 0, px, 4.4, pz]);
      solids.push({ x: WORK.x + px, z: WORK.z + pz, r: 0.3 });
    }
    // From here you can see the fountain and the way home.
    bench(streets, WORK.x + 6.3, WORK.z, -Math.PI / 2).position.y = height(WORK.x + 6.3, WORK.z);
    solids.push({ x: WORK.x + 6.3, z: WORK.z, r: 0.75 });
    K.pennants(g, strings, 8, 0.5, .72);
  }
  let ducks, updateWater;
  {
    // The pond.
    const g = site(POND.x, POND.z);
    const bank = G(g);
    const shore = mulberry(627);
    const rock = new T.DodecahedronGeometry(1);
    for (let i = 0; i < 35; i++) {
      const a = i * Math.PI * 2 / 35, r = POND.r + .08 + shore() * .17;
      const size = .17 + shore() * .34;
      const stone = add(bank,rock,mat(['#b5ae99','#c6b6a7','#968e80'][i%3]),r*Math.cos(a),.042,r*Math.sin(a));
      stone.scale.set(size*.74,size*(.36 + shore()*.48),size*1.32);
      stone.rotation.set(.23*shore(),-a,shore()*.38);
      if (i % 4) continue;
      S(bank,'#769944',size,r*Math.cos(a),size*.42,r*Math.sin(a),.87,.46,.93);
    }
    for (const [x,z,yaw] of [[1.2,1.6,.4],[-1.6,.6,-1.2],[.4,-1.9,2.3]]) {
      props.place(g, 'WaterLily', x, .07, z, yaw);
    }
    for (const a of [2.96,3.74,5.69]) {
      for (let i = 0; i < 8; i++) {
        const bearing = a + shore() * .32, r = 2.88 + shore()*.39;
        const x = Math.cos(bearing)*r, z = Math.sin(bearing)*r, h = .62 + shore()*.64;
        C(bank,'#749736',.016,.035,h,x,h/2,z,5);
        if (i%2) C(bank,'#844525',.045,.061,.26,x,h,z,7);
        for (const side of [-1,1]) {
          const blade = C(bank,'#99b943',.004,.047,h*.74,x + side*.09,h*.34,z,4);
          blade.rotation.z = -side*.32;
        }
      }
    }
    K.batchScenery(bank);
    ducks = [0, 1, 2].map((i) => {
      const d = props.place(g, i ? 'Duckling' : 'PondMallard');
      d.scale.setScalar(i ? .60 : 1);
      return d;
    });
    updateWater = brook.pond(g,POND.r,ducks);
    solids.push({ x: POND.x, z: POND.z, r: POND.r + 0.2 });
    bench(scene, POND.x + 4.4, POND.z - 2.6, -0.9).position.y = height(POND.x + 4.4, POND.z - 2.6);
    solids.push({ x: POND.x + 4.4, z: POND.z - 2.6, r: 0.75 });
  }
  let duckFlight = null;
  const atPond = () => Math.hypot(player.x - POND.x, player.z - POND.z) < POND.r + 3;
  function scatterDucks() {
    if (!atPond() || duckFlight) return;
    // Three different headings toward the far bank, all inside the rim.
    duckFlight = { start: clock, away: Math.atan2(POND.z - player.z, POND.x - player.x) };
  }
  let ducksInited = false;
  function swimDucks(dt) {
    const dxPond = player.x - POND.x, dzPond = player.z - POND.z;
    const d2Pond = dxPond * dxPond + dzPond * dzPond;
    if (ducksInited && d2Pond > 78 * 78) return;
    const t = reducedMotion ? 0 : clock;
    if (ducksInited && d2Pond > 68 * 68) {
      updateWater(t);
      return;
    }
    ducksInited = true;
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
      duck.rotation.order = 'YXZ';
      duck.rotation.z = .045 * Math.sin(t * 5.4 + i);
      duck.rotation.x = .035 * Math.cos(t * 3 + i) - .13 * scatter;
    });
    updateWater(t);
  }
  {
    // A windmill on the knoll behind Main Street.
    const g = site(-2, MILL.z);
    props.place(g, 'WindmillTower');
    K.win(g, 0, 2.2, 1.65, 0, .8);
    K.door(g, 0, '#a85b4b', 1.87, .8);
    const sails = props.place(g, 'WindmillSails', 0, 5.18, 2.07);
    anim((t) => { sails.rotation.z = t * .5 + .23 * Math.sin(t * .54); });
    solids.push({ x: -2, z: MILL.z, r: 2.1, tall: true });
  }

  const wakeMill = window.buildMill(streets, reducedMotion);
  const wakeBakery = window.TsukiBakery(streets, height, 6.55, 12.35, -.58);
  const cameos = {};
  if (window.TsukiCameos) {
    cameos.sushi = window.TsukiCameos.sushiCart(streets, height, -46.2, 20.6, 0.28);
    cameos.helper = window.TsukiCameos.commanderHelper(streets, height, 62, -7);
    const beanMark = marks.find(m => m.id === 'beanmap');
    if (beanMark?.group) {
      cameos.zorco = window.TsukiCameos.llamaZorco(beanMark, 2.25, 4.75, -1.76);
      beanMark.exhibit?.onShot?.(t => cameos.zorco.onShotPulled(Math.max(t, clock)));
    }
    const ownMark = marks.find(m => m.id === 'ownthread');
    if (ownMark?.group) {
      cameos.laundry = window.TsukiCameos.laundryNest(ownMark, -3.25, 5.35, 0.62);
    }
    const benchMark = marks.find(m => m.id === 'bench');
    if (benchMark?.group) cameos.pelican = window.TsukiPelican.pelicanCyclist(benchMark, reducedMotion);
  }
  window.TsukiGarden.festival(streets, height, MILL.z, marks.filter(m => m.zone === 'lawn').map(m => m.lane.z), CROSS, crossWest, crossEast);
  // Keep the crowns out of the views from the gate and the fountain to every shop front.
  const views = marks.flatMap(m => [[entrance.x, entrance.z], [0, -3], [m.lane.x, m.lane.z]].map(([x, z]) => {
    const dx = m.x - x, dz = m.z - z;
    return {x, z, dx, dz, invLenSq: 1 / (dx * dx + dz * dz)};
  }));
  const inView = (x, z, pad = 0) => views.some(v => {
    const t = clamp(((x - v.x) * v.dx + (z - v.z) * v.dz) * v.invLenSq, 0, 1);
    return Math.hypot(x - v.x - v.dx * t, z - v.z - v.dz * t) < 4.4 + pad;
  });
  const clear = (x, z, pad = 0) =>
    edge(x, z) < 0.93 && brook.shore(x,z) > 2 && !(x > -33 && x < -18 && z > 25 && z < 37) &&
    Math.hypot(x, z) > 20 + pad && Math.hypot(x - WORK.x, z - WORK.z) > 15 + pad && Math.hypot(x - OLD.x, z - OLD.z) > 12.5 + pad &&
    !marks.some(m => plots.contains(m, x, z, pad + 2.5)) && !rocks.covers(x, z, Math.max(0.8, pad + 1.2)) && toPath(x, z) > 3 + pad && !(z > 13 && Math.abs(x) < 9) &&
    !inView(x, z, pad);
  const crowns = [];
  const treeNodes = [];
  function tree(x, z, s, amber) {
    const g = site(x, z, rand() * 6);
    // Seat roots slightly below the hillside surface so trunks never show gaps on slopes.
    g.position.y -= 0.08 * s;
    g.scale.setScalar(s);
    props.place(g, amber ? 'OrchardTrunk' : 'LaneElm');
    const crown = G(g, 0, 3.15, 0);
    window.TsukiGarden.crown(crown, amber);
    crowns.push({ node: crown, center: new T.Vector3(x, g.position.y + 3.7 * s, z), radius: 3.0 * s });
    treeNodes.push({ node: g, x, z });
    solids.push({ x, z, r: 0.6 * s });
  }
  tree(-8.8, 17.7, 1.23, false);
  tree(9.2, 22.85, 1.12, false);
  // A pair of trees behind each shop sets it apart from the next.
  for (const m of marks) {
    for (const side of [-1, 1]) {
      const x = m.x - m.nx * 10.5 + m.nz * side * 6, z = m.z - m.nz * 10.5 - m.nx * side * 6;
      if (toPath(x, z) < 2.4 || brook.shore(x, z) < 2 || inView(x, z) || rocks.covers(x, z, 1.0) ||
        marks.some(other => plots.contains(other, x, z, .5)) || solids.some(s => Math.hypot(s.x - x, s.z - z) < s.r + 2.4)) continue;
      tree(x, z, 1.12 + rand() * 0.28, m.zone === 'old' || rand() < 0.21);
    }
  }
  for (let i = 0, made = 0; i < 1400 && made < 92; i++) {
    const x = EDGE.x + (rand() * 2 - 1) * EDGE.rx;
    const z = EDGE.z + (rand() * 2 - 1) * EDGE.rz;
    if (Math.abs(townEdge(x,z) - 1) < .025 || !clear(x, z) || solids.some((s) => Math.hypot(s.x - x, s.z - z) < 3.6 + s.r)) continue;
    tree(x, z, 0.8 + rand() * 0.6, made % 6 === 3);
    made++;
  }
  tree(-2.3, 30.7, 1.35, false);
  anim((t) => {
    const px = player.x, pz = player.z;
    for (let i = 0; i < crowns.length; i++) {
      const cr = crowns[i];
      if (!cr.node.visible) continue;
      const dx = cr.center.x - px, dz = cr.center.z - pz;
      if (dx * dx + dz * dz > 68 * 68) continue;
      cr.node.rotation.z = Math.sin(t * 0.9 + i) * 0.03;
      cr.node.rotation.x = Math.cos(t * 0.7 + i * 2) * 0.03;
    }
  });
  linkEarly();
  setLoadStage(15, 'Planting the meadows…');
  await paintTick();

  // Spatial hash for static solids during roadside border and meadow scatter checks.
  const meadowSolidsHit = (() => {
    const CELL = 6;
    const grid = new Map();
    for (let i = 0; i < solids.length; i++) {
      const s = solids[i];
      const pad = s.r + 0.5;
      const minX = Math.floor((s.x - pad) / CELL), maxX = Math.floor((s.x + pad) / CELL);
      const minZ = Math.floor((s.z - pad) / CELL), maxZ = Math.floor((s.z + pad) / CELL);
      for (let gx = minX; gx <= maxX; gx++) {
        for (let gz = minZ; gz <= maxZ; gz++) {
          const key = (gx + 512) * 1024 + (gz + 512);
          let bucket = grid.get(key);
          if (!bucket) { bucket = []; grid.set(key, bucket); }
          bucket.push(s);
        }
      }
    }
    return (x, z) => {
      const bucket = grid.get((Math.floor(x / CELL) + 512) * 1024 + (Math.floor(z / CELL) + 512));
      if (!bucket) return false;
      for (let i = 0; i < bucket.length; i++) {
        const s = bucket[i];
        const dx = s.x - x, dz = s.z - z;
        const lim = s.r + 0.5;
        if (dx * dx + dz * dz < lim * lim) return true;
      }
      return false;
    };
  })();
  const entCos = Math.cos(entrance.heading), entSin = Math.sin(entrance.heading);
  const meadow = (x, z) => {
    if (x * x + z * z <= 96.04) return false;
    const wx = x - WORK.x, wz = z - WORK.z;
    if (wx * wx + wz * wz <= 132.25) return false;
    const ox = x - OLD.x, oz = z - OLD.z;
    if (ox * ox + oz * oz <= OLD.r * OLD.r) return false;
    // Keep the downhill bend clear of grass, including the inside of the turn.
    if (x > 0 && x < 11.5 && Math.abs(z - (21 - .47*x - .045*x*x)) < 2.65) return false;
    const edz = z - 21;
    if (Math.abs((x - entrance.x) * entCos + (z - entrance.z) * entSin)
      + Math.max(0, Math.sqrt(x * x + edz * edz) - 9) <= 2) return false;
    if (brook.shore(x, z) <= .5) return false;
    for (let i = 0; i < marks.length; i++) {
      const m = marks[i];
      if (m.nearPaving(x, z)) return false;
      const dx = m.sx - x, dz = m.sz - z;
      if (dx * dx + dz * dz < 11.56) return false;
    }
    if (rocks.covers(x, z, 0.14)) return false;
    if (meadowSolidsHit(x, z)) return false;
    return toPathNear(x, z) > 2;
  };
  const verge = window.TsukiStonework.fence(scene, town, townEdge, fastHeight);
  window.TsukiGarden.borders(scene, fastHeight, entrance, PATHS, meadow, verge, rocks, terrainGridNormal, marks);
  const flowerSpots = [];
  {
    const gUp = new T.Vector3(0, 1, 0), gN = new T.Vector3();
    const gPos = new T.Vector3(), gScale = new T.Vector3();
    const gTilt = new T.Quaternion(), gSpin = new T.Quaternion();
    const gMat = new T.Matrix4();
    const writeTuft = (out, offset, x, z, s, tall, lift, tiltWeight) => {
      const y = terrainGridHeight(x, z);
      terrainGridNormal(x, z, gN);
      gN.lerp(gUp, 1 - tiltWeight).normalize();
      gTilt.setFromUnitVectors(gUp, gN);
      gSpin.setFromAxisAngle(gUp, rand() * 6.283);
      const sink = tiltWeight > 0 ? -0.035 * (1 + (1 - gN.y) * 4) : 0;
      gPos.set(x, y + lift * s + sink, z);
      gScale.set(s, s * tall, s);
      gMat.compose(gPos, gTilt.multiply(gSpin), gScale);
      out.set(gMat.elements, offset);
    };
    const mobileTuftScale = isMobile ? 1.14 : 1;
    const scatter = (geo, material, count, test, lift, tall = 1, keep, cast = true, bounds = EDGE, tiltWeight = 0.65, extra = null, extraCount = 0) => {
      const totalCap = count + extraCount;
      const mats = new Float32Array(totalCap * 16);
      let n = 0;
      if (extra && extraCount > 0) {
        mats.set(extra.subarray(0, extraCount * 16), 0);
        n = extraCount;
      }
      for (let i = 0; i < count * 35 && n < totalCap; i++) {
        const x = bounds.x + (rand() * 2 - 1) * bounds.rx;
        const z = bounds.z + (rand() * 2 - 1) * bounds.rz;
        if (edge(x, z) > 0.95 || !test(x, z)) continue;
        const s = (0.75 + rand() * 0.62) * (tiltWeight > 0 ? mobileTuftScale : 1);
        writeTuft(mats, n * 16, x, z, s, tall, lift, tiltWeight);
        n++;
        if (keep) keep.push({ x, z });
      }
      if (n > 500) return window.TsukiGarden.plantPatches(scene, geo, material, mats, n, 'Meadow');
      const mesh = new T.InstancedMesh(geo, material, n);
      mesh.instanceMatrix.array.set(mats.subarray(0, n * 16));
      mesh.instanceMatrix.needsUpdate = true;
      mesh.castShadow = cast;
      mesh.receiveShadow = true;
      mesh.userData.still = true;
      scene.add(mesh);
    };
    const plants = window.TsukiGarden.plantMaterial();
    const walkableMeadow = (x, z) => townEdge(x, z) < 0.995 && meadow(x, z);
    const outerMeadow = (x, z) => townEdge(x, z) >= 0.995 && meadow(x, z);
    const flowerCount = isMobile ? 210 : 350;
    for (const color of ['#fff3cd', '#f5cc61', '#e8a3a4', '#aaa5d8']) {
      scatter(window.TsukiGarden.plantGeometry(color), plants, flowerCount, walkableMeadow, 0, 1, flowerSpots, false, town, 0.6);
    }
    // Lush ring of tufts hugging the outer earth skirts of every climbable rock.
    const skirtPerLobe = isMobile ? 10 : 14;
    let rockLobeCount = 0;
    for (let i = 0; i < rocks.lobes.length; i++) if (!rocks.lobes[i].isSlab) rockLobeCount++;
    const rockEdgeMats = new Float32Array(rockLobeCount * skirtPerLobe * 16);
    let rockEdgeCount = 0;
    for (const lobe of rocks.lobes) {
      if (lobe.isSlab) continue;
      for (let k = 0; k < skirtPerLobe; k++) {
        const a = (k / skirtPerLobe) * Math.PI * 2 + rand() * 0.4;
        const rScale = 1.07 + rand() * 0.28;
        const lx = Math.cos(a) * lobe.rx * rScale;
        const lz = Math.sin(a) * lobe.rz * rScale;
        const wx = lobe.cx + lx * lobe.cos - lz * lobe.sin;
        const wz = lobe.cz + lx * lobe.sin + lz * lobe.cos;
        if (!walkableMeadow(wx, wz)) continue;
        writeTuft(rockEdgeMats, rockEdgeCount * 16, wx, wz, (0.85 + rand() * 0.55) * mobileTuftScale, 1.12, 0, 0.65);
        rockEdgeCount++;
      }
    }
    const grassGeo = window.TsukiGarden.plantGeometry();
    scatter(grassGeo, plants, isMobile ? 9500 : 18000, walkableMeadow, 0, 1, null, false, town, 0.65, rockEdgeMats, rockEdgeCount);
    scatter(grassGeo, plants, isMobile ? 1200 : 3000, outerMeadow, 0, 1, null, false, EDGE, 0.65);
    scatter(new T.IcosahedronGeometry(0.2, 1), mat('#e2433f'), 26, (x, z) => Math.hypot(x - OLD.x, z - OLD.z) < 14 && meadow(x, z), 0.03, 0.35, null, false, town, 0);
  }
  const meadowStalks = window.TsukiGarden && typeof window.TsukiGarden.meadowStalks === 'function'
    ? window.TsukiGarden.meadowStalks(scene, fastHeight, terrainGridNormal, meadow, rocks, town)
    : null;
  const signboards = [];
  function signboard(label, x, z, rotY, destination, scale = 1) {
    const [c, g] = canvasOf(480, 120);
    g.scale(3, 3);
    g.font = 'bold 21px Georgia, serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#fff2d5';
    g.fillText(label, 80, 21, 148);
    const tex = K.pixelTexture(c);
    const sign = site(x, z, rotY);
    const post = props.place(sign, 'Fingerpost');
    post.scale.setScalar(scale);
    post.material = K.cutaway(K.toon({vertexColors: true, plain: true})); // Light only the sign under the pointer.
    Object.assign(post.userData, destination);
    signboards.push(post);
    const face = K.cutaway(new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
    add(post, K.twoFaced(2.59, .65, .155), face, -.07, 2.23, 0).castShadow = false;
    solids.push({ x, z, r: scale > 1 ? scale * .89 : .4 });
    return post;
  }
  // Clicking a district sign walks Tsuki to where that district opens up ahead.
  // The two tall landmarks show where the lanes arrive, even from the far end.
  const stop = (x, z, yaw) => ({place: {x, z, yaw}});
  const row = stop(37, -3, Math.PI / 2);
  signboard(ZONE_NAMES.work, 11.4, -5.9, -.5, row);
  window.crownJunction(signboard(ZONE_NAMES.work, 33.6, -7.4, .8, row, 1.56), true);
  signboard(ZONE_NAMES.lawn, 58.4, 11.4, 2.36, stop(8.6, -3, -Math.PI / 2));
  signboard(ZONE_NAMES.old, -12.2, 28.4, Math.PI + .18, stop(-41, 25.5, -1.28));
  signboard(ZONE_NAMES.old, -11.4, -5.9, Math.PI + .5, stop(-42, -.8, -1.75));
  window.crownJunction(signboard(ZONE_NAMES.old, -56, 13.75, Math.PI / 2, stop(-48, 16, -.97), 1.56), false);
  signboard(ZONE_NAMES.lawn, -46.6, 4.6, -.2, stop(-8.6, -3, Math.PI / 2));
  if (crossWest) {
    signboard(ZONE_NAMES.old, -4.4, CROSS - 3.1, Math.PI + .3, stop(-42, CROSS, -Math.PI / 2));
    signboard('Windmill', -46.6, CROSS - 3.1, -.2, stop(-5, CROSS, Math.PI / 2));
  }
  if (crossEast) {
    signboard(ZONE_NAMES.work, 4.4, CROSS - 3.1, -.3, stop(54, CROSS - 3.5, Math.PI / 2));
    signboard('Windmill', 57.6, CROSS - 6.6, Math.PI - .2, stop(5, CROSS, -Math.PI / 2));
  }
  // Name every turn before the visitor reaches the perpendicular yard sign.
  // The blade points along the branch from both approaches to the junction.
  for (const mark of marks) {
    // The arrow points from the lane to the shop. Both choices should fit the
    // phone's narrow view on arrival at a fork. The first pair on Main Street
    // flank the fountain and benches. Lanes off the windmill loop are short.
    const room = Math.hypot(mark.x - mark.lane.x, mark.z - mark.lane.z) - plots.front;
    const offset = mark.zone !== 'lawn' ? 3.3 : mark.z === 10 ? 6.75 : Math.min(4.05, room - 1.9);
    const post = signboard(mark.name, mark.lane.x - mark.nx * offset - Math.abs(mark.nz) * 2.72,
      mark.lane.z - mark.nz * offset - Math.abs(mark.nx) * 2.72,
      Math.atan2(mark.nz, -mark.nx), {project:mark.id});
    // The same canvas can supply a texture, an atlas marker and the
    // compass thumbnail without repainting anything while walking.
    mark.picture = window.Paintings.painting(mark);
    plots.shingle(post, mark);
  }
  signboard('Duck Pond', .5, 37.25, Math.PI, {place: {x:POND.x, z:POND.z + 4.5, yaw:0}});
  signboard('Mill Bridge', -24, 28.5, Math.PI, {place: {x:-29, z:25.5, yaw:-2.07}});
  // Street lamps and planters along the lanes.
  const lampNodes = [];
  for (const [ax, az, bx, bz] of PATHS) {
    const length = Math.hypot(bx - ax, bz - az);
    for (let d = 5; d < length - 3; d += 12) {
      const side = Math.round(d / 6.5) % 2 ? 1 : -1;
      const x = ax + ((bx - ax) * d) / length - ((bz - az) / length) * 2.5 * side;
      const z = az + ((bz - az) * d) / length + ((bx - ax) / length) * 2.5 * side;
      if (townEdge(x,z) > .975 || toPath(x,z) < 2 || brook.shore(x, z) < 3 || Math.hypot(x, z) < 15 || Math.hypot(x - WORK.x, z - WORK.z) < 11 || Math.hypot(x - OLD.x, z - OLD.z) < OLD.r || marks.some(m => Math.hypot(x - m.lane.x, z - m.lane.z) < 7) || solids.some((s) => Math.hypot(s.x - x, s.z - z) < s.r + 1.6)) continue;
      // Keep posts out of the forks and the arrival camera's view through the gate.
      if (Math.hypot(x, z - 25.5) < 8 || Math.hypot(x - OLD.x, z - 25.5) < 9) continue;
      if (Math.hypot(x - (entrance.x - 11 * Math.sin(entrance.heading)),
                     z - (entrance.z + 11 * Math.cos(entrance.heading))) < 3.5) continue;
      const lg = site(x, z);
      lamp(lg, 0, 0, 2.8);
      lampNodes.push({ node: lg, x, z });
      solids.push({ x, z, r: 0.3 });
    }
  }
  const arch = site(entrance.x, entrance.z, -entrance.heading);
  {
    window.buildGate(arch);
    for (const side of [-1, 1]) {
      solids.push({x: entrance.x + side * 3.7 * Math.cos(entrance.heading),
        z: entrance.z + side * 3.7 * Math.sin(entrance.heading), r: .65, tall: true});
      if (side < 0) {
        planter(arch, side * 5.0, 0, 1.4);
        bush(arch, side * 6.3, 0.2, 0.7);
        solids.push({
          x: entrance.x - 5.0 * Math.cos(entrance.heading),
          z: entrance.z - 5.0 * Math.sin(entrance.heading),
          r: 0.65,
        });
        solids.push({
          x: entrance.x - 6.3 * Math.cos(entrance.heading) - 0.2 * Math.sin(entrance.heading),
          z: entrance.z - 6.3 * Math.sin(entrance.heading) + 0.2 * Math.cos(entrance.heading),
          r: 0.65,
        });
      }
    }
  }
  if (!reducedMotion) window.TsukiGarden.drift(scene, crowns, arch);
  const fireflies = window.TsukiGarden && typeof window.TsukiGarden.fireflies === 'function'
    ? window.TsukiGarden.fireflies(scene, fastHeight, POND, entrance, marks)
    : null;
  const greet = window.buildWildlife(scene, arch, flowerSpots, fastHeight, WORK.x);
  const wakeWildlife = window.TsukiWakeWildlife(arch);
  let arrival = 0;

  // A lost tennis ball beside the fountain's southeast bench.
  const ballRadius = .19, benchEnd = 5.95, laneEnd = 14.35;
  const ball = S(scene, '#d4df42', ballRadius, 3.65, height(3.65, benchEnd) + ballRadius + .03, benchEnd);
  ball.name = 'TennisBall';
  {
    const seam = Array.from({length: 48}, (_, i) => {
      const a = i * Math.PI / 24, latitude = .76 * Math.sin(2 * a);
      const r = ballRadius * Math.cos(latitude);
      return new T.Vector3(r * Math.cos(a), ballRadius * Math.sin(latitude), r * Math.sin(a));
    });
    add(ball, new T.TubeGeometry(new T.CatmullRomCurve3(seam, true), 48, .009, 5, true), mat('#ffffcf'));
  }
  let throwFromX = 3.65, throwToX = 3.65, throwFrom = benchEnd, throwTo = benchEnd, throwTime = 1;
  let ballSeen = false, wantsToNoseBall = false;
  let ballGazeYaw = 0, spottedAt = -Infinity;
  let carryingBall = false, ballGrabT = 1, ballSqueakTime = 0, squeakCount = 0;
  const ballGrabFrom = new T.Vector3();
  const mouthPos = new T.Vector3();
  const mouthQuat = new T.Quaternion();
  const ballSight = new T.Raycaster();
  ballSight.layers.enable(1);
  function syncCarriedBall(dt = 0) {
    if (!carryingBall) {
      ball.scale.setScalar(1);
      return;
    }
    const squeakPulse = ballSqueakTime > 0 ? Math.sin(Math.PI * Math.sqrt(1 - ballSqueakTime / 0.34)) : 0;
    let hasMouth = false;
    if (actor && typeof actor.mouthPose === 'function') {
      hasMouth = actor.mouthPose(mouthPos, mouthQuat);
    } else if (head) {
      head.getWorldPosition(mouthPos);
      head.getWorldQuaternion(mouthQuat);
      mouthPos.add(new T.Vector3(0, -0.06, 0.34).applyQuaternion(mouthQuat));
      hasMouth = true;
    }
    if (hasMouth) {
      ballGrabT = Math.min(1, ballGrabT + dt / 0.16);
      ball.position.lerpVectors(ballGrabFrom, mouthPos, smooth(0, 1, ballGrabT));
      if (!reducedMotion) ball.quaternion.copy(mouthQuat);
      const sq = reducedMotion ? 0 : squeakPulse;
      ball.scale.set(0.68 * (1 + 0.18 * sq), 0.68 * (1 - 0.26 * sq), 0.68 * (1 + 0.14 * sq));
    }
  }
  function pickupBall() {
    if (carryingBall) return;
    carryingBall = true;
    ballGrabT = reducedMotion ? 1 : 0;
    ballGrabFrom.copy(ball.position);
    ballGazeYaw = 0;
    wantsToNoseBall = false;
    throwTime = 1;
    if (reducedMotion && typeof hero !== 'undefined') {
      hero.updateMatrixWorld(true);
      syncCarriedBall(0);
    }
    Sound?.ballGrab();
    excitedUntil = Math.max(excitedUntil, clock + 3.0);
    showThought('Got my squeaky ball!', 2.6);
    announcement.textContent = 'Tsuki grabs the squeaky tennis ball!';
  }
  function noticeBall(byHand) {
    ballGazeYaw = 0;
    if (carryingBall) return;
    const dx = ball.position.x - player.x, dz = ball.position.z - player.z;
    const distance = Math.hypot(dx, dz);
    if (distance > 10) {
      ballSeen = false;
      wantsToNoseBall = false;
    }
    if (distance > 8 || active || !player.grounded || throwTime < 1 || target?.ballChase) return;
    if (distance < 0.78 && ballSeen) {
      pickupBall();
      return;
    }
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
      if (Sound) Sound.barkIfReady();
      else if (audio?.state === 'running') playBark();
      showThought('Ball!!', 2.2, 'ball-see', 6);
      announcement.textContent = 'Tsuki spots the tennis ball!';
    }
    ballGazeYaw = clamp(yaw, -.95, .95);
    if (!wantsToNoseBall || byHand || target || player.idle < .4 || clock - spottedAt < .4) return;
    wantsToNoseBall = false;
    if (distance < 1.05) {
      pickupBall();
    } else {
      setTarget(ball.position.x, ball.position.z);
      if (target) target.ballApproach = true;
    }
  }
  function canThrowBall() {
    return throwTime >= 1 && player.grounded;
  }
  function tossBall() {
    if (!canThrowBall()) return false;
    const wasCarrying = carryingBall;
    const startX = wasCarrying ? player.x + Math.sin(player.heading) * 0.45 : ball.position.x;
    const startZ = wasCarrying ? player.z - Math.cos(player.heading) * 0.45 : ball.position.z;
    let endX = 3.65, endZ = Math.abs(startZ - benchEnd) < 4 ? laneEnd : benchEnd;
    const nearLane = Math.abs(startX - 3.65) < 4.5 && startZ >= benchEnd - 3 && startZ <= laneEnd + 3;
    if (!nearLane) {
      const fx = Math.sin(player.heading), fz = -Math.cos(player.heading);
      let foundSpot = null;
      for (let d = 7.0; d >= 2.5; d -= 0.75) {
        const cx = player.x + fx * d, cz = player.z + fz * d;
        if (townEdge(cx, cz) > 0.9) continue;
        const dest = walkingPath.destinationFor({ x: cx, z: cz });
        if (dest && Math.hypot(dest.x - player.x, dest.z - player.z) >= 2.0) {
          foundSpot = dest;
          break;
        }
      }
      if (!foundSpot) return false;
      endX = foundSpot.x;
      endZ = foundSpot.z;
    }
    const dx = endX - startX, dz = endZ - startZ;
    const len = Math.hypot(dx, dz) || 1;
    const stopX = endX - (dx / len) * .75, stopZ = endZ - (dz / len) * .75;
    setTarget(stopX, stopZ, Math.atan2(dx, -dz));
    if (!target) return false;
    carryingBall = false;
    ballSqueakTime = 0;
    ball.scale.setScalar(1);
    ball.position.set(startX, height(startX, startZ) + ballRadius + .03, startZ);
    target.ballChase = true;
    ballSeen = true;
    focusOnArrive = null;
    throwFromX = startX;
    throwToX = endX;
    throwFrom = startZ;
    throwTo = endZ;
    throwTime = 0;
    Sound?.ballToss();
    excitedUntil = Math.max(excitedUntil, clock + 2.6);
    showThought('Got it!!', 2.4);
    announcement.textContent = 'Tsuki chases the tennis ball!';
    return true;
  }
  function updateBall(dt) {
    if (carryingBall || throwTime >= 1) return;
    throwTime = Math.min(1, throwTime + dt / 1.4);
    const progress = 1 - (1 - throwTime) ** 1.65;
    const x = T.MathUtils.lerp(throwFromX, throwToX, progress);
    const z = T.MathUtils.lerp(throwFrom, throwTo, progress);
    const bounce = reducedMotion ? 0 : Math.abs(Math.sin(throwTime * Math.PI * 3)) * (1 - throwTime) ** 2;
    if (!reducedMotion) ball.rotation.x += Math.hypot(x - ball.position.x, z - ball.position.z) / ballRadius;
    ball.position.set(x, height(x, z) + ballRadius + .03 + bounce, z);
  }

  // ---------- bones: eight things Tsuki can dig up ----------

  let found = new Set();
  try {
    found = new Set(JSON.parse(localStorage.getItem('home.tsuki.found') || '[]').filter((i) => Number.isInteger(i) && i >= 0 && i < FACTS.length));
  } catch (err) {
    found = new Set();
  }
  {
    const haloUp = new T.Vector3(0, 1, 0), haloN = new T.Vector3(), haloFlat = new T.Quaternion().setFromEuler(new T.Euler(-Math.PI / 2, 0, 0));
    FACTS.forEach((fact, i) => {
      const g = site(fact.x, fact.z);
      const bone = props.place(g, 'BakedBiscuit', 0, 1, 0);
      if (isMobile) bone.castShadow = false;
      const halo = add(g, new T.RingGeometry(0.5, 0.62, 16), glass('#ffd15c', 0.7), 0, 0.06, 0);
      haloN.set(height(fact.x - 0.35, fact.z) - height(fact.x + 0.35, fact.z), 0.7,
        height(fact.x, fact.z - 0.35) - height(fact.x, fact.z + 0.35)).normalize();
      halo.quaternion.setFromUnitVectors(haloUp, haloN).multiply(haloFlat);
      halo.castShadow = false;
      fact.node = g;
      g.visible = !found.has(i);
      anim((t) => { bone.rotation.y = t * 2 + i; bone.position.y = 1.0 + Math.sin(t * 2.4 + i) * 0.14; halo.scale.setScalar(1 + Math.sin(t * 3 + i) * 0.12); });
    });
  }

  // ---------- the pop-up town ----------

  // The brook, its bridge, the gate and the trees that frame her portrait are printed on the page.
  // Everything else pops up as the ripple of Tsuki's first bark passes it.
  const smoke = scene.getObjectByName('ChimneySmoke');
  const framing = treeNodes.filter(tree => Math.hypot(tree.x - entrance.x, tree.z - entrance.z) < 45);
  let popStep = 0, poppedAt = 0;
  const popUp = window.TsukiPopUp(streets, {
    yards: marks.map(mark => mark.group), stay: [...landscape, arch, ...framing.map(tree => tree.node)],
    height, from: startSpot,
    onSpring({node, x, z, ground, yard}) {
      // A thunk for each project, and a light pluck for some of the lamps and trees between them.
      if (node.parent !== streets || (!yard && clock - poppedAt < .15)) return;
      v.set(x, ground, z).applyMatrix4(camera.matrixWorldInverse);
      const pop = {pan: v.x / (v.length() || 1), distance: v.length(), size: yard ? .75 : .15};
      if (Sound?.pop(popStep, pop)) popStep++;
      poppedAt = clock;
    },
  });
  function popTown() {
    if (!popUp.folded) return;
    popStep = 0;
    popUp.rise();
    window.TsukiGarden.bark(startSpot.x, startSpot.z);
  }

  // ---------- Tsuki ----------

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
      // Lie on the paving, not across her toes: the offset wins against the stones.
      map: K.pixelTexture(stamp), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -60,
    }));
    shadow.rotation.x = -Math.PI / 2;
    shadow.renderOrder = 3;
    scene.add(shadow);
    return shadow;
  })();

  // Soft shade directly under the trees, shop walls and stalls. These never
  // move, so the entire town uses a single extra draw and the paw-shadow map.
  let shade;
  {
    const bases = solids.filter(s => s.r >= .5 && s.r < 3);
    shade = new T.InstancedMesh(contactShadow.geometry, contactShadow.material.clone(), bases.length);
    shade.material.polygonOffset = false; // Only her own shadow needs lifting off the stones.
    shade.name = 'GroundShade';
    shade.renderOrder = 2;
    const pad = new T.Object3D();
    const sUp = new T.Vector3(0, 1, 0), sN = new T.Vector3(), sFlat = new T.Quaternion().setFromEuler(new T.Euler(-Math.PI / 2, 0, 0));
    bases.forEach(({x, z, r}, i) => {
      pad.position.set(x, terrain(x, z) + .049, z);
      sN.set(terrain(x - 0.5, z) - terrain(x + 0.5, z), 1,
        terrain(x, z - 0.5) - terrain(x, z + 0.5)).normalize();
      pad.quaternion.setFromUnitVectors(sUp, sN).multiply(sFlat);
      pad.scale.set(3.4 * r, 2.6 * r, 1);
      pad.updateMatrix();
      shade.setMatrixAt(i, pad.matrix);
    });
    scene.add(shade);
  }
  const paws = [];
  async function meetTsuki() {
    actor = state.actor = await actorReady;
    ({ hero, body, head, tail, legs, ears, tongue } = actor || window.createTsuki(K));
    scene.add(hero);
    if (!actor) return;
    for (const name of ['foretoesL', 'foretoesR', 'hindtoesL', 'hindtoesR']) {
      const joint = hero.getObjectByName(name);
      if (!joint) continue;
      const pad = contactShadow.clone();
      pad.material = pad.material.clone();
      pad.scale.set(.29, .24, 1);
      pad.renderOrder = 3;
      scene.add(pad);
      paws.push({pad, joint});
    }
  }

  function surfaceKind(x, z, y) {
    if (!brook.onBridge(x, z) && (Math.hypot(x - POND.x, z - POND.z) < POND.r + 1.35 || brook.shore(x, z) < 1.15)) {
      return 'water';
    }
    if (brook.onBridge(x, z)) return 'stone';
    if (rocks && rocks.topAt(x, z, y + 0.25) > terrainGridHeight(x, z) + 0.03) return 'stone';
    if (toPathNear(x, z) < 2.2 || x * x + z * z < 100 || Math.hypot(x - WORK.x, z - WORK.z) < 11.5 || Math.hypot(x - OLD.x, z - OLD.z) < OLD.r) return 'stone';
    if (active?.paved(x, z)) return 'stone';
    return 'grass';
  }

  // Lightweight pooled paw micro-puffs (stone dust, grass flecks, pond edge droplets).
  const pawPuffs = (() => {
    if (reducedMotion) return { step() {}, burst() {}, update() {} };
    const CAP = 24;
    const puffGeo = new T.IcosahedronGeometry(0.055, 1);
    const puffMat = K.toon({ color: '#ffffff', rim: 0.15, cloudShadow: 0.0 });
    const mesh = new T.InstancedMesh(puffGeo, puffMat, CAP);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    mesh.raycast = () => {};
    const zeroMat = new T.Matrix4().makeScale(0, 0, 0);
    const tmpColor = new T.Color();
    for (let i = 0; i < CAP; i++) {
      mesh.setMatrixAt(i, zeroMat);
      mesh.setColorAt(i, tmpColor.set('#ede2c9'));
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor.needsUpdate = true;
    scene.add(mesh);

    const slots = Array.from({ length: CAP }, () => ({
      life: 0, maxLife: 0.36, px: 0, py: 0, pz: 0, vx: 0, vy: 0, vz: 0,
      scale: 0.7, gravity: 0.8, drag: 3.5, rx: 0, ry: 0,
    }));
    const STONE_COLORS = ['#ede2c9', '#dfd4bc', '#f4ebd6'];
    const GRASS_COLORS = ['#8ec258', '#b4d468', '#e6edd0'];
    const WATER_COLORS = ['#d4f4ff', '#a8e6f2', '#eefbff'];
    const puffDummy = new T.Object3D();
    const puffRand = mulberry(809);
    let cursor = 0, stepAccum = 0, sideFlip = 1, anyActive = false;

    function spawnOne(x, y, z, vx, vy, vz, kind, scaleMul = 1) {
      const idx = cursor;
      cursor = (cursor + 1) % CAP;
      const s = slots[idx];
      s.px = x; s.py = y; s.pz = z;
      s.vx = vx; s.vy = vy; s.vz = vz;
      s.rx = puffRand() * 6.28; s.ry = puffRand() * 6.28;
      if (kind === 'water') {
        s.maxLife = 0.30 + puffRand() * 0.14;
        s.scale = (0.58 + puffRand() * 0.32) * scaleMul;
        s.gravity = 3.1; s.drag = 1.6;
        tmpColor.set(WATER_COLORS[(puffRand() * WATER_COLORS.length) | 0]);
      } else if (kind === 'grass') {
        s.maxLife = 0.34 + puffRand() * 0.14;
        s.scale = (0.52 + puffRand() * 0.34) * scaleMul;
        s.gravity = 2.4; s.drag = 2.2;
        tmpColor.set(GRASS_COLORS[(puffRand() * GRASS_COLORS.length) | 0]);
      } else {
        s.maxLife = 0.36 + puffRand() * 0.16;
        s.scale = (0.68 + puffRand() * 0.38) * scaleMul;
        s.gravity = 0.45; s.drag = 4.2;
        tmpColor.set(STONE_COLORS[(puffRand() * STONE_COLORS.length) | 0]);
      }
      s.life = s.maxLife;
      mesh.setColorAt(idx, tmpColor);
      mesh.instanceColor.needsUpdate = true;
      anyActive = true;
    }
    function step(x, y, z, heading, speed, travelled) {
      if (speed < 0.75 || travelled <= 0.0001) return;
      stepAccum += travelled;
      const stride = speed > 4.4 ? 0.52 : 0.72;
      if (stepAccum < stride) return;
      stepAccum = 0;
      sideFlip = -sideFlip;
      const fwdX = Math.sin(heading), fwdZ = -Math.cos(heading);
      const rightX = Math.cos(heading), rightZ = Math.sin(heading);
      const px = x - fwdX * 0.22 + rightX * (0.16 * sideFlip) + (puffRand() - 0.5) * 0.08;
      const pz = z - fwdZ * 0.22 + rightZ * (0.16 * sideFlip) + (puffRand() - 0.5) * 0.08;
      const py = y + 0.05;
      const kind = surfaceKind(px, pz, y);
      const kick = 0.35 + Math.min(0.65, speed * 0.11);
      const count = speed > 4.4 ? 2 : 1;
      for (let i = 0; i < count; i++) {
        spawnOne(
          px + (puffRand() - 0.5) * 0.07,
          py,
          pz + (puffRand() - 0.5) * 0.07,
          -fwdX * kick * (0.55 + puffRand() * 0.45) + (puffRand() - 0.5) * 0.35,
          (kind === 'water' ? 0.95 : kind === 'grass' ? 0.72 : 0.48) + puffRand() * 0.32,
          -fwdZ * kick * (0.55 + puffRand() * 0.45) + (puffRand() - 0.5) * 0.35,
          kind,
          speed > 4.4 ? 1.05 : 0.85,
        );
      }
    }
    function burst(x, y, z, count = 5) {
      const kind = surfaceKind(x, z, y);
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2 + puffRand() * 0.5;
        const r = 0.12 + puffRand() * 0.16;
        const spd = (kind === 'water' ? 0.85 : 0.58) + puffRand() * 0.4;
        spawnOne(
          x + Math.cos(a) * r,
          y + 0.06,
          z + Math.sin(a) * r,
          Math.cos(a) * spd,
          (kind === 'water' ? 1.15 : 0.72) + puffRand() * 0.38,
          Math.sin(a) * spd,
          kind,
          1.1,
        );
      }
    }
    function update(dt) {
      if (!anyActive || dt <= 0) return;
      let stillAlive = false;
      for (let i = 0; i < CAP; i++) {
        const s = slots[i];
        if (s.life <= 0) continue;
        s.life -= dt;
        if (s.life <= 0) {
          s.life = 0;
          mesh.setMatrixAt(i, zeroMat);
          continue;
        }
        stillAlive = true;
        const u = 1 - s.life / s.maxLife;
        const damp = Math.exp(-s.drag * dt);
        s.vx *= damp;
        s.vz *= damp;
        s.vy -= s.gravity * dt;
        s.px += s.vx * dt;
        s.py += s.vy * dt;
        s.pz += s.vz * dt;
        const env = smooth(0, 0.16, u) * (1 - u) * (1 - u);
        const sc = s.scale * env;
        puffDummy.position.set(s.px, s.py, s.pz);
        puffDummy.rotation.set(s.rx + u * 2.1, s.ry + u * 2.6, 0);
        puffDummy.scale.set(sc, sc * 0.85, sc);
        puffDummy.updateMatrix();
        mesh.setMatrixAt(i, puffDummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
      anyActive = stillAlive;
    }
    return { step, burst, update };
  })();

  // ---------- state ----------

  let greeting = false;
  // Negative while asleep, Infinity for direct visits and skipped entrances.
  let wakeTime = Infinity;
  let wasWatchingPond = false;
  let stepSoundAccum = 0;
  let routing = false;
  let excitedUntil = 0;
  let perkAt = -Infinity;
  const pet = {until: 0, x: 0, y: 0, turn: null, yaw: 0, lean: 0, pats: 0};
  let sniffCheckAt = -1;
  let activeSniff = null;
  let sniffWindowUntil = 0;
  let sniffCooldownUntil = 0;
  let grassWalkSince = 0;
  const sniffProps = [];
  for (let i = 0; i < flowerSpots.length; i += 5) {
    sniffProps.push({ x: flowerSpots[i].x, z: flowerSpots[i].z, kind: 'flower' });
  }
  for (const post of signboards) {
    const p = post.parent?.position;
    if (p) sniffProps.push({ x: p.x, z: p.z, kind: 'scent' });
  }
  if (rocks && Array.isArray(rocks.lobes)) {
    for (const lobe of rocks.lobes) {
      if (!lobe.isSlab) sniffProps.push({ x: lobe.cx, z: lobe.cz, kind: 'scent' });
    }
  }
  function findSniffInterest(dt) {
    if (reducedMotion || !player.grounded || player.climb || greeting || ballGazeYaw || player.speed <= 0.45 || player.speed >= 4.9) {
      activeSniff = null;
      grassWalkSince = 0;
      return null;
    }
    if (clock < sniffCheckAt) return activeSniff;
    sniffCheckAt = clock + 0.18;
    // Priority 1: nearest unfound biscuit within 4.8m ahead of Tsuki.
    let bestBiscuit = null, bestBDist = 4.8;
    for (let i = 0; i < FACTS.length; i++) {
      if (found.has(i)) continue;
      const f = FACTS[i];
      const dx = f.x - player.x, dz = f.z - player.z;
      const d = Math.hypot(dx, dz);
      if (d >= bestBDist || d < 0.25) continue;
      const rel = angle(player.heading - Math.atan2(dx, -dz));
      if (Math.abs(rel) < 1.35) {
        bestBDist = d;
        bestBiscuit = { yaw: clamp(rel, -0.62, 0.62), strength: 1.0, kind: 'biscuit' };
      }
    }
    if (bestBiscuit) {
      activeSniff = bestBiscuit;
      grassWalkSince = 0;
      if (bestBDist < 3.2 && !active) showThought('Smells like a treat!', 2.2, 'sniff-biscuit', 25);
      return activeSniff;
    }
    // Priority 2: flowers, rocks, and signposts on a natural curiosity cadence.
    if (clock < sniffWindowUntil || clock >= sniffCooldownUntil) {
      let bestProp = null, bestPDist = 3.1;
      for (let i = 0; i < sniffProps.length; i++) {
        const sp = sniffProps[i];
        const dx = sp.x - player.x, dz = sp.z - player.z;
        const d = Math.hypot(dx, dz);
        if (d >= bestPDist || d < 0.35) continue;
        const rel = angle(player.heading - Math.atan2(dx, -dz));
        if (Math.abs(rel) < 1.2) {
          bestPDist = d;
          bestProp = { yaw: clamp(rel, -0.62, 0.62), strength: 0.85, kind: sp.kind };
        }
      }
      if (bestProp) {
        if (clock >= sniffWindowUntil) {
          sniffWindowUntil = clock + 2.2;
          sniffCooldownUntil = clock + 6.0;
        }
        activeSniff = bestProp;
        grassWalkSince = 0;
        return activeSniff;
      }
    }
    // Priority 3: occasional spontaneous meadow grass sniff during leisurely walks.
    if (player.speed < 3.8 && surfaceKind(player.x, player.z, player.y) === 'grass') {
      if (!grassWalkSince) grassWalkSince = clock;
      if (clock < sniffWindowUntil && activeSniff?.kind === 'grass') return activeSniff;
      if (clock >= sniffCooldownUntil && clock - grassWalkSince >= 7.0) {
        sniffWindowUntil = clock + 1.8;
        sniffCooldownUntil = clock + 8.5;
        grassWalkSince = clock;
        activeSniff = { yaw: 0, strength: 0.72, kind: 'grass' };
        return activeSniff;
      }
    } else {
      grassWalkSince = 0;
    }
    activeSniff = null;
    return null;
  }
  const HEART = '♥\uFE0E'; // drawn as text, not as an emoji
  let thoughtUntil = 0;
  const thoughtCooldowns = new Map();
  const COURTYARD_THOUGHTS = {
    ownthread: 'I hope those clothes aren’t for me',
    'lantern-reader': 'What’s the gossip? *sniffs a lot*',
    'lantern-podcasts': 'Can you make one about snackies?',
    beanmap: 'Smells like espresso… breakfast?!',
    ebb: 'I’ll eat that for you, Dad!',
    crossboard: 'That knight switched sides!',
    tsukiland: 'I can see my house!',
    blog: 'Mark’s workshop notes!',
  };
  const startPose = { x: startSpot.x, z: startSpot.z, y: height(startSpot.x, startSpot.z), vx: 0, vz: 0, vy: 0, grounded: true, heading: entrance.heading + Math.PI - .31, step: 0, land: 0, speed: 0, idle: 0, quiet: 0, waited: 0, sit: 0, climb: null };
  const player = {...startPose};
  const cam = { yaw: entrance.heading, hold: 0, face: null, lift: 0, dist: 9, shop: 0, tall: 0, look: 1.5 };
  const keys = new Set();
  let mobileDprCap = 1.5;
  const state = {
    player, cam, camera, actor: null, marks, cameos, preview: marks.filter(m => m.hidden).map(m => m.id), facts: FACTS, found, active: null, target: null,
    solids, height, terrain, rocks, popUp, paths: PATHS,
    setMood, isMobile, showThought, interactExhibit: interactActiveExhibit, sound: Sound,
  };
  Object.defineProperty(state, 'mood', { get: () => moodState.target, enumerable: true });
  Object.defineProperty(state, 'mobileDprCap', { get: () => mobileDprCap, enumerable: true });
  Object.defineProperty(state, 'petted', { get: () => clock < pet.until, enumerable: true });
  Object.defineProperty(state, 'carryingBall', { get: () => carryingBall, enumerable: true });
  Object.defineProperty(state, 'squeaking', { get: () => ballSqueakTime > 0, enumerable: true });
  let target = null;
  let arrivalYaw = null;
  let focusOnArrive = null;
  let active = null;
  let findUntil = 0;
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
      route(false);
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
  const guide = $('#guide');
  const activities = {
    ownthread: 'Design your own clothes', blog: 'Stories from the workshop',
    beanmap: 'Find a café by its beans', tsukiland: 'Explore the miniature town',
    ebb: 'Track your weight trend', launchmas: 'A series of project launches', github: 'Read the town’s code',
    'lantern-reader': 'Set your own news rules', 'lantern-podcasts': 'Listen to a daily briefing',
    lanternos: 'A quieter Android home', lens: 'Stay on topic on YouTube',
    crossboard: 'Chess, checkers, shogi & xiangqi', commander: 'Lead a squad by voice',
    crash: 'See my AI-graded homework', bench: 'Test an AI’s judgment',
  };
  const atlas = $('#atlas');
  const atlasCamera = new T.OrthographicCamera(-98, 98, 43 + (-70 - northEdge) * .58, -34, 1, 350);
  atlasCamera.position.set(town.x, 119, 165);
  atlasCamera.lookAt(town.x, 0, -5);
  const dot = $('#pin');
  function fitPin() {
    // Only turn the pin inward when its rotated head would be clipped.
    dot.classList.toggle('from-top', dot.offsetTop < 30);
  }
  function pin(x,z,y) {
    const point = new T.Vector3(x,y,z).project(atlasCamera);
    dot.hidden = Math.abs(point.x) > 1 || Math.abs(point.y) > 1;
    dot.style.left = 'clamp(15px, ' + (1 + point.x) * 50 + '%, 100% - 15px)';
    dot.style.top = (1 - point.y) * 50 + '%';
    fitPin();
  }
  function locate() { pin(player.x, player.z, player.y); }
  // Print a single bird’s-eye view from the real town. Reuse it as a map
  // in the guide, projecting each doorstep with that same camera.
  function drawAtlas() {
    if (!atlas.width) {
      atlas.width = isMobile ? 904 : 1808;
      atlas.height = Math.round((atlasCamera.top - atlasCamera.bottom) * atlas.width / (atlasCamera.right - atlasCamera.left));
      const target = new T.WebGLRenderTarget(atlas.width, atlas.height);
      const pixels = new Uint8Array(atlas.width * atlas.height * 4);
      const far = scene.fog.far;
      bridge.reveal(player, player);
      // The map is drawn once, so show the finished town even while it is folded. The next frame
      // puts everything back.
      popUp.spread();
      openShops(Infinity);
      showGround(1);
      for (const {node} of crowns) node.visible = true;
      setAllTownPropsVisible(true);
      window.TsukiGarden.cullFoliage(0, 0, Infinity);
      scene.fog.far = 850;
      hero.visible = false;
      for (const mark of marks) mark.group.visible = true;
      K.sightTarget.set(0,0,0);
      renderer.setRenderTarget(target);
      renderer.render(scene, atlasCamera);
      renderer.readRenderTargetPixels(target, 0, 0, atlas.width, atlas.height, pixels);
      renderer.setRenderTarget(null);
      target.dispose();
      scene.fog.far = far;
      hero.visible = true;
      cullTownProps(player.x, player.z);
      const ink = atlas.getContext('2d');
      ink.putImageData(new ImageData(new Uint8ClampedArray(pixels.buffer), atlas.width, atlas.height), 0, 0);
      // Hang the junction paintings over the same projected footprints
      // used by pointer picking. Keep them upright when the atlas flips.
      for (const m of marks) {
        const stop = new T.Vector3(m.x + 3 * m.nx, m.group.position.y + 2, m.z + 3 * m.nz).project(atlasCamera);
        const stamp = m.picture;
        stamp.setAttribute('aria-hidden','true');
        stamp.className = 'map-stop';
        stamp.style.left = (1 + stop.x) * 50 + '%';
        stamp.style.top = (1 - stop.y) * 50 + '%';
        map.insertBefore(stamp, $('#pin'));
        mapStops.set(m.id, stop);
      }
      mapStops.set('mill-bridge', new T.Vector3(-41,0,31).project(atlasCamera));
    }
  }
  // The diagram is a pointer shortcut to the same destinations as the
  // keyboard links. Project actual footprints, including the front yards.
  const map = guide.querySelector('.map');
  const mapStops = new Map();
  function mapLink(event) {
    const bounds = map.getBoundingClientRect();
    const u = (event.clientX - bounds.left) / bounds.width;
    const v = (event.clientY - bounds.top) / bounds.height;
    let best = 1, choice = null;
    for (const link of guide.querySelectorAll('[data-stop]')) {
      const point = mapStops.get(link.dataset.stop);
      const distance = Math.hypot((u - (point.x + 1) / 2) * 18, (v - (1 - point.y) / 2) * 7.2);
      if (distance < best) { best = distance; choice = link; }
    }
    return choice;
  }
  function highlightStop(link) {
    guide.querySelector('.on-map')?.classList.remove('on-map');
    link?.classList.add('on-map');
    map.style.cursor = link ? 'pointer' : '';
    map.title = link?.querySelector('strong')?.textContent || link?.textContent || '';
  }
  map.addEventListener('pointermove', event => highlightStop(mapLink(event)));
  map.addEventListener('pointerleave', () => highlightStop(null));
  map.addEventListener('click', event => mapLink(event)?.click());
  const showMill = () => pin(-38,25.5,1);
  $('#mill').addEventListener('mouseenter', showMill);
  $('#mill').addEventListener('focus', showMill);
  $('#mill').addEventListener('mouseleave', locate);
  $('#mill').addEventListener('blur', locate);
  $('#mill').addEventListener('click', event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    guide.close();
    if (location.hash === '#mill-bridge') route(false);
  });
  $('#guide-open').addEventListener('click', () => {
    keys.clear();
    endPress();
    const pages = $('#districts');
    pages.replaceChildren();
    highlightStop(null);
    drawAtlas();
    for (const {zone} of [districts[0], districts[2], districts[1]]) {
      const zoneMarks = marks.filter(item => item.zone === zone);
      if (!zoneMarks.length) continue;
      const page = el('section', {}, [el('h3', {}, [ZONE_NAMES[zone], ' ', el('small', {text: ZONE_SUBS[zone]})])]);
      for (const mark of zoneMarks) {
        const stamp = window.Paintings.painting(mark);
        stamp.setAttribute('aria-hidden', 'true');
        const caption = el('span', {}, [el('strong', {text: mark.name}),
          el('small', {text: mark.town?.activity || activities[mark.id] || mark.area})]);
        const link = el('a', {href: '#' + mark.id, 'data-stop':mark.id}, [stamp, caption]);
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
    locate();
  });

  // Speech follows the game clock so browsing the guide costs no reading time.
  const speechTime = () => clock * 1000;
  const dialogueHoldMs = 2200;
  let typing = null, holdUntil = Infinity;
  let helping = false; // Mark is explaining how to get around
  const find = $('#find');
  const announcement = $('#town-announcement');
  function leaveGate() {
    greeting = false;
    tourCta.hidden = true;
    if (wakeTime < 0) wakeTime = Infinity;
    popTown();
    if (moodState.target === 'morning' && (wakeTime === Infinity || reducedMotion)) setMood('morning');
  }
  function wakeTown() {
    wakeTime = 0;
    popTown();
    tourCta.hidden = true;
    hideTalk();
    hideThought();
    mouse = null;
    walkFeedback.clear();
    announcement.textContent = 'Tsuki barks! Birds scatter and the shops wake up.';
    const first = approachYard;
    if (first) {
      goTo(first, false);
      if (target) {
        target.tour = true;
        // Follow the paving through the arch instead of cutting the corner.
        if (first.id === 'ownthread') {
          target.path = [{x:entrance.x,z:entrance.z}, {x:9.8,z:13.6}, {x:first.sx,z:first.sz}];
        }
      }
    }
    if (reducedMotion) leaveGate();
    else if (moodState.target === 'morning') setMood('morning');
  }
  function updateWake(dt) {
    if (wakeTime < 0 || wakeTime === Infinity) return;
    const last = wakeTime;
    wakeTime += dt;
    if (last < .72 && wakeTime >= .72) {
      Sound?.barkIfReady(true);
      if ((greeting || target?.tour) && !active) {
        if (!reducedMotion) showThought('Someone’s up!', 1.15);
        announcement.textContent = 'A dog barks back from down the hill.';
      }
    }
    if (greeting && wakeTime >= 1.45) leaveGate();
  }
  function showThought(text, duration = 2.6, key = null, cooldown = 0) {
    if (!thoughtEl || !text) return false;
    if (key && cooldown > 0) {
      const nextAllowed = thoughtCooldowns.get(key) ?? -Infinity;
      if (clock < nextAllowed) return false;
      thoughtCooldowns.set(key, clock + cooldown);
    }
    if (thoughtText) thoughtText.textContent = text;
    else thoughtEl.textContent = text;
    thoughtEl.classList.toggle('is-heart', text === HEART);
    thoughtUntil = clock + duration;
    thoughtEl.hidden = false;
    if (cssW > 1 && cssH > 1) updateThought();
    return true;
  }
  function hideThought() {
    thoughtUntil = 0;
    if (thoughtEl) thoughtEl.hidden = true;
  }
  const GREETING = [
    'Morning! I’m Mark.',
    'I built this town for my projects.',
    'Tsuki is here to guide you and look for snackies!',
  ];
  // Without a project, Mark is greeting the visitor or explaining how to get around.
  function showTalk(mark, words = GREETING) {
    const mouth = el('span', {class: 'mark-mouth'});
    const badge = el('div', {class: 'speaker mark-portrait', 'aria-hidden': 'true'}, [mouth]);
    const line = el('span', {class: 'spoken'});
    const cues = mark ? [mark.blurb] : words;
    const text = cues.join(' ');
    const copy = el('div', {class: 'speech-copy'});
    if (mark) {
      copy.append(el('p', {class: 'speech-area', text: speakerName + ' · ' + mark.area + ' · ' + STATUS[mark.status] + (mark.hidden ? ' · Preview' : '')}),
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
    if (!mark && talk.classList.contains('welcome')) {
      // He goes on in the same card, so the Bark button keeps its focus.
      talk.querySelector('.speaker').replaceWith(badge);
      talk.querySelector('.speech-copy').replaceWith(copy);
    } else {
      talk.replaceChildren(el('article', {class: 'speech'}, [badge, copy]));
    }
    if (!mark && atSunrise()) {
      if (tourCta.parentNode !== talk.firstChild) talk.firstChild.append(tourCta);
      tourCta.hidden = false;
    }
    endHelp();
    talk.classList.remove('talk-leaving');
    talk.classList.toggle('welcome', !mark);
    talk.setAttribute('aria-label', mark ? 'Project dialogue' : words === GREETING ? 'Welcome from Mark' : 'Help from Mark');
    talk.scrollTop = 0;
    talk.hidden = false;
    panelTopDirty = true;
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
    endHelp();
    talk.hidden = true;
    panelTopDirty = true;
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
      if (greeting || (active && !talk.classList.contains('welcome'))) return;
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
    Sound?.speechPip(word, typing.start);
    panelTopDirty = true;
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
  function showFind(title, text) {
    find.replaceChildren(el('small', {class: 'find-speaker', text: speakerName}), el('strong', {text: title}), el('span', {text}));
    find.hidden = false;
    findUntil = clock + 7;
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
    const posts = SITE.posts.length ? SITE.posts : previewPosts;
    if (mark.id === 'blog') links.unshift(...posts.slice(0, 3).map((post) => ({ label: post.title, url: post.url })));
    if (mark.exhibit.destinations) {
      for (const id of mark.exhibit.destinations) {
        const stop = marks.find(other => other.id === id);
        if (stop) links.push({label: 'Visit ' + stop.name, url: '#' + id});
      }
    }
    if (links.length) bodyEl.append(el('p', { class: 'talk-links' }, links.map((l) => linkTo(l.label, l.url, 'btn'))));
    else if (!mark.items)
      bodyEl.append(el('p', { class: 'talk-note', text: 'No public link yet.' }));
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
    // Arriving somewhere doesn't cut off an explanation. Jumping there does.
    if (helping && !routing) requested = false;
    if (mark === active) {
      if (mark && requested && talk.classList.contains('welcome')) showTalk(mark);
      return;
    }
    const welcoming = talk.classList.contains('welcome');
    if (active) {
      active.button.classList.remove('is-near');
      if (reducedMotion) active.exhibit.tick(-1, 0);
    }
    perkAt = -Infinity;
    active = mark;
    state.active = mark;
    if (mark) {
      // Barking at the gate walks Tsuki to her first stop on her own.
      window.TownVisit?.reached(mark.id, routing ? 'jump' : target?.tour ? 'bark' : 'walk');
      mark.button.classList.add('is-near');
      if (!mark.seen) {
        mark.seen = true;
        progress.textContent = foundSoFar();
      }
      for (const m of marks) if (m === mark || m.next === mark) signWayOut(m);
      // The exhibit moves on its own, without taking over the walk.
      mark.enteredAt = clock;
      if (reducedMotion) mark.exhibit.tick(6, clock);
      // Walking through a courtyard doesn't cut off Mark's introduction.
      if (requested || !welcoming) showTalk(mark);
      if (!welcoming || requested) {
        Sound?.arrive(mark.id);
        if (!routing) {
          excitedUntil = Math.max(excitedUntil, clock + 2.4);
          const arrivalThought = mark.town?.thought || COURTYARD_THOUGHTS[mark.id];
          if (arrivalThought) showThought(arrivalThought, 2.8, 'arrive-' + mark.id, 12);
        }
      }
    } else {
      actor?.notice('', player.x, player.z);
      if (welcoming) return;
      // She's walking on. Finish Mark's line at once and clear the view.
      if (typing) {
        typing.line.textContent = typing.cues.at(-1);
        typing = null;
      }
      holdUntil = speechTime() + dialogueHoldMs;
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
    Sound?.bone(found.size, FACTS.length);
    excitedUntil = Math.max(excitedUntil, clock + 3.0);
    showThought(found.size === FACTS.length ? 'All 8 biscuits!!' : 'Biscuit!!', 2.8);
    showFind('Bone ' + found.size + '/' + FACTS.length + (found.size === FACTS.length ? ' · Every bone found!' : ' · Look what you two dug up'), FACTS[index].fact);
  }

  // ---------- getting about ----------

  window.buildHighlands(scene, fastHeight, edge, EDGE,
    (x,z) => toPath(x,z) < 2.5 || Math.abs(townEdge(x,z) - 1) < .04);
  const MAX_WALK_STEP = 0.14;
  const MAX_CLIMB_STEP = 0.72;
  const MAX_DROP_STEP = 0.14;
  const MAX_CLIMB_DOWN = 0.62;
  // Fit a 4-paw support plane in Tsuki's heading frame so stepping half-on /
  // half-off a stone boundary curb or uneven slope lifts her hind or front paws
  // cleanly onto the stone without clipping her paws or seated rump.
  function stanceAt(x, z, heading, refY = Infinity) {
    const hC = supportHeight(x, z, refY);
    const fwdX = Math.sin(heading), fwdZ = -Math.cos(heading);
    const rightX = Math.cos(heading), rightZ = Math.sin(heading);
    function paw(along, across) {
      const h = supportHeight(x + fwdX * along + rightX * across, z + fwdZ * along + rightZ * across, refY);
      return Math.abs(h - hC) <= 0.45 ? h : hC;
    }
    const hFL = paw(0.30, -0.19), hFR = paw(0.30, 0.19);
    const hHL = paw(-0.33, -0.19), hHR = paw(-0.33, 0.19);
    const hRump = paw(-0.33, 0);
    const avgY = (hFL + hFR + hHL + hHR) * 0.25;
    const pitchSlope = ((hFL + hFR) - (hHL + hHR)) * 0.5 / 0.63;
    const rollSlope = ((hFL + hHL) - (hFR + hHR)) * 0.5 / 0.38;
    const pFL = avgY + pitchSlope * 0.30 + rollSlope * 0.19;
    const pFR = avgY + pitchSlope * 0.30 - rollSlope * 0.19;
    const pHL = avgY - pitchSlope * 0.33 + rollSlope * 0.19;
    const pHR = avgY - pitchSlope * 0.33 - rollSlope * 0.19;
    const pRump = avgY - pitchSlope * 0.33;
    const extraLift = Math.max(
      0,
      hFL - pFL,
      hFR - pFR,
      hHL - pHL,
      hHR - pHR,
      hRump - pRump,
      hC - (avgY + 0.14),
    );
    return { y: avgY + Math.min(extraLift, 0.14), hC, pitchSlope, rollSlope };
  }
  let lastPos = { x: player.x, z: player.z };
  let justTeleported = true;
  const walkingPath = window.TsukiPaths(town, townEdge, solids, { height: fastHeight, maxClimb: 0.70, maxDrop: 1.60 });
  function setTarget(x, z, face, guided = false) {
    wantsToNoseBall = false;
    cam.face = null;
    const path = walkingPath(player, {x, z});
    target = path.length ? { x, z, path, face, guided, stuck: 0 } : null;
  }
  function goTo(mark, focusLinks) {
    setTarget(mark.sx, mark.sz, mark.yaw, true);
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
    rocks.collide(player, player.y, player.grounded ? MAX_CLIMB_STEP : 0.18);
    const {x,z} = player;
    const e = townEdge(x,z);
    if (e > 1) {
      // Project along the fence normal. Pushing radially toward the plaza
      // made a straight walk into the south rail slide metres sideways.
      const dx = (townEdge(x + .01,z) - townEdge(x - .01,z)) / .02;
      const dz = (townEdge(x,z + .01) - townEdge(x,z - .01)) / .02;
      const penetration = (e - 1) / (dx*dx + dz*dz);
      player.x -= dx * penetration;
      player.z -= dz * penetration;
      // Round off any remainder at the junction with a diagonal fence.
      const scale = Math.max(1, townEdge(player.x, player.z));
      player.x = town.x + (player.x - town.x) / scale;
      player.z = town.z + (player.z - town.z) / scale;
    }
  }

  // ---------- Tsuki's voice ----------

  // Short synthesized sounds, made only after the visitor presses something.
  let barkTime = 0;
  let audio = null;
  function playBark() {
    if (Sound) { Sound.bark(); return; }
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
  }
  function interactActiveExhibit(targetMark = active) {
    return showExhibitReaction(targetMark, targetMark?.exhibit?.interact?.(clock));
  }
  function showExhibitReaction(targetMark, res) {
    if (res) {
      if (reducedMotion && typeof targetMark.exhibit.tick === 'function') targetMark.exhibit.tick(6, clock);
      if (res.sound !== false) Sound?.exhibit(res.sound || targetMark.id, res.step ?? 0);
      perkAt = res.perkEars ? clock : -Infinity;
      if (res.perkEars) {
        hideThought();
      } else {
        excitedUntil = Math.max(excitedUntil, clock + 2.4);
        if (res.thought) showThought(res.thought, 2.8);
      }
      announcement.textContent = targetMark.name + ': ' + (res.label || res.thought || 'Exhibit updated');
    }
    return res;
  }
  function hasMoveInput() {
    return keys.has('ArrowLeft') || keys.has('a') || keys.has('ArrowRight') || keys.has('d') ||
      keys.has('ArrowUp') || keys.has('w') || keys.has('ArrowDown') || keys.has('s');
  }
  function canRest() {
    return !target && !greeting && !carryingBall && !hasMoveInput() &&
      player.grounded && !player.climb && player.speed < .45 && barkTime <= 0;
  }
  function isOnLaundry() {
    return canRest() && cameos.laundry?.contains(player.x, player.z);
  }
  function isNapping() {
    return isOnLaundry() || player.quiet >= 30;
  }
  // ---------- petting ----------

  function canPet() {
    return Boolean(actor) && !player.climb && !hasMoveInput();
  }
  // The P key has no hand to lean into, so she leans neither way.
  function petTsuki({x, y} = {}) {
    // A click on her in mid-air does nothing. It must not send her walking either.
    if (!canPet() || !player.grounded) return;
    barkTime = 0;
    target = arrivalYaw = focusOnArrive = null;
    const napping = isNapping();   // asleep, she only gets the heart
    if (!napping) {
      const pats = clock < pet.until ? pet.pats + 1 : 1, view = cam.face ?? cam.yaw;
      // She is blissful for 4 s, then asks for more.
      Object.assign(pet, {until: clock + 7.5, x, y, view, turn: null, yaw: 0, pats});
      pet.lean = x === undefined ? 0 : clamp((x / cssW * 2 - 1 - v.copy(hero.position).project(camera).x) * camera.aspect * 5, -1, 1);
      player.quiet = 0;
      // Turn no further than a three-quarter view of her face, so the next pat needs no turn at all.
      const visitor = view + Math.PI, off = angle(player.heading - visitor);
      pet.yaw = clamp(off, -.45, .45);
      if (Math.abs(off) > .5) pet.turn = visitor + pet.yaw;
      // The right spot sets her near hind leg going.
      if (pet.pats >= 7 && actor.triggerScratch(pet.yaw < 0 ? -1 : 1)) pet.pats = 0;
    }
    walkFeedback.clear();
    showThought(HEART, 2.4);
    for (const pop of thoughtEl.getAnimations()) pop.play();
    const scratch = () => { Sound?.unlock(); Sound?.scratch(); };
    // Starting the sound holds the page up for a moment, so show the heart first.
    if (Sound?.isRunning()) scratch();
    else setTimeout(scratch, 60);
    announcement.textContent = `You pet Tsuki. ${napping ? 'She sleeps on' : 'She leans into your hand'}.`;
  }
  function turnToVisitor(dt) {
    if (pet.turn === null) return;
    actor.plantForDirection(pet.turn, player, dt, true);
    if (reducedMotion) player.heading = pet.turn;
    if (Math.abs(angle(pet.turn - player.heading)) < .001) pet.turn = null;
  }
  function showCameoThought(cue) {
    if (!cue || !cue.thought) return false;
    if (cue.onlyIfIdle && clock < thoughtUntil) return false;
    const shown = showThought(cue.thought, 2.6, cue.key || null, cue.cooldown || 0);
    if (shown) cue.ack?.();
    return shown;
  }
  function updateCameos(dt) {
    const dusk = ATMO.uDusk.value;
    showCameoThought(cameos.sushi?.update(clock, dt, player, dusk, reducedMotion));
    showCameoThought(cameos.helper?.update(clock, dt, player, dusk, reducedMotion));
    showCameoThought(cameos.zorco?.update(clock, dt, player, dusk, reducedMotion));
    showCameoThought(cameos.laundry?.update(clock, dt, player, isOnLaundry(), reducedMotion));
    showCameoThought(cameos.pelican?.update(clock, dt, player));
  }
  function reactCameosOnBark(handledByExhibit) {
    const cues = [
      cameos.sushi?.onBark(clock, player),
      cameos.helper?.onBark(clock, player),
      cameos.zorco?.onBark(clock, player, handledByExhibit),
      cameos.pelican?.onBark(clock, player),
    ];
    for (const cue of cues) {
      if (!cue) continue;
      if (!handledByExhibit) {
        if (cue.thought) showThought(cue.thought, 2.8);
        if (cue.announcement) announcement.textContent = cue.announcement;
      }
      if (cue.sound) Sound?.cameo?.(cue.sound);
      return cue;
    }
    return null;
  }
  function bark() {
    if (barkTime > 0.12) return;
    barkTime = 0.34;
    const reaction = active?.exhibit?.interact?.(clock);
    if (reaction?.perkEars) {
      showExhibitReaction(active, reaction);
      return;
    }
    excitedUntil = Math.max(excitedUntil, clock + 2.4);
    if (carryingBall) {
      ballSqueakTime = 0.34;
      scatterDucks();
      Sound?.squeak();
      if (reaction) showExhibitReaction(active, reaction);
      else {
        const lines = ['Squeak!!', 'Squeak squeak!!', 'My squeaky ball!'];
        showThought(lines[squeakCount++ % lines.length], 2.2);
        announcement.textContent = 'Tsuki squeaks her tennis ball!';
      }
      return;
    }
    actor?.bark();
    if (!target?.ballChase && Math.hypot(player.x - ball.position.x, player.z - ball.position.z) < 2.75) tossBall();
    scatterDucks();
    showExhibitReaction(active, reaction);
    playBark();
    reactCameosOnBark(Boolean(reaction));
    if (greeting && wakeTime < 0 && !target) wakeTown();
  }
  for (const button of document.querySelectorAll('[data-bark]')) {
    button.addEventListener('click', (event) => {
      bark();
      if (event.detail) button.blur();
    });
  }

  // ---------- a little help ----------

  // Nobody gets instructions by default. A visitor who goes quiet before working out how to
  // walk hears them once, from Mark at the gate and from Tsuki in town. The ? button and the
  // H key bring Mark back at any time.
  let steered = false; // the visitor has sent Tsuki somewhere, or jumped there
  let puzzled = false; // a tap that does nothing is a surer sign than waiting
  let explained = false;
  let tip = 0;
  const helpButton = $('#help-open');
  const atSunrise = () => greeting && wakeTime < 0;
  const touch = window.matchMedia('(hover: none) and (pointer: coarse)');
  const TIPS = [
    {learned: () => steered,
      tap: 'Tap the ground! I’ll race you there!', click: 'Click the ground! I’ll race you there!'},
    {learned: () => marks.filter(mark => mark.seen).length > 1,
      tap: 'Drag to look around! I smell projects!', click: 'Right-drag to look! I smell projects!'},
  ];
  // The ground and her thoughts are both hidden from screen readers.
  const SPOKEN_TIP = 'Each project is a button. Choose one and Tsuki walks there.';
  function seemLost() {
    puzzled = true;
    tip = 0;
  }
  function endHelp() {
    if (helping) walkFeedback.suggest(null);
    helping = false;
  }
  function explain() {
    if (atSunrise()) {
      explained = true;
      showTalk(null, ['Press Bark! and Tsuki will lead you to a project.',
        `Or ${touch.matches ? 'tap' : 'click'} the ground, and she’ll trot to that spot.`]);
    } else {
      tip = TIPS.length;
      showTalk(null, touch.matches
        ? ['Tap the ground and Tsuki will trot to that spot.', 'Drag to look for my projects. Each shop is one!']
        : ['Click the ground or use the arrow keys to walk Tsuki.', 'Right-drag to look for my projects. Each shop is one!']);
    }
    helping = true;
    announcement.textContent += ' ' + SPOKEN_TIP;
    walkFeedback.suggest(tapSpot());
  }
  function toggleHelp() {
    if (!helping || atSunrise()) explain();
    else if (active) showTalk(active);
    else hideTalk();
  }
  helpButton.addEventListener('click', event => {
    toggleHelp();
    if (event.detail) helpButton.blur();
  });
  // Open ground beside Tsuki, in plain view, where a tap really does send her.
  function tapSpot() {
    const fx = Math.sin(cam.yaw), fz = -Math.cos(cam.yaw), size = canvas.getBoundingClientRect();
    for (const [ahead, across] of [[1.2, -1.5], [1.2, 1.5], [1.2, -1.2], [1.2, 1.2], [3.6, -1.3], [3.6, 1.3]]) {
      const spot = {x: player.x + fx * ahead - fz * across, z: player.z + fz * ahead + fx * across};
      if (walkingPath(player, spot).length !== 1) continue;
      v.set(spot.x, height(spot.x, spot.z), spot.z).project(camera);
      if (Math.abs(v.x) > .65) continue;
      const x = size.left + (v.x + 1) / 2 * size.width, y = size.top + (1 - v.y) / 2 * size.height;
      if (document.elementFromPoint(x, y) !== canvas || aimsAtTsuki({x, y})) continue;
      aimRay(x, y);
      if (aimsAtBall() || pickActiveExhibit()) continue;
      const {point} = pickStreet(null);
      if (point && Math.hypot(point.x - spot.x, point.z - spot.z) < .3) return point;
    }
    return null;
  }
  function updateTips(dt) {
    if (target || player.speed > .45) {
      walkFeedback.suggest(null);
      puzzled = false;
    }
    while (TIPS[tip]?.learned()) tip++;
    if (atSunrise() ? explained : !TIPS[tip]) {
      puzzled = false;
      return;
    }
    const speaking = !talk.hidden && speechTime() < holdUntil;
    // Let the view settle, so the ring stays where it first shows.
    const quiet = !press && cam.face === null && clock >= pet.until && (atSunrise() ? !target && !speaking
      : canRest() && !helping && clock >= thoughtUntil && (puzzled || !speaking));
    player.waited = quiet ? player.waited + dt : 0;
    // Someone who already walks may only be taking in the view.
    if (player.waited < (puzzled ? .3 : steered ? 9 : 4)) return;
    player.waited = 0;
    puzzled = false;
    if (atSunrise()) {
      explain();
      return;
    }
    showThought(TIPS[tip++][touch.matches ? 'tap' : 'click'], 5);
    announcement.textContent = SPOKEN_TIP;
    if (!steered) walkFeedback.suggest(tapSpot());
  }

  function update(dt) {
    updateWake(dt);
    updateBall(dt);
    // Detect direct teleports (e.g. from routes or tests) so Tsuki snaps cleanly without a fake drop.
    if (Math.hypot(player.x - lastPos.x, player.z - lastPos.z) > 1.5) {
      player.climb = null;
      player.grounded = true;
      player.vy = 0;
      player.y = stanceAt(player.x, player.z, player.heading).y;
      justTeleported = true;
    }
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
    if (byHand || target || !player.grounded) arrivalYaw = null;
    // Steering, a jump, a bark, somewhere to go or a warm bed ends the petting at once.
    if (byHand || target || !player.grounded || player.climb || barkTime > 0 || isNapping()) pet.until = 0;
    const petted = clock < pet.until;
    if (byHand) {
      cam.face = null;
      target = null;
      focusOnArrive = null;
      const focused = document.activeElement;
      if (focused && focused.classList.contains('mark')) focused.blur();
      ax = fx * iz - fz * ix;
      az = fz * iz + fx * ix;
    } else if (target && !(target.tour && greeting)) {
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
        const tdx = throwToX - throwFromX, tdz = throwTo - throwFrom;
        const tLen = Math.hypot(tdx, tdz) || 1;
        const ahead = ((ball.position.x - player.x) * tdx + (ball.position.z - player.z) * tdz) / tLen - .75;
        pursuitSpeed = Math.min(pursuitSpeed, Math.max(0, ahead) / Math.max(dt, .001));
      }
      if (target.ballChase && throwTime < 1 && (!pursuitSpeed || atGoal)) {
        player.vx = player.vz = 0;
        const watch = Math.atan2(ball.position.x - player.x, player.z - ball.position.z);
        player.heading += angle(watch - player.heading) * (reducedMotion ? 1 : 1 - Math.exp(-8 * dt));
      } else if (atGoal) {
        if (target.face !== undefined) {
          if (target.guided && !reducedMotion) arrivalYaw = target.face;
          else player.heading = target.face;
          if (!cam.hold) cam.face = target.face;
        }
        if (target.ballChase || target.ballApproach) {
          player.heading = Math.atan2(ball.position.x - player.x, player.z - ball.position.z);
          pickupBall();
        }
        target = null;
        player.vx = 0;
        player.vz = 0;
      } else {
        ax = dx / dist;
        az = dz / dist;
      }
    }
    if (byHand || (target && !target.tour)) steered = true;
    if (!moved && (ax || az)) {
      moved = true;
      stage.classList.add('has-moved');
      window.TownVisit?.moved();
    }

    if (player.climb) {
      const c = player.climb;
      c.t = Math.min(1, c.t + dt / c.duration);
      const u = smooth(0, 1, c.t);
      const prevX = player.x, prevZ = player.z;
      player.x = T.MathUtils.lerp(c.fromX, c.toX, u);
      player.z = T.MathUtils.lerp(c.fromZ, c.toZ, u);
      if (c.up) {
        const rise = Math.max(0, c.toY - c.fromY);
        const liftArc = reducedMotion ? 0 : Math.sin(Math.PI * c.t) * (0.10 + 0.14 * Math.min(1, rise / 0.6));
        player.y = T.MathUtils.lerp(c.fromY, c.toY, smooth(0, 0.82, c.t)) + liftArc;
      } else {
        const dropArc = reducedMotion ? 0 : Math.sin(Math.PI * c.t) * 0.06;
        player.y = T.MathUtils.lerp(c.fromY, c.toY, c.t * c.t) + dropArc;
      }
      const hDist = Math.hypot(player.x - prevX, player.z - prevZ);
      player.speed = Math.max(1.6, hDist / Math.max(dt, 0.001));
      player.step += hDist;
      player.heading += angle(c.yaw - player.heading) * (reducedMotion ? 1 : 1 - Math.exp(-16 * dt));
      player.idle = 0;
      player.sit = 0;
      player.floorY = supportHeight(player.x, player.z, player.y + 0.25);
      if (c.t >= 1) {
        player.y = stanceAt(player.x, player.z, player.heading, c.toY + 0.24).y;
        player.floorY = player.y;
        const wasDown = !c.up;
        const yaw = c.yaw;
        player.climb = null;
        player.land = 0.14;
        if (wasDown) {
          window.TsukiGarden.trampleBurst(player.x, player.y, player.z, Math.sin(yaw), -Math.cos(yaw), 1.18, 0.84);
          pawPuffs.burst(player.x, player.y, player.z, 5);
          Sound?.land(surfaceKind(player.x, player.z, player.y));
        }
        if (ax || az || target) {
          player.vx = Math.sin(yaw) * 1.6;
          player.vz = -Math.cos(yaw) * 1.6;
        } else {
          player.vx = player.vz = 0;
        }
      }
      state.target = target;
    } else {
      let top = target?.ballChase ? pursuitSpeed : (target?.ballApproach || target?.gallop || keys.has('Shift')) ? SPRINT_SPEED : keys.has('c') ? 1.25 : SPEED;
      if (target && !target.ballChase && !target.ballApproach && !keys.has('Shift') && !keys.has('c')) {
        const d = Math.hypot(target.x - player.x, target.z - player.z);
        if (target.gallop) {
          // Double-click ground gallop: brisk launch straight into full zoomie run, easing near arrival.
          const pace = 2.0 + (SPRINT_SPEED - 2.0) * smooth(.2, 1.05, d);
          top = Math.min(pace, Math.max(2.6, player.speed) + 30 * dt);
        } else {
          // Guided routes run long stretches; single ground clicks accelerate smoothly into a trot.
          const pace = target.guided
            ? 1.25 + (SPEED - 1.25)*smooth(.25,2,d) + (SPRINT_SPEED - SPEED)*smooth(5,15,d)
            : 1.35 + (SPEED - 1.35)*smooth(.25,1.45,d);
          top = Math.min(pace, Math.max(.8, player.speed) + (target.guided ? 18 : 15)*dt);
        }
      }
      if (petted) turnToVisitor(dt);
      if (petted || ((ax || az) && actor?.plantForDirection(Math.atan2(ax, -az), player, dt))) {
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
      const drag = Math.exp(-(ax || az ? 2 : 11) * dt);
      player.vx *= drag;
      player.vz *= drag;
      const speed = Math.hypot(player.vx, player.vz);
      if (speed > top) {
        player.vx *= top / speed;
        player.vz *= top / speed;
      }
      const before = { x: player.x, z: player.z };
      const curY = player.y;
      player.x += player.vx * dt;
      player.z += player.vz * dt;
      collide();
      const travelled = Math.hypot(player.x - before.x, player.z - before.z);
      player.speed = travelled / Math.max(dt, 0.001);
      player.step += travelled;
      if (player.grounded && !justTeleported) {
        pawPuffs.step(player.x, player.y, player.z, player.heading, player.speed, travelled);
        if (player.speed > 0.75 && travelled > 0.0001) {
          stepSoundAccum += travelled;
          const stride = player.speed > 4.4 ? 0.52 : 0.72;
          if (stepSoundAccum >= stride) {
            stepSoundAccum = 0;
            Sound?.step(surfaceKind(player.x, player.z, player.y), player.speed);
          }
        }
      }
      if (target && (ax || az)) {
        target.stuck = travelled < 0.004 ? target.stuck + dt : 0;
        if (target.stuck > 0.5) { target = null; focusOnArrive = null; }
      }
      state.target = target;
      if (arrivalYaw !== null) {
        const turn = angle(arrivalYaw - player.heading);
        player.heading += turn * (1 - Math.exp(-10.5 * dt));
        if (Math.abs(turn) < .01) arrivalYaw = null;
      } else if (player.speed > 0.6) {
        const want = Math.atan2(player.vx, -player.vz);
        player.heading += angle(want - player.heading) * (1 - Math.exp(-10.5 * dt));
      }
      player.idle = player.speed > 0.3 || !player.grounded ? 0 : player.idle + dt;
      if (petted) player.idle = Math.max(player.idle, 3.1); // She stays sitting when it wears off.
      player.sit += ((player.idle > 1.6 ? 1 : 0) - player.sit) * (1 - Math.exp(-8 * dt));

      // Check for climbable rock ledges or stone boundary curbs ahead of Tsuki's forepaws.
      const beforeRockY = rocks.topAt(before.x, before.z, curY + MAX_WALK_STEP);
      const wasOnRock = beforeRockY > -Infinity;
      const curBaseY = supportHeight(before.x, before.z, curY + MAX_WALK_STEP);
      let startedClimb = false;
      if (player.grounded && travelled > 0.001 && !justTeleported) {
        const dirX = (player.x - before.x) / travelled;
        const dirZ = (player.z - before.z) / travelled;
        const probeX = player.x + dirX * 0.32;
        const probeZ = player.z + dirZ * 0.32;
        const hereRockY = rocks.topAt(player.x, player.z, curBaseY + MAX_CLIMB_STEP);
        const aheadRockY = rocks.topAt(probeX, probeZ, curBaseY + MAX_CLIMB_STEP);
        const climbRockY = Math.max(hereRockY, aheadRockY);
        const rise = climbRockY - curBaseY;
        if (climbRockY > -Infinity && rise > MAX_WALK_STEP && rise <= MAX_CLIMB_STEP) {
          const tryLanding = (requireCentered) => {
            for (const dist of [0.72, 0.68, 0.64, 0.60, 0.56, 0.52, 0.48, 0.44, 0.36, 0.28, 0.20, 0.14]) {
              const tx = before.x + dirX * dist;
              const tz = before.z + dirZ * dist;
              if (townEdge(tx, tz) >= 0.995) continue;
              if (solids.some(s => Math.hypot(tx - s.x, tz - s.z) < s.r + 0.4)) continue;
              const topFull = rocks.topAt(tx, tz);
              if (topFull > curBaseY + MAX_CLIMB_STEP) continue;
              const ty = rocks.topAt(tx, tz, curBaseY + MAX_CLIMB_STEP);
              if (ty <= -Infinity || ty - curBaseY <= MAX_WALK_STEP) continue;
              if (requireCentered) {
                const px = -dirZ, pz = dirX;
                let allOn = true;
                for (const [al, ac] of [[0.36, -0.19], [0.36, 0.19], [-0.34, -0.19], [-0.34, 0.19]]) {
                  const pTop = rocks.topAt(tx + dirX * al + px * ac, tz + dirZ * al + pz * ac, curBaseY + MAX_CLIMB_STEP);
                  if (Math.abs(pTop - ty) > 0.10) { allOn = false; break; }
                }
                if (!allOn) continue;
              }
              const climbRise = Math.max(0.14, ty - curY);
              const duration = reducedMotion ? 0.05 : clamp(0.20 + climbRise * 0.22, 0.22, 0.34);
              player.climb = {
                fromX: before.x, fromY: curY, fromZ: before.z,
                toX: tx, toY: ty, toZ: tz,
                t: 0, duration, up: true, yaw: Math.atan2(dirX, -dirZ),
              };
              player.x = before.x;
              player.z = before.z;
              player.y = curY;
              startedClimb = true;
              return true;
            }
            return false;
          };
          if (!tryLanding(true)) tryLanding(false);
        }
      }

      if (!startedClimb) {
        const centerFloor = supportHeight(player.x, player.z, player.grounded ? curY + MAX_WALK_STEP : player.y + 0.18);
        const stanceRefY = player.grounded ? Math.max(curY, centerFloor) + 0.24 : player.y + 0.18;
        const st = stanceAt(player.x, player.z, player.heading, stanceRefY);
        const floor = st.y;
        player.floorY = floor;
        if (player.grounded) {
          const drop = wasOnRock && travelled > 0.001 ? curBaseY - centerFloor : curY - floor;
          if (drop <= MAX_DROP_STEP || justTeleported || !wasOnRock) {
            player.y = (justTeleported || reducedMotion || dt === 0)
              ? floor
              : player.y + (floor - player.y) * (1 - Math.exp(-26 * dt));
          } else if (drop <= MAX_CLIMB_DOWN) {
            const moveLen = Math.hypot(player.vx, player.vz);
            const dx = moveLen > 0.1 ? player.vx / moveLen : Math.sin(player.heading);
            const dz = moveLen > 0.1 ? player.vz / moveLen : -Math.cos(player.heading);
            const candX = player.x + dx * 0.36;
            const candZ = player.z + dz * 0.36;
            const clearDest = townEdge(candX, candZ) < 0.995
              && !solids.some(s => Math.hypot(candX - s.x, candZ - s.z) < s.r + 0.42);
            const destX = clearDest ? candX : player.x;
            const destZ = clearDest ? candZ : player.z;
            const destY = supportHeight(destX, destZ, curBaseY);
            if (curBaseY - destY > MAX_DROP_STEP) {
              const duration = reducedMotion ? 0.05 : clamp(0.18 + drop * 0.18, 0.20, 0.28);
              player.climb = {
                fromX: before.x, fromY: curY, fromZ: before.z,
                toX: destX, toY: destY, toZ: destZ,
                t: 0, duration, up: false, yaw: Math.atan2(dx, -dz),
              };
              player.x = before.x;
              player.z = before.z;
              player.y = curY;
            } else {
              player.y = player.y + (floor - player.y) * (1 - Math.exp(-26 * dt));
            }
          } else {
            // High rock ledge drop: launch smoothly into a jump/fall arc.
            player.grounded = false;
            player.vy = 1.1;
            player.y = curY;
          }
        } else {
          player.vy -= 26 * dt;
          player.y += player.vy * dt;
          if (player.y <= floor) {
            player.y = floor;
            player.vy = 0;
            player.grounded = true;
            player.land = 0.18;
            pawPuffs.burst(player.x, player.y, player.z, 5);
            Sound?.land(surfaceKind(player.x, player.z, player.y));
          }
        }
      }
    }
    player.land = Math.max(0, player.land - dt);
    window.TsukiGarden.trample(player, dt, reducedMotion);
    lastPos.x = player.x;
    lastPos.z = player.z;
    const teleportedThisFrame = justTeleported;
    justTeleported = false;
    player._teleported = teleportedThisFrame;

    // Pass through other yards without opening their project cards on a guided walk.
    const visiting = m => !target?.guided || m.id === target.landmarkId;
    const nearest = active && visiting(active) && plots.contains(active, player.x, player.z, .18) ? active :
      marks.find(m => visiting(m) && plots.contains(m, player.x, player.z)) || null;
    setActive(nearest, !!nearest && target?.landmarkId === nearest.id);
    if (petted) ballGazeYaw = 0;
    else noticeBall(byHand);
    player.quiet = canRest() ? player.quiet + dt : 0;
    barkTime = Math.max(0, barkTime - dt);
    ballSqueakTime = Math.max(0, ballSqueakTime - dt);
    if (nearest && focusOnArrive === nearest.id && !target) {
      focusOnArrive = null;
      focusProjectLink();
    }
    FACTS.forEach((fact, index) => {
      if (!found.has(index) && Math.hypot(fact.x - player.x, fact.z - player.z) < 1.3) collect(index);
    });
    if (findUntil && clock > findUntil) {
      findUntil = 0;
      find.hidden = true;
    }
    updateSpeech();
    updateTips(dt);

    // Drift toward the walk direction unless the player is looking around.
    cam.hold = Math.max(0, cam.hold - dt);
    const walking = player.speed > 0.6;
    if (cam.face !== null && !cam.hold) {
      const diff = angle(cam.face - cam.yaw);
      cam.yaw += diff * (reducedMotion ? 1 : 1 - Math.exp(-4 * dt));
      if (Math.abs(diff) < .01 || reducedMotion) cam.face = null;
    } else if (walking && !cam.hold) {
      const diff = angle(player.heading - cam.yaw);
      // Backing up by hand must not spin the controls around. A selected
      // project can be behind us, though, so follow the route all the way.
      if (target?.guided || Math.abs(diff) < 2.4) cam.yaw += diff * (byHand ? 0.5 : 1.6) * dt;
    }
    // At the rail, Tsuki turns back to the pictured shop. Never rotate the
    // camera or take a step for the visitor, even if they keep pressing up.
    const outward = !target && !active && townEdge(player.x + 5*fx, player.z + 5*fz) > 1;
    compass.classList.toggle('homeward', outward);
    if (outward && suggested && !petted && !reducedMotion && !byHand && !press && player.grounded &&
        ((player.idle > .8 && player.idle < 2.8) || actor?.current === 'turn')) {
      const bearing = Math.atan2(suggested.x - player.x, player.z - suggested.z);
      if (!actor?.plantForDirection(bearing, player, dt)) {
        player.heading += angle(bearing - player.heading) * (1 - Math.exp(-6*dt));
      }
    }
    const nextWhere = Math.hypot(player.x + 38, player.z - 25.5) < 11 ? 'Mill Bridge' : ZONE_NAMES[zoneOf(player)];
    if (nextWhere !== lastHudWhere) {
      lastHudWhere = nextWhere;
      hudWhere.textContent = nextWhere;
    }
  }

  // ---------- drawing ----------

  const v = new T.Vector3();
  const up = new T.Vector3(0,1,0), normal = new T.Vector3(0,1,0), targetNormal = new T.Vector3(0,1,0);
  const slope = new T.Quaternion(), climbPitchQ = new T.Quaternion(), pitchAxis = new T.Vector3();
  function floorTilt(st, heading, dt) {
    // Tilt Tsuki to match the 4-paw support plane computed by stanceAt.
    const fwdX = Math.sin(heading), fwdZ = -Math.cos(heading);
    const rightX = Math.cos(heading), rightZ = Math.sin(heading);
    targetNormal.set(-fwdX * st.pitchSlope + rightX * st.rollSlope, 1, -fwdZ * st.pitchSlope + rightZ * st.rollSlope).normalize();
    const snap = dt === 0 || reducedMotion || player._teleported;
    if (snap) normal.copy(targetNormal);
    else normal.lerp(targetNormal, 1 - Math.exp(-18 * dt)).normalize();
    slope.setFromUnitVectors(up, normal);
  }
  // Courtyard paving is drawn a little above the ground she stands on.
  const shadeLift = (x, z) => marks.some(m => m.paved(x, z)) ? .057 : .012;
  function pose(dt) {
    hero.position.set(player.x, player.y, player.z);
    const st = stanceAt(player.x, player.z, player.heading, player.y + 0.35);
    const lift = Math.max(0, player.y - st.y);
    floorTilt(st, player.heading, dt);
    contactShadow.position.set(player.x, Math.max(st.hC, st.y) + shadeLift(player.x, player.z), player.z);
    contactShadow.rotation.set(-Math.PI / 2, 0, player.heading);
    contactShadow.quaternion.premultiply(slope);
    contactShadow.scale.setScalar(1 + lift * 0.12);
    contactShadow.material.opacity = 1 / (1 + lift * 0.85);
    let gazeYaw = ballGazeYaw;
    const petted = clock < pet.until;
    const watchingPond = !petted && !target && !active && player.idle > .55 && player.grounded && atPond();
    if (watchingPond && !wasWatchingPond) {
      showThought('Quack! Hello ducks!', 2.6, 'pond', 12);
    }
    wasWatchingPond = watchingPond;
    if (watchingPond) {
      const duckling = ducks[1].position;
      const bearing = Math.atan2(POND.x + duckling.x - player.x, player.z - POND.z - duckling.z);
      if (player.idle < 1.6) player.heading += angle(bearing - player.heading) * (reducedMotion ? 1 : 1 - Math.exp(-5 * dt));
      gazeYaw = clamp(angle(player.heading - bearing), -.95, .95);
    }
    // Once the visitor looks past the arch, lift the camera out of the
    // flower beds and show the walking view. Keep Mark's greeting open.
    if (greeting && (moved || !player.grounded || active ||
        (wakeTime < 0 && !talk.classList.contains('welcome')) ||
        Math.abs(angle(cam.yaw - entrance.heading)) >= .45)) leaveGate();
    const butterfly = greet(reducedMotion ? 2.3 : clock - arrival);
    // Level out in the air, then meet the landing slope paws first.
    if (!player.grounded) slope.setFromUnitVectors(up, normal.clone().lerp(up, smooth(0, .8, lift)).normalize());
    if (player.climb && !reducedMotion) {
      const c = player.climb;
      const arc = Math.sin(Math.PI * c.t);
      const pitch = c.up
        ? clamp(Math.atan2(c.toY - c.fromY, 0.52), 0.15, 0.62) * arc
        : -clamp(Math.atan2(c.fromY - c.toY, 0.62), 0.12, 0.50) * arc;
      // Rotate around Tsuki's local right axis in world space (positive pitch raises nose).
      pitchAxis.set(Math.cos(player.heading), 0, Math.sin(player.heading));
      climbPitchQ.setFromAxisAngle(pitchAxis, pitch);
      slope.premultiply(climbPitchQ);
    }
    const sniff = findSniffInterest(dt);
    const squeakPulse = ballSqueakTime > 0 ? Math.sin(Math.PI * Math.sqrt(1 - ballSqueakTime / 0.34)) : 0;
    const elapsed = clock - perkAt;
    const earPerk = reducedMotion ? Number(elapsed < 2.8)
      : smooth(0, .22, elapsed) * (1 - smooth(2.35, 2.8, elapsed));
    if (actor) actor.pose(player, dt, {
      earPerk,
      gazeYaw: greeting && !petted ? -.31 : gazeYaw, greeting: greeting && !petted, butterfly, normal, climb: player.climb,
      listening: greeting ? smooth(.68, .94, wakeTime) * (1 - smooth(1.15, 1.45, wakeTime)) : 0,
      watching: watchingPond || Math.abs(ballGazeYaw) > 0.05,
      curious: !!(active && !greeting),
      excited: excitedUntil > clock,
      sniff,
      napping: isNapping(),
      petting: petted ? {...pet, left: pet.until - clock} : null,
      carryingBall,
      squeak: reducedMotion ? 0 : squeakPulse,
      onSniff: () => Sound?.sniff(),
      onScratch: () => Sound?.scratch(),
    });
    // Roll into the dip in the laundry without moving the player's navigation point.
    const laundry = cameos.laundry;
    if (laundry?.contains(player.x, player.z) && actor) {
      const mix = actor.behavior.napping;
      const {x, z} = laundry.worldPos;
      hero.position.x += (x - player.x) * mix;
      hero.position.z += (z - player.z) * mix;
      hero.position.y += .14 * mix;
      contactShadow.position.x = hero.position.x;
      contactShadow.position.z = hero.position.z;
    }
    hero.rotation.set(0, Math.PI - player.heading, 0);
    hero.quaternion.premultiply(slope);
    hero.updateMatrixWorld(true);
    syncCarriedBall(dt);
    if (actor) {
      for (const {joint, pad} of paws) {
        joint.getWorldPosition(pad.position);
        const ground = supportHeight(pad.position.x, pad.position.z, player.y + 0.35);
        pad.material.opacity = 1 - smooth(.06, .22, pad.position.y - ground);
        pad.position.y = ground + shadeLift(pad.position.x, pad.position.z);
        pad.quaternion.copy(contactShadow.quaternion);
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
    const barkPose = earPerk ? 0 : Math.max(barkTime, .34 - (clock - spottedAt));
    const woof = barkPose > 0 ? Math.sin(Math.PI * Math.sqrt(1 - barkPose / .34)) : 0;
    head.rotation.x = 0.3 * sit + Math.sin(stride * 2) * 0.05 * pace + (sit > 0.5 ? Math.sin(t * 9) * 0.03 : 0) - woof * (reducedMotion ? 0.06 : 0.38);
    head.scale.setScalar(1 + woof * 0.06);
    head.rotation.z = active && sit > 0.5 ? Math.sin(t * 0.8) * 0.3 : 0;
    head.rotation.y = watchingPond || ballGazeYaw ? gazeYaw : sit > 0.5 && !active ? Math.sin(t * 0.5) * 0.4 : 0;
    ears.forEach((ear, i) => { ear.rotation.x = -0.25 * pace + Math.sin(stride * 2 + i) * 0.12 * pace + (air ? 0.4 : 0) + (Math.sin(t * 0.7 + i * 2) > 0.96 ? 0.3 : 0) - woof * 0.3 + earPerk * .28; });
    tail.position.x = Math.sin(t * 16) * 0.035 * (sit > 0.5 || pace > 0.2 ? 1 : 0.3);
    tongue.visible = sit > 0.5 || pace > 0.7 || woof > 0.2;
    tongue.position.y = -0.2 + (reducedMotion ? 0 : Math.sin(t * 9) * 0.015);
  }
  const sightline = new T.Vector3();
  const toCrown = new T.Vector3();
  // Cut away only the crowns between the lens and Tsuki, as in a third-person
  // game. This keeps looking around usable underneath the big foreground trees.
  function revealPlayer() {
    K.sightTarget.set(hero.position.x, player.y + .8, hero.position.z).applyMatrix4(camera.matrixWorldInverse);
    sightline.set(hero.position.x, player.y + 0.9, hero.position.z).sub(camera.position);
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
    // From the front of a yard, step back and crouch to take in the whole shop. Stand up
    // again to look elsewhere, so Tsuki doesn't hide the ground ahead of her.
    const before = active ? (hero.position.x - active.x) * active.nx + (hero.position.z - active.z) * active.nz : 0;
    const facing = active ? 1 - smooth(.6, 1.3, Math.abs(angle(cam.yaw - active.yaw))) : 0;
    cam.shop += (smooth(5, 9, before) * facing - cam.shop) * (reducedMotion || dt === 0 ? 1 : 1 - Math.exp(-3 * dt));
    if (active) cam.tall = active.tall;
    const back = portrait ? 8.4 : 7.6;
    let dist = T.MathUtils.lerp(T.MathUtils.lerp(portrait ? 6.8 : 5.4, back, cam.shop), portrait ? 3.9 : 3.38, portraitMix);
    const settle = greeting && !reducedMotion ? (1 - smooth(0, 0.85, clock - arrival)) ** 2 : 0;
    dist += 0.42 * settle;
    if (clock < pet.until && !greeting && !reducedMotion) dist *= .75;
    for (const s of solids) {
      if (!s.tall) continue;
      const along = -((s.x - hero.position.x) * fx + (s.z - hero.position.z) * fz);
      const across = Math.abs((s.x - hero.position.x) * fz - (s.z - hero.position.z) * fx);
      if (along > 0 && across < s.r + 0.8) dist = Math.min(dist, Math.max(3.2, along - s.r - 0.6));
    }
    cam.dist += (dist - cam.dist) * ease;
    dist = cam.dist;
    const focus = active?.exhibit.focus;
    const attention = active && !cam.hold && player.speed < .65 && Math.abs(angle(cam.yaw - active.yaw)) < .85;
    const lookHeight = attention ? Math.min(2.0, focus?.y ?? 1.6) : 1.04 - .34 * (1 - smooth(3.2, 5.4, dist)) * (1 - portraitMix);
    cam.look += (lookHeight - cam.look) * ease;
    const bridgeLift = .19 * (1 - smooth(5, 11, Math.hypot(hero.position.x + 38, hero.position.z - 25.5)));
    const pitch = bridgeLift + T.MathUtils.lerp(.2, .1, cam.shop) + (5.4 - Math.min(5.4, dist)) * .045;
    // Widen the view from the crest, keeping the lens under the bunting.
    // Settle back to dog height at the shops.
    const along = (hero.position.x - entrance.x) * entSin - (hero.position.z - entrance.z) * entCos;
    const overlook = !reducedMotion && !cam.hold && Math.abs(angle(cam.yaw - entrance.heading)) < .7
      ? smooth(-5, 1, along) * (1 - smooth(7, 14, along)) *
        (1 - smooth(3, 7, Math.abs(hero.position.x * entCos + (hero.position.z - entrance.z) * entSin))) : 0;
    cam.rise = T.MathUtils.lerp(cam.rise || 0, overlook, ease);
    const ty = player.y + 1.2 + .55 * cam.rise;
    let cx = hero.position.x - fx * dist * Math.cos(pitch);
    let cz = hero.position.z - fz * dist * Math.cos(pitch);
    const e = edge(cx, cz);
    if (e > 1.25) {
      cx = EDGE.x + ((cx - EDGE.x) * 1.25) / e;
      cz = EDGE.z + ((cz - EDGE.z) * 1.25) / e;
    }
    const cy = Math.max(ty + dist * Math.sin(pitch) * (1 - portraitMix) - .18 * portraitMix, height(cx, cz) + 1.2 - .2 * portraitMix);
    camera.position.set(cx, cy, cz);
    // Give the action a little room beside Tsuki; a manual camera orbit takes precedence.
    const side = focus && attention
      ? clamp((active.x + active.nz * focus.x + active.nx * focus.z - hero.position.x) * -fz
        + (active.z - active.nx * focus.x + active.nz * focus.z - hero.position.z) * fx, -3, 3) * (portrait ? .32 * (1 - cam.shop) : .32) : 0;
    cam.offset = (cam.offset || 0) + (side - (cam.offset || 0)) * ease;
    const ahead = 2 + 3.2 * cam.rise;
    camera.lookAt(hero.position.x + fx * ahead - fz * cam.offset, player.y + cam.look + .92 * portraitMix, hero.position.z + fz * ahead + fx * cam.offset);
    // Widen the lens as a dialogue fills the screen. Leave more space around the
    // entrance gate than a courtyard exhibit, and keep Tsuki's paws above the text.
    const dialogOpen = !talk.hidden;
    const panelTop = dialogOpen ? measurePanelTop() : 0;
    const baseField = (portrait ? 62 : 50) + (portrait ? 22 : 14) * cam.rise;
    const extraRoom = talk.classList.contains('welcome') ? .04 : .25;
    const room = dialogOpen ? clamp(panelTop / cssH + extraRoom, portrait ? .72 : .58, 1) : 1;
    const halfField = Math.tan(baseField * Math.PI / 360) / room;
    // Fit a shop across a phone, and all four captains close to the board.
    const wide = .34 / camera.aspect;
    const walkingField = 2 * Math.atan(active?.id === 'crossboard' ? Math.max(halfField, wide) : halfField) * 180 / Math.PI;
    // Fit the gate above her ears even when a short landscape viewport
    // gives the dialogue half the stage. Width constrains the sign on phones.
    const greetingRoom = dialogOpen ? Math.min(1, panelTop / cssH + .04) : .91;
    const greetingField = 2 * Math.atan(Math.max(.548 / greetingRoom, .313 / camera.aspect)) * 180 / Math.PI;
    // Fit the shop between the buttons and the text, from Tsuki's paws to its roof, and beside its exhibit.
    const eye = 1.2 + .1 * back, space = Math.max(1, (dialogOpen ? panelTop - 28 : cssH * .88) - (portrait ? 100 : 56));
    const shopRise = eye / back + (cam.tall - eye) / (back + 12.7);
    const shopField = Math.min(76, 2 * Math.atan(Math.max(shopRise * cssH / 2 / space, wide)) * 180 / Math.PI);
    const field = T.MathUtils.lerp(T.MathUtils.lerp(walkingField, shopField, cam.shop), greetingField, portraitMix);
    if (Math.abs(field - camera.fov) > .01) {
      camera.fov += (field - camera.fov) * ease;
      camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld();
    v.set(hero.position.x, player.y, hero.position.z).project(camera);
    const footY = (.5 - v.y*.5)*cssH + (camera.view?.enabled ? camera.view.offsetY : 0);
    const pawRoom = T.MathUtils.lerp(28, Math.min(28, cssH * .034) + cssH * .042, portraitMix);
    const want = dialogOpen ? Math.max(0, footY - panelTop + pawRoom) : Math.max(0, footY - cssH * .90) * portraitMix;
    cam.lift += (want - cam.lift) * ease;
    camera.setViewOffset(cssW, cssH, 0, cam.lift, cssW, cssH);
    camera.updateMatrixWorld();
    revealPlayer();
    bridge.reveal(camera.position, player);
  }
  function updateThought() {
    if (!thoughtEl) return;
    if (!thoughtUntil || clock >= thoughtUntil || guide.open) {
      if (!thoughtEl.hidden) thoughtEl.hidden = true;
      if (clock >= thoughtUntil) thoughtUntil = 0;
      return;
    }
    v.copy(hero.position);
    v.y += 1.46 - .5 * (actor?.behavior.napping || 0);
    v.project(camera);
    if (v.z > 1 || v.z < -1) {
      if (!thoughtEl.hidden) thoughtEl.hidden = true;
      return;
    }
    if (thoughtEl.hidden) thoughtEl.hidden = false;
    const sxRaw = (v.x * 0.5 + 0.5) * cssW;
    const syRaw = (-v.y * 0.5 + 0.5) * cssH;
    const halfW = Math.min(120, (thoughtEl.offsetWidth || 160) * 0.5);
    const minX = Math.min(cssW * 0.5, halfW + 12);
    const maxX = Math.max(cssW * 0.5, cssW - halfW - 12);
    const sx = clamp(sxRaw, minX, maxX);
    const bubbleH = thoughtEl.offsetHeight || 32;
    const maxY = !talk.hidden ? Math.max(74, measurePanelTop() - 10) : cssH - 24;
    const minY = Math.min(maxY, Math.max(74, (hudEl ? hudEl.offsetHeight : 0) + bubbleH + 18));
    const sy = clamp(syRaw, minY, maxY);
    thoughtEl.style.left = sx + 'px';
    thoughtEl.style.top = sy + 'px';
  }
  // Give an explorer a way back even with every shop behind the camera.
  // The needle shows the bearing of the building, and the link takes the
  // same shortcut to its doorstep as the project guide.
  const compass = $('#compass');
  const needle = compass.querySelector('g');
  const destinationName = compass.querySelector('span');
  const picture = compass.querySelector('canvas').getContext('2d');
  compass.addEventListener('click', visitStop);
  const progress = compass.querySelector('small');
  const foundSoFar = () => {
    const seen = marks.filter(m => m.seen).length;
    return seen === marks.length ? 'All ' + seen + ' projects found!' : seen + ' of ' + marks.length + ' projects found';
  };
  progress.textContent = foundSoFar();
  // The sign out of each yard names the nearest shop she hasn't reached yet.
  function signWayOut(mark) {
    const far = m => Math.hypot(m.sx - mark.sx, m.sz - mark.sz);
    const [next] = marks.filter(m => m !== mark && !m.seen).sort((a, b) => far(a) - far(b));
    mark.next = next;
    if (!next) { mark.pointOn('You found them all!', null); return; }
    const dx = next.sx - mark.sx, dz = next.sz - mark.sz;
    const bearing = Math.atan2(dz * mark.nx - dx * mark.nz, dx * mark.nx + dz * mark.nz);
    mark.pointOn(next.name, Math.abs(bearing) < .7 ? 0 : Math.sign(bearing));
  }
  marks.forEach(signWayOut);
  let suggested, reading;
  function pointToProject() {
    const card = talk.classList.contains('welcome') ? null : active;
    // Choose afresh when a card opens or closes, even if the compass has focus.
    if (reading !== card) suggested = null;
    reading = card;
    compass.hidden = reading && !reading.next || (!find.hidden && cssH <= 640) || greeting;
    if (compass.hidden) {
      suggested = null;
      return;
    }
    if (!suggested || !compass.matches(':active, :focus-visible')) {
      const stop = target?.landmarkId || active?.id;
      // With a card open, point the same way as the sign out of the yard.
      let best = Infinity, choice = reading && stop === reading.id ? reading.next : marks.find(m => m.id === stop);
      if (!choice) for (const mark of marks) {
        const dx = mark.x - player.x, dz = mark.z - player.z;
        // Favor nearby roofs in the direction of travel, and shops she hasn't
        // reached yet over those she has. Keep the current suggestion through
        // small changes of heading near a fork.
        const facing = Math.cos(Math.atan2(dx, -dz) - cam.yaw);
        const score = Math.hypot(dx, dz) - 16 * facing - (suggested === mark ? 3 : 0) + (mark.seen ? 200 : 0);
        if (score < best) { best = score; choice = mark; }
      }
      if (suggested !== choice) {
        suggested = choice;
        compass.href = '#' + choice.id;
        destinationName.textContent = 'Visit ' + choice.name;
        picture.drawImage(choice.picture, 0, 0);
      }
    }
    const bearing = Math.atan2(suggested.x - player.x, player.z - suggested.z);
    const needleRad = bearing - cam.yaw;
    if (!Number.isFinite(lastNeedleRad) || Math.abs(needleRad - lastNeedleRad) > 1e-5) {
      lastNeedleRad = needleRad;
      needle.style.transform = 'rotate(' + needleRad + 'rad)';
    }
  }
  let lastNeedleRad = NaN;
  const lastBtnView = new Float32Array(16);
  const lastBtnProj = new Float32Array(16);
  let lastBtnCssW = -1, lastBtnCssH = -1, lastBtnFogFar = -1, btnProjDirty = true;
  function placeButtons() {
    pointToProject();
    const mwi = camera.matrixWorldInverse.elements;
    const pm = camera.projectionMatrix.elements;
    let changed = btnProjDirty || cssW !== lastBtnCssW || cssH !== lastBtnCssH || scene.fog.far !== lastBtnFogFar;
    if (!changed) {
      for (let i = 0; i < 16; i++) {
        if (Math.abs(mwi[i] - lastBtnView[i]) > 1e-5 || Math.abs(pm[i] - lastBtnProj[i]) > 1e-5) {
          changed = true;
          break;
        }
      }
    }
    if (!changed) return;
    btnProjDirty = false;
    lastBtnCssW = cssW;
    lastBtnCssH = cssH;
    lastBtnFogFar = scene.fog.far;
    lastBtnView.set(mwi);
    lastBtnProj.set(pm);
    const halfCot = cssH / (2 * Math.tan((camera.fov * Math.PI) / 360));
    for (const mark of marks) {
      const style = mark.button.style;
      v.set(mark.x, mark.group.position.y + mark.tall / 2, mark.z);
      const centre = v.clone();
      v.applyMatrix4(camera.matrixWorldInverse);
      if (v.z > -1 || v.z < -scene.fog.far) {
        if (!mark._offscreen) {
          style.left = '-9999px';
          mark._offscreen = true;
        }
        continue;
      }
      mark._offscreen = false;
      // The foreground roof must receive the click when projected buttons
      // overlap. The world overlay has its own stacking context below the HUD.
      style.zIndex = String(Math.round((scene.fog.far + v.z) * 100));
      const span = halfCot / -v.z;
      centre.project(camera);
      const h = mark.tall * span;
      style.left = (centre.x * 0.5 + 0.5) * cssW + 'px';
      style.top = (-centre.y * 0.5 + 0.5) * cssH - h / 2 + 'px';
      style.width = 5.6 * span + 'px';
      style.height = h + 'px';
    }
  }
  let frames = 0;
  const tsukiPos = new T.Vector3();
  function lightAt(x, z) {
    const texel = 38 / shadowPixels;
    const shadowX = Math.round(x / texel) * texel, shadowZ = Math.round(z / texel) * texel;
    const groundY = fastHeight(shadowX, shadowZ);
    sun.position.set(shadowX + sunOffset.x, groundY + sunOffset.y, shadowZ + sunOffset.z);
    sun.target.position.set(shadowX, groundY, shadowZ);
  }
  const foliageCullDist = isMobile ? 48 : 112;
  const treeCullLim2 = (isMobile ? 94 : 175) ** 2;
  const lampCullLim2 = (isMobile ? 80 : 155) ** 2;
  let lastPropCullX = NaN, lastPropCullZ = NaN;
  function setAllTownPropsVisible(visible) {
    for (let i = 0; i < treeNodes.length; i++) treeNodes[i].node.visible = visible;
    for (let i = 0; i < lampNodes.length; i++) lampNodes[i].node.visible = visible;
    lastPropCullX = NaN;
  }
  function cullTownProps(px, pz) {
    // Pieces that are still popping up need their distance checked every frame.
    if (popUp.share === 1 && Number.isFinite(lastPropCullX)) {
      const mx = px - lastPropCullX, mz = pz - lastPropCullZ;
      if (mx * mx + mz * mz < 4) return;
    }
    lastPropCullX = px;
    lastPropCullZ = pz;
    for (let i = 0; i < treeNodes.length; i++) {
      const t = treeNodes[i];
      const dx = t.x - px, dz = t.z - pz;
      t.node.visible = (dx * dx + dz * dz) <= treeCullLim2;
    }
    for (let i = 0; i < lampNodes.length; i++) {
      const l = lampNodes[i];
      const dx = l.x - px, dz = l.z - pz;
      l.node.visible = (dx * dx + dz * dz) <= lampCullLim2;
    }
  }
  // Shutters, the mill and the baker all follow the clock from her first bark.
  function openShops(elapsed) {
    for (const mark of marks) mark.exhibit.wake?.(elapsed);
    wakeMill?.(elapsed);
    wakeBakery(elapsed);
  }
  // The shade under the walls and the chimney smoke are single meshes for the whole town.
  function showGround(share) {
    shade.material.opacity = smooth(.25, .6, share);
    if (smoke) smoke.visible = share > .6;
  }
  function draw(dt) {
    K.playerPos.set(player.x, player.y, player.z);
    cullTownProps(player.x, player.z);
    window.TsukiGarden.cullFoliage(player.x, player.z, foliageCullDist);
    updateMood(dt);
    walkFeedback.update(dt);
    pawPuffs.update(dt);
    // Reduced motion skips visual transitions but still hears the answering dog.
    const wakePose = reducedMotion && wakeTime >= 0 ? Infinity : wakeTime;
    openShops(wakePose);
    const markCullPad = isMobile ? 8 : 17;
    for (const mark of marks) {
      const distance = Math.hypot(mark.x - player.x, mark.z - player.z);
      mark.group.visible = distance < scene.fog.far + markCullPad;
      if (!reducedMotion && distance < 72) {
        const elapsed = mark === active ? Math.min(6, clock - mark.enteredAt) : -1;
        mark.exhibit.tick(elapsed, clock);
      }
    }
    lightAt(player.x, player.z);
    if (!reducedMotion || !frames) for (const tick of ticks) tick(clock, dt);
    const animTime = reducedMotion ? 0 : clock;
    tsukiPos.set(player.x, player.y, player.z);
    if (meadowStalks && typeof meadowStalks.update === 'function') meadowStalks.update(animTime, tsukiPos);
    if (fireflies && typeof fireflies.update === 'function') fireflies.update(clock, ATMO.uDusk.value, reducedMotion);
    if (window.Town && typeof window.Town.update === 'function') window.Town.update(animTime, dt);
    wakeWildlife(wakePose);
    popUp.update(dt);
    showGround(popUp.share);
    updateCameos(dt);
    swimDucks(dt);
    pose(dt);
    // Keep controls off the skyline until the shops open. Steering cancels
    // the guided walk immediately and brings back the normal controls.
    for (const mark of marks) mark.button.classList.toggle('folded', !mark.group.visible);
    stage.classList.toggle('at-gate', greeting || (!!target?.tour && wakePose < 5.5));
    frameCamera(dt);
    updateThought();
    placeButtons();
    updateWalkHover();
    frames++;
    renderer.render(scene, camera);
  }
  function applyDrawingBufferSize() {
    // Cap the drawing buffer on dense/large displays; all input stays in CSS pixels.
    displayDensity = window.devicePixelRatio;
    const density = isMobile
      ? Math.min(displayDensity || 1, mobileDprCap, Math.sqrt(2600000 / (cssW * cssH)))
      : Math.min(displayDensity || 1, 2, Math.sqrt(4200000 / (cssW * cssH)));
    starPixelRatio.value = density;
    renderer.setDrawingBufferSize(cssW, cssH, density);
  }
  function resize() {
    if (guide.open) fitPin();
    const size = stage.getBoundingClientRect();
    if (!size.width || !size.height) return;
    cssW = size.width;
    cssH = size.height;
    panelTopDirty = true;
    btnProjDirty = true;
    applyDrawingBufferSize();
    camera.aspect = cssW / cssH;
    camera.fov = camera.aspect < 1 ? 62 : 50;
    camera.updateProjectionMatrix();
    draw(0);
  }
  let perfFrames = 0, perfTimeSum = 0, perfFastFrames = 0, perfCooldown = 0;
  function frame(now) {
    // The first frame's timestamp can precede the performance.now() taken in begin().
    const rawMs = now - last;
    const dt = clamp(rawMs / 1000 || 0, 0, 0.05);
    last = now;
    if (guide.open) {
      frameId = requestAnimationFrame(frame);
      return;
    }
    if (isMobile && !reducedMotion && frames > 60) {
      if (perfCooldown > 0) perfCooldown -= dt;
      if (!moodState.active && !greeting && rawMs > 0) {
        perfTimeSum += clamp(rawMs, 4, 100);
        perfFrames++;
        if (perfFrames >= 45) {
          const avgMs = perfTimeSum / perfFrames;
          perfTimeSum = 0;
          perfFrames = 0;
          if (avgMs > 25 && mobileDprCap > 1.15 && perfCooldown <= 0) {
            mobileDprCap = Math.max(1.15, Math.round((mobileDprCap - 0.15) * 100) / 100);
            perfFastFrames = 0;
            perfCooldown = 4;
            applyDrawingBufferSize();
          } else if (avgMs < 17.5) {
            perfFastFrames += 45;
            if (perfFastFrames >= 135 && mobileDprCap < 1.5 && perfCooldown <= 0) {
              mobileDprCap = Math.min(1.5, Math.round((mobileDprCap + 0.10) * 100) / 100);
              perfFastFrames = 0;
              perfCooldown = 6;
              applyDrawingBufferSize();
            }
          } else {
            perfFastFrames = 0;
          }
        }
      }
    }
    clock += dt;
    update(dt);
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

  linkEarly();
  // Input can draw a frame, so wait for Tsuki and the textures before listening.
  setLoadStage(18, 'Waking Tsuki…');
  await Promise.all([meetTsuki(), K.artReady, paintTick()]);

  // ---------- input ----------

  const MOVE_KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'a', 'd', 'w', 's', 'Shift', 'c'];
  window.addEventListener('keydown', (event) => {
    if (guide.open || event.metaKey || event.ctrlKey || event.altKey) return;
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    const onControl = event.target.closest && event.target.closest('a, button, summary');
    const inField = event.target.closest && event.target.closest('input, textarea, select, [contenteditable]');
    if (MOVE_KEYS.includes(key)) {
      keys.add(key);
      if (key.startsWith('Arrow')) event.preventDefault();
    } else if (key === ' ' && !onControl) {
      wantsToNoseBall = false;
      if (target?.ballChase || target?.ballApproach) target = null;
      if (player.grounded || player.climb) {
        player.climb = null;
        player.grounded = false;
        player.vy = 8.6;
        window.TownVisit?.moved();
      }
      event.preventDefault();
    } else if ((key === 'q' || key === 'e') && !onControl) {
      cam.yaw += key === 'q' ? -0.5 : 0.5;
      cam.face = null;
      cam.hold = 2;
    } else if (key === 'b') {
      if (!event.repeat) bark();
    } else if (key === 'p' && !event.repeat && !inField) {
      petTsuki();
    } else if (key === 't' && !event.repeat && !inField) {
      const next = MOOD_ORDER[(MOOD_ORDER.indexOf(moodState.target) + 1) % MOOD_ORDER.length];
      setMood(next, false);
    } else if ((key === 'h' || key === '?') && !event.repeat && !inField) {
      toggleHelp();
    } else if (key === 'm' && !event.repeat && !inField) {
      Sound?.toggleMute();
      syncSoundButton();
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
  ray.layers.enable(1); // Kit.batchScene moves repeated props there.
  const worldSurface = '#scene, .mark';
  let press = null;
  let mouse = null;
  let suppressClick = false;

  function aimRay(x, y) {
    const size = canvas.getBoundingClientRect();
    ray.setFromCamera({x: (x - size.left) / size.width * 2 - 1, y: 1 - (y - size.top) / size.height * 2}, camera);
  }
  function aimsAtBall() {
    return canThrowBall() && Math.hypot(player.x - ball.position.x, player.z - ball.position.z) < 6 &&
      ray.ray.distanceToPoint(ball.position) < .38;
  }
  function pickActiveExhibit() {
    if (!active?.exhibit?.interact || !active.exhibit.interactGroup) return null;
    const hit = ray.intersectObject(active.exhibit.interactGroup, true)
      .find(h => h.object.isMesh && h.distance <= 23 && visibleHit(h));
    return hit ? active : null;
  }
  // Each leafy branch is painted on a rectangle. Cache the silhouette lazily
  // on the first foliage hit so startup avoids synchronous image readback.
  const foliage = K.paintedTexture('foliage');
  let leafWidth = 0, leafHeight = 0, leafAlpha = null;
  function getLeafAlpha() {
    if (leafAlpha) return leafAlpha;
    leafWidth = foliage.image.width;
    leafHeight = foliage.image.height;
    leafAlpha = new Uint8Array(leafWidth * leafHeight);
    const [, ink] = canvasOf(leafWidth, leafHeight);
    ink.drawImage(foliage.image, 0, 0);
    const pixels = ink.getImageData(0, 0, leafWidth, leafHeight).data;
    for (let i = 0; i < leafAlpha.length; i++) leafAlpha[i] = pixels[4 * i + 3];
    return leafAlpha;
  }
  // Match the midpoint of Kit.cutaway for both the sign and anything
  // in front of it. A faded trunk mustn't intercept a click through it.
  function visibleHit({object, face, point, distance, uv}) {
    if (distance < camera.near) return false;
    // A shop's walls, roof and front can share a mesh with separate paints.
    const paint = Array.isArray(object.material) ? object.material[face.materialIndex] : object.material;
    if (paint.map === foliage) {
      const alpha = getLeafAlpha();
      const {x, y} = foliage.transformUv(uv.clone());
      const u = Math.min(leafWidth - 1, Math.floor(x * leafWidth));
      const v = Math.min(leafHeight - 1, Math.floor(y * leafHeight));
      return alpha[v * leafWidth + u] >= 255 * paint.alphaTest;
    }
    const dog = K.sightTarget;
    if (!paint.userData.cutaway || dog.z >= 0) return true;
    const eye = v.copy(point).applyMatrix4(camera.matrixWorldInverse);
    const gap = eye.z - dog.z;
    if (gap < .49) return true;
    const t = eye.z / dog.z;
    return gap < 1.66 && Math.hypot(eye.x - dog.x*t, eye.y - dog.y*t) > 1.045;
  }
  // The nearest solid part of the town that is closer than a given depth. A painted board
  // can hide Tsuki, but clicks on the ground still pass its clear corners.
  function hitStreet(depth, except, boards = false) {
    let nearest = null;
    const hits = [];
    streets.traverseVisible(mesh => {
      if (!mesh.isMesh || mesh.isInstancedMesh || mesh === except) return;
      if (mesh.material.transparent && !(boards && mesh.material.alphaTest)) return;
      hits.length = 0;
      mesh.raycast(ray, hits);
      for (const h of hits) if (h.distance < (nearest?.distance ?? depth) && visibleHit(h)) nearest = h;
    });
    return nearest;
  }
  // She can be petted where she shows. Anything in front of her comes first. So does the ball in
  // her mouth, until she is petted: she may have turned it under the hand.
  function aimsAtTsuki({x, y}) {
    aimRay(x, y);
    const petted = clock < pet.until, overBall = aimsAtBall();
    if (!canPet() || (overBall && carryingBall && !petted)) return false;
    // Turning and sitting can take her out from under a hand that stays where it was.
    const looksAway = Math.abs(angle((cam.face ?? cam.yaw) - pet.view)) > .05;
    if (petted && !looksAway && Math.hypot(x - pet.x, y - pet.y) < 12) return true;
    const toBall = overBall ? camera.position.distanceTo(ball.position) : Infinity;
    const depth = Math.min(actor.touchedBy(ray.ray), carryingBall ? toBall : Infinity);
    if (depth === Infinity || toBall < depth) return false;
    ray.far = depth;
    const hidden = pickActiveExhibit() || hitStreet(depth, null, true) || rocks.pick(ray);
    ray.far = Infinity;
    return !hidden;
  }
  // A project's name covers her only while it shows.
  function overLabel(node) {
    const label = node.closest('.mark-name');
    return Boolean(label) && Number(getComputedStyle(label).opacity) > 0;
  }
  // The hover ring, a click and a tap all use the same frontmost surface.
  // A click on the fountain should go to its bank, even when there's a
  // sign or a piece of distant ground directly behind the heron.
  function pickStreet(roof, dragged = false) {
    const hit = !dragged && ray.intersectObjects(signboards.filter(post => post.parent.visible), true).find(h => h.distance <= 32 && visibleHit(h));
    if (roof) {
      // A distant roof's transparent button can overlap a nearer signpost.
      if (!hit) return {};
      const building = marks.find(mark => mark.button === roof);
      if (hit.distance >= camera.position.distanceTo(building.group.position) - 3) return {};
    }
    let point = pickTerrain(ray);
    if (!point && !hit) return {};
    const depth = point ? camera.position.distanceTo(point) : Infinity;
    let sign = hit && hit.distance < depth ? hit.object : null;
    // Leave a small allowance for the painted paving on top of the terrain.
    const wall = hitStreet(sign ? hit.distance - .01 : depth - .35, sign);
    if (wall) {
      point = wall.point;
      sign = null;
    }
    if (sign) {
      while (!sign.userData.project && !sign.userData.place) sign = sign.parent;
      return {sign};
    }
    if (roof) return {};
    const destination = walkingPath.destinationFor(point);
    if (!destination) return {};
    const {x,z} = destination;
    return {point:point.set(x, height(x,z), z)};
  }
  function followSign(post) {
    // Pointer capture on a roof button suppresses the native focus change.
    // Enter should never follow the link that was focused before the click.
    document.activeElement?.blur();
    const {project, place} = post.userData;
    cam.hold = 0;
    if (project) goTo(marks.find(mark => mark.id === project), false);
    else {
      focusOnArrive = null;
      setTarget(place.x, place.z, place.yaw, true);
    }
  }
  let hoveredSign = null;
  function updateWalkHover() {
    if (!mouse && !hoveredSign && !stage.classList.contains('over-exhibit') && !canvas.classList.contains('can-select')) return;
    let point = null, sign = null, ball = false, dog = false, overExhibit = null;
    // Camera motion can bring a roof, a control or a different patch of ground under a stationary mouse.
    const under = mouse && !press?.orbit && document.elementFromPoint(mouse.x, mouse.y);
    const roof = under && under.closest('.mark');
    if (under === canvas || roof) {
      aimRay(mouse.x, mouse.y);
      dog = !press?.dragged && !overLabel(under) && aimsAtTsuki(mouse);
      ball = !dog && !press?.dragged && aimsAtBall();
      if (!dog && !ball && !press?.dragged && (under === canvas || roof === active?.button)) {
        overExhibit = pickActiveExhibit();
      }
      if (!dog && !ball && !overExhibit) ({sign, point} = pickStreet(roof, press?.dragged));
    }
    if (hoveredSign !== sign) {
      if (hoveredSign) hoveredSign.material.emissive.set(0);
      if (sign) sign.material.emissive.set('#305329');
      hoveredSign = sign;
      stage.classList.toggle('over-sign', !!sign);
    }
    stage.classList.toggle('over-tsuki', dog);
    stage.classList.toggle('over-exhibit', !!overExhibit);
    walkFeedback.hover(overExhibit ? null : point);
    canvas.classList.toggle('can-select', !!(ball || sign || point || overExhibit));
  }
  function endPress() {
    press = null;
    stage.classList.remove('orbiting');
    if (!mouse) stage.classList.remove('over-tsuki');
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
    press.pet = !orbit && !overLabel(event.target) && !repeatsGroundClick(event) && aimsAtTsuki(press);
    stage.classList.toggle('over-tsuki', press.pet);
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
  let unlockTimer = 0;
  let lastGroundClick = { time: -Infinity, x: 0, y: 0 };
  function repeatsGroundClick(event) {
    return performance.now() - lastGroundClick.time < 380 &&
      Math.hypot(event.clientX - lastGroundClick.x, event.clientY - lastGroundClick.y) < 44;
  }
  function scheduleSoundUnlock(delayMs = 450) {
    if (unlockTimer || !Sound || Sound.isMuted() || Sound.isRunning()) return;
    unlockTimer = setTimeout(() => {
      unlockTimer = 0;
      if (!Sound.isMuted() && !Sound.isRunning()) Sound.unlock();
    }, delayMs);
  }
  stage.addEventListener('pointerup', event => {
    if (press?.id !== event.pointerId) return;
    const isMouse = event.pointerType === 'mouse';
    const {dragged, orbit, surface, pet: petting} = press;
    suppressClick = dragged || orbit;
    endPress();
    if (orbit || (dragged && !isMouse)) {
      lastGroundClick.time = -Infinity;
      return;
    }
    if (petting && !dragged) {
      lastGroundClick.time = -Infinity;
      suppressClick = true;
      petTsuki({x: event.clientX, y: event.clientY});
      return;
    }
    if (!dragged && !orbit && (surface === canvas || surface === active?.button)) {
      const hitEl = isMouse ? document.elementFromPoint(event.clientX, event.clientY) : surface;
      const overSurface = !isMouse || hitEl === canvas || hitEl?.closest('.mark') === active?.button;
      if (overSurface) {
        aimRay(event.clientX, event.clientY);
        if (pickActiveExhibit()) {
          lastGroundClick.time = -Infinity;
          suppressClick = true;
          if (clock - perkAt < .22) return;
          barkTime = .34;
          if (!interactActiveExhibit()?.perkEars) actor?.bark();
          return;
        }
      }
    }
    if (!dragged && !orbit) {
      const hitEl = isMouse ? document.elementFromPoint(event.clientX, event.clientY) : surface;
      if (!isMouse || hitEl === canvas || hitEl?.closest('.mark')) {
        aimRay(event.clientX, event.clientY);
        if (aimsAtBall()) {
          lastGroundClick.time = -Infinity;
          suppressClick = true;
          Sound?.unlock();
          if (tossBall()) return;
        }
      }
    }
    if (surface !== canvas && !dragged) {
      lastGroundClick.time = -Infinity;
      if (surface.matches('.mark')) {
        aimRay(event.clientX, event.clientY);
        const {sign} = pickStreet(surface);
        if (sign) {
          suppressClick = true;
          followSign(sign);
        }
      }
      scheduleSoundUnlock(450);
      return;
    }
    if (isMouse && document.elementFromPoint(event.clientX, event.clientY) !== canvas) return;
    aimRay(event.clientX, event.clientY);
    const {sign, point} = pickStreet(null, dragged);
    if (sign) {
      lastGroundClick.time = -Infinity;
      followSign(sign);
      if (!dragged) scheduleSoundUnlock(450);
      return;
    }
    if (point) {
      const gallop = !dragged && repeatsGroundClick(event);
      lastGroundClick = gallop || dragged ? { time: -Infinity, x: 0, y: 0 } : { time: performance.now(), x: event.clientX, y: event.clientY };
      setTarget(point.x, point.z);
      if (target && gallop) {
        target.gallop = true;
        excitedUntil = Math.max(excitedUntil, clock + 1.8);
        if (!reducedMotion && player.grounded) pawPuffs.burst(player.x, player.y, player.z, 4);
      }
      focusOnArrive = null;
      if (isMouse && target) walkFeedback.confirm(point, gallop);
      if (!dragged && Math.hypot(point.x - player.x, point.z - player.z) > 2.5) scheduleSoundUnlock(450);
    } else {
      seemLost();
    }
  });
  // Tapping a project card doesn't move Mark along. Someone who can walk may be selecting text.
  talk.addEventListener('click', event => {
    if (!steered && !event.target.closest('a, button, summary')) seemLost();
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

  // #<project id> starts in front of that building. When a specific ?preview=<id>
  // is requested without a hash, start in front of the first matching previewed area.
  const previewStart = previewList.map(id => marks.find(mark => mark.id.toLowerCase() === id)).find(Boolean) || null;
  function route(initial = false) {
    const hash = location.hash.toLowerCase();
    const from = marks.find((mark) => '#' + mark.id.toLowerCase() === hash) || (initial && !location.hash ? previewStart : null);
    const mill = hash === '#mill-bridge';
    if (guide.open) guide.close();
    if (!initial) steered = true;
    walkFeedback.suggest(null);
    greeting = !from && !mill;
    wakeTime = greeting ? -1 : Infinity;
    if (moodState.target === 'morning') {
      moodState.active = false;
      applyMoodBlend(MOODS.morning, MOODS.golden, greeting ? .72 : 0);
    }
    wasWatchingPond = false;
    stepSoundAccum = 0;
    excitedUntil = pet.until = 0;
    lastGroundClick.time = -Infinity;
    sniffCheckAt = -1;
    activeSniff = null;
    sniffWindowUntil = 0;
    sniffCooldownUntil = 0;
    grassWalkSince = 0;
    arrival = clock;
    arrivalYaw = null;
    Object.assign(player, startPose);
    if (mill) Object.assign(player, {x:-29, z:25.5, y: height(-29, 25.5), heading:-2.07});
    else if (from) Object.assign(player, {x: from.sx, z: from.sz, y: height(from.sx, from.sz), heading: from.yaw});
    else {
      player.y = height(player.x, player.z);
      moved = false;
      stage.classList.remove('has-moved');
    }
    player.climb = null;
    lastPos = { x: player.x, z: player.z };
    justTeleported = true;
    actor?.reset(greeting);
    cam.hold = 0;
    cam.offset = 0;
    if (greeting && !reducedMotion) {
      const rect = stage.getBoundingClientRect();
      const aspect = rect.height ? rect.width / rect.height : cssW / cssH;
      cam.dist = (aspect < 1 ? 3.9 : 3.38) + 0.42;
      cam.portrait = 1;
    }
    findUntil = 0;
    find.hidden = true;
    routing = true;
    setActive(from || null, true);
    routing = false;
    hideThought();
    if (greeting) {
      carryingBall = false;
      ballSqueakTime = 0;
      ballGrabT = 1;
      ballSeen = false;
      wantsToNoseBall = false;
      throwFromX = throwToX = 3.65;
      throwFrom = throwTo = benchEnd;
      throwTime = 1;
      ball.scale.setScalar(1);
      ball.position.set(3.65, height(3.65, benchEnd) + ballRadius + .03, benchEnd);
      showTalk(null);
    }
    if (mill) {
      hideTalk();
      stage.classList.add('has-moved');
    }
    cam.yaw = mill ? player.heading : from?.yaw ?? entrance.heading;
    cam.face = null;
    focusOnArrive = null;
    target = null;
    if (greeting && !reducedMotion) {
      // Draw the finished town once behind the cover, so nothing is left to upload when it pops up.
      if (initial) resize();
      popUp.fold();
    } else popUp.finish();
    resize();
  }
  setLoadStage(20, 'Lighting the streets…');
  await paintTick();
  K.batchScene(scene, sun);
  queuePrograms();
  // Look at the whole town from the air.
  lightAt(startPose.x, startPose.z);
  camera.position.set(EDGE.x, 130, EDGE.z + 240);
  camera.lookAt(EDGE.x, 0, EDGE.z);
  // Chrome stops reporting links while another page keeps the GPU busy. After a quiet second, block on them.
  let patience = performance.now() + 1000;
  const gl = renderer.getContext(), pixel = new Uint8Array(4);
  for (let step = 4, more = true; more;) {
    const before = linked, from = drawn, polling = performance.now() < patience;
    linkPrograms(polling);
    if (linked > before && polling) patience = performance.now() + 1000;
    const asked = performance.now();
    more = drawPrograms(step);
    // Reading a pixel waits for the GPU. Without it Chrome piles up work, freezes for a second and opens
    // the cover before the town is there. (Polling a fence is no substitute: Safari can hang on it.)
    if (drawn > from) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    patience += performance.now() - asked;
    // On a repeat visit the driver has it all cached, so take bigger steps while it keeps up. A hidden
    // tab gets one timer a second, so there draw all that is ready.
    if (document.hidden) step = Infinity;
    else if (performance.now() - asked > 60) step = 4;
    else if (drawn - from === step) step *= 2;
    setLoadStage(20 + 41 * drawn / (begun.length + queue.length), 'Lighting the streets…');
    await new Promise(resolve => setTimeout(resolve));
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
  window.addEventListener('hashchange', () => route(false));
  document.addEventListener('visibilitychange', () => {
    Sound?.setHidden(document.hidden);
    if (document.hidden) {
      cancelAnimationFrame(frameId);
      frameId = null;
    } else begin();
  });
  route(true); // resize() draws the first frame.
  setLoadStage(61, 'Opening the gate…');
  // Open the book on the finished first frame.
  const cover = $('#loading');
  cover.classList.add('open');
  setTimeout(() => { cover.hidden = true; }, reducedMotion ? 200 : 1150);
  $('#guide-open').hidden = $('.controls').hidden = $('.hud-found').hidden = $('.bark-fab').hidden = false;
  if (moodButton) moodButton.hidden = false;
  if (soundButton) soundButton.hidden = false;
  helpButton.hidden = false;
  begin();
  window.__play = state; // for driving the page from tests
}).catch(error => {
  console.error("Could not draw Tsuki's town", error);
  for (const selector of ['#loading', '.controls', '.hud-found', '#scene', '#world', '#tour-cta', '#help-open', '#sound-toggle', '#tsuki-thought']) {
    const node = document.querySelector(selector);
    if (node) node.hidden = true;
  }
  document.querySelector('#nogl p').textContent = "Something went wrong while loading the town.";
  document.querySelector('#nogl').hidden = false;
});
