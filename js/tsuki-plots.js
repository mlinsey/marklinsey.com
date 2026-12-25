// The orchard, workshop and archive grounds use the same survey, measured from
// each building's doorstep. Positive local z points out towards the promenade.
window.TsukiPlots = (() => {
  const entries = {
    ownthread: ['Ownthread', 'Buttonwood Yard', '#bf7c87', '“That coat, in my size, with bigger pockets.” I built a studio where you can design clothes that way. Tsuki hates wearing clothes—she’d rather sleep on my laundry on the floor.'],
    beanmap: ['Espresso Map', 'Roaster’s Row', '#a66242', 'What’s in the grinder? I like to know before I walk across town. For Tsuki, the smell of espresso just means I’m waking up—so where’s her breakfast?'],
    tsukiland: ['TsukiLand', 'Overlook Square', '#4e8f84', 'I wanted you to meet my projects the way Tsuki meets a new neighborhood. On foot, nose down, stopping at every interesting door.'],
    blog: ['The Gazette', 'Press Garden', '#bb604f', 'This is where I write about making things, especially the bits that go sideways. Tsuki, can I quote you for the morning edition?'],
    ebb: ['Ebb', 'Tidewatch Pier', '#0e8fa3', 'A daily weigh-in bobs up and down like a buoy. I built Ebb, an iPhone weight journal, to see which way the tide is going. Tsuki loves eating and is always happy to eat more of my food if I’m trying to lose weight.'],
    launchmas: ['Launchmas', 'Holly Lane', '#b74a3c', 'I call my series of project launches Launchmas. Here are three stops on the tour. Tsuki, you can pick the first one.'],
    github: ['The Source Well', 'Octopus Spring', '#79819f', 'Curious how I got a whole town into your browser? You can read the code for the windmill, the well and Tsuki.'],
    'lantern-reader': ['Lantern Reader', 'Lamplighter’s Walk', '#d09446', 'My news reader lets you write your algo in plain English. Tsuki gets all her news from sniffing the right spots on the sidewalk.'],
    'lantern-podcasts': ['Lantern Podcasts', 'Listening Grove', '#6b91ab', 'I make daily podcasts to follow any topic. Five top stories before your coffee gets cold.'],
    lanternos: ['LanternOS', 'Quiet Garden', '#93a376', 'Ever unlock your phone to check the weather and forget why you picked it up? My Android launcher asks what you came to do.'],
    lens: ['Lens', 'Picture Palace', '#7b9c9f', 'I open YouTube to learn to sew a pocket. Ten dog videos later, I still have no pocket. I built Lens to hide clips that don’t help.'],
    crossboard: ['Crossboard', 'Dropstone Court', '#aa785b', 'The bear plays chess, the fox plays shogi, the panda plays xiangqi, and the rabbit’s ready to jump in with checkers. A captured knight can switch sides, Tsuki.'],
    commander: ['Commander', 'Bugler’s Green', '#a76150', '“Squad, go collect that scrap!” I made a strategy game you can play by voice. These eight robots are my welcoming committee.'],
    crash: ['Crash School', 'Tinker Quad', '#ce925e', 'To understand what I’m asking Ownthread to do, I gave myself fashion homework. I take courses in AI and robotics too. AI grades me.'],
    bench: ['Ownbench', 'Judges’ Yard', '#8b9aa3', 'Will a coding agent push back if I give it lousy advice? I hide a bad suggestion in a review of real work and see who takes the bait.'],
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

  // A souvenir of each project on the side opposite its exhibit.
  // Other stops integrate their props directly into the building.
  function surrounds(group, mark, block) {
    const { G, B, C, S, N, PL, art, rect, line, disc, anim, batchScenery } = window.Kit;
    const { place } = window.TownModels;
    const wood = '#80543e', brass = '#dcaa5c', jade = '#27756b', paper = '#fff1cd';
    const rust = '#c84a3c', ink = '#263e49', blue = '#416c89';
    const id = mark.id;
    const side = ['ownthread', 'tsukiland', 'github', 'crash', 'mockfinch'].includes(id) ? -1 : 1;
    const x = side * 4.35, z = 1.35;
    const yard = G(group, x, .05, z, -side * .45);
    function table() {
      for (const dx of [-.83, .83]) B(yard, wood, .16, .72, .82, dx, .36, 0);
      B(yard, brass, 2.16, .11, 1.18, 0, .74, 0);
    }
    // A tech pack sketch travels from the tailor to Mark’s homework.
    function pattern() {
      const pad = G(yard, -.27, 1.57, 0);
      pad.rotation.x = -.22;
      B(pad, wood, 1.24, 1.63, .09, 0, 0, 0);
      PL(pad, art(84, 112, c => {
        rect(c, paper, 0, 0, 84, 112);
        for (const s of [-1, 1]) {
          const shoulder = 42 + s * 17;
          line(c, ink, 42 + s * 5, 16, shoulder, 21, 2);
          line(c, ink, shoulder, 21, 42 + s * 31, 54, 2);
          line(c, ink, shoulder, 30, shoulder, 72, 2);
          line(c, ink, shoulder, 40, 42 + s * 23, 58, 2);
          line(c, ink, 42 + s * 23, 58, 42 + s * 31, 54, 2);
        }
        line(c, ink, 25, 72, 59, 72, 2);
        line(c, ink, 42, 20, 42, 72);
        rect(c, jade, 46, 49, 11, 13);
        for (let i = 0; i < 4; i++) rect(c, [jade, rust, blue, brass][i], 10 + i * 17, 87, 14, 14);
      }), 1.16, 1.53, 0, 0, .055);
      B(pad, brass, .47, .14, .08, 0, .76, .08);
      table();
    }
    switch (id) {
      case 'ownthread':
        pattern();
        for (let i = 0; i < 3; i++) {
          const h = 1.26 - i * .24;
          C(yard, [jade, rust, blue][i], .16, .16, h, .63, .8 + h/2, -.36 + i * .36, 12);
          C(yard, paper, .09, .09, .07, .63, .8 + h, -.36 + i * .36);
        }
        break;
      case 'crash': {
        pattern();
        const pencil = G(yard, .65, 1.65, 0);
        pencil.rotation.z = -.19;
        C(pencil, '#efb432', .14, .14, 1.32, 0, -.19, 0, 6);
        C(pencil, rust, .15, .15, .18, 0, -.73, 0);
        N(pencil, paper, .14, .39, 0, .66, 0, 6);
        N(pencil, ink, .05, .15, 0, .8, 0, 6);
        B(yard, rust, .2, .065, .04, -.69, 1.99, .34).rotation.z = -.74;
        B(yard, rust, .39, .065, .04, -.49, 2.06, .34).rotation.z = .91;
        break;
      }
      case 'beanmap': {
        // Espresso field notes. The pins are coffee beans, down to the split.
        for (const dx of [-.76, .76]) B(yard, wood, .14, 2.68, .16, dx, 1.34, 0);
        B(yard, wood, 2.17, 1.89, .14, 0, 1.61, 0);
        PL(yard, art(128, 112, c => {
          rect(c, '#6aa4ab', 0, 0, 128, 112);
          c.translate(64, 56);
          c.rotate(.46);
          rect(c, '#e3c28c', -39, -110, 78, 220);
          for (let i = -3; i <= 3; i++) rect(c, paper, i * 11, -110, 2, 220);
          for (let i = -8; i <= 8; i++) rect(c, paper, -39, i * 11, 78, 2);
          rect(c, '#66965b', 3, -47, 18, 37);
        }), 2, 1.72, 0, 1.61, .082);
        for (const [dx, dy] of [[-.41, 1.31], [.28, 2.1], [.13, 1.56]]) {
          S(yard, rust, .2, dx, dy, .1, 1, 1, .36);
          S(yard, '#583328', .135, dx, dy, .16, .76, 1, .42).rotation.z = .43;
          B(yard, brass, .021, .21, .015, dx, dy, .214).rotation.z = .43;
        }
        break;
      }
      case 'blog':
        // Wet proofs are pegged up to dry after the interview.
        for (const dx of [-1, 1]) C(yard, wood, .055, .08, 2.42, dx, 1.21, 0);
        B(yard, wood, 2.1, .052, .05, 0, 2.19, 0);
        for (const s of [-1, 1]) {
          const proof = G(yard, s * .47, 2.18, .035);
          PL(proof, art(60, 80, c => {
            rect(c, paper, 0, 0, 60, 80);
            rect(c, ink, 5, 8, 50, 8);
            for (let i = 0; i < 8; i++) rect(c, blue, 6, 23 + i * 7, i % 3 ? 47 : 38, 2);
            disc(c, ink, 33, 54, 11, .78);
            for (const [dx, dy] of [[19, 45], [27, 36], [38, 36], [47, 44]]) disc(c, ink, dx, dy, 4);
          }), .84, 1.12, 0, -.55, 0);
          for (const dx of [-.26, .26]) B(proof, rust, .066, .17, .07, dx, 0, .035);
          anim(t => { proof.rotation.x = -.15 + Math.sin(t*1.9 + s) * .13; });
        }
        break;
      case 'tsukiland': {
        // An architect’s working scale model of Lantern Mill.
        table();
        C(yard, paper, .36, .6, 1.4, 0, 1.5, 0, 12);
        N(yard, jade, .58, .64, 0, 2.49, 0, 12);
        B(yard, wood, .32, .59, .13, 0, 1.09, .53);
        const sails = G(yard, 0, 2.14, .67);
        S(sails, brass, .15, 0, 0, .05);
        for (let i = 0; i < 4; i++) {
          const arm = G(sails);
          arm.rotation.z = i * Math.PI/2;
          B(arm, wood, .065, 1.06, .06, 0, .52, 0);
          B(arm, rust, .24, .68, .045, .11, .69, 0);
          B(arm, paper, .24, .16, .05, .11, .9, 0);
        }
        anim(t => { sails.rotation.z = .53 + t*.46; });
        break;
      }
      case 'github':
        // The public repository unwinds into the town itself.
        table();
        B(yard, ink, 1.92, 1.33, .15, 0, 1.47, 0);
        PL(yard, art(128, 84, c => {
          rect(c, '#193740', 0, 0, 128, 84);
          c.drawImage(window.Paintings.painting({id:'tsukiland'}), 66, 18, 57, 43);
          for (let i = 0; i < 7; i++) rect(c, ['#ffe59b','#a8dead','#edaa95'][i%3], 6+i%3*6, 12+i*9, 34+i%2*10, 4);
        }, false), 1.8, 1.2, 0, 1.47, .09);
        for (let i = 0; i < 3; i++) B(yard, paper, 1.18, .07, .095, 0, .85, .21+i*.13);
        break;
      case 'commander':
        // Salvage for the squad to collect when the bugler calls.
        B(yard, wood, 2, .52, 1.15, 0, .26, 0);
        place(yard, 'BuglersHorn', -.44, .52, 0, .35).scale.setScalar(.78);
        for (let i = 0; i < 4; i++) {
          const dy = .63 + i*.17;
          C(yard, i%2 ? blue : brass, .34, .34, .17, .56, dy, 0, 8);
          for (let j = 0; j < 4; j++) B(yard, i%2 ? blue : brass, .86, .135, .1, .56, dy, 0, j*Math.PI/4);
        }
        break;
      case 'mockfinch': {
        // Interview brief clipboard and brass coaching timer beside the stage.
        table();
        const brief = G(yard, -.32, 1.38, 0);
        brief.rotation.x = -.28;
        B(brief, wood, 1.08, 1.24, .08, 0, 0, 0);
        PL(brief, art(72, 88, c => {
          rect(c, paper, 0, 0, 72, 88);
          rect(c, rust, 8, 8, 56, 10);
          for (let i = 0; i < 6; i++) rect(c, ink, 8, 26 + i * 9, i % 2 ? 44 : 54, 3);
        }), .96, 1.12, 0, 0, .05);
        B(brief, brass, .42, .12, .08, 0, .58, .07);
        // Brass interview timer on the right of the table.
        C(yard, ink, .28, .32, .08, .58, .84, .12, 12);
        C(yard, brass, .26, .26, .14, .58, 1.14, .12, 16).rotation.x = Math.PI / 2;
        C(yard, paper, .21, .21, .03, .58, 1.14, .2, 16).rotation.x = Math.PI / 2;
        B(yard, rust, .04, .15, .02, .58, 1.19, .22);
        break;
      }
      case 'likeso':
        // Three live prototype swatch cards and a miniature Team Inbox tray.
        table();
        for (let i = -1; i <= 1; i++) {
          const h = .56 + .12 * (1 - Math.abs(i));
          B(yard, i === 0 ? jade : i < 0 ? blue : rust, .54, h, .08, i * .62, .8 + h / 2, -.12, i * -.16);
          B(yard, paper, .44, h * .65, .09, i * .62, .82 + h / 2, -.12, i * -.16);
        }
        B(yard, ink, .78, .22, .48, 0, .91, .32);
        B(yard, paper, .66, .06, .36, 0, 1.04, .32);
        break;
      default:
        group.remove(yard);
        return;
    }
    block(x, z, 1.18, true);
    batchScenery(yard);
  }

  let featherScratch = null;
  // Paint a bounded lawn, two side courts and a worn path to the doorstep.
  // The survey line and the paired gate flags make the threshold visible.
  function ground(group, mark, block, rocks) {
    const K = window.Kit, T = window.THREE;
    const {canvasOf, mulberry} = window.Play.kit;
    const [canvas, ctx] = canvasOf(512, 512);
    const roll = mulberry(mark.id.split('').reduce((v, c) => v * 31 + c.charCodeAt(0), 17));
    const palette = {
      lawn: ['#88a967', '#a0bd74', '#c8ae88', '#e4d0ae'],
      work: ['#959d74', '#abb080', '#b99d7c', '#d2baa0'],
      old: ['#7c9a80', '#92aa8c', '#a99d89', '#c6beab'],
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
    const whole = new Path2D(paving), tight = new Path2D();
    tight.addPath(whole, new DOMMatrix([.86, 0, 0, .96, 256 * .14, 512 * .04]));
    mark.paved = (x, z) => {
      const dx = x - mark.x, dz = z - mark.z;
      const u = (dx * mark.nz - dz * mark.nx + halfWidth) / 20 * 512, v = (dx * mark.nx + dz * mark.nz - back) / 20 * 512;
      return v > 505 || (u > 95 && u < 417 && v < 190) || ctx.isPointInPath(tight, u, v);
    };
    ctx.fillStyle = palette[2];
    ctx.fill(paving);
    const [mask, maskInk] = canvasOf(512, 512);
    maskInk.fillStyle = 'black'; maskInk.fillRect(0, 0, 512, 512);
    maskInk.fillStyle = 'white'; maskInk.fill(tight);
    if (['github', 'ebb', 'tsukiland'].includes(mark.id)) {
      maskInk.fillStyle = 'black'; maskInk.fillRect(42, 214, 106, 134);
      ctx.fillStyle = '#947e63';
      for (let i = 0; i < 19; i++) ctx.fillRect(43, 215 + i * 7, 99 + roll() * 4, 6.1);
    }
    const darkSpecks = new Float32Array(1034 * 4);
    let darkN = 0;
    ctx.fillStyle = 'rgba(255,248,213,.18)';
    for (let i = 0; i < 3100; i++) {
      const sx = roll() * 512, sy = roll() * 512, sw = 1 + roll() * 4, sh = 1 + roll() * 1.8;
      if (i % 3) {
        ctx.fillRect(sx, sy, sw, sh);
      } else {
        darkSpecks[darkN++] = sx;
        darkSpecks[darkN++] = sy;
        darkSpecks[darkN++] = sw;
        darkSpecks[darkN++] = sh;
      }
    }
    ctx.fillStyle = 'rgba(73,97,72,.16)';
    for (let i = 0; i < darkN; i += 4) {
      ctx.fillRect(darkSpecks[i], darkSpecks[i + 1], darkSpecks[i + 2], darkSpecks[i + 3]);
    }
    // Feather the courtyard lawn's outer perimeter organically into the surrounding meadow.
    // A quarter-scale (128x128) scratch canvas with blur(3.5px) matches a 512x512 blur(14px)
    // at 1/16th the software-blur pixel work and zero per-plot canvas allocations.
    if (!featherScratch) featherScratch = canvasOf(128, 128);
    const [feather, fctx] = featherScratch;
    fctx.setTransform(1, 0, 0, 1, 0, 0);
    fctx.filter = 'none';
    fctx.clearRect(0, 0, 128, 128);
    fctx.scale(0.25, 0.25);
    fctx.fillStyle = '#ffffff';
    fctx.filter = 'blur(3.5px)';
    fctx.beginPath();
    const pad = 26;
    const steps = 32;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = pad + t * (512 - pad * 2);
      const y = pad + Math.sin(t * 17 + mark.x) * 7 + Math.cos(t * 29) * 4;
      if (!i) fctx.moveTo(x, y); else fctx.lineTo(x, y);
    }
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = 512 - pad + Math.sin(t * 19 + mark.z) * 7 + Math.cos(t * 31) * 4;
      const y = pad + t * (512 - pad * 2);
      fctx.lineTo(x, y);
    }
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = 512 - pad - t * (512 - pad * 2);
      const y = 512 - pad + Math.sin(t * 15 - mark.x) * 7 + Math.cos(t * 27) * 4;
      fctx.lineTo(x, y);
    }
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = pad + Math.sin(t * 21 - mark.z) * 7 + Math.cos(t * 23) * 4;
      const y = 512 - pad - t * (512 - pad * 2);
      fctx.lineTo(x, y);
    }
    fctx.closePath();
    fctx.fill();
    // Keep the gate threshold strip opaque where the paving meets the street.
    fctx.fillRect(175, 455, 162, 62);
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(feather, 0, 0, 512, 512);
    ctx.globalCompositeOperation = 'source-over';
    const tile = new T.Mesh(new T.PlaneGeometry(halfWidth * 2, front - back), K.toon({
      map: K.pixelTexture(canvas),
      transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -1,
      rim: 0.25, cloudShadow: 0.85,
    }));
    tile.rotation.x = -Math.PI / 2;
    tile.position.set(0, 0.035, (front + back) / 2);
    tile.receiveShadow = true;
    tile.renderOrder = 1;
    if (['github', 'ebb', 'tsukiland'].includes(mark.id)) group.add(tile);
    const paved = new T.Mesh(tile.geometry, K.toon({
      map: K.paintedTexture('limestone'), alphaMap: K.pixelTexture(mask), alphaTest: .49,
      polygonOffset: true, polygonOffsetFactor: -2,
      rim: 0.25, cloudShadow: 0.85,
      color: {lawn:'#f6e7cb', work:'#efdcbd', old:'#e6dcc6'}[mark.zone]}));
    // r149 shares the UV transform between map and alphaMap. Tile only the
    // stone colour so the courtyard mask remains at its surveyed size.
    K.composeShader(paved.material, 'paved-uv', shader => {
      const stone = T.ShaderChunk.map_fragment.replace('texture2D( map, vUv )', 'texture2D( map, vUv * 5.4 )');
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', stone);
    });
    paved.position.copy(tile.position); paved.position.y += .007;
    paved.rotation.copy(tile.rotation); paved.receiveShadow = true;
    paved.renderOrder = 2;
    group.add(paved);
    for (const side of [-1, 1]) {
      const x = side * 3.2, z = front - 0.4;
      const gate = K.G(group, x, 0, z);
      window.TownModels.place(gate, 'YardStandard');
      if (side > 0) {
        // Let the same breeze that crosses the flowers lift the cloth.
        // The top seam, eyelets and brass rail stay on the standard.
        const flag = window.TownModels.cloth(gate, 'YardPennon', mark.accent);
        const {position, normal} = flag.geometry.attributes;
        const hem = [];
        for (let i = 0; i < position.count; i++) {
          if (position.getY(i) < 1.8) hem.push({i, drop:1.86-position.getY(i), z:position.getZ(i),
            ny:normal.getY(i), nz:normal.getZ(i), phase:position.getX(i)*4.3});
        }
        K.anim(t => {
          if (!group.visible) return;
          const gust = .22*Math.sin(.57*mark.x + .28*mark.z - 1.7*t);
          for (const {i, drop, z, ny, nz, phase} of hem) {
            const a = gust + .105*Math.sin(4.9*t - phase + mark.z);
            const c = Math.cos(a), s = Math.sin(a);
            position.setY(i,1.86-drop*c).setZ(i,z+drop*s);
            normal.setY(i,ny*c+nz*s).setZ(i,nz*c-ny*s);
          }
          position.needsUpdate = normal.needsUpdate = true;
        });
      } else {
        K.B(gate, K.cutaway(K.mat('#836c50')), 3.22, 0.8, 0.12, -1.45, 1.63, 0);
        // The approach names the project. The way out names another one to visit.
        const letter = (ink, label, turn = null) => {
          ink.fillStyle = '#33493f'; ink.fillRect(0, 0, 512, 128);
          ink.strokeStyle = '#d6c49d'; ink.lineWidth = 3; ink.strokeRect(5, 5, 502, 118);
          ink.fillStyle = '#fff2d5'; ink.textAlign = 'center'; ink.textBaseline = 'middle';
          ink.font = 'bold 50px Georgia, serif';
          if (turn === null) { ink.fillText(label, 256, 65, 472); return; }
          // An arrow at the end it points to: a quarter turn left, ahead or right.
          ink.fillText(label, 256 - 42 * (turn || 1), 65, 372);
          ink.save();
          ink.translate(256 + 200 * (turn || 1), 64);
          ink.rotate(turn * Math.PI / 2);
          ink.fillStyle = '#f0b957';
          ink.beginPath();
          for (const [x, y] of [[0,-34], [30,2], [11,2], [11,34], [-11,34], [-11,2], [-30,2]]) ink.lineTo(x, y);
          ink.fill();
          ink.restore();
        };
        for (const outward of [1, -1]) {
          const plaque = K.art(512, 128, ink => letter(ink, mark.name), false);
          if (outward < 0) mark.pointOn = (label, turn) => {
            letter(plaque.userData.ctx, label, turn);
            plaque.userData.tex.needsUpdate = true;
          };
          const lettering = K.add(gate, new T.PlaneGeometry(3.12, 0.74), K.cutaway(plaque), -1.45, 1.63, outward * 0.066);
          lettering.rotation.y = outward > 0 ? 0 : Math.PI;
          lettering.castShadow = false;
        }
      }
      block(x, z, 0.19);
    }
    surrounds(group, mark, block);
    window.TsukiStonework.court(group, mark, roll, rocks);
  }
  // The same miniature hangs at the junction, on the shop and in the guide.
  // Two short brass links suspend it from the tail of the wooden arrow.
  function shingle(post, mark) {
    const {T, G, B, R, add, anim, batchScenery, pixelTexture} = window.Kit;
    const frame = G(post, -.83, 1.89, 0);
    const gold = '#e7b660';
    for (const side of [-1,1]) {
      R(frame, gold, .092, .019, side * .37, -.059, 0).rotation.y = Math.PI / 2;
    }
    B(frame, '#623d2b', 1.22,.95,.105, 0,-.59,0);
    B(frame, gold, 1.16,.89,.115, 0,-.59,0);
    batchScenery(frame);
    const face = Kit.cutaway(new T.MeshBasicMaterial({map: pixelTexture(mark.picture)}));
    add(frame, Kit.twoFaced(1.06,.795,.06), face, 0,-.59,0).castShadow = false;
    anim(t => {
      const wind = t * 1.83 + mark.x * .16 + mark.z * .1;
      frame.rotation.x = .09 * Math.sin(wind) + .041 * Math.cos(wind * 2.6);
    });
  }
  return { entries, contains, ground, front, back, halfWidth, shingle };
})();
