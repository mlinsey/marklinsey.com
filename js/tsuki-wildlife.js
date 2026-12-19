// The first swallowtail flies in the local frame of the gate. Its position
// doubles as the target for Tsuki's greeting, even if the camera orbits.
window.buildWildlife = function (scene, arch, flowers, height, workshopX) {
  'use strict';
  const {T, G, S, anim, pixelTexture} = Kit;
  const {canvasOf, mulberry} = Play.kit;
  const random = mulberry(9034);
  const smooth = T.MathUtils.smoothstep;
  const [paper, ink] = canvasOf(256, 320);
  function fill(path, color) {
    ink.fillStyle = color;
    ink.fill(new Path2D(path));
  }
  const dark = '#302239';
  // Two lobes, a scalloped trailing edge and a long spur. The translucent
  // patches are painted between the dark veins on a single curved wing.
  fill('M0 140 Q64 26 233 4 Q267 3 239 56 Q214 86 207 118 Q191 125 187 149 Q176 164 161 168 Q186 187 166 206 Q175 225 153 235 Q147 253 131 245 L149 315 Q137 323 108 256 Q89 269 77 252 Q45 261 27 228 L0 167Z', dark);
  fill('M11 142 Q77 52 193 28 L159 68Z M16 145 L159 74 L176 100 L150 113Z M17 150 L150 120 L137 147Z', '#ffb11f');
  fill('M12 159 L138 157 Q169 179 141 191Z M15 166 L126 195 L95 221Z M20 180 L88 225 Q31 243 20 180', '#ff7228');
  for (const [x,y,r,c] of [[217,26,9],[202,53,11],[184,72,6],[189,100,5],[166,132,8],
    [153,208,8,'#72e5ee'],[128,224,10,'#72e5ee'],[95,241,7,'#ffaf30'],[62,240,6]]) {
    ink.beginPath();
    ink.ellipse(x,y,r,r * .71,-.64,0,Math.PI * 2);
    ink.fillStyle = c || '#fff8bc';
    ink.fill();
  }
  const wing = new T.PlaneGeometry(.155,.212,4,4);
  wing.translate(.0775,0,0);
  wing.rotateX(Math.PI / 2);
  const pos = wing.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    pos.setY(i, .017 * Math.sin(Math.PI * pos.getX(i) / .155) - .6 * pos.getZ(i) ** 2);
  }
  const map = pixelTexture(paper);
  const paints = ['#ffffff','#ffbbdd','#fff88c'].map(color =>
    new T.MeshBasicMaterial({map, color, side:T.DoubleSide, alphaTest:.42}));
  function butterfly(parent, index) {
    const insect = G(parent);
    const wings = [-1,1].map(side => {
      const mesh = new T.Mesh(wing, paints[index % paints.length]);
      mesh.scale.x = side;
      insect.add(mesh);
      return mesh;
    });
    const body = S(insect,dark,.01,0,0,0,1,1,6);
    body.castShadow = false;
    function beat(t, effort) {
      // A short, strong downstroke followed by a slower fold.
      const phase = t * 27 + Math.sin(t * 5) * 1.4;
      const bend = .51 + effort * (.73 * Math.sin(phase) + .13 * Math.sin(phase * 2));
      wings[0].rotation.z = -bend;
      wings[1].rotation.z = bend;
    }
    return {insect, beat};
  }

  const {insect, beat} = butterfly(arch, 0);
  insect.name = 'Gate swallowtail';
  const feelers = new T.BufferGeometry().setFromPoints([-1,1].flatMap(s => [
    new T.Vector3(0,0,.05), new T.Vector3(s*.024,.023,.093),
  ]));
  insect.add(new T.LineSegments(feelers, new T.LineBasicMaterial({color:dark})));
  const arc = new T.CatmullRomCurve3([
    [-1.62,.84,7.05], [-1.12,1.18,7.39], [-.73,1.06,7.7], [-.62,1.22,7.74],
    [-.43,1.51,7.71], [.11,1.62,7.55], [.64,1.31,7.68], [.81,1.10,7.58],
    [1.26,1.23,7.34], [1.65,.9,6.85],
  ].map(p => new T.Vector3(...p)));
  function greet(t) {
    const u = smooth(t,0,6.2);
    arc.getPoint(u, insect.position);
    insect.position.y += .049 * Math.sin(6*t) + .016 * Math.cos(13*t);
    insect.position.x += .09 * Math.sin(3*t);
    insect.rotation.set(.32 * Math.cos(5*t), 1.06 + .55*Math.sin(2.4*t), .24*Math.sin(3*t), 'YXZ');
    beat(t, .8 + .2 * Math.sin(4*t));
    return insect.position;
  }

  for (let i = 0; i < 16 && flowers.length; i++) {
    const home = flowers[Math.floor(random() * flowers.length)];
    const {insect, beat} = butterfly(scene,i);
    const seed = random() * 10;
    // Visibility follows travel even when the wings stay still.
    Kit.showNearby(insect, 23, home);
    anim(t => {
      if (!insect.visible) return;
      const k = t * .62 + seed;
      const lift = smooth(Math.sin(k), -.95, .4);
      const x = home.x + lift * (Math.sin(k) * 1.55 + Math.cos(k * 3) * .34);
      const z = home.z + lift * Math.cos(k) * 1.28;
      insect.position.set(x,height(x,z) + .43 + lift * (.61 + .2 * Math.sin(5*k)),z);
      insect.rotation.set(.19*Math.cos(k*4), k + Math.PI/2, -.36*lift, 'YXZ');
      beat(t + seed, .09 + .91 * lift);
    });
  }

  // Swallows bank through the turn, alternating a burst of wingbeats with
  // a glide. The near and far surfaces share a swept, fork-tailed silhouette.
  const feather = new T.BufferGeometry();
  feather.setAttribute('position', new T.Float32BufferAttribute([
    .04,0,.13, .44,.07,.22, .84,-.06,-.23, .4,.01,-.06, .05,0,-.12,
  ],3));
  feather.setIndex([0,1,3, 1,2,3, 0,3,4]);
  const plumage = new T.MeshBasicMaterial({color:'#293147',side:T.DoubleSide});
  const tail = new T.BufferGeometry();
  tail.setAttribute('position', new T.Float32BufferAttribute([
    0,0,-.10, -.19,.03,-.57, 0,.01,-.32, .19,.03,-.57,
  ],3));
  tail.setIndex([0,1,2,0,2,3]);
  for (let i = 0; i < 6; i++) {
    const bird = G(scene);
    bird.name = 'Barn swallow';
    S(bird,plumage,.11,0,0,0,1,.94,2.7).castShadow = false;
    S(bird,'#fff5db',.09,0,-.047,.02,1,1,2.1).castShadow = false;
    bird.add(new T.Mesh(tail,plumage));
    const wings = [-1,1].map(s => {
      const mesh = new T.Mesh(feather,plumage);
      mesh.scale.x = s;
      bird.add(mesh);
      return mesh;
    });
    const cx = [0, workshopX, -workshopX][i % 3], r = 22 + i*2;
    Kit.visibleWhen(bird, () => Math.abs(cx - Kit.playerPos.x) < 56);
    anim(t => {
      const a = t * (.24 + i * .009) + i * 1.7;
      const flap = smooth(Math.cos(t * 1.63 + i), -.2, .45);
      const bend = .15 + flap * Math.sin(t * 19 + i) * .78;
      bird.position.set(cx + Math.cos(a)*r, 13 + i + 2*Math.sin(3*a), Math.sin(a)*r*.74);
      bird.rotation.set(-.2*Math.cos(3*a), Math.atan2(-Math.sin(a),.74*Math.cos(a)), .29 + .22*Math.sin(2*a),'YXZ');
      wings[0].rotation.z = -bend;
      wings[1].rotation.z = bend;
    });
  }
  return greet;
};

