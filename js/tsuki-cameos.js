// World cameos & background characters for TsukiLand:
// - Edomae sushi lantern cart & tanuki chef near Mill Bridge
// - Stray Commander Brightside Helper robot along Workshop Row
// - Llama Zorco outside Espresso Map (Roaster's Row)
// - Mark's sunlit laundry pile in Ownthread (Buttonwood Yard)
window.TsukiCameos = (() => {
  'use strict';
  const K = window.Kit, T = K.T;
  const { G, B, C, S, N, R, PL, still, add, mat, toon, glow, glass, skin, art, cutaway, solids, batchScenery, lanternHalo } = K;
  const { sin, cos, PI, atan2, hypot } = Math;

  function smooth(a, b, x) {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  }
  function angleDiff(a) {
    return atan2(sin(a), cos(a));
  }

  // ---------- 1. Edomae Sushi Lantern Cart & Tanuki Chef ----------
  function sushiCart(scene, height, x, z, yaw = 0.28) {
    const y0 = height(x, z);
    const root = G(scene, x, y0, z, yaw);
    root.name = 'SushiCart';

    for (const dx of [-0.88, 0, 0.88]) {
      solids.push({ x: x + dx * cos(yaw), z: z - dx * sin(yaw), r: 0.82, tall: true });
    }

    const cedar = '#6d442b', warmWood = '#8c5a3a', hinoki = '#f2deb6';
    const cedarShingle = skin('shingle', '#6c4734', '#4a2f21', 2, 1);
    const indigo = '#233f5e', cream = '#fff5dc', brass = '#dba24c', ink = '#241d21';
    const salmon = '#f27b53', tuna = '#c43a34', tamago = '#f5c74c', nori = '#21332a';
    const tanukiFur = '#8f613d', maskFur = '#462c1c', apron = '#f9eed6';

    // Timber chock footing seats the wheeled cart cleanly on subtle grade changes.
    B(root, '#8f7960', 2.46, 0.42, 1.38, 0, -0.15, 0);
    // Main wooden yatai cart body.
    B(root, cedar, 2.38, 0.78, 1.24, 0, 0.62, -0.02);
    for (let i = -5; i <= 5; i++) {
      B(root, warmWood, 0.17, 0.64, 0.05, i * 0.21, 0.62, 0.61);
    }
    B(root, cedar, 2.46, 0.08, 0.07, 0, 0.94, 0.62);
    B(root, cedar, 2.46, 0.08, 0.07, 0, 0.30, 0.62);
    // Pull handles sticking off the left side of the cart.
    for (const dz of [-0.34, 0.34]) {
      B(root, warmWood, 0.74, 0.07, 0.07, -1.48, 0.56, dz);
      C(root, brass, 0.045, 0.045, 0.08, -1.84, 0.56, dz, 8).rotation.z = PI / 2;
    }
    // Two spoked wooden cart wheels flanking the chassis.
    for (const s of [-1, 1]) {
      const wheel = G(root, s * 1.26, 0.46, 0.02);
      wheel.rotation.y = PI / 2;
      R(wheel, cedar, 0.44, 0.058, 0, 0, 0);
      R(wheel, ink, 0.47, 0.018, 0, 0, 0);
      C(wheel, brass, 0.09, 0.09, 0.11, 0, 0, 0, 12).rotation.x = PI / 2;
      for (let k = 0; k < 4; k++) {
        const spoke = B(wheel, warmWood, 0.84, 0.045, 0.04, 0, 0, 0);
        spoke.rotation.z = k * PI / 4;
      }
    }

    // Pale hinoki cypress counter extending across the front.
    B(root, hinoki, 2.66, 0.11, 0.78, 0, 1.04, 0.42);
    B(root, '#e1c695', 2.68, 0.035, 0.80, 0, 0.975, 0.42);

    // Glass-front neta (fish) display case on the left side of the counter.
    B(root, hinoki, 1.02, 0.06, 0.44, -0.66, 1.12, 0.38);
    B(root, '#d8eef0', 0.94, 0.04, 0.36, -0.66, 1.15, 0.38);
    // Neat rows of sashimi neta inside the iced case.
    B(root, salmon, 0.22, 0.06, 0.24, -0.96, 1.19, 0.39);
    B(root, '#f8a586', 0.22, 0.014, 0.035, -0.96, 1.225, 0.34);
    B(root, '#f8a586', 0.22, 0.014, 0.035, -0.96, 1.225, 0.44);
    B(root, tuna, 0.22, 0.06, 0.24, -0.68, 1.19, 0.39);
    B(root, tamago, 0.20, 0.065, 0.22, -0.41, 1.19, 0.39);
    B(root, nori, 0.205, 0.07, 0.045, -0.41, 1.192, 0.39);
    // Glass hood over the neta case.
    const glassCase = B(root, glass('#dcf5f4', 0.34), 0.98, 0.24, 0.40, -0.66, 1.27, 0.38);
    glassCase.castShadow = false;
    B(root, hinoki, 1.02, 0.035, 0.42, -0.66, 1.39, 0.38);

    // Soy sauce cruet & bamboo chopstick holder on the far right.
    C(root, '#2b2024', 0.045, 0.065, 0.15, 1.05, 1.17, 0.50, 10);
    C(root, '#c83a2e', 0.048, 0.048, 0.04, 1.05, 1.255, 0.50, 10);
    C(root, '#b7894c', 0.052, 0.046, 0.14, 0.86, 1.16, 0.54, 10);
    for (let i = -1; i <= 1; i++) C(root, '#f0d8a8', 0.008, 0.008, 0.22, 0.86 + i * 0.018, 1.22, 0.54, 5);

    // Four timber canopy posts and pitched cedar-shingle canopy roof.
    for (const sx of [-1.14, 1.14]) {
      for (const sz of [-0.54, 0.52]) {
        B(root, cedar, 0.11, 1.54, 0.11, sx, 1.78, sz);
      }
    }
    B(root, cedar, 2.52, 0.11, 0.12, 0, 2.50, 0.54);
    B(root, cedar, 2.52, 0.11, 0.12, 0, 2.50, -0.54);
    for (const s of [-1, 1]) {
      const slope = B(root, cedarShingle, 2.86, 0.10, 0.98, 0, 2.74, s * 0.44);
      slope.rotation.x = s * 0.34;
      for (let tier = 0; tier < 3; tier++) {
        const along = 0.20 + tier * 0.28;
        const course = B(root, tier % 2 ? '#5c3a28' : '#785038', 2.88, 0.04, 0.24, 0, 2.89 - along * sin(0.34), s * along * cos(0.34));
        course.rotation.x = s * 0.34;
      }
    }
    B(root, '#4a2e1f', 2.94, 0.14, 0.16, 0, 2.91, 0);
    B(root, brass, 2.98, 0.045, 0.18, 0, 2.98, 0);

    // Hand-lettered wooden signboard mounted cleanly on the front roof fascia, clear of the eaves.
    const boardMat = art(384, 112, c => {
      c.fillStyle = '#233b4e'; c.fillRect(0, 0, 384, 112);
      c.strokeStyle = '#e8c47a'; c.lineWidth = 5; c.strokeRect(7, 7, 370, 98);
      c.fillStyle = '#fff3d4'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.font = 'bold 42px Georgia, serif'; c.fillText('EDOMAE SUSHI', 192, 46, 344);
      c.fillStyle = '#f3b771'; c.font = 'bold 21px Georgia, serif'; c.fillText('MILL BRIDGE  ·  YATAI', 192, 83, 336);
    }, true);
    boardMat.emissive.set('#ffcf84').multiplyScalar(0.24);
    B(root, cedar, 1.98, 0.52, 0.08, 0, 2.74, 0.96);
    PL(root, boardMat, 1.90, 0.46, 0, 2.74, 1.01);

    // Swaying indigo noren curtain panels hung high along the front eave so the chef's face stays clearly framed.
    const norenMat = art(128, 128, c => {
      c.fillStyle = '#203c5c'; c.fillRect(0, 0, 128, 128);
      c.strokeStyle = '#f5e7c8'; c.lineWidth = 4;
      c.strokeRect(8, 8, 112, 112);
      // Stylized wave / sushi crest.
      c.beginPath(); c.arc(64, 58, 26, 0, PI * 2); c.stroke();
      c.fillStyle = '#f5e7c8';
      c.beginPath(); c.arc(64, 58, 9, 0, PI * 2); c.fill();
      c.fillRect(24, 98, 80, 6);
    }, true);
    const norenPanels = [];
    for (let i = 0; i < 4; i++) {
      const panel = G(root, -0.84 + i * 0.56, 2.48, 0.68);
      const cloth = PL(panel, norenMat, 0.48, 0.36, 0, -0.18, 0);
      cloth.castShadow = false;
      norenPanels.push(panel);
    }

    // Hanging paper chochin lantern on a curved bracket to the right of the canopy.
    B(root, cedar, 0.48, 0.06, 0.06, 1.36, 2.42, 0.52);
    const lantern = G(root, 1.54, 2.40, 0.52);
    lantern.name = 'SushiLantern';
    C(lantern, ink, 0.015, 0.015, 0.20, 0, -0.10, 0, 6);
    C(lantern, ink, 0.13, 0.15, 0.05, 0, -0.22, 0, 12);
    const lanternBodyMat = new T.MeshBasicMaterial({ color: '#ff9658' });
    const lanternGlobe = S(lantern, lanternBodyMat, 0.22, 0, -0.44, 0, 0.92, 1.26, 0.92);
    lanternGlobe.castShadow = false;
    // Ribbed bands on the paper lantern.
    for (const dy of [-0.34, -0.44, -0.54]) {
      R(lantern, '#a63322', 0.205, 0.01, 0, dy, 0).rotation.x = PI / 2;
    }
    C(lantern, ink, 0.12, 0.10, 0.05, 0, -0.68, 0, 12);
    const halo = lanternHalo(1.55, '#ffba68', x * 0.31 + z * 0.19);
    halo.position.set(0, -0.44, 0);
    lantern.add(halo);

    // Animated wooden geta sushi plate & steaming matcha teacup on the counter.
    const plate = G(root, 0.24, 1.10, 0.44);
    plate.name = 'SushiPlate';
    B(plate, cedar, 0.54, 0.036, 0.28, 0, 0.036, 0);
    for (const dx of [-0.18, 0.18]) B(plate, cedar, 0.055, 0.036, 0.26, dx, 0.018, 0);
    // Two nigiri pieces (salmon & maguro) + ginger.
    S(plate, cream, 0.062, -0.11, 0.082, 0.01, 1.35, 0.72, 0.92);
    S(plate, salmon, 0.068, -0.11, 0.112, 0.01, 1.55, 0.44, 0.96);
    S(plate, cream, 0.062, 0.07, 0.082, 0.01, 1.35, 0.72, 0.92);
    S(plate, tuna, 0.068, 0.07, 0.112, 0.01, 1.55, 0.44, 0.96);
    B(plate, nori, 0.032, 0.078, 0.13, 0.07, 0.095, 0.01);
    S(plate, '#f4a99d', 0.042, 0.20, 0.072, -0.02, 1.1, 0.62, 1.0);
    // Matcha teacup + rising steam puffs.
    C(root, '#366556', 0.065, 0.055, 0.11, 0.68, 1.15, 0.48, 12);
    C(root, '#82b568', 0.056, 0.056, 0.015, 0.68, 1.20, 0.48, 10);
    const steam = [0, 1].map(() => {
      const puff = S(root, glass('#fff8e8', 0.52), 0.048, 0.68, 1.28, 0.48);
      puff.castShadow = false;
      return puff;
    });

    // Warm under-canopy lantern bar illuminating the hinoki counter & tanuki chef.
    const warmBar = B(root, glow('#ffe3a6'), 1.32, 0.045, 0.045, 0, 2.41, 0.24);
    warmBar.castShadow = false;
    const innerHalo = lanternHalo(1.35, '#ffd78c', x * 0.17 + z * 0.23);
    innerHalo.position.set(0, 2.26, 0.24);
    root.add(innerHalo);

    // Tanuki sushi chef behind the counter in indigo happi & white hachimaki headband.
    const chef = G(root, 0.02, 0, -0.30);
    chef.name = 'SushiChef';
    C(chef, indigo, 0.34, 0.42, 0.76, 0, 1.16, 0, 16);
    B(chef, apron, 0.42, 0.56, 0.06, 0, 1.12, 0.36);
    // White happi V-collar lapels.
    for (const s of [-1, 1]) {
      const lapel = B(chef, cream, 0.08, 0.36, 0.08, s * 0.11, 1.38, 0.32);
      lapel.rotation.z = -s * 0.34;
    }
    const chefHead = G(chef, 0, 1.78, 0.02);
    S(chefHead, tanukiFur, 0.36, 0, 0, 0, 1.12, 0.94, 0.96);
    // Tanuki dark eye mask patches, bright eyes, cream muzzle, round ears.
    for (const s of [-1, 1]) {
      S(chefHead, maskFur, 0.135, s * 0.17, 0.01, 0.27, 1.22, 0.88, 0.52);
      S(chefHead, ink, 0.048, s * 0.15, 0.02, 0.345, 0.92, 1.2, 0.65);
      S(chefHead, cream, 0.017, s * 0.15 - 0.01, 0.04, 0.375);
      S(chefHead, '#ef8d6d', 0.056, s * 0.25, -0.06, 0.26, 1.0, 0.55, 0.45);
      S(chefHead, tanukiFur, 0.135, s * 0.32, 0.23, -0.02);
      S(chefHead, maskFur, 0.082, s * 0.325, 0.23, 0.065, 1, 1, 0.5);
    }
    S(chefHead, cream, 0.14, 0, -0.095, 0.32, 1.12, 0.82, 0.62);
    S(chefHead, ink, 0.056, 0, -0.045, 0.405, 1.18, 0.78, 0.7);
    // Twisted white hachimaki chef headband with knotted ribbon tails at the back.
    const band = R(chefHead, cream, 0.355, 0.052, 0, 0.16, 0);
    band.rotation.x = PI / 2 - 0.12;
    for (const s of [-1, 1]) {
      const tie = B(chefHead, cream, 0.065, 0.24, 0.03, s * 0.09, 0.10, -0.37);
      tie.rotation.z = s * 0.38;
      tie.rotation.x = 0.24;
    }
    // Articulated paws shaping nigiri and greeting Tsuki.
    const pawL = G(chef, -0.34, 1.32, 0.24);
    const pawR = G(chef, 0.34, 1.32, 0.24);
    for (const [s, paw] of [[-1, pawL], [1, pawR]]) {
      C(paw, indigo, 0.11, 0.13, 0.28, 0, -0.06, 0.12, 10).rotation.x = PI / 2;
      S(paw, maskFur, 0.105, -s * 0.02, -0.08, 0.28, 1.0, 0.88, 1.1);
    }

    batchScenery(root);

    const worldPos = { x, z };
    let cheerUntil = -1;
    let lastTime = 0;
    let approachBlend = 0;
    let greeted = false;
    const lanternDay = new T.Color('#f58c4c');
    const lanternDusk = new T.Color('#ffd078');

    function update(time, dt, player, dusk, reducedMotion) {
      lastTime = time;
      const dx = player.x - x, dz = player.z - z;
      const dist = hypot(dx, dz);
      const near = dist < 4.4;
      const cheering = time < cheerUntil;
      const t = reducedMotion ? 0 : time;

      // Brighten the paper lantern as Golden Hour / Lantern Dusk settles in.
      const dMix = Math.max(0, Math.min(1, dusk || 0));
      lanternBodyMat.color.copy(lanternDay).lerp(lanternDusk, dMix);

      approachBlend += ((near ? 1 : 0) - approachBlend) * (reducedMotion ? 1 : 1 - Math.exp(-6 * dt));
      if (!near && dist > 6.2) greeted = false;

      // Sway noren curtains and lantern in the brookside breeze.
      for (let i = 0; i < norenPanels.length; i++) {
        norenPanels[i].rotation.x = reducedMotion ? 0 : 0.07 + 0.08 * sin(t * 1.9 + i * 0.65);
      }
      lantern.rotation.z = reducedMotion ? 0 : 0.05 * sin(t * 1.4) + (cheering ? 0.18 * sin(t * 10) : 0);
      lantern.rotation.x = reducedMotion ? 0 : 0.03 * cos(t * 1.1);

      // Steaming tea puffs.
      for (let i = 0; i < steam.length; i++) {
        const k = (t * 0.45 + i * 0.5) % 1;
        steam[i].visible = !reducedMotion;
        steam[i].position.set(0.68 + sin(k * 6 + i) * 0.035, 1.24 + k * 0.44, 0.48);
        steam[i].scale.setScalar(0.55 + k * 0.85);
        steam[i].material.opacity = (1 - k) * 0.48;
      }

      // Tanuki chef head tracking, welcoming bow, and nigiri-shaping rhythm.
      let lookYaw = 0;
      if (near) {
        const localBearing = angleDiff(atan2(dx, dz) - yaw);
        lookYaw = Math.max(-0.65, Math.min(0.65, localBearing));
      }
      chefHead.rotation.y += (lookYaw - chefHead.rotation.y) * (reducedMotion ? 1 : 1 - Math.exp(-7 * dt));
      const cheerWave = cheering ? sin(t * 11) : 0;
      chefHead.rotation.x = 0.16 * approachBlend * (cheering ? 0.4 : 1) + (reducedMotion ? 0 : 0.04 * sin(t * 2.4));
      chefHead.position.y = 1.78 + (cheering && !reducedMotion ? 0.06 * Math.abs(cheerWave) : 0);

      if (cheering) {
        pawL.rotation.set(-0.95 + 0.25 * cheerWave, 0, -0.25);
        pawR.rotation.set(-0.95 - 0.25 * cheerWave, 0, 0.25);
      } else {
        const pat = reducedMotion ? 0 : sin(t * 5.2);
        pawL.rotation.set(0.18 + 0.16 * pat, 0.22, 0.18);
        pawR.rotation.set(0.18 - 0.16 * pat, -0.22, -0.18);
      }

      // Slide the salmon nigiri plate warmly toward Tsuki when she approaches or barks.
      const offer = Math.max(approachBlend, cheering ? 1 : 0);
      plate.position.z = 0.44 + 0.16 * offer;
      plate.position.y = 1.10 + (cheering && !reducedMotion ? 0.05 * Math.abs(sin(t * 9)) : 0);

      if (near && !greeted) {
        return {
          thought: 'Smells like fresh salmon!!',
          key: 'cameo-sushi',
          cooldown: 16,
          onlyIfIdle: true,
          ack() { greeted = true; },
        };
      }
      return null;
    }

    function onBark(time, player) {
      if (hypot(player.x - x, player.z - z) > 5.8) return null;
      cheerUntil = time + 2.8;
      greeted = true;
      return {
        thought: 'Salmon roll, hold the wasabi!',
        sound: 'sushi',
        announcement: 'Edomae sushi cart: Salmon roll, hold the wasabi!',
      };
    }

    return {
      id: 'sushi-cart',
      root,
      worldPos,
      update,
      onBark,
      get state() { return { cheering: lastTime < cheerUntil, approachBlend }; },
    };
  }

  // ---------- 2. Stray Commander Brightside Helper Robot ----------
  function commanderHelper(scene, height, homeX, homeZ) {
    // Track the helper's live position in solids so collision matches the visible robot.
    const solid = { x: homeX, z: homeZ, r: 0.46 };
    solids.push(solid);

    const mint = '#7de2be', mintRim = '#4cb896', rubber = '#293038', visorDark = '#18202a';
    const cyanGlow = '#68f4ff', trayDark = '#2d3743', brass = '#e0a94c', scrap = '#f2c866';

    const root = G(scene, homeX, height(homeX, homeZ), homeZ, -0.8);
    root.name = 'CommanderHelper';
    root.scale.setScalar(1.22);

    // Single soft-rubber wheel with mint hub & flanking wheel forks.
    const wheel = G(root, 0, 0.21, 0);
    wheel.name = 'HelperWheel';
    const tire = C(wheel, rubber, 0.21, 0.21, 0.15, 0, 0, 0, 18);
    tire.rotation.z = PI / 2;
    const hub = C(wheel, mint, 0.105, 0.105, 0.17, 0, 0, 0, 14);
    hub.rotation.z = PI / 2;
    const axle = C(wheel, brass, 0.04, 0.04, 0.23, 0, 0, 0, 10);
    axle.rotation.z = PI / 2;
    for (let k = 0; k < 4; k++) {
      const tread = B(wheel, '#3e4754', 0.16, 0.03, 0.43, 0, 0, 0);
      tread.rotation.x = k * PI / 4;
    }

    // Upper chassis body pivot so the robot leans forward while zipping and bounces happily.
    const body = G(root, 0, 0.62, 0);
    for (const s of [-1, 1]) {
      B(body, mintRim, 0.045, 0.34, 0.08, s * 0.115, -0.24, 0);
      S(body, brass, 0.038, s * 0.125, -0.41, 0);
    }
    S(body, mint, 0.34, 0, 0, 0, 1.02, 0.98, 1.02);
    const seam = R(body, mintRim, 0.342, 0.018, 0, -0.02, 0);
    seam.rotation.x = PI / 2;

    // Angled dark face visor with glowing cyan LED eyes.
    const visor = G(body, 0, 0.03, 0.24);
    visor.name = 'HelperVisor';
    visor.rotation.x = -0.14;
    S(visor, visorDark, 0.22, 0, 0, 0, 1.05, 0.66, 0.48);
    const eyeMat = glow(cyanGlow);
    const eyeL = S(visor, eyeMat, 0.042, -0.082, 0.015, 0.095, 1.15, 1.0, 0.5);
    const eyeR = S(visor, eyeMat, 0.042, 0.082, 0.015, 0.095, 1.15, 1.0, 0.5);
    eyeL.castShadow = eyeR.castShadow = false;

    // Tiny wind-up brass key on the helper's back.
    const windKey = G(body, 0, 0.02, -0.34);
    C(windKey, brass, 0.025, 0.025, 0.14, 0, 0, -0.06, 8).rotation.x = PI / 2;
    for (const s of [-1, 1]) {
      R(windKey, brass, 0.068, 0.022, s * 0.068, 0, -0.12);
    }

    // Tilted dark cargo tray on the crown carrying a golden scrap nugget (and fetched pinecone!).
    const tray = G(body, 0, 0.33, -0.02);
    tray.name = 'HelperTray';
    tray.rotation.x = -0.16;
    B(tray, trayDark, 0.44, 0.045, 0.36, 0, 0, 0);
    for (const s of [-1, 1]) {
      B(tray, mintRim, 0.46, 0.07, 0.035, 0, 0.04, s * 0.17);
      B(tray, mintRim, 0.035, 0.07, 0.36, s * 0.215, 0.04, 0);
    }
    const scrapChunk = B(tray, scrap, 0.12, 0.10, 0.11, -0.09, 0.075, -0.03);
    scrapChunk.rotation.set(0.18, 0.4, 0.12);

    // Hinged right salute/fetch arm.
    const arm = G(body, 0.33, 0.04, 0.04);
    S(arm, mintRim, 0.062, 0, 0, 0);
    C(arm, mint, 0.042, 0.036, 0.26, 0.05, -0.13, 0.04, 8);
    S(arm, trayDark, 0.058, 0.06, -0.27, 0.06, 1.1, 0.85, 1.2);

    batchScenery(root);

    // Nearby golden pinecone on the grass ready to be fetched on command.
    const pineHomeX = homeX - 1.9, pineHomeZ = homeZ - 1.2;
    const pinecone = G(scene, pineHomeX, height(pineHomeX, pineHomeZ) + 0.09, pineHomeZ, 0.5);
    pinecone.name = 'HelperPinecone';
    S(pinecone, '#7d4926', 0.11, 0, 0, 0, 0.88, 1.28, 0.88);
    for (let k = 0; k < 3; k++) {
      R(pinecone, '#b87638', 0.088 - k * 0.015, 0.022, 0, -0.05 + k * 0.055, 0).rotation.x = PI / 2;
    }
    S(pinecone, '#d99c4e', 0.048, 0, 0.13, 0);
    batchScenery(pinecone);

    let mode = 'patrol';
    let modeT = 0;
    let patrolPhase = 0;
    let curX = homeX, curZ = homeZ, curYaw = -0.8;
    let startX = homeX, startZ = homeZ;
    let targetX = homeX, targetZ = homeZ;
    let wheelAngle = 0;
    let greeted = false;
    let fetchedCount = 0;
    let countedThisFetch = false;
    const worldTray = new T.Vector3();

    function placePineconeInTray() {
      worldTray.set(0.08, 0.11, 0.02);
      tray.updateWorldMatrix(true, false);
      worldTray.applyMatrix4(tray.matrixWorld);
      pinecone.position.copy(worldTray);
      pinecone.rotation.set(0.25, curYaw + 0.6, 0.15);
    }

    function update(time, dt, player, dusk, reducedMotion) {
      const dxPlayer = player.x - curX, dzPlayer = player.z - curZ;
      const distPlayer = hypot(dxPlayer, dzPlayer);
      let speed = 0;
      let wantYaw = curYaw;
      let salute = 0;
      let lean = 0;
      let bounce = 0;
      let alertEyes = false;
      let carrying = false;

      if (mode === 'patrol') {
        const near = distPlayer < 4.4;
        if (!near && distPlayer > 6.4) greeted = false;
        if (near) {
          wantYaw = atan2(dxPlayer, dzPlayer);
          salute = 0.45 + (reducedMotion ? 0 : 0.25 * sin(time * 7));
          bounce = reducedMotion ? 0 : 0.04 * Math.abs(sin(time * 6));
          alertEyes = true;
        } else if (!reducedMotion) {
          // Advance patrol phase only while actively patrolling and cap travel speed
          // so leaving a greeting or celebration never snaps across the meadow.
          patrolPhase += dt * 0.52;
          const goalX = homeX + 1.05 * cos(patrolPhase);
          const goalZ = homeZ + 0.65 * sin(patrolPhase * 2) * 0.5;
          const vx = goalX - curX, vz = goalZ - curZ;
          const distGoal = hypot(vx, vz);
          if (distGoal > 0.0005) {
            const maxStep = Math.max(0.001, 1.35 * Math.max(dt, 0.016));
            const move = Math.min(distGoal, maxStep);
            curX += (vx / distGoal) * move;
            curZ += (vz / distGoal) * move;
            speed = move / Math.max(dt, 0.016);
            wantYaw = atan2(vx, vz);
            lean = 0.09;
          }
        }
        pinecone.position.set(pineHomeX, height(pineHomeX, pineHomeZ) + 0.09, pineHomeZ);
        pinecone.rotation.set(0.35, 0.5, 0.2);
      } else {
        modeT += dt;
        alertEyes = true;
        if (reducedMotion) {
          carrying = true;
          if (!countedThisFetch) {
            fetchedCount++;
            countedThisFetch = true;
          }
          salute = 1;
          wantYaw = atan2(dxPlayer, dzPlayer);
          if (modeT > 3.0) { mode = 'patrol'; modeT = 0; }
        } else if (mode === 'salute') {
          salute = smooth(0, 0.2, modeT);
          wantYaw = atan2(dxPlayer, dzPlayer);
          bounce = 0.07 * sin(PI * Math.min(1, modeT / 0.5));
          if (modeT >= 0.55) {
            mode = 'fetch'; modeT = 0;
            startX = curX; startZ = curZ;
          }
        } else if (mode === 'fetch') {
          const k = smooth(0, 1.35, modeT);
          const prevX = curX, prevZ = curZ;
          curX = startX + (pineHomeX - startX) * k;
          curZ = startZ + (pineHomeZ - startZ) * k;
          const dx = curX - prevX, dz = curZ - prevZ;
          speed = hypot(dx, dz) / Math.max(dt, 0.016);
          wantYaw = atan2(pineHomeX - startX, pineHomeZ - startZ);
          lean = 0.22 * sin(PI * k);
          if (modeT >= 1.45) {
            mode = 'return'; modeT = 0;
            startX = curX; startZ = curZ;
            // Roll proudly back toward home, stopping cleanly short of Tsuki if she stands on home.
            const hdX = homeX - player.x, hdZ = homeZ - player.z;
            const homeToPlayer = hypot(hdX, hdZ);
            if (homeToPlayer < 1.15) {
              const fromPlayerX = startX - player.x, fromPlayerZ = startZ - player.z;
              const fpLen = hypot(fromPlayerX, fromPlayerZ) || 1;
              targetX = player.x + (fromPlayerX / fpLen) * 1.15;
              targetZ = player.z + (fromPlayerZ / fpLen) * 1.15;
            } else {
              targetX = homeX; targetZ = homeZ;
            }
            if (!countedThisFetch) {
              fetchedCount++;
              countedThisFetch = true;
            }
          }
        } else if (mode === 'return') {
          carrying = true;
          const k = smooth(0, 1.35, modeT);
          const prevX = curX, prevZ = curZ;
          curX = startX + (targetX - startX) * k;
          curZ = startZ + (targetZ - startZ) * k;
          const dx = curX - prevX, dz = curZ - prevZ;
          speed = hypot(dx, dz) / Math.max(dt, 0.016);
          wantYaw = atan2(targetX - startX, targetZ - startZ);
          lean = 0.16 * sin(PI * k);
          if (modeT >= 1.45) {
            mode = 'celebrate'; modeT = 0;
          }
        } else if (mode === 'celebrate') {
          carrying = modeT < 1.15;
          salute = 0.9;
          bounce = 0.11 * Math.abs(sin(modeT * 9));
          curYaw += dt * 5.2;
          wantYaw = curYaw;
          if (!carrying) {
            const toss = smooth(1.15, 1.75, modeT);
            const px = curX + (pineHomeX - curX) * toss;
            const pz = curZ + (pineHomeZ - curZ) * toss;
            const py = height(px, pz) + 0.09 + 0.72 * sin(PI * toss);
            pinecone.position.set(px, py, pz);
            pinecone.rotation.x = toss * PI * 2;
          }
          if (modeT >= 1.85) {
            mode = 'patrol'; modeT = 0;
          }
        }
      }

      solid.x = curX;
      solid.z = curZ;
      curYaw += angleDiff(wantYaw - curYaw) * (reducedMotion ? 1 : 1 - Math.exp(-9 * dt));
      const y = height(curX, curZ);
      root.position.set(curX, y, curZ);
      root.rotation.y = curYaw;

      if (!reducedMotion) {
        wheelAngle += speed * dt / 0.21;
        wheel.rotation.x = wheelAngle;
        windKey.rotation.z += dt * (mode === 'patrol' ? 2.4 : 9.5);
      }
      body.position.y = 0.62 + bounce + (reducedMotion ? 0 : 0.018 * sin(time * 4.4));
      body.rotation.x = lean;
      // Crisp right-arm salute / wave.
      arm.rotation.z = 0.18 + 2.15 * salute;
      arm.rotation.x = -0.35 * salute;
      // Eyes elongate happily when saluting or noticing Tsuki.
      const eyeScaleY = alertEyes ? 1.45 : 1.0;
      eyeL.scale.y = eyeR.scale.y = eyeScaleY;

      if (carrying) {
        root.updateMatrixWorld(true);
        placePineconeInTray();
      }

      if (mode === 'patrol' && distPlayer < 4.4 && !greeted) {
        return {
          thought: 'Beep boop! A tiny robot!',
          key: 'cameo-helper',
          cooldown: 16,
          onlyIfIdle: true,
          ack() { greeted = true; },
        };
      }
      return null;
    }

    function onBark(time, player) {
      if (hypot(player.x - curX, player.z - curZ) > 6.8) return null;
      if (mode === 'patrol') {
        mode = 'salute';
        modeT = 0;
        countedThisFetch = false;
      }
      greeted = true;
      return {
        thought: 'Squad, go get that pinecone!',
        sound: 'robot',
        announcement: 'Brightside Helper: fetching the pinecone!',
      };
    }

    return {
      id: 'commander-helper',
      root,
      pinecone,
      solid,
      get worldPos() { return { x: curX, z: curZ }; },
      update,
      onBark,
      get state() { return { mode, fetchedCount, x: curX, z: curZ }; },
    };
  }

  // ---------- 3. Llama Zorco (Espresso Map Courtyard) ----------
  function llamaZorco(mark, lx, lz, yaw = -1.76) {
    const g = mark.group;
    const { x, z, nx, nz } = mark;
    const wx = x + nz * lx + nx * lz;
    const wz = z - nx * lx + nz * lz;
    solids.push({ x: wx, z: wz, r: 0.72, tall: true });

    const fleece = '#fff5e0', woolShade = '#efe0c2', caramel = '#d9b789', hoof = '#2e2629';
    const apronGreen = '#24594a', apronTrim = '#347462', brass = '#e2ad4c', wood = '#8c5736';
    const paper = '#fff9ec', ink = '#232024', lensBlue = '#9ce3f2', crimson = '#c83e32';

    const root = G(g, lx, 0, lz, yaw);
    root.name = 'LlamaZorco';
    // Shared body pivot containing legs, hooves, torso and head so Zorco hops cleanly off the paving.
    const body = G(root, 0, 0, 0);

    // Four slender legs with dark hooves.
    for (const [dx, dz] of [[-0.17, 0.25], [0.17, 0.25], [-0.17, -0.25], [0.17, -0.25]]) {
      C(body, fleece, 0.068, 0.056, 0.62, dx, 0.34, dz, 10);
      C(body, hoof, 0.062, 0.068, 0.09, dx, 0.045, dz, 10);
    }

    // Fluffy barrel body + integrated wool fleece + upturned llama tail.
    const torso = G(body, 0, 0.76, 0);
    S(torso, fleece, 0.34, 0, 0, 0, 0.94, 0.88, 1.38);
    for (const [dx, dy, dz, r] of [
      [-0.17, 0.09, -0.10, 0.17], [0.17, 0.08, -0.10, 0.17],
      [-0.14, 0.13, -0.26, 0.15], [0.14, 0.13, -0.26, 0.15],
      [0, 0.18, -0.12, 0.19],
    ]) {
      S(torso, woolShade, r, dx, dy, dz);
    }
    // Upturned fluffy tail.
    const tail = G(torso, 0, 0.14, -0.44);
    S(tail, fleece, 0.12, 0, 0.07, -0.05, 0.85, 1.35, 0.9);

    // Tailored forest-green barista apron draping cleanly across chest and front flank.
    B(torso, apronGreen, 0.56, 0.42, 0.12, 0, -0.05, 0.37);
    B(torso, apronTrim, 0.34, 0.16, 0.04, 0, -0.11, 0.44);
    B(torso, brass, 0.09, 0.065, 0.04, 0, 0.13, 0.43);
    // Green waist tie straps wrapping neatly around the barrel torso.
    for (const s of [-1, 1]) {
      B(torso, apronGreen, 0.055, 0.075, 0.58, s * 0.31, -0.02, 0.08);
    }
    B(torso, apronGreen, 0.58, 0.075, 0.06, 0, -0.02, -0.22);
    // Crisp white barista towel tucked neatly into the courtyard-facing apron strap.
    B(torso, paper, 0.055, 0.24, 0.13, 0.34, -0.12, 0.16).rotation.z = -0.12;

    // Slender cream neck rising into charismatic llama head.
    const neck = G(torso, 0, 0.16, 0.30);
    C(neck, fleece, 0.145, 0.195, 0.68, 0, 0.32, 0.04, 14);
    S(neck, woolShade, 0.18, 0, 0.10, 0.05, 1.08, 0.85, 1.05);
    // Apron neck strap looping cleanly behind the wool collar.
    R(neck, apronGreen, 0.175, 0.025, 0, 0.22, 0.03).rotation.x = PI / 2 + 0.18;

    const head = G(neck, 0, 0.68, 0.08);
    S(head, fleece, 0.21, 0, 0.02, 0, 0.92, 0.96, 1.12);
    // Forehead wool puff.
    S(head, fleece, 0.13, 0, 0.17, 0.05, 1.15, 0.72, 0.95);
    // Soft caramel llama muzzle + nose + cheerful smile.
    S(head, caramel, 0.125, 0, -0.04, 0.22, 0.88, 0.76, 1.25);
    S(head, ink, 0.042, 0, -0.01, 0.365, 1.2, 0.75, 0.7);
    for (const s of [-1, 1]) {
      S(head, ink, 0.038, s * 0.135, 0.055, 0.145);
      S(head, paper, 0.014, s * 0.135 - 0.008, 0.068, 0.175);
      S(head, '#ee967b', 0.042, s * 0.16, -0.03, 0.14, 0.9, 0.55, 0.45);
    }
    // Signature tall curved banana-shaped llama ears!
    const earL = G(head, -0.12, 0.18, -0.03);
    const earR = G(head, 0.12, 0.18, -0.03);
    for (const [s, ear] of [[-1, earL], [1, earR]]) {
      S(ear, fleece, 0.068, s * 0.02, 0.16, 0, 0.78, 2.55, 0.56).rotation.z = -s * 0.18;
      S(ear, '#f3ccb2', 0.042, s * 0.02, 0.15, 0.028, 0.72, 2.1, 0.35).rotation.z = -s * 0.18;
    }

    // Hinged brass opera glasses lifted smoothly to Zorco's eyes!
    const glasses = G(neck, 0, 0.73, 0.28);
    glasses.name = 'ZorcoGlasses';
    for (const s of [-1, 1]) {
      C(glasses, brass, 0.054, 0.044, 0.16, s * 0.078, 0, 0.06, 12).rotation.x = PI / 2;
      R(glasses, paper, 0.054, 0.012, s * 0.078, 0, 0.13);
      const lens = C(glasses, lensBlue, 0.042, 0.042, 0.014, s * 0.078, 0, 0.14, 12);
      lens.rotation.x = PI / 2;
    }
    B(glasses, brass, 0.12, 0.024, 0.03, 0, 0, 0.05);
    // Slim brass lorgnette handle held on the right side.
    C(glasses, brass, 0.014, 0.016, 0.30, -0.115, -0.14, 0.03, 8);

    // Manhattan café scouting clipboard on the courtyard-facing (+x) flank with a popping gold star!
    const clipboard = G(torso, 0.42, 0.18, 0.34);
    clipboard.name = 'ZorcoClipboard';
    B(clipboard, wood, 0.34, 0.44, 0.03, 0, 0, 0);
    B(clipboard, brass, 0.14, 0.055, 0.05, 0, 0.20, 0.02);
    const sheetMat = art(128, 160, c => {
      c.fillStyle = '#fff9ec'; c.fillRect(0, 0, 128, 160);
      c.fillStyle = '#24594a'; c.fillRect(0, 0, 128, 30);
      c.fillStyle = '#fff5dc'; c.font = 'bold 17px Georgia, serif';
      c.textAlign = 'center'; c.fillText('ZORCO NOTES', 64, 21);
      c.strokeStyle = '#c83e32'; c.lineWidth = 4;
      for (let i = 0; i < 3; i++) {
        const y = 52 + i * 32;
        c.strokeRect(14, y - 8, 16, 16);
        c.beginPath(); c.moveTo(16, y); c.lineTo(22, y + 6); c.lineTo(34, y - 9); c.stroke();
        c.fillStyle = '#4e4842';
        c.fillRect(42, y - 4, 70, 5);
        c.fillRect(42, y + 5, 52, 4);
      }
    }, true);
    PL(clipboard, sheetMat, 0.29, 0.37, 0, -0.02, 0.022);
    const starBadge = G(clipboard, 0.14, 0.18, 0.06);
    starBadge.name = 'ZorcoStar';
    S(starBadge, glow('#ffd85c'), 0.085, 0, 0, 0);
    for (let p = 0; p < 5; p++) {
      const a = p * PI * 2 / 5;
      N(starBadge, glow('#ffe685'), 0.036, 0.11, cos(a) * 0.08, sin(a) * 0.08, 0, 5).rotation.z = a - PI / 2;
    }
    starBadge.visible = false;

    batchScenery(root);

    let cheerUntil = -1;
    let lastTime = 0;
    let greeted = false;
    let approachBlend = 0;

    function update(time, dt, player, dusk, reducedMotion) {
      lastTime = time;
      const dx = player.x - wx, dz = player.z - wz;
      const dist = hypot(dx, dz);
      const near = dist < 3.1;
      const cheering = time < cheerUntil;
      const t = reducedMotion ? 0 : time;

      approachBlend += ((near ? 1 : 0) - approachBlend) * (reducedMotion ? 1 : 1 - Math.exp(-6 * dt));
      if (!near && dist > 4.8) greeted = false;

      // Idle cycle: alternate peering through brass opera glasses at the espresso bar
      // and checking off Manhattan café notes on the clipboard.
      const inspectCycle = reducedMotion ? 1 : 0.5 + 0.5 * sin(t * 0.72);
      const peer = (1 - approachBlend) * smooth(0.28, 0.72, inspectCycle);

      // Turn head warmly toward Tsuki when she walks right up to Zorco.
      let headYaw = reducedMotion ? 0 : 0.14 * sin(t * 0.55) * (1 - peer * 0.6);
      if (near) {
        const markYaw = atan2(nx, nz);
        const worldBearing = atan2(dx, dz);
        const localBearing = angleDiff(worldBearing - markYaw - yaw);
        headYaw = Math.max(-0.85, Math.min(0.85, localBearing));
      }
      head.rotation.y += (headYaw - head.rotation.y) * (reducedMotion ? 1 : 1 - Math.exp(-7 * dt));
      head.rotation.x = -0.06 * peer + 0.16 * (1 - peer) * (1 - approachBlend) + (cheering && !reducedMotion ? -0.14 * Math.abs(sin(t * 10)) : 0);

      // Lift opera glasses cleanly in front of the eyes during inspection, lower neatly to chest when greeting Tsuki.
      glasses.position.set(-0.22 * (1 - peer), 0.34 + 0.39 * peer, 0.22 + 0.07 * peer);
      glasses.rotation.set(0.55 * (1 - peer), 0.30 * (1 - peer), 0.35 * (1 - peer));

      // Clipboard raises proudly on the courtyard-facing flank with checklist & gold star facing visitors.
      const clipLift = cheering ? 1 : (1 - peer) * 0.65;
      clipboard.position.set(0.42, 0.16 + 0.24 * clipLift, 0.30 + 0.08 * clipLift);
      clipboard.rotation.set(-0.22 + 0.18 * clipLift, 1.18, -0.06 * sin(t * 1.8));

      starBadge.visible = cheering;
      if (cheering) {
        starBadge.rotation.z = reducedMotion ? 0 : t * 4.5;
        starBadge.scale.setScalar(reducedMotion ? 1.15 : 1.0 + 0.24 * sin(t * 11));
      }

      // Whole-body joyful hop on shot pull / bark + lively banana-ear swivels.
      body.position.y = cheering && !reducedMotion ? 0.14 * Math.abs(sin(t * 9.5)) : 0;
      earL.rotation.x = 0.08 * sin(t * 2.2) + (cheering ? 0.22 : 0.10 * approachBlend);
      earR.rotation.x = 0.08 * sin(t * 2.2 + 1.1) + (cheering ? 0.22 : 0.10 * approachBlend);
      tail.rotation.z = reducedMotion ? 0 : 0.20 * sin(t * (cheering ? 12 : 2.6));

      if (near && !greeted) {
        return {
          thought: 'A llama rating the espresso?!',
          key: 'cameo-zorco',
          cooldown: 16,
          onlyIfIdle: true,
          ack() { greeted = true; },
        };
      }
      return null;
    }

    function onShotPulled(time) {
      cheerUntil = time + 3.2;
    }

    function onBark(time, player, handledByExhibit) {
      if (hypot(player.x - wx, player.z - wz) > 4.2) return null;
      cheerUntil = time + 3.2;
      greeted = true;
      if (handledByExhibit) return null;
      return {
        thought: 'Five stars for that espresso!',
        sound: 'llama',
        announcement: 'Llama Zorco: five stars for that espresso!',
      };
    }

    return {
      id: 'llama-zorco',
      root,
      worldPos: { x: wx, z: wz },
      update,
      onShotPulled,
      onBark,
      get state() { return { cheering: lastTime < cheerUntil, starVisible: starBadge.visible }; },
    };
  }

  // ---------- 4. Mark's Sunlit Laundry Pile (Ownthread Courtyard) ----------
  function laundryNest(mark, lx, lz, yaw = 0.62) {
    const g = mark.group;
    const { x, z, nx, nz } = mark;
    const root = G(g, lx, 0, lz, yaw);
    root.name = 'LaundryNest';

    // Put a small solid only on the tipped wicker basket at the back so Tsuki can
    // walk directly onto the warm spilled clothes pile and curl up for a nap!
    const basketLocalX = -0.58, basketLocalZ = -0.42;
    const bx = lx + cos(yaw) * basketLocalX + sin(yaw) * basketLocalZ;
    const bz = lz - sin(yaw) * basketLocalX + cos(yaw) * basketLocalZ;
    solids.push({ x: x + nz * bx + nx * bz, z: z - nx * bx + nz * bz, r: 0.42, tall: false });

    const napLocalX = 0.24, napLocalZ = 0.24;
    const napX = lx + cos(yaw) * napLocalX + sin(yaw) * napLocalZ;
    const napZ = lz - sin(yaw) * napLocalX + cos(yaw) * napLocalZ;
    const napWorldX = x + nz * napX + nx * napZ;
    const napWorldZ = z - nx * napX + nz * napZ;

    const wicker = '#c59254', wickerDark = '#946534', slate = '#4f738a', oatmeal = '#f0e3cc';
    const coralTee = '#c9684e', sage = '#709377', cream = '#fff6e0', stripeRed = '#c64b3b';

    // Tipped woven wicker laundry basket spilling warm clothes out into the sun.
    const basket = G(root, basketLocalX, 0.28, basketLocalZ);
    basket.name = 'LaundryBasket';
    basket.rotation.set(0.28, 0.68, -1.28);
    C(basket, wicker, 0.30, 0.25, 0.56, 0, 0, 0, 14);
    for (const dy of [-0.18, 0, 0.18]) {
      R(basket, wickerDark, 0.275 + dy * 0.08, 0.022, 0, dy, 0).rotation.x = PI / 2;
    }
    R(basket, wickerDark, 0.305, 0.036, 0, 0.28, 0).rotation.x = PI / 2;
    // Clothes peeking right out of the open basket rim.
    S(basket, oatmeal, 0.22, 0.02, 0.25, 0.05, 1.15, 0.68, 1.0);
    S(basket, slate, 0.17, -0.07, 0.28, -0.06, 1.0, 0.62, 0.9);

    // Low, soft sunlit mound of spilled clothes with a cozy dip in the middle for Tsuki.
    const pile = G(root, napLocalX, 0, napLocalZ);
    // Base oatmeal hoodie blanket spreading across the warm paving.
    S(pile, oatmeal, 0.66, 0, 0.035, 0, 1.24, 0.14, 1.12);
    // Cushioned outer rim folds: slate sweater, terracotta scarf, sage tee.
    S(pile, slate, 0.42, -0.34, 0.095, -0.18, 1.18, 0.34, 0.92).rotation.y = 0.4;
    S(pile, '#3d5d73', 0.22, -0.52, 0.085, 0.04, 1.35, 0.28, 0.72).rotation.y = -0.3;
    S(pile, coralTee, 0.36, 0.36, 0.09, -0.14, 1.12, 0.32, 0.88).rotation.y = -0.5;
    S(pile, sage, 0.34, -0.12, 0.085, 0.38, 1.25, 0.28, 0.82).rotation.y = 0.25;
    S(pile, oatmeal, 0.32, 0.28, 0.08, 0.30, 1.08, 0.26, 0.85).rotation.y = -0.45;
    // Cheeky stray striped sock dangling off the sunny front edge.
    const sock = G(pile, 0.56, 0.04, 0.32, 0.45);
    C(sock, cream, 0.045, 0.045, 0.22, 0, 0.02, 0, 8).rotation.z = PI / 2;
    S(sock, stripeRed, 0.052, 0.11, 0.02, 0.02, 1.2, 0.75, 0.95);
    B(sock, stripeRed, 0.03, 0.055, 0.09, -0.05, 0.02, 0);

    batchScenery(root);

    // Subtle golden sunbeam pool sitting cleanly above the courtyard paving (y = 0.042) while Tsuki naps.
    const warmRingMat = new T.MeshBasicMaterial({
      color: '#ffe49e', transparent: true, opacity: 0, depthWrite: false,
    });
    const warmRing = add(root, new T.RingGeometry(0.68, 0.94, 24), warmRingMat, napLocalX, 0.052, napLocalZ);
    warmRing.rotation.x = -PI / 2;
    warmRing.castShadow = false;
    warmRing.renderOrder = 3;

    let napBlend = 0;
    let napThoughtShown = false;

    function contains(px, pz) {
      return hypot(px - napWorldX, pz - napWorldZ) < 1.15;
    }

    function update(time, dt, player, isNapping, reducedMotion) {
      const target = isNapping ? 1 : 0;
      napBlend += (target - napBlend) * (reducedMotion ? 1 : 1 - Math.exp(-4.5 * dt));
      warmRingMat.opacity = napBlend * (reducedMotion ? 0.24 : 0.20 + 0.08 * sin(time * 2.2));
      if (!isNapping && !contains(player.x, player.z)) napThoughtShown = false;
      if (isNapping && napBlend > 0.45 && !napThoughtShown) {
        return {
          thought: 'Warm laundry… best bed in town!',
          key: 'cameo-laundry',
          cooldown: 14,
          onlyIfIdle: true,
          ack() { napThoughtShown = true; },
        };
      }
      return null;
    }

    return {
      id: 'laundry-nest',
      root,
      worldPos: { x: napWorldX, z: napWorldZ },
      contains,
      update,
      get state() { return { napBlend }; },
    };
  }

  return { sushiCart, commanderHelper, llamaZorco, laundryNest };
})();
