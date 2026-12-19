// The distant skyline, ledges and evergreens are three continuous layers.
// The skyline dips between peaks so the painted valley shows through the passes.
window.buildHighlands = function (scene, height, edge, bounds, reserved) {
  'use strict';
  const { T, G, add, solids, toon, composeShader, atmosphere } = window.Kit;
  const { mulberry, clamp } = window.Play.kit;
  const rand = mulberry(8028);
  const group = G(scene);
  group.name = 'Highlands';
  const tau = 2 * Math.PI;
  const point = (a, r) => [bounds.x + bounds.rx * r * Math.cos(a), bounds.z + bounds.rz * r * Math.sin(a)];
  const positions = [], colors = [], peakData = [];
  const triangle = (a, b, c, tint) => {
    positions.push(...a, ...b, ...c);
    for (let i = 0; i < 3; i++) colors.push(tint.r, tint.g, tint.b);
  };
  function geometry(withPeakData = false) {
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    if (withPeakData && peakData.length) {
      geo.setAttribute('aPeakData', new T.Float32BufferAttribute(peakData, 3));
    }
    geo.computeVertexNormals();
    positions.length = colors.length = peakData.length = 0;
    return geo;
  }

  // Glaciers sit in the folds between sunlit ridges. Bake the colours here to
  // keep the snow and cool blue faces legible beyond the town's fog distance.
  const summits = [ // longitude (degrees), height, half-width
    [-169, 42, 17], [-162, 37, 13], [-149, 23, 16], [-122, 32, 12],
    [-112, 48, 17], [-106, 45, 14], [-87, 21, 7], [-66, 36, 14],
    [-59, 49, 19], [-50, 32, 11], [-11, 26, 11], [1, 46, 14],
    [8, 41, 12], [31, 26, 10], [39, 35, 15], [70, 22, 10],
    [82, 40, 15], [87, 34, 12], [128, 32, 10], [137, 53, 16], [141, 48, 14],
  ];
  const faces = new T.Color('#4079ad'), ridges = new T.Color('#a0cdf0');
  const shade = new T.Color('#90bdea'), ice = new T.Color('#fff8e4');
  const haze = new T.Color('#b8d9eb');
  const light = new T.Vector3(-.9, .6, -.25).normalize();
  const normal = new T.Vector3(), side = new T.Vector3();
  const tint = new T.Color();
  function facet(a, b, c) {
    normal.fromArray(b).sub(side.fromArray(a));
    normal.cross(side.set(c[0] - a[0], c[1] - a[1], c[2] - a[2])).normalize();
    const exposure = clamp(normal.dot(light) * .58 + .42, 0, 1);
    const y = (a[1] + b[1] + c[1]) / 3;
    const snowy = y + normal.y * 8 + Math.sin(a[0] * .3) * 2.8 + rand() * 7 > 36;
    const hazeMix = clamp((27 - y) / 25, .10, .94);
    tint.copy(snowy ? shade : faces).lerp(snowy ? ice : ridges, exposure);
    tint.lerp(haze, hazeMix);
    triangle(a, b, c, tint);
    for (let i = 0; i < 3; i++) peakData.push(snowy ? 1 : 0, exposure, hazeMix);
  }
  const range = [];
  for (let i = 0; i < 540; i++) {
    const degrees = i * 2 / 3 - 180, a = degrees * Math.PI / 180;
    let summit = 9 + Math.cos(a * 12) * 2;
    for (const [center, elevation, span] of summits) {
      const d = Math.abs(degrees - center);
      summit = Math.max(summit, elevation - Math.min(d, 360 - d) / span * (elevation - 7));
    }
    summit += Math.sin(55 * a) * 1.6 + Math.cos(103 * a) + rand() * 2.5;
    const spur = Math.sin(35 * a) * .05 + Math.sin(77 * a) * .028 + rand() * .027;
    const column = [];
    for (let j = 0; j <= 8; j++) {
      const v = j / 8;
      const radius = 1.035 + v * (.54 + Math.sin(6 * a) * .07) + spur * Math.sin(v * Math.PI) + rand() * .021;
      const [x, z] = point(a + (1 - v) * .061 * Math.cos(13 * a), radius);
      column.push([x, j ? (summit * .85 + 3) * v - 3 + rand() * 3.4 : -25, z]);
    }
    range.push(column);
  }
  range.forEach((row, i) => {
    const next = range[(i + 1) % range.length];
    for (let j = 1; j < row.length; j++) {
      facet(row[j - 1], next[j - 1], row[j]);
      facet(row[j], next[j - 1], next[j]);
    }
  });
  const mtnMat = composeShader(
    new T.MeshBasicMaterial({ vertexColors: true, fog: false, toneMapped: false }),
    'snowline-mood',
    shader => {
      shader.uniforms.uSkyTint = atmosphere.uSkyTint;
      shader.uniforms.uHazeTint = atmosphere.uHazeTint;
      shader.uniforms.uSunTint = atmosphere.uSunTint;
      shader.uniforms.uSunDir = atmosphere.uSunDir;
      shader.uniforms.uDusk = atmosphere.uDusk;
      shader.vertexShader = 'attribute vec3 aPeakData;\nvarying vec3 vPeakData;\nvarying vec3 vMtnNormal;\n' +
        shader.vertexShader.replace('#include <begin_vertex>', `
          #include <begin_vertex>
          vPeakData = aPeakData;
          vMtnNormal = normalize((modelMatrix * vec4(normal, 0.0)).xyz);
        `);
      shader.fragmentShader = `
        uniform vec3 uSkyTint;
        uniform vec3 uHazeTint;
        uniform vec3 uSunTint;
        uniform vec3 uSunDir;
        uniform float uDusk;
        varying vec3 vPeakData;
        varying vec3 vMtnNormal;
      ` + shader.fragmentShader.replace('#include <output_fragment>', `
        if (uDusk > 0.002) {
          float _snowy = clamp(vPeakData.x, 0.0, 1.0);
          float _bakedExp = clamp(vPeakData.y, 0.0, 1.0);
          float _hazeMix = clamp(vPeakData.z, 0.0, 1.0);
          float _liveExp = clamp(dot(normalize(vMtnNormal), normalize(uSunDir)) * 0.58 + 0.42, 0.0, 1.0);
          float _exp = mix(_bakedExp, _liveExp, 0.55);

          float _tGolden = smoothstep(0.0, 0.38, uDusk);
          float _tDusk = smoothstep(0.38, 1.0, uDusk);

          vec3 _sunWarm = clamp(uSunTint, vec3(0.70), vec3(1.25));
          vec3 _goldRockShade = vec3(0.30, 0.27, 0.45);
          vec3 _goldRockLit = vec3(0.76, 0.52, 0.50) * mix(vec3(1.0), _sunWarm, 0.55);
          vec3 _goldSnowShade = vec3(0.56, 0.50, 0.70);
          vec3 _goldSnowLit = vec3(1.00, 0.77, 0.58) * mix(vec3(1.0), _sunWarm, 0.65);
          vec3 _goldSurf = mix(mix(_goldRockShade, _goldRockLit, _exp), mix(_goldSnowShade, _goldSnowLit, _exp), _snowy);
          vec3 _goldHaze = mix(vec3(0.95, 0.73, 0.53), uHazeTint, 0.55);
          vec3 _goldenCol = mix(_goldSurf, _goldHaze, _hazeMix);

          vec3 _skyCool = mix(vec3(1.0), clamp(uSkyTint, vec3(0.35), vec3(1.15)), 0.45);
          vec3 _duskRockShade = vec3(0.11, 0.14, 0.28) * _skyCool;
          vec3 _duskRockLit = vec3(0.24, 0.27, 0.47) * _skyCool;
          vec3 _duskSnowShade = vec3(0.25, 0.31, 0.50);
          vec3 _duskSnowLit = vec3(0.62, 0.72, 0.90);
          vec3 _duskSurf = mix(mix(_duskRockShade, _duskRockLit, _exp), mix(_duskSnowShade, _duskSnowLit, _exp), _snowy);
          vec3 _duskHaze = mix(vec3(0.18, 0.22, 0.39), uHazeTint, 0.45);
          vec3 _duskCol = mix(_duskSurf, _duskHaze, _hazeMix);

          outgoingLight = mix(outgoingLight, _goldenCol, _tGolden);
          outgoingLight = mix(outgoingLight, _duskCol, _tDusk);
        }
        #include <output_fragment>
      `);
    }
  );
  const mountains = add(group, geometry(true), mtnMat);
  mountains.name = 'Snowline';
  mountains.castShadow = mountains.receiveShadow = false;

  // Broad, fractured stone faces capped by an overhang of mossy turf. Put
  // these beyond the camera's reach even at the limit of the walkable map.
  const pines = [], moss = mulberry(718);
  const bluffColors = [
    null, new T.Color('#8a827e'), new T.Color('#b7a995'),
    new T.Color('#716966'), new T.Color('#9c9186'), new T.Color('#c2b293'),
    new T.Color('#60843f'), new T.Color('#94b548'),
  ];
  const bluffTopCol = new T.Color('#afc652'), bluffHangCol = new T.Color('#98b331');
  const spruceDeep = new T.Color('#245953');
  const pineTints = ['#fffde6', '#cfffff', '#ffecaf', '#b7edff'].map(h => new T.Color(h));
  function bluff(x, z, h, r) {
    const top = height(x, z) + h + 3;
    const ring = Array.from({length: 9}, (_, i) => {
      const a = i * tau / 9, w = r * (.8 + rand() * .2);
      return [Math.cos(a) * w, Math.sin(a) * w, rand() * .75];
    });
    const lean = (rand() - .5) * r * .55;
    const joint = top - 3.5 - moss() * 3;
    let previous;
    const layers = [
      [1.35, -18], [1.08, joint - .5], [.95, joint],
      [.98, joint + .26], [1, top - 2], [.91, top - .6],
      [.96, top - .38], [.79, top],
    ];
    for (let li = 0; li < layers.length; li++) {
      const [scale, y] = layers[li];
      const col = bluffColors[li];
      const row = ring.map(([dx, dz, dy]) => [x + scale * dx + lean * (scale - 1), y - dy, z + scale * dz]);
      if (previous) row.forEach((p, i) => {
        const n = (i + 1) % row.length;
        tint.copy(col).multiplyScalar(.83 + moss() * .28);
        triangle(previous[i], p, previous[n], tint);
        triangle(p, row[n], previous[n], tint.multiplyScalar(.91 + moss() * .17));
      });
      previous = row;
    }
    previous.forEach((p, i) => {
      const q = previous[(i + 1) % previous.length];
      triangle(p, [x, top, z], q, tint.copy(bluffTopCol).multiplyScalar(.8 + .22 * moss()));
      // Smaller patches of hanging turf break up the rock strata.
      if (moss() < .36) return;
      for (let j = 0; j < 3; j++) {
        const u = .14 + j * .23;
        const dx = p[0] + (q[0] - p[0]) * u - x, dz = p[2] + (q[2] - p[2]) * u - z;
        const y = p[1] + (q[1] - p[1]) * u;
        const shoulder = [x + 1.28 * dx, y - .44, z + 1.28 * dz];
        const left = [shoulder[0] + .14 * dz, y - .4, shoulder[2] - .14 * dx];
        const right = [shoulder[0] - .14 * dz, y - .4, shoulder[2] + .14 * dx];
        tint.copy(bluffHangCol).multiplyScalar(.74 + .3 * moss());
        triangle(left, [x + dx, y + .08, z + dz], right, tint);
        triangle(left, right, [x + dx * 1.35, y - .6 - moss() * 2, z + dz * 1.35], tint.multiplyScalar(.79));
      }
    });
    if (h > 6) pines.push([x, top, z, h * .4 + rand() * 3]);
  }
  const river = (x, z) => Math.abs(x + 38) < 12 && z > 18 && z < 85;
  for (let i = 0; i < 20; i++) {
    const a = (i + rand() * .65) * tau / 20;
    const h = 4 + rand() * 9;
    for (let j = -2; j <= 2; j++) {
      const [x, z] = point(a + j * .035, 1.078 + rand() * .027);
      if (!river(x, z)) bluff(x, z, h * (1 + .4 * rand() - Math.abs(j) * .28), 3 + rand() * 2);
    }
  }
  // Keep the tree line softly readable in the warm horizon haze from across the valley.
  const mat = toon({ vertexColors: true, fogScale: 0.77, rim: 0.65, cloudShadow: 0.45 });
  const bluffs = add(group, geometry(), mat);
  bluffs.name = 'Ledges';
  bluffs.castShadow = bluffs.receiveShadow = false;

  // A spruce has several staggered whorls, each made of bowed branches
  // tapering to a point. Reuse the same mesh throughout the woods.
  const polar = (a, r, y) => [r * Math.cos(a), y, r * Math.sin(a)];
  const trunk = new T.Color('#785335'), needles = new T.Color('#92b446');
  for (let i = 0; i < 7; i++) {
    const a = i * tau / 7, b = (i + 1) * tau / 7;
    const foot = polar(a, .031, -.09), next = polar(b, .031, -.09);
    const knot = polar(a, .024, .063), end = polar(b, .024, .063);
    triangle(knot, [0, .84, 0], end, tint.copy(trunk).multiplyScalar(i % 2 ? .93 : 1.12));
    const root = polar((a + b) / 2, i % 2 ? .052 : .068, -.051);
    triangle(foot, knot, root, tint);
    triangle(root, knot, end, tint.multiplyScalar(.85));
    triangle(root, end, next, tint);
    triangle(root, next, foot, tint);
  }
  for (let j = 0; j < 5; j++) {
    const w = .223 - j * .037, y = .339 + j * .119;
    const start = j * 1.55, peak = [0, j === 4 ? 1 : y + .264, 0];
    for (let i = 0; i < 8; i++) {
      const a = start + i * tau / 8, b = start + (i + 1) * tau / 8;
      const left = polar(a, w * .61, y + .038);
      const right = polar(b, w * .61, y + .038);
      const tip = polar((a + b) / 2, w * (.84 + rand() * .28), y - rand() * .054);
      tint.copy(spruceDeep).lerp(needles, j / 5).multiplyScalar(.79 + rand() * .36);
      triangle(left, peak, tip, tint);
      triangle(tip, peak, right, tint);
      tint.multiplyScalar(.59);
      triangle(left, tip, right, tint);
      triangle(left, right, [0, y + .02, 0], tint);
    }
  }
  for (let i = 0; i < 57; i++) {
    const [cx, cz] = point(rand() * tau, .79 + rand() * .23);
    for (let j = 0; j < 11; j++) {
      const a = rand() * tau, d = rand() * 12;
      const x = cx + d * Math.cos(a), z = cz + d * Math.sin(a);
      const e = edge(x, z);
      if (e < .74 || e > 1.012 || reserved(x,z) || river(x, z) || (Math.abs(x) > 83 && Math.abs(x) < 111 && Math.abs(z) < 31)) continue;
      let blocked = false;
      for (let sIdx = 0; sIdx < solids.length; sIdx++) {
        const s = solids[sIdx];
        const sdx = s.x - x, sdz = s.z - z, lim = 2.9 + s.r;
        if (sdx * sdx + sdz * sdz < lim * lim) { blocked = true; break; }
      }
      if (blocked) continue;
      const h = e < .976 ? 10 + rand() * 5 : 5 + rand() * 7;
      pines.push([x, height(x, z), z, h]);
      solids.push({x, z, r: .32, tall: true});
    }
  }
  const trees = new T.InstancedMesh(geometry(), mat, pines.length);
  trees.name = 'Spruce groves';
  const tree = new T.Object3D();
  pines.forEach(([x, y, z, h], i) => {
    tree.position.set(x, y, z);
    tree.rotation.y = rand() * tau;
    const w = h * (.64 + rand() * .36);
    tree.scale.set(w, h, w);
    tree.updateMatrix();
    trees.setMatrixAt(i, tree.matrix);
    trees.setColorAt(i, tint.copy(pineTints[i % 4]).multiplyScalar(.83 + rand() * .52));
  });
  trees.castShadow = false;
  trees.receiveShadow = !window.Kit.isMobile;
  group.add(trees);

  // The forest wraps all the way around the map. Only submit the side in
  // view. A bounding sphere includes the crown even when the foot is hidden.
  const instances = trees.instanceMatrix.array.slice(), tints = trees.instanceColor.array.slice();
  const boundsList = pines.map(([x,y,z,h]) => new T.Sphere(new T.Vector3(x,y+h*.5,z),h*.58));
  const selected = new Int32Array(pines.length);
  return frustum => {
    let count = 0, changed = false;
    for (let i = 0; i < pines.length; i++) {
      if (!frustum.intersectsSphere(boundsList[i])) continue;
      if (selected[count] !== i) {
        selected[count] = i;
        trees.instanceMatrix.array.set(instances.subarray(i*16,i*16+16), count*16);
        trees.instanceColor.array.set(tints.subarray(i*3,i*3+3), count*3);
        changed = true;
      }
      count++;
    }
    trees.count = count;
    if (changed) trees.instanceColor.needsUpdate = trees.instanceMatrix.needsUpdate = true;
  };
};
