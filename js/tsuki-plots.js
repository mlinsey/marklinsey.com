// The orchard, workshop and archive grounds use the same survey, measured from
// each building's doorstep. Positive local z points out towards the promenade.
window.TsukiPlots = (() => {
  const entries = {
    ownthread: ['Ownthread', 'Buttonwood Yard', '#bf7c87', 'What would you make? My tool turns your clothing idea into a tech pack a factory can sew. Tsuki, we heard your suggestion. Yes, it can have a biscuit pocket.'],
    beanmap: ['BeanMap', 'Roaster’s Row', '#a66242', 'Pull up a stool, you two. I’m mapping the house espresso and espresso machine at every coffee shop, starting with Manhattan — complete with public evidence logs. Tsuki, decaf foam only.'],
    tsukiland: ['TsukiLand', 'Overlook Square', '#4e8f84', 'Welcome home, you two. This whole hilltop town is my personal homepage — built as static files with a little toy in every yard. Tsuki, try not to step on the tiny windmill.'],
    blog: ['The Gazette', 'Press Garden', '#bb604f', 'Welcome, you two. This is where I write up what I’m building, including the bits that go sideways. Pick a story. Tsuki, you can have the morning edition once the ink dries.'],
    hq: ['Superfast Jellyfish', 'Jellyfish Commons', '#549c92', 'You’ve met my whole human team. It’s me. My AI crew helps me build tools that let you choose what shows up online. Tsuki, come meet the jellyfish.'],
    github: ['The Source Well', 'Octopus Spring', '#79819f', 'Most of my code lives in private repos, but you can browse the public ones on GitHub. Tsuki, lean back a little. I’d rather send down the bucket.'],
    'lantern-reader': ['Lantern Reader', 'Lamplighter’s Walk', '#d09446', 'Tsuki, hold the lantern up for our guest. See those sliders? I built this reader so you can decide which news makes it into your feed.'],
    'lantern-podcasts': ['Lantern Podcasts', 'Listening Grove', '#6b91ab', 'You’ve got ten minutes before walkies? Perfect. My daily shows cover five stories and the reactions in one niche. Come listen with us, Tsuki.'],
    lanternos: ['LanternOS', 'Quiet Garden', '#93a376', 'Sit with me a minute, you two. LanternOS is my brilliant dumbphone — an intentional, agent-first Android launcher with focus modes and calm digests. Just getting started. What do you hear, Tsuki?'],
    lens: ['Lens', 'Prism Court', '#7b9c9f', 'Tsuki, bring our guest the lens. I’m trying out a layer that lets you change how an Android app looks while you’re using it.'],
    crossboard: ['Crossboard', 'Dropstone Court', '#aa785b', 'Fancy a match? I pair chess, shogi, and xiangqi on one site. Shogi drops its captures back into play; chess and xiangqi captures stay gone. Your move, Tsuki.'],
    commander: ['Commander', 'Bugler’s Green', '#a76150', 'Try giving my army an order. I’m building a 3D browser strategy game you command by voice. Tsuki, one bark is plenty. They’re standing right here.'],
    crash: ['Crash School', 'Tinker Quad', '#ce925e', 'Come see what I set myself for homework. I built crash courses in AI, robotics and fashion, with an LLM to grade them. Tsuki, that sleeve is for the fashion course.'],
    bench: ['MyBench', 'Judges’ Yard', '#8b9aa3', 'MyBench grew into Ownbench. You give coding models real work, then slip bad advice into the review. Two blind judges score the results. Can you two sniff out the trap?'],
  };
  const halfWidth = 10;
  const back = -7;
  const front = 13;

  function contains(mark, x, z, pad = 0) {
    const dx = x - mark.x, dz = z - mark.z;
    const across = dx * mark.nz - dz * mark.nx;
    const along = dx * mark.nx + dz * mark.nz;
    return Math.abs(across) <= halfWidth + pad && along >= back - pad && along <= front + pad;
  }

  const families = {
    market: ['blog', 'ownthread', 'beanmap', 'crash'],
    orchard: ['lantern-reader', 'lanternos'],
    sound: ['lantern-podcasts', 'lens'],
    harbor: ['hq', 'github', 'tsukiland'],
    board: ['crossboard', 'commander', 'bench'],
  };
  const style = Object.fromEntries(Object.entries(families).flatMap(([kind, ids]) => ids.map((id) => [id, kind])));

  function surrounds(group, mark, block) {
    const { G, B, C, S, R, batchScenery } = window.Kit;
    const { place } = window.TownModels;
    const wood = '#71523e',
      honey = '#bf995f',
      green = '#596f58',
      chalk = '#d4c6a5';
    const x = mark.zone === 'old' ? 7 : -7,
      z = -2.9;
    const yard = G(group, x, 0.05, z);
    const id = mark.id;
    switch (style[id]) {
      case 'market': {
        // The vendor's sample counter faces out under the scalloped awning.
        place(yard, 'MarketFrame');
        window.TownModels.cloth(yard, 'StripedCanvas', mark.accent);
        B(yard, wood, 2.48, 0.78, 0.83, 0, 0.39, 0.18);
        B(yard, honey, 2.64, 0.13, 0.98, 0, 0.845, 0.18);
        for (let i = -2; i <= 2; i++) B(yard, i % 2 ? chalk : mark.accent, 0.48, 0.51, 0.06, i * 0.49, 0.49, 0.63);
        if (id === 'ownthread') place(yard, 'LinenForm', 0, 0.91, 0.18).scale.setScalar(0.7);
        else if (id === 'beanmap') {
          for (let i = -1; i <= 1; i++) {
            const h = 0.36 + 0.08 * (i + 1);
            C(yard, i === 0 ? honey : '#6b4530', 0.2, 0.22, h, i * 0.72, 0.91 + h / 2, 0.18, 12);
            C(yard, chalk, 0.21, 0.21, 0.05, i * 0.72, 0.94 + h, 0.18, 12);
          }
        } else {
          for (let i = -1; i <= 1; i++) {
            const h = 0.34 + 0.1 * (i + 1);
            if (id === 'blog') B(yard, chalk, 0.61, h, 0.45, i * 0.76, 0.91 + h / 2, 0.18, i * 0.11);
            else C(yard, mark.accent, 0.12, 0.23, h, i * 0.68, 0.91 + h / 2, 0.18, 6);
          }
        }
        for (const dx of [-1.32, 0, 1.32]) block(x + dx, z, 0.85, true);
        break;
      }
      case 'orchard': {
        // Espalier orchard trained on horizontal wires above a stone trough.
        B(yard, chalk, 2.98, 0.44, 0.92, 0, 0.22, 0);
        B(yard, wood, 2.73, 0.07, 0.72, 0, 0.47, 0);
        for (const dx of [-1.28, 1.28]) {
          C(yard, wood, 0.075, 0.11, 2.82, dx, 1.88, 0);
          S(yard, honey, 0.14, dx, 3.32, 0);
        }
        C(yard, wood, 0.08, 0.16, 2.15, 0, 1.54, 0.04);
        for (let tier = 0; tier < 3; tier++) {
          const y = 1.14 + tier * 0.69;
          B(yard, honey, 2.55, 0.05, 0.06, 0, y, 0);
          for (const hand of [-1, 1]) {
            S(yard, green, 0.48, hand * 0.61, y + 0.16, 0.035, 1.44, 0.54, 0.57).rotation.z = hand * 0.19;
            for (let j = 0; j < 3; j++)
              S(
                yard,
                id === 'lanternos' ? '#d5ae72' : '#c07a60',
                0.116,
                hand * (0.28 + j * 0.31),
                y + 0.08 + j * 0.04,
                0.24
              );
          }
        }
        for (const dx of [-0.94, 0.94]) block(x + dx, z, 0.75, true);
        break;
      }
      case 'sound': {
        // Graduated bell pipes on a freestanding timber soundboard.
        for (const dx of [-1.25, 1.25]) {
          B(yard, chalk, 0.46, 0.29, 0.82, dx, 0.145, 0);
          B(yard, wood, 0.17, 2.77, 0.2, dx, 1.67, 0);
        }
        B(yard, mark.accent, 2.96, 0.28, 0.4, 0, 3.06, 0);
        for (let i = 0; i < 7; i++) {
          const dx = (i - 3) * 0.33,
            h = 0.76 + i * 0.22;
          C(yard, wood, 0.023, 0.023, 0.28, dx, 2.78, 0);
          C(yard, i % 2 ? honey : chalk, 0.09, 0.12, h, dx, 2.64 - h / 2, 0, 10);
          C(yard, honey, 0.12, 0.16, 0.16, dx, 2.56 - h, 0, 10);
        }
        for (const dx of [-1, 0, 1]) block(x + dx, z, 0.48, true);
        break;
      }
      case 'harbor': {
        // A capstan, rope coils and winding bars on a small caisson.
        C(yard, chalk, 1.19, 1.36, 0.35, 0, 0.175, 0, 8);
        C(yard, wood, 0.48, 0.76, 0.7, 0, 0.7, 0, 12);
        for (let i = 0; i < 5; i++) R(yard, honey, 0.53 - i * 0.026, 0.057, 0, 0.63 + i * 0.092, 0).rotation.x = Math.PI / 2;
        C(yard, mark.accent, 0.62, 0.45, 0.37, 0, 1.225, 0, 12);
        for (let i = 0; i < 3; i++) B(yard, wood, 2.32, 0.105, 0.115, 0, 1.24, 0, (i * Math.PI) / 3);
        C(yard, honey, 0.28, 0.41, 0.18, 0, 1.5, 0, 8);
        block(x, z, 1.36, true);
        break;
      }
      case 'board': {
        const piece = { crossboard: 'CarvedKnight', commander: 'BuglersHorn', bench: 'JudgesScales' }[id];
        B(yard, wood, 2.68, 0.4, 1.82, 0, 0.2, 0);
        for (let i = 0; i < 6; i++)
          for (let j = 0; j < 4; j++) {
            B(yard, (i + j) % 2 ? mark.accent : chalk, 0.43, 0.075, 0.43, (i - 2.5) * 0.434, 0.4375, (j - 1.5) * 0.434);
          }
        place(yard, piece, 0, 0.475, 0, x < 0 ? 0.39 : -0.39);
        for (const dx of [-0.75, 0.75]) block(x + dx, z, 0.99, true);
        break;
      }
    }
    // Across the court, the supplies for the work stay on a low service pallet.
    const supplies = G(group, -x, 0.05, z - 0.8);
    const stock = style[id];
    B(supplies, wood, 1.64, 0.17, 0.92, 0, 0.085, 0);
    if (stock === 'harbor') {
      place(supplies, 'CoopersBarrel', -0.31, 0.17, 0).scale.setScalar(0.7);
      for (let i = 0; i < 3; i++) R(supplies, honey, 0.28, 0.053, 0.43, 0.22 + i * 0.088, 0).rotation.x = Math.PI / 2;
    } else if (stock === 'market' || stock === 'sound') {
      for (let i = -1; i <= 1; i++) {
        const dx = i * 0.49,
          h = 0.46 + 0.12 * (i + 1);
        C(supplies, wood, 0.21, 0.21, h, dx, 0.17 + h / 2, 0, 12);
        C(supplies, i % 2 ? honey : mark.accent, 0.24, 0.24, h * 0.72, dx, 0.17 + h / 2, 0, 12);
        C(supplies, chalk, 0.27, 0.27, 0.06, dx, 0.2 + h, 0, 12);
      }
    } else if (stock === 'orchard') {
      B(supplies, wood, 1.48, 0.27, 0.75, 0, 0.305, 0);
      for (let row = 0; row < 2; row++)
        for (let i = -2; i <= 2; i++) {
          S(supplies, i % 2 ? honey : '#b2785b', 0.142, i * 0.27, 0.48, row * 0.29 - 0.145);
        }
    } else {
      for (let i = -1; i <= 1; i++) {
        const layers = 2 + i;
        for (let j = 0; j < layers; j++)
          C(
            supplies,
            j % 2 ? mark.accent : chalk,
            0.21,
            0.23,
            0.15,
            i * 0.49,
            0.245 + j * 0.15,
            0,
            stock === 'board' ? 16 : 6
          );
      }
    }
    block(-x, z - 0.8, 0.92);
    batchScenery(supplies);
    batchScenery(yard);
  }

  // Paint a bounded lawn, two side courts and a worn path to the doorstep.
  // The survey line and the paired gate flags make the threshold visible.
  function ground(group, mark, block) {
    const K = window.Kit, T = window.THREE;
    const {canvasOf, mulberry} = window.Play.kit;
    const [canvas, ctx] = canvasOf(512, 512);
    const roll = mulberry(mark.id.split('').reduce((v, c) => v * 31 + c.charCodeAt(0), 17));
    const kind = style[mark.id];
    const palette = {
      lawn: ['#94a581', '#a7b18c', '#c6ab86', '#e2cdac'],
      work: ['#959d74', '#abb080', '#b99d7c', '#d2baa0'],
      old: ['#809984', '#93a88d', '#a99d89', '#c6beab'],
    }[mark.zone];
    ctx.fillStyle = palette[0];
    ctx.fillRect(0, 0, 512, 512);
    // Broad washes join smaller islands of planting across the plot.
    for (let i = 0; i < 90; i++) {
      ctx.beginPath();
      ctx.ellipse(roll() * 512, roll() * 512, 14 + roll() * 66, 6 + roll() * 27, roll() * 3, 0, Math.PI * 2);
      ctx.fillStyle = i % 3 ? palette[1] : '#677e69';
      ctx.globalAlpha = .07 + roll() * .14;
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    // Paving follows the foot of the buildings, widens into a working yard,
    // and narrows between the gate posts. Joints give a planted paw a visual reference.
    const paving = new Path2D();
    const bend = (roll() - .5) * 55;
    paving.moveTo(189, 515);
    paving.bezierCurveTo(209 + bend, 433, 190, 389, 119, 402);
    paving.bezierCurveTo(46, 407, 37, 342, 53, 297);
    paving.quadraticCurveTo(77, 239, 57, 135);
    paving.quadraticCurveTo(248, 85, 462, 135);
    paving.bezierCurveTo(452, 234, 489, 305, 459, 357);
    paving.quadraticCurveTo(420, 394, 346, 381);
    paving.bezierCurveTo(301 + bend, 399, 308, 477, 326, 515);
    paving.closePath();
    ctx.fillStyle = palette[2];
    ctx.fill(paving);
    const [mask, maskInk] = canvasOf(512, 512);
    maskInk.fillStyle = 'black'; maskInk.fillRect(0, 0, 512, 512);
    maskInk.fillStyle = 'white'; maskInk.fill(paving);
    if (kind === 'harbor') {
      maskInk.fillStyle = 'black'; maskInk.fillRect(42, 214, 106, 134);
      ctx.fillStyle = '#947e63';
      for (let i = 0; i < 19; i++) ctx.fillRect(43, 215 + i * 7, 99 + roll() * 4, 6.1);
    }
    for (let i = 0; i < 3100; i++) {
      ctx.fillStyle = i % 3 ? 'rgba(255,248,213,.18)' : 'rgba(73,97,72,.16)';
      ctx.fillRect(roll() * 512, roll() * 512, 1 + roll() * 4, 1 + roll() * 1.8);
    }
    const tile = new T.Mesh(new T.PlaneGeometry(halfWidth * 2, front - back), K.toon({map: K.pixelTexture(canvas)}));
    tile.rotation.x = -Math.PI / 2;
    tile.position.set(0, 0.035, (front + back) / 2);
    tile.receiveShadow = true;
    group.add(tile);
    const paved = new T.Mesh(tile.geometry, K.toon({
      map: K.paintedTexture('limestone'), alphaMap: K.pixelTexture(mask), alphaTest: .49,
      color: {lawn:'#fff8e9', work:'#f2e7d4', old:'#dfdfd2'}[mark.zone]}));
    // r149 shares the UV transform between map and alphaMap. Tile only the
    // stone colour so the courtyard mask remains at its surveyed size.
    paved.material.onBeforeCompile = shader => {
      const stone = T.ShaderChunk.map_fragment.replace('texture2D( map, vUv )', 'texture2D( map, vUv * 5.4 )');
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', stone);
    };
    paved.position.copy(tile.position); paved.position.y += .007;
    paved.rotation.copy(tile.rotation); paved.receiveShadow = true;
    group.add(paved);
    for (const side of [-1, 1]) {
      const x = side * 3.2, z = front - 0.4;
      const gate = K.G(group, x, 0, z);
      window.TownModels.place(gate, 'YardStandard');
      if (side > 0) {
        window.TownModels.cloth(gate, 'YardPennon', mark.accent);
      } else {
        K.B(gate, '#836c50', 3.22, 0.8, 0.12, -1.45, 1.63, 0);
        // The approach names the project. On the way out, read the courtyard's place name.
        for (const [outward, label] of [[1, mark.name], [-1, mark.area]]) {
          const plaque = K.art(512, 128, ink => {
            ink.fillStyle = '#33493f'; ink.fillRect(0, 0, 512, 128);
            ink.strokeStyle = '#d6c49d'; ink.lineWidth = 3; ink.strokeRect(5, 5, 502, 118);
            ink.fillStyle = '#fff2d5'; ink.textAlign = 'center'; ink.textBaseline = 'middle';
            ink.font = 'bold 50px Georgia, serif'; ink.fillText(label, 256, 65, 472);
          }, false);
          const lettering = K.add(gate, new T.PlaneGeometry(3.12, 0.74), plaque, -1.45, 1.63, outward * 0.066);
          lettering.rotation.y = outward > 0 ? 0 : Math.PI;
          lettering.castShadow = false;
        }
      }
      block(x, z, 0.19);
    }
    surrounds(group, mark, block);
    window.TsukiStonework.court(group, mark, roll);
  }
  return { entries, contains, ground, front };
})();
