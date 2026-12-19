// Tsuki's Blender actions use an in-place skeleton. The controller owns world motion.
window.loadTsukiActor = async function (kit, reducedMotion) {
  const T = window.THREE;
  let gltf;
  try {
    gltf = await window.TownModels.loadGLB('tsuki');
  } catch (err) {
    console.warn('Using the lightweight Tsuki model because the rig could not load.', err);
    return null;
  }

  const hero = gltf.scene;
  const mixer = new T.AnimationMixer(hero);
  const actions = new Map(gltf.animations.map(clip => [clip.name.toLowerCase(), mixer.clipAction(clip)]));
  const cycles = new Set(['idle', 'walk', 'trot', 'run']);
  for (const [name, action] of actions) {
    if (!cycles.has(name)) {
      action.setLoop(T.LoopOnce, 1);
      action.clampWhenFinished = true;
    }
  }
  // The town uses r149's legacy colour pipeline. glTF material and vertex factors
  // are linear, so translate them once before sharing the town's cel-light ramp.
  const materials = new Map();
  const colors = new Set();
  const srgbTmp = new T.Color();
  const SRGB8 = Uint8Array.from({length: 256}, (_, i) =>
    Math.round(srgbTmp.setRGB(i / 255, 0, 0).convertLinearToSRGB().r * 255));
  const eyes = new T.Vector2(), fixation = new T.Vector2();
  // The short coat needs softer transitions than the four-value masonry ramp.
  // Broad light bands preserve the muzzle wrinkles as the head turns.
  const furBands = [48, 59, 76, 89, 92, 106, 137, 155, 158, 170, 194, 213, 216, 228, 240, 249];
  const furRamp = new T.DataTexture(new Uint8Array(furBands.flatMap(v => [v, v, v, 255])),
    furBands.length, 1, T.RGBAFormat);
  furRamp.minFilter = furRamp.magFilter = T.LinearFilter;
  furRamp.needsUpdate = true;
  function gameMaterial(source) {
    if (materials.has(source)) return materials.get(source);
    const color = source.color.clone().convertLinearToSRGB();
    const map = source.map;
    if (map) { map.encoding = T.LinearEncoding; map.needsUpdate = true; }
    const options = {color, map, side: source.side, vertexColors: source.vertexColors,
      transparent: source.transparent, opacity: source.opacity, alphaTest: source.alphaTest,
      depthWrite: source.depthWrite};
    const polished = /iris|cornea|pupil|nose|tsukieye|eye.glass|gold|brass/i.test(source.name);
    const material = polished ? new T.MeshPhongMaterial({...options, shininess: 64, specular: '#403c37'})
      : kit.toon(options);
    if (/short coat|portrait coat/i.test(source.name)) {
      material.gradientMap = furRamp;
      // Cool skylight at grazing angles separates dark fur from cast
      // shadows. Preserve the vertex-painted brindle in the reflected light.
      material.onBeforeCompile = shader => {
        shader.fragmentShader = shader.fragmentShader.replace('#include <output_fragment>', `
          float rim = 1. - min(1.,abs(dot(normal,normalize(vViewPosition))));
          float sky = smoothstep(-.4,.75,(vec4(normal,0.) * viewMatrix).y);
          outgoingLight += (diffuseColor.rgb * .28 + vec3(.09,.12,.16)) * sky * (.16 + rim*rim);
          #include <output_fragment>
        `);
      };
    }
    if (source.name === 'TsukiEye') {
      material.color.setRGB(1.04, 1, 1);
      material.shininess = 92;
      material.specular.setHex(0x221f1e);
      // The amber iris is painted into the cornea. Slide its centre
      // along the tangent plane and leave the outer lid ring attached.
      material.onBeforeCompile = shader => {
        shader.uniforms.glance = {value:eyes};
        shader.vertexShader = 'uniform vec2 glance; varying vec2 cornea;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
          #include <begin_vertex>
          vec2 eye = (vec2(abs(position.x),position.y)-vec2(.187,.986)) / vec2(.055,.035);
          cornea = vec2(position.x - sign(position.x) * .187, position.y - .986) / .04;
          vec3 shift = vec3(glance,0.);
          transformed += (shift - normal*dot(shift,normal)) * (1.-smoothstep(.35,.93,length(eye)));
        `);
        // A thin shadow under the lid, a reflection of the sky and two
        // small highlights. They move with the iris and blink behind the lid.
        shader.fragmentShader = 'varying vec2 cornea;\n' + shader.fragmentShader.replace('#include <output_fragment>', `
          float lid = smoothstep(.12, .88, cornea.y);
          float iris = 1. - smoothstep(.89, 1.13, length(cornea));
          vec2 glint = cornea - vec2(-.29, .28);
          float fleck = 1. - smoothstep(.125, .235, length(glint));
          float pointLight = 1. - smoothstep(.03, .09, length(cornea - vec2(.29, .07)));
          outgoingLight *= 1. - .48 * lid;
          outgoingLight += iris * (vec3(.09,.15,.22) * smoothstep(-.03,.52,cornea.y)
            + vec3(.10,.055,.025) * smoothstep(.38,.84,-cornea.y));
          outgoingLight += vec3(1.,.99,.91) * (2.4*fleck + .94*pointLight);
          #include <output_fragment>
        `);
      };
    }
    if (/nose leather/i.test(source.name)) { material.shininess = 16; material.specular.setHex(0x211c1c); }
    material.name = source.name;
    materials.set(source, material);
    return material;
  }
  const faces = [], coat = [];
  const bone = name => hero.getObjectByName(name);
  const rig = {
    body: bone('body'), chest: bone('chest'), pelvis: bone('pelvis'), tail: bone('tail'),
    head: bone('head'), neck: bone('neck'), jaw: bone('jaw'),
    earL: bone('earL'), earR: bone('earR'), eartipL: bone('eartipL'), eartipR: bone('eartipR'),
    jowlL: bone('jowlL'), jowlR: bone('jowlR'),
    ears: [bone('earL'), bone('earR')].filter(Boolean),
    scapulaL: bone('scapulaL'), upperarmL: bone('upperarmL'), forearmL: bone('forearmL'), forepawL: bone('forepawL'),
    scapulaR: bone('scapulaR'), upperarmR: bone('upperarmR'), forearmR: bone('forearmR'), forepawR: bone('forepawR'),
    thighL: bone('thighL'), shinL: bone('shinL'), hindfootL: bone('hindfootL'), hindtoesL: bone('hindtoesL'),
    thighR: bone('thighR'), shinR: bone('shinR'), hindfootR: bone('hindfootR'), hindtoesR: bone('hindtoesR'),
  };
  const BARK = .34;
  const spin = new T.Quaternion();
  const smooth = T.MathUtils.smoothstep;
  // A held clip may not write a bone twice. Restore its exact mixer pose
  // before sampling again so additive gestures never accumulate.
  const basePose = [
    rig.body, rig.chest, rig.pelvis, rig.tail,
    rig.head, rig.neck, rig.jaw, rig.earL, rig.earR, rig.eartipL, rig.eartipR, rig.jowlL, rig.jowlR,
    rig.scapulaL, rig.upperarmL, rig.forearmL, rig.forepawL,
    rig.scapulaR, rig.upperarmR, rig.forearmR, rig.forepawR,
    rig.thighL, rig.shinL, rig.hindfootL, rig.hindtoesL,
    rig.thighR, rig.shinR, rig.hindfootR, rig.hindtoesR,
  ].filter(Boolean).map(node => ({node, rotation: new T.Quaternion()}));
  const bodyBasePos = new T.Vector3();
  let layered = false;
  function restorePose() {
    if (layered) {
      for (const {node, rotation} of basePose) node.quaternion.copy(rotation);
      if (rig.body) rig.body.position.copy(bodyBasePos);
    }
    layered = false;
  }
  const gazeAxis = new T.Vector3(), parentRotation = new T.Quaternion();
  const strides = {walk: .76, trot: 1.18, run: 1.75};
  hero.traverse(node => {
    for (const gait of Object.keys(strides)) {
      const value = node.userData[gait + 'Stride'];
      if (Number.isFinite(value) && value > 0) strides[gait] = value;
    }
    if (node.morphTargetDictionary) {
      faces.push(node);
      node.morphTargetInfluences.fill(0);
    }
    if (!node.isMesh) return;
    if (node.isSkinnedMesh && /^(Tsuki$|Cranium|Pinna_[LR]_1)/.test(node.name)) coat.push(node);
    node.receiveShadow = true;
    // The head already shadows eyes, gums, teeth and metal fittings.
    node.castShadow = coat.includes(node) || /muzzle|jowl|jaw|paw/i.test(node.name);
    const attr = node.geometry.attributes.color;
    if (attr && !colors.has(attr)) {
      if (attr.normalized && attr.array instanceof Uint8Array) {
        const a = attr.array;
        for (let i = 0; i < a.length; i++) a[i] = SRGB8[a[i]];
      } else {
        for (let i = 0; i < attr.count; i++) {
          srgbTmp.setRGB(attr.getX(i), attr.getY(i), attr.getZ(i)).convertLinearToSRGB();
          attr.setXYZ(i, srgbTmp.r, srgbTmp.g, srgbTmp.b);
        }
      }
      attr.needsUpdate = true;
      colors.add(attr);
    }
    node.material = Array.isArray(node.material) ? node.material.map(gameMaterial) : gameMaterial(node.material);
  });

  // Grow one tapered lock at each coat vertex. Instance the existing UVs,
  // pigment and joint weights so every root follows the same skin as the rig.
  // Only the tips catch the warm rim light. No transparent layers or sorting.
  function groom(skin) {
    const geo = new T.InstancedBufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute([-1,0,0, 1,0,0, 0,1,0], 3));
    for (const [key, attr] of Object.entries(skin.geometry.attributes)) {
      const instance = attr.isInterleavedBufferAttribute
        ? new T.InterleavedBufferAttribute(new T.InstancedInterleavedBuffer(attr.array, attr.data.stride),
          attr.itemSize, attr.offset, attr.normalized)
        : new T.InstancedBufferAttribute(attr.array, attr.itemSize, attr.normalized);
      geo.setAttribute(key === 'position' ? 'root' : key, instance);
    }
    geo.instanceCount = geo.attributes.root.count;
    const material = skin.material.clone();
    material.name = 'Brindle guard hairs';
    material.side = T.DoubleSide;
    material.gradientMap = furRamp;
    material.onBeforeCompile = shader => {
      shader.vertexShader = 'attribute vec3 root; varying float tip;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
        vec2 noise = fract(sin(vec2(dot(root, vec3(13.4,73.9,19.1)),
          dot(root, vec3(97.2,41.1,57.3)))) * 1954.3);
        // Sweep from the crown down the back and fan away from the muzzle.
        vec3 flow = vec3(root.x * 1.7, -.58, -.85);
        if (root.y > .96) flow.y = .65;
        flow.xy += (noise - .5) * .68;
        vec3 side = normalize(cross(normal, flow) + vec3(.0001));
        vec3 comb = cross(side, normal);
        float len = (.009 + .009 * noise.x) * smoothstep(.025, .16, root.y);
        if (root.y > .97 || root.z > .58) len *= .68;
        vec3 transformed = root + len * (position.x * .15 * side +
          position.y * (.72 * comb + .6 * normal)) - normal * .0005;
        tip = position.y * (.7 + .6 * noise.y);
      `);
      shader.fragmentShader = 'varying float tip;\n' + shader.fragmentShader
        .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal);')
        .replace('#include <output_fragment>', `
          float rim = 1. - min(1.,abs(dot(normal,normalize(vViewPosition))));
          float sky = smoothstep(-.4,.75,(vec4(normal,0.) * viewMatrix).y);
          outgoingLight *= .96 + tip * .17;
          outgoingLight += (diffuseColor.rgb * .25 + vec3(.09,.12,.16)) * sky * .16;
          outgoingLight += (vec3(.35,.23,.12) * tip + sky * vec3(.17,.20,.24)) * rim*rim;
          #include <output_fragment>
        `);
    };
    const fur = new T.SkinnedMesh(geo, material);
    fur.name = skin.name + ' fur';
    fur.bind(skin.skeleton, skin.bindMatrix);
    fur.receiveShadow = true;
    skin.add(fur);
  }
  for (const skin of coat) groom(skin);

  // Match the enamel and crescent above the gate. Attach the setting in
  // rest space, before the chest starts moving with the shoulder blades.
  const chest = bone('chest');
  if (chest) {
    const gold = new T.MeshPhongMaterial({color:'#ffc35c', specular:'#ffe9ad', shininess:28});
    const brooch = new T.Mesh(new T.TorusGeometry(.052,.009,8,32), gold);
    brooch.name = 'Moon pin';
    brooch.position.set(0,.459,.557);
    brooch.rotation.x = .43;
    const enamel = new T.Mesh(new T.CircleGeometry(.051,32),kit.glow('#154942'));
    brooch.add(enamel);
    const moon = new T.Shape();
    moon.absarc(0,0,.036,.82,Math.PI*2-.82,false);
    moon.absarc(.016,0,.0277,-1.256,1.256-Math.PI*2,true);
    const inlay = new T.Mesh(new T.ShapeGeometry(moon),kit.glow('#ffdf85'));
    inlay.position.set(.005,0,.002);
    enamel.add(inlay);
    hero.add(brooch);
    chest.attach(brooch);

    const loop = new T.Mesh(new T.TorusGeometry(.05,.008,8,24),gold);
    loop.name = 'Leash ring';
    loop.position.set(0,.938,-.043);
    loop.rotation.x = -.85;
    hero.add(loop);
    bone('body').attach(loop);
  }

  let current = '';
  let wasGrounded = true;
  let lastSpeed = 0;
  let reaction = '';
  let remaining = 0;
  let expressionTime = 0;
  let barking = 0;
  let exertion = 0;
  let sitQuiet = 0;
  let nextScratchAt = 3.8;
  let scratch = null;
  let scratchWeight = 0;
  let scratchPump = 0;
  let activeScratchSide = -1;
  let lastScratchSide = 1;
  let lastScratchBeat = -1;
  let afterFlick = 0;
  let pranceMix = 0;
  let sniffMix = 0;
  let sniffYaw = 0;
  let sniffKind = '';
  let wasSniffing = false;
  let sitTilt = 0;
  const gesture = new T.Vector3();
  const wanted = new T.Vector3();
  const blinks = [2.04,6.74,7.09,10.8];
  // The left front paw strikes at different offsets in the three baked
  // cycles. Carry its phase across gear changes instead of restarting.
  const strike = {walk:.20, trot:0, run:.50};
  const facing = { x: 0, z: 0 };
  function play(name, fade = .12) {
    if (name === current) return;
    const action = actions.get(name);
    if (!action) return;
    const old = actions.get(current);
    action.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).play();
    if (old && current in strike && name in strike) {
      const phase = old.time / old.getClip().duration - strike[current];
      action.time = ((1 + phase + strike[name]) % 1) * action.getClip().duration;
    }
    if (old && fade > 0) old.crossFadeTo(action, fade, false);
    else if (old) old.stop();
    current = name;
    remaining = cycles.has(name) ? 0 : action.getClip().duration;
  }
  const pivot = {rise:.32, turn:.3};
  function plantForDirection(heading, player, dt) {
    if (reducedMotion || !player.grounded) return false;
    const difference = Math.atan2(Math.sin(heading-player.heading), Math.cos(heading-player.heading));
    let started = '';
    if (current === 'sit') started = 'rise';
    else if (cycles.has(current) && Math.abs(difference) > (player.speed > .6 ? 1.55 : 2.25)) started = 'turn';
    if (started) {
      play(started);
      remaining = pivot[started];
      const action = actions.get(started);
      action.timeScale = action.getClip().duration / remaining;
      player.idle = 0;
    }
    if ((current !== 'rise' && current !== 'turn') || remaining <= 0) return false;
    // Rotate while the forepaws are light. Use the fraction of the
    // remaining arc so a change of direction can still steer the turn.
    const duration = pivot[current];
    const left = smooth(remaining,0,duration);
    player.heading += difference * (1 - smooth(remaining-dt,0,duration) / left);
    return true;
  }
  function notice(kind, x, z) {
    reaction = kind;
    facing.x = x;
    facing.z = z;
  }
  function pose(player, dt, {
    gazeYaw = 0, greeting, listening = 0, butterfly, pointer, normal, climb,
    watching = false, curious = false, excited = false, sniff = null,
    carryingBall = false, squeak = 0, onSniff = null, onScratch = null,
  } = {}) {
    // The first painted frame and the matching still both start mid-sit.
    const firstPose = dt === 0 && expressionTime === 0 && greeting;
    if (dt <= 0 && !firstPose) return;
    restorePose();
    const speed = player.speed;
    remaining = Math.max(0, remaining - dt);
    const busy = remaining > 0;
    if (reaction && Math.hypot(player.x - facing.x, player.z - facing.z) > 3.3) reaction = '';
    let next = 'idle';
    if (!player.grounded) next = 'jump';
    else if (climb) next = climb.up ? 'run' : 'trot';
    else if (!wasGrounded) next = 'land';
    else if (current === 'land' && busy && speed < .5) next = 'land';
    else if (speed > .45) {
      next = speed < 2.1 ? 'walk' : speed < 5.0 ? 'trot' : 'run';
    } else if (reaction) {
      next = reaction;
      reaction = '';
    } else if (current === 'sniff' && !busy) next = 'discover';
    else if (busy) next = current;
    else if (lastSpeed > .45) next = 'brake';
    else if (greeting || player.idle > 3) next = 'sit';
    play(next, reducedMotion ? 0 : .12);
    const playing = actions.get(current);
    if (playing) {
      if (climb && (current === 'trot' || current === 'run')) {
        playing.timeScale = climb.up ? 1.55 : 1.15;
      } else if (current === 'walk' || current === 'trot' || current === 'run') {
        const stride = strides[current];
        playing.timeScale = Math.max(.4, speed * playing.getClip().duration / stride);
      }
      if (reducedMotion) {
        playing.time = cycles.has(current) ? 0 : playing.getClip().duration * .85;
        mixer.update(0);
      } else {
        mixer.update(dt);
      }
    }
    for (const {node, rotation} of basePose) rotation.copy(node.quaternion);
    if (rig.body) bodyBasePos.copy(rig.body.position);
    layered = true;
    expressionTime += dt;
    const t = expressionTime;
    barking = Math.max(0, barking - dt);
    const woof = (!carryingBall && barking > 0) ? Math.sin(Math.PI * Math.sqrt(1 - barking / BARK)) : 0;
    const lift = reducedMotion ? 0 : woof;
    const sq = (carryingBall && !reducedMotion) ? squeak : 0;
    // Push up through the chest, then let the ear tips follow the jaw.
    if (lift) {
      rig.body.position.y += .024 * lift;
      rig.chest.rotateX(-.095 * lift);
      rig.pelvis.rotateX(.045 * lift);
      rig.eartipL.rotateX(-.29 * lift);
      rig.eartipR.rotateX(-.25 * lift);
    }
    rig.neck.rotateX(-.18 * lift);
    rig.head.rotateX(-.2 * lift - .09 * sq);
    if (carryingBall) {
      rig.jaw.rotateX(.34 - .16 * sq);
    } else {
      rig.jaw.rotateX(.5 * woof);
    }
    for (const ear of rig.ears) ear.rotateX(.25 * lift - .18 * sq);
    if (sq > 0) {
      rig.eartipL?.rotateX(-.22 * sq);
      rig.eartipR?.rotateX(-.22 * sq);
    }

    // Meet the visitor's eye before watching the swallowtail. Her gaze
    // gets there first, then her neck follows. Manual camera input wins.
    const watchingGate = greeting && butterfly && !reducedMotion && !listening && !barking;
    const interest = pointer ? 1 : watchingGate ? smooth(t,1.24,1.95) * (1 - smooth(t,4.44,5.64)) : 0;
    const track = pointer ? 1 : watchingGate ? smooth(t,1.06,1.6) * (1 - smooth(t,4.48,5.23)) : 0;
    const x = pointer ? pointer.x : butterfly?.x ?? 0;
    const y = pointer ? pointer.y * .66 : (butterfly?.y ?? 1.13) - 1.13;
    fixation.set(.009 * Math.tanh(x * 1.86), .005 * Math.tanh(y * 3)).multiplyScalar(track);
    eyes.lerp(fixation, 1 - Math.exp(-28*dt));
    const tilt = reducedMotion ? .16 : .12 + .07 * Math.cos(t*1.6);
    wanted.set(0, greeting ? tilt : 0, greeting ? gazeYaw : 0);
    if (interest) {
      wanted.x = -interest * (y + .12) * .32;
      wanted.y -= interest * (pointer ? .12 * x : .16);
      wanted.z += interest * Math.atan2(x, 1.84);
      rig.earR.rotateX(-.19 * interest);
    }
    // Ease out of the greeting even if a first step interrupts it.
    gesture.lerp(wanted, reducedMotion || firstPose ? 1 : 1 - Math.exp(-(pointer ? 8 : 13)*dt));
    rig.head.rotateY(gesture.y + listening * .38);
    rig.head.rotateX(gesture.x);
    gazeYaw = (greeting ? 0 : gazeYaw) + gesture.z;
    // Her feet follow the grade, but her nose stays closer to the horizon.
    if (normal) {
      const grade = normal.z * Math.cos(player.heading) - normal.x * Math.sin(player.heading);
      rig.neck.rotateX(.56 * grade);
    }
    if (climb && !reducedMotion) {
      const arc = Math.sin(Math.PI * climb.t);
      if (climb.up) {
        rig.neck.rotateX(-0.18 * arc);
        for (const ear of rig.ears) ear.rotateX(-0.14 * arc);
      } else {
        rig.neck.rotateX(0.20 * arc);
        for (const ear of rig.ears) ear.rotateX(0.12 * arc);
      }
    }

    // ---------- expressive dog behaviors (disabled under reducedMotion) ----------
    let walkSniffYaw = 0;
    if (!reducedMotion) {
      // 1. Idle seated behind-the-ear scratch + post-scratch ear flick + curious head tilt.
      const canScratch = current === 'sit' && !busy && !greeting && !watching && !carryingBall && barking <= 0 && Math.abs(gazeYaw) < 0.05 && player.grounded && speed < 0.35;
      if (canScratch) {
        sitQuiet += dt;
        if (!scratch && sitQuiet >= nextScratchAt) {
          activeScratchSide = -lastScratchSide;
          lastScratchSide = activeScratchSide;
          scratch = { side: activeScratchSide, t: 0, duration: 2.85 };
          lastScratchBeat = -1;
          nextScratchAt = sitQuiet + 11.5 + ((t * 3.7) % 4.5);
        }
      } else {
        sitQuiet = 0;
        nextScratchAt = 3.8;
        scratch = null;
        lastScratchBeat = -1;
      }
      if (scratch) {
        scratch.t += dt;
        if (scratch.t >= scratch.duration) {
          scratch = null;
          afterFlick = 0.38;
          lastScratchBeat = -1;
        }
      }
      if (scratch) {
        activeScratchSide = scratch.side;
        const env = smooth(scratch.t, 0, 0.46) * (1 - smooth(scratch.t, 2.28, 2.85));
        scratchWeight += (env - scratchWeight) * (1 - Math.exp(-18 * dt));
        const pumpEnv = smooth(scratch.t, 0.44, 0.64) * (1 - smooth(scratch.t, 2.10, 2.28));
        const pumpCycles = Math.max(0, scratch.t - 0.44) * 5.6;
        scratchPump = Math.sin(pumpCycles * Math.PI * 2) * pumpEnv;
        if (pumpEnv > 0.5) {
          const beat = Math.floor(pumpCycles);
          if (beat !== lastScratchBeat) {
            lastScratchBeat = beat;
            if (onScratch) onScratch();
          }
        }
      } else {
        scratchWeight *= Math.exp(-20 * dt);
        if (scratchWeight < 0.002) scratchWeight = 0;
        scratchPump *= Math.exp(-20 * dt);
      }
      if (scratchWeight > 0.002) {
        const s = activeScratchSide; // -1 = Right, +1 = Left
        const tag = s < 0 ? 'R' : 'L';
        const opp = s < 0 ? 'L' : 'R';
        const e = scratchWeight;
        const pump = scratchPump;
        rig.chest?.rotateZ(-s * 0.22 * e);
        rig['scapula' + opp]?.rotateZ(s * 0.14 * e);
        rig.neck?.rotateX(0.55 * e);
        rig.neck?.rotateZ(-s * 0.65 * e);
        rig.neck?.rotateY(-s * 0.10 * e);
        rig.head?.rotateX((0.32 + 0.045 * pump) * e);
        rig.head?.rotateZ(-s * 0.55 * e);
        rig['ear' + tag]?.rotateX((0.48 + 0.12 * pump) * e);
        rig['ear' + tag]?.rotateZ(s * 0.22 * e);
        rig['eartip' + tag]?.rotateX(0.20 * pump * e);
        rig['ear' + opp]?.rotateX(-0.08 * e);
        rig.pelvis?.rotateZ(s * 0.16 * e);
        rig.pelvis?.rotateY(s * 0.14 * e);
        rig['thigh' + tag]?.rotateX((-0.29 - 0.14 * pump) * e);
        rig['thigh' + tag]?.rotateZ(-s * 0.27 * e);
        rig['thigh' + tag]?.rotateY(-s * 0.68 * e);
        rig['shin' + tag]?.rotateX((-2.07 + 0.30 * pump) * e);
        rig['shin' + tag]?.rotateZ(-s * 0.19 * e);
        rig['hindfoot' + tag]?.rotateX((0.97 - 0.22 * pump) * e);
        rig['hindtoes' + tag]?.rotateX((0.25 + 0.12 * pump) * e);
      }
      if (afterFlick > 0) {
        afterFlick = Math.max(0, afterFlick - dt);
        const flickEnv = Math.sin((afterFlick / 0.38) * Math.PI);
        rig.head?.rotateZ(Math.sin(afterFlick * 46) * 0.16 * flickEnv);
        rig.earL?.rotateX(Math.sin(afterFlick * 52) * 0.22 * flickEnv);
        rig.earR?.rotateX(Math.sin(afterFlick * 52 + 0.5) * 0.22 * flickEnv);
        rig.eartipL?.rotateX(Math.sin(afterFlick * 52 - 0.4) * 0.28 * flickEnv);
        rig.eartipR?.rotateX(Math.sin(afterFlick * 52 + 0.1) * 0.28 * flickEnv);
      }

      // Gentle breathing, ear swivels, and curious Frenchie head-tilt while sitting.
      if (current === 'sit' && !busy) {
        const calm = 1 - scratchWeight;
        const breath = Math.sin(t * 2.7);
        rig.chest.rotateX(-.018 * breath * calm);
        rig.neck.rotateX(.026 * breath * calm);
        if (greeting) {
          const flick = Math.sin(34*t) * smooth(Math.cos(t*1.85 - 1.6), .91, 1);
          rig.earL.rotateX(.16 * flick);
          rig.eartipL.rotateX(-.32 * flick);
        }
        rig.head.rotateX(-.016 * Math.sin(t * 2.7 - .62) * calm);
        rig.ears[0]?.rotateX(.18 * smooth(Math.cos(t * 1.32), .94, 1) * calm);
        rig.ears[1]?.rotateX(.16 * smooth(Math.cos(t * 0.97 + 2.1), .95, 1) * calm);
        const tiltWant = (!watching && !greeting && scratchWeight < 0.05 && Math.abs(gazeYaw) < 0.05)
          ? (Math.sin(t * 0.62) > 0.45 ? (Math.sin(t * 0.31) >= 0 ? 1 : -1) * (curious ? 0.22 : 0.15) : 0)
          : 0;
        sitTilt += (tiltWant - sitTilt) * (1 - Math.exp(-4.5 * dt));
        if (Math.abs(sitTilt) > 0.002) {
          rig.head?.rotateZ(sitTilt);
          rig.earL?.rotateX(-Math.max(0, sitTilt) * 0.35);
          rig.earR?.rotateX(-Math.max(0, -sitTilt) * 0.35);
        }
      } else {
        sitTilt *= Math.exp(-10 * dt);
      }

      // 2. Joyful run prance & happy trot bounce (phase-locked to baked stride).
      const pranceTarget = (!climb && player.grounded)
        ? (current === 'run' ? 1.0 : current === 'trot' ? (excited ? 0.62 : carryingBall ? 0.52 : 0.36) : 0)
        : 0;
      pranceMix += (pranceTarget - pranceMix) * (1 - Math.exp(-8 * dt));
      if (pranceMix > 0.005 && playing) {
        const dur = playing.getClip().duration || 1;
        const p = (((playing.time % dur) + dur) % dur) / dur;
        const isRun = current === 'run';
        const liftL = isRun
          ? Math.pow(Math.max(0, Math.cos((p - 0.04) * Math.PI * 2)), 1.6)
          : Math.pow(Math.max(0, Math.sin((p + 0.15) * Math.PI * 2)), 1.6);
        const liftR = isRun
          ? Math.pow(Math.max(0, Math.cos((p - 0.94) * Math.PI * 2)), 1.6)
          : Math.pow(Math.max(0, Math.sin((p + 0.65) * Math.PI * 2)), 1.6);
        const susp = isRun
          ? Math.pow(Math.max(0, Math.cos((p - 0.96) * Math.PI * 2)), 1.8)
          : Math.abs(Math.sin(p * Math.PI * 2)) * 0.45;
        const w = pranceMix;
        const sw = Math.sin(p * Math.PI * 2);
        rig.upperarmL?.rotateX(0.36 * liftL * w);
        rig.forearmL?.rotateX(-0.38 * liftL * w);
        rig.forepawL?.rotateX(0.30 * liftL * w);
        rig.upperarmR?.rotateX(0.36 * liftR * w);
        rig.forearmR?.rotateX(-0.38 * liftR * w);
        rig.forepawR?.rotateX(0.30 * liftR * w);
        if (rig.body) rig.body.position.y += 0.036 * susp * w;
        rig.chest?.rotateZ(sw * 0.085 * w);
        rig.chest?.rotateX(-0.07 * susp * w);
        rig.pelvis?.rotateZ(-sw * 0.095 * w);
        rig.neck?.rotateX((-0.10 - 0.06 * susp) * w * (1 - sniffMix));
        rig.head?.rotateZ(sw * 0.065 * w * (1 - sniffMix));
        rig.earL?.rotateX((Math.sin(p * Math.PI * 2 - 0.7) * 0.22 - 0.06) * w);
        rig.earR?.rotateX((Math.sin(p * Math.PI * 2 - 0.85) * 0.22 - 0.06) * w);
        rig.eartipL?.rotateX(Math.sin(p * Math.PI * 2 - 1.1) * 0.28 * w);
        rig.eartipR?.rotateX(Math.sin(p * Math.PI * 2 - 1.25) * 0.28 * w);
        rig.jowlL?.rotateX(Math.sin(p * Math.PI * 2 - 0.9) * 0.12 * w);
        rig.jowlR?.rotateX(Math.sin(p * Math.PI * 2 - 0.9) * 0.12 * w);
      }

      // 3. Curious on-the-move sniffing (hidden biscuits, flowers, signposts, grass).
      const canSniff = !climb && !greeting && !watching && barking <= 0 && (current === 'walk' || current === 'trot') && sniff && sniff.strength > 0;
      const sniffTarget = canSniff ? sniff.strength : 0;
      sniffMix += (sniffTarget - sniffMix) * (1 - Math.exp(-(sniffTarget > sniffMix ? 7 : 11) * dt));
      if (canSniff) {
        const wantYaw = T.MathUtils.clamp(sniff.yaw || 0, -0.62, 0.62);
        sniffYaw += (wantYaw - sniffYaw) * (1 - Math.exp(-9 * dt));
        sniffKind = sniff.kind || 'scent';
      } else {
        sniffYaw *= Math.exp(-9 * dt);
        if (sniffMix < 0.02) sniffKind = '';
      }
      const isSniffingNow = sniffMix > 0.35;
      if (isSniffingNow && !wasSniffing && onSniff) onSniff();
      wasSniffing = isSniffingNow;
      if (sniffMix > 0.01) {
        const sb = sniffMix;
        rig.neck?.rotateX((0.40 + 0.045 * Math.sin(t * 16)) * sb);
        rig.head?.rotateX((0.20 + 0.055 * Math.sin(t * 16 + 0.4)) * sb);
        walkSniffYaw = (sniffYaw + Math.sin(t * 6.5) * 0.07) * sb;
        rig.earL?.rotateX(-0.18 * sb);
        rig.earR?.rotateX(-0.18 * sb);
        rig.jowlL?.rotateX(Math.sin(t * 22) * 0.07 * sb);
        rig.jowlR?.rotateX(Math.sin(t * 22) * 0.07 * sb);
      }

      // 4. Whole-dog Frenchie stubby-tail & rump wiggle + secondary ear follow-through.
      let wagAmp = 0;
      let wagFreq = 12;
      if (excited || current === 'discover' || sq > 0) { wagAmp = sq > 0 ? 0.48 : 0.42; wagFreq = sq > 0 ? 22 : 20; }
      else if (carryingBall) { wagAmp = 0.34; wagFreq = 17; }
      else if (pranceMix > 0.1) { wagAmp = 0.34 * pranceMix; wagFreq = 18; }
      else if (sniffMix > 0.1) { wagAmp = (sniffKind === 'biscuit' ? 0.38 : 0.22) * sniffMix; wagFreq = sniffKind === 'biscuit' ? 19 : 14; }
      else if (greeting) { wagAmp = 0.24; wagFreq = 14; }
      else if (current === 'sit' && !busy && scratchWeight < 0.1) { wagAmp = 0.12 * (0.5 + 0.5 * Math.sin(t * 0.9)); wagFreq = 11; }
      if (wagAmp > 0.005) {
        const wag = Math.sin(t * wagFreq);
        rig.tail?.rotateZ(wag * wagAmp);
        if (excited && current !== 'sit' && scratchWeight < 0.05) {
          rig.pelvis?.rotateZ(wag * 0.06);
        }
      }
      if (current === 'jump') {
        rig.earL?.rotateX(0.24);
        rig.earR?.rotateX(0.24);
        rig.eartipL?.rotateX(0.22);
        rig.eartipR?.rotateX(0.22);
      } else if (current === 'land') {
        rig.earL?.rotateX(-0.22);
        rig.earR?.rotateX(-0.22);
        rig.eartipL?.rotateX(-0.26);
        rig.eartipR?.rotateX(-0.26);
      } else if (current === 'walk' && playing) {
        const wd = playing.getClip().duration || 1;
        const wp = (((playing.time % wd) + wd) % wd) / wd;
        const eb = Math.sin(wp * Math.PI * 2 - 0.6) * 0.08;
        rig.earL?.rotateX(eb);
        rig.earR?.rotateX(-eb * 0.6);
        rig.eartipL?.rotateX(eb * 1.2);
        rig.eartipR?.rotateX(-eb * 0.8);
      }
    }

    const totalNeckYaw = gazeYaw + walkSniffYaw;
    if (totalNeckYaw) {
      const neck = rig.neck;
      neck.parent.getWorldQuaternion(parentRotation);
      gazeAxis.set(0, 1, 0).applyQuaternion(parentRotation.invert());
      neck.quaternion.premultiply(spin.setFromAxisAngle(gazeAxis, totalNeckYaw));
    }
    if ((current === 'sniff' || current === 'discover') && speed < .45) {
      const dx = facing.x - player.x, dz = facing.z - player.z;
      if (Math.hypot(dx, dz) > .12) {
        const diff = Math.atan2(dx, -dz) - player.heading;
        player.heading += Math.atan2(Math.sin(diff), Math.cos(diff)) * (1 - Math.exp(-5 * dt));
      }
    }
    // Quick close and slower opening. An occasional double blink breaks
    // the rhythm of the short idle loop.
    const phase = t % 11.8;
    let blink = 0;
    if (!reducedMotion) for (const at of blinks) {
      blink += smooth(phase-at,-.084,-.015) * (1 - smooth(phase-at,.025,.145));
    }
    const look = current === 'discover' || current === 'sniff';
    const effort = current === 'run' ? .86 : current === 'trot' ? .46 : 0;
    exertion += (effort - exertion) * (reducedMotion ? 1 : 1 - Math.exp(-(effort > exertion ? 6 : .93)*dt));
    // Close her mouth in concentration, then greet the visitor again.
    const smile = greeting ? (1 - (pointer ? .22 : .68) * interest) * (reducedMotion ? .82 : .82 + .07*Math.sin(t * 9)) : 0;
    let pant = Math.max(smile, exertion * (reducedMotion ? 1 : .89 + .11*Math.sin(t * 15)));
    if (!reducedMotion) {
      pant = Math.max(pant, pranceMix * .62);
      pant *= 1 - 0.65 * sniffMix;
    }
    if (carryingBall) pant *= 0.25;
    const jowlVal = Math.max(smile, pant * .72, carryingBall ? .45 : 0, reducedMotion ? 0 : scratchWeight * .38, reducedMotion ? 0 : pranceMix * .52);
    const attentiveVal = Math.max(look ? .81 : climb?.up ? .85 : interest * .9, reducedMotion ? 0 : sniffMix * .78);
    const squintVal = Math.max(current === 'land' ? .56 : smile * .32, reducedMotion ? 0 : scratchWeight * .68);
    for (const face of faces) {
      const morphs = face.morphTargetDictionary, weights = face.morphTargetInfluences;
      const blend = reducedMotion || firstPose ? 1 : 1 - Math.exp(-12*dt);
      if (morphs.Blink_L !== undefined) weights[morphs.Blink_L] = blink;
      if (morphs.Blink_R !== undefined) weights[morphs.Blink_R] = blink;
      for (const [name, value] of [['Pant', pant], ['JowlLift', jowlVal],
        ['Attentive', attentiveVal], ['Squint', squintVal]]) {
        const index = morphs[name];
        if (index !== undefined) weights[index] += (value - weights[index]) * blend;
      }
      // The bark snaps the face open without easing, then the blend relaxes it.
      for (const [name, value] of [['Pant', woof], ['JowlLift', woof], ['Attentive', woof * .9]]) {
        const index = morphs[name];
        if (index !== undefined && woof > 0) weights[index] = Math.max(weights[index], value);
      }
    }
    lastSpeed = speed;
    wasGrounded = player.grounded;
  }
  function bark() {
    barking = BARK;
  }
  function triggerScratch(side = -1) {
    if (reducedMotion) return false;
    play('sit', 0);
    const act = actions.get('sit');
    if (act) { act.time = act.getClip().duration; remaining = 0; }
    gesture.set(0, 0, 0);
    activeScratchSide = side < 0 ? -1 : 1;
    lastScratchSide = activeScratchSide;
    scratch = { side: activeScratchSide, t: 0, duration: 2.85 };
    lastScratchBeat = -1;
    return true;
  }
  function reset(seated = false) {
    restorePose();
    eyes.set(0,0);
    gesture.set(0,0,0);
    barking = exertion = 0;
    sitQuiet = 0;
    nextScratchAt = 3.8;
    scratch = null;
    scratchWeight = scratchPump = afterFlick = pranceMix = sniffMix = sniffYaw = sitTilt = 0;
    sniffKind = '';
    wasSniffing = false;
    lastScratchBeat = -1;
    mixer.stopAllAction();
    current = reaction = '';
    remaining = expressionTime = lastSpeed = 0;
    wasGrounded = true;
    for (const face of faces) face.morphTargetInfluences.fill(0);
    play(seated ? 'sit' : 'idle', 0);
    if (seated) {
      const sit = actions.get('sit');
      sit.time = sit.getClip().duration;
      remaining = 0;
    }
    mixer.update(0);
  }
  function mouthPose(outPos, outQuat) {
    if (!rig.head) return false;
    rig.head.updateWorldMatrix(true, false);
    outPos.set(0, 0.315, 0.323).applyMatrix4(rig.head.matrixWorld);
    if (outQuat) rig.head.getWorldQuaternion(outQuat);
    return true;
  }
  reset();
  return {hero, mixer, actions, pose, notice, reset, bark, plantForDirection, triggerScratch, mouthPose,
    get current() { return current; },
    get barking() { return barking > 0; },
    get behavior() { return { scratch: scratchWeight, scratchSide: activeScratchSide, prance: pranceMix, walkSniff: sniffMix, sniffKind }; }};
};
