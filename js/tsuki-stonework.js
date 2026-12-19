// Masonry and plants share meshes. Per-instance tints describe sun-worn caps, ivy and petals.
window.TsukiStonework = (() => {
  const T = THREE, K = Kit;

  // Hand-hewn beveled limestone slab spanning y in [-0.5, +0.5] with planar top UVs.
  function dressedStoneGeometry() {
    const rand = Play.kit.mulberry(419);
    const sides = 8, tau = Math.PI * 2;
    const jitter = Array.from({ length: sides }, (_, i) => {
      const a = (i / sides) * tau + (rand() - 0.5) * 0.14;
      const rScale = 0.94 + rand() * 0.12;
      return { c: Math.cos(a), s: Math.sin(a), rScale };
    });
    const ring = (r, y, j = 1) => jitter.map(({ c, s, rScale }) => {
      const rr = r * (1 + (rScale - 1) * j);
      return [c * rr, y, s * rr];
    });
    const topRing = ring(0.87, 0.50, 0.9);
    const bevelRing = ring(1.01, 0.36, 1.0);
    const baseRing = ring(1.09, -0.50, 0.85);
    const center = [0, 0.50, 0];
    const pos = [], uvs = [];
    const pushTopTri = (a, b, c) => {
      pos.push(...a, ...b, ...c);
      uvs.push(a[0] * 0.44 + 0.5, a[2] * 0.44 + 0.5,
               b[0] * 0.44 + 0.5, b[2] * 0.44 + 0.5,
               c[0] * 0.44 + 0.5, c[2] * 0.44 + 0.5);
    };
    const pushSideQuad = (u0, u1, l0, l1, vTop, vBot, i0, i1) => {
      const s0 = i0 / sides, s1 = i1 / sides;
      pos.push(...u0, ...u1, ...l0, ...u1, ...l1, ...l0);
      uvs.push(s0, vTop, s1, vTop, s0, vBot, s1, vTop, s1, vBot, s0, vBot);
    };
    for (let i = 0; i < sides; i++) {
      const next = (i + 1) % sides;
      pushTopTri(center, topRing[next], topRing[i]);
      pushSideQuad(topRing[i], topRing[next], bevelRing[i], bevelRing[next], 0.96, 0.80, i, i + 1);
      pushSideQuad(bevelRing[i], bevelRing[next], baseRing[i], baseRing[next], 0.80, 0.08, i, i + 1);
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
    geo.computeVertexNormals();
    return geo;
  }

  // Multi-whorl leafy herb clump spanning y in [-0.65, +1.0] (roots meet ground at y = h * 0.65).
  function sculptedHerbGeometry() {
    const rand = Play.kit.mulberry(613);
    const pos = [], col = [];
    const pushTri = (a, b, c, ca, cb, cc) => {
      pos.push(...a, ...b, ...c);
      col.push(...ca, ...cb, ...cc);
    };
    const cRoot = new T.Color('#5c8451').toArray();
    const cMid = new T.Color('#8cb169').toArray();
    const cRib = new T.Color('#b6cf82').toArray();
    const cTip = new T.Color('#cde091').toArray();
    const tiers = [
      { count: 6, r0: 0.24, reach: 1.05, rise: 0.62, width: 0.34, arch: 0.50 },
      { count: 5, r0: 0.16, reach: 0.86, rise: 1.12, width: 0.30, arch: 0.82 },
      { count: 4, r0: 0.08, reach: 0.58, rise: 1.54, width: 0.25, arch: 1.05 },
    ];
    let idx = 0;
    for (const tier of tiers) {
      for (let i = 0; i < tier.count; i++, idx++) {
        const a = (i / tier.count) * Math.PI * 2 + tier.rise * 1.1 + (rand() - 0.5) * 0.36;
        const dx = Math.cos(a), dz = Math.sin(a);
        const px = -dz, pz = dx;
        const r = tier.reach * (0.86 + rand() * 0.26);
        const h = tier.rise * (0.88 + rand() * 0.22);
        const w = tier.width * (0.88 + rand() * 0.24);
        const y0 = -0.65;
        const base = [dx * tier.r0, y0, dz * tier.r0];
        const midR = r * 0.54;
        const midY = y0 + tier.arch * (0.85 + rand() * 0.25);
        const left = [dx * midR - px * w, midY, dz * midR - pz * w];
        const right = [dx * midR + px * w, midY, dz * midR + pz * w];
        const rib = [dx * midR * 0.94, midY + 0.11, dz * midR * 0.94];
        const tip = [dx * r, Math.min(1.0, y0 + h), dz * r];
        pushTri(base, left, rib, cRoot, cMid, cRib);
        pushTri(base, rib, right, cRoot, cRib, cMid);
        pushTri(rib, left, tip, cRib, cMid, cTip);
        pushTri(rib, tip, right, cRib, cTip, cMid);
      }
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new T.Float32BufferAttribute(col, 3));
    geo.computeVertexNormals();
    // Softly bias herb blade normals upward for lush painterly shading.
    const n = geo.attributes.normal;
    const v = new T.Vector3(), up = new T.Vector3(0, 1, 0);
    for (let i = 0; i < n.count; i++) {
      v.fromBufferAttribute(n, i).lerp(up, 0.55).normalize();
      n.setXYZ(i, v.x, v.y, v.z);
    }
    return geo;
  }

  // Five-petal cupped blossom with warm golden pollen center (tinted by instanceColor).
  function blossomGeometry() {
    const pos = [], col = [];
    const cCenter = new T.Color('#ffda6b').toArray();
    const cBase = new T.Color('#f0eae0').toArray();
    const cPetal = new T.Color('#ffffff').toArray();
    const pushTri = (a, b, c, ca, cb, cc) => {
      pos.push(...a, ...b, ...c);
      col.push(...ca, ...cb, ...cc);
    };
    const core = [0, 0.26, 0];
    const petals = 5;
    for (let i = 0; i < petals; i++) {
      const a = (i / petals) * Math.PI * 2;
      const dx = Math.cos(a), dz = Math.sin(a);
      const px = -dz, pz = dx;
      const midL = [dx * 0.85 - px * 0.52, 0.38, dz * 0.85 - pz * 0.52];
      const midR = [dx * 0.85 + px * 0.52, 0.38, dz * 0.85 + pz * 0.52];
      const tip = [dx * 1.48, 0.56, dz * 1.48];
      pushTri(core, midL, midR, cCenter, cBase, cBase);
      pushTri(midL, tip, midR, cBase, cPetal, cBase);
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new T.Float32BufferAttribute(col, 3));
    geo.computeVertexNormals();
    return geo;
  }

  const stone = dressedStoneGeometry();
  const herb = sculptedHerbGeometry();
  const blossom = blossomGeometry();
  const paint = K.toon({color: 0xffffff});
  let stonePaint = null;
  function stoneMaterial() {
    if (!stonePaint) {
      stonePaint = K.toon({
        color: 0xffffff,
        map: K.paintedTexture('limestone', 1, 1),
        rim: 0.72,
        cloudShadow: 0.50,
      });
    }
    return stonePaint;
  }
  let foliagePaint = null;
  function leafMaterial() {
    if (!foliagePaint) {
      foliagePaint = K.toon({
        color: 0xffffff,
        vertexColors: true,
        side: T.DoubleSide,
        rim: 0.78,
        cloudShadow: 0.52,
      });
      if (window.TsukiGarden?.bindFoliageTrample) window.TsukiGarden.bindFoliageTrample(foliagePaint);
    }
    return foliagePaint;
  }
  function scatter(group, geometry, cells, material = paint) {
    if (!cells.length) return null;
    const mesh = new T.InstancedMesh(geometry.clone(), material, cells.length);
    const bounds = new T.Box3();
    const transform = new T.Object3D();
    const col = new T.Color();
    cells.forEach(([x, y, z, sx, sy, sz, yaw, tint], i) => {
      transform.position.set(x, y, z);
      bounds.expandByPoint(transform.position);
      transform.scale.set(sx, sy, sz);
      transform.rotation.set(0, yaw, 0);
      transform.updateMatrix();
      mesh.setMatrixAt(i, transform.matrix);
      mesh.setColorAt(i, col.set(tint));
    });
    // The small meshes in each yard fit within a metre of their centres.
    mesh.geometry.boundingSphere = bounds.expandByScalar(1).getBoundingSphere(new T.Sphere());
    mesh.frustumCulled = mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  }
  function court(group, mark, roll, rocks) {
    const herbs = [], blossoms = [], ledge = [];
    const petals = mark.zone === 'old' ? ['#c4c6e6', '#f2eed0'] : ['#f6b898', '#fae0a8'];
    const markYaw = Math.atan2(mark.nx, mark.nz);
    const markY = group.position.y;
    for (const side of [-1, 1]) {
      // A low, discontinuous curb gathers herbs outside the route to the egg.
      for (let i = 0; i < 28; i++) {
        const z = -6.4 + i * .68;
        if (i > 13 && i < (side < 0 ? 20 : 17)) continue;
        const x = side * (9.45 - .3 * Math.sin(i * .25));
        const stoneYaw = roll() * .25;
        ledge.push([x, .10, z, .30, .20, .43, stoneYaw, i % 4 ? '#dfd2bc' : '#eee3ce']);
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
          herbs.push([u, h * .65, v, .22 + roll() * .24, h, .18 + roll() * .22, roll() * 6,
            ['#9db888', '#b0c994', '#c3d59f'][Math.floor(roll() * 3)]]);
          if (roll() > .70) blossoms.push([u, h * 1.48, v, .085, .075, .085, (k + i) * 1.7, petals[k % 2]]);
        }
      }
    }
    const ledgeMesh = scatter(group, stone, ledge, stoneMaterial());
    if (rocks?.registerMesh && ledgeMesh) rocks.registerMesh(ledgeMesh);
    scatter(group, herb, herbs, leafMaterial());
    scatter(group, blossom, blossoms, leafMaterial());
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
      new T.Vector3(9.25, 0, 15.2), door));
    const positions = [], uvs = [], faces = [], cap = [], approachHerbs = [], approachBlossoms = [];
    const roll = Play.kit.mulberry(903);
    const length = curve.getLength(), segments = 80, strips = 10;
    for (let i = 0; i <= segments; i++) {
      const t = i / segments, point = curve.getPoint(t), tangent = curve.getTangent(t);
      const half = 1.52 + .65 * Math.sin(t * Math.PI) + roll() * .09;
      // The curved road crosses a convex slope. Sample its interior as well
      // as the kerbs or the crest of the hill pokes through the paving.
      for (let column = 0; column <= strips; column++) {
        const edge = 2 * column / strips - 1;
        const x = point.x - tangent.z * half * edge, z = point.z + tangent.x * half * edge;
        const y = height(x, z);
        positions.push(x, y + .014 + .029 * Math.min(1, t * 3), z);
        uvs.push(column / strips, t * length / 3.9);
        if (column > 0 && column < strips) continue;
        if (i % 2 === 0) {
          const capYaw = Math.atan2(tangent.x, tangent.z);
          cap.push([x, y + .045, z, .21, .09, .30, capYaw, i % 4 === 0 ? '#ebe0ca' : '#dfd2ba']);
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
            const fy = height(fx, fz);
            const h = .16 + roll() * .12;
            const yaw = roll() * 6;
            if (k % 4) {
              approachHerbs.push([fx, fy + h * .65, fz, .19, h, .22, yaw, '#b2c896']);
            } else {
              approachHerbs.push([fx, fy + h * .60, fz, .17, h * .85, .20, yaw, '#a4bd8b']);
              approachBlossoms.push([fx, fy + h * 1.25, fz, .085, .075, .085, yaw, '#f5cc8b']);
            }
          }
        }
      }
      if (i < segments) for (let j = 0; j < strips; j++) {
        const a = i * (strips + 1) + j, b = a + strips + 1;
        faces.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
    const map = K.paintedTexture('limestone');
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(faces); geometry.computeVertexNormals();
    const paving = new T.Mesh(geometry, K.toon({map, side:T.DoubleSide, rim: 0.25, cloudShadow: 0.85}));
    paving.receiveShadow = true; group.add(paving);
    const capMesh = scatter(group, stone, cap, stoneMaterial());
    if (rocks?.registerMesh && capMesh) rocks.registerMesh(capMesh);
    scatter(group, herb, approachHerbs, leafMaterial());
    scatter(group, blossom, approachBlossoms, leafMaterial());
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
    const col = new T.Color();
    let used = 0;
    function beam(x, y, z, w, h, d, tint, yaw = 0, slope = 0) {
      piece.position.set(x, y, z);
      piece.scale.set(w, h, d);
      piece.rotation.set(0, yaw, slope, 'YXZ');
      piece.updateMatrix();
      timber.setMatrixAt(used, piece.matrix);
      timber.setColorAt(used++, col.set(tint));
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
    timber.castShadow = !K.isMobile;
    timber.receiveShadow = true;
    K.instanceBatch(timber);
    scene.add(timber);
    return verge;
  }
  return {court, approach, fence, dressedStoneGeometry};
})();
