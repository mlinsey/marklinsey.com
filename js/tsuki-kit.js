// Building blocks for Tsuki's town: cel materials, painted surfaces, primitive
// shapes, common props and a registry of small animations.
window.Kit = (() => {
  'use strict';
  const T = window.THREE;
  const { mulberry, canvasOf, rect, disc, mix } = window.Play.kit;
  const { painting, line } = window.Paintings;
  const rand = mulberry(23);
  const isMobile = typeof window !== 'undefined' && !!window.matchMedia &&
    window.matchMedia('(pointer: coarse)').matches &&
    (window.matchMedia('(hover: none)').matches || Math.min(screen.width || innerWidth, screen.height || innerHeight) <= 900);
  const playerPos = new T.Vector3();
  const texAniso = isMobile ? 2 : 4;
  const ticks = []; // (t, dt) => void, run every frame
  const anim = (fn) => ticks.push(fn);
  const solids = []; // { x, z, r, tall } circles nobody can walk into

  // ---------- culling ----------

  // Does a sphere reach into the frustum? The loops below ask a few thousand times a frame.
  function sees({planes}, x, y, z, radius) {
    for (const {normal, constant} of planes) {
      if (normal.x * x + normal.y * y + normal.z * z + constant < -radius) return false;
    }
    return true;
  }

  // Draw many copies of one shape in a single call. The copies are sorted into ground
  // cells, and the buffer is repacked, nearest first, when a cell enters or leaves the view.
  // Each copy can name the patch it belongs to. The cells of a patch show while it is near.
  const packs = [];
  function packCopies(mesh, size, margin = 0, patches = null) {
    const {instanceMatrix, instanceColor, geometry, count: total} = mesh;
    const matrices = instanceMatrix.array, tints = instanceColor && instanceColor.array;
    if (!geometry.boundingSphere) geometry.computeBoundingSphere();
    const {center: {x: gx, y: gy, z: gz}, radius} = geometry.boundingSphere;
    const grid = new Map(), ids = new Map();
    for (let i = 0, m = 0; i < total; i++, m += 16) {
      const patch = patches && patches[i];
      if (!ids.has(patch)) ids.set(patch, ids.size);
      const key = (ids.get(patch) * 4096 + Math.floor(matrices[m + 12] / size) + 2048) * 4096 + Math.floor(matrices[m + 14] / size) + 2048;
      let cell = grid.get(key);
      if (!cell) grid.set(key, cell = {box: new T.Box3(), copies: [], patch});
      cell.copies.push(i);
      const x = matrices[m] * gx + matrices[m + 4] * gy + matrices[m + 8] * gz + matrices[m + 12];
      const y = matrices[m + 1] * gx + matrices[m + 5] * gy + matrices[m + 9] * gz + matrices[m + 13];
      const z = matrices[m + 2] * gx + matrices[m + 6] * gy + matrices[m + 10] * gz + matrices[m + 14];
      const scale = Math.max(matrices[m] ** 2 + matrices[m + 1] ** 2 + matrices[m + 2] ** 2,
        matrices[m + 4] ** 2 + matrices[m + 5] ** 2 + matrices[m + 6] ** 2,
        matrices[m + 8] ** 2 + matrices[m + 9] ** 2 + matrices[m + 10] ** 2) ** .5;
      const reach = radius * scale + margin, {min, max} = cell.box;
      min.set(Math.min(min.x, x - reach), Math.min(min.y, y - reach), Math.min(min.z, z - reach));
      max.set(Math.max(max.x, x + reach), Math.max(max.y, y + reach), Math.max(max.z, z + reach));
    }
    // Keep each cell's copies together, ready to go into the buffer in one piece.
    const cells = [...grid.values()];
    for (const cell of cells) {
      const {copies} = cell;
      Object.assign(cell, cell.box.getBoundingSphere(new T.Sphere()));
      cell.matrices = new Float32Array(copies.length * 16);
      if (tints) cell.tints = new Float32Array(copies.length * 3);
      copies.forEach((i, n) => {
        for (let k = 0; k < 16; k++) cell.matrices[n * 16 + k] = matrices[i * 16 + k];
        if (tints) for (let k = 0; k < 3; k++) cell.tints[n * 3 + k] = tints[i * 3 + k];
      });
    }
    instanceMatrix.setUsage(T.DynamicDrawUsage);
    if (tints) instanceColor.setUsage(T.DynamicDrawUsage);
    mesh.frustumCulled = false;
    packs.push((view, sunlit) => {
      const frustum = mesh.castShadow ? sunlit : view;
      let changed = false;
      for (const cell of cells) {
        const {x, y, z} = cell.center;
        const seen = sees(frustum, x, y, z, cell.radius) && (!cell.patch || cell.patch.near);
        if (seen !== cell.seen) changed = true;
        cell.seen = seen;
      }
      if (!changed) return;
      for (const cell of cells) cell.distance = cell.center.distanceToSquared(playerPos);
      cells.sort((a, b) => a.distance - b.distance);
      let count = 0;
      for (const cell of cells) {
        if (!cell.seen) continue;
        instanceMatrix.array.set(cell.matrices, count * 16);
        if (tints) instanceColor.array.set(cell.tints, count * 3);
        count += cell.copies.length;
      }
      mesh.count = count;
      mesh.visible = count > 0;
      for (const attr of [instanceMatrix, instanceColor]) {
        if (!attr || !count) continue;
        attr.updateRange.count = count * attr.itemSize;
        attr.needsUpdate = true;
      }
    });
  }

  // Which meshes can share a draw: those with the same shape and paint, or for shadows just the same shape.
  function sortMeshes(scene) {
    const painted = new Map(), casting = new Map(), fixed = new Map();
    const put = (map, key, node) => map.has(key) ? map.get(key).push(node) : map.set(key, [node]);
    scene.updateMatrixWorld();
    scene.traverse(node => {
      const {geometry, material} = node, paints = [].concat(material || []);
      if (node.isInstancedMesh && node.userData.still) put(fixed, [geometry.id, material.id, node.castShadow, node.receiveShadow, !!node.instanceColor].join(), node);
      if (!node.isMesh || node.isInstancedMesh || node.isSkinnedMesh || node.renderOrder || !rigid(node.matrixWorld) ||
          paints.some(paint => paint.transparent || paint.isShaderMaterial || paint.side !== paints[0].side)) return;
      // Few props have cards or cloth. Leave those alone, because each needs another shader.
      if (material.isMeshLambertMaterial || material.side === T.FrontSide && !(material.isMeshBasicMaterial && material.map)) {
        put(painted, [geometry.id, material.id, node.receiveShadow].join(), node);
      }
      if (node.castShadow) put(casting, [geometry.id, paints[0].alphaTest > 0 ? paints[0].uuid : paints[0].side].join(), node);
    });
    return {fixed, painted, casting};
  }
  // Instance even a single skinned wall or merged batch, so its paint needs only one shader.
  function worthInstancing(nodes) {
    const {isMeshToonMaterial, map, vertexColors, userData} = nodes[0].material;
    return nodes.length > 2 || isMeshToonMaterial && !userData.groundAO && (map && !vertexColors || userData.cutaway);
  }
  // Plain copies get a white tint, so the shader of the tinted ones draws them too.
  const tinted = ({isMeshToonMaterial, vertexColors}) => isMeshToonMaterial && !vertexColors;
  // Draw the finished scene in few calls. Meshes that share a shape and a paint become copies in
  // one instanced draw, and shadow casters only have to share the shape. The originals move to
  // layer 1, where the renderer skips them, so they can still be animated, hidden and picked.
  // Layer 2 holds the casters that only the sun sees. Instanced props marked userData.still never
  // move, so they are packed once.
  function batchScene(scene, sun) {
    const batches = [], group = G(scene), {fixed, painted, casting} = sortMeshes(scene);
    const batch = (nodes, casts, geometry = nodes[0].geometry) => {
      const {receiveShadow} = nodes[0], [material] = [].concat(nodes[0].material);
      const mesh = new T.InstancedMesh(geometry, material, nodes.length);
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      if (nodes.length === 1) mesh.setMatrixAt(0, new T.Matrix4());
      mesh.castShadow = casts;
      mesh.receiveShadow = receiveShadow;
      mesh.raycast = () => {};
      mesh.layers.set(casts ? 2 : 0);
      group.add(mesh);
      if (!nodes[0].geometry.boundingSphere) nodes[0].geometry.computeBoundingSphere();
      const {center: {x, y, z}, radius} = nodes[0].geometry.boundingSphere;
      batches.push({mesh, material, x, y, z, radius, copies: nodes.map(node => {
        const line = [];
        for (let at = node; at; at = at.parent) line.push(at);
        return {node, line, e: node.matrixWorld.elements};
      })});
    };
    const shown = node => {
      for (let at = node; at; at = at.parent) if (!at.visible) return false;
      return true;
    };
    for (const nodes of fixed.values()) {
      const {geometry, material, castShadow, receiveShadow, instanceColor} = nodes[0];
      const copies = nodes.flatMap(node => Array.from({length: node.count}, (_, i) => [node, i]));
      const matrix = new T.Matrix4(), tint = new T.Color();
      const patches = new Map(nodes.map(node => [node, {get near() { return shown(node); }}]));
      for (const casts of castShadow ? [false, true] : [false]) {
        const mesh = new T.InstancedMesh(geometry, material, copies.length);
        copies.forEach(([node, i], n) => {
          node.getMatrixAt(i, matrix);
          mesh.setMatrixAt(n, matrix.premultiply(node.matrixWorld));
          if (!instanceColor || casts) return;
          node.getColorAt(i, tint);
          mesh.setColorAt(n, tint);
        });
        mesh.castShadow = casts;
        mesh.receiveShadow = receiveShadow;
        mesh.raycast = () => {};
        mesh.layers.set(casts ? 2 : 0);
        group.add(mesh);
        packCopies(mesh, 16, 0, copies.map(([node]) => patches.get(node)));
      }
      for (const node of nodes) {
        node.layers.set(1);
        node.castShadow = false;
      }
    }
    for (const nodes of painted.values()) {
      if (!worthInstancing(nodes)) continue;
      batch(nodes, false);
      for (const node of nodes) node.layers.set(1);
    }
    for (const nodes of casting.values()) {
      const {geometry, userData: {casts}} = nodes[0];
      let shape = geometry;
      if (casts) {
        shape = new T.BufferGeometry().setAttribute('position', geometry.attributes.position).setIndex(geometry.index);
        shape.setDrawRange(0, casts);
      }
      batch(nodes, true, shape);
      for (const node of nodes) node.castShadow = false;
    }
    const plain = [];
    scene.traverse(node => {
      if (node.isInstancedMesh && !node.castShadow && !node.instanceColor && tinted(node.material)) plain.push(node);
    });
    const white = new T.InstancedBufferAttribute(new Float32Array(3 * Math.max(1, ...plain.map(node => node.instanceMatrix.count))).fill(1), 3);
    for (const node of plain) node.instanceColor = white;
    const view = new T.Frustum(), projection = new T.Matrix4();
    // The renderer lists the meshes in view, then aims the sun and lists the casters. Both lists
    // go by the layers of the camera, so open layer 2 in between.
    const {shadow} = sun, aim = shadow.updateMatrices;
    let eye;
    shadow.updateMatrices = light => {
      aim.call(shadow, light);
      eye.layers.enable(2);
    };
    scene.onBeforeRender = (_, __, camera) => {
      eye = camera;
      shadow.updateMatrices(sun);
      camera.layers.disable(2);
      view.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      const sunlit = shadow.getFrustum();
      for (const pack of packs) pack(view, sunlit);
      for (const {mesh, material, x, y, z, radius, copies} of batches) {
        const frustum = mesh.castShadow ? sunlit : view, matrices = mesh.instanceMatrix.array;
        let count = 0, changed = false;
        next: for (const {node, line, e} of copies) {
          const scale = Math.sqrt(Math.max(e[0] * e[0] + e[1] * e[1] + e[2] * e[2],
            e[4] * e[4] + e[5] * e[5] + e[6] * e[6], e[8] * e[8] + e[9] * e[9] + e[10] * e[10]));
          if (!sees(frustum, e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13],
            e[2] * x + e[6] * y + e[10] * z + e[14], radius * scale)) continue;
          for (const at of line) if (!at.visible) continue next;
          if (!mesh.castShadow) {
            // An exhibit that lights up swaps its paint. Let it draw itself until it changes back.
            node.layers.set(node.material === material ? 1 : 0);
            if (node.material !== material) continue;
          }
          // A lone copy can place the mesh itself, which is more exact and needs no upload.
          if (copies.length === 1) mesh.matrixWorld.fromArray(e);
          else for (let k = 0; k < 16; k++) {
            const value = Math.fround(e[k]);
            if (matrices[count * 16 + k] === value) continue;
            matrices[count * 16 + k] = value;
            changed = true;
          }
          count++;
        }
        mesh.count = count;
        mesh.visible = count > 0;
        if (!changed) continue;
        mesh.instanceMatrix.updateRange.count = count * 16;
        mesh.instanceMatrix.needsUpdate = true;
      }
    };
  }
  // Instancing rebuilds normals from the matrix, which must not shear or mirror.
  function rigid(matrix) {
    const [a, b, c, , d, e, f, , g, h, i] = matrix.elements;
    const x = Math.hypot(a, b, c), y = Math.hypot(d, e, f), z = Math.hypot(g, h, i);
    return matrix.determinant() > 0 && Math.abs(a * d + b * e + c * f) < 1e-4 * x * y &&
      Math.abs(d * g + e * h + f * i) < 1e-4 * y * z && Math.abs(g * a + h * b + i * c) < 1e-4 * z * x;
  }

  // ---------- materials ----------

  const cache = new Map();
  const memo = (key, make) => {
    if (!cache.has(key)) cache.set(key, make());
    return cache.get(key);
  };
  // On a first visit every different piece of shader code costs about a tenth of a second. So let
  // materials share theirs where the picture is the same: missing vertex colours are white, a
  // one-sided material only ever shows its front, and the town has no light probes.
  for (const [chunk, from, to] of [
    ['color_pars_vertex', /#elif.*/, '#else'], ['color_vertex', /#elif.*/, '#else'],
    ['color_pars_fragment', /#elif.*/, '#else'], ['color_fragment', /#elif.*/, '#else'],
    ['normal_fragment_begin', '#ifdef DOUBLE_SIDED', '#if 1'],
    ['lights_fragment_begin', 'irradiance += getLightProbeIrradiance( lightProbe, geometry.normal );', ''],
  ]) T.ShaderChunk[chunk] = T.ShaderChunk[chunk].replace(from, to);
  // A shadow needs the painting only where it has holes.
  Object.defineProperty(T.MeshDepthMaterial.prototype, 'map', {
    get() { return this.alphaTest > 0 ? this.painting : null; },
    set(painting) { this.painting = painting; },
  });
  const atmosphere = {
    uTime: { value: 0 },
    uSunDir: { value: new T.Vector3(-40, 43, -10).normalize() },
    uShadowTint: { value: new T.Color(0.76, 0.85, 1.06) },
    uSunTint: { value: new T.Color(1.06, 1.02, 0.93) },
    uRimColor: { value: new T.Color(0.20, 0.17, 0.11) },
    uHazeTint: { value: new T.Color(0.97, 0.91, 0.78) },
    uSkyTint: { value: new T.Color(1.0, 1.0, 1.0) },
    uDusk: { value: 0.0 },
    uSunbeam: { value: 0.65 },
    uHaloBoost: { value: 1.0 },
  };
  anim(t => { atmosphere.uTime.value = t; });

  function composeShader(material, key, hook) {
    const prev = material.onBeforeCompile;
    const prevKey = material.customProgramCacheKey;
    material.customProgramCacheKey = () => (prevKey ? prevKey.call(material) + '|' : '') + key;
    material.onBeforeCompile = (shader, renderer) => {
      if (prev) prev.call(material, shader, renderer);
      hook(shader, renderer);
    };
    return material;
  }

  // Four broad values with a narrow transition at each boundary to keep moving
  // silhouettes clean. The cool hemisphere light remains visible in cast shadow.
  const shades = new Uint8Array(128 * 4);
  for (let i = 0; i < 128; i++) {
    const level = i < 45 ? 18 : i < 73 ? 76 : i < 102 ? 176 : 248;
    shades.set([level, level, level, 255], i * 4);
  }
  const ramp = new T.DataTexture(shades, 128, 1, T.RGBAFormat);
  ramp.minFilter = ramp.magFilter = T.LinearFilter;
  ramp.needsUpdate = true;
  const toon = (options = {}, extra = null) => {
    const cfg = (options && typeof options === 'object' && !options.isColor)
      ? options
      : { color: options, ...(extra || {}) };
    const { rim = 0.85, cloudShadow = 0.42, bounce = 0.42, fogScale = 1.0, groundAO = false, plain = false, ...matOpts } = cfg;
    const material = new T.MeshToonMaterial({ ...matOpts, gradientMap: ramp });
    const aoCfg = groundAO
      ? (typeof groundAO === 'object'
        ? { height: groundAO.height ?? 0.45, strength: groundAO.strength ?? 0.30, minY: groundAO.minY ?? -0.5 }
        : { height: typeof groundAO === 'number' ? groundAO : 0.45, strength: 0.30, minY: -0.5 })
      : null;
    if (aoCfg) material.userData.groundAO = aoCfg;
    return composeShader(material, aoCfg ? 'toon-grade-ao' : 'toon-grade', shader => {
      shader.uniforms.uTime = atmosphere.uTime;
      shader.uniforms.uSunDir = atmosphere.uSunDir;
      shader.uniforms.uShadowTint = atmosphere.uShadowTint;
      shader.uniforms.uSunTint = atmosphere.uSunTint;
      shader.uniforms.uRimColor = atmosphere.uRimColor;
      shader.uniforms.uHazeTint = atmosphere.uHazeTint;
      shader.uniforms.uSkyTint = atmosphere.uSkyTint;
      shader.uniforms.uDusk = atmosphere.uDusk;
      shader.uniforms.uRim = { value: rim };
      shader.uniforms.uCloudShadow = { value: cloudShadow };
      shader.uniforms.uBounce = { value: bounce };
      shader.uniforms.uFogScale = { value: fogScale };
      shader.uniforms.uFogLift = { value: plain ? 0 : .35 };
      // Ungraded paint: the same shader with nothing to add.
      if (plain) {
        shader.uniforms.uShadowTint = shader.uniforms.uSunTint = { value: new T.Color('#ffffff') };
        shader.uniforms.uRim = shader.uniforms.uCloudShadow = shader.uniforms.uBounce = { value: 0 };
        shader.uniforms.uHazeTint = shader.uniforms.fogColor;
      }
      if (aoCfg) {
        shader.uniforms.uGroundAOHeight = { value: aoCfg.height };
        shader.uniforms.uGroundAOStrength = { value: aoCfg.strength };
        shader.uniforms.uGroundAOMinY = { value: aoCfg.minY };
      }
      shader.vertexShader = (aoCfg
        ? 'uniform float uGroundAOMinY;\nvarying vec3 vWorldPos;\nvarying float vGroundH;\n'
        : 'varying vec3 vWorldPos;\n') + shader.vertexShader.replace(
        '#include <project_vertex>', `
          #include <project_vertex>
          vec4 _wp = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            _wp = instanceMatrix * _wp;
          #endif
          vWorldPos = (modelMatrix * _wp).xyz;
          ${aoCfg ? `
          float _aoSy = length(modelMatrix[1].xyz);
          #ifdef USE_INSTANCING
            _aoSy *= length(instanceMatrix[1].xyz);
          #endif
          vGroundH = (transformed.y - uGroundAOMinY) * _aoSy;
          ` : ''}
        `);
      shader.fragmentShader = `
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uShadowTint;
        uniform vec3 uSunTint;
        uniform vec3 uRimColor;
        uniform vec3 uHazeTint;
        uniform vec3 uSkyTint;
        uniform float uDusk;
        uniform float uRim;
        uniform float uCloudShadow;
        uniform float uBounce;
        uniform float uFogScale, uFogLift;
        ${aoCfg ? 'uniform float uGroundAOHeight;\nuniform float uGroundAOStrength;\nvarying float vGroundH;\n' : ''}
        varying vec3 vWorldPos;
      ` + shader.fragmentShader
        .replace('#include <output_fragment>', `
          vec3 _dl = reflectedLight.directDiffuse;
          float _lit = clamp((_dl.r + _dl.g + _dl.b) / max(0.001, (diffuseColor.r + diffuseColor.g + diffuseColor.b) * 0.72), 0.0, 1.0);
          outgoingLight *= mix(uShadowTint, uSunTint, smoothstep(0.15, 0.78, _lit));
          vec3 _vd = normalize(vViewPosition);
          float _fr = pow(1.0 - clamp(abs(dot(normal, _vd)), 0.0, 1.0), 3.0);
          float _worldNy = (vec4(normal, 0.0) * viewMatrix).y;
          // Sunlit ground, and lamplit ground at dusk, throws warm light back up onto walls in the shade.
          outgoingLight += diffuseColor.rgb * vec3(1.0, 0.80, 0.55) * (uBounce * (1.0 - smoothstep(0.15, 0.78, _lit))
            * (1.0 - smoothstep(0.3, 0.9, _worldNy)) * (1.0 - smoothstep(-1.0, 9.0, vWorldPos.y)) * (1.0 - 0.45 * uDusk));
          float _skyUp = smoothstep(-0.25, 0.75, _worldNy);
          outgoingLight += (uRimColor * (0.35 + 0.65 * _lit) + (vec3(0.07, 0.12, 0.17) * uSkyTint) * _skyUp) * _fr * uRim;
          if (uCloudShadow > 0.001) {
            vec2 _cUv = vWorldPos.xz * 0.022 + vec2(uTime * 0.014, uTime * 0.008);
            float _cw1 = sin(_cUv.x * 2.1 + sin(_cUv.y * 1.7)) * 0.5 + 0.5;
            float _cw2 = cos(_cUv.x * 1.1 - _cUv.y * 2.3 + 1.4) * 0.5 + 0.5;
            float _cld = smoothstep(0.38, 0.86, _cw1 * 0.6 + _cw2 * 0.4);
            outgoingLight *= 1.0 - _cld * 0.13 * uCloudShadow * (0.35 + 0.65 * _lit) * (1.0 - 0.65 * uDusk);
          }
          ${aoCfg ? `
          float _aoH = smoothstep(0.0, max(0.001, uGroundAOHeight), max(0.0, vGroundH));
          float _aoFace = 1.0 - smoothstep(0.65, 0.95, _worldNy);
          float _aoAmt = (1.0 - _aoH) * uGroundAOStrength * _aoFace;
          outgoingLight *= mix(vec3(1.0), clamp(uShadowTint, 0.45, 0.95) * 0.58, _aoAmt);
          ` : ''}
          #include <output_fragment>
        `)
        .replace('#include <fog_fragment>', `
          #ifdef USE_FOG
            float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
            float elevFade = 1.0 - smoothstep(1.5, 22.0, vWorldPos.y) * uFogLift;
            vec3 viewRay = normalize(vWorldPos - cameraPosition);
            float sunAlign = pow(max(0.0, dot(viewRay, uSunDir)), 3.0);
            vec3 horizonHaze = mix(fogColor, uHazeTint, 0.22 + 0.28 * sunAlign);
            gl_FragColor.rgb = mix(gl_FragColor.rgb, horizonHaze, clamp(fogFactor * elevFade * uFogScale, 0.0, 1.0));
          #endif
        `);
    });
  };
  function applyGroundAO(mesh, height = 0.45, strength = 0.30) {
    if (!mesh || !mesh.geometry) return mesh;
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    const minY = mesh.geometry.boundingBox ? mesh.geometry.boundingBox.min.y : -0.5;
    const apply = m => {
      if (!m || !m.isMeshToonMaterial || m.userData.groundAO) return m;
      const cloned = m.clone();
      cloned.onBeforeCompile = m.onBeforeCompile;
      cloned.customProgramCacheKey = m.customProgramCacheKey;
      cloned.userData = { ...m.userData, groundAO: { height, strength, minY } };
      return composeShader(cloned, 'ground-ao', shader => {
        shader.uniforms.uGroundAOHeight = { value: height };
        shader.uniforms.uGroundAOStrength = { value: strength };
        shader.uniforms.uGroundAOMinY = { value: minY };
        shader.uniforms.uGroundShadowTint = atmosphere.uShadowTint;
        shader.vertexShader = 'uniform float uGroundAOMinY;\nvarying float vGroundH;\n' + shader.vertexShader.replace(
          '#include <project_vertex>', `
            #include <project_vertex>
            float _aoSy = length(modelMatrix[1].xyz);
            #ifdef USE_INSTANCING
              _aoSy *= length(instanceMatrix[1].xyz);
            #endif
            vGroundH = (transformed.y - uGroundAOMinY) * _aoSy;
          `);
        shader.fragmentShader = `
          uniform float uGroundAOHeight;
          uniform float uGroundAOStrength;
          uniform vec3 uGroundShadowTint;
          varying float vGroundH;
        ` + shader.fragmentShader.replace('#include <output_fragment>', `
          float _aoWny = (vec4(normal, 0.0) * viewMatrix).y;
          float _aoH = smoothstep(0.0, max(0.001, uGroundAOHeight), max(0.0, vGroundH));
          float _aoFace = 1.0 - smoothstep(0.65, 0.95, _aoWny);
          float _aoAmt = (1.0 - _aoH) * uGroundAOStrength * _aoFace;
          outgoingLight *= mix(vec3(1.0), clamp(uGroundShadowTint, 0.45, 0.95) * 0.58, _aoAmt);
          #include <output_fragment>
        `);
      });
    };
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(apply) : apply(mesh.material);
    return mesh;
  }
  // Open a soft-edged sightline through foreground scenery without moving
  // the visitor's camera. Ordered Bayer screen-door coverage keeps depth and shadows intact.
  const sightTarget = new T.Vector3();
  function cutaway(material) {
    if (material.userData.cutaway === material.uuid) return material;
    material.userData.cutaway = material.uuid; // A clone copies this but not the shader, so it is treated again.
    return composeShader(material, 'cutaway', shader => {
      shader.uniforms.dog = {value:sightTarget};
      shader.vertexShader = 'varying vec3 sight;\n' + shader.vertexShader.replace(
        '#include <project_vertex>', '#include <project_vertex>\n sight = mvPosition.xyz;');
      shader.fragmentShader = 'uniform vec3 dog; varying vec3 sight;\n' + shader.fragmentShader.replace(
        '#include <clipping_planes_fragment>', `
          #include <clipping_planes_fragment>
          float gap = sight.z - dog.z;
          if (dog.z < 0. && gap > .20) {
            float radius = length(sight.xy - dog.xy * (sight.z / dog.z));
            float cut = smoothstep(.20,.78,gap) * (1. - smoothstep(.63,1.46,radius));
            cut = max(cut, smoothstep(1.28,2.04,gap));
            vec2 _b = mod(floor(gl_FragCoord.xy), 4.0);
            float _b0 = mod(_b.x, 2.0) * 2.0 + mod(_b.y, 2.0);
            float _b1 = floor(_b.x * 0.5) * 2.0 + floor(_b.y * 0.5);
            float _m0 = _b0 < 0.5 ? 0.0 : _b0 < 1.5 ? 2.0 : _b0 < 2.5 ? 3.0 : 1.0;
            float _m1 = _b1 < 0.5 ? 0.0 : _b1 < 1.5 ? 2.0 : _b1 < 2.5 ? 3.0 : 1.0;
            float grain = (_m0 * 4.0 + _m1 + 0.5) / 16.0;
            if (grain < cut) discard;
          }
        `);
    });
  }
  const mat = (color) => memo('m' + color, () => {
    const material = toon({ color });
    material.userData.solid = true;
    return material;
  });
  // The WebP art is embedded so this static scene also opens directly from disk.
  // Materials share each painting's source straight away; only the first frame needs its pixels.
  const paintings = {};
  const sourceOf = name => paintings[name] || (paintings[name] = new T.Source(null));
  // WebGL decodes an <img> again, on the main thread, to upload it. Chrome and Firefox can decode
  // a bitmap in the background instead, already upside down because WebGL never flips one.
  const usesBitmaps = !!window.createImageBitmap && !/^((?!chrome|android).)*safari/i.test(navigator.userAgent);
  async function decode(url) {
    if (usesBitmaps) {
      const webp = new Blob([window.TownModels.decodeBase64(url.slice(url.indexOf(',') + 1))]);
      return createImageBitmap(webp, {imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none'});
    }
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  }
  const artReady = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.onload = resolve;
    script.onerror = reject;
    script.src = 'assets/tsuki-art.js';
    document.head.append(script);
  }).then(() => Promise.all(Object.entries(window.TsukiArt).map(async ([name, url]) => {
    sourceOf(name).data = await decode(url);
  })));
  // Share one uploaded Texture.source per painted image across different UV repeats.
  const paintedBase = (name) => memo('paint-base-' + name, () => {
    const texture = new T.Texture();
    texture.source = sourceOf(name);
    texture.flipY = !usesBitmaps;
    texture.wrapS = texture.wrapT = T.MirroredRepeatWrapping;
    if (name === 'slate' || name === 'masonry') texture.wrapT = T.RepeatWrapping;
    texture.anisotropy = texAniso;
    texture.needsUpdate = true;
    return texture;
  });
  const paintedTexture = (name, rx = 1, ry = 1) => memo(['paint', name, rx, ry].join(), () => {
    const base = paintedBase(name);
    if (rx === 1 && ry === 1) return base;
    const texture = base.clone();
    texture.repeat.set(rx, ry);
    return texture;
  });
  const seamlessSkyTexture = (name) => memo('sky-' + name, () => {
    const tex = new T.Texture();
    tex.wrapS = T.RepeatWrapping;
    tex.wrapT = T.ClampToEdgeWrapping;
    tex.magFilter = T.LinearFilter;
    tex.minFilter = T.LinearMipmapLinearFilter;
    tex.anisotropy = texAniso;
    tex.flipY = !usesBitmaps;
    // tsuki.js reports a failed download.
    artReady.then(() => {
      tex.image = seamlessSky(sourceOf(name).data);
      tex.needsUpdate = true;
    }, () => {});
    return tex;
  });
  function seamlessSky(img) {
    const W = img.width, H = img.height;
    const pad = Math.round(W * 0.22);
    const S = W - pad;
    const [c, g] = canvasOf(S, H);
    g.drawImage(img, pad, 0, S, H, 0, 0, S, H);
    const [seam, sg] = canvasOf(pad, H);
    sg.drawImage(img, 0, 0, pad, H, 0, 0, pad, H);
    sg.globalCompositeOperation = 'destination-in';
    const fade = sg.createLinearGradient(0, 0, pad, 0);
    fade.addColorStop(0, 'rgba(255,255,255,0)');
    fade.addColorStop(0.25, 'rgba(255,255,255,0.156)');
    fade.addColorStop(0.5, 'rgba(255,255,255,0.5)');
    fade.addColorStop(0.75, 'rgba(255,255,255,0.844)');
    fade.addColorStop(1, 'rgba(255,255,255,1)');
    sg.fillStyle = fade;
    sg.fillRect(0, 0, pad, H);
    g.drawImage(seam, S - pad, 0);
    return c;
  }
  const glow = (color) => memo('g' + color, () => new T.MeshBasicMaterial({ color }));
  const glass = (color, opacity = 0.4) => new T.MeshBasicMaterial({ color, transparent: true, opacity, side: T.DoubleSide, depthWrite: false, forceSinglePass: true });
  const asMat = c => (typeof c === 'string' ? mat(c) : c);
  const dark = (c, t = 0.2) => mix(c, '#1a1030', t);
  const light = (c, t = 0.25) => mix(c, '#ffffff', t);

  const pixelTexture = (c) => {
    const tex = new T.CanvasTexture(c);
    tex.magFilter = T.LinearFilter;
    tex.anisotropy = texAniso;
    return tex;
  };
  // 32x32 tiling wall and roof textures, tinted on request.
  const PAINT = {
    plaster(g, a, b) {
      rect(g, a, 0, 0, 32, 32);
      const wash = mulberry(271);
      for (let i = 0; i < 170; i++) {
        g.fillStyle = i % 3 ? dark(a, wash() * 0.046) : light(a, wash() * 0.16);
        g.beginPath();
        g.ellipse(wash() * 32, wash() * 32, 0.4 + wash() * 2, 0.13 + wash() * 0.5, -0.4, 0, Math.PI * 2);
        g.fill();
      }
      rect(g, b, 0, 0, 32, 1);
      rect(g, dark(b), 0, 1, 32, 1);
      rect(g, b, 0, 0, 1, 32);
      rect(g, light(b, 0.18), 1, 0, 1, 32);
    },
    stripe(g, a, b) {
      for (let x = 0; x < 4; x++) rect(g, x % 2 ? b : a, x * 8, 0, 8, 32);
      rect(g, dark(a, 0.2), 0, 29, 32, 3);
    },
    canvas(g, a, b) {
      rect(g, a, 0, 0, 32, 32);
      for (let i = 0; i < 4; i++) rect(g, b, 0, i * 8 + 7, 32, 1);
    },
  };
  const skin = (kind, a, b, rx = 1, ry = 1, groundAO = false) => memo([kind, a, b, rx, ry, groundAO ? 'ao' : ''].join(), () => {
    const source = { stone: 'masonry', brick: 'masonry', plank: 'oak', shingle: 'slate', cobble: 'paving' }[kind];
    // Walls that stand on the ground open up when Tsuki is behind them.
    const open = groundAO ? cutaway : paint => paint;
    if (source) return open(toon({ color: a, map: paintedTexture(source, rx, ry), groundAO }));
    const [c, g] = canvasOf(128, 128);
    g.scale(4, 4);
    PAINT[kind](g, a, b || dark(a, 0.25));
    const tex = pixelTexture(c);
    tex.wrapS = tex.wrapT = T.RepeatWrapping;
    tex.repeat.set(rx, ry);
    return open(toon({ map: tex, groundAO }));
  });
  // One-off pixel art on a flat material.
  const art = (w, h, draw, lit = true) => {
    const [c, g] = canvasOf(w, h);
    draw(g, c);
    const tex = pixelTexture(c);
    const material = lit
      ? windowGlow(toon({ map: tex, transparent: true, alphaTest: 0.5, side: T.DoubleSide, forceSinglePass: true }))
      : new T.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.5, side: T.DoubleSide, toneMapped: false, forceSinglePass: true });
    Object.assign(material.userData, { canvas: c, ctx: g, tex });
    return cutaway(material);
  };
  const text = (g, str, x, y, color, size = 9) => {
    g.font = 'bold ' + size + 'px monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = color;
    g.fillText(str, x, y);
  };
  // Shogi and xiangqi characters, outlined from the open Kaisei Tokumin font at 500 units to the em.
  // Looking for a system font that has them held up loading by 30 ms, and not every device has one.
  const glyphs = {
    '歩': 'M114 82Q87 119 54 146Q21 172 -19 193Q-47 207 -71 215Q-95 223 -126 229Q-142 232 -160 234Q-178 236 -195 236Q-197 236 -201 235Q-205 234 -205 231Q-205 228 -202 226Q-200 225 -198 224Q-188 220 -178 217Q-168 213 -158 210Q-114 193 -74 168Q-33 144 2 111Q36 78 60 35Q75 48 88 59Q102 70 114 82ZM-62 -13Q-77 13 -102 39Q-127 64 -157 83Q-186 102 -216 109H-217Q-218 110 -219 110Q-222 110 -224 108Q-226 107 -226 104Q-226 101 -223 98Q-212 88 -203 79Q-193 69 -184 58Q-166 37 -151 12Q-136 -12 -125 -38ZM225 -82Q225 -68 215 -60Q205 -51 190 -51H25V37Q25 57 20 72Q15 88 2 97Q-10 106 -34 106Q-40 106 -52 99Q-64 93 -76 84Q-88 75 -97 67Q-106 59 -106 56Q-106 53 -102 53Q-99 53 -98 53Q-86 57 -76 60Q-64 62 -54 62Q-44 62 -41 54Q-38 45 -38 38V-51H-234V-78H-146V-193H-85V-78H-38V-236H24V-166H92Q94 -177 102 -187Q112 -196 124 -196Q135 -196 146 -188Q157 -180 157 -169Q157 -155 147 -147Q138 -139 123 -139H24V-78H157Q158 -91 166 -102Q174 -112 190 -112Q203 -112 214 -103Q225 -95 225 -82ZM234 69Q234 83 224 90Q214 97 202 97Q192 97 182 94Q171 91 163 88Q126 74 99 50Q71 25 48 -7L110 -33Q122 -9 138 16Q154 40 173 59Q182 40 204 40Q216 40 225 49Q234 58 234 69Z',
    'と': 'M144 163Q144 177 136 185Q128 193 115 198Q102 202 87 204Q72 205 58 206Q44 206 36 206Q2 206 -32 201Q-65 197 -96 183Q-144 161 -144 109Q-144 85 -130 63Q-116 42 -95 25Q-74 8 -56 -4Q-66 -15 -72 -32Q-76 -48 -78 -66Q-80 -84 -80 -102Q-80 -120 -81 -135Q-83 -155 -90 -164Q-98 -173 -118 -176Q-118 -183 -109 -190Q-100 -196 -94 -198Q-86 -202 -77 -204Q-68 -206 -60 -206Q-33 -206 -23 -188Q-13 -171 -13 -147Q-13 -144 -13 -141Q-14 -138 -14 -135Q-16 -117 -17 -98Q-18 -79 -18 -61Q-18 -58 -18 -50Q-18 -42 -16 -36Q-14 -29 -12 -27Q-8 -29 2 -34Q12 -40 23 -46Q34 -53 42 -59Q50 -65 50 -68Q50 -73 44 -75Q39 -77 32 -78Q26 -78 22 -78Q26 -85 35 -89Q44 -94 55 -96Q66 -99 72 -99Q87 -99 100 -94Q114 -89 122 -78Q130 -68 130 -52Q130 -39 122 -32Q112 -24 101 -21Q80 -17 57 -13Q35 -9 14 -1Q14 7 8 14Q2 22 -6 22Q-14 22 -20 19Q-26 16 -32 13Q-48 19 -62 30Q-76 41 -85 55Q-94 70 -94 88Q-94 103 -85 112Q-76 120 -63 125Q-50 130 -36 132Q-22 133 -11 133Q8 133 28 132Q47 130 66 125Q70 123 76 121Q80 119 86 119Q98 119 111 124Q125 130 135 140Q144 149 144 163Z',
    '將': 'M-62 233H-123V38H-138Q-140 67 -148 96Q-155 126 -169 154Q-182 181 -202 202Q-205 206 -212 212Q-219 218 -227 223Q-234 228 -239 228Q-242 228 -244 226Q-245 224 -245 222Q-245 221 -245 220Q-245 219 -244 218L-243 215Q-233 196 -226 177Q-218 158 -213 137Q-207 113 -204 88Q-201 63 -201 38H-234V13H-123V-47H-211L-210 -194H-152V-73H-123V-217H-62ZM82 132Q82 136 79 139Q76 142 70 142Q67 142 54 136Q40 131 25 124Q9 117 -5 110Q-20 103 -26 100Q-22 97 -16 90Q-14 87 -11 83Q-8 79 -5 76Q1 69 7 63Q13 57 18 57Q24 57 34 66Q45 76 56 89Q67 102 74 114Q82 127 82 132ZM245 24Q245 38 235 44Q224 49 212 49H160V153Q160 173 156 192Q152 212 139 224Q126 237 100 237Q89 237 73 229Q57 221 43 211Q28 200 19 193Q19 193 18 192Q17 191 16 190Q14 188 14 186Q14 183 19 183H21Q27 184 34 185Q40 186 46 187Q53 188 59 189Q65 190 71 190Q88 190 93 178Q97 167 97 151V49H-47V25H97V-31H160V25H184Q186 15 194 6Q203 -2 215 -2Q225 -2 235 6Q245 14 245 24ZM215 -177Q213 -161 204 -143Q195 -124 183 -108Q171 -91 161 -81Q132 -52 99 -34Q66 -16 27 -3Q19 -1 7 2Q-5 6 -17 8Q-29 10 -38 10Q-40 10 -43 9Q-46 8 -46 5Q-46 2 -44 1Q-43 0 -41 -2Q-38 -3 -36 -4Q-34 -5 -32 -5Q-29 -6 -27 -7Q-25 -8 -23 -9Q-9 -15 5 -23Q19 -31 32 -41Q21 -45 10 -49Q-2 -53 -13 -58Q-16 -59 -16 -62Q-16 -63 -10 -68Q-5 -73 3 -80Q10 -86 16 -91Q23 -96 25 -96Q30 -96 35 -92Q40 -87 45 -82Q50 -77 54 -72Q58 -66 61 -63Q74 -73 84 -85Q74 -90 64 -94Q53 -99 42 -103Q40 -105 40 -107Q40 -107 40 -108Q40 -108 40 -109Q43 -112 50 -120Q58 -127 66 -133Q73 -140 76 -140Q81 -140 86 -136Q91 -131 95 -126Q99 -122 102 -117Q106 -112 108 -109Q114 -117 122 -130Q131 -144 133 -152H63Q50 -137 34 -122Q18 -106 0 -94Q-17 -82 -37 -75Q-40 -74 -45 -74Q-46 -74 -49 -74Q-52 -75 -52 -78Q-52 -81 -51 -82Q-50 -83 -48 -85Q-30 -105 -14 -130Q3 -156 16 -184Q30 -212 38 -237L105 -217Q101 -206 94 -196Q88 -187 82 -177Z',
    '帥': 'M-102 56H-159V175H-121Q-114 175 -110 169Q-106 163 -104 156Q-102 148 -102 141ZM-104 -125H-159V-38H-124Q-113 -38 -108 -49Q-104 -61 -104 -71ZM154 -100H124V112Q128 113 133 114Q139 116 143 116Q148 116 150 112Q152 108 153 103Q154 98 154 92Q154 86 154 83ZM-42 128Q-42 169 -60 184Q-78 198 -118 198H-217V-148H-166Q-158 -170 -152 -192Q-147 -214 -140 -236Q-133 -235 -127 -234Q-121 -233 -115 -231Q-109 -230 -103 -228Q-97 -227 -91 -226Q-88 -225 -85 -225Q-82 -224 -79 -223Q-75 -223 -72 -222Q-69 -221 -66 -220Q-61 -218 -61 -214Q-61 -211 -70 -202Q-78 -194 -89 -183Q-101 -172 -112 -162Q-122 -152 -127 -148H-45Q-45 -131 -46 -115Q-46 -98 -46 -81Q-46 -42 -64 -28Q-83 -14 -121 -14H-159V32H-43Q-43 55 -42 80Q-42 106 -42 128ZM217 93Q217 108 214 122Q211 136 201 145Q192 154 173 154Q157 154 146 146Q134 137 124 126V236H63V-100H37V149H-20V-124H63V-225H124V-124H217Z',
    '金': 'M69 -66Q50 -85 35 -106Q19 -128 5 -150Q2 -148 -3 -146Q-7 -144 -12 -142Q-17 -139 -21 -136Q-25 -134 -28 -131Q-29 -130 -30 -129Q-31 -128 -32 -126L-37 -120Q-41 -114 -46 -108Q-52 -102 -57 -96Q-70 -82 -83 -68Q-96 -54 -111 -42H52Q53 -58 69 -66ZM-65 183Q-65 192 -75 192Q-77 192 -80 190Q-83 188 -84 188Q-88 185 -91 182Q-94 179 -98 176Q-113 162 -130 150Q-146 138 -163 125Q-159 122 -151 117Q-143 111 -134 105Q-125 100 -117 95Q-109 90 -105 90Q-102 90 -100 91Q-97 92 -95 94Q-94 96 -91 104Q-87 113 -83 125Q-78 138 -74 150Q-70 162 -68 172Q-65 181 -65 183ZM150 118Q150 122 141 130Q133 139 120 149Q106 159 92 168Q78 178 66 184Q55 190 50 190Q43 190 43 184Q43 183 43 182Q44 180 44 179Q56 156 66 134Q76 111 86 86Q90 87 100 92Q110 96 122 102Q133 107 142 112Q150 116 150 118ZM244 -18Q244 -8 235 0Q227 8 217 8Q188 8 160 -3Q133 -13 110 -30Q105 -24 98 -20Q91 -16 83 -16H25V44H128Q128 32 137 23Q146 14 158 14Q170 14 179 23Q188 31 188 42Q188 54 180 61Q173 68 160 68H25V204H140Q141 190 150 180Q159 170 174 170Q187 170 198 179Q209 188 209 201Q209 215 199 223Q189 230 175 230H-215V204H-40V68H-195V44H-40V-16H-127V-26Q-136 -18 -150 -9Q-164 0 -180 10Q-197 19 -212 25Q-226 32 -236 32Q-238 32 -241 30Q-244 29 -244 27Q-244 24 -240 20L-239 19Q-226 6 -213 -5Q-200 -16 -188 -29Q-150 -71 -116 -124Q-82 -177 -61 -230L4 -206Q6 -205 7 -204Q9 -204 10 -203Q13 -202 13 -198Q13 -194 7 -185Q1 -176 -3 -170Q4 -174 17 -180Q30 -186 42 -190Q54 -194 57 -194Q61 -194 64 -192Q66 -189 68 -184Q91 -140 119 -97Q148 -54 189 -24Q191 -33 198 -40Q206 -46 216 -46Q228 -46 236 -37Q244 -28 244 -18Z',
  };
  const glyph = (g, name, x, y, color, size) => {
    g.save();
    g.translate(x, y);
    g.scale(size / 500, size / 500);
    g.fillStyle = color;
    g.fill(new Path2D(glyphs[name]));
    g.restore();
  };

  // ---------- shapes ----------

  function add(parent, geo, material, x = 0, y = 0, z = 0) {
    const m = new T.Mesh(geo, material);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }
  const geos = new Map();
  const geo = (key, make) => {
    if (!geos.has(key)) geos.set(key, make());
    return geos.get(key);
  };
  const UNIT = new T.BoxGeometry(1, 1, 1);
  const B = (g, c, w, h, d, x, y, z, ry = 0) => {
    const m = add(g, UNIT, asMat(c), x, y, z);
    m.scale.set(w, h, d);
    m.rotation.y = ry;
    return m;
  };
  const C = (g, c, rt, rb, h, x, y, z, sides = 8) => add(g, geo(['c', rt, rb, h, sides].join(), () => new T.CylinderGeometry(rt, rb, h, sides)), asMat(c), x, y, z);
  const S = (g, c, r, x, y, z, sx = 1, sy = 1, sz = 1) => {
    const m = add(g, geo('s' + r, () => new T.SphereGeometry(r, 16, 10)), asMat(c), x, y, z);
    m.scale.set(sx, sy, sz);
    return m;
  };
  // A strip of unlit bulbs in a single draw call, centered on the marquee.
  function bulbs(g, color, count, spacing, y, z) {
    const bulb = geo('bulb', () => new T.SphereGeometry(.062, 10, 6));
    const strip = new T.InstancedMesh(bulb, glow(color), count);
    const transform = new T.Matrix4();
    for (let i = 0; i < count; i++)
      strip.setMatrixAt(i, transform.makeTranslation((i - (count - 1)/2) * spacing, y, z));
    strip.userData.still = true;
    g.add(strip);
  }
  const N = (g, c, r, h, x, y, z, sides = 4) => {
    const m = add(g, geo(['n', r, h, sides].join(), () => new T.ConeGeometry(r, h, sides)), asMat(c), x, y, z);
    if (sides === 4) m.rotation.y = Math.PI / 4;
    return m;
  };
  const PL = (g, material, w, h, x, y, z, ry = 0) => {
    const m = add(g, geo('p' + w + ',' + h, () => new T.PlaneGeometry(w, h)), material, x, y, z);
    m.rotation.y = ry;
    m.castShadow = false;
    return m;
  };
  const R = (g, c, r, tubeR, x, y, z) => add(g, geo(['t', r, tubeR].join(), () => new T.TorusGeometry(r, tubeR, 8, 24)), asMat(c), x, y, z);
  const G = (parent, x = 0, y = 0, z = 0, ry = 0) => {
    const g = new T.Group();
    g.position.set(x, y, z);
    g.rotation.y = ry;
    parent.add(g);
    return g;
  };
  // Say that a group never moves on its own, so batchScenery can join it to its parent.
  const still = (group) => {
    group.userData.still = true;
    return group;
  };
  const prism = (w, h, d) => {
    const s = new T.Shape();
    s.moveTo(-w / 2, 0);
    s.lineTo(w / 2, 0);
    s.lineTo(0, h);
    s.closePath();
    const g = new T.ExtrudeGeometry(s, { depth: d, bevelEnabled: false });
    g.translate(0, 0, -d / 2);
    return g;
  };

  // ---------- parts of buildings ----------

  // Opposite faces of a block share their paint, so draw each pair together.
  const BLOCK = new T.BoxGeometry(1, 1, 1);
  BLOCK.clearGroups();
  for (let i = 0; i < 3; i++) BLOCK.addGroup(i * 12, 12, i);
  // A textured block whose front face sits at z = 0 unless told otherwise.
  function block(g, w, h, d, kind, a, b, x = 0, y = 0, z = 0) {
    const ao = y <= 0.05;
    const front = skin(kind, a, b, Math.max(1, Math.round(w / 2)), Math.max(1, Math.round(h / 2)), ao);
    const side = skin(kind, a, b, Math.max(1, Math.round(d / 2)), Math.max(1, Math.round(h / 2)), ao);
    const top = mat(dark(a, 0.15));
    const m = add(g, BLOCK, [side, top, front], x, y + h / 2, z - d / 2);
    m.scale.set(w, h, d);
    return m;
  }
  // A pitched roof. ridge 'x' shows its slope to the street, 'z' shows its gable.
  function roof(g, w, d, h, color, y, ridge = 'x', x = 0, z = 0) {
    const m = add(g, ridge === 'x' ? prism(d + 0.7, h, w + 0.7) : prism(w + 0.7, h, d + 0.7), skin('shingle', color, null, 0.42, 0.52), x, y, z - d / 2);
    const pos = m.geometry.attributes.position;
    const uv = m.geometry.attributes.uv;
    const norm = m.geometry.attributes.normal;
    for (let i = 0; i < pos.count; i++) {
      uv.setXY(i, Math.abs(norm.getZ(i)) > 0.9 ? pos.getX(i) : pos.getZ(i), pos.getY(i));
    }
    if (ridge === 'x') m.rotation.y = Math.PI / 2;
    const trim = dark(color, 0.25);
    if (ridge === 'x') {
      B(g, trim, w + 0.9, 0.16, 0.2, x, y + h, z - d / 2);
      B(g, trim, w + 0.8, 0.14, 0.14, x, y + 0.05, z + 0.36);
    } else {
      B(g, trim, 0.2, 0.16, d + 0.9, x, y + h, z - d / 2);
    }
    return m;
  }
  const hip = (g, w, d, h, color, y, x = 0, z = 0) => {
    const m = add(g, geo('hip', () => new T.ConeGeometry(0.7072, 1, 4).rotateY(Math.PI / 4)), skin('shingle', color, null, 6, 1), x, y + h / 2, z - d / 2);
    m.scale.set(w + 0.7, h, d + 0.7);
    return m;
  };
  // Arched glass, stone reveals and leadwork, drawn at sign resolution so
  // close approaches show the reflected sky and the bevel around the glass.
  const WINDOW = (frame, lit) => memo('win' + frame + lit, () => {
    const material = art(120, 144, g => {
      const arch = (x, y, w, h, r) => {
        g.beginPath();
        g.moveTo(x, y + h);
        g.lineTo(x, y + r);
        g.quadraticCurveTo(x + w * 0.1, y, x + w / 2, y);
        g.quadraticCurveTo(x + w * 0.9, y, x + w, y + r);
        g.lineTo(x + w, y + h);
        g.closePath();
        g.fill();
      };
      g.fillStyle = '#514946';
      arch(4, 3, 112, 130, 35);
      g.fillStyle = frame;
      arch(7, 4, 106, 123, 32);
      g.fillStyle = '#5b5248';
      arch(14, 12, 92, 109, 27);
      const pane = g.createLinearGradient(0, 16, 42, 120);
      pane.addColorStop(0, lit ? '#ffe5ab' : '#54838c');
      pane.addColorStop(0.53, lit ? '#ebbd78' : '#95c6c4');
      pane.addColorStop(1, lit ? '#ab7953' : '#546d72');
      g.fillStyle = pane;
      arch(18, 16, 84, 101, 23);
      g.save();
      g.clip();
      g.fillStyle = 'rgba(249,245,210,.27)';
      g.beginPath();
      g.moveTo(64, 12); g.lineTo(91, 12); g.lineTo(20, 104); g.lineTo(15, 80); g.fill();
      g.fillStyle = '#6a6055';
      g.fillRect(58, 12, 5, 112); g.fillRect(10, 52, 100, 5); g.fillRect(12, 86, 100, 4);
      g.fillStyle = light(frame);
      g.fillRect(57, 12, 2, 112); g.fillRect(10, 51, 100, 2);
      g.restore();
      rect(g, '#735844', 0, 127, 120, 11);
      rect(g, '#c8ae83', 0, 126, 120, 4);
    });
    material.userData.window = lit ? 1 : 0;
    return material;
  });
  // Every card has this shader, so doors and posters need no other. Only the windows ever glow.
  function windowGlow(material) {
    return composeShader(material, 'window-glow', shader => {
      const { window: lit } = material.userData;
      shader.uniforms.uWinTime = atmosphere.uTime;
      shader.uniforms.uWinDusk = lit === undefined ? { value: 0 } : atmosphere.uDusk;
      shader.uniforms.uWinLit = { value: lit || 0 };
      shader.vertexShader = 'varying vec2 vWinUv;\nvarying vec3 vWinWorld;\n' + shader.vertexShader.replace(
        '#include <project_vertex>', `
          #include <project_vertex>
          vWinUv = uv;
          vec4 _wwp = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            _wwp = instanceMatrix * _wwp;
          #endif
          vWinWorld = (modelMatrix * _wwp).xyz;
        `);
      shader.fragmentShader = `
        uniform float uWinTime;
        uniform float uWinDusk;
        uniform float uWinLit;
        varying vec2 vWinUv;
        varying vec3 vWinWorld;
      ` + shader.fragmentShader.replace('#include <output_fragment>', `
        if (uWinDusk > 0.005) {
          float _px = vWinUv.x * 120.0;
          float _py = (1.0 - vWinUv.y) * 144.0;
          float _inX = smoothstep(17.5, 20.5, _px) * (1.0 - smoothstep(99.5, 102.5, _px));
          float _inBot = 1.0 - smoothstep(114.5, 117.5, _py);
          vec2 _archD = vec2((_px - 60.0) / 41.5, (min(_py, 39.0) - 39.0) / 22.5);
          float _inArch = 1.0 - smoothstep(0.92, 1.02, dot(_archD, _archD));
          float _mullV = smoothstep(2.2, 4.4, abs(_px - 60.0));
          float _mullH1 = smoothstep(2.2, 4.4, abs(_py - 54.0));
          float _mullH2 = smoothstep(1.8, 3.6, abs(_py - 88.0));
          float _paneMask = _inX * _inBot * _inArch * _mullV * _mullH1 * _mullH2;
          float _revealMask = smoothstep(12.0, 18.0, _px) * (1.0 - smoothstep(102.0, 108.0, _px))
            * smoothstep(112.0, 120.0, _py) * (1.0 - smoothstep(125.0, 132.0, _py));
          float _winSeed = fract(sin(dot(floor(vWinWorld.xz * 0.5), vec2(12.9898, 78.233))) * 43758.5453);
          float _goldenRefl = smoothstep(0.06, 0.42, uWinDusk) * (1.0 - smoothstep(0.55, 0.95, uWinDusk));
          float _duskLamp = smoothstep(0.16, 0.88, uWinDusk);
          float _shimmer = 0.95 + 0.05 * sin(uWinTime * (1.9 + _winSeed * 0.8) + _winSeed * 6.2831);
          float _vGrad = clamp((_py - 20.0) / 96.0, 0.0, 1.0);
          float _centerWarm = 1.0 - clamp(length(vec2((_px - 60.0) / 48.0, (_py - 82.0) / 62.0)), 0.0, 1.0);
          vec3 _honeyTop = vec3(0.96, 0.58, 0.22);
          vec3 _honeyCore = vec3(1.26, 0.90, 0.42);
          vec3 _warmPane = mix(_honeyTop, _honeyCore, clamp(_vGrad * 0.55 + _centerWarm * 0.55, 0.0, 1.0));
          _warmPane *= (0.86 + 0.22 * _winSeed + 0.12 * uWinLit) * _shimmer;
          vec3 _goldPane = mix(vec3(0.92, 0.62, 0.34), vec3(1.12, 0.84, 0.48), 1.0 - _vGrad);
          outgoingLight = mix(outgoingLight, _goldPane, _paneMask * _goldenRefl * (0.34 + 0.22 * uWinLit));
          float _lampStrength = _duskLamp * (0.86 + 0.14 * uWinLit);
          outgoingLight = mix(outgoingLight, _warmPane, _paneMask * _lampStrength);
          outgoingLight += _warmPane * _paneMask * _duskLamp * (0.28 + 0.14 * uWinLit);
          outgoingLight += vec3(0.28, 0.17, 0.06) * _revealMask * _duskLamp;
        }
        #include <output_fragment>
      `);
    });
  }
  const win = (g, x, y, z = 0.04, ry = 0, s = 1, frame = '#fff6dc', lit = false) => {
    const m = PL(g, WINDOW(frame, lit), 0.95 * s, 1.07 * s, x, y, z, ry);
    return m;
  };
  const DOOR = color => memo('door' + color, () => art(96, 160, g => {
    rect(g, '#56463a', 0, 0, 96, 160);
    rect(g, light(color, 0.18), 3, 2, 90, 158);
    rect(g, dark(color, 0.27), 7, 6, 82, 154);
    rect(g, color, 11, 10, 74, 150);
    for (const y of [22, 92]) for (const x of [18, 51]) {
      rect(g, dark(color, 0.42), x, y, 27, 55);
      rect(g, light(color, 0.24), x + 2, y + 2, 24, 52);
      rect(g, dark(color, 0.08), x + 4, y + 4, 20, 48);
      g.strokeStyle = dark(color, 0.17);
      g.beginPath();
      g.moveTo(x + 8, y + 8); g.bezierCurveTo(x + 3, y + 21, x + 17, y + 32, x + 9, y + 46);
      g.stroke();
    }
    rect(g, '#614d33', 71, 74, 11, 16);
    g.fillStyle = '#e8c990';
    g.beginPath(); g.arc(76, 80, 4, 0, 2 * Math.PI); g.fill();
  }));
  const door = (g, x, color, z = 0.04, s = 1) => {
    PL(g, DOOR(color), 1.1 * s, 1.8 * s, x, 0.9 * s + 0.08, z);
    B(g, '#c9bfa8', 1.5 * s, 0.14, 0.5, x, 0.07, z + 0.2);
  };
  const awning = (g, w, x, y, z, a, b = '#ffffff') => {
    const pieces = Math.max(5, Math.round(w / .34)), vertices = [], colors = [];
    function triangle(a, b, c, tint) {
      vertices.push(...a, ...b, ...c);
      for (let k = 0; k < 3; k++) colors.push(tint.r, tint.g, tint.b);
    }
    for (let i = 0; i < pieces; i++) {
      const x0 = w * (i / pieces - .5), x1 = x0 + w / pieces;
      const tint = new T.Color(i % 2 ? b : a);
      const drape = t => [0.08 - .45*t - .13*Math.sin(t*Math.PI), .95*t];
      for (let j = 0; j < 6; j++) {
        const [y0,z0] = drape(j/6), [y1,z1] = drape((j+1)/6);
        triangle([x0,y0,z0],[x0,y1,z1],[x1,y1,z1],tint);
        triangle([x0,y0,z0],[x1,y1,z1],[x1,y0,z0],tint);
      }
      const [y0,z0] = drape(1), mid = (x0 + x1) / 2;
      triangle([x0,y0,z0],[x0,y0-.13,z0],[mid,y0-.22,z0+.025],tint);
      triangle([x0,y0,z0],[mid,y0-.22,z0+.025],[x1,y0,z0],tint);
      triangle([x1,y0,z0],[mid,y0-.22,z0+.025],[x1,y0-.13,z0],tint);
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(vertices,3));
    geo.setAttribute('color', new T.Float32BufferAttribute(colors,3));
    geo.computeVertexNormals();
    return add(g, geo, toon({vertexColors:true, side:T.DoubleSide}), x,y,z);
  };
  function chimney(g, x, y, z, smokes = true) {
    B(g, '#b0715a', 0.5, 1.2, 0.5, x, y, z);
    B(g, '#8a5a4a', 0.64, 0.14, 0.64, x, y + 0.62, z);
    if (!smokes) return;
    const vapor = memo('smoke', () => {
      const [canvas, ctx] = canvasOf(96,96);
      const fade = ctx.createRadialGradient(48,48,0,48,48,48);
      fade.addColorStop(0,'#fff9eb');
      fade.addColorStop(.48,'#ffefdae0');
      fade.addColorStop(1,'#ffeed900');
      ctx.fillStyle = fade;
      ctx.fillRect(0,0,96,96);
      return pixelTexture(canvas);
    });
    const puffs = Array.from({length:7}, () => {
      const puff = new T.Sprite(new T.SpriteMaterial({map:vapor, depthWrite:false}));
      g.add(puff);
      return puff;
    });
    let chimneyAnchor = null;
    anim(t => {
      if (chimneyAnchor) {
        const dx = chimneyAnchor.x - playerPos.x, dz = chimneyAnchor.z - playerPos.z;
        if (dx * dx + dz * dz > 75 * 75) return;
      } else {
        chimneyAnchor = new T.Vector3(x, y, z);
        g.localToWorld(chimneyAnchor);
      }
      puffs.forEach((p, i) => {
        const age = (t * .21 + i / puffs.length + Math.abs(x)) % 1;
        const drift = age * (1.45 + .62 * Math.sin(t * .96 - age * 6));
        p.position.set(x + drift, y + .72 + age * 3.26, z + age * Math.sin(t - age * 5) * .45);
        p.scale.setScalar(.44 + age * 1.55);
        p.material.opacity = .69 * Math.min(1, age * 13) * (1 - age) ** 1.5;
      });
    });
  }
  // The project's painting in a frame: every building wears one as its sign.
  function plaque(g, mark, w, x, y, z, ry = 0, frame = '#ffd15c') {
    const h = w * 0.75;
    const p = still(G(g, x, y, z, ry));
    // The alpha test cuts nothing. It gives the picture the shader of the lit windows and the clock.
    const picture = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map: pixelTexture(painting(mark)), alphaTest: 0.5 }));
    picture.position.z = 0.09;
    p.add(picture);
    const t = w * 0.085;
    B(p, frame, w + t * 2, t, 0.16, 0, h / 2 + t / 2, 0.02);
    B(p, dark(frame, 0.2), w + t * 2, t, 0.16, 0, -h / 2 - t / 2, 0.02);
    B(p, frame, t, h, 0.16, -w / 2 - t / 2, 0, 0.02);
    B(p, dark(frame, 0.2), t, h, 0.16, w / 2 + t / 2, 0, 0.02);
    B(p, '#3a2a2a', w, h, 0.06, 0, 0, 0);
    mark.sign = p;
    return p;
  }
  // The same, on its own post: for projects without a wall to hang it on.
  function easel(g, mark, x, z, ry = 0, w = 1.5) {
    const e = still(G(g, x, 0, z, ry));
    B(e, '#8a5a3a', 0.12, 1.5, 0.12, -w * 0.3, 0.75, -0.1).rotation.z = 0.1;
    B(e, '#8a5a3a', 0.12, 1.5, 0.12, w * 0.3, 0.75, -0.1).rotation.z = -0.1;
    B(e, '#8a5a3a', 0.12, 1.6, 0.12, 0, 0.75, -0.5).rotation.x = 0.4;
    plaque(e, mark, w, 0, 1.75, 0, 0, '#fff4d6').rotation.x = -0.1;
    return e;
  }

  // ---------- props ----------

  const crate = (g, x, z, s = 0.7, y = 0, c = '#b98a56') => {
    const m = add(g, UNIT, skin('plank', c, dark(c, 0.3)), x, y + s / 2, z);
    m.scale.setScalar(s);
    m.rotation.y = rand() * 0.6;
    return m;
  };
  const barrel = (g, x, z) => window.TownModels.place(g, 'CoopersBarrel', x, 0, z);
  const planter = (g, x, z, w = 1, blush = false) => {
    const box = window.TownModels.place(g, blush ? 'BlushBox' : 'GeraniumBox', x, 0, z);
    box.scale.x = w;
    if (isMobile) box.castShadow = false;
    return box;
  };
  const shrubLeaf = new T.IcosahedronGeometry(1, 1);
  const bush = (g, x, z, s = .6, c = '#849968') => {
    const count = 25;
    const tuft = new T.InstancedMesh(shrubLeaf, mat('#ffffff'), count);
    const transform = new T.Object3D();
    const base = new T.Color(c), sunlit = new T.Color('#c3bb80');
    // Phyllotactic spacing gives the clipped shrubs a scalloped silhouette.
    for (let i = 0; i < count; i++) {
      const level = (i + .5) / count, reach = s * .67 * Math.sqrt(1 - level * level);
      const theta = i * 2.39996;
      transform.position.set(x + Math.cos(theta) * reach, s * (.27 + level * .65), z + Math.sin(theta) * reach);
      transform.rotation.set(0, theta, .18 * Math.sin(theta));
      transform.scale.set(s * .43, s * .32, s * .39);
      transform.updateMatrix();
      tuft.setMatrixAt(i, transform.matrix);
      tuft.setColorAt(i, base.clone().lerp(sunlit, level * .42 + .09 * Math.cos(theta)).multiplyScalar(.85 + .15 * level));
    }
    tuft.castShadow = !isMobile;
    tuft.receiveShadow = true;
    tuft.userData.still = true;
    g.add(tuft);
  };
  const haloTexture = () => memo('lantern-halo-tex', () => {
    const [c, g] = canvasOf(128, 128);
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, 'rgba(255, 242, 198, 0.95)');
    grad.addColorStop(0.24, 'rgba(255, 192, 92, 0.55)');
    grad.addColorStop(0.56, 'rgba(255, 152, 54, 0.16)');
    grad.addColorStop(1, 'rgba(255, 120, 24, 0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    return pixelTexture(c);
  });
  const haloEntries = [];
  const haloMaterials = [];
  let haloAnimRegistered = false;
  let lastHaloBoost = -1;
  function ensureHaloAnim() {
    if (haloAnimRegistered) return;
    haloAnimRegistered = true;
    anim(t => {
      const boost = Math.max(0.2, atmosphere.uHaloBoost.value);
      const boostChanged = Math.abs(boost - lastHaloBoost) > 0.001;
      if (boostChanged) {
        lastHaloBoost = boost;
        const op = Math.min(1.0, 0.68 * Math.pow(boost, 0.65));
        const colBoost = 1 + Math.max(0, boost - 1) * 0.42;
        for (let i = 0; i < haloMaterials.length; i++) {
          const hm = haloMaterials[i];
          hm.mat.opacity = op;
          hm.mat.color.copy(hm.baseColor).multiplyScalar(colBoost);
        }
      }
      const sizeBoost = 1 + (boost - 1) * 0.42;
      const pulseAmp = 0.065 * (1 + Math.max(0, boost - 1) * 0.35);
      const px = playerPos.x, pz = playerPos.z;
      for (let i = 0; i < haloEntries.length; i++) {
        const e = haloEntries[i];
        const sp = e.sprite;
        if (!e.inited) {
          sp.getWorldPosition(e.wp);
          e.inited = true;
          sp.scale.setScalar(e.size * sizeBoost * (1 + pulseAmp * Math.sin(t * 2.8 + e.phase)));
          continue;
        }
        if (boostChanged) {
          sp.scale.setScalar(e.size * sizeBoost * (1 + pulseAmp * Math.sin(t * 2.8 + e.phase)));
          continue;
        }
        if (sp.parent && !sp.parent.visible) continue;
        const dx = e.wp.x - px, dz = e.wp.z - pz;
        if (dx * dx + dz * dz > 75 * 75) continue;
        sp.scale.setScalar(e.size * sizeBoost * (1 + pulseAmp * Math.sin(t * 2.8 + e.phase)));
      }
    });
  }
  function lanternHalo(size = 1.25, color = '#ffe59a', phase = 0) {
    ensureHaloAnim();
    const matHalo = memo('halo-' + color, () => {
      const baseColor = new T.Color(color);
      const m = new T.SpriteMaterial({
        map: haloTexture(), color: baseColor.clone(), blending: T.AdditiveBlending,
        depthWrite: false, transparent: true, opacity: 0.68, toneMapped: false,
      });
      haloMaterials.push({ mat: m, baseColor });
      lastHaloBoost = -1;
      return m;
    });
    const sprite = new T.Sprite(matHalo);
    sprite.raycast = () => {};
    sprite.scale.setScalar(size);
    haloEntries.push({ sprite, size, phase, wp: new T.Vector3(), inited: false });
    return sprite;
  }
  const lamp = (g, x, z, h = 2.6) => {
    const collar = h - .20;
    const post = window.TownModels.place(g, 'LanternStandard', x, 0, z);
    post.scale.y = collar / 1.97;
    const lantern = window.TownModels.place(g, 'StreetLantern', x, collar, z);
    if (isMobile) {
      post.castShadow = false;
      lantern.castShadow = false;
    }
    const halo = lanternHalo(1.25, '#ffe59a', x * 0.37 + z * 0.29);
    halo.position.set(x, collar + 0.28, z);
    g.add(halo);
    return lantern;
  };
  const bench = (g, x, z, ry = 0) => window.TownModels.place(g, 'GardenSeat', x, 0, z, ry);
  const books = (g, x, y, z, n = 4) => {
    for (let i = 0; i < n; i++) B(g, ['#e2433f', '#3b6fd6', '#ffd15c', '#5fb850', '#b48cff'][i % 5], 0.5 - (i % 2) * 0.06, 0.1, 0.36, x + (i % 2) * 0.03, y + 0.05 + i * 0.1, z, (i * 0.4) % 0.5);
  };
  // A waving flag on a pole.
  function flag(g, x, z, h, a, b, w = 1.1) {
    C(g, '#e9e2d2', 0.04, 0.05, h, x, h / 2, z, 6);
    S(g, '#ffd15c', 0.09, x, h + 0.05, z);
    const cloth = new T.PlaneGeometry(w, w * 0.6, 8, 1);
    cloth.translate(w / 2, 0, 0);
    const m = add(g, cloth, art(16, 10, (c) => {
      rect(c, a, 0, 0, 16, 10);
      rect(c, b, 0, 4, 16, 2);
      disc(c, b, 5, 5, 3);
    }), x, h - w * 0.36, z);
    const pos = cloth.attributes.position;
    let flagAnchor = null;
    anim((t) => {
      if (flagAnchor) {
        const dx = flagAnchor.x - playerPos.x, dz = flagAnchor.z - playerPos.z;
        if (dx * dx + dz * dz > 68 * 68) return;
      } else {
        flagAnchor = new T.Vector3();
        m.getWorldPosition(flagAnchor);
      }
      for (let i = 0; i < pos.count; i++) pos.setZ(i, Math.sin(pos.getX(i) * 5 - t * 5 + x) * 0.12 * pos.getX(i));
      pos.needsUpdate = true;
    });
    return m;
  }
  // A small painted board that swings from a bracket.
  function hangSign(g, x, y, z, draw, c = '#b98a56') {
    B(g, '#3a2a2a', 0.08, 0.08, 0.9, x, y + 0.42, z + 0.4);
    const s = G(g, x, y + 0.4, z + 0.7);
    const board = art(16, 14, (c2) => {
      rect(c2, dark(c, 0.3), 0, 0, 16, 14);
      rect(c2, c, 1, 1, 14, 12);
      draw(c2);
    });
    const m = PL(s, board, 0.7, 0.62, 0, -0.42, 0, Math.PI / 2);
    m.castShadow = true;
    B(s, '#3a2a2a', 0.03, 0.14, 0.03, 0, -0.06, -0.2);
    B(s, '#3a2a2a', 0.03, 0.14, 0.03, 0, -0.06, 0.2);
    anim((t) => { s.rotation.z = Math.sin(t * 1.7 + x * 3) * 0.14; });
    return s;
  }
  // Bunting on one or more strings, each running from [x0, y0, z0] to [x1, y1, z1].
  const pennants = (g, strings, n = 7, sag = 0.4, drop = .34) => {
    const colors = ['#e2433f', '#ffd15c', '#3b6fd6', '#7ee787', '#ff9bce'];
    const verts = [];
    const cols = [];
    const pts = [];
    for (const [x0, y0, z0, x1, y1, z1] of strings) {
      const at = (t) => new T.Vector3(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t - sag * 4 * t * (1 - t), z0 + (z1 - z0) * t);
      for (let i = 0; i < n; i++) {
        const a = at((i + 0.15) / n);
        const b = at((i + 0.85) / n);
        verts.push(a.x, a.y, a.z, b.x, b.y, b.z, (a.x + b.x) / 2, (a.y + b.y) / 2 - drop, (a.z + b.z) / 2);
        const c = new T.Color(colors[i % colors.length]);
        for (let k = 0; k < 3; k++) cols.push(c.r, c.g, c.b);
        pts.push(at(i / n), at((i + 1) / n));
      }
    }
    const geoF = new T.BufferGeometry();
    geoF.setAttribute('position', new T.Float32BufferAttribute(verts, 3));
    geoF.setAttribute('color', new T.Float32BufferAttribute(cols, 3));
    // The free corners follow a wave down the string. Rotate around the
    // sewn edge so the flags keep their length as they lift.
    const cloth = geoF.attributes.position;
    const pennantMesh = new T.Mesh(geoF, memo('pennant', () => new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide })));
    g.add(pennantMesh);
    g.add(new T.LineSegments(new T.BufferGeometry().setFromPoints(pts), memo('string', () => new T.LineBasicMaterial({ color: '#5a3a2a' }))));
    let anchors = null;
    anim(t => {
      const start = !anchors;
      anchors = anchors || strings.map(([x0, y0, z0, x1, y1, z1]) =>
        g.localToWorld(new T.Vector3((x0 + x1) * 0.5, (y0 + y1) * 0.5, (z0 + z1) * 0.5)));
      strings.forEach(([x0, , z0, x1, , z1], s) => {
        const dx = anchors[s].x - playerPos.x, dz = anchors[s].z - playerPos.z;
        if (!start && dx * dx + dz * dz > 68 * 68) return;
        const heading = Math.atan2(z1 - z0, x1 - x0), first = s * n * 3;
        for (let i = 2; i < n * 3; i += 3) {
          const wind = .28 + .38 * Math.sin(t*2.3 - i*.44 + x0) + .14 * Math.sin(t*5.7 - i*.6);
          const sway = Math.sin(wind) * drop, k = first + i;
          cloth.setXYZ(k,verts[k*3] - sway * Math.sin(heading),
            verts[k*3+1] + drop * (1-Math.cos(wind)),verts[k*3+2] + sway * Math.cos(heading));
        }
        cloth.needsUpdate = true;
      });
    });
  };

  // Join [geometry, matrix, tint] parts into one geometry. The matrix places a part and the tint
  // paints all of it. Both are optional.
  function fuse(parts) {
    const [[first, placed, tinted]] = parts, whole = new T.BufferGeometry(), turn = new T.Matrix3();
    const shared = name => parts.every(([geometry]) => geometry.attributes[name]);
    const joined = (attributes, Type) =>
      new Type(attributes.reduce((n, {array}) => n + array.length, 0));
    for (const name of tinted ? ['position', 'normal'] : Object.keys(first.attributes).filter(shared)) {
      const attributes = parts.map(([geometry]) => geometry.attributes[name]);
      const {itemSize, normalized, array: {constructor}} = attributes[0];
      const moves = placed && (name === 'position' || name === 'normal');
      const out = joined(attributes, moves ? Float32Array : constructor);
      let at = 0;
      attributes.forEach(({array}, p) => {
        const matrix = parts[p][1];
        if (!moves) out.set(array, at);
        else if (name === 'position') {
          const e = matrix.elements;
          for (let i = 0; i < array.length; i += 3) {
            const x = array[i], y = array[i + 1], z = array[i + 2];
            out[at + i] = e[0] * x + e[4] * y + e[8] * z + e[12];
            out[at + i + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
            out[at + i + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
          }
        } else {
          const e = turn.getNormalMatrix(matrix).elements;
          for (let i = 0; i < array.length; i += 3) {
            const x = array[i], y = array[i + 1], z = array[i + 2];
            const u = e[0] * x + e[3] * y + e[6] * z, v = e[1] * x + e[4] * y + e[7] * z, w = e[2] * x + e[5] * y + e[8] * z;
            const length = Math.sqrt(u * u + v * v + w * w) || 1;
            out[at + i] = u / length;
            out[at + i + 1] = v / length;
            out[at + i + 2] = w / length;
          }
        }
        at += array.length;
      });
      whole.setAttribute(name, new T.BufferAttribute(out, itemSize, normalized && !moves));
    }
    if (tinted) {
      const colors = new Float32Array(whole.attributes.position.array.length);
      let at = 0;
      for (const [{attributes: {position: {count}}}, , {r, g, b}] of parts) {
        for (let i = 0; i < count; i++) {
          colors[at++] = r;
          colors[at++] = g;
          colors[at++] = b;
        }
      }
      whole.setAttribute('color', new T.BufferAttribute(colors, 3));
    }
    for (const [name, targets] of Object.entries(first.morphAttributes)) {
      whole.morphAttributes[name] = targets.map(({array, itemSize}, i) => {
        const attributes = parts.map(([geometry]) => geometry.morphAttributes[name][i]);
        const out = joined(attributes, array.constructor);
        let at = 0;
        for (const {array} of attributes) {
          out.set(array, at);
          at += array.length;
        }
        return new T.BufferAttribute(out, itemSize);
      });
    }
    whole.morphTargetsRelative = first.morphTargetsRelative;
    const orders = parts.map(([geometry]) => geometry.index || geometry.attributes.position);
    const {count} = whole.attributes.position;
    const index = new (count > 65535 ? Uint32Array : Uint16Array)(orders.reduce((n, order) => n + order.count, 0));
    let base = 0, at = 0;
    for (const [{index: order, attributes: {position}}] of parts) {
      if (order) for (let i = 0, {array} = order; i < array.length; i++) index[at++] = base + array[i];
      else for (let i = 0; i < position.count; i++) index[at++] = base + i;
      base += position.count;
    }
    whole.setIndex(new T.BufferAttribute(index, 1));
    return whole;
  }
  // A picture on the front and back of a board, set out from its middle.
  const twoFaced = (w, h, z) => {
    const plane = new T.PlaneGeometry(w, h), front = new T.Matrix4().makeTranslation(0, 0, z);
    return fuse([[plane, new T.Matrix4().makeRotationY(Math.PI).multiply(front)], [plane, front]]);
  };
  // Add one mesh for many [mesh, matrix] parts. Casters come first, and userData.casts tells
  // batchScene how far into the index the sun has to draw. Without a tint, the parts share a paint.
  function join(group, parts, paint, tinted = true) {
    parts.sort(([a], [b]) => b.castShadow - a.castShadow);
    const batch = add(group, fuse(parts.map(([m, matrix]) => [m.geometry, matrix, tinted && m.material.color])), paint);
    batch.userData.casts = parts.reduce((n, [{castShadow, geometry: {index, attributes}}]) =>
      n + (castShadow ? (index || attributes.position).count : 0), 0);
    batch.castShadow = batch.userData.casts > 0;
    for (const [m] of parts) m.removeFromParent();
    return batch;
  }

  // Bake direct, solid-colour siblings into their pivot's local coordinates.
  // Named GLB instances retain their shared geometry and original vertex paint.
  // The parts of a still group join its parent's.
  // Parts under 30 cm give up their shadow unless told otherwise.
  const vertexPaint = cutaway(toon({vertexColors: true}));
  function batchScenery(group, paint = vertexPaint, trim = true) {
    const big = [], small = [];
    function collect(node, place) {
      for (const m of node.children.slice()) {
        m.updateMatrix();
        const matrix = place ? place.clone().multiply(m.matrix) : m.matrix;
        if (m.isGroup) {
          if (m.userData.still) collect(m, matrix);
          else batchScenery(m, paint, trim);
          continue;
        }
        if (!m.isMesh || m.isInstancedMesh || m.children.length || m.name) continue;
        const geo = m.geometry;
        if (!geo.boundingBox) geo.computeBoundingBox();
        const extent = geo.boundingBox.getSize(new T.Vector3()).multiply(m.scale);
        if (trim && Math.max(extent.x, extent.y, extent.z) < .3) m.castShadow = false;
        if (!m.material.isMeshToonMaterial || m.material.map || m.material.vertexColors ||
            m.material.transparent || m.material.userData.groundAO || m.scale.x * m.scale.y * m.scale.z <= 0) continue;
        (m.castShadow ? big : small).push([m, matrix]);
      }
    }
    collect(group, null);
    for (const parts of big.length > 1 && small.length > 1 ? [[...big, ...small]] : [big, small]) {
      if (parts.length > 1) join(group, parts, paint);
    }
  }
  return { T, isMobile, playerPos, packCopies, sortMeshes, worthInstancing, tinted, batchScene, fuse, join, twoFaced, vertexPaint, bulbs, batchScenery, rand, ticks, anim, solids, atmosphere, composeShader, mat, toon, applyGroundAO, cutaway, sightTarget, artReady, paintedTexture, seamlessSkyTexture, lanternHalo, glow, glass, dark, light, skin, art, text, glyphs, glyph, pixelTexture, add, B, C, S, N, PL, R, G, still, prism, block, roof, hip, WINDOW, win, door, awning, chimney, plaque, easel, crate, barrel, planter, bush, lamp, bench, books, flag, hangSign, pennants, rect, disc, line };
})();
