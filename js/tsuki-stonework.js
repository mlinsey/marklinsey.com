// Masonry and plants share meshes. Per-instance tints describe sun-worn caps, ivy and petals.
window.TsukiStonework = (() => {
  const T = THREE, K = Kit;
  const stone = new T.CylinderGeometry(1, 1.08, 1, 7);
  const leaf = new T.IcosahedronGeometry(1, 0);
  const paint = K.toon({color: 0xffffff});
  function scatter(group, geometry, cells) {
    if (!cells.length) return;
    const mesh = new T.InstancedMesh(geometry, paint, cells.length);
    const transform = new T.Object3D();
    cells.forEach(([x, y, z, sx, sy, sz, yaw, tint], i) => {
      transform.position.set(x, y, z);
      transform.scale.set(sx, sy, sz);
      transform.rotation.set(0, yaw, 0);
      transform.updateMatrix();
      mesh.setMatrixAt(i, transform.matrix);
      mesh.setColorAt(i, new T.Color(tint));
    });
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  function court(group, mark, roll) {
    const plant = [], ledge = [];
    const petals = mark.zone === 'old' ? ['#abadc9', '#dcd9bc'] : ['#e6ab8b', '#ebcf97'];
    for (const side of [-1, 1]) {
      // A low, discontinuous curb gathers herbs outside the route to the egg.
      for (let i = 0; i < 28; i++) {
        const z = -6.4 + i * .68;
        if (i > 13 && i < (side < 0 ? 20 : 17)) continue;
        const x = side * (9.45 - .3 * Math.sin(i * .25));
        ledge.push([x, .10, z, .30, .20, .43, roll() * .25, i % 4 ? '#bfad92' : '#d3c5a9']);
        for (let k = 0; k < 3; k++) {
          const u = x - side * (.3 + roll() * .65), v = z + (roll() - .5) * .6;
          const h = .13 + roll() * .3;
          plant.push([u, h * .65, v, .19 + roll() * .22, h, .15 + roll() * .20, roll() * 6,
            ['#799267', '#869d6f', '#9fab7a'][Math.floor(roll() * 3)]]);
          if (roll() > .70) plant.push([u, h * 1.55, v, .075, .065, .075, 0, petals[k % 2]]);
        }
      }
    }
    scatter(group, stone, ledge);
    scatter(group, leaf, plant);
  }
  function approach(group, yard) {
    // The curved apron bends towards the red canopy. Build it from the project's
    // actual location so moving a landmark between districts cannot leave a road behind.
    if (!yard || yard.zone !== 'lawn' || Math.abs(yard.z - 10) > .01) return;
    const side = Math.sign(yard.x);
    const curve = new T.CubicBezierCurve3(new T.Vector3(-10.2, 0, 25.2), new T.Vector3(-.2, 0, 21.1),
      new T.Vector3(5 * side, 0, yard.z), new T.Vector3(yard.x + yard.nx * 13, 0, yard.z));
    const positions = [], uvs = [], faces = [], cap = [], flowers = [];
    const roll = Play.kit.mulberry(903);
    const length = curve.getLength(), segments = 64;
    for (let i = 0; i <= segments; i++) {
      const t = i / segments, point = curve.getPointAt(t), tangent = curve.getTangentAt(t);
      const half = 1.52 + .65 * Math.sin(t * Math.PI) + roll() * .09;
      for (const edge of [-1, 1]) {
        const x = point.x - tangent.z * half * edge, z = point.z + tangent.x * half * edge;
        positions.push(x, .012 + .029 * Math.min(1, t * 3), z);
        uvs.push(edge < 0 ? 0 : 1, t * length / 3.9);
        if (i % 2 === 0) cap.push([x, .045, z, .21, .09, .30, Math.atan2(tangent.x, tangent.z), '#c7b79d']);
        if (edge === side && i % 7 === 0 && t > .35 && t < .86) {
          for (let k = 0; k < 11; k++) {
            const d = half + .27 + roll() * .57;
            flowers.push([point.x - tangent.z * d * edge + (roll() - .5) * .46, .10 + roll() * .08,
              point.z + tangent.x * d * edge + (roll() - .5) * .46, .16, .16 + roll() * .12, .20, roll() * 6,
              k % 4 ? '#97a77b' : '#e2b67d']);
          }
        }
      }
      if (i < segments) {
        const a = i * 2;
        faces.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }
    const map = K.paintedTexture('limestone');
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(faces); geometry.computeVertexNormals();
    const paving = new T.Mesh(geometry, K.toon({map, side:T.DoubleSide}));
    paving.receiveShadow = true; group.add(paving);
    scatter(group, stone, cap); scatter(group, leaf, flowers);
  }
  return {court, approach};
})();
