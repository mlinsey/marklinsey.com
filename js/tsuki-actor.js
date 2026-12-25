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
  // Every part hangs on the one skeleton in the same rest pose. Join the parts that share a
  // material and facial shapes. The ears stay apart from the body, which grows fur.
  const parts = new Map();
  hero.traverse(node => {
    if (!node.isSkinnedMesh) return;
    const key = [node.material.uuid, ...Object.keys(node.morphTargetDictionary || {}), /^Pinna/.test(node.name)].join();
    parts.set(key, [...(parts.get(key) || []), node]);
  });
  for (const [first, ...others] of parts.values()) {
    if (!others.length) continue;
    first.geometry = kit.fuse([first, ...others].map(node => [node.geometry]));
    for (const node of others) node.removeFromParent();
  }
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
  const PUPIL = .42;
  const eyeUniforms = {glance: {value: eyes}, pupil: {value: PUPIL}, shine: {value: 0}};
  // The short coat needs softer transitions than the four-value masonry ramp.
  // Broad light bands preserve the muzzle wrinkles as the head turns.
  const furBands = [48, 59, 76, 89, 92, 106, 137, 155, 158, 170, 194, 213, 216, 228, 240, 249];
  const furRamp = new T.DataTexture(new Uint8Array(furBands.flatMap(v => [v, v, v, 255])),
    furBands.length, 1, T.RGBAFormat);
  furRamp.minFilter = furRamp.magFilter = T.LinearFilter;
  furRamp.needsUpdate = true;
  const white = new T.DataTexture(new Uint8Array(4).fill(255), 1, 1);
  white.needsUpdate = true;
  // Short hair glows where it turns away from the viewer. Half of the town's
  // sun colour is taken back out, so a grey dog stays grey at golden hour.
  const cool = `
    float lum = dot(outgoingLight, vec3(.3,.59,.11));
    outgoingLight = mix(outgoingLight, diffuseColor.rgb * lum / max(.02, dot(diffuseColor.rgb, vec3(.3,.59,.11))), .55);
  `;
  const plush = cool + `
    float rim = 1. - min(1.,abs(dot(normal,normalize(vViewPosition))));
    float sky = smoothstep(-.4,.75,(vec4(normal,0.) * viewMatrix).y);
    outgoingLight += (diffuseColor.rgb * .30 + vec3(.09,.12,.16) * min(1., lum * 2.)) * sky * (.16 + rim*rim);
    outgoingLight += diffuseColor.rgb * lum * .55 * rim*rim*rim;
  `;
  function gameMaterial(source) {
    if (materials.has(source)) return materials.get(source);
    const color = source.color.clone().convertLinearToSRGB();
    const map = source.map;
    if (map) { map.encoding = T.LinearEncoding; map.needsUpdate = true; }
    const options = {color, map, side: source.side, vertexColors: source.vertexColors,
      transparent: source.transparent, opacity: source.opacity, alphaTest: source.alphaTest,
      depthWrite: source.depthWrite};
    const polished = /nose|tsukieye/i.test(source.name);
    const material = polished ? new T.MeshPhongMaterial({...options, shininess: 40, specular: '#3a3a40'})
      : kit.toon({...options, bounce: 0});
    if (material.isMeshToonMaterial) material.gradientMap = furRamp;
    if (/coat/i.test(source.name)) {
      // Light comes through her ears, so their rims and her head throw only a soft shade into the bowls.
      // Her teeth, the one near-white paint on their material, stay ivory under her lip.
      // The numbers and the white map let every part of the coat share one shader.
      const ears = source.name === 'Tsuki short coat' ? 1.75 : 0, teeth = source.name === 'TsukiCoat' ? .55 : 0;
      material.map ||= white;
      material.onBeforeCompile = shader => {
        shader.uniforms.glow = {value: new T.Vector2(ears, teeth)};
        shader.vertexShader = 'varying float bowl;\n' + shader.vertexShader.replace('#include <begin_vertex>',
          '#include <begin_vertex>\nbowl = smoothstep(1.18, 1.29, position.y) * smoothstep(-.4, 0., normal.z);');
        shader.fragmentShader = 'varying float bowl; uniform vec2 glow;\n' + shader.fragmentShader.replace('#include <output_fragment>', `
          outgoingLight = max(outgoingLight, glow.x * bowl * reflectedLight.indirectDiffuse);
          outgoingLight = mix(outgoingLight, diffuseColor.rgb, glow.y * smoothstep(.8, .9, diffuseColor.g));
        ` + plush + '#include <output_fragment>');
      };
    }
    if (source.name === 'TsukiEye') {
      material.vertexColors = false;
      material.shininess = 110;
      material.specular.setHex(0x0c0c0c);
      // Paint the iris by direction from the middle of the globe, so her gaze
      // turns the eye under lids that stay put.
      material.onBeforeCompile = shader => {
        Object.assign(shader.uniforms, eyeUniforms);
        shader.vertexShader = 'varying vec3 globe; varying float side;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nglobe = normal; side = sign(position.x);');
        shader.fragmentShader = 'uniform vec2 glance; uniform float pupil, shine; varying vec3 globe; varying float side;\n' + shader.fragmentShader
          .replace('#include <color_fragment>', `
            vec3 d = normalize(globe);
            vec3 look = normalize(vec3(side * .16 + glance.x, .02 + glance.y, 1.));
            float turn = acos(clamp(dot(d, look), -1., 1.));
            vec3 spoke = d - look * dot(d, look);
            float around = atan(spoke.y, spoke.x);
            float fibre = .5 + .5 * sin(around * 37. + 2.2 * sin(around * 13.));
            float below = 1. - smoothstep(-.55, .45, spoke.y);
            vec3 iris = mix(vec3(.26,.16,.085), vec3(.68,.49,.27), below * (.70 + .20 * fibre));
            iris *= 1. - .72 * smoothstep(.70, .90, turn);
            vec3 white = vec3(.93,.89,.84) * (1. - .30 * smoothstep(.75, 1.25, turn));
            vec3 paint = mix(iris, white, smoothstep(.90, .94, turn));
            paint = mix(vec3(.035,.022,.022), paint, smoothstep(pupil - .035, pupil + .045, turn));
            // The upper lid throws a soft shadow over the globe.
            paint *= 1. - .45 * smoothstep(.22, .62, d.y);
            vec3 key = normalize(vec3(side * .13 - .19, .27, 1.)), fill = normalize(vec3(side * .13 + .20, -.20, 1.));
            float glint = 1. - smoothstep(.115 + .035 * shine, .150 + .035 * shine, acos(clamp(dot(d, key), -1., 1.)));
            glint += (.35 + .5 * shine) * (1. - smoothstep(.045 + .05 * shine, .085 + .05 * shine, acos(clamp(dot(d, fill), -1., 1.))));
            paint = mix(paint, vec3(1.,.98,.94), min(1., glint));
            diffuseColor.rgb = paint;
          `)
          .replace('#include <output_fragment>', 'outgoingLight = mix(outgoingLight, paint, .62);\n#include <output_fragment>');
      };
    }
    if (/nose leather/i.test(source.name)) {
      material.shininess = 22;
      material.specular.setHex(0x34343a);
      material.onBeforeCompile = shader => {   // wet on the leather, dry inside the nostrils
        shader.fragmentShader = shader.fragmentShader.replace('#include <specularmap_fragment>', 'float specularStrength = smoothstep(.06, .17, diffuseColor.r);')
          // A little sky on the leather keeps it round in her own shadow.
          .replace('#include <output_fragment>', cool + 'outgoingLight += vec3(.075, .08, .10) * specularStrength * pow(1. - .85 * abs(dot(normal, normalize(vViewPosition))), 1.3);\n#include <output_fragment>');
      };
    }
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
    scapulaL: bone('scapulaL'), upperarmL: bone('upperarmL'), forearmL: bone('forearmL'), forepawL: bone('forepawL'), foretoesL: bone('foretoesL'),
    scapulaR: bone('scapulaR'), upperarmR: bone('upperarmR'), forearmR: bone('forearmR'), forepawR: bone('forepawR'), foretoesR: bone('foretoesR'),
    thighL: bone('thighL'), shinL: bone('shinL'), hindfootL: bone('hindfootL'), hindtoesL: bone('hindtoesL'),
    thighR: bone('thighR'), shinR: bone('shinR'), hindfootR: bone('hindfootR'), hindtoesR: bone('hindtoesR'),
  };
  const BARK = .34;
  const spin = new T.Quaternion();
  const smooth = T.MathUtils.smoothstep;
  const clamp = T.MathUtils.clamp;
  const wrapAngle = a => Math.atan2(Math.sin(a), Math.cos(a));
  // Precompute each bone's rest-space anatomical axes (dog-left, dog-up, dog-forward)
  // so additive pitch/roll/yaw stay exact regardless of Blender's bone roll.
  const boneAxes = new Map();
  {
    const invQ = new T.Quaternion();
    hero.updateMatrixWorld(true);
    for (const node of Object.values(rig)) {
      if (!node || !node.isObject3D || boneAxes.has(node)) continue;
      node.getWorldQuaternion(invQ).invert();
      boneAxes.set(node, {
        left: new T.Vector3(1, 0, 0).applyQuaternion(invQ),
        up:   new T.Vector3(0, 1, 0).applyQuaternion(invQ),
        fwd:  new T.Vector3(0, 0, 1).applyQuaternion(invQ),
      });
    }
  }
  // Pitch (+nose up), Roll (+left side up / right ear down), Yaw (+nose left).
  function turnBone(node, pitch = 0, roll = 0, yaw = 0) {
    if (!node) return;
    const ax = boneAxes.get(node);
    if (!ax) return;
    if (pitch) node.quaternion.multiply(spin.setFromAxisAngle(ax.left, -pitch));
    if (roll) node.quaternion.multiply(spin.setFromAxisAngle(ax.fwd, roll));
    if (yaw) node.quaternion.multiply(spin.setFromAxisAngle(ax.up, yaw));
  }
  // A held clip may not write a bone twice. Restore its exact mixer pose
  // before sampling again so additive gestures never accumulate.
  const basePose = [...boneAxes.keys()].map(node => ({
    node, rotation: node.quaternion.clone(), position: node.position.clone(),
  }));

  // Build a side-lying pose from the unanimated rig. Once her right flank
  // is down, opposing chest and hip pitches curl her spine along the floor.
  function makeNapPose() {
    turnBone(rig.body, 0, Math.PI / 2);
    turnBone(rig.body, .21);
    turnBone(rig.pelvis, 1.06);
    turnBone(rig.tail, .48);
    turnBone(rig.chest, -.86);
    turnBone(rig.neck, -1, 0, -.20);
    turnBone(rig.head, -.57, -.78);
    for (const side of ['L', 'R']) {
      // Fold the upper pair of legs down onto the lower pair.
      const upper = side === 'L';
      turnBone(rig['ear' + side], .64);
      turnBone(rig['eartip' + side], .19);
      turnBone(rig['upperarm' + side], -.12, upper ? -.30 : 0);
      turnBone(rig['forearm' + side], .84, upper ? -.48 : 0);
      turnBone(rig['forepaw' + side], -1.28);
      turnBone(rig['foretoes' + side], -.36);
      turnBone(rig['thigh' + side], -.91, upper ? -.18 : 0);
      turnBone(rig['shin' + side], -.41, upper ? -.64 : 0);
      turnBone(rig['hindfoot' + side], -.15);
      turnBone(rig['hindtoes' + side], -.36);
    }
    return basePose.map(({node, rotation: rest}) => {
      const rotation = node.quaternion.clone();
      node.quaternion.copy(rest);
      const position = node.position.clone();
      // The root's local axes are right, forward and up.
      if (node === rig.body) position.set(.24, -.06, .30);
      return {node, rotation, position};
    });
  }
  const napPose = makeNapPose();
  let layered = false;
  function restorePose() {
    if (layered) {
      for (const {node, rotation, position} of basePose) {
        node.quaternion.copy(rotation);
        node.position.copy(position);
      }
    }
    layered = false;
  }
  const gazeAxis = new T.Vector3(), parentRotation = new T.Quaternion();
  const strides = {walk: .62, trot: 1.08, run: 1.52};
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
    if (node.isSkinnedMesh && /^(Tsuki$|Cranium)/.test(node.name)) coat.push(node);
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

  // Scatter short hairs evenly over the coat's area, never on its vertices, so no mesh grid
  // shows through. Each takes the pigment of the skin under it and the joints of the nearest
  // vertex. Plain triangles, because GPUs draw 58,000 one-triangle instances slowly.
  // Small functions over one kind of array each, which the browser compiles soonest.
  function scatter(order, points, hairs, front) {
    const area = new Float64Array(order.length / 3);
    let total = 0;
    for (let t = 0; t < area.length; t++) {
      const a = order[t * 3] * 3, b = order[t * 3 + 1] * 3, c = order[t * 3 + 2] * 3;
      const ux = points[b] - points[a], uy = points[b + 1] - points[a + 1], uz = points[b + 2] - points[a + 2];
      const vx = points[c] - points[a], vy = points[c + 1] - points[a + 1], vz = points[c + 2] - points[a + 2];
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
      if (Math.max(points[a + 2], points[b + 2], points[c + 2]) < front) total += Math.sqrt(x * x + y * y + z * z);
      area[t] = total;
    }
    const random = window.Play.kit.mulberry(7);
    const roots = new Uint32Array(hairs * 3), shares = new Float32Array(hairs * 3), nearest = new Uint32Array(hairs);
    for (let n = 0, t = 0; n < hairs; n++) {
      const reach = (n + random()) / hairs * total;
      while (area[t] < reach) t++;
      const a = order[t * 3], b = order[t * 3 + 1], c = order[t * 3 + 2];
      const r = Math.sqrt(random()), u = 1 - r, v = r * random(), w = r - v;
      roots[n * 3] = a;
      roots[n * 3 + 1] = b;
      roots[n * 3 + 2] = c;
      shares[n * 3] = u;
      shares[n * 3 + 1] = v;
      shares[n * 3 + 2] = w;
      nearest[n] = u > v && u > w ? a : v > w ? b : c;
    }
    return {roots, shares, nearest};
  }
  // Give a hair's three corners the same value.
  function spread(from, size, {roots, shares, nearest}, jointed) {
    const hairs = nearest.length, to = new Float32Array(hairs * 3 * size);
    for (let n = 0, at = 0; n < hairs; n++, at += size * 2) {
      const a = roots[n * 3] * size, b = roots[n * 3 + 1] * size, c = roots[n * 3 + 2] * size;
      const u = shares[n * 3], v = shares[n * 3 + 1], w = shares[n * 3 + 2], joint = nearest[n] * size;
      for (let i = 0; i < size; i++, at++) {
        to[at] = to[at + size] = to[at + size * 2] =
          jointed ? from[joint + i] : u * from[a + i] + v * from[b + i] + w * from[c + i];
      }
    }
    return to;
  }
  function groom(skin, hairs, front) {
    const {index, attributes} = skin.geometry;
    const picks = scatter(index.array, attributes.position.array, hairs, front);
    const geo = new T.BufferGeometry(), blades = new Float32Array(hairs * 9);
    for (let i = 0; i < blades.length; i += 9) {
      blades[i] = -1;
      blades[i + 3] = blades[i + 7] = 1;
    }
    geo.setAttribute('position', new T.BufferAttribute(blades, 3));
    for (const [key, {array, itemSize, normalized}] of Object.entries(attributes)) {
      const values = new array.constructor(spread(new Float32Array(array), itemSize, picks, key.startsWith('skin')));
      geo.setAttribute(key === 'position' ? 'root' : key, new T.BufferAttribute(values, itemSize, normalized));
    }
    const material = skin.material.clone();
    material.name = 'Brindle guard hairs';
    material.side = T.DoubleSide;
    material.gradientMap = furRamp;
    material.onBeforeCompile = shader => {
      shader.vertexShader = 'attribute vec3 root; varying float tip, tone;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
        vec2 noise = fract(sin(vec2(dot(root, vec3(13.4,73.9,19.1)),
          dot(root, vec3(97.2,41.1,57.3)))) * 1954.3);
        // Sweep from the crown down the back and down each leg.
        vec3 flow = vec3(root.x * 1.5, -.62, -.85);
        flow.xy += (noise - .5) * .5;
        vec3 across = normalize(cross(normal, flow) + vec3(.0001));
        vec3 comb = cross(across, normal);
        float len = (.010 + .010 * noise.x) * smoothstep(.02, .20, root.y) * (root.y > .7 ? 1. - smoothstep(.38, .62, root.z) : 1.);
        #ifdef USE_COLOR   // the vertex colour darkens towards the harness, which presses the coat flat
          len *= smoothstep(.74, .95, color.r);
        #endif
        vec3 transformed = root - normal * .001 + position.x * .0013 * across +
          position.y * len * (.93 * comb + (.26 + .16 * noise.y) * normal);
        tip = position.y;
        tone = noise.y;
      `);
      shader.fragmentShader = 'varying float tip, tone;\n' + shader.fragmentShader
        .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal);')
        .replace('#include <output_fragment>', 'outgoingLight *= .93 + clamp(tip, 0., 1.) * (.02 + .22 * tone);\n' + plush + '#include <output_fragment>');
    };
    const fur = new T.SkinnedMesh(geo, material);
    fur.name = skin.name + ' fur';
    fur.bind(skin.skeleton, skin.bindMatrix);
    fur.receiveShadow = true;
    skin.add(fur);
  }
  // The front of her face stays bare: its hair is painted, and it moves.
  for (const skin of coat) skin.name === 'Tsuki' ? groom(skin, 44000, Infinity) : groom(skin, 14000, .62);
  // Culling uses the standing pose, which loses her ears when she curls up near the edge of the view.
  hero.traverse(node => { if (node.isSkinnedMesh) node.frustumCulled = false; });

  // Match the enamel and crescent above the gate. The generator records where
  // the straps cross, so the pin rests on the webbing and moves with her chest.
  const chest = bone('chest');
  if (chest) {
    const {moonPin, leashRing} = bone('TsukiArmature').userData;
    const gold = new T.MeshPhongMaterial({color:'#ffc35c', specular:'#ffe9ad', shininess:28});
    const brooch = new T.Mesh(new T.TorusGeometry(.050,.010,8,32), gold);
    brooch.name = 'Moon pin';
    brooch.position.set(0, moonPin[0], moonPin[1]);
    brooch.rotation.x = -moonPin[2];
    const enamel = new T.Mesh(new T.CylinderGeometry(.050,.044,.022,32).rotateX(Math.PI / 2).translate(0,0,-.009),kit.glow('#154942'));
    brooch.add(enamel);
    const moon = new T.Shape();
    moon.absarc(0,0,.036,.82,Math.PI*2-.82,false);
    moon.absarc(.016,0,.0277,-1.256,1.256-Math.PI*2,true);
    const inlay = new T.Mesh(new T.ShapeGeometry(moon),kit.glow('#ffdf85'));
    inlay.position.set(.005,0,.004);
    enamel.add(inlay);
    hero.add(brooch);
    chest.attach(brooch);

    const loop = new T.Mesh(new T.TorusGeometry(.040,.007,8,24),gold);
    loop.name = 'Leash ring';
    loop.position.set(0, leashRing[0], leashRing[1]);
    loop.rotation.x = -Math.PI / 2 + leashRing[2];
    hero.add(loop);
    bone('body').attach(loop);
  }

  let current = '';
  let wasGrounded = true;
  let lastSpeed = 0;
  let peakMoveSpeed = 0;
  let prevHeading = null;
  let turnRate = 0;
  let turnLead = 0;
  let accelRate = 0;
  let pivotArc = 0;
  let pivotLead = 0;
  let reaction = '';
  let remaining = 0;
  let expressionTime = 0;
  let barking = 0;
  let squeakSide = 1;
  let wasSqueaking = false;
  let exertion = 0;
  let stare = 0, squint = 0;
  let sitQuiet = 0;
  let nextScratchAt = 4.6;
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
  let napProgress = 0, napMix = 0;
  let earSpringX = 0, earSpringVelX = 0;
  let earSpringZ = 0, earSpringVelZ = 0;
  let tailSpring = 0, tailSpringVel = 0;
  let idleLookTimer = 1.6;
  let idleLookIdx = 0;
  const idleTarget = { yaw: 0, pitch: 0, tilt: 0, earL: 0, earR: 0 };
  const idleCur = { yaw: 0, pitch: 0, tilt: 0, earL: 0, earR: 0 };
  const gesture = new T.Vector3();
  const wanted = new T.Vector3();
  const blinks = [2.04, 6.74, 7.09, 10.8];
  let wideAwake = 0;
  // The left front paw strikes at different offsets in the three baked
  // cycles. Carry its phase across gear changes instead of restarting.
  const strike = {walk: .20, trot: 0, run: .53};
  const facing = { x: 0, z: 0 };
  function fadeFor(from, to) {
    if (to === 'jump') return .08;
    if (to === 'land') return .06;
    if (to === 'brake' || to === 'turn' || to === 'rise') return .10;
    if (to === 'sit' || from === 'sit') return .24;
    if (cycles.has(from) && cycles.has(to)) return .18;
    return .15;
  }
  function play(name, fade) {
    if (name === current) return;
    const action = actions.get(name);
    if (!action) return;
    const old = actions.get(current);
    const blend = fade !== undefined ? fade : fadeFor(current, name);
    action.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).play();
    if (old && current in strike && name in strike) {
      const phase = old.time / old.getClip().duration - strike[current];
      action.time = ((1 + phase + strike[name]) % 1) * action.getClip().duration;
    }
    if (old && blend > 0) old.crossFadeTo(action, blend, false);
    else if (old) old.stop();
    current = name;
    remaining = cycles.has(name) ? 0 : action.getClip().duration;
  }
  const pivot = {rise: .32, turn: .30};
  function plantForDirection(heading, player, dt, always = false) {
    if (reducedMotion || !player.grounded) return false;
    const difference = wrapAngle(heading - player.heading);
    let started = '';
    if (current === 'sit') started = 'rise';
    else if (always ? !pivot[current] : cycles.has(current) && Math.abs(difference) > (player.speed > .6 ? 1.55 : 2.25)) started = 'turn';
    if (started) {
      play(started);
      remaining = pivot[started];
      pivotArc = difference;
      const action = actions.get(started);
      action.timeScale = action.getClip().duration / remaining;
      player.idle = 0;
    }
    if ((current !== 'rise' && current !== 'turn') || remaining <= 0) return false;
    pivotArc = difference;
    // Rotate while the forepaws are light. Use the fraction of the
    // remaining arc so a change of direction can still steer the turn.
    const duration = pivot[current];
    const left = smooth(remaining, 0, duration);
    player.heading += difference * (1 - smooth(remaining - dt, 0, duration) / left);
    return true;
  }
  // One table of moods. Each drives lids, brows, mouth, pupils, ears and head
  // together; anything left out rests at zero. Angles are in radians:
  // pitch lifts the nose, roll drops her right ear, yaw turns her nose left.
  // Ear "back" folds towards the nape and "out" lays them sideways.
  const MOODS = {
    neutral: {worry: .35, browL: .20, browR: .20},  // seen from above, flat brows look stern
    happy: {pant: .85, smile: 1, squint: .75, pitch: .10, roll: .07, back: .12, out: .38, pupil: .06, shine: .4, wag: 1},
    curious: {wide: .45, browL: 1, browR: .2, pitch: .02, roll: .40, neck: -.10, perkL: .16, perkR: .30, outR: .12, pupil: .05, gazeY: .06},
    alert: {wide: 1, browL: .8, browR: .8, down: .25, pitch: -.22, neck: .30, perkL: .34, perkR: .34, out: -.16, pupil: -.07},
    puppy: {worry: .7, browL: .6, browR: .6, smile: .45, pitch: .10, roll: .26, out: .20, wag: .5, pupil: .17, shine: 1, gazeY: .06},
    sleepy: {smile: .30, shutL: .80, shutR: .88, pitch: -.08, roll: -.16, neck: -.20, back: .36, out: .88, pupil: -.02, gazeY: -.16, breathe: 1},
    bliss: {pant: .85, smile: 1, squint: 1, shutL: 1, shutR: 1, pitch: .16, back: .34, out: .87, wag: 1},
    smug: {shutL: .15, shutR: .30, browL: 1, squint: .60, smirk: .5, pitch: .17, yaw: .26, roll: -.13, neck: .10, back: .16, outR: .22, gazeX: -.30},
  };
  const EXCITED = {...MOODS.happy, roll: 0, back: -.06, out: -.04};  // the same grin with her ears up
  const CHANNELS = ['pant', 'smile', 'smirk', 'down', 'squint', 'wide', 'worry', 'browL', 'browR', 'shutL', 'shutR', 'pitch', 'roll', 'yaw', 'neck',
    'back', 'out', 'outR', 'perkL', 'perkR', 'pupil', 'shine', 'gazeX', 'gazeY', 'wag', 'breathe'];
  const mood = Object.fromEntries(CHANNELS.map(name => [name, 0])), moodSpeed = {...mood};
  let feeling = null;
  function mixMoods(from, to, amount) {
    return Object.fromEntries(CHANNELS.map(name => [name, T.MathUtils.lerp(from?.[name] || 0, to?.[name] || 0, amount)]));
  }
  function easeMood(dt) {
    for (const name of CHANNELS) {
      const target = feeling?.[name] || 0;
      if (reducedMotion) { mood[name] = target; continue; }
      // Bones arrive with a little overshoot; lids and lips do not.
      const loose = /pitch|roll|yaw|neck|back|out|perk/.test(name), rate = loose ? 13 : 15;
      for (let left = Math.min(dt, .1); left > 1e-6; left -= 1 / 120) {
        const h = Math.min(left, 1 / 120);
        moodSpeed[name] += (rate * rate * (target - mood[name]) - 2 * (loose ? .62 : 1) * rate * moodSpeed[name]) * h;
        mood[name] += moodSpeed[name] * h;
      }
    }
  }
  function notice(kind, x, z) {
    reaction = kind;
    facing.x = x;
    facing.z = z;
  }
  // Organic non-repeating standing/seated curiosity glances (yaw, pitch, true axial head-tilt, ear radar).
  const IDLE_BEATS = [
    { yaw:  .22, pitch:  .06, tilt:  .04, earL:  .14, earR: -.08, dur: 2.8 },
    { yaw:  .00, pitch:  .03, tilt:  .00, earL:  .00, earR:  .00, dur: 2.6, mood: 'curious' },
    { yaw: -.24, pitch:  .05, tilt: -.05, earL: -.10, earR:  .16, dur: 3.1 },
    { yaw:  .00, pitch:  .00, tilt:  .00, earL:  .00, earR:  .00, dur: 2.4 },
    { yaw:  .14, pitch:  .11, tilt: -.18, earL:  .18, earR: -.05, dur: 2.5 },
    { yaw: -.16, pitch: -.05, tilt:  .06, earL:  .04, earR:  .12, dur: 2.9 },
    { yaw:  .00, pitch:  .04, tilt:  .00, earL:  .00, earR:  .00, dur: 2.2, mood: 'alert' },
    { yaw:  .26, pitch:  .02, tilt:  .12, earL:  .12, earR: -.14, dur: 3.0 },
    { yaw: -.08, pitch:  .04, tilt: -.22, earL:  .16, earR: -.06, dur: 2.6 },
  ];
  function pose(player, dt, {
    gazeYaw = 0, greeting, listening = 0, earPerk = 0, butterfly, normal, climb,
    watching = false, curious = false, excited = false, sniff = null, napping = false,
    carryingBall = false, squeak = 0, onSniff = null, onScratch = null, petting = null,
  } = {}) {
    if (dt <= 0) return;
    restorePose();
    const speed = player.speed;
    remaining = Math.max(0, remaining - dt);
    const busy = remaining > 0;
    if (reaction && Math.hypot(player.x - facing.x, player.z - facing.z) > 3.3) reaction = '';

    // Track smoothed turn rate and acceleration for spine curvature, banking, and inertia.
    if (prevHeading === null || player._teleported || dt > 0.2) {
      prevHeading = player.heading;
      turnRate = turnLead = accelRate = pivotLead = 0;
    } else {
      const rawTurn = clamp(wrapAngle(player.heading - prevHeading) / dt, -6.5, 6.5);
      const rawAccel = clamp((speed - lastSpeed) / dt, -14, 14);
      turnRate += (rawTurn - turnRate) * (1 - Math.exp(-10 * dt));
      turnLead += (rawTurn - turnLead) * (1 - Math.exp(-15 * dt));
      accelRate += (rawAccel - accelRate) * (1 - Math.exp(-9 * dt));
      prevHeading = player.heading;
    }

    if (speed > .45) {
      peakMoveSpeed = Math.max(peakMoveSpeed * Math.exp(-1.2 * dt), speed);
    }

    const wantNap = Boolean(napping && player.grounded && speed < .45 && !greeting && !carryingBall && barking <= 0);
    let next = 'idle';
    if (!player.grounded) next = 'jump';
    else if (climb) next = climb.up ? 'run' : 'trot';
    else if (!wasGrounded) next = 'land';
    else if (current === 'land' && busy && speed < .5) next = 'land';
    else if (speed > .45) {
      // Hysteresis keeps gaits steady instead of fluttering at speed boundaries.
      if (current === 'walk') next = speed > 2.25 ? 'trot' : 'walk';
      else if (current === 'trot') next = speed < 1.85 ? 'walk' : speed > 4.95 ? 'run' : 'trot';
      else if (current === 'run') next = speed < 4.50 ? 'trot' : 'run';
      else next = speed < 2.05 ? 'walk' : speed < 4.85 ? 'trot' : 'run';
    } else if (reaction) {
      next = reaction;
      reaction = '';
    } else if (current === 'sniff' && !busy) next = 'discover';
    else if (busy) next = current;
    else if (lastSpeed > .45 && peakMoveSpeed > 2.35) {
      next = 'brake';
      peakMoveSpeed = 0;
    } else if (wantNap || greeting || petting || player.idle > 3) next = 'sit';
    if (speed <= .45 && next !== 'brake') peakMoveSpeed = 0;

    play(next, reducedMotion ? 0 : undefined);
    const playing = actions.get(current);
    if (playing) {
      if (climb && (current === 'trot' || current === 'run')) {
        playing.timeScale = climb.up ? 1.55 : 1.15;
      } else if (current === 'walk' || current === 'trot' || current === 'run') {
        const stride = strides[current];
        playing.timeScale = Math.max(.42, speed * playing.getClip().duration / stride);
      }
      if (reducedMotion) {
        playing.time = cycles.has(current) ? 0 : playing.getClip().duration * .85;
        mixer.update(0);
      } else {
        mixer.update(dt);
      }
    }
    for (const {node, rotation, position} of basePose) {
      rotation.copy(node.quaternion);
      position.copy(node.position);
    }
    layered = true;
    expressionTime += dt;
    const t = expressionTime;
    barking = Math.max(0, barking - dt);
    const woof = (!carryingBall && barking > 0) ? Math.sin(Math.PI * Math.sqrt(1 - barking / BARK)) : 0;
    const barkU = (!carryingBall && barking > 0) ? (1 - barking / BARK) : 0;
    const barkAntic = (!reducedMotion && !carryingBall && barking > 0 && barkU < .16) ? Math.sin(Math.PI * barkU / .16) : 0;
    const lift = reducedMotion ? 0 : woof;
    const sq = (carryingBall && !reducedMotion) ? squeak : 0;
    if (sq > .08 && !wasSqueaking) squeakSide = -squeakSide;
    wasSqueaking = sq > .08;

    // ---------- expressive Frenchie bark & ball squeak (keep paws grounded) ----------
    if (lift > 0 || barkAntic > 0) {
      turnBone(rig.neck, .20 * lift - .07 * barkAntic, 0, 0);
      turnBone(rig.head, .06 * lift - .05 * barkAntic, .04 * lift, 0);
      const earKick = .44 * lift - .06 * barkAntic;
      rig.earL?.rotateX(earKick);
      rig.earR?.rotateX(earKick);
      rig.earL?.rotateZ(-.05 * lift);
      rig.earR?.rotateZ(.05 * lift);
      rig.eartipL?.rotateX(.10 * lift);
      rig.eartipR?.rotateX(.10 * lift);
      rig.jowlL?.rotateX(.18 * lift);
      rig.jowlR?.rotateX(.18 * lift);
      turnBone(rig.tail, .26 * lift, 0, Math.sin(barkU * Math.PI * 4) * .28 * lift);
    }
    if (sq > 0) {
      turnBone(rig.neck, .16 * sq, .08 * sq * squeakSide, .08 * sq * squeakSide);
      turnBone(rig.head, .18 * sq, .22 * sq * squeakSide, .10 * sq * squeakSide);
      rig.earL?.rotateX(.20 * sq);
      rig.earR?.rotateX(.20 * sq);
      rig.earL?.rotateZ(-.12 * sq);
      rig.earR?.rotateZ(.12 * sq);
      rig.eartipL?.rotateX(.08 * sq);
      rig.eartipR?.rotateX(.08 * sq);
      rig.jowlL?.rotateX(.14 * sq);
      rig.jowlR?.rotateX(.14 * sq);
    }
    if (carryingBall) {
      rig.jaw.rotateX(.36 - .24 * sq);
    } else {
      rig.jaw.rotateX(.24 * woof);
    }
    if (earPerk) {
      for (const ear of rig.ears) ear.rotateX(.32 * earPerk);
    }

    // She grins at the visitor with half an ear on the butterfly, turns to it
    // with a lifted chin as it clears her ears, then returns. Her feet stay planted.
    const flutter = greeting && butterfly && !reducedMotion ? 1 - smooth(t, 4.9, 6.0) : 0;
    const interest = flutter * smooth(t, 2.7, 3.5);
    // Her eyes find the butterfly just before her head follows.
    const track = greeting && butterfly && !reducedMotion ? smooth(t, 2.5, 3.0) * (1 - smooth(t, 4.9, 5.7)) : 0;
    if (track) fixation.set(.22 * Math.tanh(butterfly.x * 1.86),
      .14 * Math.tanh((butterfly.y - 1.13) * 3)).multiplyScalar(track);
    else fixation.set(0, 0);

    const tilt = reducedMotion ? .21 : .18 + .09 * Math.cos(t * 1.6);
    wanted.set(0, greeting ? tilt - .21 * interest : 0, greeting ? gazeYaw : 0);
    if (flutter) {
      wanted.x = -interest * (butterfly.y - .95) * .36;
      wanted.z += flutter * Math.max(interest, .5 * smooth(t, .72, 1.6)) * Math.atan2(butterfly.x, 1.84);
      rig.ears[1].rotateX(-.19 * interest);
    }
    // Ease out of the greeting even if a first step interrupts it.
    gesture.lerp(wanted, reducedMotion ? 1 : 1 - Math.exp(-13 * dt));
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
        turnBone(rig.chest, .14 * arc, 0, 0);
        turnBone(rig.neck, .22 * arc, 0, 0);
        turnBone(rig.head, .10 * arc, 0, 0);
        for (const ear of rig.ears) ear.rotateX(.18 * arc);
        turnBone(rig.tail, -.22 * arc, 0, Math.sin(t * 18) * .25 * arc);
      } else {
        turnBone(rig.chest, -.12 * arc, 0, 0);
        turnBone(rig.neck, -.22 * arc, 0, 0);
        for (const ear of rig.ears) ear.rotateX(-.14 * arc);
        turnBone(rig.tail, .22 * arc, 0, 0);
      }
    }

    // ---------- nap pose ----------
    let walkSniffYaw = 0;
    let lookMood = '';
    let idleEyeLeadX = 0;
    let idleEyeLeadY = 0;
    const isNappingNow = wantNap && current === 'sit' && remaining <= 0;
    napProgress = reducedMotion ? Number(isNappingNow)
      : clamp(napProgress + dt / (isNappingNow ? .78 : -.28), 0, 1);
    napMix = smooth(napProgress, 0, 1);

    // ---------- expressive lifelike dog motion (disabled under reducedMotion) ----------
    if (!reducedMotion) {
      const moving = current === 'walk' || current === 'trot' || current === 'run';
      const moveFactor = smooth(speed, .35, 1.5);
      const turnLeft = -turnRate;
      const leadLeft = -turnLead;
      const perkActive = earPerk > .01 || Math.abs(listening) > .02;

      // 1. Spine C-curve, subtle banking & head-lead into turns + acceleration weight transfer.
      // Keep spine turning in horizontal yaw and banking subtle so planted IK paws stay grounded.
      if (moving && !climb && player.grounded && moveFactor > .01) {
        const curve = clamp(turnLeft * .075, -.18, .18) * moveFactor;
        const bank = clamp(-turnLeft * .018 * smooth(speed, 1.4, 5.5), -.045, .045);
        turnBone(rig.body, 0, bank, 0);
        turnBone(rig.chest, 0, 0, curve * .85);
        turnBone(rig.pelvis, 0, 0, -curve * 1.05);
        const freeHead = (1 - smooth(Math.abs(gazeYaw), .04, .18)) * (1 - sniffMix);
        const hLead = clamp(leadLeft * .15, -.36, .36) * moveFactor * freeHead;
        turnBone(rig.neck, 0, -hLead * .14, hLead * .46);
        turnBone(rig.head, 0, -hLead * .22, hLead * .54);
        const surge = clamp(accelRate * .014, -.12, .12);
        turnBone(rig.neck, -surge * .45, 0, 0);
        turnBone(rig.head, -surge * .25, 0, 0);
        if (!perkActive) {
          const speedWind = smooth(speed, 2.2, 6.0);
          rig.earL?.rotateX(-0.10 * speedWind - 0.55 * surge);
          rig.earR?.rotateX(-0.10 * speedWind - 0.55 * surge);
          rig.earL?.rotateZ(-0.14 * speedWind + clamp(turnLeft * .03, -.08, .08));
          rig.earR?.rotateZ( 0.14 * speedWind + clamp(turnLeft * .03, -.08, .08));
        }
      }

      // 1b. Smoothed directional anticipation during pivots (`turn` / `rise`, no snap on reversal).
      {
        const dur = pivot[current] || .3;
        const pivotTarget = ((current === 'turn' || current === 'rise') && busy)
          ? clamp(-pivotArc / .85, -1, 1) * Math.sin(Math.PI * clamp(remaining / dur, 0, 1))
          : 0;
        const maxStep = 3.5 * dt;
        pivotLead += clamp((pivotTarget - pivotLead) * (1 - Math.exp(-10 * dt)), -maxStep, maxStep);
        if (Math.abs(pivotLead) < .002 && Math.abs(pivotTarget) < .002) pivotLead = 0;
        if (Math.abs(pivotLead) > .002) {
          const k = pivotLead;
          turnBone(rig.body, 0, -.035 * k, 0);
          turnBone(rig.chest, 0, 0, .12 * k);
          turnBone(rig.pelvis, 0, 0, -.10 * k);
          turnBone(rig.neck, .04 * Math.abs(k), -.05 * k, .22 * k);
          turnBone(rig.head, .03 * Math.abs(k), -.07 * k, .26 * k);
        }
      }

      // 1c. Airborne arc pitch (nose up rising, paws reaching downward falling).
      if (!player.grounded) {
        const airPitch = clamp((player.vy || 0) * .028, -.20, .24);
        turnBone(rig.body, airPitch, 0, 0);
        turnBone(rig.neck, -airPitch * .45, 0, 0);
        rig.earL?.rotateX(-.22 - airPitch * .55);
        rig.earR?.rotateX(-.22 - airPitch * .55);
        rig.eartipL?.rotateX(-.25);
        rig.eartipR?.rotateX(-.25);
      } else if (current === 'land' && busy) {
        const landU = 1 - remaining / (actions.get('land')?.getClip().duration || .83);
        const flap = Math.sin(Math.PI * clamp(landU / .45, 0, 1));
        rig.earL?.rotateX(.20 * flap);
        rig.earR?.rotateX(.20 * flap);
        rig.eartipL?.rotateX(.28 * flap);
        rig.eartipR?.rotateX(.28 * flap);
      }

      // 2. Runtime secondary spring for ears, eartips, jowls & tail driven by input accelerations.
      {
        const subDt = Math.min(dt, .05);
        const driveX = clamp(-accelRate * .055, -1.4, 1.4);
        const driveZ = clamp(turnLeft * .085, -1.2, 1.2);
        const omega = 24;
        const damp = .34;
        earSpringVelX += (omega * omega * (driveX - earSpringX) - 2 * damp * omega * earSpringVelX) * subDt;
        earSpringX = clamp(earSpringX + earSpringVelX * subDt, -.28, .28);
        earSpringVelZ += (omega * omega * (driveZ - earSpringZ) - 2 * damp * omega * earSpringVelZ) * subDt;
        earSpringZ = clamp(earSpringZ + earSpringVelZ * subDt, -.24, .24);
        const tOmega = 18;
        const tDrive = clamp(-turnLeft * .14, -.45, .45);
        tailSpringVel += (tOmega * tOmega * (tDrive - tailSpring) - 2 * .32 * tOmega * tailSpringVel) * subDt;
        tailSpring = clamp(tailSpring + tailSpringVel * subDt, -.42, .42);

        const earScale = perkActive ? 0 : (1 - napMix);
        if (earScale > .01) {
          rig.earL?.rotateX(earSpringX * .38 * earScale);
          rig.earR?.rotateX(earSpringX * .38 * earScale);
          rig.eartipL?.rotateX(earSpringX * .62 * earScale);
          rig.eartipR?.rotateX(earSpringX * .62 * earScale);
          rig.earL?.rotateZ(earSpringZ * .45 * earScale);
          rig.earR?.rotateZ(earSpringZ * .45 * earScale);
        }
        rig.jowlL?.rotateX(earSpringX * .30 * (1 - napMix));
        rig.jowlR?.rotateX(earSpringX * .30 * (1 - napMix));
      }

      // 3. Idle seated behind-the-ear scratch + genuine axial dog head-shake.
      const seated = napMix < .05 && current === 'sit' && !busy && (petting || !carryingBall) && barking <= 0 && player.grounded && speed < .35;
      const canScratch = seated && (petting ? scratch : !wantNap && !perkActive && !greeting && !watching && Math.abs(gazeYaw) < .05);
      if (canScratch) {
        sitQuiet += dt;
        if (!scratch && sitQuiet >= nextScratchAt) {
          triggerScratch(-lastScratchSide);
          nextScratchAt = sitQuiet + 12.0 + ((t * 3.7) % 5.0);
        }
      } else {
        sitQuiet = 0;
        nextScratchAt = 4.6;
        scratch = null;
        lastScratchBeat = -1;
      }
      if (scratch) {
        scratch.t += dt;
        if (scratch.t >= scratch.duration) {
          scratch = null;
          afterFlick = .52;
          lastScratchBeat = -1;
        }
      }
      if (scratch) {
        activeScratchSide = scratch.side;
        const env = smooth(scratch.t, 0, .46) * (1 - smooth(scratch.t, 2.28, 2.85));
        scratchWeight += (env - scratchWeight) * (1 - Math.exp(-18 * dt));
        const pumpEnv = smooth(scratch.t, .44, .64) * (1 - smooth(scratch.t, 2.10, 2.28));
        const pumpCycles = Math.max(0, scratch.t - .44) * 5.8;
        scratchPump = Math.sin(pumpCycles * Math.PI * 2) * pumpEnv;
        if (pumpEnv > .5) {
          const beat = Math.floor(pumpCycles);
          if (beat !== lastScratchBeat) {
            lastScratchBeat = beat;
            if (onScratch) onScratch();
          }
        }
      } else {
        scratchWeight *= Math.exp(-20 * dt);
        if (scratchWeight < .002) scratchWeight = 0;
        scratchPump *= Math.exp(-20 * dt);
      }
      if (scratchWeight > .002) {
        const s = activeScratchSide;
        const tag = s < 0 ? 'R' : 'L';
        const opp = s < 0 ? 'L' : 'R';
        const e = scratchWeight;
        const pump = scratchPump;
        // Keep chest & pelvis neutral so all three supporting paws stay nailed to y=0,
        // while neck & head lean sideways into the scratching hind paw right behind the ear.
        // Under a hand she only nods along, so her face stays in view.
        const bend = petting ? .25 * e : e;
        turnBone(rig.neck, -.60 * bend, -s * .34 * bend, s * .66 * bend);
        turnBone(rig.head, (-.24 - .04 * pump) * bend, -s * .44 * bend, s * .34 * bend);
        rig['ear' + tag]?.rotateX((-.34 - .16 * pump) * e);
        rig['ear' + tag]?.rotateZ(s * .26 * e);
        rig['eartip' + tag]?.rotateX(-.24 * pump * e);
        rig['ear' + opp]?.rotateX(.10 * e);
        rig['thigh' + tag]?.rotateX((-.22 - .16 * pump) * e);
        rig['thigh' + tag]?.rotateY(s * .58 * e);
        rig['thigh' + tag]?.rotateZ(-s * .28 * e);
        rig['shin' + tag]?.rotateX((-2.62 + .34 * pump) * e);
        rig['hindfoot' + tag]?.rotateX((1.42 - .24 * pump) * e);
        rig['hindtoes' + tag]?.rotateX((.34 + .14 * pump) * e);
      }
      if (afterFlick > 0) {
        afterFlick = Math.max(0, afterFlick - dt);
        const flickEnv = Math.sin((afterFlick / .52) * Math.PI);
        const shake = Math.sin(afterFlick * 44) * flickEnv;
        const shakeLag = Math.sin(afterFlick * 44 - .85) * flickEnv;
        turnBone(rig.neck, .04 * flickEnv, shake * .24, 0);
        turnBone(rig.head, .04 * flickEnv, shake * .36, 0);
        rig.earL?.rotateZ(shakeLag * .32);
        rig.earR?.rotateZ(shakeLag * .32);
        rig.earL?.rotateX(shakeLag * .18);
        rig.earR?.rotateX(-shakeLag * .18);
        rig.eartipL?.rotateZ(shakeLag * .42);
        rig.eartipR?.rotateZ(shakeLag * .42);
        rig.jowlL?.rotateX(shakeLag * .22);
        rig.jowlR?.rotateX(-shakeLag * .22);
      }

      // 4. Living panting & organic non-repetitive idle/sit curiosity (baked IK owns ribcage).
      const isCalmPose = (current === 'idle' || current === 'sit') && !busy && napMix < .15;
      if (isCalmPose) {
        const calm = (1 - scratchWeight) * (1 - napMix);
        const slowBreath = Math.sin(t * 2.7);
        const pantPulse = Math.sin(t * 15.2) * exertion;
        turnBone(rig.neck, (-slowBreath * .018 - pantPulse * .020) * calm, 0, 0);
        turnBone(rig.head, (slowBreath * .012 + pantPulse * .016) * calm, 0, 0);
        if (!carryingBall && barking <= 0 && exertion > .12) {
          rig.jaw?.rotateX((.10 + .06 * Math.sin(t * 15.2)) * exertion * calm);
        }
        if (!perkActive && !petting) {
          const radarL = smooth(Math.cos(t * 1.17), .90, 1) * .28;
          const radarR = smooth(Math.cos(t * .83 + 2.3), .91, 1) * .28;
          rig.earL?.rotateY(-radarL * calm);
          rig.earR?.rotateY( radarR * calm);
          rig.earL?.rotateX(.10 * radarL * calm);
          rig.earR?.rotateX(.10 * radarR * calm);
        }
      }
      const canCuriosityLook = isCalmPose && !petting && !wantNap && !perkActive && !greeting && !watching && scratchWeight < .04 && afterFlick <= 0 && barking <= 0 && Math.abs(gazeYaw) < .05;
      if (canCuriosityLook) {
        idleLookTimer -= dt;
        if (idleLookTimer <= 0) {
          idleLookIdx = (idleLookIdx + 1) % IDLE_BEATS.length;
          const beat = IDLE_BEATS[idleLookIdx];
          const curiosityBoost = curious ? 1.25 : 1.0;
          idleTarget.yaw = beat.yaw * curiosityBoost;
          idleTarget.pitch = beat.pitch * curiosityBoost;
          idleTarget.tilt = beat.tilt * curiosityBoost;
          idleTarget.earL = beat.earL;
          idleTarget.earR = beat.earR;
          idleLookTimer = beat.dur + ((t * 1.37) % 1.4);
        }
      } else {
        idleTarget.yaw = idleTarget.pitch = idleTarget.tilt = idleTarget.earL = idleTarget.earR = 0;
        if (!isCalmPose) idleLookTimer = 1.4;
      }
      lookMood = canCuriosityLook ? IDLE_BEATS[idleLookIdx].mood : '';
      const lookEase = 1 - Math.exp(-(canCuriosityLook ? 4.8 : 11) * dt);
      const earEase = 1 - Math.exp(-(canCuriosityLook ? 8.5 : 14) * dt);
      idleCur.yaw += (idleTarget.yaw - idleCur.yaw) * lookEase;
      idleCur.pitch += (idleTarget.pitch - idleCur.pitch) * lookEase;
      idleCur.tilt += (idleTarget.tilt - idleCur.tilt) * lookEase;
      idleCur.earL += (idleTarget.earL - idleCur.earL) * earEase;
      idleCur.earR += (idleTarget.earR - idleCur.earR) * earEase;
      if (!perkActive && (Math.abs(idleCur.yaw) > .002 || Math.abs(idleCur.pitch) > .002 || Math.abs(idleCur.tilt) > .002)) {
        turnBone(rig.neck, idleCur.pitch * .42, idleCur.tilt * .26, idleCur.yaw * .42);
        turnBone(rig.head, idleCur.pitch * .58, idleCur.tilt * .74, idleCur.yaw * .58);
        idleEyeLeadX = clamp((idleTarget.yaw - idleCur.yaw) * .55 + idleCur.yaw * .30, -.26, .26);
        idleEyeLeadY = clamp((idleTarget.pitch - idleCur.pitch) * .40 + idleCur.pitch * .20, -.12, .12);
      }
      if (!perkActive && (Math.abs(idleCur.earL) > .002 || Math.abs(idleCur.earR) > .002)) {
        rig.earL?.rotateY(-idleCur.earL * .75);
        rig.earR?.rotateY( idleCur.earR * .75);
        rig.earL?.rotateX(idleCur.earL * .45);
        rig.earR?.rotateX(idleCur.earR * .45);
        rig.earL?.rotateZ(-Math.max(0, -idleCur.tilt) * .35);
        rig.earR?.rotateZ( Math.max(0,  idleCur.tilt) * .35);
      }

      // 5. Joyful upper-body zest during brisk trot/run/excitement (paws stay 100% IK-grounded!).
      const pranceTarget = (!climb && player.grounded)
        ? (current === 'run' ? 1.0 : current === 'trot' ? (excited ? .72 : carryingBall ? .58 : .38) : 0)
        : 0;
      pranceMix += (pranceTarget - pranceMix) * (1 - Math.exp(-8 * dt));
      if (pranceMix > .005 && playing) {
        const dur = playing.getClip().duration || 1;
        const p = (((playing.time % dur) + dur) % dur) / dur;
        const w = pranceMix;
        const zest = excited ? 1.35 : carryingBall ? 1.15 : .85;
        const beat = Math.sin(p * Math.PI * 2);
        const dbl = Math.sin(p * Math.PI * 4 - .4);
        turnBone(rig.neck, (.055 + .035 * dbl) * w * zest * (1 - sniffMix), 0, 0);
        turnBone(rig.head, .025 * dbl * w * zest * (1 - sniffMix), beat * .055 * w * zest * (1 - sniffMix), 0);
        if (!perkActive) {
          rig.earL?.rotateX((Math.sin(p * Math.PI * 2 - .75) * .16 - .05) * w * zest);
          rig.earR?.rotateX((Math.sin(p * Math.PI * 2 - .90) * .16 - .05) * w * zest);
          rig.earL?.rotateZ(-.10 * w * zest);
          rig.earR?.rotateZ( .10 * w * zest);
          rig.eartipL?.rotateX(Math.sin(p * Math.PI * 2 - 1.15) * .22 * w * zest);
          rig.eartipR?.rotateX(Math.sin(p * Math.PI * 2 - 1.30) * .22 * w * zest);
        }
        rig.jowlL?.rotateX(Math.sin(p * Math.PI * 2 - .9) * .12 * w * zest);
        rig.jowlR?.rotateX(Math.sin(p * Math.PI * 2 - .9) * .12 * w * zest);
      }

      // 6. Curious on-the-move sniffing (hidden biscuits, flowers, signposts, grass).
      const canSniff = !climb && !greeting && !watching && barking <= 0 && (current === 'walk' || current === 'trot') && sniff && sniff.strength > 0;
      const sniffTarget = canSniff ? sniff.strength : 0;
      sniffMix += (sniffTarget - sniffMix) * (1 - Math.exp(-(sniffTarget > sniffMix ? 7 : 11) * dt));
      if (canSniff) {
        const wantYaw = clamp(sniff.yaw || 0, -.62, .62);
        sniffYaw += (wantYaw - sniffYaw) * (1 - Math.exp(-9 * dt));
        sniffKind = sniff.kind || 'scent';
      } else {
        sniffYaw *= Math.exp(-9 * dt);
        if (sniffMix < .02) sniffKind = '';
      }
      const isSniffingNow = sniffMix > .35;
      if (isSniffingNow && !wasSniffing && onSniff) onSniff();
      wasSniffing = isSniffingNow;
      if (sniffMix > .01) {
        const sb = sniffMix;
        // Pure horizontal chest yaw keeps planted forepaws grounded while neck & head dip to the scent.
        turnBone(rig.chest, 0, 0, clamp(sniffYaw * .14, -.09, .09) * sb);
        turnBone(rig.neck, (-.46 - .05 * Math.sin(t * 17)) * sb, 0, 0);
        turnBone(rig.head, (-.24 - .06 * Math.sin(t * 17 + .4)) * sb, Math.sin(t * 6.5) * .08 * sb, 0);
        walkSniffYaw = (sniffYaw + Math.sin(t * 6.8) * .09) * sb;
        rig.earL?.rotateX(.18 * sb);
        rig.earR?.rotateX(.18 * sb);
        rig.jowlL?.rotateX(Math.sin(t * 24) * .08 * sb);
        rig.jowlR?.rotateX(Math.sin(t * 24) * .08 * sb);
      }

      // 7. Whole-dog Frenchie stubby-tail & wiggle-butt + perky alert ears when watching/excited.
      let wagAmp = 0;
      let wagFreq = 12;
      let wiggleRump = 0;
      if (napMix < .1) {
        if (excited || mood.wag > .1 || current === 'discover' || sq > 0) {
          wagAmp = sq > 0 ? .52 : .46;
          wagFreq = sq > 0 ? 23 : 21;
          wiggleRump = sq > 0 ? 1.0 : .85;
        } else if (carryingBall) {
          wagAmp = .38; wagFreq = 18; wiggleRump = .55;
        } else if (pranceMix > .1) {
          wagAmp = .36 * pranceMix; wagFreq = 18; wiggleRump = .45 * pranceMix;
        } else if (sniffMix > .1) {
          wagAmp = (sniffKind === 'biscuit' ? .44 : .26) * sniffMix;
          wagFreq = sniffKind === 'biscuit' ? 20 : 15;
          wiggleRump = (sniffKind === 'biscuit' ? .65 : .25) * sniffMix;
        } else if (greeting) {
          wagAmp = .30; wagFreq = 15; wiggleRump = .40;
        } else if (current === 'sit' && !busy && scratchWeight < .1) {
          wagAmp = .16 * (.5 + .5 * Math.sin(t * .9)); wagFreq = 12;
        } else if (current === 'idle' && !busy) {
          wagAmp = .10 * (.5 + .5 * Math.sin(t * .75)); wagFreq = 10;
        }
      }
      if (wagAmp > .005 || Math.abs(tailSpring) > .005) {
        const wag = Math.sin(t * wagFreq);
        turnBone(rig.tail, .10 * wiggleRump, 0, wag * wagAmp + tailSpring * (1 - napMix));
        if (wiggleRump > .05 && current !== 'sit' && scratchWeight < .05) {
          turnBone(rig.pelvis, 0, 0, wag * .085 * wiggleRump);
        }
      }
      if (!perkActive && napMix < .05 && scratchWeight < .05) {
        if (watching && !greeting) {
          rig.earL?.rotateX(.14);
          rig.earR?.rotateX(.14);
        }
      }
    }

    // ---------- mood: neck, head and ears move as one gesture ----------
    // Left to herself she nods before a nap, struts with her ball, beams at a visitor,
    // lights up at a find, and lets each idle glance reach her face.
    feeling = wantNap || (player.quiet > 26 && !scratch && !reducedMotion) ? MOODS.sleepy
      : carryingBall ? MOODS.smug
      : napMix > .1 || speed > .45 ? null
      : greeting ? (interest > .3 ? null : MOODS.happy)
      : excited && !busy && !reducedMotion ? EXCITED
      : MOODS[lookMood || 'neutral'];
    if (petting) {
      // She looks round at the visitor and leans into the hand, but keeps hold of her ball.
      // As the pat wears off her eyes open, then her smile gives way to a tilted head asking for more.
      const {yaw, lean, left} = petting, {bliss, puppy} = MOODS;
      const asking = reducedMotion ? Number(left < 3.5) : 1 - smooth(left, 2.7, 3.5);
      const petted = mixMoods({...bliss, pant: carryingBall ? 0 : bliss.pant, yaw, roll: -.30 * lean}, {...puppy, yaw}, asking);
      if (left < 3.5) petted.shutL = petted.shutR = 0;
      feeling = reducedMotion ? petted : mixMoods(feeling, petted, smooth(left, 0, .5));
    }
    easeMood(dt);
    {
      const still = reducedMotion ? 0 : 1;
      const breath = still * Math.sin(t * 1.9) * mood.breathe;
      const bob = still * Math.sin(t * 15) * mood.wag;
      turnBone(rig.neck, mood.neck + .030 * breath, mood.roll * .3, mood.yaw * .4);
      turnBone(rig.head, mood.pitch + .025 * breath + .012 * bob, mood.roll * .7, mood.yaw * .6);
      turnBone(rig.earL, mood.back - mood.perkL, -mood.out, 0);
      turnBone(rig.earR, mood.back - mood.perkR, mood.out + mood.outR, 0);
      turnBone(rig.eartipL, mood.back * .3 - mood.perkL * .3, -mood.out * .2, 0);
      turnBone(rig.eartipR, mood.back * .3 - mood.perkR * .3, mood.out * .2 + mood.outR * .5, 0);
    }
    if (!track && !reducedMotion) fixation.set(idleEyeLeadX, idleEyeLeadY);
    fixation.x += mood.gazeX;
    fixation.y += mood.gazeY;
    eyeUniforms.pupil.value = PUPIL + mood.pupil + .05 * woof;
    eyeUniforms.shine.value = mood.shine;
    eyes.lerp(fixation, reducedMotion ? 1 : 1 - Math.exp(-26 * dt));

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
    // Blend last so gaze and idle gestures cannot lift her head off the ground.
    if (napMix) {
      for (const {node, rotation, position} of napPose) {
        node.quaternion.slerp(rotation, napMix);
        node.position.lerp(position, napMix);
      }
      // Roll over the planted paws instead of cutting straight through the floor.
      if (rig.body) rig.body.position.z += .24 * Math.sin(Math.PI * napMix);
      if (!reducedMotion) turnBone(rig.chest, 0, .016 * Math.sin(t * 1.45) * napMix);
    }
    // Quick close and slower opening. An occasional double blink breaks
    // the rhythm of the idle loop. No blink starts while she asks for another pat, or just after.
    if (petting?.left < 3.5) wideAwake = t + .5;
    const phase = t % 11.8;
    let blink = 0;
    if (!reducedMotion) for (const at of blinks) if (t - phase + at - .084 > wideAwake) {
      blink += smooth(phase - at, -.084, -.015) * (1 - smooth(phase - at, .025, .145));
    }
    blink = Math.min(1, Math.max(blink, napMix));
    const look = current === 'discover' || current === 'sniff';
    const effort = current === 'run' ? .88 : current === 'trot' ? .48 : 0;
    exertion += (effort - exertion) * (reducedMotion ? 1 : 1 - Math.exp(-(effort > exertion ? 6 : .85) * dt));
    // Close her mouth in concentration, then greet the visitor again.
    const smile = greeting ? (1 - interest) * (reducedMotion ? .82 : .82 + .07 * Math.sin(t * 9)) : 0;
    let pant = Math.max(smile, exertion * (reducedMotion ? 1 : .89 + .11 * Math.sin(t * 15)));
    if (!reducedMotion) {
      pant = Math.max(pant, pranceMix * .62, excited ? .55 : 0);
      pant *= 1 - .65 * sniffMix;
    }
    if (carryingBall) pant *= .25;
    pant *= 1 - napMix * .9;
    const jowlVal = Math.max(smile, pant * .72, carryingBall ? .45 : 0,
      reducedMotion ? 0 : scratchWeight * .42,
      reducedMotion ? 0 : pranceMix * .52,
      reducedMotion ? 0 : sq * .85) * (1 - napMix * .85);
    const attentiveVal = Math.max(look ? .81 : climb?.up ? .85 : interest * .9,
      reducedMotion ? 0 : sniffMix * .78,
      reducedMotion ? 0 : watching ? .55 : 0) * (1 - napMix);
    const squintVal = Math.max(current === 'land' ? .56 : smile * .55,
      reducedMotion ? 0 : scratchWeight * .72,
      reducedMotion ? 0 : sq * .42,
      napMix * .35);
    const held = value => petting ? 0 : value;
    const wide = Math.max(held(attentiveVal), mood.wide);
    const shutL = Math.min(1, Math.max(blink, mood.shutL)), shutR = Math.min(1, Math.max(blink, mood.shutR));
    const eased = {Pant: Math.max(held(pant), mood.pant), JowlLift: Math.max(held(jowlVal), mood.smile)};
    // The bark snaps the face open without easing, then the blend relaxes it.
    const snap = {Pant: woof * .8, JowlLift: woof * .7};
    const blend = reducedMotion ? 1 : 1 - Math.exp(-12 * dt);
    stare = Math.max(stare + (wide - stare) * blend, woof * .9);
    squint += (Math.max(held(squintVal), mood.squint) - squint) * blend;
    // Shut lids share one seam, so a stare lets go of them and a smile hands over to Beam.
    const open = 1 - Math.max(shutL, shutR);
    // Lids ride the globe: the arc shape carries them over the bulge between
    // open and shut. A closing lid also lets go of the brow that held it wide.
    const direct = {Blink_L: shutL, Blink_R: shutR, BlinkArc_L: 4 * shutL * (1 - shutL), BlinkArc_R: 4 * shutR * (1 - shutR),
      Attentive: stare * open, Squint: squint * open,
      Beam: mood.squint * Math.min(shutL, shutR), Worry: mood.worry * (1 - blink), Smirk: mood.smirk, MouthDown: mood.down,
      BrowUp_L: Math.max(mood.browL, held(.5 * stare)), BrowUp_R: Math.max(mood.browR, held(.5 * stare))};
    for (const face of faces) {
      const morphs = face.morphTargetDictionary, weights = face.morphTargetInfluences;
      for (const name in direct) if (name in morphs) weights[morphs[name]] = direct[name];
      for (const name in eased) if (name in morphs) {
        const index = morphs[name];
        weights[index] += (eased[name] - weights[index]) * blend;
        if (woof > 0) weights[index] = Math.max(weights[index], snap[name]);
      }
      // The tongue arcs over her lower lip on its way out.
      if ('PantArc' in morphs) weights[morphs.PantArc] = 4 * weights[morphs.Pant] * (1 - weights[morphs.Pant]);
    }
    lastSpeed = speed;
    wasGrounded = player.grounded;
  }
  function bark() {
    barking = BARK;
  }
  function triggerScratch(side) {
    if (reducedMotion || current !== 'sit' || remaining > 0 || scratch) return false;
    activeScratchSide = lastScratchSide = side;
    scratch = {side, t: 0, duration: 2.85};
    lastScratchBeat = -1;
    return true;
  }
  function reset(seated = false) {
    restorePose();
    eyes.set(0, 0);
    gesture.set(0, 0, 0);
    barking = exertion = stare = squint = 0;
    wasSqueaking = false;
    squeakSide = 1;
    sitQuiet = 0;
    nextScratchAt = 4.6;
    scratch = null;
    scratchWeight = scratchPump = afterFlick = pranceMix = sniffMix = sniffYaw = napProgress = napMix = 0;
    peakMoveSpeed = turnRate = turnLead = accelRate = pivotArc = pivotLead = 0;
    earSpringX = earSpringVelX = earSpringZ = earSpringVelZ = tailSpring = tailSpringVel = 0;
    prevHeading = null;
    for (const name of CHANNELS) mood[name] = moodSpeed[name] = 0;
    eyeUniforms.pupil.value = PUPIL;
    eyeUniforms.shine.value = 0;
    idleLookTimer = 1.6;
    idleLookIdx = 0;
    idleTarget.yaw = idleTarget.pitch = idleTarget.tilt = idleTarget.earL = idleTarget.earR = 0;
    idleCur.yaw = idleCur.pitch = idleCur.tilt = idleCur.earL = idleCur.earR = 0;
    sniffKind = '';
    wasSniffing = false;
    lastScratchBeat = -1;
    mixer.stopAllAction();
    current = reaction = '';
    remaining = expressionTime = wideAwake = lastSpeed = 0;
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
  // A visitor can pet whatever shows of her. Beads lie just under her skin, one to each
  // 5 cm of it, and ride the joint that moves it most, so they fit any pose or new sculpt.
  const BEAD = .045, beads = new Map(), bead = new T.Vector3(), inward = new T.Vector3(), four = new T.Vector4();
  hero.traverse(skin => {
    if (!skin.isSkinnedMesh || skin.name.endsWith(' fur')) return;
    const {position, normal, skinIndex, skinWeight} = skin.geometry.attributes, {bones, boneInverses} = skin.skeleton;
    for (let i = 0; i < position.count; i++) {
      bead.fromBufferAttribute(position, i);
      const cell = Math.round(bead.x * 20) + 100 * (Math.round(bead.y * 20) + 100 * Math.round(bead.z * 20));
      if (beads.has(cell)) continue;
      const pulls = four.fromBufferAttribute(skinWeight, i).toArray();
      const joint = four.fromBufferAttribute(skinIndex, i).getComponent(pulls.indexOf(Math.max(...pulls)));
      const at = bead.clone().addScaledVector(inward.fromBufferAttribute(normal, i), -.035);
      beads.set(cell, {joint: bones[joint], at: at.applyMatrix4(skin.bindMatrix).applyMatrix4(boneInverses[joint])});
    }
  });
  // How far away she is along a ray, or Infinity where it misses her.
  function touchedBy(ray) {
    let nearest = Infinity;
    for (const {joint, at} of beads.values()) {
      bead.copy(at).applyMatrix4(joint.matrixWorld);
      if (ray.distanceSqToPoint(bead) < BEAD * BEAD) nearest = Math.min(nearest, bead.distanceTo(ray.origin));
    }
    return nearest;
  }
  reset();
  return {hero, mixer, actions, pose, notice, reset, bark, plantForDirection, triggerScratch, mouthPose, touchedBy,
    get current() { return current; },
    get barking() { return barking > 0; },
    get behavior() { return { scratch: scratchWeight, scratchSide: activeScratchSide, prance: pranceMix, walkSniff: sniffMix, sniffKind, napping: napMix }; }};
};
