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
      material.color.setRGB(1.24, 1.08, .95);
      material.shininess = 92;
      material.specular.setHex(0x665945);
      // The amber iris is painted into the cornea. Slide its centre
      // along the tangent plane and leave the outer lid ring attached.
      material.onBeforeCompile = shader => {
        shader.uniforms.glance = {value:eyes};
        shader.vertexShader = 'uniform vec2 glance;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
          #include <begin_vertex>
          vec2 eye = (vec2(abs(position.x),position.y)-vec2(.187,.986)) / vec2(.055,.035);
          vec3 shift = vec3(glance,0.);
          transformed += (shift - normal*dot(shift,normal)) * (1.-smoothstep(.35,.93,length(eye)));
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
  const rig = {head: bone('head'), neck: bone('neck'), jaw: bone('jaw'), ears: [bone('earL'), bone('earR')]};
  const BARK = .34;
  const spin = new T.Quaternion();
  const smooth = T.MathUtils.smoothstep;
  // A held clip may not write a bone twice. Restore its exact mixer pose
  // before sampling again so additive gestures never accumulate.
  const basePose = [rig.head,rig.neck,rig.jaw,...rig.ears].filter(Boolean)
    .map(node => ({node, rotation: new T.Quaternion()}));
  let layered = false;
  function restorePose() {
    if (layered) for (const {node,rotation} of basePose) node.quaternion.copy(rotation);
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
    node.castShadow = node.receiveShadow = true;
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
      geo.setAttribute(key === 'position' ? 'root' : key,
        new T.InstancedBufferAttribute(attr.array, attr.itemSize, attr.normalized));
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
          outgoingLight *= .83 + tip * .44;
          outgoingLight += (vec3(.25,.19,.13) * tip + sky * vec3(.14,.18,.22)) * rim*rim;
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
  function pose(player, dt, {gazeYaw = 0, greeting, butterfly, normal, climb} = {}) {
    if (dt <= 0) return;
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
    else if (!greeting && player.idle > 3) next = 'sit';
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
    for (const {node,rotation} of basePose) rotation.copy(node.quaternion);
    layered = true;
    expressionTime += dt;
    const t = expressionTime;
    barking = Math.max(0, barking - dt);
    const woof = barking > 0 ? Math.sin(Math.PI * Math.sqrt(1 - barking / BARK)) : 0;
    const lift = reducedMotion ? 0 : woof;
    rig.neck.rotateX(-.22 * lift);
    rig.head.rotateX(-.2 * lift);
    rig.jaw.rotateX(.5 * woof);
    for (const ear of rig.ears) ear.rotateX(.25 * lift);

    // A glance, a lifted chin as the insect clears her ears, then a return
    // to the visitor. Keep the dog's feet planted throughout the greeting.
    const interest = greeting && butterfly && !reducedMotion ? smooth(t,.72,1.66) * (1 - smooth(t,4.44,5.64)) : 0;
    // Her eyes find the butterfly just before her head follows.
    const track = greeting && butterfly && !reducedMotion ? smooth(t,.58,1.14) * (1 - smooth(t,4.48,5.23)) : 0;
    if (track) fixation.set(.009 * Math.tanh(butterfly.x * 1.86),
      .005 * Math.tanh((butterfly.y - 1.13) * 3)).multiplyScalar(track);
    else fixation.set(0,0);
    eyes.lerp(fixation, 1 - Math.exp(-28*dt));
    const tilt = reducedMotion ? .21 : .18 + .09*Math.cos(t*1.6);
    wanted.set(0, greeting ? tilt - .21 * interest : 0, greeting ? gazeYaw : 0);
    if (interest) {
      wanted.x = -interest * (butterfly.y - .95) * .36;
      wanted.z += interest * Math.atan2(butterfly.x, 1.84);
      rig.ears[1].rotateX(-.19 * interest);
    }
    // Ease out of the greeting even if a first step interrupts it.
    gesture.lerp(wanted, reducedMotion ? 1 : 1 - Math.exp(-13*dt));
    rig.head.rotateY(gesture.y);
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
    if (!reducedMotion && current === 'sit' && !busy) {
      const breath = Math.sin(t * 2.7);
      rig.neck.rotateX(.026 * breath);
      rig.head.rotateX(-.016 * Math.sin(t * 2.7 - .62));
      rig.ears[0].rotateX(.18 * smooth(Math.cos(t * 1.32), .94,1));
    }
    if (gazeYaw) {
      const neck = rig.neck;
      neck.parent.getWorldQuaternion(parentRotation);
      gazeAxis.set(0, 1, 0).applyQuaternion(parentRotation.invert());
      neck.quaternion.premultiply(spin.setFromAxisAngle(gazeAxis, gazeYaw));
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
    const smile = greeting ? (1 - interest) * (reducedMotion ? .82 : .82 + .07*Math.sin(t * 9)) : 0;
    const pant = Math.max(smile, exertion * (reducedMotion ? 1 : .89 + .11*Math.sin(t * 15)));
    for (const face of faces) {
      const morphs = face.morphTargetDictionary, weights = face.morphTargetInfluences;
      const blend = reducedMotion ? 1 : 1 - Math.exp(-12*dt);
      if (morphs.Blink_L !== undefined) weights[morphs.Blink_L] = blink;
      if (morphs.Blink_R !== undefined) weights[morphs.Blink_R] = blink;
      for (const [name, value] of [['Pant',pant],['JowlLift',Math.max(smile,pant*.72)],
        ['Attentive',look ? .81 : climb?.up ? .85 : interest * .9],['Squint',current === 'land' ? .56 : smile*.18]]) {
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
  function reset() {
    restorePose();
    eyes.set(0,0);
    gesture.set(0,0,0);
    barking = exertion = 0;
    mixer.stopAllAction();
    current = reaction = '';
    remaining = expressionTime = lastSpeed = 0;
    wasGrounded = true;
    for (const face of faces) face.morphTargetInfluences.fill(0);
    play('idle', 0);
    mixer.update(0);
  }
  reset();
  return {hero, mixer, actions, pose, notice, reset, bark, plantForDirection,
    get current() { return current; }, get barking() { return barking > 0; }};
};
