// The west bank mill. In this frame +z faces the river, -x is downstream.
window.buildMill = function buildMill(scene, reducedMotion, sluice) {
  'use strict';
  const {T, G, B, C, R, add, mat, glow, skin, solids, anim, batchScenery, door, win, prism, roof} = window.Kit;
  const place = window.TownModels.place;
  const random = window.Play.kit.mulberry(72);
  const mill = G(scene, -47, -1.3, 36, Math.PI / 2);
  mill.name = 'Lantern Mill';
  window.Kit.showNearby(mill, 91);
  const cream = '#ffe5b2', oak = '#954e30', beam = '#60352b', gold = '#ffbb47', teal = '#278380';
  const sides = [-1, 1];
  const tau = Math.PI * 2;
  function disc(group, paint, r, depth, x, y, z, n = 28) {
    C(group, paint, r, r, depth, x, y, z, n).rotation.x = Math.PI / 2;
  }
  // The bank and the submerged skirt overlap so no daylight shows beneath the stones.
  B(mill, skin('stone', '#ffeed5', null, 3, 1.5), 8, 4, 7, 0, 1, 0);
  B(mill, cream, 8.2, 3.16, 7.4, 0, 4.53, 0);
  for (const [y, h, shade] of [[2.91, .32, beam], [3.14, .14, oak], [5.99, .25, beam]]) {
    B(mill, shade, 8.52, h, 7.81, 0, y, 0);
  }
  for (const x of [-2.5, 0, 2.5]) {
    for (const z of [-2.95, 0, 2.95]) solids.push({x: -47 + x, z: 36 + z, r: 2, tall: true});
  }

  // Swept eaves. Both the gable and the overlapping courses of clay tiles
  // follow the same profile. Stagger the joints, splitting the tiles at the ends.
  const slope = x => 10.25 - 1.38 * x + .095 * x * x;
  const outline = new T.Shape();
  outline.moveTo(-4.1, 6);
  for (let i = -12; i <= 12; i++) outline.lineTo(i * 4.1 / 12, slope(Math.abs(i) * 4.1 / 12));
  outline.lineTo(4.1, 6);
  add(mill, new T.ExtrudeGeometry(outline, {depth: 7.4, bevelEnabled: false}), mat(cream), 0, 0, -3.7);
  const clay = ['#cb5340', '#b23c30', '#d86544', '#b84935', '#c55036'];
  for (const s of sides) {
    for (let row = 0; row < 12; row++) {
      const a = row * .42, b = a + .42, x = s * (a + b) / 2;
      const y = (slope(a) + slope(b)) / 2;
      const pitch = s * Math.atan2(slope(b) - slope(a), b - a);
      const length = Math.hypot(b - a, slope(b) - slope(a));
      B(mill, beam, length + .025, .2, 8.94, x, y, 0).rotation.z = pitch;
      for (const side of sides) B(mill, oak, length + .03, .31, .2, x, y - .06, side * 4.48).rotation.z = pitch;
      for (let i = 0; i < 16 + row % 2; i++) {
        const z0 = Math.max(0, i - .5 * (row % 2)), z1 = Math.min(16, i + 1 - .5 * (row % 2));
        const tile = B(mill, clay[Math.floor(random() * clay.length)], length + .155, .125, (z1 - z0) * .57 - .012,
          x, y + .21 + random() * .04, (z0 + z1 - 16) * .285);
        tile.rotation.z = pitch + s * .14;
      }
    }
    for (const t of sides) {
      B(mill, beam, .29, 2.88, .29, 4 * s, 4.54, 3.65 * t);
      for (let i = 0; i < 7; i++) {
        const w = i % 2 ? .47 : .8;
        B(mill, ['#dfbd86', '#ebd1a6', '#cda582'][i % 3], w, .39, 1.27 - w,
          s * (4.08 - w / 2), i * .42 + .015, t * (3.58 - (1.27 - w) / 2));
      }
    }
  }
  for (let i = -8; i <= 8; i++) disc(mill, i % 2 ? '#d9643a' : '#eb8041', .235, .536, 0, 10.43, i * .54, 10);
  // The double chimney and a lantern tucked into the end of the ridge.
  B(mill, skin('brick', '#d4845b', null, .55, 2), 1.1, 3.7, .85, 2.3, 9, -2.01);
  for (const y of [10.48, 10.85]) B(mill, beam, 1.27, .16, 1.04, 2.3, y, -2.01);
  for (const s of sides) {
    C(mill, '#b34a34', .17, .21, .62, 2.3 + s * .28, 11.16, -2.01);
    C(mill, '#e38150', .23, .23, .12, 2.3 + s * .28, 11.46, -2.01);
  }
  place(mill, 'StreetLantern', 0, 10.54, 4.22).scale.setScalar(1.55);

  // Lit panes use the kit’s painted leadwork, still legible on the shady side.
  let light;
  function windowLight(parent, x, y, z, scale) {
    const pane = win(parent, x, y, z, 0, scale, cream, true);
    light ??= new T.MeshBasicMaterial({map: pane.material.map, alphaTest: .5});
    pane.material = light;
  }

  // Geraniums tumble out of the shutters in clusters.
  const leaf = new T.IcosahedronGeometry(1);
  function windowBox(parent, x, y, z) {
    B(parent, teal, 1.8, .28, .44, x, y, z);
    B(parent, '#b9663a', 1.93, .08, .49, x, y + .14, z);
    for (let i = 0; i < 28; i++) {
      const u = random() * 1.8 - .9, v = random() * .21;
      add(parent, leaf, mat(i % 2 ? '#7cb33b' : '#428342'), x + u, y + .17 + v, z + .19).scale.set(.21, .18, .18);
      add(parent, leaf, mat(['#ff3d50', '#ffab42', '#ff8190'][i % 3]), x + u, y + .28 + v, z + .32).scale.setScalar(.1);
    }
  }

  // Wisteria climbs the timber posts, spilling over the gable’s edge.
  for (const side of sides) {
    for (let i = 0; i < 60; i++) {
      const u = i / 59, spread = random() * .42;
      const x = side * (4 + .13 * Math.sin(16 * u) - 2.24 * u ** 7);
      const y = .14 + u * 6.03 + .47 * u ** 8, z = 3.64 + spread + .19 * u;
      const clump = add(mill, leaf, mat(['#428645', '#9dcc43', '#67ab46'][i % 3]), x, y, z);
      clump.scale.set(.18 + spread, .32, .29);
      clump.rotation.z = side * Math.sin(i) * .81;
      if (i % 4 || u < .42) continue;
      for (let k = 0; k < 5; k++) {
        const petal = add(mill, leaf, mat(k < 3 ? '#bc80e7' : '#dfafff'), x, y - k * .116, z + .26);
        petal.scale.setScalar(.18 - k * .024);
      }
    }
  }

  // The little rose window echoes the spokes of the wheel.
  for (const s of sides) {
    const gable = G(mill, 0, 0, s * 3.7, s < 0 ? Math.PI : 0);
    for (const d of sides) {
      B(gable, beam, .21, 5.37, .19, d * 1.41, 5.76, .04);
      B(gable, oak, .2, 1.74, .18, d * 2.08, 6.57, .04).rotation.z = -d * .80;
      for (const edge of sides) {
        const x = d * 2.76 + edge * .85;
        B(gable, teal, .39, 1.29, .14, x, 4.55, .08);
        for (const y of [4.14, 4.96]) B(gable, '#174841', .4, .073, .09, x, y, .15);
      }
      windowLight(gable, d * 2.76, 4.58, .17, 1.44);
      windowBox(gable, d * 2.76, 3.58, .27);
      if (s < 0) windowLight(gable, d * 2.27, 1.53, -.12, 1.55);
    }
    if (s < 0) door(gable, 0, teal, -.15, 1.41);
    windowLight(gable, 0, 4.98, .1, 1.48);
    B(gable, beam, .22, 1.98, .18, 0, 9.2, .04);
    disc(gable, beam, 1.14, .25, 0, 7.49, .13);
    disc(gable, glow('#ffcf66'), .93, .08, 0, 7.49, .27);
    R(gable, gold, .985, .055, 0, 7.49, .29);
    for (let i = 0; i < 4; i++) B(gable, beam, .075, 1.9, .08, 0, 7.49, .34).rotation.z = i * tau / 8;
    disc(gable, gold, .19, .12, 0, 7.49, .4, 8);

    const wall = G(mill, s * 4, 0, 0, s * Math.PI / 2);
    door(wall, 0, teal, .08, 1.35);
    for (const d of sides) {
      B(wall, beam, .17, 2.79, .26, d * 1.14, 4.55, .1);
      B(wall, oak, .16, 3.57, .2, d * 2.36, 4.6, .12).rotation.z = d * .74;
      windowLight(wall, d * 2.25, 1.6, .06, 1.43);
      windowBox(wall, d * 2.25, .19, .36);
      B(wall, beam, .1, .1, .92, d * 1.22, 2.67, .39);
      place(wall, 'StreetLantern', d * 1.22, 1.82, .71);
    }
    windowLight(wall, 0, 4.62, .13, 1.7);
    windowBox(wall, 0, 3.57, .4);
    // A dormer breaks the long sweep of the roof above the door.
    B(wall, cream, 2.33, 1.34, 2.8, 0, 7, -1.76);
    add(wall, prism(2.33, 1.06, 2.8), mat(cream), 0, 7.67, -1.76);
    roof(wall, 2.31, 2.8, 1.29, '#468587', 7.53, 'z', 0, -.36);
    windowLight(wall, 0, 7.12, -.32, 1.23);
  }

  // A pegged paddle wheel on two timber rims. The axle projects through
  // the fixed bearing on the river side.
  const wheel = G(mill, 0, 2.05, 5);
  wheel.name = 'Mill wheel';
  disc(wheel, beam, .33, 3.1, 0, 0, -.15);
  disc(wheel, gold, .25, .21, 0, 0, 1.44, 8);
  for (const s of sides) {
    disc(wheel, oak, .59, .25, 0, 0, s * .82);
    R(wheel, gold, .43, .04, 0, 0, s * .952);
    for (let i = 0; i < 24; i++) {
      const a = i * tau / 24, x = Math.cos(a), y = Math.sin(a);
      B(wheel, beam, .34, .63, .18, x * 2.28, y * 2.28, s * .78).rotation.z = a;
      B(wheel, oak, .18, .61, .1, x * 2.28, y * 2.28, s * .89).rotation.z = a;
      disc(wheel, gold, .06, .075, x * 2.28, y * 2.28, s * .955, 6);
      if (!(i % 3)) B(wheel, '#ab6134', 2.22, .19, .17, x * 1.17, y * 1.17, s * .78).rotation.z = a;
      if (s > 0) B(wheel, i % 2 ? '#bc7847' : '#d18c4d', .56, .12, 1.63, x * 2.36, y * 2.36, 0).rotation.z = a - .19;
    }
  }
  B(mill, beam, .36, 3.2, .35, 0, .55, 6.16);
  B(mill, '#576462', .81, .66, .4, 0, 2.05, 6.16);
  for (const s of sides) B(mill, oak, .25, 3, .26, s * .72, .36, 6.16).rotation.z = s * .54;
  batchScenery(mill);

  // A second wheel catches the cascade in the view through the gate.
  // Reuse the batched paddles and share the same accelerating clock.
  const cascadeWheel = wheel.clone();
  cascadeWheel.position.set(0,0,0);
  cascadeWheel.name = 'Cascade wheel';
  sluice.add(cascadeWheel);
  for (const side of sides) {
    B(sluice, beam, .43, 3.14, .42, 0, -1.55, side*1.17);
    B(sluice, '#576462', .81, .66, .4, 0, 0, side*1.17);
    for (const s of sides)
      B(sluice, oak, .28, 3.45, .32, s*.81, -1.56, side*1.17).rotation.z = s*.49;
  }
  batchScenery(sluice);
  if (reducedMotion) return;
  // Drops ride up the downstream side, fall back to the surface, and vanish.
  const foam = new T.InstancedMesh(new T.IcosahedronGeometry(1), glow('#e7fffa'), 28);
  const drop = new T.Object3D();
  foam.frustumCulled = false;
  mill.add(foam);
  let speed = 1, wheelTime = 0;
  const wake = elapsed => {
    speed = T.MathUtils.smoothstep(elapsed, 2.6, 4.1);
    foam.visible = speed > 0;
  };
  anim((clock, dt) => {
    // Run the paddles and the lifted water on the same accelerating clock.
    wheelTime = speed ? wheelTime + speed * dt : 0;
    const t = wheelTime;
    cascadeWheel.rotation.z = wheel.rotation.z = -.42 * t;
    if (!speed || !mill.visible) return;
    for (let i = 0; i < foam.count; i++) {
      const u = (1.6 * t + i * .618) % 1;
      const size = .095 * Math.sin(u * Math.PI);
      drop.position.set(-1.06 - u * (1.4 + .56 * Math.sin(i)), -.35 + u * (1 - u) * (2.4 + Math.cos(i)),
        5.35 + 1.08 * Math.sin(i * 7) + .26 * u * Math.sin(i));
      drop.scale.set(size, size * 1.6, size);
      drop.updateMatrix();
      foam.setMatrixAt(i, drop.matrix);
    }
    foam.instanceMatrix.needsUpdate = true;
  });
  return wake;
};
