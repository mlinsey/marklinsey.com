// glTF instances share geometry and paint. Local HTML uses the same GLB bytes
// carried by a classic script because browsers block fetch() of file URLs.
window.TownModels = (() => {
  const T = window.THREE;
  const meshes = new Map();
  const transfers = new Map();
  function renderProgress() {
    const node = document.querySelector('#progress');
    if (!node || !transfers.size) return;
    const parts = [...transfers.values()];
    const bytes = parts.reduce((sum, part) => sum + part.loaded, 0);
    const known = parts.length === 2 && parts.every(part => part.total > 0);
    // Compressed responses report decoded bytes against the encoded length,
    // so hold at 99% until the town replaces the card.
    node.textContent = known
      ? Math.min(99, Math.floor(100 * bytes / parts.reduce((sum, part) => sum + part.total, 0))) + '%'
      : (bytes / 1000000).toFixed(1) + ' MB';
  }
  function progress(name, loaded, total) {
    transfers.set(name, {loaded, total});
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
      progress(name, entry.loaded, entry.total);
    }
    if (entry.done) {
      const buf = entry.buffer;
      entry.buffer = null;
      progress(name, buf.byteLength, entry.total || buf.byteLength);
      return Promise.resolve(buf);
    }
    if (entry.error) {
      return Promise.reject(entry.error);
    }
    return new Promise((resolve, reject) => {
      entry.onprogress = (loaded, total) => progress(name, loaded, total);
      entry.onload = buf => {
        entry.buffer = null;
        progress(name, buf.byteLength, entry.total || buf.byteLength);
        resolve(buf);
      };
      entry.onerror = err => reject(err);
    });
  }
  async function fetchGLB(name, byteKey) {
    const loader = new window.TsukiGLTFLoader();
    if (location.protocol !== 'file:') {
      try {
        const preloaded = consumePreload(name);
        if (preloaded) {
          const buffer = await preloaded;
          return await loader.parseAsync(buffer, '');
        }
        return await loader.loadAsync('assets/' + name + '.glb', event =>
          progress(name, event.loaded, event.total));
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
    progress(name, bytes.length, bytes.length);
    delete window[byteKey];
    return loader.parseAsync(bytes.buffer, '');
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
  return {loadGLB, load, place, cloth};
})();