// The wall, its resident and the roof pigeons are all in the gate's local
// frame. Scrubbing back to a negative time restores the sleeping tableau.
window.TsukiWakeWildlife = function (arch) {
  'use strict';
  const {T, G, B, S, N, add, mat, solids, batchScenery} = Kit;
  const {smoothstep} = T.MathUtils;
  const wall = G(arch, -2.79, 0, .18);
  for (let row = 0; row < 3; row++) {
    for (const s of [-1,1]) {
      B(wall, ['#c3ae91','#e6d1b0','#dfc8a6'][row], .59,.32,.54, s*.30, row*.33 + .14, 0);
    }
  }
  B(wall,'#fff0cf',1.32,.12,.68,0,1.01,0);
  batchScenery(wall);
  for (const side of [-1,1]) {
    const {x,z} = wall.localToWorld(new T.Vector3(side*.3,0,0));
    solids.push({x,z,r:.38});
  }

  const cat = G(wall);
  cat.name = 'Gate cat';
  const ink = '#332940', cream = '#fff4da';
  const head = G(cat,0,.59,.1);
  const heels = G(cat,0,.16,-.09);
  S(cat,ink,.25,0,.30,-.04,.94,1.29,1);
  S(cat,cream,.15,0,.32,.10,1,1.5,1);
  S(cat,'#dd332a',.205,0,.46,.04,1,.22,1);
  S(cat,'#ffc04a',.053,0,.413,.254);
  S(head,ink,.265,0,0,0,1.11,.90,.93);
  for (const s of [-1,1]) {
    S(heels,ink,.15,s*.16,.01,0,1,1.1,1.2);
    S(heels,cream,.071,s*.16,-.10,0,1,.8,1.4);
    S(cat,cream,.071,s*.093,.056,.19,1.16,.8,1.47);
    N(head,ink,.136,.25,s*.18,.207,0).rotation.z = -s*.29;
    N(head,'#ffae9c',.071,.15,s*.18,.225,.057).rotation.z = -s*.29;
    S(head,'#ffcb56',.071,s*.125,.019,.205,1,1,.6);
    S(head,ink,.048,s*.125,.018,.231,.7,1.18,.58);
    S(head,cream,.017,s*.125+.01,.045,.254);
    S(head,cream,.069,s*.054,-.07,.22,1,.91,.65);
  }
  S(head,'#d36158',.031,0,-.04,.264,1.3,.8,.75);
  const tail = G(cat,-.18,.14,-.20);
  const curl = new T.CatmullRomCurve3([
    [0,0,0],[-.28,.11,.08],[-.34,.39,.06],[-.47,.56,.07],[-.56,.50,.09],
  ].map(p => new T.Vector3(...p)));
  add(tail,new T.TubeGeometry(curl,16,.058,7),mat(ink));
  S(tail,cream,.06,-.56,.50,.09);
  batchScenery(cat);

  // Open the tucked wings into a banking dive. The inner pair swoops
  // through the narrow portrait view before the others fan out over the beds.
  const flock = G(arch);
  flock.name = 'Gate pigeons';
  const pigeon = new T.Group();
  const blue = '#354763', pearl = '#e2ecff';
  const down = new T.SphereGeometry(1,8,5);
  function plumagePart(parent,color,r,x,y,z,sx=1,sy=1,sz=1) {
    const part = add(parent, down, mat(color), x,y,z);
    part.scale.set(r*sx,r*sy,r*sz);
    part.castShadow = false;
    return part;
  }
  plumagePart(pigeon,pearl,.125,0,0,0,1,1.1,1.67);
  plumagePart(pigeon,blue,.104,0,.105,.135);
  plumagePart(pigeon,'#ef953c',.04,0,.10,.243,1,.72,1.7);
  plumagePart(pigeon,blue,.094,0,.018,-.207,1,.29,1.7);
  for (const s of [-1,1]) {
    plumagePart(pigeon,ink,.021,s*.081,.132,.183);
    plumagePart(pigeon,'#cf6945',.029,s*.047,-.138,.01,1,1,1.7);
    const wing = G(pigeon,s*.09,.05,.04);
    plumagePart(wing,pearl,.13,s*.17,0,-.04,1.7,.26,1.06);
    for (let j = 0; j < 3; j++) {
      plumagePart(wing,blue,.061,s*(.405 - j*.05),0,-.05-j*.067,2.37,.37,1).rotation.y = s*.32;
    }
  }
  // At this scale each wing and body needs just one paint pass.
  batchScenery(pigeon);

  // Pose one template along six flight paths. Three instanced draws keep
  // the separate wing hinges, including when the birds bank on takeoff.
  const wings = pigeon.children.filter(child => child.isGroup);
  const birds = [];
  for (const side of [-1,1]) {
    for (const [x,delay] of [[1.38,0],[2.24,.19],[3.06,.08]]) {
      const ridge = 5.85 + .94 * (1-x/3.65)**1.5;
      const path = new T.CatmullRomCurve3([
        [x,ridge,.09], [x,ridge-.18,1.22], [x+.14,2.55+1.09*(x-1.38),3.8],
        [x+2.47,1.67+x,5.75], [x+7,6,6], [x+15,10,3],
      ].map(([a,b,c]) => new T.Vector3(side*a,b+.14,c)));
      birds.push({path, side, delay:delay + (side > 0 ? .09 : 0)});
    }
  }
  const plumage = [];
  pigeon.traverse(part => {
    if (!part.isMesh) return;
    const copies = new T.InstancedMesh(part.geometry, part.material, birds.length);
    flock.add(copies);
    plumage.push({part, copies});
  });
  const direction = new T.Vector3();
  let last;
  return function wake(elapsed, time) {
    const idle = elapsed < 0;
    elapsed = T.MathUtils.clamp(elapsed,0,2.15);
    if (idle) {
      // She watches the swallowtail, flicking the tip of her tail.
      head.rotation.y = .26 * Math.sin(time*1.4);
      head.rotation.z = .14 * Math.sin(time*1.4 - .7);
      tail.rotation.x = .22 * Math.sin(time*2.7);
    } else {
      head.rotation.y = head.rotation.z = tail.rotation.x = 0;
    }
    if (elapsed === last) return;
    last = elapsed;
    cat.visible = elapsed < 1.13;
    if (cat.visible) {
      const alert = smoothstep(elapsed,.06,.2);
      const spring = smoothstep(elapsed,.23,.41);
      const leap = Math.max(0,(elapsed-.37)/.76);
      cat.position.set(.21 - .95*leap, 1.07 + leap*(3.26 - 4.38*leap), -.02 - leap*1.56);
      cat.rotation.set(1.45*smoothstep(leap,0,.55), .55 + spring*3.24, 0, 'YXZ');
      heels.scale.y = 1 + .66*Math.sin(leap*Math.PI);
      cat.scale.y = 1 + .13*alert - .34*smoothstep(elapsed,.19,.34) + .29*spring;
      head.rotation.x = .29 - .58*alert - .95*leap;
      tail.rotation.z = -.79*alert + .66*spring;
    }
    flock.visible = elapsed < 2.15;
    if (!flock.visible) return;
    for (const [index, {path, side, delay}] of birds.entries()) {
      const t = Math.max(0,elapsed-delay);
      const u = Math.min(1,t/1.8);
      path.getPoint(u,pigeon.position);
      path.getTangent(u,direction);
      const spread = smoothstep(t,0,.13);
      pigeon.rotation.set(-Math.asin(direction.y)*spread, Math.atan2(direction.x,direction.z),
        -side*.55*Math.sin(Math.PI*u),'YXZ');
      const lift = spread*(.19 + Math.sin(t*28)*.92);
      for (const [i,wing] of wings.entries()) {
        const sign = i ? 1 : -1;
        wing.rotation.set(0,sign*(1-spread)*1.34,sign*lift,'YZX');
        wing.scale.x = .50 + spread*.50;
      }
      pigeon.updateMatrixWorld(true);
      for (const {part, copies} of plumage) copies.setMatrixAt(index,part.matrixWorld);
    }
    for (const {copies} of plumage) copies.instanceMatrix.needsUpdate = true;
  };
};
