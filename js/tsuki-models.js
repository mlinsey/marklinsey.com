// glTF instances share geometry and paint. Local HTML uses the same GLB bytes
// carried by a classic script because browsers block fetch() of file URLs.
window.TownModels = (() => {
  const T = window.THREE;
  const meshes = new Map();
  const transfers = new Map();
  let parsedCount = 0;
  let buildWeight = 0;
  let stageLabel = 'Fetching the town…';
  let bestPct = 0;
  function renderProgress() {
    const node = document.querySelector('#progress');
    if (!node) return;
    const fill = document.querySelector('#loading-fill');
    const stage = document.querySelector('#loading-stage');
    const parts = [...transfers.values()];
    const bytes = parts.reduce((sum, part) => sum + part.loaded, 0);
    const bothKnown = parts.length === 2 && parts.every(part => part.total > 0);
    const allDone = parts.length === 2 && parts.every(part => part.done);
    let nextText = '';
    let fillPct = 0;
    if (!bothKnown && !allDone && buildWeight === 0) {
      if (bytes <= 0) return;
      nextText = (bytes / 1000000).toFixed(1) + ' MB';
      fillPct = Math.min(40, Math.max(4, Math.round((bytes / 7200000) * 42)));
    } else {
      const dlFrac = bothKnown
        ? Math.min(1, bytes / parts.reduce((sum, part) => sum + part.total, 0))
        : (allDone ? 1 : Math.min(0.95, bytes / 7200000));
      const rawPct = Math.min(99, Math.round(dlFrac * 42 + parsedCount * 3 + buildWeight));
      if (rawPct > bestPct) bestPct = rawPct;
      nextText = bestPct + '%';
      fillPct = bestPct;
    }
    if (nextText && node.textContent !== nextText) node.textContent = nextText;
    if (fill) fill.style.width = fillPct + '%';
    if (stage) {
      const nextStage = buildWeight > 0 ? stageLabel : 'Fetching the town…';
      if (stage.textContent !== nextStage) stage.textContent = nextStage;
    }
  }
  function progress(name, loaded, total, done = false) {
    const prev = transfers.get(name);
    transfers.set(name, {loaded, total, done: done || !!(prev && prev.done)});
    renderProgress();
  }
  function markParsed() {
    parsedCount = Math.min(2, parsedCount + 1);
    renderProgress();
  }
  function setStage(weight, label) {
    if (weight > buildWeight) buildWeight = weight;
    if (label) stageLabel = label;
    renderProgress();
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', renderProgress, {once: true});
  }
  function decodeBase64(b64) {
    if (typeof Uint8Array.fromBase64 === 'function') {
      return Uint8Array.fromBase64(b64);
    }
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }
  function consumePreload(name) {
    const preloads = window.__tsukiPreload;
    const entry = preloads && preloads[name];
    if (!entry) return null;
    delete preloads[name];
    if (entry.loaded > 0 || entry.total > 0) {
      progress(name, entry.loaded, entry.total, !!entry.done);
    }
    if (entry.done) {
      const buf = entry.buffer;
      entry.buffer = null;
      progress(name, buf.byteLength, entry.total || buf.byteLength, true);
      return Promise.resolve(buf);
    }
    if (entry.error) {
      return Promise.reject(entry.error);
    }
    return new Promise((resolve, reject) => {
      entry.onprogress = (loaded, total) => progress(name, loaded, total, false);
      entry.onload = buf => {
        entry.buffer = null;
        progress(name, buf.byteLength, entry.total || buf.byteLength, true);
        resolve(buf);
      };
      entry.onerror = err => reject(err);
    });
  }
  // Undo art/pack_glb.py: sum the zigzag steps and put each number's bytes back
  // together. Separate loops per size halve the time spent on these five megabytes.
  function unplane(src, size, width) {
    const row = size * width, count = src.length / row;
    const out = new Uint8Array(src.length);
    for (let c = 0; c < width; c++) {
      const p = c * size * count, q = p + count, r = q + count, s = r + count;
      let at = c * size, value = 0;
      if (size === 1) for (let i = 0; i < count; i++, at += row) {
        const step = src[p + i];
        out[at] = value += (step >>> 1) ^ -(step & 1);
      } else if (size === 2) for (let i = 0; i < count; i++, at += row) {
        const step = src[p + i] | src[q + i] << 8;
        value += (step >>> 1) ^ -(step & 1);
        out[at] = value;
        out[at + 1] = value >> 8;
      } else for (let i = 0; i < count; i++, at += row) {
        const step = src[p + i] | src[q + i] << 8 | src[r + i] << 16 | src[s + i] << 24;
        value = value + ((step >>> 1) ^ -(step & 1)) | 0;
        out[at] = value;
        out[at + 1] = value >> 8;
        out[at + 2] = value >> 16;
        out[at + 3] = value >> 24;
      }
    }
    return out.buffer;
  }
  const planes = parser => ({name: 'TSUKI_planes', loadBufferView(index) {
    const {bufferViews, extensions} = parser.json;
    const code = extensions?.TSUKI_planes?.views[index];
    if (!code) return null;
    const {byteOffset, byteLength} = bufferViews[index];
    return parser.getDependency('buffer', 0).then(buffer =>
      unplane(new Uint8Array(buffer, byteOffset, byteLength), Math.floor(code / 10), code % 10));
  }});
  async function fetchGLB(name, byteKey) {
    const loader = new window.TsukiGLTFLoader().register(planes);
    if (location.protocol !== 'file:') {
      try {
        const preloaded = consumePreload(name);
        if (preloaded) {
          const buffer = await preloaded;
          const parsed = await loader.parseAsync(buffer, '');
          markParsed();
          return parsed;
        }
        const loaded = await loader.loadAsync('assets/' + name + '.glb', event =>
          progress(name, event.loaded, event.total, false));
        const prev = transfers.get(name);
        if (prev) progress(name, prev.loaded, prev.total || prev.loaded, true);
        markParsed();
        return loaded;
      } catch (error) {
        // The actor has its own lightweight rig. For scenery, the packaged
        // copy can recover an interrupted transfer or a missing GLB.
        if (name !== 'town') throw error;
        console.warn('Loading the packaged town scenery.', error);
      }
    }
    await new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.onload = resolve;
      script.onerror = reject;
      script.src = 'assets/' + name + '-file.js';
      document.head.append(script);
    });
    const bytes = decodeBase64(window[byteKey]);
    progress(name, bytes.length, bytes.length, true);
    delete window[byteKey];
    const parsed = await loader.parseAsync(bytes.buffer, '');
    markParsed();
    return parsed;
  }
  // Start transfers before the art scripts and terrain construction.
  const models = {};
  for (const [name, key] of [['town', 'TownModelBytes'], ['tsuki', 'TsukiModelBytes']]) {
    models[name] = fetchGLB(name, key);
    // Consumers handle failures once scene setup reaches them.
    models[name].catch(() => {});
  }
  const loadGLB = name => models[name];
  const pigment = new T.Color();
  const SRGB8 = Uint8Array.from({length: 256}, (_, i) =>
    Math.round(pigment.setRGB(i / 255, 0, 0).convertLinearToSRGB().r * 255));
  async function load() {
    const {scene} = await loadGLB('town');
    const paint = Kit.cutaway(Kit.toon({vertexColors: true}));
    const converted = new Set();
    const baked = new Map();
    scene.traverse(node => {
      if (!node.isMesh) return;
      const pos = node.geometry.attributes.position;
      if (pos && pos.normalized) {
        const {x: sx, y: sy, z: sz} = node.scale;
        const {x: tx, y: ty, z: tz} = node.position;
        const cached = baked.get(pos);
        let attr = cached && cached.sx === sx && cached.sy === sy && cached.sz === sz &&
          cached.tx === tx && cached.ty === ty && cached.tz === tz ? cached.attr : null;
        if (!attr) {
          const src = pos.array;
          const inv = src instanceof Int16Array ? 1 / 32767 : src instanceof Int8Array ? 1 / 127 : 1;
          const out = new Float32Array(src.length);
          const mx = sx * inv, my = sy * inv, mz = sz * inv;
          for (let i = 0; i < src.length; i += 3) {
            out[i] = src[i] * mx + tx;
            out[i + 1] = src[i + 1] * my + ty;
            out[i + 2] = src[i + 2] * mz + tz;
          }
          attr = new T.BufferAttribute(out, 3);
          if (!cached) baked.set(pos, {attr, sx, sy, sz, tx, ty, tz});
        }
        node.geometry.setAttribute('position', attr);
        const bb = node.geometry.boundingBox;
        if (bb) {
          bb.min.multiply(node.scale).add(node.position);
          bb.max.multiply(node.scale).add(node.position);
          if (node.geometry.boundingSphere) {
            bb.getCenter(node.geometry.boundingSphere.center);
            node.geometry.boundingSphere.radius = bb.min.distanceTo(bb.max) / 2;
          }
        }
        node.position.set(0, 0, 0);
        node.scale.set(1, 1, 1);
      }
      const color = node.geometry.attributes.color;
      // Like Tsuki, the pigments are linear in glTF; r149's town lights use sRGB.
      if (!converted.has(color)) {
        if (color.normalized && color.array instanceof Uint8Array) {
          const a = color.array;
          for (let i = 0; i < a.length; i++) a[i] = SRGB8[a[i]];
        } else {
          for (let i = 0; i < color.count; i++) {
            pigment.fromBufferAttribute(color, i).convertLinearToSRGB();
            color.setXYZ(i, pigment.r, pigment.g, pigment.b);
          }
        }
        color.needsUpdate = true;
        converted.add(color);
      }
      node.material = paint;
      if (['YardPennon', 'WaterLily', 'StripedCanvas', 'HarbourSail'].includes(node.name)) {
        node.material = Kit.cutaway(paint.clone());
        node.material.side = T.DoubleSide;
      }
      node.castShadow = node.receiveShadow = true;
      meshes.set(node.name, node);
    });
  }
  function place(parent, name, x = 0, y = 0, z = 0, yaw = 0) {
    const mesh = meshes.get(name).clone();
    mesh.position.set(x, y, z);
    mesh.rotation.y = yaw;
    parent.add(mesh);
    return mesh;
  }
  function cloth(parent, name, accent) {
    const mesh = place(parent, name);
    // The unpigmented panels take the project dye. Keep brass, seams and linen
    // at their authored values on both faces of the fabric.
    mesh.geometry = mesh.geometry.clone();
    const dye = new T.Color(accent);
    const colors = mesh.geometry.attributes.color;
    for (let i = 0; i < colors.count; i++) {
      if (colors.getX(i) > .99 && colors.getY(i) > .99 && colors.getZ(i) > .99) {
        colors.setXYZ(i, dye.r, dye.g, dye.b);
      }
    }
    return mesh;
  }
  return {loadGLB, load, place, cloth, setStage};
})();
