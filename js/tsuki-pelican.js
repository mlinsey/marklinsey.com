// A pelican riding a bicycle laps Ownbench: the unofficial benchmark circling the official one.
(() => {
  'use strict';
  const K = window.Kit, T = K.T;
  const { G, B, C, add, mat, solids, still, batchScenery } = K;
  const { sin, cos, PI, atan2, hypot, acos, exp, max, min } = Math;
  const WHEEL = 0.34, CRANK = 0.12;

  // ---------- shapes, all drawn in the side plane as [y, z] ----------

  // Straight tube between two joints, slanting from x to x1. One shared cylinder is stretched to fit.
  const rod = new T.CylinderGeometry(1, 1, 1, 8);
  function tube(g, c, r, [y0, z0], [y1, z1], x = 0, x1 = x) {
    const from = new T.Vector3(x, y0, z0), along = new T.Vector3(x1, y1, z1).sub(from);
    const m = add(g, rod, mat(c));
    m.scale.set(r, along.length(), r);
    m.position.copy(from).addScaledVector(along, 0.5);
    m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), along.normalize());
  }
  const ring = (g, c, r, t, x = 0) => {
    add(g, new T.TorusGeometry(r, t, 6, 32), mat(c), x).rotation.y = PI / 2;
  };
  const ball = new T.SphereGeometry(1, 10, 7);
  const bead = (g, c, x, y, z, rx, ry = rx, rz = rx) => add(g, ball, mat(c), x, y, z).scale.set(rx, ry, rz);
  // Smooth skin through [y, z, halfWidth, halfHeight, x] stations; feathers, bill and limbs are all lofts.
  // `lid` caps the upper half of each section, which gives the pouch its flat top and deep sag.
  function loft(g, c, stations, sides = 14, steps = 4, lid = 1) {
    const curve = pick => new T.CatmullRomCurve3(stations.map(pick), false, 'catmullrom');
    const path = curve(([y, z, , , x = 0]) => new T.Vector3(x, y, z));
    const size = curve(([, , w, h]) => new T.Vector3(w, h, 0));
    const rings = (stations.length - 1) * steps, position = [], index = [];
    for (let i = 0; i <= rings; i++) {
      const p = path.getPoint(i / rings), d = path.getTangent(i / rings), s = size.getPoint(i / rings);
      for (let j = 0; j < sides; j++) {
        const a = j / sides * PI * 2, up = min(lid, sin(a) * max(s.y, 0.001));
        const k = i * sides + j, n = i * sides + (j + 1) % sides;
        position.push(p.x + cos(a) * max(s.x, 0.001), p.y + up * d.z, p.z - up * d.y);
        if (i < rings) index.push(k, n, k + sides, n, n + sides, k + sides);
      }
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(position, 3));
    geo.setIndex(index);
    geo.computeVertexNormals();
    return add(g, geo, mat(c));
  }

  // The model travels toward +z, with +x on the rider's left. Its origin is on the ground between the wheels.
  function pelicanBicycle(parent) {
    const cream = '#fff5e0', shade = '#ecdcc0', ink = '#302a35', yellow = '#ffc23a', orange = '#ff7d1a';
    const paint = '#1f9a94', brass = '#dba24c', tyre = '#293038', leather = '#7a4a2e', wicker = '#d3a05f';
    const scales = '#6fa6c0', fin = '#4c7f9e';
    const root = G(parent);

    // Every frame tube ends on a shared joint.
    const rear = [WHEEL, -0.47], front = [WHEEL, 0.47], bottom = [0.3, -0.05], seat = [0.76, -0.2];
    const headLow = [0.7, 0.325], headTop = [0.88, 0.267], stem = [0.955, 0.243], bend = [0.965, 0.25];
    const frame = G(root);
    tube(frame, paint, 0.02, bottom, seat);             // seat tube
    tube(frame, paint, 0.02, seat, [0.79, 0.296]);      // top tube
    tube(frame, paint, 0.022, bottom, [0.74, 0.312]);   // down tube
    tube(frame, paint, 0.027, headLow, headTop);        // head tube
    for (const x of [-0.042, 0.042]) {
      tube(frame, paint, 0.013, bottom, rear, x);       // chainstays
      tube(frame, paint, 0.013, seat, rear, x);         // seatstays
      tube(frame, paint, 0.016, headLow, front, x);     // fork blades
    }
    // Fork crown, seat cluster, bottom bracket and hubs.
    for (const [c, r, joint] of [[paint, 0.018, headLow], [paint, 0.016, seat], [brass, 0.025, bottom],
      [brass, 0.025, rear], [brass, 0.025, front]]) tube(frame, c, r, joint, joint, -0.058, 0.058);
    tube(frame, brass, 0.014, seat, [0.8, -0.213]);
    loft(frame, leather, [[0.82, -0.35, 0.02, 0.01], [0.81, -0.32, 0.09, 0.026], [0.8, -0.23, 0.07, 0.026],
      [0.805, -0.09, 0.022, 0.018], [0.805, -0.07, 0.004, 0.004]]);
    tube(frame, brass, 0.015, headTop, stem);
    for (const s of [-1, 1]) {                          // swept-back handlebars and grips
      tube(frame, brass, 0.014, stem, bend, 0, s * 0.15);
      tube(frame, brass, 0.014, bend, [0.965, 0.11], s * 0.15, s * 0.21);
      tube(frame, leather, 0.02, [0.965, 0.18], [0.965, 0.07], s * 0.18, s * 0.227);
    }
    bead(frame, brass, 0.13, 1, 0.248, 0.034, 0.028);   // thumb bell
    tube(frame, ink, 0.007, [0.372, -0.05], [0.374, -0.47], -0.06); // chain, on the rider's right
    tube(frame, ink, 0.007, [0.228, -0.05], [0.306, -0.47], -0.06);
    tube(frame, ink, 0.034, rear, rear, -0.066, -0.054);
    // Lunch rides up front in a banded wicker basket.
    tube(frame, brass, 0.012, [0.83, 0.28], [0.83, 0.4]);
    for (const [c, top, base, h, y] of [[wicker, 0.105, 0.09, 0.14, 0.83], [leather, 0.101, 0.099, 0.01, 0.795],
      [leather, 0.106, 0.104, 0.01, 0.845], [wicker, 0.112, 0.112, 0.018, 0.897]]) C(frame, c, top, base, h, 0, y, 0.43, 14);
    const fish = still(G(frame, 0, 0.92, 0.46));
    fish.scale.setScalar(0.88);
    loft(fish, scales, [[0.075, -0.15, 0.008, 0.016], [0.045, -0.1, 0.022, 0.03], [0.01, 0, 0.042, 0.06],
      [0.015, 0.08, 0.04, 0.052], [0.03, 0.145, 0.018, 0.022], [0.035, 0.16, 0.001, 0.001]], 8, 2);
    loft(fish, fin, [[0.075, -0.14, 0.008, 0.014], [0.1, -0.18, 0.008, 0.04], [0.118, -0.21, 0.004, 0.06]], 6, 2);
    loft(fish, fin, [[0.055, 0.06, 0.008, 0.01], [0.075, 0.01, 0.007, 0.03], [0.085, -0.045, 0.001, 0.002]], 6, 2);
    for (const s of [-1, 1]) {
      bead(fish, cream, s * 0.034, 0.035, 0.095, 0.012, 0.018, 0.018);
      bead(fish, ink, s * 0.043, 0.037, 0.097, 0.006, 0.01, 0.01);
    }

    // Dark tyre outside a cream rim, so the wheels read against pale paving and dark timber alike.
    const wheels = [rear, front].map(hub => {
      const w = G(root, 0, ...hub), r = WHEEL - 0.05;
      ring(w, tyre, WHEEL - 0.024, 0.024);
      ring(w, cream, WHEEL - 0.055, 0.013);
      for (let i = 0; i < 6; i++) {
        const y = r * cos(i * PI / 6), z = r * sin(i * PI / 6);
        tube(w, brass, 0.006, [-y, -z], [y, z]);
      }
      return w;
    });
    const crankset = G(root, 0, ...bottom);
    ring(crankset, brass, 0.072, 0.009, -0.06);
    for (const s of [-1, 1]) {
      tube(crankset, brass, 0.008, [-0.05, s * 0.05], [0.05, s * -0.05], -0.06); // chainring spider
      tube(crankset, ink, 0.013, [0, 0], [s * CRANK, 0], s * 0.072);             // opposed crank arms
    }

    // The body rocks on the saddle and carries the tail, neck, head and pouch.
    const SEAT_Y = 0.815, body = G(root, 0, SEAT_Y, -0.22);
    loft(body, cream, [[0.4, 0.27, 0.01, 0.01], [0.36, 0.22, 0.13, 0.13], [0.25, 0.08, 0.212, 0.212],
      [0.17, -0.09, 0.205, 0.195], [0.1, -0.22, 0.14, 0.12], [0.075, -0.31, 0.075, 0.055], [0.085, -0.37, 0.035, 0.022]], 20, 5);
    const tail = G(body, 0, 0.075, -0.33);
    for (const s of [-1, 0, 1]) loft(tail, cream, [[0, 0.06, 0.04, 0.03], [0.02, -0.07, 0.045, 0.022],
      [0.05, -0.15, 0.03, 0.012], [0.055, -0.165, 0.005, 0.004]], 8, 2).rotation.y = s * 0.45;
    const neck = G(body, 0, 0.3, 0.17);
    loft(neck, cream, [[-0.08, -0.05, 0.13, 0.14], [0.02, 0.08, 0.095, 0.095], [0.11, 0.13, 0.066, 0.064],
      [0.19, 0.075, 0.052, 0.052], [0.27, -0.02, 0.046, 0.048], [0.36, -0.045, 0.047, 0.05],
      [0.44, 0, 0.052, 0.054], [0.47, 0.06, 0.05, 0.05]], 16, 5);
    const head = G(neck, 0, 0.46, 0.07);
    loft(head, cream, [[0, -0.11, 0.01, 0.01], [0, -0.08, 0.066, 0.068], [0, 0, 0.088, 0.092],
      [-0.02, 0.09, 0.06, 0.06], [-0.03, 0.13, 0.03, 0.03]], 16, 5);
    for (const s of [-1, 1]) {
      bead(head, yellow, s * 0.056, 0.012, 0.045, 0.036, 0.045, 0.05);
      bead(head, ink, s * 0.082, 0.02, 0.048, 0.017, 0.024, 0.024);
      bead(head, cream, s * 0.096, 0.03, 0.055, 0.008);
    }
    const bill = still(G(head, 0, -0.01, 0.07));
    bill.rotation.x = 0.27;
    loft(bill, yellow, [[0, -0.02, 0.05, 0.045], [0.005, 0.12, 0.048, 0.028], [0, 0.45, 0.042, 0.02],
      [0, 0.68, 0.05, 0.018], [-0.012, 0.76, 0.026, 0.02], [-0.045, 0.785, 0.006, 0.006]]);
    // The pouch hangs from the bill line, so stretching its pivot makes it wobble without detaching.
    const pouch = G(bill);
    loft(pouch, orange, [[-0.01, -0.07, 0.03, 0.03], [-0.01, 0.01, 0.055, 0.1], [-0.01, 0.13, 0.074, 0.24], [-0.01, 0.28, 0.074, 0.28],
      [-0.01, 0.43, 0.062, 0.16], [-0.01, 0.58, 0.05, 0.06], [-0.005, 0.72, 0.03, 0.015]], 18, 5, 0.008);

    // Wings pivot at the grips, so the black fingertips never let go.
    const wings = [-1, 1].map(s => {
      const w = G(root, s * 0.208, 0.975, 0.12);
      loft(w, shade, [[0, 0.03, 0.02, 0.02], [0.02, -0.06, 0.028, 0.045, s * 0.012], [0.07, -0.17, 0.034, 0.08, s * 0.016],
        [0.13, -0.28, 0.034, 0.085, s * -0.02], [0.16, -0.37, 0.012, 0.03, s * -0.06]], 12);
      for (const k of [0, 1, 2]) {
        loft(w, ink, [[0.012, -0.04, 0.012, 0.018], [0.02, 0.03, 0.018, 0.021], [0.008, 0.075, 0.013, 0.015],
          [0.002, 0.088, 0.004, 0.005]], 8, 2).rotation.x = k * 0.45 - 0.25;
        const l = 1 - k * 0.14;
        const feather = loft(w, ink, [[0, 0.05, 0.012, 0.03], [0, -0.1 * l, 0.016, 0.042, s * 0.004],
          [0, -0.22 * l, 0.014, 0.036, s * -0.03], [0, -0.3 * l, 0.004, 0.01, s * -0.075]], 8, 3);
        feather.position.set(s * 0.016, 0.105 - k * 0.05, k * 0.03 - 0.27);
        feather.rotation.x = -0.38 - k * 0.14;
      }
      for (const m of w.children) m.castShadow = false; // the body's shadow covers them
      return w;
    });

    // The foot shares the pedal's pivot, so it can't slip off. pose() solves the thigh and shin.
    const THIGH = 0.33, SHIN = 0.36, HIP_Y = 0.892, HIP_Z = -0.1, ANKLE_Y = 0.06, ANKLE_Z = -0.05;
    const legs = [-1, 1].map(s => {
      const [thigh, shin, pedal] = [0, 0, 0].map(() => G(root, s * 0.118));
      loft(thigh, cream, [[0.06, 0, 0.02, 0.02], [0, 0, 0.07, 0.085], [-0.18, 0, 0.055, 0.062],
        [-THIGH, 0, 0.03, 0.03], [-THIGH - 0.02, 0, 0.005, 0.005]], 12, 3);
      loft(shin, orange, [[0.028, 0, 0.004, 0.004], [0, 0, 0.03, 0.03], [-0.06, 0, 0.02, 0.02], [-SHIN, 0, 0.019, 0.019]], 8, 3);
      B(pedal, ink, 0.11, 0.026, 0.08, s * -0.004, 0, 0);
      // Webbed foot: a flat paddle on the pedal, with three toes standing proud of the web.
      loft(pedal, orange, [[ANKLE_Y + 0.01, ANKLE_Z - 0.01, 0.019, 0.019], [0.034, -0.035, 0.028, 0.024],
        [0.021, 0.03, 0.05, 0.013], [0.018, 0.085, 0.07, 0.008], [0.017, 0.1, 0.06, 0.004]], 10, 3);
      for (const k of [-1, 0, 1]) loft(pedal, orange, [[0.028, -0.03, 0.012, 0.012], [0.024, 0.07, 0.013, 0.013],
        [0.018, 0.125 - 0.012 * k * k, 0.004, 0.005]], 6, 2).rotation.y = k * 0.5;
      return { s, thigh, shin, pedal };
    });
    batchScenery(root);

    function pose(crank, wheel, t) {
      const push = sin(crank), beat = crank * 2; // two pedal strokes per turn
      wheels[0].rotation.x = wheels[1].rotation.x = wheel;
      crankset.rotation.x = crank;
      const bob = 0.008 * cos(beat);
      body.position.y = SEAT_Y + bob;
      body.rotation.z = -0.03 * push;
      neck.rotation.x = 0.05 * sin(beat + 0.6);
      head.rotation.x = 0.03 * sin(t * 1.3) - neck.rotation.x;
      head.rotation.z = -body.rotation.z;
      pouch.scale.y = 1 + 0.06 * sin(beat - 0.9);
      pouch.rotation.z = 0.1 * sin(crank - 0.6);
      tail.rotation.y = 0.16 * push;
      for (let i = 0; i < 2; i++) {
        const { s, thigh, shin, pedal } = legs[i];
        wings[i].rotation.set(bob * 2, 0, s * 0.025 * sin(beat + t));
        const py = bottom[0] + s * CRANK * cos(crank), pz = bottom[1] + s * CRANK * push, tilt = 0.14 * s * push;
        pedal.position.y = py; pedal.position.z = pz; pedal.rotation.x = tilt;
        // Two-bone IK from hip to ankle, taking the solution with the knee forward.
        const ay = py + ANKLE_Y * cos(tilt) - ANKLE_Z * sin(tilt), az = pz + ANKLE_Y * sin(tilt) + ANKLE_Z * cos(tilt);
        const hy = HIP_Y + bob, d = min(hypot(ay - hy, az - HIP_Z), THIGH + SHIN - 0.001);
        const lean = atan2(HIP_Z - az, hy - ay) - acos((THIGH * THIGH + d * d - SHIN * SHIN) / (2 * THIGH * d));
        const ky = hy - THIGH * cos(lean), kz = HIP_Z - THIGH * sin(lean);
        thigh.position.y = hy; thigh.position.z = HIP_Z; thigh.rotation.x = lean;
        shin.position.y = ky; shin.position.z = kz; shin.rotation.x = atan2(kz - az, ky - ay);
      }
    }
    return { root, pose };
  }

  // The lane is an ellipse in the courtyard's coordinates. It rounds the building, the owls' desk
  // and the scales, and passes a few steps in front of Tsuki's stop.
  const LANE = { rx: 6.9, rz: 6.5, z: 0.7 }, CRUISE = 2.2, SPRINT = 4;

  function pelicanCyclist(mark, reducedMotion) {
    const { x, z, nx, nz } = mark;
    const { root, pose } = pelicanBicycle(mark.group);
    root.name = 'PelicanCyclist';
    // Start behind the building, so the first pass is a surprise. Reduced motion parks him in front of
    // the owls' desk, in view on a phone too.
    let angle = reducedMotion ? 0.1 : PI + 0.7, speed = CRUISE, rolled = 0;
    let sprintUntil = -1, greeted = false;

    const solid = { r: 0.48 };
    function place(lx, lz) {
      solid.x = x + nz * lx + nx * lz;
      solid.z = z - nx * lx + nz * lz;
    }
    // Walking routes are planned once, around the colliders as the town is built. They have to go
    // around a parked bike. A moving one starts inside the building, where the ground is closed already.
    if (reducedMotion) place(LANE.rx * sin(angle), LANE.z + LANE.rz * cos(angle));
    else place(0, -1.7);
    solids.push(solid);

    function update(time, dt, player) {
      // Tsuki's offset in courtyard coordinates.
      const dx = player.x - x, dz = player.z - z;
      const across = dx * nz - dz * nx, along = dx * nx + dz * nz;
      let tx = LANE.rx * cos(angle), tz = -LANE.rz * sin(angle);
      const stride = hypot(tx, tz);
      const px = across - LANE.rx * sin(angle), pz = along - LANE.z - LANE.rz * cos(angle);
      const ahead = (px * tx + pz * tz) / stride, aside = Math.abs(px * tz - pz * tx) / stride;
      if (!reducedMotion) {
        // Brake for a dog in the lane.
        const goal = ahead > 0 && ahead < 2.8 && aside < 1.1 ? 0 : time < sprintUntil ? SPRINT : CRUISE;
        speed += (goal - speed) * (1 - exp(-(goal ? 2.5 : 6) * dt));
        angle += speed * dt / stride;
        rolled += speed * dt;
        tx = LANE.rx * cos(angle); tz = -LANE.rz * sin(angle);
      }
      const lx = LANE.rx * sin(angle), lz = LANE.z + LANE.rz * cos(angle);
      root.position.set(lx, 0.042, lz);
      // Lean gently into the constant left turn.
      root.rotation.set(0, atan2(tx, tz), reducedMotion ? 0 : -0.016 * speed * speed);
      pose(rolled / WHEEL / 2.1, rolled / WHEEL, reducedMotion ? 0 : time);
      place(lx, lz);

      if (hypot(dx, dz) > 17) greeted = false;
      // Wait until he has ridden past, so the thought bubble doesn't cover him.
      if (!greeted && (reducedMotion || ahead < -1.8) && hypot(px, pz) < 5.4) {
        return {
          thought: 'A pelican riding a bicycle?!',
          key: 'cameo-pelican',
          cooldown: 16,
          onlyIfIdle: true,
          ack() { greeted = true; },
        };
      }
      return null;
    }

    function onBark(time, player) {
      if (hypot(player.x - x, player.z - z) > 14) return null;
      sprintUntil = time + 2.6;
      greeted = true;
      return {
        thought: 'Both wheels are round! It passes!',
        sound: 'bicycle',
        announcement: 'Pelican on a bicycle: ding ding!',
      };
    }

    return {
      id: 'pelican-cyclist',
      root,
      solid,
      get worldPos() { return { x: solid.x, z: solid.z }; },
      update,
      onBark,
      get state() { return { angle, speed, rolled }; },
    };
  }

  window.TsukiPelican = { pelicanCyclist };
})();
