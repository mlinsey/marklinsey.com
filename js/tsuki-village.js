// Rows of painted houses step up from the project courtyards. Local +Z faces
// the street. Bake the masonry once and animate only shutters, smoke and water.
window.TsukiVillage = function (scene, terrain, reserved) {
  'use strict';
  const K = window.Kit;
  const {T, G, B, C, N, S, solids, add, mat, batchScenery} = K;
  const {sin, cos, PI} = Math;
  const random = Play.kit.mulberry(227);
  const root = G(scene);
  root.name = 'Hillside village';
  const trim = '#794536', butter = '#ffe7a9', glass = '#244758', brass = '#ecac45';
  const walls = ['#ffd8a6', '#ffb79b', '#fff0c1', '#eea954', '#f3d1b2', '#c6dec3'];
  const tiles = ['#b44b3a', '#803e37', '#cb6241', '#9c3732'];
  const shutters = [], chimneys = [];
  const sides = [-1, 1];
  const rows = new Map();
  function house(x, z, yaw, floors, style, terrace = 0) {
    if (reserved(x,z)) return;
    const water = x < -30, workshop = x > 43;
    const wall = walls[style % walls.length];
    const roof = water ? '#35777e' : workshop ? '#43597b' : tiles[style % tiles.length];
    const wood = water ? '#933f33' : workshop ? '#b85a2f' : '#266358';
    const h = floors * 2.35 + .45;
    const g = G(root, x, terrain(x,z) + terrace, z, yaw);
    solids.push({x,z,r:2.35,tall:true});
    const landing = terrain(x+sin(yaw)*2.2,z+cos(yaw)*2.2)-g.position.y;
    const foot = terrace + 2.8;
    B(g,K.skin('stone','#ac8970',null,2,2),4.28,foot,4.16,0,.36-foot/2,0);
    if (landing < -1.5) {
      B(g,trim,1.52,2.3,.14,0,landing+1.1,2.14);
      B(g,wood,1.24,2.09,.12,0,landing+1,2.23);
      for (const y of [.35,1.65]) B(g,trim,1.33,.11,.1,0,landing+y,2.3);
      S(g,brass,.095,.42,landing+1,2.33);
    }
    B(g,wall,4.14,h,4,0,h/2,0);
    for (const side of sides) {
      B(g,trim,.16,h,4.09,side*2,h/2,0);
      B(g,trim,4.33,.22,.2,0,h,side*2);
    }
    for (let i=0;i<floors;i++) {
      const y = i*2.35 + 1.52;
      B(g,trim,4.3,.15,4.19,0,y-1.12,0);
      for (const side of sides) {
        const u = side*1.02;
        if (i===0 && landing>=-1.5 && side===-1) {
          B(g,trim,1.52,2.37-landing,.2,u,1.18+landing/2,2.08);
          B(g,wood,1.25,2.22-landing,.18,u,1.11+landing/2,2.18);
          B(g,butter,.8,.66,.1,u,1.7,2.27);
          B(g,wood,.06,.72,.09,u,1.7,2.33);
          S(g,brass,.095,u+.39,1,2.31);
          continue;
        }
        B(g,trim,1.08,1.51,.12,u,y,2.04);
        B(g,style % 3 ? glass : '#ffb652',.88,1.31,.1,u,y,2.11);
        B(g,butter,.065,1.32,.07,u,y,2.18);
        B(g,butter,.9,.07,.07,u,y+.17,2.18);
        B(g,'#fff2cd',1.28,.13,.42,u,y-.79,2.13);
        for (const hinge of sides) {
          shutters.push({g, x:u+.5*hinge, y, hinge, wood, delay:1.66+Math.hypot(x,z)*.038+random()*.45});
        }
        if (i && side===1) {
          B(g,wood,1.22,.25,.33,u,y-.72,2.35);
          for (let j=-2;j<=2;j++)
            S(g,j%2 ? '#cc3e30' : '#f79683',.14,u+j*.2,y-.55+random()*.1,2.33);
        }
        for (const back of sides) {
          B(g,wood,.09,1.29,.89,side*2.08,y,back*.96);
          B(g,glass,.08,1.02,.68,side*2.14,y,back*.96);
          B(g,butter,.06,.075,.72,side*2.19,y+.1,back*.96);
        }
        B(g,wood,1.02,1.37,.1,u,y,-2.04);
        B(g,glass,.78,1.13,.09,u,y,-2.11);
      }
    }
    // Alternating gables, overhanging tile courses and capped chimneys.
    const r = (water ? 1.04 : 1.47) + random()*.86;
    if (workshop) {
      // The workshops have paired copper flues and blue slate roofs.
      for (const side of sides) {
        C(g,'#ae593c',.31,.38,3.4,side*1.51,h+1.22,-1.38,10);
        C(g,brass,.40,.40,.28,side*1.51,h+2.86,-1.38,10);
      }
    }
    const cross = style%2 === 0;
    const ridge = add(g,K.prism(4.77,r,4.74),mat(cross ? wall : roof),0,h,0);
    ridge.rotation.y = cross ? 0 : PI/2;
    const incline = Math.atan2(r,2.385);
    for (const side of sides) {
      const panel = B(g,K.skin('shingle',roof,null,2,2),Math.hypot(2.385,r)+.15,.18,4.92,
        cross ? side*1.19 : 0,h+r*.5+.04,cross ? 0 : -side*1.19);
      panel.rotation.set(0,ridge.rotation.y,-side*incline,'YXZ');
      if (cross) {
        B(g,wood,.81,.86,.1,0,h+.55,side*2.38);
        B(g,glass,.61,.68,.1,0,h+.55,side*2.44);
      }
    }
    B(g,trim,cross ? .24 : 5,.24,cross ? 5 : .24,0,h+r+.08,0);
    if (!workshop) {
      B(g,'#b6684e',.66,r+.82,.67,1.24,h+r*.5+.36,-.85);
      B(g,trim,.82,.23,.85,1.24,h+r+.78,-.85);
      if (style%3!==1) chimneys.push(g.localToWorld(new T.Vector3(1.24,h+r+.92,-.85)));
    }
    // Batch the street in short runs. The shutters keep their original
    // house pivots so the morning wave travels from window to window.
    const key = Math.round(x / 18) + '/' + Math.round(z / 28);
    if (!rows.has(key)) rows.set(key, G(root));
    for (const piece of g.children.slice()) rows.get(key).attach(piece);
  }

  // Houses in the narrow gaps between yards and on the far side of each
  // district. Leave the cross-town lane and northern return trail open.
  for (const [i,z] of [-24,-18,-2,3.4,8.8,21].entries())
    house(39.4+.55*cos(i),z,-1.42+.12*sin(i),i===3 || i===4 ? 1 : 2,i,1.8+sin(i));
  for (const [i,x] of [13.9,19.7].entries())
    house(x,-3,-.48+i*.13,i===0 ? 2 : 1,i+1);
  for (const [i,x] of [14,19.6,25.2,30.8].entries())
    house(x,31.1,-2.43-i*.12,2,i+2);
  for (const [i,z] of [-25,-19,-13,-7,-1,5,11,17].entries())
    house(81+1.2*sin(i),z,-1.23+.2*cos(i),3+i%2,i+2,2+2*sin(i));
  for (const [i,z] of [-26,-20,-14,-8,-2,4,10,16].entries())
    house(-93+.55*sin(i),z,1.41+.18*sin(i),1+i%2,i);

  // Window boxes and individual tiles are only a few pixels across on
  // the far side of the valley. Keep the painted silhouette and shutters.
  const streets = [];
  for (const row of rows.values()) {
    const skyline = K.distantBuilding(row);
    skyline.geometry.computeBoundingSphere();
    streets.push({row, skyline, center: skyline.geometry.boundingSphere.center});
    batchScenery(row, undefined, true);
  }

  // Leave open sky between the clock and the cascade behind Tsuki’s ears.
  const tower = G(root,39.2,-2.75,15.3,-1.43);
  tower.name = 'Sunrise clock';
  solids.push({x:39.2,z:15.3,r:2.3,tall:true});
  B(tower,'#e7935b',4.1,12,4.1,0,6,0);
  for (const x of sides) for (const z of sides)
    B(tower,butter,.35,12,.35,x*1.95,6,z*1.95);
  for (const y of [5.4,9,12,15.8]) B(tower,'#803c30',4.66,.39,4.66,0,y,0);
  B(tower,'#ffdfa1',4.22,3.65,4.22,0,13.9,0);
  for (let i=0;i<4;i++) {
    const face = G(tower,0,13.9,0,i*PI/2);
    for (const [color,r,z] of [[glass,1.63,2.13],[brass,1.49,2.2],[butter,1.34,2.26]])
      C(face,color,r,r,.11,0,0,z,32).rotation.x=PI/2;
    for (let k=0;k<12;k++) {
      const a=k*PI/6;
      B(face,trim,.12,.26,.06,1.12*sin(a),1.12*cos(a),2.33).rotation.z=-a;
    }
    for (const [angle,len] of [[-.58,.98],[2.05,.75]])
      B(face,glass,.15,len,.08,-sin(angle)*len/2,cos(angle)*len/2,2.39).rotation.z=angle;
    for (const side of sides) B(face,glass,.66,1.9,.12,side*.66,-3.43,2.07);
    for (const part of face.children.slice()) tower.attach(part);
  }
  N(tower,'#206366',3.8,3,0,17.5,0);
  C(tower,'#ffc765',.82,.95,1.45,0,19.4,0);
  N(tower,'#184946',1.38,3.32,0,21.71,0,8);
  S(tower,brass,.39,0,23.3,0);
  batchScenery(tower);

  // A spring cuts down through the red roofs. The brook winds north to a
  // rocky sink, stopping short of the northern trail and the project plots.
  const falls = G(root,39,0,-10,-.99);
  falls.name = 'Cascade';
  const rock = new T.DodecahedronGeometry(1);
  for (let i=-3;i<=3;i++) {
    const h = 12.7 - Math.abs(i)*1.28 + random();
    const z = i===0 ? -1 : random()*.6;
    const cliff = add(falls,rock,mat(['#817679','#706270','#998576'][(i+3)%3]),i*1.1,h*.41,z);
    cliff.scale.set(2,h*.72,2.08);
    cliff.rotation.y = i;
    const moss = add(falls,rock,mat('#7e9945'),i*1.1,h*1.01,z);
    moss.scale.set(1.85,.95,2.1);
    if (i) {
      for(let k=0;k<3;k++) N(falls,['#305849','#366c51','#528658'][k],1.07-.19*k,2.5,i*1.1,h+1+k*.88,z,8);
    }
    const at = falls.localToWorld(new T.Vector3(i*1.1,0,z));
    solids.push({x:at.x,z:at.z,r:2.03,tall:true});
  }
  // Keep the full span of the cascade wheel clear, including its two supports.
  const sluice = G(root,34.6,4.6,-7.4,-.97);
  sluice.scale.setScalar(1.52);
  for (const d of [-1.78,0,1.78]) {
    const {x,z} = sluice.localToWorld(new T.Vector3(d,0,0));
    solids.push({x,z,r:1.96,tall:true});
  }
  const stream = G(root);
  stream.name = 'Upper brook';
  const foam = '#e2ffff';
  const path = new T.CatmullRomCurve3([
    [36, -8],[33.75,-11],[34.5,-15],[33.4,-20],[34.8,-23.7]
  ].map(([x,z])=>new T.Vector3(x,0,z)));
  const points = [], faces = [], glints = [];
  const gleam = new T.InstancedMesh(new T.BoxGeometry(1,.025,.09), K.glow(foam), 17);
  stream.add(gleam);
  for(let i=0;i<=48;i++) {
    const p = path.getPoint(i/48), n = path.getTangent(i/48);
    const width = 1.18+.22*sin(i*.25);
    for (const side of sides) {
      const x = p.x+side*width*n.z, z = p.z-side*width*n.x;
      const y = terrain(x,z);
      points.push(x,y+.15,z);
      const stone = add(stream,rock,mat(i%4 ? '#958675' : '#778943'),x,y+.07,z);
      stone.scale.set(.48,.32+random()*.32,.47);
    }
    if(i%3===0) {
      solids.push({x:p.x,z:p.z,r:width+.16});
      const j = points.length - 6;
      const sparkle = new T.Object3D();
      sparkle.position.set(p.x,(points[j+1]+points[j+4])/2+.04,p.z);
      sparkle.rotation.z = Math.atan2(points[j+1]-points[j+4],width*2);
      glints.push(sparkle);
    }
    const j = i*2;
    if(i) faces.push(j-2,j-1,j,j,j-1,j+1);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(points,3));
  geo.setIndex(faces);
  geo.computeVertexNormals();
  add(stream,geo,K.toon({color:'#309ea9',side:T.DoubleSide})).castShadow=false;
  const spray = new T.InstancedMesh(new T.IcosahedronGeometry(1,0),mat(foam),64);
  falls.add(spray);
  for(let i=-4;i<=4;i++) {
    const sheet = B(falls,i%3 ? '#69d6e4' : '#ace8f0',.39,13.16,.55,i*.34,7.08,2.28+.15*cos(i));
    sheet.rotation.x=-.091;
    S(falls,foam,.52,i*.34,.96,2.76,1.25,.82,1.51);
    S(falls,foam,.4,i*.34,13.53,1.72,1.27,.75,1.32);
  }
  batchScenery(stream);
  batchScenery(falls);

  // A sewn balloon drifts above Workshop Row. The lobe seams and the
  // basket share a single paint pass, with no shadow map for the skyline.
  const balloon = G(root);
  balloon.name = 'Festival balloon';
  const profile = [[.72,-3.1],[1.25,-2.4],[2.46,-1.05],[3,.04],
    [3.08,1.12],[2.8,2.02],[2.18,2.82],[1.31,3.42],[.48,3.64],[.01,3.7]]
    .map(([r,h]) => new T.Vector2(r,h));
  const gore = new T.LatheGeometry(profile, 4, 0, PI/6);
  const seam = gore.attributes.position;
  for (let i=0; i<seam.count; i++) {
    const swell = 1 + .052*sin(PI*Math.floor(i/profile.length)/4);
    seam.setXYZ(i,seam.getX(i)*swell,seam.getY(i),seam.getZ(i)*swell);
  }
  gore.computeVertexNormals();
  for (let i=0; i<12; i++) {
    const paint = ['#be402e','#ffebbb','#e96332','#ffcf72'][i%4];
    add(balloon,gore,mat(paint)).rotation.y = i*PI/6;
  }
  C(balloon,'#1a6b63',.8,.64,.45,0,-3.23,0,12);
  C(balloon,brass,.68,.68,.14,0,-3.46,0,12);
  for (const x of sides) for (const z of sides)
    B(balloon,trim,.065,1.18,.065,.43*x,-3.99,.43*z);
  B(balloon,'#a96530',1.12,.86,1.12,0,-4.91,0);
  for (const y of [-4.56,-5.13]) B(balloon,brass,1.19,.13,1.19,0,y,0);
  balloon.traverse(piece => { piece.castShadow = false; });
  batchScenery(balloon, K.toon({vertexColors:true, fogScale:.6}));
  root.updateMatrixWorld(true);
  const blinds = new T.InstancedMesh(new T.BoxGeometry(.5,1.43,.09),K.cutaway(K.toon()),shutters.length);
  blinds.name = 'Village shutters';
  const puff = new T.InstancedMesh(new T.IcosahedronGeometry(1,1),
    new T.MeshBasicMaterial({color:'#fff6eb',transparent:true,opacity:.29,depthWrite:false}),chimneys.length*5);
  puff.name = 'Chimney smoke';
  root.add(blinds,puff);
  const m = new T.Object3D();
  shutters.forEach(({wood},i)=>blinds.setColorAt(i,new T.Color(wood)));
  const lastShutter = Math.max(...shutters.map(s => s.delay + .55));
  let last;
  function update(elapsed,time) {
    balloon.position.set(80 + 5*sin(time*.039), 30.8 + 1.4*sin(time*.24), 48 + 6*sin(time*.054));
    balloon.rotation.set(.04*sin(time*.3), .1 + .32*sin(time*.164), .067*cos(time*.3));
    const detail = K.isMobile ? 44 : 58;
    for (const {row, skyline, center} of streets) {
      const d = (center.x - K.playerPos.x) ** 2 + (center.z - K.playerPos.z) ** 2;
      row.visible = d < detail * detail;
      skyline.visible = !row.visible;
    }
    const opening = Math.min(lastShutter,elapsed);
    if (opening !== last) {
      shutters.forEach(({g,x,y,hinge,delay},i)=>{
        const a = 2.96*T.MathUtils.smoothstep(opening,delay,delay+.55);
        m.position.set(x-hinge*.25*cos(a),y,2.27+.25*sin(a));
        m.rotation.y=hinge*a;
        m.scale.setScalar(1);
        m.updateMatrix();
        blinds.setMatrixAt(i,m.matrix.premultiply(g.matrixWorld));
      });
      blinds.instanceMatrix.needsUpdate=true;
      last=opening;
    }
    for (let i=0;i<glints.length;i++) {
      glints[i].scale.x = .04+.42*Math.pow(Math.sin(time*2.5+i*7.3),6);
      glints[i].updateMatrix();
      gleam.setMatrixAt(i,glints[i].matrix);
    }
    gleam.instanceMatrix.needsUpdate = true;
    for (let j=0;j<spray.count;j++) {
      const u = (.618*j+time*.58)%1;
      m.position.set(1.28*sin(j*9),13.53-12.64*u*u,2.15+1.2*u*u+.09*sin(j));
      m.scale.set(.048,.1+.38*u,.075);
      m.rotation.set(0,0,0);
      m.updateMatrix();
      spray.setMatrixAt(j,m.matrix);
    }
    spray.instanceMatrix.needsUpdate=true;
    puff.visible=elapsed>2;
    if (!puff.visible) return;
    chimneys.forEach((p,i)=>{
      for (let j=0;j<5;j++) {
        const t = (j*.2+i*.47+time*.24)%1;
        const size = (.18+.6*t)*Math.min(1,(elapsed-2)*.5)*Math.sin(PI*t)**.5;
        m.position.set(p.x+1.35*t*t,p.y+3.55*t,p.z+.26*sin(8*t+i));
        m.scale.set(size,size*.82,size);
        m.updateMatrix();
        puff.setMatrixAt(5*i+j,m.matrix);
      }
    });
    puff.instanceMatrix.needsUpdate=true;
  }
  return {sluice, update};
};
