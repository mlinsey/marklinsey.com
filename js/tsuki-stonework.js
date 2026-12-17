// Masonry and plants share meshes. Per-instance tints describe sun-worn caps, ivy and petals.
window.TsukiStonework = (() => {
  const T = THREE, K = Kit;
  const stone = new T.CylinderGeometry(1, 1.08, 1, 7);
  const leaf = new T.IcosahedronGeometry(1, 0);
  const paint = K.toon({color: 0xffffff});
  let foliagePaint = null;
  function leafMaterial() {
    if (!foliagePaint) {
      foliagePaint = K.toon({color: 0xffffff});
      if (window.TsukiGarden?.bindFoliageTrample) window.TsukiGarden.bindFoliageTrample(foliagePaint);
    }
    return foliagePaint;
  }
  function scatter(group, geometry, cells, material = paint) {
    if (!cells.length) return null;
    const mesh = new T.InstancedMesh(geometry.clone(), material, cells.length);
    const bounds = new T.Box3();
    const transform = new T.Object3D();
    cells.forEach(([x, y, z, sx, sy, sz, yaw, tint], i) => {
      transform.position.set(x, y, z);
      bounds.expandByPoint(transform.position);
      transform.scale.set(sx, sy, sz);
      transform.rotation.set(0, yaw, 0);
      transform.updateMatrix();
      mesh.setMatrixAt(i, transform.matrix);
      mesh.setColorAt(i, new T.Color(tint));
    });
    // The two small meshes in each yard fit within a metre of their centres.
    mesh.geometry.boundingSphere = bounds.expandByScalar(1).getBoundingSphere(new T.Sphere());
    mesh.frustumCulled = mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  }
  function court(group, mark, roll, rocks) {
    const plant = [], ledge = [];
    const petals = mark.zone === 'old' ? ['#abadc9', '#dcd9bc'] : ['#e6ab8b', '#ebcf97'];
    const markYaw = Math.atan2(mark.nx, mark.nz);
    const markY = group.position.y;
    for (const side of [-1, 1]) {
      // A low, discontinuous curb gathers herbs outside the route to the egg.
      for (let i = 0; i < 28; i++) {
        const z = -6.4 + i * .68;
        if (i > 13 && i < (side < 0 ? 20 : 17)) continue;
        const x = side * (9.45 - .3 * Math.sin(i * .25));
        const stoneYaw = roll() * .25;
        ledge.push([x, .10, z, .30, .20, .43, stoneYaw, i % 4 ? '#bfad92' : '#d3c5a9']);
        if (rocks?.addSlab) {
          const wx = mark.x + mark.nz * x + mark.nx * z;
          const wz = mark.z - mark.nx * x + mark.nz * z;
          rocks.addSlab({
            cx: wx, cz: wz, rx: 0.38, rz: 0.50,
            yaw: markYaw + stoneYaw,
            topY: markY + 0.205, baseY: markY,
          });
        }
        for (let k = 0; k < 3; k++) {
          const u = x - side * (.3 + roll() * .65), v = z + (roll() - .5) * .6;
          const h = .13 + roll() * .3;
          plant.push([u, h * .65, v, .19 + roll() * .22, h, .15 + roll() * .20, roll() * 6,
            ['#799267', '#869d6f', '#9fab7a'][Math.floor(roll() * 3)]]);
          if (roll() > .70) plant.push([u, h * 1.55, v, .075, .065, .075, 0, petals[k % 2]]);
        }
      }
    }
    const ledgeMesh = scatter(group, stone, ledge);
    if (rocks?.registerMesh && ledgeMesh) rocks.registerMesh(ledgeMesh);
    scatter(group, leaf, plant, leafMaterial());
  }
  function approach(group, entrance, yard, height = () => 0, rocks) {
    // Walk straight under the arch, then bend into the shop's gate. The
    // line and the curve share a tangent so the edging meets at the arch.
    if (!yard || yard.zone !== 'lawn' || Math.abs(yard.z - 10) > .01) return;
    const arch = d => new T.Vector3(entrance.x + d * Math.sin(entrance.heading), 0,
      entrance.z - d * Math.cos(entrance.heading));
    const door = new T.Vector3(yard.x + yard.nx * TsukiPlots.front, 0, yard.z);
    const curve = new T.CurvePath();
    curve.add(new T.LineCurve3(arch(-11), arch(0)));
    curve.add(new T.CubicBezierCurve3(arch(0), arch(8.6),
      new T.Vector3(door.x * .53, 0, door.z), door));
    const positions = [], uvs = [], faces = [], cap = [], flowers = [];
    const roll = Play.kit.mulberry(903);
    const length = curve.getLength(), segments = 64;
    for (let i = 0; i <= segments; i++) {
      const t = i / segments, point = curve.getPoint(t), tangent = curve.getTangent(t);
      const half = 1.52 + .65 * Math.sin(t * Math.PI) + roll() * .09;
      for (const edge of [-1, 1]) {
        const x = point.x - tangent.z * half * edge, z = point.z + tangent.x * half * edge;
        const y = height(x, z);
        positions.push(x, y + .014 + .029 * Math.min(1, t * 3), z);
        uvs.push(edge < 0 ? 0 : 1, t * length / 3.9);
        if (i % 2 === 0) {
          const capYaw = Math.atan2(tangent.x, tangent.z);
          cap.push([x, y + .045, z, .21, .09, .30, capYaw, '#c7b79d']);
          if (rocks?.addSlab) {
            rocks.addSlab({
              cx: x, cz: z, rx: 0.24, rz: 0.33,
              yaw: capYaw,
              topY: y + 0.095, baseY: y,
            });
          }
        }
        if (edge === Math.sign(yard.x) && i % 7 === 0 && t > .48 && t < .86) {
          for (let k = 0; k < 11; k++) {
            const d = half + .27 + roll() * .57;
            const fx = point.x - tangent.z * d * edge + (roll() - .5) * .46;
            const fz = point.z + tangent.x * d * edge + (roll() - .5) * .46;
            flowers.push([fx, height(fx, fz) + .10 + roll() * .08,
              fz, .16, .16 + roll() * .12, .20, roll() * 6,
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
    const capMesh = scatter(group, stone, cap);
    if (rocks?.registerMesh && capMesh) rocks.registerMesh(capMesh);
    scatter(group, leaf, flowers, leafMaterial());
  }
  // Split rails follow the same contour as keyboard and pointer movement.
  // Sample by arc length so posts are equally spaced even around the bends.
  function fence(scene, town, edge, height) {
    const outline = new T.CurvePath();
    let last;
    for (let i = 0; i <= 360; i++) {
      const a = i * Math.PI / 180;
      const x = town.rx * Math.cos(a), z = town.rz * Math.sin(a);
      const scale = 1 / edge(x, town.z + z);
      const next = new T.Vector2(x * scale, town.z + z * scale);
      if (last) outline.add(new T.LineCurve(last, next));
      last = next;
    }
    const count = Math.round(outline.getLength() / 2.35);
    // The walkable contour follows her centre. Offset the wood along the
    // local normal to leave enough room for her nose or tail on a turn.
    const posts = Array.from({length:count}, (_,i) => {
      const t = i / count, along = outline.getTangent(t);
      return outline.getPoint(t).addScaledVector(new T.Vector2(along.y, -along.x), 1.08);
    });
    const timber = new T.InstancedMesh(new T.BoxGeometry(), K.cutaway(paint.clone()), count * 5);
    timber.name = 'Orchard fence';
    const piece = new T.Object3D();
    let used = 0;
    function beam(x, y, z, w, h, d, tint, yaw = 0, slope = 0) {
      piece.position.set(x, y, z);
      piece.scale.set(w, h, d);
      piece.rotation.set(0, yaw, slope, 'YXZ');
      piece.updateMatrix();
      timber.setMatrixAt(used, piece.matrix);
      timber.setColorAt(used++, new T.Color(tint));
    }
    const verge = [];
    for (let i = 0; i < count; i++) {
      const {x, y:z} = posts[i];
      const {x:bx, y:bz} = posts[(i+1) % count];
      if (MillBrook.shore(x,z) < 0) continue;
      const y = height(x,z), dx = bx - x, dz = bz - z, yaw = Math.atan2(-dz, dx);
      beam(x,y + .39,z, .19,1.35,.19, '#745039',yaw);
      beam(x,y + .96,z, .206,.09,.206, '#e2ae5d',yaw);
      beam(x,y + 1.09,z, .25,.14,.25, '#285749',yaw);
      if (MillBrook.shore(bx,bz) < 0) continue;
      const dy = height(bx,bz) - y;
      for (const h of [.35,.76]) {
        beam(x + dx / 2,y + dy / 2 + h,z + dz / 2,
          Math.hypot(dx,dy,dz),.14,.09,'#b88050',yaw,Math.atan2(dy,Math.hypot(dx,dz)));
      }
      if (MillBrook.shore(x,z) > 1) verge.push({x,z,yaw});
    }
    timber.count = used;
    timber.receiveShadow = timber.castShadow = true;
    scene.add(timber);
    return verge;
  }
  return {court, approach, fence};
})();
