// Mill Brook cuts into the terrace between Main Street and Lantern Quarter.
// The bridge is a second walkable surface above the riverbed.
window.MillBrook = (() => {
  const { T, G, B, C, S, add, mat, solids, batchScenery, composeShader } = Kit;
  const water = -1.65, crossing = 25.5;
  const mid = z => -38 + (z > 42 ? 4 * Math.sin((z - 42) * .14) ** 2 : 0);
  const radius = z => 4.7 + .3 * Math.cos(z * .6) + Math.max(0, Math.min(2, (z - 46) / 4));
  const shore = (x, z) => {
    const dx = x - mid(z), dz = z < 16 ? 16 - z : 0;
    return Math.sqrt(dx * dx + dz * dz) - radius(z);
  };
  const onBridge = (x, z) => Math.abs(z - crossing) < 2.45 && Math.abs(x + 38) <= 7;
  function deck(x) {
    const t = Math.min(1, Math.max(0, (x + 45) / 14));
    return -1.3 + 1.3 * t + .86 * Math.sin(Math.PI * t);
  }

  // Defensive Kit.atmosphere uniform lookup so standalone branches work before merge.
  const atmFallbacks = {};
  function atmUniform(name, fallback) {
    const a = window.Kit && window.Kit.atmosphere;
    if (a && a[name]) return a[name];
    return atmFallbacks[name] || (atmFallbacks[name] = { value: fallback() });
  }
  function bindAtmosphere(uniforms) {
    uniforms.uTime = atmUniform('uTime', () => 0);
    uniforms.uSunDir = atmUniform('uSunDir', () => new T.Vector3(-40, 43, -10).normalize());
    uniforms.uShadowTint = atmUniform('uShadowTint', () => new T.Color(0.76, 0.85, 1.06));
    uniforms.uSunTint = atmUniform('uSunTint', () => new T.Color(1.06, 1.02, 0.93));
    uniforms.uRimColor = atmUniform('uRimColor', () => new T.Color(0.20, 0.17, 0.11));
    uniforms.uHazeTint = atmUniform('uHazeTint', () => new T.Color(0.97, 0.91, 0.78));
    uniforms.uSkyTint = atmUniform('uSkyTint', () => new T.Color(1.0, 1.0, 1.0));
    uniforms.uDusk = atmUniform('uDusk', () => 0.0);
  }

  // Pre-bake a seamless 128x128 periodic Voronoi caustic tile once at startup (~2ms CPU,
  // 64KB VRAM) so both Mill Brook and Duck Pond replace 36 per-pixel Voronoi loops with 2 lookups.
  let cachedCausticTex = null;
  function getCausticTexture() {
    if (cachedCausticTex) return cachedCausticTex;
    const size = 128, cells = 5;
    const makeGrid = (seed) => {
      const r = Play.kit.mulberry(seed);
      const pts = new Float32Array(cells * cells * 2);
      for (let cy = 0; cy < cells; cy++) {
        for (let cx = 0; cx < cells; cx++) {
          const i = (cy * cells + cx) * 2;
          pts[i] = (cx + 0.14 + r() * 0.72) / cells;
          pts[i + 1] = (cy + 0.14 + r() * 0.72) / cells;
        }
      }
      return pts;
    };
    const ptsA = makeGrid(733), ptsB = makeGrid(941);
    const data = new Uint8Array(size * size * 4);
    const sampleCell = (pts, u, v, wantSecond) => {
      const gx = Math.floor(u * cells), gy = Math.floor(v * cells);
      let d1 = 9, d2 = 9;
      for (let oy = -1; oy <= 1; oy++) {
        const ny = (gy + oy + cells) % cells;
        for (let ox = -1; ox <= 1; ox++) {
          const nx = (gx + ox + cells) % cells;
          const idx = (ny * cells + nx) * 2;
          let dx = pts[idx] - u, dy = pts[idx + 1] - v;
          if (dx > 0.5) dx -= 1; else if (dx < -0.5) dx += 1;
          if (dy > 0.5) dy -= 1; else if (dy < -0.5) dy += 1;
          const d = dx * dx + dy * dy;
          if (d < d1) { d2 = d1; d1 = d; }
          else if (wantSecond && d < d2) { d2 = d; }
        }
      }
      return wantSecond ? [Math.sqrt(d1) * cells, Math.sqrt(d2) * cells] : Math.sqrt(d1) * cells;
    };
    for (let y = 0; y < size; y++) {
      const v = (y + 0.5) / size;
      for (let x = 0; x < size; x++) {
        const u = (x + 0.5) / size;
        const [d1, d2] = sampleCell(ptsA, u, v, true);
        const b1 = sampleCell(ptsB, u, v, false);
        const cA = Math.min(1, Math.max(0, d1));
        const rA = Math.min(1, Math.max(0, 1 - (d2 - d1) * 2.2));
        const cB = Math.min(1, Math.max(0, b1));
        const o = (y * size + x) * 4;
        data[o] = (cA * 255) | 0;
        data[o + 1] = (rA * 255) | 0;
        data[o + 2] = (cB * 255) | 0;
        data[o + 3] = 255;
      }
    }
    const tex = new T.DataTexture(data, size, size, T.RGBAFormat);
    tex.wrapS = tex.wrapT = T.RepeatWrapping;
    tex.magFilter = T.LinearFilter;
    tex.minFilter = T.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.needsUpdate = true;
    cachedCausticTex = tex;
    return tex;
  }

  // WebGL1 & WebGL2 safe painterly water GLSL helpers (texture-backed Voronoi caustic webs,
  // Fresnel sky reflection, and crisp mood-reactive sun/moon glints).
  const WATER_GLSL = `
    vec2 _causticWeb(sampler2D cTex, vec2 uv, float t, vec2 flowA, vec2 flowB) {
      vec2 warp = vec2(sin(uv.y * 2.3 + t * 0.9), cos(uv.x * 2.1 - t * 0.8)) * 0.16;
      vec2 uv1 = (uv + warp + flowA * t) * 0.20;
      mat2 rot = mat2(0.82, -0.57, 0.57, 0.82);
      vec2 uv2 = (rot * (uv * 1.18 - warp * 0.75) + flowB * t) * 0.20;
      float c1 = texture2D(cTex, uv1).r;
      float c2 = texture2D(cTex, uv2).b;
      float blend = c1 * 0.54 + c2 * 0.52;
      float softWeb = smoothstep(0.42, 0.75, blend);
      float ribbon = smoothstep(0.65, 0.83, blend);
      return vec2(softWeb, ribbon);
    }
    vec3 _skyReflect(sampler2D valleyTex, vec3 ray, float wave, vec3 skyTint, vec3 hazeTint, float dusk) {
      float horizon = atan(-ray.z, ray.x) * 0.63662 + 0.57;
      vec3 sky = texture2D(valleyTex, vec2(horizon + 0.015 * wave, clamp(0.065 + ray.y * 1.35 + 0.075 * wave, 0.01, 0.99))).rgb;
      sky *= skyTint;
      float graze = pow(1.0 - clamp(abs(ray.y), 0.0, 1.0), 2.4);
      sky = mix(sky, hazeTint, graze * 0.42);
      vec3 duskSky = mix(vec3(0.13, 0.21, 0.40), vec3(0.28, 0.34, 0.56), graze);
      return mix(sky, mix(sky, duskSky, 0.55), dusk);
    }
    vec3 _waterGlints(sampler2D cTex, vec3 ray, vec3 wNorm, vec3 sunDir, vec3 sunTint, float dusk, vec2 p, float t) {
      vec3 sDir = normalize(sunDir);
      vec3 hVec = normalize(sDir + ray);
      float ndh = max(dot(wNorm, hVec), 0.0);
      float broad = pow(ndh, 42.0);
      vec2 sp = vec2(p.x * 2.1 + sin(p.y * 1.9 + t * 1.1) * 0.45, p.y * 0.95 - t * 0.42) * 0.20;
      float v1 = texture2D(cTex, sp + vec2(t * 0.04, -t * 0.03)).r;
      float v2 = texture2D(cTex, sp * 1.65 + vec2(0.37 - t * 0.03, 0.21 + t * 0.025)).b;
      float ridge = smoothstep(0.66, 0.85, v1 * 0.55 + v2 * 0.50);
      float sparkle = ridge * pow(ndh, 16.0);
      vec3 dayCol = mix(vec3(1.0, 0.98, 0.90), sunTint * vec3(1.12, 1.0, 0.78), 0.55);
      vec3 moonCol = vec3(0.72, 0.84, 1.0);
      vec3 glintCol = mix(dayCol, moonCol, dusk * 0.85);
      float strength = mix(0.95, 0.48, dusk);
      return glintCol * (broad * 0.28 + sparkle * 0.72) * strength;
    }
  `;
  function build(scene) {
    const random = Play.kit.mulberry(482);
    const bridge = G(scene, -38, 0, crossing);
    bridge.name = 'Mill Bridge';
    Kit.showNearby(bridge, 85);
    const oak = '#96502d', pine = '#22544c', brass = '#e7b14f';
    // Planks, rivets and curved stringers share the same crown as the walkway.
    const width = .35;
    for (let i = 0; i < 40; i++) {
      const x = -7 + width * (i + .5), y = deck(x - 38);
      const pitch = Math.atan2(deck(x - 38 + width / 2) - deck(x - 38 - width / 2), width);
      B(bridge, ['#cc8654','#d89761','#bd794e','#cf8d5d'][i % 4],
        width / Math.cos(pitch) - .008, .2, 4.9, x, y - .092, 0).rotation.z = pitch;
      for (const s of [-1, 1]) {
        B(bridge, oak, .39, .36, .28, x, y - .27, s * 2.2).rotation.z = pitch;
        C(bridge, '#6d462f', .029, .032, .016, x, y + .014, s * 1.92, 6);
      }
    }
    const rails = [];
    for (const s of [-1, 1]) {
      const rail = G(bridge);
      const z = s * 2.27;
      rails.push({rail, z: crossing + z});
      for (let i = 0; i <= 8; i++) {
        const x = -7 + 1.75 * i, y = deck(x - 38);
        B(rail, pine, .24, 1.46, .24, x, y + .41, z);
        B(rail, brass, .29, .09, .29, x, y + 1.07, z);
        if (i % 4 === 0) {
          C(rail, pine, .1, .16, .24, x, y + 1.23, z);
          C(rail, '#ffda83', .16, .14, .38, x, y + 1.51, z);
          C(rail, pine, .05, .28, .2, x, y + 1.8, z, 6);
          S(rail, brass, .08, x, y + 1.93, z);
          B(rail, oak, .47, 2.4, .4, x, y - 1.42, z);
        } else S(rail, brass, .12, x, y + 1.19, z);
        if (!i) continue;
        const rise = y - deck(x - 39.75);
        for (const dy of [.4, .92]) {
          B(rail, dy > .5 ? '#b94f35' : pine, Math.hypot(1.75, rise), .14, .16,
            x - .875, y - rise / 2 + dy, z).rotation.z = Math.atan2(rise, 1.75);
        }
        for (const dx of [.48, .86, 1.24])
          B(rail, oak, .075, .51, .08, x - dx, y - rise * dx / 1.75 + .67, z);
      }
      for (let i = -7; i <= 7; i++) solids.push({x: i - 38, z: crossing + z, r: .29});
    }
    for (const z of [22.2, 28.8]) {
      for (let x = -42; x <= -34; x += 2) solids.push({x, z, r: 1.05});
    }
    // The deck is walkable ground, including the planks nearest the lens.
    // Only reveal() below can hide the railing that crosses the sightline.
    batchScenery(bridge, Kit.toon({vertexColors:true}));

    // A flowing strip with painterly Voronoi caustics, bank/waterfall foam ribbons,
    // Fresnel sky reflections, and mood-reactive sun/lantern glints.
    const points = [], colors = [], uvs = [], faces = [];
    const banks = G(scene);
    const rock = new T.DodecahedronGeometry(1, 0);
    const boulder = (x, y, z, size, tint) => {
      const stone = add(banks, rock, mat(tint), x, y, z);
      stone.scale.set(size, size * (.65 + random() * .45), size * .8);
      stone.rotation.set(random() * .6, random() * 6, random() * .4);
    };
    const colDeep = new T.Color('#339aa8'), colShallow = new T.Color('#b6f2cb'), colTmp = new T.Color();
    for (let i = 0; i <= 162; i++) {
      const z = 10 + i * .5, x = mid(z), r = radius(z);
      for (let j = -8; j <= 8; j++) {
        const u = j / 8;
        points.push(x + (r + 1) * u, water, z);
        colTmp.copy(colDeep).lerp(colShallow, Math.pow(Math.abs(u), 2.6));
        colors.push(colTmp.r, colTmp.g, colTmp.b);
        uvs.push(u, z / 7);
        if (j < 8 && i < 162) {
          const a = i * 17 + j + 8;
          faces.push(a, a + 17, a + 1, a + 1, a + 17, a + 18);
        }
      }
      // Rows of touching circles keep the shore, including the ends of
      // the bridge, continuous for both steering and tap-to-walk.
      if (i % 3 || z < 16 || z > 82 || Math.abs(z - crossing) < 4) continue;
      for (const side of [-1, 0, 1]) {
        const radius = Math.min(r * .42, Math.abs(z - crossing) - 2.2);
        solids.push({x: x + side * (r - radius), z, r: radius});
      }
      for (const side of [-1, 1]) {
        if (side < 0 && z > 32 && z < 40) continue;
        const sx = x + side * (r - .29 + random() * .46);
        boulder(sx, water + random() * .3, z, .56 + random() * .67, i % 2 ? '#807b68' : '#999279');
        if (random() < .42) continue;
        for (let k = 0; k < 9; k++) {
          const h = .55 + random() * .96, px = sx - side * random(), pz = z + random();
          const stem = C(banks, k % 2 ? '#8fa433' : '#557a36', .015, .054, h, px, water + h / 2, pz, 5);
          if (k % 3) stem.rotation.z = side * (.5 - random());
          else C(banks, '#8a502d', .055, .058, .3, px, water + h, pz, 6);
        }
      }
    }
    const surface = new T.BufferGeometry();
    surface.setAttribute('position', new T.Float32BufferAttribute(points, 3));
    surface.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    surface.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
    surface.setIndex(faces);
    surface.computeVertexNormals();
    const brookTime = { value: 0 };
    const brookMat = new T.MeshLambertMaterial({ vertexColors: true, emissive: '#0c2630' });
    composeShader(brookMat, 'mill-brook-water', shader => {
      shader.uniforms.uBrookTime = brookTime;
      shader.uniforms.valley = { value: Kit.paintedTexture('valley') };
      shader.uniforms.uCausticTex = { value: getCausticTexture() };
      bindAtmosphere(shader.uniforms);
      shader.vertexShader = `
        varying vec2 vBrookUv;
        varying vec3 vWorldPos;
      ` + shader.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        vBrookUv = uv;
        vWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
      `);
      shader.fragmentShader = `
        varying vec2 vBrookUv;
        varying vec3 vWorldPos;
        uniform float uBrookTime;
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uShadowTint;
        uniform vec3 uSunTint;
        uniform vec3 uHazeTint;
        uniform vec3 uSkyTint;
        uniform float uDusk;
        uniform sampler2D valley;
        uniform sampler2D uCausticTex;
        ${WATER_GLSL}
      ` + shader.fragmentShader
        .replace('#include <color_fragment>', `
          #include <color_fragment>
          float _t = uBrookTime;
          float _bankU = abs(vBrookUv.x);
          vec2 _wp = vWorldPos.xz;
          float _wA = sin(_wp.y * 2.4 - _t * 2.6 + sin(_wp.x * 1.9 + _t * 0.7));
          float _wB = cos(_wp.x * 3.1 + _wp.y * 1.7 - _t * 2.0);
          float _wave = _wA * 0.65 + _wB * 0.35;
          vec3 _wNorm = normalize(vec3(_wB * 0.14, 1.0, _wA * 0.14));

          // Depth/edge turquoise-to-emerald tinting modulated by mood.
          float _edge = smoothstep(0.42, 0.96, _bankU + _wave * 0.035);
          vec3 _deep = vec3(0.07, 0.42, 0.52);
          vec3 _mid = vec3(0.15, 0.58, 0.54);
          vec3 _shallow = vec3(0.42, 0.74, 0.54);
          vec3 _water = mix(mix(_deep, _mid, smoothstep(0.0, 0.55, _bankU)), _shallow, _edge);
          _water = mix(_water, _water * vec3(0.44, 0.58, 0.84), uDusk * 0.78);

          // Dual-layer scrolling Voronoi caustic light-web ribbons flowing downstream (+z).
          vec2 _caust = _causticWeb(uCausticTex, _wp * 0.44, _t, vec2(0.04, -0.58), vec2(-0.06, -0.34));
          vec3 _caustCol = mix(vec3(0.54, 0.96, 0.88), uSunTint * vec3(0.95, 0.96, 0.78), 0.35);
          _caustCol = mix(_caustCol, vec3(0.36, 0.58, 0.84), uDusk * 0.78);
          float _caustMask = (1.0 - _edge * 0.30);
          _water += _caustCol * (_caust.x * 0.14 + _caust.y * 0.28) * _caustMask;

          // Hand-drawn animated bank shoreline foam + waterfall plunge rings + current streaks.
          float _scallop = sin(_wp.y * 3.6 - _t * 2.4) * 0.045 + sin(_wp.y * 7.8 - _t * 3.6) * 0.02;
          float _bankFoam = smoothstep(0.80, 0.93, _bankU + _scallop);
          float _bankInner = smoothstep(0.68, 0.75, _bankU + _scallop) * (1.0 - smoothstep(0.75, 0.81, _bankU + _scallop))
            * smoothstep(0.1, 0.7, sin(_wp.y * 4.5 - _t * 3.1 + _bankU * 14.0));
          float _fallD = length(vec2(_wp.x + 38.0, _wp.y - 16.5));
          float _fallRing = smoothstep(0.55, 0.92, sin(_fallD * 6.5 - _t * 5.2 + _wave * 0.8))
            * (1.0 - smoothstep(1.6, 5.4, _fallD)) * smoothstep(0.4, 1.3, _fallD);
          float _fallPool = (1.0 - smoothstep(0.8, 2.5, _fallD)) * (0.65 + 0.35 * _caust.y);
          float _streakWave = sin(_wp.x * 5.2 + sin(_wp.y * 0.9 - _t * 1.8) * 2.2);
          float _currentLine = smoothstep(0.91, 0.985, _streakWave) * (1.0 - _edge)
            * smoothstep(0.25, 0.85, sin(_wp.y * 1.4 - _t * 2.6 + _wp.x * 2.0));
          float _foam = clamp(_bankFoam * 0.82 + _bankInner * 0.45 + _fallRing * 0.78 + _fallPool * 0.75 + _currentLine * 0.34, 0.0, 1.0);
          vec3 _foamCol = mix(vec3(0.94, 0.99, 0.96), uSunTint * vec3(1.0, 0.96, 0.88), 0.30);
          _foamCol = mix(_foamCol, vec3(0.64, 0.75, 0.90), uDusk * 0.78);
          _water = mix(_water, _foamCol, _foam * 0.76);
          diffuseColor.rgb = _water;
        `)
        .replace('#include <output_fragment>', `
          vec3 _ray = normalize(cameraPosition - vWorldPos);
          vec3 _dl = reflectedLight.directDiffuse;
          float _lit = clamp((_dl.r + _dl.g + _dl.b) / max(0.001, (diffuseColor.r + diffuseColor.g + diffuseColor.b) * 0.72), 0.0, 1.0);
          outgoingLight *= mix(uShadowTint, uSunTint, smoothstep(0.15, 0.78, _lit));

          // Sky Fresnel reflection modulated by uSkyTint & uHazeTint.
          float _fresnel = 0.07 + 0.34 * pow(1.0 - clamp(dot(_ray, _wNorm), 0.0, 1.0), 2.8);
          vec3 _sky = _skyReflect(valley, _ray, _wave, uSkyTint, uHazeTint, uDusk);
          outgoingLight = mix(outgoingLight, _sky, _fresnel * (1.0 - _foam * 0.68));

          // Crisp sun-glint sparkles + warm lantern sheen under Mill Bridge at dusk.
          outgoingLight += _waterGlints(uCausticTex, _ray, _wNorm, uSunDir, uSunTint, uDusk, vWorldPos.xz * 0.55, uBrookTime)
            * (1.0 - _foam * 0.5) * (0.14 + 0.86 * _lit);
          float _bridgeNear = 1.0 - smoothstep(1.5, 7.5, abs(vWorldPos.z - 25.5));
          float _lanternRipple = smoothstep(0.35, 0.95, sin(vWorldPos.z * 6.0 - uBrookTime * 2.8 + _wave * 1.4) * 0.5 + 0.5);
          outgoingLight += vec3(0.95, 0.66, 0.28) * (_bridgeNear * (0.14 + 0.22 * _lanternRipple) * uDusk * (1.0 - _foam * 0.5));
          // Keep hand-drawn foam crisp even in shaded channels.
          outgoingLight = mix(outgoingLight, _foamCol * mix(0.96, 0.72, uDusk), _foam * 0.28);
          #include <output_fragment>
        `)
        .replace('#include <fog_fragment>', `
          #ifdef USE_FOG
            float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
            float elevFade = 1.0 - smoothstep(1.5, 22.0, vWorldPos.y) * 0.35;
            vec3 viewRay = normalize(vWorldPos - cameraPosition);
            float sunAlign = pow(max(0.0, dot(viewRay, normalize(uSunDir))), 3.0);
            vec3 horizonHaze = mix(fogColor, uHazeTint, 0.22 + 0.28 * sunAlign);
            gl_FragColor.rgb = mix(gl_FragColor.rgb, horizonHaze, clamp(fogFactor * elevFade, 0.0, 1.0));
          #endif
        `);
    });
    const brook = add(scene, surface, brookMat);
    brook.castShadow = false;
    brook.receiveShadow = true;
    brook.name = 'Mill Brook';
    Kit.surfaceBatch(surface);
    Kit.anim(t => { brookTime.value = t; });

    // The spring falls between basalt columns into the head of the brook.
    solids.push({x:-38, z:14, r:2});
    for (let i = -4; i <= 4; i++) {
      const x = -38 + i * .95, z = 12 + .15 * i ** 2;
      const h = 3.4 - Math.abs(i) * .47 + random() * .43;
      C(banks, '#716e69', .86, 1.18, h + 2.7, x, (h - 2.7) / 2, z, 7);
      boulder(x, h, z, .86, '#63834c');
      solids.push({x, z, r: 1.18, tall:true});
    }
    for (const side of [-1,1]) {
      for (let i = 0; i < 12; i++) {
        const x = -38 + side * (2.2 + random() * 1.32);
        const z = 13.1 + i * .29, h = 2.1 - i * .31 + random() * .36;
        boulder(x,h,z,.73 + random() * .41, i%3 ? '#796c67' : '#5e6564');
        if (i%2) boulder(x,h + .49,z,.54,'#85a547');
      }
    }
    cascade(scene, random);
    const foam = G(scene, -38, water, 16.5);
    for (let i = -5; i <= 5; i++) {
      const x = i * .34;
      for (let j = 0; j < 3; j++) S(foam, j ? '#ddf6e6' : '#9de2d3', .25 + random() * .3, x * 1.4, 0, random() * 1.2, 1, .85, 1.4);
    }
    batchScenery(banks);
    // Only the merged meshes own their geometry. A lone stem can still
    // use a cached primitive shared with the other bank.
    for (const stones of banks.children) {
      if (stones.geometry?.attributes.color) Kit.surfaceBatch(stones.geometry);
    }
    batchScenery(foam);
    Kit.showNearby(foam, 60);
    Kit.anim(t => { foam.scale.y = 1 + Math.sin(t * 6) * .18; });
    // Cut away the near railing if it crosses the sightline to Tsuki.
    function reveal(eye, dog) {
      for (const {rail,z} of rails) {
        const t = (z - eye.z) / (dog.z - eye.z);
        const x = eye.x + (dog.x - eye.x) * t;
        rail.visible = !(t > 0 && t < 1 && Math.abs(x + 38) < 7.5);
      }
    }
    return {span: bridge, reveal};
  }
  function cascade(scene, random) {
    // Rows represent equal times since spilling over the lip. Gravity
    // stretches the painted streaks as the sheet descends and fans out.
    const sheet = new T.PlaneGeometry(1,1,50,22);
    const {position, uv} = sheet.attributes;
    const colors = [];
    const fallA = new T.Color('#65bcca'), fallB = new T.Color('#eeffeb'), fallTmp = new T.Color();
    for (let i = 0; i < position.count; i++) {
      const u = uv.getX(i) * 2 - 1, t = 1 - uv.getY(i);
      const lip = 3.42 - 1.14 * Math.abs(u) + .09 * Math.sin(u*12);
      const vein = .5 + .32 * Math.cos(19*u) + .18 * Math.sin(44*u);
      position.setXYZ(i, u * (1.92 + t * .49), lip + (water - lip) * t*t,
        12.1 + 4.72 * t + .35 * vein);
      fallTmp.copy(fallA).lerp(fallB, .72 * vein + .26 * t*t);
      colors.push(fallTmp.r,fallTmp.g,fallTmp.b);
    }
    sheet.setAttribute('color', new T.Float32BufferAttribute(colors,3));
    const [canvas, ink] = Play.kit.canvasOf(256,512);
    ink.fillStyle = '#fff';
    ink.fillRect(0,0,256,512);
    for (let i = 0; i < 150; i++) {
      const x = random() * 256, y = random() * 512;
      ink.fillStyle = i%3 ? '#5cacd857' : '#329da757';
      const w = 1 + random()*6, h = 15 + random()*135;
      for (const top of [y,y-512]) ink.fillRect(x,top,w,h);
    }
    const map = Kit.pixelTexture(canvas);
    map.wrapT = T.RepeatWrapping;
    const fallsMat = new T.MeshBasicMaterial({ map, vertexColors: true, side: T.DoubleSide });
    composeShader(fallsMat, 'mill-falls-mood', shader => {
      bindAtmosphere(shader.uniforms);
      shader.vertexShader = 'varying vec3 vWorldPos;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n vWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;',
      );
      shader.fragmentShader = `
        uniform vec3 uSunDir;
        uniform vec3 uSunTint;
        uniform vec3 uSkyTint;
        uniform vec3 uHazeTint;
        uniform float uDusk;
        varying vec3 vWorldPos;
      ` + shader.fragmentShader
        .replace('#include <output_fragment>', `
          vec3 _fallTint = mix(mix(vec3(1.0), uSunTint, 0.35) * mix(vec3(1.0), uSkyTint, 0.3), vec3(0.46, 0.58, 0.78), uDusk * 0.76);
          outgoingLight *= _fallTint;
          #include <output_fragment>
        `)
        .replace('#include <fog_fragment>', `
          #ifdef USE_FOG
            float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
            float elevFade = 1.0 - smoothstep(1.5, 22.0, vWorldPos.y) * 0.35;
            vec3 viewRay = normalize(vWorldPos - cameraPosition);
            float sunAlign = pow(max(0.0, dot(viewRay, normalize(uSunDir))), 3.0);
            vec3 horizonHaze = mix(fogColor, uHazeTint, 0.22 + 0.28 * sunAlign);
            gl_FragColor.rgb = mix(gl_FragColor.rgb, horizonHaze, clamp(fogFactor * elevFade, 0.0, 1.0));
          #endif
        `);
    });
    const falls = add(scene, sheet, fallsMat, -38);
    falls.name = 'Mill falls';
    falls.castShadow = false;
    const sprayMat = new T.MeshBasicMaterial({ color: '#e3fff5' });
    const sprayDay = new T.Color('#e3fff5'), sprayGolden = new T.Color('#ffeed0'), sprayDusk = new T.Color('#7894bd');
    const spray = new T.InstancedMesh(new T.IcosahedronGeometry(.05), sprayMat, 48);
    spray.raycast = () => {};
    const drop = new T.Object3D();
    falls.add(spray);
    let sprayInited = false;
    Kit.anim(t => {
      map.offset.y = t * .97;
      if (sprayInited && Kit.playerPos) {
        const dx = Kit.playerPos.x + 38, dz = Kit.playerPos.z - 16.5;
        if (dx * dx + dz * dz > 68 * 68) return;
      }
      sprayInited = true;
      const dusk = (window.Kit.atmosphere && window.Kit.atmosphere.uDusk) ? window.Kit.atmosphere.uDusk.value : 0;
      if (dusk < 0.4) sprayMat.color.copy(sprayDay).lerp(sprayGolden, dusk / 0.4);
      else sprayMat.color.copy(sprayGolden).lerp(sprayDusk, (dusk - 0.4) / 0.6);
      for (let i = 0; i < spray.count; i++) {
        const age = (i * .617 + t * (1.3 + (i%7) * .12)) % 1;
        const arc = 4 * age * (1 - age);
        drop.position.set(Math.sin(i*2.42) * (2.18 + age*.49),
          water + .15 + arc * (.43 + (i%5)*.13), 17 + age * (1.1 + .74 * Math.cos(i)));
        drop.scale.set(arc,1.47 * arc,arc);
        drop.updateMatrix();
        spray.setMatrixAt(i,drop.matrix);
      }
      spray.instanceMatrix.needsUpdate = true;
    });
  }
  // Carry the sky down into the water. Stylized Ghibli / Wind Waker Voronoi
  // caustics, hand-drawn shoreline & duck wake rings, Fresnel reflections, and sun glints.
  function pond(group, radius, ducks) {
    const time = {value:0};
    const swimmers = ducks.map(() => new T.Vector4());
    const surface = new T.MeshLambertMaterial({emissive:'#081e22'});
    composeShader(surface, 'mill-pond-water', shader => {
      shader.uniforms.lakeTime = time;
      shader.uniforms.ducks = {value:swimmers};
      shader.uniforms.valley = {value:Kit.paintedTexture('valley')};
      shader.uniforms.uCausticTex = {value:getCausticTexture()};
      shader.uniforms.radius = {value:radius};
      bindAtmosphere(shader.uniforms);
      shader.vertexShader = `
        varying vec2 pond;
        varying vec3 vWorldPos;
      ` + shader.vertexShader.replace(
        '#include <begin_vertex>', `
          #include <begin_vertex>
          pond = vec2(position.x, -position.y);
          vWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        `);
      shader.fragmentShader = `
        varying vec2 pond;
        varying vec3 vWorldPos;
        uniform vec4 ducks[3];
        uniform float lakeTime, radius;
        uniform vec3 uSunDir;
        uniform vec3 uShadowTint;
        uniform vec3 uSunTint;
        uniform vec3 uHazeTint;
        uniform vec3 uSkyTint;
        uniform float uDusk;
        uniform sampler2D valley;
        uniform sampler2D uCausticTex;
        ${WATER_GLSL}
      ` + shader.fragmentShader
        .replace('#include <color_fragment>', `
          #include <color_fragment>
          float _t = lakeTime, _x = pond.x, _z = pond.y;
          float _wA = sin(_z * 5.8 + _t * 1.65 + 1.5 * sin(_x * 2.1 - _t * 0.8));
          float _wB = cos(_x * 6.4 - _z * 4.9 + _t * 1.25 + sin(_z * 3.1));
          float _wave = _wA * 0.62 + _wB * 0.38;
          vec3 _wNorm = normalize(vec3(_wB * 0.13, 1.0, _wA * 0.13));

          float _rNorm = length(pond) / radius;
          float _bank = smoothstep(0.46, 0.98, _rNorm + _wave * 0.025);
          vec3 _deep = vec3(0.06, 0.39, 0.48);
          vec3 _mid = vec3(0.14, 0.55, 0.50);
          vec3 _shallow = vec3(0.40, 0.72, 0.48);
          vec3 _water = mix(mix(_deep, _mid, smoothstep(0.0, 0.58, _rNorm)), _shallow, _bank);
          _water = mix(_water, _water * vec3(0.44, 0.58, 0.84), uDusk * 0.78);

          // Dual-layer gently drifting Voronoi caustic light-web ribbons.
          vec2 _caust = _causticWeb(uCausticTex, pond * 1.05, _t, vec2(0.14, -0.11), vec2(-0.12, 0.16));
          vec3 _caustCol = mix(vec3(0.56, 0.98, 0.88), uSunTint * vec3(0.96, 0.98, 0.78), 0.38);
          _caustCol = mix(_caustCol, vec3(0.36, 0.58, 0.84), uDusk * 0.78);
          _water += _caustCol * (_caust.x * 0.14 + _caust.y * 0.32) * (1.0 - _bank * 0.25);

          // Animated hand-drawn shoreline lapping foam rings.
          float _ang = atan(_z, _x);
          float _scallop = sin(_ang * 9.0 + _t * 1.35) * 0.026 + sin(_ang * 17.0 - _t * 2.0) * 0.013;
          float _shoreD = 1.0 - _rNorm + _scallop;
          float _shoreBand = 1.0 - smoothstep(0.02, 0.11, _shoreD);
          float _shoreLap = smoothstep(0.60, 0.90, sin(_shoreD * 44.0 - _t * 2.8))
            * smoothstep(0.04, 0.09, _shoreD) * (1.0 - smoothstep(0.11, 0.24, _shoreD));
          float _foam = clamp(_shoreBand * 0.88 + _shoreLap * 0.58, 0.0, 1.0);

          // Delicate contact ripple rings around the 3 water lilies.
          vec2 _l0 = pond - vec2(1.2, 1.6);
          vec2 _l1 = pond - vec2(-1.6, 0.6);
          vec2 _l2 = pond - vec2(0.4, -1.9);
          float _ld = min(length(_l0), min(length(_l1), length(_l2)));
          float _lilyRing = smoothstep(0.75, 0.95, sin(_ld * 24.0 - _t * 2.2))
            * smoothstep(0.28, 0.38, _ld) * (1.0 - smoothstep(0.42, 0.78, _ld));
          _foam = clamp(_foam + _lilyRing * 0.38, 0.0, 1.0);

          // Duck-zone contact shading + local-frame trailing wake foam rings.
          for (int i = 0; i < 3; ++i) {
            vec2 _p = pond - ducks[i].xy;
            vec2 _dir = ducks[i].zw;
            vec2 _local = vec2(dot(_p, vec2(_dir.y, -_dir.x)), dot(_p, _dir)) / (i == 0 ? 1.0 : 0.6);
            float _r = length(_local * vec2(1.0, 0.62));
            _water *= 0.60 + 0.40 * smoothstep(0.10, 0.42, _r);
            float _trailing = 1.0 - smoothstep(-0.22, 0.34, _local.y);
            float _ring = sin(24.0 * (_r + _local.y * 0.24) - 4.8 * _t + 0.45 * _wave);
            float _duckFoam = smoothstep(0.78, 0.96, _ring) * (0.28 + _trailing * 0.85)
              * smoothstep(0.15, 0.24, _r) * (1.0 - smoothstep(0.28, 1.05, _r));
            _foam = clamp(_foam + _duckFoam * 0.88, 0.0, 1.0);
          }

          vec3 _foamCol = mix(vec3(0.95, 0.99, 0.96), uSunTint * vec3(1.0, 0.96, 0.88), 0.32);
          _foamCol = mix(_foamCol, vec3(0.66, 0.76, 0.92), uDusk * 0.76);
          _water = mix(_water, _foamCol, _foam * 0.78);
          diffuseColor.rgb = _water;
        `)
        .replace('#include <output_fragment>', `
          vec3 _ray = normalize(cameraPosition - vWorldPos);
          vec3 _dl = reflectedLight.directDiffuse;
          float _lit = clamp((_dl.r + _dl.g + _dl.b) / max(0.001, (diffuseColor.r + diffuseColor.g + diffuseColor.b) * 0.72), 0.0, 1.0);
          outgoingLight *= mix(uShadowTint, uSunTint, smoothstep(0.15, 0.78, _lit));

          // Sky Fresnel reflection modulated by uSkyTint & uHazeTint.
          float _fresnel = 0.06 + 0.30 * pow(1.0 - clamp(dot(_ray, _wNorm), 0.0, 1.0), 2.8);
          vec3 _sky = _skyReflect(valley, _ray, _wave, uSkyTint, uHazeTint, uDusk);
          outgoingLight = mix(outgoingLight, _sky, _fresnel * (1.0 - _foam * 0.72));

          // Crisp sun-glint sparkles + warm lantern/firefly reflection sheen at dusk.
          outgoingLight += _waterGlints(uCausticTex, _ray, _wNorm, uSunDir, uSunTint, uDusk, pond * 0.95, lakeTime)
            * (1.0 - _foam * 0.5) * (0.18 + 0.82 * _lit);
          outgoingLight += vec3(0.96, 0.70, 0.30) * ((_caust.y * 0.65 + _caust.x * 0.25) * 0.14 * uDusk * (1.0 - _foam * 0.6));
          outgoingLight = mix(outgoingLight, _foamCol * mix(0.96, 0.74, uDusk), _foam * 0.28);
          #include <output_fragment>
        `)
        .replace('#include <fog_fragment>', `
          #ifdef USE_FOG
            float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
            float elevFade = 1.0 - smoothstep(1.5, 22.0, vWorldPos.y) * 0.35;
            vec3 viewRay = normalize(vWorldPos - cameraPosition);
            float sunAlign = pow(max(0.0, dot(viewRay, normalize(uSunDir))), 3.0);
            vec3 horizonHaze = mix(fogColor, uHazeTint, 0.22 + 0.28 * sunAlign);
            gl_FragColor.rgb = mix(gl_FragColor.rgb, horizonHaze, clamp(fogFactor * elevFade, 0.0, 1.0));
          #endif
        `);
    });
    const water = new T.Mesh(new T.CircleGeometry(radius,72),surface);
    water.name = 'Duck pond';
    water.position.y = .05;
    water.rotation.x = -Math.PI / 2;
    water.receiveShadow = true;
    group.add(water);
    return t => {
      time.value = t;
      ducks.forEach(({position,rotation},i) => {
        swimmers[i].set(position.x,position.z,Math.sin(rotation.y),Math.cos(rotation.y));
      });
    };
  }
  return {shore, onBridge, deck, build, pond};
})();
