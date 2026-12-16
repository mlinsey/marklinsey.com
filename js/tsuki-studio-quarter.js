// Mechanical garden exhibits for Lantern Quarter (LanternOS & Lens), built in each building’s doorstep coordinates.
(() => {
  'use strict';
  const K = window.Kit,
    T = K.T;
  const { B, C, G, R, S } = K;
  const pine = '#355a53',
    copper = '#a8674c',
    gold = '#cfab68',
    linen = '#e8d6ad';
  const walnut = '#644a3e',
    slate = '#475761',
    sage = '#799471';
  const pi = Math.PI;
  const phase = (t, start, duration) => {
    const u = Math.max(0, Math.min(1, (t - start) / duration));
    return u * u * (3 - 2 * u);
  };
  const profiles = new Map();
  // Die-cut sheet shapes with a small rolled edge. The outline is in the XY plane.
  function cut(g, color, outline, depth, x, y, z) {
    const key = JSON.stringify([outline, depth]);
    if (!profiles.has(key)) {
      const shape = new T.Shape(outline.map(([a, b]) => new T.Vector2(a, b)));
      shape.closePath();
      const geo = new T.ExtrudeGeometry(shape, { depth, bevelSize: 0.025, bevelThickness: 0.02, bevelSegments: 1 });
      geo.translate(0, 0, -depth / 2);
      profiles.set(key, geo);
    }
    return K.add(g, profiles.get(key), K.mat(color), x, y, z);
  }
  function stage(rig, focusY, tick) {
    K.batchScenery(rig);
    return {focus: { x: rig.position.x, z: rig.position.z, y: focusY }, tick};
  }

  function lens(g, block) {
    const rig = G(g, -3.37, 0.05, 3.85, 0.31);
    const velvet = '#ab3540', navy = '#1b3443', brass = '#edb456';
    // A miniature picture palace. The three films borrow their posters from
    // elsewhere in town so even a silent screening tells you what each is about.
    B(rig, linen, 3.95, .32, 1.43, 0, .16, 0);
    B(rig, pine, 3.8, .5, 1.24, 0, .53, 0);
    B(rig, brass, 3.95, .1, 1.34, 0, .78, 0);
    B(rig, navy, 3.7, 2.12, .58, 0, 1.86, -.21);
    for (const s of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const x = s * (1.88 - .09 * i);
        S(rig, i === 1 ? '#d95147' : velvet, .16, x, 1.88, .18 + .08 * i, .85, 7.8, 1);
        S(rig, velvet, .37, s * (.35 + .57 * i), 2.92, .23, 1.35, 1, .8);
      }
      C(rig, brass, .23, .23, .12, s * 1.8, 1.7, .27, 12);
      C(rig, brass, .07, .07, 2.17, s * 1.98, 1.87, .12);
      S(rig, brass, .12, s * 1.98, 3.16, .12);
    }
    B(rig, pine, 4.15, .28, 1.15, 0, 3, 0);
    B(rig, brass, 4.24, .075, 1.22, 0, 3.17, 0);
    K.bulbs(rig, '#fff3b0', 17, .23, 3, .58);
    // Perforated film winds across the footlights.
    for (let i = -7; i <= 7; i++)
      for (const y of [.39, .67]) B(rig, linen, .13, .075, .03, i * .24, y, .625);
    const reel = G(rig, 0, .53, .68);
    R(reel, brass, .31, .042, 0, 0, 0);
    for (let i = 0; i < 3; i++) B(reel, brass, .6, .055, .055, 0, 0, 0).rotation.z = i * pi/3;
    S(reel, copper, .105, 0, 0, .04);
    ['ownthread', 'beanmap', 'tsukiland'].forEach((id, i) => {
      const card = G(rig, (i - 1) * 1.12, 1.77, .33);
      card.name = 'LensVideo-' + id;
      B(card, brass, 1.075, .84, .065, 0, 0, 0);
      const poster = K.art(96, 72, c => {
        c.drawImage(window.Paintings.painting({id}), 0, 0);
        K.rect(c, '#dd302c', 4, 48, 26, 17);
        for (let j = 0; j < 9; j++) K.rect(c, '#ffffff', 13 + j, 51 + j/2, 1, 11 - j);
        K.rect(c, '#fff5d5', 0, 69, 96, 3);
        K.rect(c, '#e7342a', 0, 69, 13 + i * 22, 3);
      }, false);
      K.PL(card, poster, 1, .75, 0, 0, .04);
    });
    for (const side of [-1, 1]) block(rig.position.x + side * .95, rig.position.z - side * .31, 1.03, true);
    return stage(rig, 1.9, (s,t) => {
      reel.rotation.z = s < 0 ? t * .7 : 2 * pi * phase(s, 0, 1.5);
    });
  }

  function lanternos(g, block) {
    const rig = G(g, -2.85, 0.05, 3.94, 0.32);
    // A hinged enamel handset on a lapidary's sloping stone lectern.
    const side = [
      [-0.98, 0],
      [0.93, 0],
      [0.72, 0.34],
      [0.62, 0.99],
      [-0.64, 1.32],
      [-0.74, 0.38]
    ];
    for (const x of [-0.66, 0.66]) cut(rig, '#a89e81', side, 0.27, x, 0, 0).rotation.y = -pi / 2;
    const deck = G(rig, 0, 1.22, 0);
    deck.rotation.x = 0.21;
    B(deck, walnut, 1.98, 0.22, 1.9, 0, 0, 0);
    const caseShape = [
      [-0.71, 0.13],
      [-0.59, 0],
      [0.59, 0],
      [0.71, 0.13],
      [0.71, 1.33],
      [0.61, 1.5],
      [0.38, 1.56],
      [-0.38, 1.56],
      [-0.61, 1.5],
      [-0.71, 1.33]
    ];
    const hinge = G(deck, 0, 0.22, -0.74);
    const keypad = G(hinge);
    keypad.rotation.x = pi / 2;
    cut(keypad, pine, caseShape, 0.19, 0, 0, 0);
    for (let row = 0; row < 4; row++)
      for (let col = -1; col <= 1; col++) {
        B(keypad, row === 0 ? gold : linen, 0.3, 0.19, 0.07, col * 0.39, 0.32 + row * 0.3, -0.13);
      }
    const lid = G(hinge, 0, 0.18, -0.05);
    cut(lid, sage, caseShape, 0.21, 0, 0, 0);
    B(lid, pine, 1.19, 0.94, 0.04, 0, 0.81, 0.128);
    B(lid, '#b7c5a1', 1.04, 0.77, 0.04, 0, 0.81, 0.16);
    for (let i = 0; i < 5; i++)
      B(lid, pine, 0.075, 0.22 + (0.5 - Math.abs(i - 2) * 0.21), 0.032, (i - 2) * 0.17, 0.8, 0.195);
    for (let i = -2; i <= 2; i++) B(lid, slate, 0.06, 0.07, 0.035, i * 0.109, 1.36, 0.128);
    // An inlaid leaf is visible on the outside when the phone is put to sleep.
    cut(
      lid,
      linen,
      [
        [0, 0],
        [-0.24, 0.22],
        [-0.2, 0.54],
        [0.1, 0.76],
        [0.25, 0.62],
        [0.21, 0.29]
      ],
      0.034,
      0,
      0.42,
      -0.13
    );
    for (const x of [-0.61, 0.61]) C(hinge, gold, 0.15, 0.15, 0.32, x, 0, 0, 16).rotation.z = pi / 2;
    block(rig.position.x, rig.position.z, 1.27, true);
    return stage(rig, 1.85, (s,t) => {
      lid.rotation.x = s < 0 ? -0.18 + 0.025 * Math.sin(t * 1.6)
        : -0.23 - 0.12 * phase(s, 0, 0.42) + 1.75 * phase(s, 0.42, 1.8) - 0.035 * phase(s, 2.22, 0.42);
    });
  }

  Object.assign((window.TsukiExhibits ||= {}), { lens, lanternos });
})();
