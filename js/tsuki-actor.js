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
    if (/short coat|portrait coat/i.test(source.name)) material.gradientMap = furRamp;
    if (source.name === 'TsukiEye') {
      material.color.setRGB(1.24, 1.08, .95);
      material.shininess = 92;
      material.specular.setHex(0x665945);
    }
    if (/nose leather/i.test(source.name)) { material.shininess = 16; material.specular.setHex(0x211c1c); }
    material.name = source.name;
    materials.set(source, material);
    return material;
  }
  const faces = [], coat = [];
  const bone = name => hero.getObjectByName(name);
  const barkRig = {head: bone('head'), neck: bone('neck'), jaw: bone('jaw'), ears: [bone('earL'), bone('earR')]};
  const BARK = .34;
  const spin = new T.Quaternion(), axisX = new T.Vector3(1, 0, 0), popped = new Map();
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
      const color = new T.Color();
      for (let i = 0; i < attr.count; i++) {
        color.setRGB(attr.getX(i), attr.getY(i), attr.getZ(i)).convertLinearToSRGB();
        attr.setXYZ(i, color.r, color.g, color.b);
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
          float rim = pow(1. - abs(dot(normal, normalize(vViewPosition))), 2.);
          outgoingLight *= .83 + tip * .44;
          outgoingLight += vec3(.25, .19, .13) * rim * tip;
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

  // Brass leash ring sewn to the fork in the harness. Transform the socket
  // from rest space into the chest bone's frame before the mixer takes over.
  const chest = bone('chest');
  if (chest) {
    const ring = new T.Mesh(new T.TorusGeometry(.044, .009, 8, 32),
      new T.MeshPhongMaterial({color: '#f8bd52', specular: '#ffe59e', shininess: 28}));
    ring.position.set(0, .459, .545);
    ring.rotation.x = .43;
    hero.add(ring);
    chest.attach(ring);
  }

  let current = '';
  let wasGrounded = true;
  let lastSpeed = 0;
  let reaction = '';
  let remaining = 0;
  let expressionTime = 0;
  let barking = 0;
  const facing = { x: 0, z: 0 };
  function play(name, fade = .12) {
    if (name === current) return;
    const action = actions.get(name);
    if (!action) return;
    const old = actions.get(current);
    action.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).play();
    if (old && fade > 0) old.crossFadeTo(action, fade, false);
    else if (old) old.stop();
    current = name;
    remaining = cycles.has(name) ? 0 : action.getClip().duration;
  }
  function plantForDirection(heading, player, dt) {
    if (reducedMotion || !player.grounded) return false;
    const difference = Math.atan2(Math.sin(heading-player.heading), Math.cos(heading-player.heading));
    let started = '';
    if (current === 'sit') started = 'rise';
    else if (cycles.has(current) && player.speed > .6 && Math.abs(difference) > 1.55) started = 'turn';
    if (started) {
      play(started);
      remaining = started === 'rise' ? .32 : .24;
      const action = actions.get(started);
      action.timeScale = action.getClip().duration / remaining;
      player.idle = 0;
    }
    if ((current !== 'rise' && current !== 'turn') || remaining <= 0) return false;
    player.heading += difference * (1 - Math.exp(-16*dt));
    return true;
  }
  function notice(kind, x, z) {
    reaction = kind;
    facing.x = x;
    facing.z = z;
  }
  function pose(player, dt, gazeYaw = 0, greeting = false) {
    if (dt <= 0) return;
    const speed = player.speed;
    remaining = Math.max(0, remaining - dt);
    const busy = remaining > 0;
    if (reaction && Math.hypot(player.x - facing.x, player.z - facing.z) > 3.3) reaction = '';
    let next = 'idle';
    if (!player.grounded) next = 'jump';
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
    else if (!greeting && (player.idle > 3 || player.stay)) next = 'sit';
    play(next, reducedMotion ? 0 : .12);
    const playing = actions.get(current);
    if (playing) {
      if (current === 'walk' || current === 'trot' || current === 'run') {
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
    // A bark is a quick procedural pop over whatever clip is playing:
    // chin up, jaw open, ears pricked. Every clip keys these bones, so the
    // mixer restores them before the next offset is applied.
    barking = Math.max(0, barking - dt);
    const woof = barking > 0 ? Math.sin(Math.PI * Math.sqrt(1 - barking / BARK)) : 0;
    // The mixer skips writing a value its clip hasn't changed (a held sit, or a
    // reduced-motion pose), so take back last frame's pop before adding this one.
    for (const [node, was] of popped) if (node.quaternion.equals(was.after)) node.quaternion.copy(was.before);
    popped.clear();
    if (woof > 0) {
      const lift = reducedMotion ? 0 : woof;
      const turn = (node, angle) => {
        if (!node) return;
        const before = node.quaternion.clone();
        node.quaternion.multiply(spin.setFromAxisAngle(axisX, angle));
        popped.set(node, {before, after: node.quaternion.clone()});
      };
      turn(barkRig.neck, -.22 * lift);
      turn(barkRig.head, -.2 * lift);
      turn(barkRig.jaw, .5 * woof);
      for (const ear of barkRig.ears) turn(ear, .25 * lift);
    }
    // Tilt about the long axis of the skull. Keep the jaw and the two ears
    // together even when the visitor interrupts her greeting with a bark.
    if (greeting && barkRig.head) {
      const head = barkRig.head;
      const before = popped.get(head)?.before || head.quaternion.clone();
      const tilt = reducedMotion ? .21 : .14 + .13 * Math.cos(expressionTime * 1.8);
      head.rotateY(tilt);
      popped.set(head, {before, after: head.quaternion.clone()});
    }
    if (gazeYaw && barkRig.neck) {
      // Follow the ducks around the town's vertical axis with her neck, leaving
      // a seated dog's paws planted. Layer this over the current clip and bark.
      const neck = barkRig.neck;
      const before = popped.get(neck)?.before || neck.quaternion.clone();
      neck.parent.getWorldQuaternion(parentRotation);
      gazeAxis.set(0, 1, 0).applyQuaternion(parentRotation.invert());
      neck.quaternion.premultiply(spin.setFromAxisAngle(gazeAxis, gazeYaw));
      popped.set(neck, {before, after: neck.quaternion.clone()});
    }
    if ((current === 'sniff' || current === 'discover') && speed < .45) {
      const dx = facing.x - player.x, dz = facing.z - player.z;
      if (Math.hypot(dx, dz) > .12) {
        const diff = Math.atan2(dx, -dz) - player.heading;
        player.heading += Math.atan2(Math.sin(diff), Math.cos(diff)) * (1 - Math.exp(-5 * dt));
      }
    }
    expressionTime += dt;
    const phase = expressionTime % 4.76;
    // The eyelids are shape keys only, so the face blinks in every clip, idle included.
    const blink = reducedMotion ? 0 : Math.max(0, 1 - Math.abs(phase - 3.21) / .10);
    const look = current === 'discover' || current === 'sniff';
    const pant = current === 'run' ? .80 : current === 'trot' ? .43 : 0;
    for (const face of faces) {
      const morphs = face.morphTargetDictionary, weights = face.morphTargetInfluences;
      const blend = reducedMotion ? 1 : 1 - Math.exp(-12*dt);
      if (morphs.Blink_L !== undefined) weights[morphs.Blink_L] = blink;
      if (morphs.Blink_R !== undefined) weights[morphs.Blink_R] = blink;
      for (const [name, value] of [['Pant',pant],['JowlLift',pant*.72],['Attentive',look ? .81 : 0],['Squint',current === 'land' ? .56 : 0]]) {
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
    barking = 0;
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
