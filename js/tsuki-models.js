// glTF instances share geometry and paint. Local HTML uses the same GLB bytes
// carried by a classic script because browsers block fetch() of file URLs.
window.TownModels = (() => {
  const T = window.THREE;
  const meshes = new Map();
  const transfers = new Map();
  function progress(name, loaded, total) {
    transfers.set(name, {loaded, total});
    const parts = [...transfers.values()];
    const bytes = parts.reduce((sum, part) => sum + part.loaded, 0);
    const known = parts.length === 2 && parts.every(part => part.total > 0);
    // Compressed responses report decoded bytes against the encoded length,
    // so hold at 99% until the town replaces the card.
    document.querySelector('#progress').textContent = known
      ? Math.min(99, Math.floor(100 * bytes / parts.reduce((sum, part) => sum + part.total, 0))) + '%'
      : (bytes / 1000000).toFixed(1) + ' MB';
  }
  async function fetchGLB(name, byteKey) {
    const loader = new window.TsukiGLTFLoader();
    if (location.protocol !== 'file:') {
      try {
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
    const bytes = Uint8Array.from(atob(window[byteKey]), c => c.charCodeAt(0));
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
  async function load() {
    const {scene} = await loadGLB('town');
    const paint = Kit.cutaway(Kit.toon({vertexColors: true}));
    const pigment = new T.Color();
    const converted = new Set();
    scene.traverse(node => {
      if (!node.isMesh) return;
      const color = node.geometry.attributes.color;
      // Like Tsuki, the pigments are linear in glTF; r149's town lights use sRGB.
      if (!converted.has(color)) {
        for (let i = 0; i < color.count; i++) {
          pigment.fromBufferAttribute(color, i).convertLinearToSRGB();
          color.setXYZ(i, pigment.r, pigment.g, pigment.b);
        }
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
