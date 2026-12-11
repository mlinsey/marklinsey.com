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
      line: 'On a sewing day, the dog video is a distraction. On the day you teach Tsuki to sit, it’s the only one you need. You get to decide.'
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
    const rig = G(g, -2.95, 0.05, 3.85, 0.31);
    const velvet = '#ab3540', navy = '#1b3443', brass = '#edb456';
    // A miniature picture palace. The three films borrow their posters from
    // elsewhere in town so even a silent screening tells you what each is about.
    const films = [
      { id: 'ownthread', label: 'Sew a pocket', title: 'A patch pocket for a coat', tag: 'SEWING' },
      { id: 'beanmap', label: 'Pull a shot', title: 'Your first espresso', tag: 'ESPRESSO' },
      { id: 'tsukiland', label: 'Teach “sit”', title: 'Sit with Tsuki', tag: 'DOG TRAINING' },
    ];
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
    const bulb = K.glow('#fff3b0');
    for (let i = -8; i <= 8; i++) S(rig, bulb, .062, .23 * i, 3, .58);
    // Perforated film winds across the footlights.
    for (let i = -7; i <= 7; i++)
      for (const y of [.39, .67]) B(rig, linen, .13, .075, .03, i * .24, y, .625);
    const reel = G(rig, 0, .53, .68);
    R(reel, brass, .31, .042, 0, 0, 0);
    for (let i = 0; i < 3; i++) B(reel, brass, .6, .055, .055, 0, 0, 0).rotation.z = i * pi/3;
    S(reel, copper, .105, 0, 0, .04);
    const cards = films.map(({id}, i) => {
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
      return card;
    });
    // Retract the other posters while enlarging the match. Selecting another
    // goal mid-transition always starts from the current positions.
    function filter(chosen, ease) {
      cards.forEach((card, i) => {
        const match = chosen === i;
        const size = chosen === null ? 1 : match ? 2.08 : 0;
        const next = card.scale.x + (size - card.scale.x) * ease;
        card.scale.setScalar(Math.abs(next - size) < .01 ? size : next);
        card.visible = card.scale.x > 0;
        const x = match ? 0 : (i - 1) * 1.12;
        card.position.x += (x - card.position.x) * ease;
        card.position.z = match ? .52 : .33;
      });
    }
    for (const side of [-1, 1]) block(rig.position.x + side * .95, rig.position.z - side * .31, 1.03, true);
    return stage('lens', rig, 1.9,
      t => { reel.rotation.z = t * .7; },
      e => { reel.rotation.z = 2 * pi * phase(e, 0, 1.5); },
      () => {
        const bubble = K.bubble(rig, 0, 3.67, .2, 2.1);
        let api, current;
        function choose(i) {
          current = i;
          bubble.userData.say(films[i].tag);
          api.say('“' + films[i].title + '” fits your goal. Bark to set your focus.');
        }
        return {
          heading: 'What did you come to YouTube for?',
          start(controls) {
            api = controls;
            current = null;
            filter(null, 1);
            api.buttons(films.map((f, i) => ({ label: f.label, name: f.label, press: () => choose(i) })));
            api.say('Pick a goal and see which of the three videos stays.');
          },
          update(dt, io) {
            if (!io.barks) return;
            if (current === null) {
              api.say('Choose what you want to learn first. Then bark to set your focus.');
              return;
            }
            bubble.userData.say('IN FOCUS!');
            api.sound('ding');
            api.win('Just “' + films[current].title + '.” Two distractions tucked away.');
          },
          pose(dt) { filter(current, api.reduced ? 1 : Math.min(1, dt * 11)); },
          stop(reason) {
            bubble.userData.say('');
            filter(reason === 'win' ? current : null, 1);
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
