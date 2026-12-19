// The entrance, in the local frame of the road. Keep the cut stone, roses and
// individual shingles from the model library, lifting the ridge over the moon.
window.buildGate = function buildGate(arch) {
  'use strict';
  const {T, add, mat, pixelTexture, batchScenery, anim, G, R, atmosphere} = window.Kit;
  const atm = atmosphere || {};
  const uTime = atm.uTime || {value: 0};
  const uSunDir = atm.uSunDir || {value: new T.Vector3(-40, 43, -10).normalize()};
  const uSunTint = atm.uSunTint || {value: new T.Color(1.06, 1.02, 0.93)};
  const uSunbeam = atm.uSunbeam || {value: 0.65};
  const uHaloBoost = atm.uHaloBoost || {value: 1.0};
  const {canvasOf, mulberry} = window.Play.kit;
  const rand = mulberry(31);
  const tau = Math.PI * 2;
  const gate = window.TownModels.place(arch, 'TownGateway');
  const ridge = x => .94 * Math.max(0, 1 - Math.abs(x) / 3.65) ** 1.5;
  gate.geometry = gate.geometry.clone();
  const pos = gate.geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    pos.setY(i, y + ridge(pos.getX(i)) * T.MathUtils.smoothstep(y, 3.8, 4.9));
  }
  gate.geometry.computeVertexNormals();
  gate.geometry.computeBoundingSphere();

  // Paint once in sign coordinates, 250 texels per metre. The face on the
  // way out uses the same artwork, turned round to read from the other side.
  const [panel, ink] = canvasOf(1600, 700);
  ink.translate(800, 1500);
  ink.scale(250, 250);
  for (let i = 0; i < 10; i++) {
    const y = -6 + .3 * i;
    ink.fillStyle = ['#174039', '#1a463e', '#16423c'][i % 3];
    ink.fillRect(-3.2, y, 6.4, .30);
    ink.fillStyle = '#092926';
    ink.fillRect(-3.2, y, 6.4, .012);
    ink.fillStyle = '#477160';
    ink.fillRect(-3.2, y + .012, 6.4, .005);
    for (let j = 0; j < 80; j++) {
      ink.beginPath();
      ink.ellipse(6.4 * rand() - 3.2, y + .3 * rand(), rand() * .42, .002 + rand() * .006, 0, 0, tau);
      ink.fillStyle = j % 2 ? '#bdd88c13' : '#090a1c1b';
      ink.fill();
    }
  }
  const top = x => 4.96 + ridge(x);
  // The tiled eaves overhang the grain on both sides.
  for (let i = 4; i > 0; i--) {
    ink.beginPath();
    ink.moveTo(-3.2, -6);
    for (let j = -32; j <= 32; j++) ink.lineTo(j / 10, -top(j / 10) + .053 * i);
    ink.lineTo(3.2, -6);
    ink.fillStyle = '#000e221f';
    ink.fill();
  }
  ink.lineJoin = 'round';
  ink.font = '600 100px Spectral, Georgia, serif';
  ink.textAlign = 'center';
  const letters = [...'TsukiLand'];
  const widths = letters.map(c => ink.measureText(c).width + 2);
  widths[0] -= 10; // tuck the s under the overhanging T
  const unit = 4.64 / widths.reduce((s, w) => s + w);
  let pen = -2.32;
  letters.forEach((letter, i) => {
    const x = pen + widths[i] * unit * .5;
    pen += widths[i] * unit;
    ink.save();
    ink.translate(x, -4.19 + x * x * .067);
    ink.rotate(Math.atan(.134 * x));
    ink.scale(unit, unit);
    const cream = ink.createLinearGradient(0, -72, 0, 3);
    cream.addColorStop(0, '#ffffdf');
    cream.addColorStop(.67, '#ffedbd');
    cream.addColorStop(1, '#ffca71');
    for (const [depth, color] of [[7, '#0d211f'], [4, '#763d1c'], [2, '#b97331'], [0, cream]]) {
      ink.lineWidth = 2.8;
      ink.strokeStyle = ink.fillStyle = color;
      ink.strokeText(letter, 0, depth);
      ink.fillText(letter, 0, depth);
    }
    ink.restore();
  });
  const halfWidth = 3.19;
  const archY = x => 3.77 - .053 * x * x;
  const outline = new T.Shape();
  outline.moveTo(-halfWidth, archY(-halfWidth));
  for (let i = 0; i <= 32; i++) {
    const x = halfWidth * (i / 16 - 1);
    outline.lineTo(x, top(x));
  }
  for (let i = 32; i >= 0; i--) {
    const x = halfWidth * (i / 16 - 1);
    outline.lineTo(x, archY(x));
  }
  outline.closePath();
  function carve(shape, color, z, depth, bevel) {
    const mesh = new T.ExtrudeGeometry(shape, {depth, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2});
    return add(arch, mesh, mat(color), 0, 0, z);
  }
  carve(outline, '#985420', -.36, .72, .05);
  const face = new T.ShapeGeometry(outline);
  const uv = face.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, .5 + uv.getX(i) / 6.4, (uv.getY(i) - 3.2) / 2.8);
  const sign = new T.MeshBasicMaterial({map: pixelTexture(panel), toneMapped: false});
  for (const side of [-1, 1]) {
    const board = add(arch, face, sign, 0, 0, side * .412);
    board.rotation.y = side < 0 ? Math.PI : 0;
    board.castShadow = false;
  }

  // Carved brass inlay, including a crescent that projects off the board.
  const brass = '#f3ac40';
  const moon = new T.Shape();
  moon.absarc(0, 0, .324, .80, tau - .80, false);
  moon.absarc(.138, 0, .248, -1.21, 1.21 - tau, true);
  moon.closePath();
  carve(moon, brass, .416, .055, .013).position.y = 5.37;
  const star = new T.Shape();
  for (let i = 0; i <= 8; i++) {
    const a = tau * i / 8, r = i % 2 ? .27 : 1;
    const x = Math.sin(a) * r, y = Math.cos(a) * r;
    if (!i) star.moveTo(x, y);
    else star.lineTo(x, y);
  }
  const sparkle = new T.ExtrudeGeometry(star, {depth: .18, bevelThickness: .12, bevelSize: .055, bevelSegments: 1});
  for (const side of [-1, 1]) {
    for (const [x, y, r] of [[.68, 5.23, .154], [1.15, 5.08, .094], [1.8, 4.84, .066],
                            [2.34, 4.66, .082], [2.6, 4.21, .159], [2.79, 4.46, .049], [2.81, 3.93, .066]]) {
      add(arch, sparkle, mat('#ffbe53'), x * side, y, .442).scale.setScalar(r);
    }
  }
  function rail(curve, radius, color) {
    add(arch, new T.TubeGeometry(curve, 36, radius, 6, false), mat(color));
  }
  const under = new T.QuadraticBezierCurve3(new T.Vector3(-3.2, archY(3.2), .454),
    new T.Vector3(0, 2 * archY(0) - archY(3.2), .454), new T.Vector3(3.2, archY(3.2), .454));
  rail(under, .038, brass);

  // Five lanterns on iron loops. A little additive light around each pane
  // gives a warm core at midday without five dynamic lights or shadow maps.
  const [halo, light] = canvasOf(128, 128);
  const glow = light.createRadialGradient(64, 64, 0, 64, 64, 64);
  glow.addColorStop(0, '#ffe8ac');
  glow.addColorStop(.25, '#ffab3aab');
  glow.addColorStop(.58, '#ff8e282f');
  glow.addColorStop(1, '#ff771100');
  light.fillStyle = glow;
  light.fillRect(0, 0, 128, 128);
  const lit = new T.SpriteMaterial({map: pixelTexture(halo), opacity: .52, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false});
  function lantern(x, y, z, size) {
    const pendant = G(arch,x,y,z);
    window.TownModels.place(pendant, 'StreetLantern', 0, -.86 * size, 0, .2).scale.setScalar(size);
    R(arch, '#663820', .08, .02, x, y, z);
    const spark = new T.Sprite(lit);
    spark.position.set(0, -.51 * size, .226 * size);
    spark.scale.setScalar(1.32 * size);
    spark.raycast = () => {};
    pendant.add(spark);
    anim(t => {
      const sway = t * 2.3 / Math.sqrt(size) - x * .51;
      pendant.rotation.z = .072 * Math.sin(sway) + .024 * Math.sin(t*3.1 - x);
      pendant.rotation.x = .043 * Math.sin(sway + .83);
      const boost = 1 + (uHaloBoost.value - 1) * 0.32;
      spark.scale.setScalar(1.32 * size * boost * (1 + 0.06 * Math.sin(t * 3.1 + x * 0.9)));
    });
  }
  for (const x of [-1.8, 0, 1.8]) lantern(x, archY(x) - .07, 0, .71);
  const bud = new T.IcosahedronGeometry(1);
  for (const side of [-1, 1]) {
    const x = side * 3.69;
    rail(new T.QuadraticBezierCurve3(new T.Vector3(x, 3.68, .33),
      new T.Vector3(x, 4.64, 1.17), new T.Vector3(x, 4.09, 1.17)), .041, '#533526');
    lantern(x, 4.04, 1.17, 1.32);
    // Layer more dog roses and leaves over the existing climbing stems.
    const stem = u => side * (3.76 + .3 * Math.sin(u * 12) - 1.53 * u ** 4);
    rail(new T.CatmullRomCurve3(Array.from({length: 25}, (_, j) =>
      new T.Vector3(stem(j / 24), 2.86 + 2.35 * j / 24, .48))), .036, '#4c6237');
    for (let i = 0; i < 36; i++) {
      const u = rand();
      const bx = stem(u) + .42 * (rand() - .5);
      const by = 2.86 + 2.35 * u + .22 * rand();
      const bz = .54 + rand() * .11;
      const size = .06 + .053 * rand();
      for (let j = 0; j < 3; j++) {
        const a = j * tau / 3 + i;
        const leaf = add(arch, bud, mat(['#457141', '#98b143', '#698733'][j]), bx + .14 * Math.sin(a), by + .14 * Math.cos(a), bz - .09);
        leaf.scale.set(.10, .236, .044);
        leaf.rotation.z = -a;
      }
      for (let j = 0; j < 5; j++) {
        const a = j * tau / 5 + i;
        const petal = add(arch, bud, mat(['#f65a60', '#ff9182', '#ef4063'][i % 3]), bx + size * Math.sin(a), by + size * Math.cos(a), bz);
        petal.scale.set(size * .82, size, size * .56);
        petal.rotation.z = -a;
      }
      add(arch, bud, mat('#ffcf46'), bx, by, bz + .024).scale.setScalar(size * .62);
    }
  }
  batchScenery(arch);

  // One animated draw for the bunting. Its sewn edge stays on the trim.
  const vertices = [], colors = [];
  for (let i = 0; i < 12; i++) {
    const a = under.getPoint((i + .08) / 12), b = under.getPoint((i + .92) / 12);
    vertices.push(...a.toArray(), ...b.toArray(), (a.x + b.x) / 2, (a.y + b.y) / 2 - .46, .48);
    const c = new T.Color(['#e95339', '#ffb52c', '#10a597', '#f7774e'][i % 4]);
    colors.push(...c.toArray(), ...c.toArray(), ...c.multiplyScalar(.79).toArray());
  }
  const flags = new T.BufferGeometry();
  const cloth = new T.Float32BufferAttribute(vertices, 3);
  flags.setAttribute('position', cloth);
  flags.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  arch.add(new T.Mesh(flags, new T.MeshBasicMaterial({vertexColors: true, side: T.DoubleSide})));
  anim(t => {
    for (let i = 2; i < cloth.count; i += 3) {
      const gust = Math.sin(t * 2.3 + i * .29);
      cloth.setZ(i, .55 + .15 * gust);
      cloth.setY(i, vertices[i * 3 + 1] + gust * gust * .043);
    }
    cloth.needsUpdate = true;
  });

  // Four feather-edged additive sunbeam shafts streaming down through the welcome stone arch.
  const beamsGroup = new T.Group();
  beamsGroup.name = 'ArchSunbeams';
  beamsGroup.raycast = () => {};
  arch.add(beamsGroup);
  const beamMat = new T.ShaderMaterial({
    uniforms: {
      uTime,
      uSunTint,
      uSunbeam,
    },
    vertexShader: `
      attribute vec2 aBeam;
      varying vec2 vUv;
      varying vec2 vBeam;
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vBeam = aBeam;
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vNormalW = normalize((modelMatrix * vec4(normal, 0.0)).xyz);
        vec3 toCam = cameraPosition - worldPos.xyz;
        vViewDir = toCam;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uSunTint;
      uniform float uSunbeam;
      varying vec2 vUv;
      varying vec2 vBeam;
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      void main() {
        if (uSunbeam <= 0.002) discard;
        float topFade = 1.0 - smoothstep(0.76, 1.0, vUv.y);
        float botFade = smoothstep(0.0, 0.34, vUv.y);
        float along = topFade * botFade;
        float ndv = clamp(abs(dot(normalize(vNormalW), normalize(vViewDir))), 0.0, 1.0);
        float lateral = pow(ndv, 1.65);
        // Interpolate the vector, then measure it. A camera inside a
        // shaft can be several metres from both end rings.
        float nearFade = smoothstep(1.7, 4.5, length(vViewDir));
        float s1 = 0.5 + 0.5 * sin(vUv.x * 12.56637 + vUv.y * 2.4 - uTime * 0.42 + vBeam.x);
        float s2 = 0.5 + 0.5 * sin(vUv.x * 18.84955 - vUv.y * 3.6 + uTime * 0.27 + vBeam.x * 1.9);
        float shimmer = 0.80 + 0.20 * (s1 * 0.58 + s2 * 0.42);
        float goldenness = smoothstep(0.65, 1.0, uSunbeam);
        vec3 beamCol = mix(vec3(1.0, 0.93, 0.72), vec3(1.0, 0.76, 0.34), goldenness) * uSunTint;
        float alpha = along * lateral * nearFade * shimmer * vBeam.y * uSunbeam * mix(0.15, 0.24, goldenness);
        gl_FragColor = vec4(beamCol, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    side: T.DoubleSide,
    toneMapped: false,
  });
  const shaftSpecs = [
    {x: -2.05, rTop: 0.36, rBot: 0.78, len: 6.1, phase: 0.4, weight: 0.90},
    {x: -0.82, rTop: 0.46, rBot: 0.98, len: 6.7, phase: 1.9, weight: 1.08},
    {x: 0.44, rTop: 0.42, rBot: 0.90, len: 6.4, phase: 3.5, weight: 0.98},
    {x: 1.62, rTop: 0.34, rBot: 0.72, len: 5.7, phase: 5.1, weight: 0.84},
  ];
  const beamPivots = shaftSpecs.map((spec) => {
    const pivot = G(beamsGroup, spec.x, archY(spec.x) - 0.08, 0.08);
    pivot.raycast = () => {};
    const geo = new T.CylinderGeometry(spec.rTop, spec.rBot, spec.len, 16, 1, true);
    geo.translate(0, -spec.len * 0.5, 0);
    const vCount = geo.attributes.position.count;
    const beamAttr = new Float32Array(vCount * 2);
    for (let i = 0; i < vCount; i++) {
      beamAttr[i * 2] = spec.phase;
      beamAttr[i * 2 + 1] = spec.weight;
    }
    geo.setAttribute('aBeam', new T.BufferAttribute(beamAttr, 2));
    const mesh = new T.Mesh(geo, beamMat);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.renderOrder = 2;
    mesh.raycast = () => {};
    pivot.add(mesh);
    return pivot;
  });
  const downAxis = new T.Vector3(0, -1, 0);
  const localRay = new T.Vector3();
  const invArchQuat = new T.Quaternion();
  const alignBeams = () => {
    beamsGroup.visible = uSunbeam.value > 0.002;
    if (!beamsGroup.visible) return;
    arch.updateWorldMatrix(true, false);
    arch.getWorldQuaternion(invArchQuat).invert();
    localRay.copy(uSunDir.value).negate().applyQuaternion(invArchQuat);
    if (localRay.lengthSq() < 0.0001) localRay.set(0.38, -0.74, -0.55);
    localRay.normalize();
    localRay.y = Math.min(-0.46, Math.max(-0.86, localRay.y));
    const horizLen = Math.hypot(localRay.x, localRay.z) || 1;
    const targetHoriz = Math.sqrt(Math.max(0.01, 1 - localRay.y * localRay.y));
    localRay.x *= targetHoriz / horizLen;
    localRay.z *= targetHoriz / horizLen;
    for (let i = 0; i < beamPivots.length; i++) {
      beamPivots[i].quaternion.setFromUnitVectors(downAxis, localRay);
    }
  };
  alignBeams();
  anim(() => alignBeams());
};

// Crown the two turns off the cross-town lane. The arrow, clock and lamp
// share the local coordinates of the carved fingerpost and turn with it.
window.crownJunction = function (post, workshop) {
  'use strict';
  const {T, add, G, B, R, S, C, PL, anim, pixelTexture, batchScenery} = Kit;
  const jade = '#204c45', brass = '#edae54', bright = '#ffe294', oak = '#744329', red = '#b93928';
  const wood = workshop ? jade : red;
  const frame = G(post);
  for (const side of [-1,1]) {
    const x = .71 * side;
    C(frame, wood,.09,.115,1.97,x,.95,0);
    C(frame, jade,.128,.17,.5,x,.23,0);
    for (const y of [.08,.47,1.74,1.84]) C(frame, brass,.14,.14,.054,x,y,0);
    B(frame,oak,.085,.79,.11,x * 1.38,1.62,0).rotation.z = -.74 * side;
  }
  B(frame, oak,1.96,.085,.25,0,1.855,0);

  if (workshop) {
    // The teeth carry a clock readable from either approach. Give each
    // side its own hands so both faces run clockwise.
    const hub = G(frame,0,3.69,0);
    hub.name = 'Workshop clock';
    C(hub,oak,.96,.96,.33,0,0,0,48).rotation.x = Math.PI / 2;
    for (let i = 0; i < 20; i++) {
      const a = i * Math.PI / 10;
      B(hub,brass,.15,.19,.23,.975*Math.sin(a),.975*Math.cos(a),0).rotation.z = -a;
    }
    const [canvas, ink] = Play.kit.canvasOf(384,384);
    ink.translate(192,192);
    ink.beginPath(); ink.arc(0,0,192,0,2*Math.PI);
    ink.fillStyle = '#ffe9b3'; ink.fill();
    ink.fillStyle = jade;
    for (let i = 0; i < 60; i++) {
      const major = i % 5 === 0;
      ink.fillRect(major ? -5 : -2, -178, major ? 10 : 4, major ? 25 : 10);
      ink.rotate(Math.PI / 30);
    }
    ink.font = 'bold 56px Georgia, serif';
    ink.textAlign = 'center';
    ink.textBaseline = 'middle';
    for (const [hour,x,y] of [[12,0,-113],[3,114,0],[6,0,118],[9,-114,0]]) ink.fillText(hour,x,y);
    const dial = new T.MeshBasicMaterial({map:pixelTexture(canvas),alphaTest:.5});
    const hands = [];
    for (const side of [-1,1]) {
      const face = G(hub,0,0,0,side === 1 ? 0 : Math.PI);
      R(face,brass,.858,.081,0,0,.152);
      R(face,jade,.795,.029,0,0,.18);
      PL(face,dial,1.59,1.59,0,0,.173);
      S(face,brass,.078,0,0,.269,1,1,.58);
      for (const [period,length,w,z,tint] of [[43200,.455,.079,.201,jade],[3600,.644,.05,.224,jade],[60,.69,.018,.247,red]]) {
        const hand = G(face,0,0,z);
        B(hand,tint,w,length+.12,.017,0,(length-.12)/2,0);
        S(hand,tint,w*.63,0,length,0,1,1.48,.38);
        hands.push({hand,period});
      }
    }
    // A seconds pendulum makes a full return trip every two seconds.
    const pendulum = G(frame,0,1.84,0);
    for (const side of [-1,1]) {
      B(pendulum,brass,.042,1.01,.035,0,-.48,side*.24);
      S(pendulum,brass,.23,0,-1.03,side*.24,1,1,.32);
      R(pendulum,bright,.169,.019,0,-1.03,side*.293);
    }
    anim(t => {
      const now = new Date();
      const time = now.getHours()*3600 + now.getMinutes()*60 + now.getSeconds() + now.getMilliseconds()/1000;
      for (const {hand,period} of hands) hand.rotation.z = -2*Math.PI * time / period;
      pendulum.rotation.z = Math.sin(Math.PI*t) * .32;
    });
  } else {
    const house = G(frame);
    house.name = 'Lantern belfry';
    for (const side of [-1,1]) {
      const x = side * .91;
      B(house,red,.116,1.79,.16,x,3.43,0);
      for (const h of [2.66,4.07]) B(house,brass,.19,.09,.23,x,h,0);
      B(house,red,.12,.81,.14,x*1.24,4.02,0).rotation.z = -side*.79;
    }
    // Lift the ends of each overlapping course of green tiles. The gilt
    // drip edge describes the curve even in silhouette across the bridge.
    for (let i = -9; i <= 9; i++) {
      const t = i/9, y = 4.29 + .22*t**4;
      const course = B(house, i%2 ? jade : '#28685d', .19,.133,1.48,1.46*t,y,0);
      course.rotation.z = Math.atan(.60*t**3);
      B(house,brass,.19,.052,1.49,1.46*t,y-.082,0).rotation.z = course.rotation.z;
      for (const s of [-1,1]) {
        const slope = B(house,jade,.176,.135,.77,1.24*t,y+.21,s*.32);
        slope.rotation.set(s*.55,0,course.rotation.z,'ZXY');
      }
    }
    B(house,oak,2.42,.125,.19,0,4.73,0);
    S(house,brass,.15,0,4.89,0,1,1.43,1);
    const paper = TsukiGarden.paperLantern();
    const lamp = Kit.toon({vertexColors:true, color:'#fff6d6', emissive:'#693b08'});
    const ember = Kit.toon({vertexColors:true, color:'#ff8f56', emissive:'#5b1a08'});
    for (const side of [-1,0,1]) {
      const shade = add(house, paper, side ? ember : lamp, side*1.36, side ? 4.3 : 4.18, side ? 0 : .29);
      shade.scale.setScalar(side ? .79 : 1.4);
      const belfryHalo = Kit.lanternHalo(side ? 1.1 : 1.6, side ? '#ffbb72' : '#ffe59a', side * 1.3);
      belfryHalo.position.set(0, -0.35, 0);
      belfryHalo.raycast = () => {};
      shade.add(belfryHalo);
      anim(t => {
        shade.rotation.z = .09*Math.sin(t*2.59+side*.78) - .077;
        shade.rotation.x = .065*Math.sin(t*1.85+side);
      });
    }
  }
  batchScenery(frame);
};
