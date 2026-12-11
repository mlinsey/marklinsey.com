// Mechanical garden exhibits for Lantern Quarter (LanternOS & Lens), built in each building’s doorstep coordinates.
(() => {
  'use strict';
  const K = window.Kit,
    T = K.T;
  const { B, C, G, R, S } = K;
  const discoveries = {
    lens: {
      x: -2.35,
      z: 7.4,
      title: 'Just What You Came For',
      line: 'Each little screen is a suggested video. Lens reads what you want to watch and hides the ones that wander off topic. If only it worked on squirrels.'
    },
    lanternos: {
      x: -2.35,
      z: 6.7,
      title: 'A Little More Quiet',
      line: 'I call LanternOS my brilliant dumbphone. In Wind Down mode it can hold the chatter for a morning digest. Even the message about the stick.'
    }
  };
  const pine = '#355a53',
    copper = '#a8674c',
    gold = '#cfab68',
    linen = '#e8d6ad';
  const walnut = '#644a3e',
    slate = '#475761',
    sage = '#799471',
    rose = '#c67a72';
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
  function shaft(g, color, a, b, r) {
    const dir = new T.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const m = C(g, color, r, r, dir.length(), (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), dir.normalize());
  }
  // A flush brass paw print shows where Tsuki can sniff out each discovery.
  function pawMark(g, x, z) {
    const m = G(g, x, 0.043, z);
    C(m, '#c9a45e', 0.33, 0.33, 0.009, 0, 0.0045, 0, 24);
    C(m, '#2e3a3c', 0.275, 0.275, 0.005, 0, 0.0115, 0, 24);
    C(m, '#e8d6a4', 0.1, 0.11, 0.004, 0, 0.016, 0.04, 16);
    for (const [px, pz] of [[-0.13, -0.08], [-0.05, -0.15], [0.05, -0.15], [0.13, -0.08]])
      C(m, '#e8d6a4', 0.042, 0.042, 0.004, px, 0.016, pz, 12);
    K.batchScenery(m);
  }
  function stage(id, rig, focusY, idle, perform, toy) {
    pawMark(rig.parent, discoveries[id].x, discoveries[id].z);
    K.batchScenery(rig);
    let seconds = -1;
    return {
      toy: toy && toy(),
      egg: {
        ...discoveries[id],
        reveal() {
          if (seconds < 0) {
            seconds = 0;
            perform(0);
          }
        }
      },
      focus: { x: rig.position.x, z: rig.position.z, y: focusY },
      tick(t, dt) {
        if (seconds < 0) idle(t);
        else if (seconds < 5) {
          seconds = Math.min(5, seconds + dt);
          perform(seconds);
        }
      }
    };
  }

  function lens(g, block) {
    // A specimen house with a copper hip roof and a revolving optician's wheel.
    const rig = G(g, -2.85, 0.05, 3.85, 0.31);
    C(rig, linen, 1.45, 1.56, 0.34, 0, 0.17, 0, 8);
    C(rig, pine, 1.48, 1.43, 0.17, 0, 0.425, 0, 8);
    for (const x of [-1, 1])
      for (const z of [-0.67, 0.67]) {
        C(rig, pine, 0.065, 0.1, 2.38, x, 1.7, z);
        C(rig, gold, 0.16, 0.1, 0.18, x, 2.81, z);
      }
    const sideGlass = K.glass('#a1c7b4', 0.19);
    for (const side of [-1, 1]) {
      B(rig, sideGlass, 0.034, 2.18, 1.25, side, 1.67, 0).castShadow = false;
      B(rig, gold, 0.07, 0.075, 1.32, side, 1.34, 0);
      for (const z of [-0.35, 0.35]) B(rig, pine, 0.055, 2.2, 0.045, side, 1.65, z);
    }
    B(rig, pine, 2.8, 0.12, 2, 0, 2.95, 0);
    const roof = C(rig, copper, 0.42, 1.96, 0.72, 0, 3.37, 0, 4);
    roof.rotation.y = pi / 4;
    roof.scale.z = 0.73;
    for (const side of [-1, 1]) {
      for (const end of [-1, 1]) shaft(rig, gold, [side * 1.38, 3.02, end * 1.01], [side * 0.3, 3.73, end * 0.22], 0.034);
    }
    C(rig, gold, 0.09, 0.26, 0.34, 0, 3.9, 0);
    C(rig, copper, 0.55, 0.38, 0.56, 0, 0.79, -0.15, 12);
    shaft(rig, sage, [0, 1.05, -0.15], [0, 2.24, -0.15], 0.065);
    const petal = [
      [0, -0.04],
      [-0.19, 0.2],
      [-0.21, 0.43],
      [-0.09, 0.68],
      [0.07, 0.75],
      [0.23, 0.44],
      [0.15, 0.19]
    ];
    for (const side of [-1, 1]) cut(rig, sage, petal, 0.07, 0, 1.27, -0.15).rotation.z = side * 0.9;
    const bloom = G(rig, 0, 2.23, -0.14);
    for (let i = 0; i < 8; i++)
      cut(bloom, i % 2 ? rose : '#d99b83', petal, 0.06, 0, 0, (i % 2) * 0.075).rotation.z = (i * pi) / 4;
    S(bloom, gold, 0.24, 0, 0, 0.14, 1, 1, 0.55);
    // Wheel bearings attach to the front columns. Each coloured cell crosses the specimen.
    const wheel = G(rig, 0, 1.73, 0.74);
    B(rig, pine, 2.12, 0.095, 0.12, 0, 1.73, 0.64);
    R(wheel, gold, 0.98, 0.042, 0, 0, 0);
    for (let i = 0; i < 3; i++) {
      const a = (i * 2 * pi) / 3,
        x = 0.59 * Math.sin(a),
        y = 0.59 * Math.cos(a);
      shaft(wheel, gold, [0, 0, 0], [x * 0.36, y * 0.36, 0], 0.04);
      R(wheel, pine, 0.39, 0.05, x, y, 0.055);
      S(wheel, K.glass([rose, '#73c1bb', gold][i], 0.43), 0.38, x, y, 0.055, 1, 1, 0.13);
    }
    S(wheel, gold, 0.12, 0, 0, 0.06);
    // Three miniature video suggestions on the eaves. Turning the wheel
    // folds away both distractions and leaves the matching relief on show.
    const filters = [
      { label: 'Focus', tag: 'ROSE LENS', intent: 'Grow flowers', video: 'Daisies from seed' },
      { label: 'Calm', tag: 'SEAFOAM LENS', intent: 'Fall asleep', video: 'Rain on the greenhouse roof' },
      { label: 'Warm', tag: 'AMBER LENS', intent: 'Make coffee', video: 'Pull a shot with BeanMap' },
    ];
    const screens = filters.map(({label}, i) => {
      const screen = G(rig, (i - 1) * 0.91, 3.13, 1.06);
      screen.name = 'LensVideo' + label;
      B(screen, gold, 0.86, 0.55, 0.08, 0, 0, 0);
      B(screen, pine, 0.79, 0.48, 0.04, 0, 0, 0.05);
      cut(screen, linen, [[-0.30, -0.07], [-0.19, 0], [-0.30, 0.07]], 0.035, 0, 0, 0.09);
      if (i === 0) {
        for (let j = 0; j < 6; j++) {
          const a = j * pi / 3;
          S(screen, '#ff978a', 0.08, 0.1 + 0.105 * Math.cos(a), 0.105 * Math.sin(a), 0.11, 1, 1, 0.6);
        }
        S(screen, gold, 0.086, 0.1, 0, 0.14);
      } else if (i === 1) {
        for (const dx of [-0.11, 0, 0.11]) {
          S(screen, linen, 0.095, 0.1 + dx, dx === 0 ? 0.11 : 0.06, 0.11);
          B(screen, '#73c1bb', 0.04, 0.105, 0.04, 0.08 + dx, -0.12, 0.1).rotation.z = -0.38;
        }
      } else {
        R(screen, linen, 0.082, 0.025, 0.235, 0, 0.11);
        C(screen, '#ffc966', 0.16, 0.11, 0.21, 0.065, -0.016, 0.13, 12);
        C(screen, walnut, 0.14, 0.14, 0.017, 0.065, 0.092, 0.13, 12);
        B(screen, linen, 0.41, 0.037, 0.14, 0.075, -0.14, 0.13);
      }
      return screen;
    });
    function filterVideos(selected, ease) {
      screens.forEach((screen, i) => {
        const keep = selected === null || i === selected;
        const angle = keep ? 0 : pi / 2;
        screen.rotation.x += (angle - screen.rotation.x) * ease;
        screen.visible = keep || angle - screen.rotation.x > 0.02;
      });
    }
    block(rig.position.x, rig.position.z, 1.49, true);
    let locked = null, browsing = false;
    return stage(
      'lens',
      rig,
      2,
      (t) => { if (!browsing) wheel.rotation.z = 0.09 * Math.sin(t); },
      (e) => {
        if (locked !== null) {
          wheel.rotation.z = locked;
          return;
        }
        wheel.rotation.z = -0.12 - 0.18 * phase(e, 0, 0.35) + 2.4 * phase(e, 0.35, 2.25) - 0.09 * phase(e, 2.6, 0.48);
      },
      () => {
        const bubble = K.bubble(rig, 0, 4.15, 0.2, 2.1);
        let api, current = 0, targetAngle = 0;
        function choose(i) {
          current = i;
          targetAngle = i * 2 * pi / 3;
          bubble.userData.say(filters[i].tag);
          api.say('“' + filters[i].intent + '” keeps “' + filters[i].video + '.” Bark to lock it in.');
        }
        return {
          heading: 'Filter Tsuki’s video suggestions.',
          start(controls) {
            api = controls;
            browsing = true;
            locked = null;
            api.buttons(filters.map((f, i) => ({ label: f.label, name: 'Try the ' + f.label + ' lens', press: () => choose(i) })));
            choose(0);
          },
          update(dt, io) {
            if (!io.barks) return;
            locked = targetAngle;
            bubble.userData.say('LOCKED!');
            api.sound('ding');
            api.win('Now playing “' + filters[current].video + '.” Two distractions tucked away.');
          },
          pose(dt) {
            const ease = api.reduced ? 1 : Math.min(1, dt * 10);
            filterVideos(current, ease);
            wheel.rotation.z += (targetAngle - wheel.rotation.z) * ease;
          },
          stop(reason) {
            bubble.userData.say('');
            browsing = false;
            filterVideos(reason === 'win' ? current : null, 1);
            wheel.rotation.z = reason === 'win' ? targetAngle : 0;
          },
        };
      }
    );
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
    return stage(
      'lanternos',
      rig,
      1.85,
      (t) => (lid.rotation.x = -0.18 + 0.025 * Math.sin(t * 1.6)),
      (e) => {
        lid.rotation.x = -0.23 - 0.12 * phase(e, 0, 0.42) + 1.75 * phase(e, 0.42, 1.8) - 0.035 * phase(e, 2.22, 0.42);
      },
      () => phoneToy(rig, lid)
    );
  }

  // LanternOS's toy: sit and stay while the phone tries everything.
  const PINGS = [
    'Squirrel spotted 40 m away. Tap to chase!',
    'Someone liked your stick.',
    'Your ball misses you. 1 new message.',
    'Pocket forecast: 100% chance of lint.',
    'Someone on a podcast just said ‘walkies’.',
    'You haven’t sniffed anything in 4 seconds.',
    'Mark liked your nap.',
    'Your screen time report is ready. Open it?',
    'Low treat warning: 12%',
    'Hey. Hey. Hey. Hey.',
    'Your sit streak is in danger! Scroll to save it.',
    'URGENT: a leaf moved.',
    '3 dogs you may know are barking right now.',
    'Doorbell sound pack: now on sale.',
  ];
  const ALMOST = ['Almost! Stay…', 'So close. Sit… stay…', 'The phone got you. Sit… and stay.'];
  const screenSign = (words, paper, ink) => K.art(256, 192, (c) => {
    c.fillStyle = paper;
    c.fillRect(0, 0, 256, 192);
    c.fillStyle = ink;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    words.forEach(([text, size], i) => {
      c.font = 'bold ' + size + 'px Georgia, serif';
      c.fillText(text, 128, 96 + (i - (words.length - 1) / 2) * 62, 236);
    });
  }, false);
  function phoneToy(rig, lid) {
    const ping = K.bubble(rig, 0.1, 3.35, 0.2, 2.1, { paper: '#f4f1e6', ink: '#24372e', edge: '#7c9a6c' });
    const buzzing = screenSign([['BZZT!', 74]], '#e9f7c9', '#355a53');
    const asleep = screenSign([['zzz', 70], ['Focus Mode', 30]], '#26302e', '#c9d6bf');
    const screen = K.PL(lid, buzzing, 1.0, 0.74, 0, 0.81, 0.215);
    screen.visible = false;
    const home = { x: rig.position.x, z: rig.position.z, ry: rig.rotation.y };
    let api, hold, need, breaks, clock, next, shown, buzz, settled;
    function hush() {
      ping.userData.say('');
      screen.visible = false;
      screen.material = buzzing;
      rig.position.x = home.x;
      rig.position.z = home.z;
      rig.rotation.set(0, home.ry, 0);
    }
    return {
      heading: 'Sit. Stay. Ignore the phone.',
      meter: true,
      start(a) {
        api = a;
        hold = 0; need = 8; breaks = 0; clock = 0; next = 0.9; buzz = 9; settled = false;
        shown = Math.floor(Math.random() * PINGS.length);
        api.stay(true);
        api.say('The phone has noticed you.');
        api.buttons([{ label: 'Sit', name: 'Sit and stay', press: () => api.halt() }]);
      },
      update(dt, io) {
        clock += dt;
        buzz += dt;
        if (io.moving) {
          if (hold > 0.6) {
            breaks++;
            need = Math.max(3.5, need - 1.5);
            api.say(ALMOST[(breaks - 1) % ALMOST.length]);
            // Let the nudge sit for a moment before the next buzz.
            next = Math.max(next, clock + 1.2);
          }
          hold = 0;
          settled = false;
        } else {
          hold += dt;
          if (!settled && hold > 1.2) {
            settled = true;
            api.say('Good. Stay…');
          }
        }
        api.meter(hold / need);
        if (io.barks) {
          ping.userData.say('New message from you: ‘WOOF’');
          buzz = 0;
        } else if (clock > next) {
          next = clock + 2.2;
          ping.userData.say(PINGS[shown++ % PINGS.length]);
          buzz = 0;
        }
        if (hold >= need) {
          hush();
          screen.material = asleep;
          screen.visible = true;
          api.meter(1);
          api.win('The phone gives up. Shh. Listen.');
        }
      },
      pose() {
        if (screen.material === asleep) return;
        // Each notification arrives with a rattle across the stone.
        const shake = api.reduced ? 0 : Math.max(0, 1 - buzz / 0.7);
        screen.visible = !!ping.userData.text && (api.reduced || buzz < 0.9 || Math.sin(clock * 9) > 0);
        rig.position.x = home.x + 0.025 * shake * Math.sin(clock * 83);
        rig.position.z = home.z + 0.02 * shake * Math.sin(clock * 71);
        rig.rotation.set(0, home.ry, 0.03 * shake * Math.sin(clock * 97));
        lid.rotation.x += 0.05 * shake * Math.sin(clock * 61);
      },
      // The sleeping screen folds away with the lid; anything else is put back.
      stop(reason) {
        if (reason !== 'win') hush();
      },
    };
  }

  Object.assign((window.TsukiExhibits ||= {}), { lens, lanternos });
})();
