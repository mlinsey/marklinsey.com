// The places in TsukiLand. Each builder gets a group whose origin
// is the front step: +z comes out toward the street, +x is to a visitor's right.
// The middle of the yard (|x| < 1.1) stays clear so Tsuki can walk up.
window.Town = (() => {
  'use strict';
  const K = window.Kit;
  const { T, anim, mat, glow, glass, dark, light, skin, art, text, add, B, C, S, N, PL, R, G, prism, block, roof, hip, win, door, awning, chimney, plaque, easel, crate, barrel, planter, bush, lamp, bench, books, flag, hangSign, pennants, rect, disc, line } = K;
  const WOOD = '#997351';
  const DWOOD = '#6f4a32';
  const INK = '#2a2440';
  const GOLD = '#dabb77';
  const RED = '#bd6551';
  const BLUE = '#527d92';
  const tilt = (m, x = 0, y = 0, z = 0) => { m.rotation.set(x, y, z); return m; };
  const paper = art(12, 16, (g) => {
    rect(g, '#fffaf0', 0, 0, 12, 16);
    rect(g, INK, 1, 1, 10, 3);
    for (let i = 0; i < 5; i++) rect(g, '#9a8f86', 1, 6 + i * 2, 10 - (i % 3) * 2, 1);
  });

  const BUILD = {
    // The Gazette: the town paper.
    blog(lot, mark) {
      const g = G(lot);
      block(g, 5, 3.1, 4.2, 'plaster', '#f6ecd2', '#8a5a3a');
      roof(g, 5, 4.2, 1.9, '#2f8f8a', 3.1);
      chimney(g, 1.6, 4.5, -2.6);
      door(g, -1.3, '#2f8f8a');
      win(g, 0.9, 1.5, 0.04, 0, 1.5);
      win(g, -1.3, 2.55, 0.04, 0, 0.6);
      plaque(g, mark, 1.5, 0.9, 3.75, 0.5).rotation.x = 0.5;
      hangSign(g, -2.1, 2.2, 0, (c) => { line(c, INK, 4, 11, 11, 3, 2); rect(c, '#fffaf0', 10, 2, 3, 3); });
      // Newspaper rack, with today's edition.
      const rack = G(g, 2.4, 0, 1.2, -0.5);
      B(rack, DWOOD, 1.1, 1.4, 0.12, 0, 0.7, -0.2);
      for (let i = 0; i < 3; i++) tilt(PL(rack, paper, 0.5, 0.66, -0.28 + i * 0.28, 0.5 + i * 0.3, -0.1 + i * 0.01), -0.2);
      B(rack, DWOOD, 1.1, 0.08, 0.4, 0, 0.1, 0);
      // Bundles waiting for the delivery round.
      for (let i = 0; i < 3; i++) {
        B(g, '#fffaf0', 0.6, 0.22, 0.44, -2.5, 0.11 + i * 0.23, 1.5, i * 0.2);
        B(g, RED, 0.62, 0.23, 0.06, -2.5, 0.11 + i * 0.23, 1.5, i * 0.2);
      }
      // A typewriter that never stops.
      B(g, WOOD, 0.9, 0.08, 0.6, 2.3, 0.7, 2.4);
      for (const [x, z] of [[-0.35, -0.22], [0.35, -0.22], [-0.35, 0.22], [0.35, 0.22]]) B(g, DWOOD, 0.08, 0.7, 0.08, 2.3 + x, 0.35, 2.4 + z);
      B(g, INK, 0.6, 0.2, 0.4, 2.3, 0.84, 2.4);
      const carriage = B(g, '#5a5a6a', 0.7, 0.08, 0.1, 2.3, 0.98, 2.26);
      carriage.name = 'TypewriterCarriage';
      const sheet = PL(g, paper, 0.36, 0.5, 2.3, 1.2, 2.24);
      anim((t) => {
        const k = (t * 0.5) % 1;
        carriage.position.x = 2.42 - k * 0.24;
        sheet.position.y = 1.14 + ((t * 0.05) % 1) * 0.16;
      });
      // Loose pages on the breeze.
      const pages = [0, 1, 2].map(() => PL(g, paper, 0.3, 0.4, 0, 0, 0));
      anim((t) => pages.forEach((p, i) => {
        const k = (t * 0.12 + i / 3) % 1;
        p.position.set(-2.4 + k * 5 + Math.sin(k * 9 + i) * 0.5, 1 + k * 4 + Math.sin(k * 14) * 0.3, 1.5 - k * 3);
        p.rotation.set(t * 2 + i, t * 1.3, i);
        p.scale.setScalar(Math.min(1, (1 - k) * 4, k * 6));
      }));
      // A postbox with a flag that pops up.
      B(g, DWOOD, 0.1, 1.0, 0.1, -1.9, 0.5, 2.7);
      B(g, RED, 0.36, 0.3, 0.5, -1.9, 1.1, 2.7);
      const post = G(g, -1.7, 1.1, 2.7);
      B(post, GOLD, 0.04, 0.34, 0.1, 0, 0.17, 0);
      anim((t) => { post.rotation.x = Math.max(0, Math.sin(t * 0.8)) * -1.4; });
      planter(g, 0.9, 0.35, 1.5);
      K.batchScenery(g);
      return 4.6;
    },

    // Lantern Reader: a reading room under a lighthouse lamp.
    'lantern-reader'(g, mark, blockScenery) {
      block(g, 4.2, 2.9, 4, 'stone', '#d9d2c2', '#a59c8a', -0.6);
      hip(g, 4.2, 4, 1.5, '#48556d', 2.9, -0.6);
      door(g, -0.6, '#48556d');
      win(g, -2.0, 1.5, 0.04, 0, 1, '#fff6dc', true);
      plaque(g, mark, 1.5, -0.6, 2.75, 0.3);
      // Set the detached lantern on the street corner, above the hedges across the valley.
      const tower = G(g, -7.2 * mark.nx, 0, 9.2);
      tower.scale.set(1.35, 1.6, 1.35);
      blockScenery(tower.position.x, tower.position.z, 1.55, true);
      window.TownModels.place(tower, 'ReaderBeacon');
      const beam = G(tower, 0, 5.95, 0);
      const ray = add(beam, new T.ConeGeometry(1.1, 6, 10, 1, true), glass('#fff3b8', 0.22), 0, 0, 3.4);
      ray.rotation.x = -Math.PI / 2;
      ray.castShadow = false;
      const ray2 = ray.clone();
      ray2.position.z = -3.4;
      ray2.rotation.x = Math.PI / 2;
      beam.add(ray2);
      anim((t) => { beam.rotation.y = t * 0.6; });
      win(tower, 0, 2.6, 1.02, 0, 0.6, '#fff6dc', true);
      // The newsstand shows the same headline before and after a rewrite.
      const news = G(g, -2.43, 0, 1.68, .42);
      for (const x of [-.73, .73]) B(news, DWOOD, .13, 2.58, .14, x, 1.29, 0);
      B(news, '#315f55', 1.98, 1.94, .19, 0, 1.56, 0);
      B(news, GOLD, 2.13, .14, .29, 0, 2.54, 0);
      PL(news, art(176, 172, c => {
        rect(c, '#fff1ce', 0, 0, 176, 172);
        text(c, 'GUESS WHAT?!', 88, 22, '#934239', 21);
        line(c, RED, 11, 29, 164, 12, 4);
        text(c, 'One biscuit.', 88, 59, '#23483f', 22);
        for (let i = 0; i < 7; i++) rect(c, '#9e856c', 12, 86+i*11, i%2 ? 58 : 68, 4);
      }, false), 1.79, 1.74, 0, 1.56, .11);
      const biscuit = G(news, .45, 1.17, .19);
      biscuit.rotation.z = .55;
      B(biscuit, GOLD, .58, .19, .13, 0, 0, 0);
      for (const x of [-.27, .27]) for (const y of [-.088, .088]) S(biscuit, GOLD, .128, x, y, 0);
      K.batchScenery(news);
      // A string of little lanterns across the front.
      const lights = [0, 1, 2, 3, 4].map((i) => {
        const x = -2.6 + i * 1.0;
        const y = 2.75 - Math.sin((i / 4) * Math.PI) * 0.35;
        B(g, INK, 0.02, 0.2, 0.02, x, y + 0.2, 0.25);
        const l = add(g, new T.BoxGeometry(0.2, 0.26, 0.2), new T.MeshBasicMaterial({ color: '#ffe08a' }), x, y, 0.25);
        l.castShadow = false;
        return l;
      });
      anim((t) => lights.forEach((l, i) => {
        l.rotation.z = Math.sin(t * 2 + i) * 0.2;
        l.material.color.setHSL(0.12, 1, 0.68 + Math.sin(t * 7 + i * 2.4) * 0.06);
      }));
      // Somewhere to read, and something to read.
      bench(g, 2.3, 1.7, -0.5);
      tilt(PL(g, paper, 0.34, 0.44, 2.15, 0.58, 1.75), -1.3, 0, 0.5);
      tilt(PL(g, paper, 0.34, 0.44, 2.5, 0.58, 1.6), -1.3, 0, 0.4);
      for (let i = 0; i < 4; i++) B(g, '#fffaf0', 0.5, 0.1, 0.36, -1.6, 0.05 + i * 0.1, 2.6, i * 0.3);
      lamp(g, 3.0, 2.9, 2.2);
      bush(g, -2.9, 0.5, 0.5);
      return 7.2;
    },

    // Lantern Podcasts: a radio hut that is always on air.
    'lantern-podcasts'(g, mark) {
      block(g, 4.4, 2.8, 4, 'plank', '#765775', '#4c3c54');
      B(g, '#4c3c54', 4.7, 0.3, 4.3, 0, 2.95, -2);
      door(g, 1.2, GOLD);
      win(g, -1.0, 1.5, 0.04, 0, 1.3, '#dabb77');
      plaque(g, mark, 1.4, -1.0, 3.8, -0.4).rotation.x = -0.12;
      B(g, DWOOD, 0.1, 0.5, 0.1, -1.5, 3.25, -0.4);
      B(g, DWOOD, 0.1, 0.5, 0.1, -0.5, 3.25, -0.4);
      // ON AIR, blinking.
      const onAir = art(24, 10, (c) => { rect(c, '#5a0f14', 0, 0, 24, 10); text(c, 'ON AIR', 12, 6, '#ffffff', 7); }, false);
      const airSign = PL(g, onAir, 1.0, 0.42, 1.2, 2.35, 0.08);
      anim((t) => { airSign.material.color.setScalar(Math.sin(t * 3) > -0.3 ? 1.6 : 0.5); });
      // The mast, its blinking tip and the signal going out.
      const mast = G(g, 1.2, 3.1, -2.2);
      for (let i = 0; i < 4; i++) tilt(B(mast, '#c9c2d8', 0.07, 4.6, 0.07, Math.cos(i * 1.57 + 0.78) * 0.3, 2.3, Math.sin(i * 1.57 + 0.78) * 0.3), Math.sin(i * 1.57 + 0.78) * -0.12, 0, Math.cos(i * 1.57 + 0.78) * 0.12);
      for (let i = 0; i < 5; i++) B(mast, '#c9c2d8', 0.6 - i * 0.1, 0.05, 0.6 - i * 0.1, 0, 0.6 + i * 0.9, 0);
      const tip = add(mast, new T.IcosahedronGeometry(0.14, 1), new T.MeshBasicMaterial({ color: RED }), 0, 4.7, 0);
      const rings = [0, 1, 2].map(() => {
        const r = add(mast, new T.TorusGeometry(0.5, 0.035, 5, 20), glass(GOLD, 0.8), 0, 4.7, 0);
        r.castShadow = false;
        return r;
      });
      anim((t) => {
        tip.material.color.set(Math.sin(t * 4) > 0 ? '#ff4a3a' : '#5a1a1a');
        rings.forEach((r, i) => {
          const k = (t * 0.5 + i / 3) % 1;
          r.scale.setScalar(0.3 + k * 4);
          r.material.opacity = (1 - k) * 0.8;
          r.rotation.y = t * 0.3;
        });
      });
      // The broadcast runs for ten minutes. One light per story.
      const studio = G(g, 2.5, 0, 1.57, -.39);
      B(studio, DWOOD, 1.84, 1.07, .87, 0, .54, 0);
      B(studio, GOLD, 1.94, .09, .99, 0, 1.09, 0);
      PL(studio, art(120, 45, c => {
        rect(c, INK, 0, 0, 120, 45);
        text(c, '10:00', 60, 23, '#ffcf72', 36);
      }, false), 1.53, .57, 0, .65, .45);
      K.bulbs(studio, '#ffc060', 5, .29, .21, .46);
      C(studio, INK, .24, .38, .16, 0, 1.2, 0);
      C(studio, GOLD, .055, .06, .74, 0, 1.58, 0);
      S(studio, '#ecddc6', .4, 0, 2.17, 0, 1, 1.5, 1);
      for (let i = -2; i <= 2; i++) R(studio, INK, .405 - i*i*.013, .034, 0, 2.17 + i*.125, 0).rotation.x = Math.PI/2;
      for (const x of [-.45, .45]) B(studio, GOLD, .08, .69, .1, x, 1.9, 0);
      B(studio, GOLD, .95, .09, .1, 0, 1.55, 0);
      K.batchScenery(studio);
      // Tape reels on the wall, and a pair of headphones.
      const reels = [-0.45, 0.45].map((x) => {
        const r = C(g, '#fffaf0', 0.26, 0.26, 0.06, -1.0 + x, 2.5, 0.06, 10);
        r.rotation.x = Math.PI / 2;
        B(r, INK, 0.5, 0.08, 0.08, 0, 0.02, 0);
        return r;
      });
      anim((t) => reels.forEach((r) => { r.rotation.y = t * 1.5; }));
      B(g, DWOOD, 0.1, 1.1, 0.1, 2.3, 0.55, 2.7);
      R(g, INK, 0.2, 0.035, 2.3, 1.2, 2.7);
      S(g, RED, 0.1, 2.1, 1.12, 2.7);
      S(g, RED, 0.1, 2.5, 1.12, 2.7);
      barrel(g, -1.6, 2.8);
      return 6.6;
    },

    // ownthread: the tailor's.
    ownthread(lot, mark) {
      const g = G(lot);
      const oak = skin('plank', '#836548', '#614b39', 1, 2);
      block(g, 5, 3, 4.2, 'plaster', '#e5ccaa', '#ae9074');
      roof(g, 5, 4.2, 1.9, '#777b78', 3, 'z');
      const gable = new T.Shape();
      gable.moveTo(-2.67, 3.01); gable.lineTo(0, 4.82); gable.lineTo(2.67, 3.01); gable.closePath();
      add(g, new T.ShapeGeometry(gable), mat('#dbc29d'), 0, 0, .367);
      for (const side of [-1, 1]) {
        const x = side * 2.43;
        B(g, oak, .19, 3.08, .17, x, 1.54, .049);
        const rafter = B(g, oak, 3.39, .16, .22, side * 1.35, 3.93, .385);
        rafter.rotation.z = -side * .594;
        B(g, oak, .14, 1.03, .13, side * 1.35, 3.49, .374);
        for (let i = 0; i < 6; i++) B(g, oak, .38, .17, .13, side*2.52, 2.94, .1 - i*.77);
      }
      B(g, oak, 5.55, .19, .24, 0, 3.04, .37);
      B(g, oak, .17, 2.9, .17, .65, 1.48, .049);
      block(g, 5.04, .31, 4.23, 'stone', '#c4b398', '#917e67', 0, 0, .025);
      win(g, -.04, 3.75, .40, 0, .76, '#a7855b');
      planter(G(g, -.04, 3.17, .5), 0, 0, 1.05);
      door(g, 1.48, '#607e77', .09, 1.12);
      win(g, -.87, 1.55, .11, 0, 1.66, '#b69870');
      awning(g, 2.58, -.87, 2.74, .07, '#a85a4c', '#e5cfad');
      chimney(g, 1.36, 4.26, -3.27);
      plaque(g, mark, .54, 2.15, 2.20, .12, 0, '#a88b65');
      hangSign(g, 2.4, 2.63, 0, (c) => { line(c, '#e9e4d5', 4, 3, 11, 10, 2); line(c, '#e9e4d5', 11, 3, 4, 10, 2); disc(c, RED, 4, 11, 2); disc(c, RED, 11, 11, 2); });
      // Dress forms; one turns on its stand.
      const forms = [
        window.TownModels.place(g, 'LinenForm', -2.5, 0, 1.2),
        window.TownModels.place(g, 'OchreForm', -1.7, 0, 2.3),
      ];
      anim((t) => { forms[0].rotation.y = t * 0.5; forms[1].rotation.y = Math.sin(t * 0.6) * 0.5; });
      // A washing line of finished pieces.
      B(g, DWOOD, 0.1, 2.2, 0.1, 1.5, 1.1, 2.6);
      B(g, DWOOD, 0.1, 2.2, 0.1, 3.1, 1.1, 0.5);
      const garments = [[RED, 0.2], ['#7ee787', 0.5], [BLUE, 0.8]].map(([c, k]) => {
        const p = G(g, 1.5 + 1.6 * k, 2.05 - Math.sin(k * Math.PI) * 0.2, 2.6 - 2.1 * k, 0.92);
        B(p, c, 0.5, 0.56, 0.04, 0, -0.3, 0);
        B(p, c, 0.84, 0.2, 0.04, 0, -0.12, 0);
        B(p, DWOOD, 0.04, 0.1, 0.06, -0.15, 0.02, 0);
        B(p, DWOOD, 0.04, 0.1, 0.06, 0.15, 0.02, 0);
        return p;
      });
      anim((t) => garments.forEach((p, i) => { p.rotation.x = Math.sin(t * 1.8 + i * 1.3) * 0.22; }));
      pennants(g, 1.5, 2.2, 2.6, 3.1, 2.2, 0.5, 1, 0.05);
      // A spool of thread with its needle.
      const spool = G(g, 2.6, 0, 2.2);
      C(spool, WOOD, 0.44, 0.44, 0.08, 0, 0.04, 0, 10);
      C(spool, RED, 0.32, 0.32, 0.6, 0, 0.38, 0, 10);
      C(spool, WOOD, 0.44, 0.44, 0.08, 0, 0.72, 0, 10);
      tilt(C(spool, '#d9dbe6', 0.03, 0.005, 1.3, 0.1, 1.0, 0, 5), 0, 0, -0.5);
      // Bolts of cloth.
      ['#b48cff', GOLD, '#7ee787', '#ff9bce'].forEach((c, i) => tilt(C(g, c, 0.14, 0.14, 1.0, -2.75 + (i % 2) * 0.3, 0.16 + Math.floor(i / 2) * 0.28, 2.9, 8), Math.PI / 2, 0, 0));
      // Button stepping stones.
      [[-0.8, 2.6, RED], [0.75, 1.9, BLUE], [-0.7, 1.2, GOLD]].forEach(([x, z, c]) => C(g, c, 0.3, 0.3, 0.05, x, 0.03, z, 10));
      K.batchScenery(g);
      return 4.9;
    },

    // BeanMap: a neighborhood espresso bar and city-by-city coffee directory.
    beanmap(lot, mark) {
      const g = G(lot);
      block(g, 5.0, 3.1, 4.2, 'brick', '#b86848', '#7c412c');
      roof(g, 5.0, 4.2, 1.7, '#3f524c', 3.1);
      chimney(g, -1.6, 4.3, -2.5);
      door(g, -1.35, '#3f524c', 0.04, 1.12);
      win(g, 0.95, 1.55, 0.05, 0, 1.65, '#ffe7b3', true);
      awning(g, 2.4, 0.95, 2.68, 0.08, '#9c4c36', '#f6e7c8');
      plaque(g, mark, 1.35, 0.95, 3.55, 0.16);
      hangSign(g, 2.35, 2.55, 0, (c) => {
        rect(c, '#fff6dc', 3, 5, 8, 6);
        rect(c, '#5c3422', 4, 6, 6, 2);
        rect(c, '#fff6dc', 11, 6, 2, 4);
        rect(c, GOLD, 2, 11, 10, 2);
      });
      // Bistro table with two steaming espresso cups on the sunny side.
      const table = G(g, 2.35, 0, 1.75);
      C(table, INK, 0.42, 0.48, 0.08, 0, 0.04, 0, 10);
      C(table, INK, 0.06, 0.08, 0.72, 0, 0.4, 0, 8);
      C(table, '#efe5cf', 0.62, 0.62, 0.07, 0, 0.78, 0, 16);
      const puffs = [];
      for (const [cx, cz] of [[-0.2, 0.1], [0.22, -0.08]]) {
        C(table, '#fffaf0', 0.11, 0.09, 0.14, cx, 0.89, cz, 10);
        C(table, '#4f2c1d', 0.09, 0.09, 0.02, cx, 0.95, cz, 10);
        for (let i = 0; i < 2; i++) {
          const s = S(table, glass('#fff8e8', 0.65), 0.06, cx, 1.05, cz);
          s.castShadow = false;
          puffs.push({ s, cx, cz, i });
        }
      }
      anim((t) => puffs.forEach(({ s, cx, cz, i }) => {
        const k = (t * 0.45 + i * 0.5 + cx) % 1;
        s.position.set(cx + Math.sin(k * 7 + i) * 0.06, 1.02 + k * 0.65, cz);
        s.scale.setScalar(0.55 + k * 0.9);
        s.material.opacity = (1 - k) * 0.6;
      }));
      // Two café chairs and burlap sacks of roasted beans.
      for (const [x, z, ry] of [[1.55, 2.15, 0.5], [3.15, 1.45, -2.5]]) {
        const ch = G(g, x, 0, z, ry);
        C(ch, WOOD, 0.24, 0.24, 0.05, 0, 0.45, 0, 10);
        for (const [lx, lz] of [[-0.14, -0.14], [0.14, -0.14], [-0.14, 0.14], [0.14, 0.14]]) B(ch, INK, 0.04, 0.45, 0.04, lx, 0.225, lz);
        B(ch, WOOD, 0.42, 0.4, 0.05, 0, 0.72, -0.2);
      }
      for (let i = 0; i < 3; i++) {
        S(g, i % 2 ? '#c49d6b' : '#b28858', 0.32, 2.65 - (i % 2) * 0.48, 0.26 + (i === 2 ? 0.38 : 0), 0.55 + (i === 1 ? 0.22 : 0), 1.15, 0.85, 0.9);
      }
      // A chalkboard A-frame with today's house espresso.
      const board = G(g, 1.45, 0, 2.85, -0.35);
      tilt(B(board, DWOOD, 0.78, 1.05, 0.06, 0, 0.52, -0.1), 0.18);
      tilt(B(board, DWOOD, 0.78, 1.05, 0.06, 0, 0.52, 0.1), -0.18);
      tilt(PL(board, art(24, 28, (c) => {
        rect(c, '#253532', 0, 0, 24, 28);
        text(c, 'BEAN', 12, 8, '#f3d69b', 7);
        text(c, 'MAP', 12, 16, '#fff6dc', 7);
        rect(c, '#a66242', 4, 22, 16, 2);
      }), 0.68, 0.9, 0, 0.54, 0.14), -0.18);
      planter(g, 0.95, 0.35, 1.5);
      K.batchScenery(g);
      return 4.8;
    },

    // TsukiLand: the town studio and overlook pavilion for the homepage itself.
    tsukiland(lot, mark) {
      const g = G(lot);
      block(g, 5.2, 3.2, 4.4, 'plaster', '#f1e7cf', '#9d8768');
      hip(g, 5.2, 4.4, 1.75, '#3b736c', 3.2);
      block(g, 5.26, 0.32, 4.46, 'stone', '#c4b89e', '#8f836d', 0, 0, 0.03);
      door(g, 0, '#a85a4c', 0.05, 1.2);
      win(g, -1.7, 1.65, 0.05, 0, 1.05, '#ffe8b8', true);
      win(g, 1.7, 1.65, 0.05, 0, 1.05, '#ffe8b8', true);
      plaque(g, mark, 1.35, 0, 3.05, 0.25);
      // Cupola and golden hilltop weathervane.
      const cup = G(g, 0, 4.85, -2.2);
      C(cup, '#f1e7cf', 0.65, 0.72, 0.75, 0, 0.38, 0, 8);
      N(cup, '#3b736c', 0.86, 0.65, 0, 1.05, 0, 8);
      const vane = G(cup, 0, 1.45, 0);
      C(vane, INK, 0.035, 0.035, 0.7, 0, 0.35, 0, 6);
      B(vane, GOLD, 0.95, 0.06, 0.06, 0, 0.65, 0);
      S(vane, GOLD, 0.11, -0.46, 0.65, 0);
      S(vane, GOLD, 0.11, 0.46, 0.65, 0);
      anim((t) => { vane.rotation.y = Math.sin(t * 0.45) * 0.9; });
      // Architect's drafting table with blueprints on the left side.
      const draft = G(g, -2.35, 0, 1.65, 0.45);
      for (const [x, z] of [[-0.5, -0.35], [0.5, -0.35], [-0.5, 0.35], [0.5, 0.35]]) B(draft, DWOOD, 0.08, 0.8, 0.08, x, 0.4, z);
      tilt(B(draft, WOOD, 1.35, 0.08, 0.95, 0, 0.86, 0), 0.24);
      tilt(PL(draft, art(24, 16, (c) => {
        rect(c, '#2d5a7b', 0, 0, 24, 16);
        rect(c, '#dceeff', 2, 2, 20, 1);
        rect(c, '#dceeff', 2, 13, 20, 1);
        rect(c, '#dceeff', 11, 2, 2, 12);
        disc(c, '#f3d69b', 12, 8, 2);
        rect(c, '#dceeff', 4, 6, 4, 3);
        rect(c, '#dceeff', 16, 6, 4, 3);
      }), 1.15, 0.78, 0, 0.92, 0.01), -Math.PI / 2 + 0.24);
      // Rolled-up town maps in a cooper's barrel.
      barrel(g, -2.75, 0.55);
      for (let i = 0; i < 3; i++) tilt(C(g, '#fff6dc', 0.06, 0.06, 0.7, -2.85 + i * 0.11, 1.05, 0.55 + (i % 2) * 0.08, 8), 0.12 * (i - 1), 0, 0.18 * (i - 1));
      // A three-way town signpost.
      const post = G(g, -1.6, 0, 2.75);
      C(post, DWOOD, 0.07, 0.09, 2.1, 0, 1.05, 0, 6);
      tilt(B(post, '#f1e7cf', 0.95, 0.22, 0.06, 0.32, 1.9, 0), 0, 0.3, 0);
      tilt(B(post, '#d5ae72', 0.95, 0.22, 0.06, -0.32, 1.58, 0), 0, -0.35, 0);
      tilt(B(post, '#c9785d', 0.95, 0.22, 0.06, 0.28, 1.26, 0), 0, -0.2, 0);
      planter(g, -1.7, 0.35, 1.0);
      planter(g, 1.7, 0.35, 1.0);
      K.batchScenery(g);
      return 6.4;
    },

    // A tide station, with a striped gauge and a little boat that rides the water.
    ebb(g, mark) {
      const house = G(g), teal = '#117e89', cream = '#fff0cd', red = '#d75239';
      block(house, 4.4, 2.92, 3.9, 'plank', '#83c9c1', '#459999');
      roof(house, 4.4, 3.9, 1.4, teal, 2.92, 'z');
      for (const s of [-1, 1]) {
        const x = s * 1.45;
        B(house, cream, .17, 2.95, .16, s * 2.13, 1.47, .02);
        C(house, INK, .48, .48, .16, x, 1.63, .08, 24).rotation.x = Math.PI/2;
        C(house, '#88d9ee', .39, .39, .16, x, 1.63, .11, 24).rotation.x = Math.PI/2;
        R(house, GOLD, .47, .07, x, 1.63, .16);
        B(house, cream, .06, .8, .08, x, 1.63, .23);
        B(house, cream, .8, .06, .08, x, 1.63, .23);
        for (const z of [-.6, -1.85, -3.1]) win(house, s*2.22, 1.55, z, s*Math.PI/2, .81);
      }
      door(house, 0, teal);
      plaque(house, mark, 1.44, 0, 3.02, .51);
      const dock = G(house, 2.5, 0, 1.65, -.44);
      C(dock, WOOD, 1.06, .94, .48, 0, .26, 0, 16);
      C(dock, '#41afc3', .99, .99, .04, 0, .52, 0, 32);
      for (let i = 0; i < 10; i++) {
        const y = .16 + i * .27;
        C(dock, i%2 ? red : cream, .105, .105, .27, .71, y, -.37);
        B(dock, INK, .16, .036, .06, .68, y, -.26);
      }
      S(dock, GOLD, .16, .71, 2.74, -.37);
      const boat = G(dock, -.16, .54, .08, .1);
      const hull = C(boat, red, .73, .48, .31, 0, .09, 0, 12);
      hull.scale.z = .51;
      B(boat, DWOOD, .057, 1.64, .057, 0, .99, 0);
      PL(boat, art(96, 96, c => {
        for (let i = 0; i < 85; i++) {
          rect(c, cream, 44-i*.47, i+4, i*.47, 1);
          rect(c, teal, 51, i+4, i*.51, 1);
        }
      }), 1.34, 1.34, 0, 1.02, .02);
      B(boat, red, .44, .19, .04, .2, 1.85, 0);
      anim(t => { boat.position.y = .55 + .043*Math.sin(t*1.8); boat.rotation.z = .11*Math.sin(t*1.8); });
      K.batchScenery(house);
      return 4.4;
    },

    // Launchmas. An alpine gift workshop at the end of Workshop Row.
    launchmas(g, mark) {
      const lodge = G(g), berry = '#ae3634', fir = '#1c6252', snow = '#fff3d9';
      block(lodge, 4.5, 3, 4, 'plank', berry, '#872a32');
      roof(lodge, 4.5, 4, 1.87, fir, 3, 'z');
      chimney(lodge, 1.52, 3.86, -2.76);
      for (const side of [-1,1]) {
        const x = side*1.46;
        B(lodge, snow, 3.32, .16, .24, side*1.3, 3.99, .41).rotation.z = -side*.61;
        B(lodge, DWOOD, .19, 3.03, .18, side*2.16, 1.5, .04);
        win(lodge, x, 1.5, .07, 0, .85, snow, true);
        B(lodge, fir, 1.06, .23, .44, x, .91, .24);
        for (let i = -2; i<=2; i++) S(lodge, i%2 ? GOLD : berry, .09, x+i*.18, .98, .49);
        for (const z of [-1,-2.7]) win(lodge, side*2.27, 1.6, z, side*Math.PI/2, .94, snow, true);
      }
      door(lodge, 0, fir);
      R(lodge, fir, .35, .085, 0, 1.42, .15);
      S(lodge, berry, .12, 0, 1.11, .22);
      plaque(lodge, mark, 1.42, 0, 3.51, .54);
      B(lodge, DWOOD, 4.96, .14, .21, 0, 2.78, .31);
      K.bulbs(lodge, '#ffe9a5', 19, .26, 2.71, .42);
      // Baubles spiral up the fir, ending just under the star.
      const tree = G(lodge, 2.48, 0, 1.68);
      C(tree, DWOOD, .18, .23, .67, 0, .34, 0);
      for (let i=0; i<3; i++) {
        const r=1.13-i*.22, y=1.22+i*.78;
        N(tree, i%2 ? '#24745a' : fir, r, 1.61, 0, y, 0, 12);
        N(tree, snow, r*.69, 1.16, 0, y+.28, 0, 12);
        for (let j=0; j<10; j++) {
          const a=j*.628+i*.5;
          S(tree, [berry,GOLD,'#61c9c0'][(i+j)%3], .105, r*.89*Math.cos(a), y-.64, r*.89*Math.sin(a));
        }
      }
      for (let i=0;i<4;i++) B(tree, glow('#ffe688'), .1, .72, .13, 0, 3.67, 0).rotation.z=i*Math.PI/4;
      for (const [x,z,col] of [[-.55,.7,berry],[.16,.93,'#ce8241'],[.75,.56,'#338986']]) {
        B(tree,col,.6,.53,.61,x,.29,z);
        B(tree,snow,.1,.55,.63,x,.29,z);
        B(tree,GOLD,.64,.11,.64,x,.5,z);
        for (const s of [-1,1]) R(tree,GOLD,.1,.028,x+.096*s,.65,z);
      }
      K.batchScenery(lodge);
      return 5;
    },

    // The Well: where the source comes from.
    github(g, mark) {
      const well = G(g, 0, 0, -1.6);
      window.TownModels.place(well, 'VillageWell');
      C(well, '#394d5b', 1.01, 1.01, .04, 0, .78, 0, 32);
      const axle = tilt(C(well, DWOOD, 0.07, 0.07, 2.3, 0, 1.95, 0, 6), 0, 0, Math.PI / 2);
      const crank = G(well, 1.2, 1.95, 0);
      B(crank, INK, 0.05, 0.36, 0.05, 0, 0.18, 0);
      B(crank, INK, 0.2, 0.05, 0.05, 0.1, 0.36, 0);
      const rope = B(well, '#e9dcae', 0.04, 1, 0.04, 0, 1.5, 0);
      const bucket = G(well, 0, 1, 0);
      C(bucket, WOOD, 0.24, 0.19, 0.36, 0, 0, 0, 8);
      C(bucket, '#79c0ff', 0.2, 0.2, 0.04, 0, 0.16, 0, 8);
      anim((t) => {
        const k = 0.5 + 0.5 * Math.sin(t * 0.7);
        bucket.position.y = 0.75 + k * 0.85;
        rope.scale.y = 1.9 - bucket.position.y;
        rope.position.y = (1.95 + bucket.position.y + 0.15) / 2;
        crank.rotation.x = t * 0.7 * 6;
        axle.rotation.x = t * 0.7 * 6;
      });
      // A branch tree: main line, feature branch, and a merge.
      const tree = G(g, -2.2, 0, 1.4);
      C(tree, '#5a5a6a', 0.06, 0.08, 2.9, 0, 1.45, 0, 6);
      tilt(B(tree, '#5a5a6a', 0.06, 1.3, 0.06, 0.42, 1.55, 0), 0, 0, -0.7);
      tilt(B(tree, '#5a5a6a', 0.06, 1.0, 0.06, 0.5, 2.3, 0), 0, 0, 0.9);
      const nodes = [[0, 0.7, '#7ee787'], [0, 1.2, '#7ee787'], [0.84, 2.0, '#79c0ff'], [0, 2.6, '#7ee787'], [0.45, 1.6, '#79c0ff'], [0, 3.0, '#ff9bce']].map(([x, y, c]) => S(tree, c, 0.15, x, y, 0));
      anim((t) => nodes.forEach((n, i) => n.scale.setScalar(1 + Math.max(0, Math.sin(t * 2 - i * 0.9)) * 0.5)));
      // Crates of commits, and the cat that guards them.
      crate(g, 2.3, 1.1, 0.8);
      crate(g, 2.9, 1.9, 0.6);
      crate(g, 2.35, 1.15, 0.5, 0.8, '#c99a66');
      const cat = G(g, 2.9, 0.6, 1.9, -0.6);
      S(cat, INK, 0.2, 0, 0.18, 0, 1, 1.1, 1.2);
      S(cat, INK, 0.15, 0, 0.45, 0.14);
      N(cat, INK, 0.06, 0.14, -0.08, 0.6, 0.14);
      N(cat, INK, 0.06, 0.14, 0.08, 0.6, 0.14);
      B(cat, GOLD, 0.04, 0.03, 0.02, -0.06, 0.47, 0.28);
      B(cat, GOLD, 0.04, 0.03, 0.02, 0.06, 0.47, 0.28);
      const tail = G(cat, 0, 0.1, -0.2);
      B(tail, INK, 0.05, 0.4, 0.05, 0, 0.2, 0);
      anim((t) => { tail.rotation.z = Math.sin(t * 2.2) * 0.6; tail.rotation.x = -0.5; });
      easel(g, mark, 1.9, -0.6, -0.3);
      barrel(g, -2.6, 0.2);
      bush(g, -1.9, -2.0, 0.6);
      B(g, DWOOD, 0.1, 1.5, 0.1, -1.4, 0.75, 2.8);
      tilt(B(g, WOOD, 0.9, 0.26, 0.06, -1.4, 1.4, 2.8), 0, 0.3, 0);
      tilt(B(g, WOOD, 0.9, 0.26, 0.06, -1.4, 1.05, 2.8), 0, -0.5, 0);
      return 3.6;
    },

    // Crossboard: chess against shogi on nine by nine.
    crossboard(lot, mark) {
      const g = G(lot);
      B(g, DWOOD, 5.0, 0.24, 5.0, 0, 0.12, -2.7);
      const boardMat = art(9, 9, (c) => { for (let y = 0; y < 9; y++) for (let x = 0; x < 9; x++) rect(c, (x + y) % 2 ? '#6fae5a' : '#f6ecd0', x, y); });
      tilt(PL(g, boardMat, 4.5, 4.5, 0, 0.25, -2.7), -Math.PI / 2);
      const sq = (i, j) => [-2 + i * 0.5, -0.7 - j * 0.5];
      const chess = (kind, i, j, c = '#fffaf0') => {
        const [x, z] = sq(i, j);
        const p = G(g, x, 0.25, z);
        C(p, c, 0.13, 0.17, 0.12, 0, 0.06, 0);
        if (kind === 'pawn') { C(p, c, 0.07, 0.12, 0.3, 0, 0.27, 0); S(p, c, 0.1, 0, 0.5, 0); }
        if (kind === 'rook') { C(p, c, 0.12, 0.13, 0.5, 0, 0.37, 0); C(p, c, 0.16, 0.14, 0.12, 0, 0.66, 0); }
        if (kind === 'knight') { C(p, c, 0.09, 0.13, 0.36, 0, 0.3, 0); tilt(B(p, c, 0.14, 0.34, 0.3, 0, 0.6, -0.04), -0.5); B(p, c, 0.05, 0.1, 0.05, 0, 0.8, 0.03); }
        if (kind === 'king') { C(p, c, 0.09, 0.14, 0.6, 0, 0.42, 0); C(p, c, 0.15, 0.1, 0.1, 0, 0.75, 0); B(p, GOLD, 0.05, 0.22, 0.05, 0, 0.92, 0); B(p, GOLD, 0.16, 0.05, 0.05, 0, 0.94, 0); }
        return p;
      };
      const shogi = (i, j) => {
        const [x, z] = sq(i, j);
        const p = G(g, x, 0.25, z);
        const tile = add(p, new T.CylinderGeometry(0.2, 0.2, 0.08, 5), mat('#e9c98a'), 0, 0.24, 0);
        tilt(tile, Math.PI / 2 - 0.25, 0, 0);
        tile.scale.set(0.9, 1, 1.15);
        B(p, RED, 0.1, 0.12, 0.02, 0, 0.26, 0.07).rotation.x = -0.25;
        return p;
      };
      ['rook', 'knight', 'king', 'knight', 'rook'].forEach((k, i) => chess(k, 2 + i, 0));
      for (let i = 0; i < 9; i += 2) chess('pawn', i, 1);
      for (let i = 0; i < 9; i++) if (i !== 4) shogi(i, i % 3 === 1 ? 7 : 8).rotation.y = Math.PI;
      // A knight that keeps trying its L, and a captured tile dropped back in.
      const knight = chess('knight', 1, 0);
      const drop = shogi(4, 4);
      drop.rotation.y = Math.PI;
      anim((t) => {
        const k = (t * 0.25) % 1;
        const leg = Math.min(1, k * 4);
        const back = Math.max(0, Math.min(1, (k - 0.5) * 4));
        const [x0, z0] = sq(1, 0);
        const [x1, z1] = sq(2, 2);
        const u = leg - back;
        knight.position.set(x0 + (x1 - x0) * u, 0.25 + Math.sin((leg < 1 ? leg : back) * Math.PI) * 0.7, z0 + (z1 - z0) * u);
        const d = (t * 0.2) % 1;
        drop.position.y = 0.25 + Math.max(0, 1 - d * 5) * 3;
        drop.scale.setScalar(d > 0.85 ? Math.max(0.01, (1 - d) * 6.6) : 1);
      });
      // The arch at the back, with a banner for each army.
      B(g, '#e9e2d2', 0.4, 3.0, 0.4, -2.3, 1.5, -5.3);
      B(g, '#e9e2d2', 0.4, 3.0, 0.4, 2.3, 1.5, -5.3);
      B(g, '#d9cfba', 5.4, 0.4, 0.5, 0, 3.2, -5.3);
      plaque(g, mark, 1.5, 0, 2.2, -5.2);
      flag(g, -2.3, -5.3, 4.6, '#fffaf0', INK);
      flag(g, 2.3, -5.3, 4.6, RED, '#fffaf0');
      // Captured pieces: chess captures stay in the box, shogi ones wait in hand.
      B(g, DWOOD, 0.9, 0.3, 0.6, -2.9, 0.15, 1.2);
      for (let i = 0; i < 3; i++) C(g, '#fffaf0', 0.08, 0.1, 0.24, -3.15 + i * 0.25, 0.42, 1.2);
      B(g, DWOOD, 0.9, 0.5, 0.5, 2.9, 0.25, 1.2);
      for (let i = 0; i < 3; i++) tilt(B(g, '#e9c98a', 0.2, 0.26, 0.06, 2.65 + i * 0.25, 0.63, 1.2), -0.3);
      bench(g, -2.9, 2.5, 0.4);
      // A sand timer for slow thinkers.
      const timer = G(g, 2.5, 0, 2.5);
      B(timer, DWOOD, 0.5, 0.06, 0.5, 0, 0.03, 0);
      const hour = G(timer, 0, 0.5, 0);
      N(hour, glass('#bfe6ff', 0.6), 0.2, 0.4, 0, 0.2, 0, 8).rotation.x = Math.PI;
      N(hour, glass('#bfe6ff', 0.6), 0.2, 0.4, 0, -0.2, 0, 8);
      N(hour, GOLD, 0.12, 0.2, 0, -0.3, 0, 8);
      B(hour, DWOOD, 0.5, 0.06, 0.5, 0, 0.43, 0);
      B(hour, DWOOD, 0.5, 0.06, 0.5, 0, -0.43, 0);
      anim((t) => { hour.rotation.z = Math.floor(t / 4) * Math.PI + Math.min(1, (t % 4) * 2) * Math.PI; });
      K.batchScenery(g);
      return 4.6;
    },

    // Commander: a field tent where orders are shouted.
    commander(lot, mark) {
      const g = G(lot);
      add(g, prism(4.6, 3.0, 4.2), skin('canvas', '#7f9a5a', '#5f7a42', 3, 3), 0, 0, -2.2);
      tilt(PL(g, mat('#2f3a24'), 1.3, 1.9, 0, 0.95, -0.08), 0, 0, 0);
      tilt(B(g, '#93ad6a', 0.9, 2.0, 0.05, -0.75, 1.0, 0.0), 0, 0, 0.28);
      tilt(B(g, '#93ad6a', 0.9, 2.0, 0.05, 0.75, 1.0, 0.0), 0, 0, -0.28);
      C(g, DWOOD, 0.06, 0.06, 3.5, 0, 1.75, -0.05, 6);
      flag(g, 0, -0.05, 4.5, RED, GOLD, 1.0);
      plaque(g, mark, 1.1, 0, 2.5, 0.06);
      for (const s of [-1, 1]) { B(g, '#e9dcae', 0.03, 1.6, 0.03, s * 2.7, 0.7, -1.0).rotation.z = s * 0.9; C(g, DWOOD, 0.05, 0.03, 0.4, s * 3.3, 0.15, -1.0, 5); }
      // A megaphone, for the voice commands.
      const horn = G(g, -2.3, 0, 1.2, 0.6);
      for (let i = 0; i < 3; i++) tilt(B(horn, DWOOD, 0.06, 1.3, 0.06, Math.cos(i * 2.09) * 0.25, 0.6, Math.sin(i * 2.09) * 0.25), Math.sin(i * 2.09) * 0.35, 0, -Math.cos(i * 2.09) * 0.35);
      const cone = N(horn, '#ff9f3a', 0.4, 0.9, 0, 1.4, 0.2, 10);
      tilt(cone, -Math.PI / 2 + 0.3);
      const shouts = [0, 1, 2].map(() => {
        const r = add(horn, new T.TorusGeometry(0.3, 0.04, 5, 14, Math.PI), glass('#ffffff', 0.9), 0, 1.5, 0.8);
        r.castShadow = false;
        return r;
      });
      anim((t) => shouts.forEach((r, i) => {
        const k = (t * 0.8 + i / 3) % 1;
        r.position.set(0, 1.55 + k * 0.5, 0.8 + k * 1.3);
        r.scale.setScalar(0.5 + k * 1.6);
        r.material.opacity = 1 - k;
      }));
      // The map table. The little army mostly does as it is told.
      const table = G(g, 2.2, 0, 1.4, -0.4);
      B(table, WOOD, 1.5, 0.08, 1.0, 0, 0.7, 0);
      for (const [x, z] of [[-0.6, -0.4], [0.6, -0.4], [-0.6, 0.4], [0.6, 0.4]]) B(table, DWOOD, 0.08, 0.7, 0.08, x, 0.35, z);
      tilt(PL(table, art(16, 12, (c) => { rect(c, '#9ac67e', 0, 0, 16, 12); rect(c, '#79c0ff', 0, 5, 16, 2); rect(c, '#e9dcae', 6, 0, 2, 12); disc(c, '#5f9a4a', 12, 3, 2); }), 1.3, 0.85, 0, 0.75, 0), -Math.PI / 2);
      const units = [0, 1, 2, 3, 4].map((i) => B(table, i < 3 ? BLUE : RED, 0.1, 0.12, 0.1, 0, 0.81, 0));
      units.forEach((unit, i) => { unit.name = 'MapPiece' + i; });
      anim((t) => units.forEach((u, i) => {
        if (i < 3) u.position.set(-0.5 + ((t * 0.12 + i * 0.07) % 1) * 0.6, 0.81, -0.2 + i * 0.2 + (i === 2 ? Math.sin(t * 2) * 0.12 : 0));
        else u.position.set(0.45, 0.81 + Math.abs(Math.sin(t * 4 + i)) * 0.05, -0.15 + (i - 3) * 0.3);
      }));
      // Toy soldiers drilling in the yard.
      const troop = [0, 1, 2, 3].map((i) => {
        const s = G(g, 0, 0, 0);
        B(s, BLUE, 0.22, 0.34, 0.16, 0, 0.3, 0);
        S(s, '#f6c79b', 0.1, 0, 0.56, 0);
        B(s, INK, 0.22, 0.12, 0.2, 0, 0.68, 0);
        B(s, DWOOD, 0.03, 0.5, 0.03, 0.14, 0.45, 0);
        return s;
      });
      anim((t) => troop.forEach((s, i) => {
        const k = (t * 0.18) % 1;
        const u = k < 0.5 ? k * 2 : 2 - k * 2;
        s.position.set(-3.1 + u * 1.4, Math.abs(Math.sin(t * 6 + i)) * 0.06, 2.9 - i * 0.34);
        s.rotation.y = k < 0.5 ? Math.PI / 2 : -Math.PI / 2;
      }));
      // Radar, sandbags and a crate of orders.
      const dish = G(g, 2.9, 0, -0.2);
      C(dish, '#5a5a6a', 0.06, 0.1, 1.5, 0, 0.75, 0, 6);
      const head = G(dish, 0, 1.55, 0);
      tilt(S(head, '#cfd6e0', 0.4, 0, 0, 0.1, 1, 1, 0.3), 0.3);
      B(head, RED, 0.04, 0.04, 0.4, 0, 0, 0.3);
      anim((t) => { head.rotation.y = t * 1.2; });
      for (let i = 0; i < 5; i++) S(g, '#d9c9a0', 0.26, -2.9 + (i % 3) * 0.48 + (i > 2 ? 0.24 : 0), 0.15 + (i > 2 ? 0.26 : 0), 0.2, 1.1, 0.6, 0.8);
      crate(g, 1.4, 2.8, 0.6, 0, '#7f9a5a');
      K.batchScenery(g);
      return 4.9;
    },

    // Crash School: crash courses, graded by an LLM.
    crash(lot, mark) {
      const g = G(lot);
      block(g, 5.2, 3.1, 4.4, 'brick', '#d9534a', '#8a2f2f');
      roof(g, 5.2, 4.4, 1.8, '#3a3a52', 3.1);
      door(g, 0, '#fff6dc', 0.04, 1.15);
      win(g, -1.8, 1.6, 0.04, 0, 1.1);
      win(g, 1.8, 1.6, 0.04, 0, 1.1);
      plaque(g, mark, 1.2, 0, 2.95, 0.3);
      // The bell that starts every lesson.
      const belfry = G(g, 0, 4.9, -2.2);
      B(belfry, '#fff6dc', 1.1, 0.2, 1.1, 0, 0, 0);
      for (const [x, z] of [[-0.45, -0.45], [0.45, -0.45], [-0.45, 0.45], [0.45, 0.45]]) B(belfry, '#fff6dc', 0.14, 1.0, 0.14, x, 0.6, z);
      hip(belfry, 1.1, 1.1, 0.8, '#3a3a52', 1.1, 0, 0.55);
      const bell = G(belfry, 0, 1.0, 0);
      N(bell, GOLD, 0.3, 0.5, 0, -0.3, 0, 10);
      S(bell, DWOOD, 0.07, 0, -0.58, 0);
      anim((t) => { bell.rotation.z = Math.sin(t * 2.4) * 0.5; });
      // Today's lesson, on the board.
      const board = G(g, -2.5, 0, 1.5, 0.55);
      B(board, DWOOD, 0.08, 1.9, 0.08, -0.6, 0.95, -0.1).rotation.x = 0.12;
      B(board, DWOOD, 0.08, 1.9, 0.08, 0.6, 0.95, -0.1).rotation.x = 0.12;
      B(board, DWOOD, 1.5, 1.05, 0.06, 0, 1.3, 0);
      PL(board, art(28, 18, (c) => {
        rect(c, '#2f5a48', 0, 0, 28, 18);
        text(c, 'A+', 21, 6, '#dabb77', 9);
        for (let i = 0; i < 4; i++) rect(c, '#e9f5e9', 2, 3 + i * 3, 12 - (i % 2) * 4, 1);
        line(c, '#ff9bce', 3, 15, 24, 13);
      }), 1.4, 0.95, 0, 1.3, 0.04);
      B(board, '#fffaf0', 0.2, 0.05, 0.05, 0.3, 0.76, 0.08);
      // Desks, books, and an apple for the grader.
      for (const z of [1.3, 2.4]) { B(g, WOOD, 0.8, 0.07, 0.5, -1.55, 0.55, z + 0.9); B(g, DWOOD, 0.07, 0.55, 0.4, -1.9, 0.27, z + 0.9); B(g, DWOOD, 0.07, 0.55, 0.4, -1.2, 0.27, z + 0.9); }
      books(g, -1.55, 0.58, 2.2, 3);
      S(g, RED, 0.1, -1.55, 0.98, 2.2);
      // One prop per course: robotics, research, atelier, iOS.
      const arm = G(g, 2.2, 0, 1.2);
      C(arm, '#5a5a6a', 0.3, 0.36, 0.2, 0, 0.1, 0);
      const lower = G(arm, 0, 0.2, 0);
      B(lower, '#ff9f3a', 0.16, 0.9, 0.16, 0, 0.45, 0);
      const upper = G(lower, 0, 0.9, 0);
      B(upper, '#ff9f3a', 0.13, 0.7, 0.13, 0, 0.35, 0);
      const claw = G(upper, 0, 0.7, 0);
      B(claw, INK, 0.05, 0.2, 0.05, -0.08, 0.1, 0);
      B(claw, INK, 0.05, 0.2, 0.05, 0.08, 0.1, 0);
      anim((t) => { arm.rotation.y = Math.sin(t * 0.6) * 1.2; lower.rotation.z = Math.sin(t * 1.1) * 0.4; upper.rotation.z = 0.7 + Math.sin(t * 1.7) * 0.6; claw.rotation.y = t * 3; });
      const flask = G(g, 2.9, 0, 2.2);
      crate(flask, 0, 0, 0.6);
      N(flask, glass('#7ee787', 0.75), 0.2, 0.34, 0, 0.78, 0, 8);
      C(flask, glass('#e9f5ff', 0.7), 0.05, 0.05, 0.2, 0, 1.02, 0, 6);
      const bubbles = [0, 1, 2].map(() => { const b = S(flask, glow('#b9f2a0'), 0.05, 0, 1.1, 0); b.castShadow = false; return b; });
      anim((t) => bubbles.forEach((b, i) => { const k = (t * 0.6 + i / 3) % 1; b.position.set(Math.sin(k * 9 + i) * 0.08, 1.1 + k * 0.7, 0); b.scale.setScalar(1 - k); }));
      N(g, '#ff9bce', 0.26, 0.5, 1.5, 0.62, 2.7, 10);
      S(g, '#ff9bce', 0.16, 1.5, 0.98, 2.7, 1, 1.2, 0.8);
      C(g, DWOOD, 0.03, 0.03, 0.4, 1.5, 0.2, 2.7, 5);
      const phone = B(g, INK, 0.3, 0.56, 0.05, 2.25, 0.9, 2.95, -0.4);
      B(g, DWOOD, 0.36, 0.6, 0.3, 2.25, 0.3, 2.95, -0.4);
      B(g, glow('#79c0ff'), 0.24, 0.46, 0.02, 2.24, 0.9, 2.98, -0.4);
      void phone;
      pennants(g, -2.6, 3.0, 0.25, 2.6, 3.0, 0.25, 8, 0.25);
      // A mortarboard on the gatepost.
      B(g, '#fff6dc', 0.2, 1.0, 0.2, 1.3, 0.5, 3.0);
      B(g, INK, 0.5, 0.05, 0.5, 1.3, 1.1, 3.0, 0.4);
      B(g, INK, 0.24, 0.12, 0.24, 1.3, 1.03, 3.0);
      B(g, GOLD, 0.03, 0.26, 0.03, 1.5, 0.98, 3.1);
      K.batchScenery(g);
      return 6.6;
    },

    // The Bench: models, a planted bit of bad advice, and two blind judges.
    bench(g, mark) {
      for (const [x, z] of [[-2.2, -0.3], [2.2, -0.3], [-2.2, -3.2], [2.2, -3.2]]) B(g, DWOOD, 0.2, z < -1 ? 2.4 : 3.0, 0.2, x, z < -1 ? 1.2 : 1.5, z);
      tilt(B(g, skin('shingle', '#c98a4a', '#8a5a3a', 3, 2), 5.2, 0.14, 3.8, 0, 2.85, -1.75), -0.2);
      block(g, 4.4, 2.2, 0.2, 'plank', '#b98a56', '#6f4a32', 0, 0, -3.2);
      // Anonymous reviews on the back wall. One piece of advice is suspect.
      const court = G(g);
      for (const side of [-1, 1]) {
        const review = G(court, side * .85, 1.12, -3.04);
        B(review, '#fff0c9', 1.34, 1.68, .12, 0, 0, 0);
        B(review, GOLD, .52, .22, .17, 0, .79, .07);
        B(review, INK, .89, .18, .04, 0, .51, .07);
        for (let i = 0; i < 4; i++) B(review, BLUE, i%2 ? .78 : 1, .05, .04, -.04, .27-i*.155, .07);
        if (side < 0) {
          B(review, '#197862', .31, .1, .05, -.23, -.57, .08).rotation.z = -.75;
          B(review, '#197862', .66, .1, .05, .09, -.45, .08).rotation.z = .76;
        } else {
          for (const a of [-.78, .78]) B(review, RED, .66, .11, .05, 0, -.48, .08).rotation.z = a;
        }
      }
      // Recess the filing counter behind the gap between the two booth colliders.
      const counter = G(court, 0, 0, -1.16);
      B(counter, WOOD, 4.32, .62, .52, 0, .34, -.44);
      B(counter, DWOOD, 4.54, .12, .71, 0, .7, -.44);
      for (const x of [-1.53, -.51, .51, 1.53]) {
        B(counter, '#ac7650', .92, .46, .08, x, .35, -.17);
        B(counter, GOLD, .29, .085, .11, x, .36, -.1);
      }
      plaque(court, mark, 1.2, 0, 3.2, .1).rotation.x = .2;
      window.TownModels.place(court, 'JudgesScales', 2.48, .04, 1.68, -.48).scale.setScalar(.94);
      K.batchScenery(court);
      return 4.2;
    },

    // Lens. A picture house projects one film at a time.
    lens(g, mark) {
      const teal = '#226565', brass = '#edb456', ruby = '#af3840';
      const house = G(g);
      block(house, 4, 3.1, 3.65, 'plaster', '#36817b', teal);
      door(house, 0, ruby);
      B(house, teal, 4.38, .24, 3.95, 0, 3.1, -1.8);
      for (const side of [-1, 1]) {
        for (let i = 0; i < 3; i++) {
          const y = 3.27 + i * .27;
          B(house, i % 2 ? teal : brass, .39, y, .28, side * (1.85 - .35*i), y/2, .06);
        }
        PL(house, art(72, 96, c => {
          rect(c, '#fff1c9', 0, 0, 72, 96);
          c.drawImage(window.Paintings.painting({id: side < 0 ? 'ownthread' : 'tsukiland'}), 4, 14, 64, 48);
          rect(c, ruby, 8, 68, 56, 7);
          rect(c, teal, 14, 80, 44, 3);
        }), .88, 1.17, side * 1.41, 1.18, .21);
      }
      B(house, ruby, 4.6, .52, 1.2, 0, 2.41, .52);
      for (const y of [2.12, 2.7]) {
        B(house, brass, 4.74, .12, 1.26, 0, y, .52);
        K.bulbs(house, '#ffed9a', 17, .27, y, 1.16);
      }
      PL(house, art(192, 32, c => text(c, 'L E N S', 96, 17, '#fff3c7', 29), false), 2.64, .44, 0, 2.41, 1.135);
      B(house, teal, 2.05, 1.28, .42, 0, 3.38, 0);
      plaque(house, mark, 1.48, 0, 3.42, .34, 0, brass);
      // Twin spools feed the brass projector beside the entrance.
      const projector = G(house, 2.52, 0, 1.79, -.55);
      for (const side of [-1, 1]) {
        for (const z of [-.32, .32])
          tilt(B(projector, DWOOD, .13, 1.24, .13, side * .41, .62, z), 0, 0, side * .32);
        const reel = G(projector, side * .48, 2.29, .07);
        for (const z of [-.2, .2]) R(reel, brass, .44, .05, 0, 0, z);
        tilt(C(reel, INK, .4, .4, .34, 0, 0, 0, 20), Math.PI/2);
        for (let i = 0; i < 3; i++) tilt(B(reel, brass, .89, .07, .045, 0, 0, .2), 0, 0, i * Math.PI/3);
        S(reel, ruby, .12, 0, 0, .23);
        anim(t => { reel.rotation.z = -t * .83; });
      }
      B(projector, brass, 1.45, .13, .89, 0, 1.18, 0);
      B(projector, teal, 1.35, .79, .86, 0, 1.64, 0);
      for (let i = 0; i < 5; i++) B(projector, INK, .06, .42, .05, .46 - .14*i, 1.64, .43);
      const lens = G(projector, -.76, 1.62, 0, -Math.PI/2);
      tilt(C(lens, brass, .38, .24, .56, 0, 0, .11, 16), Math.PI/2);
      S(lens, '#82cece', .32, 0, 0, .4, 1, 1, .44);
      R(lens, INK, .34, .05, 0, 0, .41);
      K.batchScenery(house);
      return 4.4;
    },

    // LanternOS: the brilliant dumbphone — an intentional, agent-first Android launcher.
    lanternos(g, mark) {
      // The phone box.
      const boxG = G(g, 0, 0, -1.4);
      B(boxG, '#c9342f', 1.5, 0.2, 1.5, 0, 0.1, 0);
      block(boxG, 1.3, 2.7, 1.3, 'plaster', RED, '#8a1f24', 0, 0.2, 0.65);
      for (const [x, z, ry] of [[0, 0.67, 0], [0.67, 0, Math.PI / 2], [-0.67, 0, -Math.PI / 2]]) {
        PL(boxG, art(10, 18, (c) => { rect(c, '#8a1f24', 0, 0, 10, 18); for (let y = 0; y < 4; y++) for (let x2 = 0; x2 < 2; x2++) rect(c, '#bfe6ff', 1 + x2 * 4.5, 1 + y * 4.2, 3.5, 3.4); }), 0.9, 1.9, x, 1.5, z, ry);
      }
      B(boxG, '#fff6dc', 1.1, 0.3, 1.36, 0, 2.75, 0);
      S(boxG, '#c9342f', 0.9, 0, 2.9, 0, 0.8, 0.35, 0.8);
      plaque(g, mark, 1.0, 0, 3.9, -1.4);
      B(g, DWOOD, 0.08, 0.5, 0.08, 0, 3.35, -1.4);
      // Wind Down gathers the overnight messages into one morning delivery.
      const post = G(g, 2.46, 0, 1.71, -.42);
      C(post, DWOOD, .38, .66, .8, 0, .4, 0);
      C(post, GOLD, .93, .83, .14, 0, .87, 0, 16);
      const mint = '#388576', cream = '#fff0cd';
      for (const side of [-1, 1]) {
        tilt(B(post, INK, .14, .44, .14, side * .49, 1.12, 0), 0, 0, side * .4);
        tilt(S(post, mint, .36, side * .61, 2.53, 0, 1.2, .63, 1), 0, 0, -side * .63);
      }
      tilt(C(post, mint, .86, .86, .58, 0, 1.86, 0, 32), Math.PI/2);
      tilt(C(post, cream, .76, .76, .05, 0, 1.86, .3, 32), Math.PI/2);
      R(post, GOLD, .78, .045, 0, 1.86, .34);
      for (let i = 0; i < 12; i++) {
        const a = i * Math.PI/6;
        tilt(B(post, INK, .046, .11, .03, Math.sin(a)*.64, 1.86 + Math.cos(a)*.64, .35), 0, 0, -a);
      }
      B(post, INK, .06, .59, .04, 0, 2.13, .37);
      tilt(B(post, RED, .46, .085, .04, -.17, 1.76, .4), 0, 0, Math.PI/6);
      S(post, GOLD, .084, 0, 1.86, .43);
      for (let i = 0; i < 4; i++) B(post, i % 2 ? cream : '#f1bd85', 1, .093, .62, .11*i, .14*i + .1, .71, i*.09);
      PL(post, art(80, 52, c => {
        rect(c, cream, 0, 0, 80, 52);
        for (const x of [0, 79]) line(c, DWOOD, x, 0, 40, 30, 3);
        disc(c, RED, 40, 30, 7);
      }), 1, .65, .35, .48, 1.12).rotation.x = -.26;
      K.batchScenery(post);
      return 4.4;
    },
  };

  return { BUILD };
})();
