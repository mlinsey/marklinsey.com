// Workshop Row's four hand-operated street automata.
(() => {
  'use strict';
  const K = window.Kit, T = K.T;
  const {B, C, S, R, G, add, mat} = K;
  const ink = '#334344', wood = '#84523b', gold = '#d6a35d', ivory = '#fff0cf';
  const teal = '#36837d', red = '#b84d3a', stone = '#c4ae8e', blue = '#4c6984';
  const paint = K.toon({vertexColors: true});
  const labels = new Map();
  const moving = new WeakSet();
  function pivot(g, x, y, z) {
    const p = G(g, x, y, z);
    moving.add(p);
    return p;
  }
  // Bake rigid parts in the coordinates of their nearest moving joint.
  // r149's packaged glTF loader keeps BufferGeometryUtils inside its closure.
  function batch(root, material = paint) {
    root.updateWorldMatrix(true, true);
    function bake(joint) {
      const inverse = joint.matrixWorld.clone().invert();
      const bins = [[], []];
      function visit(node) {
        if (moving.has(node)) { bake(node); return; }
        if (node.isMesh && !node.material.map) {
          const geometry = node.geometry.index ? node.geometry.toNonIndexed() : node.geometry.clone();
          geometry.applyMatrix4(inverse.clone().multiply(node.matrixWorld));
          geometry.computeBoundingBox();
          const size = geometry.boundingBox.getSize(new T.Vector3());
          bins[+(Math.max(size.x, size.y, size.z) >= .3)].push([geometry, node.material.color]);
          node.removeFromParent();
        } else node.children.slice().forEach(visit);
      }
      joint.children.slice().forEach(visit);
      bins.forEach((pieces, shadow) => {
        if (!pieces.length) return;
        const length = pieces.reduce((n, [geo]) => n + geo.attributes.position.count * 3, 0);
        const pos = new Float32Array(length), norm = new Float32Array(length), rgb = new Float32Array(length);
        let offset = 0;
        for (const [geo, pigment] of pieces) {
          const {position, normal} = geo.attributes;
          pos.set(position.array, offset);
          norm.set(normal.array, offset);
          for (let i = 0; i < position.count; i++, offset += 3) pigment.toArray(rgb, offset);
          geo.dispose();
        }
        const geo = new T.BufferGeometry();
        for (const [name, data] of [['position', pos], ['normal', norm], ['color', rgb]]) {
          geo.setAttribute(name, new T.BufferAttribute(data, 3));
        }
        add(joint, geo, material).castShadow = !!shadow;
      });
    }
    bake(root);
  }

  function sign(g, words, x, y, z, w, h, bg = ink, fg = ivory) {
    const key = [words,w,h,bg,fg].join('|');
    if (!labels.has(key)) {
      const height = Math.round(256*h/w);
      labels.set(key, K.art(256, height, c => {
        c.fillStyle = bg; c.fillRect(0,0,256,height);
        c.strokeStyle = fg; c.lineWidth = 3; c.strokeRect(5,5,246,height-10);
        c.fillStyle = fg; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.font = 'bold ' + Math.round(height*.62) + 'px Georgia, serif';
        c.fillText(words,128,height*.52,230);
      }));
    }
    return K.PL(g, labels.get(key), w, h, x, y, z);
  }
  function relief(g, color, points, depth, x, y, z) {
    const shape = new T.Shape();
    points.forEach(([a,b], i) => i ? shape.lineTo(a,b) : shape.moveTo(a,b));
    shape.closePath();
    return add(g, new T.ExtrudeGeometry(shape, {depth, bevelEnabled:false}), mat(color), x,y,z);
  }
  function turned(g, color, profile, x, y, z) {
    return add(g,new T.LatheGeometry(profile.map(([r,h]) => new T.Vector2(r,h)),32),mat(color),x,y,z);
  }
  function rod(g,color,a,b,r) {
    const d = new T.Vector3(b[0]-a[0],b[1]-a[1],b[2]-a[2]);
    const mesh = C(g,color,r,r,d.length(),(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2,10);
    mesh.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),d.normalize());
  }
  function roundel(g,color,r,x,y,z,depth=.1) {
    C(g,color,r,r,depth,x,y,z,32).rotation.x = Math.PI/2;
  }
  const stage = (t,a,b) => {
    const p = Math.max(0,Math.min(1,(t-a)/(b-a)));
    return p*p*(3-2*p);
  };
  function exhibit(build, side, look, z = 3.45) {
    return (g,block) => {
      const x = side*3.15;
      const root = G(g,x,0,z,side*-.34);
      const built = build(root);
      const pose = built.pose || built;
      block(x,z,1.94,true);
      batch(root, built.material);
      const out = {focus:{x,z,y:look}, tick:pose};
      if (built.interact) {
        out.interact = built.interact;
        out.interactLabel = built.interactLabel;
        out.interactGroup = root;
      }
      return out;
    };
  }

  // An upright problem board with ledges for its carved relief pieces.
  function court(g) {
    for (const x of [-1.18,1.18]) {
      B(g,stone,.52,.28,1.15,x,.14,0);
      B(g,wood,.29,2.75,.37,x,1.65,-.064);
      S(g,gold,.16,x,3.12,0);
    }
    B(g,'#592e24',2.64,2.64,.24,0,1.75,0);
    B(g,gold,2.46,2.46,.012,0,1.75,.128);
    for (const x of [-1.26,1.26]) {
      B(g,gold,.024,2.72,.02,x,1.71,.197);
      for (const y of [.45,2.98]) B(g,gold,.1,.1,.025,x,y,.21).rotation.z=Math.PI/4;
    }
    const cell=.265;
    for(let row=-4;row<=4;row++) for(let col=-4;col<=4;col++) {
      B(g,(row+col)%2 ? '#43847a' : '#efc98a',cell,cell,.035,col*cell,1.75+row*cell,.136);
    }
    for(const y of [1.75-cell*3.5,1.75+cell*2.5,1.75-cell*.5,1.75+cell*.5]) {
      B(g,gold,2.4,.027,.14,0,y,.19);
    }
    // Keep the files readable while the knight hovers in front of the king.
    K.PL(g,K.art(576,64,c => {
      c.fillStyle = '#183c3b'; c.fillRect(0,0,576,64);
      for (let i=0;i<9;i++) K.text(c,String(i+1),32+64*i,34,ivory,46);
    },false),cell*9,cell,0,2.958,.22);
    function knight(p,x,y,k) {
      const horse=G(p,x,y,.16); horse.scale.setScalar(k);
      relief(horse,ivory,[[-.11,0],[.11,0],[.07,.18],[.12,.2],[.16,.16],[.19,.25],[.1,.36],[.055,.43],[.023,.36],[-.04,.39],[-.105,.25],[-.065,.1]],.085,0,0,0);
      S(horse,ink,.015,.078,.297,.09);
    }
    function tile(p,x,y,k,glyph='歩',hue=red,face=gold) {
      const piece=G(p,x,y,.16); piece.scale.setScalar(k);
      relief(piece,gold,[[-.12,0],[.12,0],[.1,.24],[0,.31],[-.1,.24]],.085,0,0,0);
      const label=sign(piece,glyph,0,.143,.087,.198,.219,face,hue);
      label.material.emissive.set(face).multiplyScalar(.22);
    }
    function checker(p,x,y,hue=red,crowned=false) {
      const piece=G(p,x,y,.185);
      const disc=C(piece,hue,.112,.112,.048,0,0,0,18);
      disc.rotation.x=Math.PI/2;
      R(piece,gold,.108,.014,0,0,.022);
      R(piece,ivory,.062,.009,0,0,.025);
      if (crowned) {
        const top=C(piece,hue,.104,.104,.044,0,0,.042,18);
        top.rotation.x=Math.PI/2;
        R(piece,gold,.10,.015,0,0,.064);
        S(piece,gold,.026,0,0,.068);
        for (const dx of [-.042,0,.042]) B(piece,gold,.018,.046,.016,dx,.018,.066);
      }
      return piece;
    }
    for(const i of [-4,-2,0,2,4]) {
      if (Math.abs(i)===4) {
        const rook=G(g,i*cell,.836,.19);
        turned(rook,ivory,[[0,0],[.092,0],[.085,.043],[.055,.072],[.052,.19],[.088,.209],[.088,.246],[0,.246]],0,0,0);
        for(let j=0;j<4;j++) B(rook,ivory,.052,.051,.053,.056*Math.cos(j*Math.PI/2),.264,.056*Math.sin(j*Math.PI/2));
      } else knight(g,i*cell,.836,.73);
      tile(g,i*cell,2.429,.78);
    }
    for (const i of [-3, 3]) {
      checker(g, i * cell, .955, red, false);
      checker(g, i * cell, 2.548, ivory, false);
    }
    const pawn=pivot(g,0,0,0), captive=pivot(g,0,0,0), goldGeneral=pivot(g,1.54,1.72,0);
    const crownedChecker=pivot(g,-2*cell,1.75-cell,0);
    crownedChecker.name='CrownedChecker';
    tile(pawn,0,0,.78); knight(captive,0,0,.96);
    tile(goldGeneral,0,0,.86,'金','#b83227','#ffcf66');
    checker(crownedChecker,0,0,red,true);
    goldGeneral.visible=false;
    crownedChecker.visible=false;
    // Golden tile highlight ring pulsing under the active square during interactive play.
    const highlight=pivot(g,0,1.75,.158);
    const ringMat=new T.MeshBasicMaterial({color:'#ffe066',transparent:true,opacity:.94,depthWrite:false});
    const padMat=new T.MeshBasicMaterial({color:'#ffd24c',transparent:true,opacity:.38,depthWrite:false});
    const ringMesh=R(highlight,ringMat,.165,.026,0,0,.012);
    ringMesh.castShadow=false;
    moving.add(ringMesh);
    const padMesh=K.PL(highlight,padMat,.265,.265,0,0,0);
    padMesh.castShadow=false;
    moving.add(padMesh);
    highlight.visible=false;
    B(g,wood,.63,.17,.64,1.55,1.64,0);
    rod(g,gold,[1.18,1.19,0],[1.66,1.56,0],.055);
    sign(g,'IN HAND',1.54,1.64,.325,.56,.14);
    B(g,wood,1.94,.27,.17,0,.417,.035);
    sign(g,'DROPSTONE  •  IX',0,.417,.126,1.83,.21);
    const captains = window.buildCaptains(g,pivot);
    const moves = [
      {label:'Chess Knight Strike & Flip', thought:'That knight switched sides!'},
      {label:'Shogi Gold General Drop', thought:'Shogi drop — sneaky!'},
      {label:'Checkers Crowned Double-Jump', thought:'Double-jump! Crown that rabbit!'},
      {label:'All-Captains Rematch Rally', thought:'Go bear! Go fox! Go rabbit!'},
    ];
    let moveIdx = -1, playAt = -1, lastT = -1, lastTime = 0;
    // On approach the bear plays an L, the fox takes the knight and the
    // bear's visor drops. Rewind the capture before setting up the next turn.
    const pose=(t,time) => {
      lastT = t; lastTime = time;
      if (moveIdx < 0) {
        highlight.visible = false;
        goldGeneral.visible = false;
        crownedChecker.visible = false;
        captive.rotation.y = 0;
        const idle = t < 0, beat = time % 8;
        const advance = idle ? stage(beat,.45,1.15)-stage(beat,6.3,7.12) : 1;
        const capture = idle ? Math.min(beat-1.85,6-beat) : t;
        const take=stage(capture,.35,1.13), hand=stage(capture,.04,1.31);
        const drop=idle ? 0 : stage(t,1.86,2.85);
        pawn.position.set(0,1.629+cell*take,.17*Math.sin(Math.PI*take));
        captive.position.set(
          -2*cell*(1-advance) + 1.54*hand-(1.54-cell*2)*drop,
          1.629+cell*(advance-hand+drop)+.096*hand*(1-drop)+
            .4*Math.sin(Math.PI*advance)+.52*(Math.sin(Math.PI*hand)+Math.sin(Math.PI*drop)),
          .28*Math.sin(Math.PI*advance)+.13*(hand-drop));
        captive.rotation.z=-.18*Math.sin(Math.PI*advance);
        captains({
          time, settled:t >= 3.5,
          move:idle ? stage(beat,.1,.55)-stage(beat,1.15,1.7) : 0,
          take:hand, check:drop, jump:0, file:captive.position.x/1.54,
        });
        return;
      }
      const dtPlay = Math.max(0, time - playAt);
      const u = dtPlay + .32;
      highlight.visible = true;
      const pulse = 1 + .22 * Math.sin(time * 9);
      ringMesh.scale.setScalar(pulse);
      ringMat.opacity = .74 + .24 * Math.sin(time * 9);
      padMat.opacity = .24 + .18 * Math.sin(time * 9);
      if (moveIdx === 0) {
        // Chess Knight strike & side-switching flip across the board.
        goldGeneral.visible = false;
        crownedChecker.visible = false;
        const leap = stage(u, 0, 1.15);
        const flip = stage(u, .22, 1.05);
        const knock = stage(u, .65, 1.55);
        const hop = Math.sin(Math.PI * leap);
        captive.position.set(
          -2*cell + 3*cell*leap,
          1.629 + 2*cell*leap + .56*hop,
          .42*hop);
        captive.rotation.y = Math.PI * flip;
        captive.rotation.z = -.28 * hop;
        pawn.position.set(
          1.54*knock,
          1.629 + .10*knock + .48*Math.sin(Math.PI*knock),
          .22*Math.sin(Math.PI*knock));
        highlight.position.set(cell, 1.75 + 2*cell, .158);
        captains({
          time, settled: false,
          move: .82 + .18*Math.sin(time*7),
          take: .65 + .30*Math.sin(time*6),
          check: .35 + .25*Math.cos(time*5),
          jump: .18,
          file: captive.position.x / 1.54,
        });
      } else if (moveIdx === 1) {
        // Shogi Gold General dramatic drop from IN HAND onto center check square.
        goldGeneral.visible = true;
        crownedChecker.visible = false;
        const drop = stage(u, 0, 1.10);
        const impact = stage(u, .85, 1.45);
        const arc = Math.sin(Math.PI * drop);
        goldGeneral.position.set(
          1.54*(1 - drop),
          1.72 + (1.629 + cell - 1.72)*drop + .68*arc,
          .38*arc);
        goldGeneral.rotation.z = .26 * arc;
        captive.position.set(
          cell - 2*cell*impact,
          1.629 + 2*cell - 3*cell*impact + .32*Math.sin(Math.PI*impact),
          .22*Math.sin(Math.PI*impact));
        captive.rotation.y = Math.PI * (1 - impact);
        captive.rotation.z = .22 * Math.sin(Math.PI * impact);
        pawn.position.set(-cell*drop, 1.629 + 2*cell*drop, .16*arc);
        highlight.position.set(0, 1.75 + cell, .158);
        captains({
          time, settled: false,
          move: .2,
          take: .92,
          check: .82 + .18*Math.sin(time*8),
          jump: .22,
          file: goldGeneral.position.x / 1.54,
        });
      } else if (moveIdx === 2) {
        // Checkers double diagonal jump across open middle squares (col -3,row -2 -> -1,0 -> +1,+2).
        goldGeneral.visible = false;
        crownedChecker.visible = true;
        const hop1 = stage(u, 0, .68);
        const hop2 = stage(u, .68, 1.36);
        const arc1 = Math.sin(Math.PI * hop1);
        const arc2 = Math.sin(Math.PI * hop2);
        const cx = (-3 + 2 * hop1 + 2 * hop2) * cell;
        const cy = 1.75 + (-2 + 2 * hop1 + 2 * hop2) * cell;
        crownedChecker.position.set(cx, cy, .46 * (arc1 + arc2));
        crownedChecker.rotation.z = -.24 * arc1 + .24 * arc2;
        captive.position.set(-2 * cell * (1 - hop1) + 1.54 * hop1, 1.629 + .1 * hop1 + .38 * arc1, .2 * arc1);
        captive.rotation.y = Math.PI * hop1;
        captive.rotation.z = .2 * arc1;
        pawn.position.set(1.54 * hop2, 1.629 + cell * (1 - .8 * hop2) + .4 * arc2, .2 * arc2);
        highlight.position.set(cell, 1.75 + 2 * cell, .158);
        const cheerFade = 1 - stage(u, 1.6, 3.0);
        captains({
          time, settled: false,
          move: .35,
          take: .88 * cheerFade + .25 * (1 - cheerFade),
          check: .45 * cheerFade,
          jump: Math.max(arc1, arc2, .82 * cheerFade),
          file: crownedChecker.position.x / 1.54,
        });
      } else {
        // All-Captains rematch rally across the center squares.
        goldGeneral.visible = true;
        crownedChecker.visible = true;
        const rally = .5 + .5 * Math.sin(u * 3.1);
        const hopK = Math.abs(Math.sin(u * 3.1));
        const hopG = Math.abs(Math.cos(u * 3.1));
        captive.position.set(
          (-2 + 4*rally)*cell,
          1.629 + cell*(rally - .5) + .36*hopK,
          .28*hopK);
        captive.rotation.y = Math.PI * rally;
        captive.rotation.z = -.20 * Math.cos(u * 3.1);
        goldGeneral.position.set(
          (2 - 3*rally)*cell,
          1.629 + cell*(1.5 - rally) + .34*hopG,
          .26*hopG);
        goldGeneral.rotation.z = .18 * Math.sin(u * 3.1);
        crownedChecker.position.set(
          (-2 + 4*(1 - rally))*cell,
          1.75 + cell*(2.2*rally - .8),
          .34*hopG);
        crownedChecker.rotation.z = .22 * Math.sin(u * 3.1);
        pawn.position.set(0, 1.629 + cell*hopK, .18*hopK);
        highlight.position.set((rally - .5)*2*cell, 1.75 + cell*(.5*rally), .158);
        captains({
          time, settled: false,
          move: .5 + .5*Math.sin(time*7),
          take: .65 + .35*Math.sin(time*5.5),
          check: .65 + .35*Math.cos(time*5.5),
          jump: .65 + .35*Math.sin(time*6.2),
          file: captive.position.x / 1.54,
        });
      }
    };
    const interact = (clock) => {
      const now = Number.isFinite(clock) ? clock : lastTime;
      moveIdx = (moveIdx + 1) % moves.length;
      playAt = now;
      pose(lastT, now);
      return {
        label: moves[moveIdx].label,
        thought: moves[moveIdx].thought,
        sound: 'crossboard',
        step: moveIdx,
      };
    };
    // Lift the backlit faces on the east-facing court.
    const material = K.toon({vertexColors:true, color:new T.Color(1.85,1.9,2)});
    return {pose, material, interact, interactLabel:'Play board move'};
  }

  // A parade drum carries the regiment. Its spiral helicon has a hollow bell.
  function green(g) {
    C(g,wood,1.54,1.42,.9,0,.45,0,32);
    for(const y of [.09,.85]) C(g,gold,1.57,1.57,.12,0,y,0,32);
    C(g,'#688c67',1.54,1.54,.075,0,.947,0,32);
    for(let i=0;i<20;i++) {
      const a=i*Math.PI/10,b=a+Math.PI/10;
      rod(g,ivory,[1.52*Math.cos(a),i%2?.13:.8,1.52*Math.sin(a)],[1.52*Math.cos(b),i%2?.8:.13,1.52*Math.sin(b)],.032);
    }
    const horn=G(g,0,.984,-.64);
    for(const x of [-.47,.47]) rod(horn,wood,[x,0,0],[x*.8,.68,0],.11);
    R(horn,gold,.62,.114,0,1.17,0);
    const bell=G(horn,.55,1.37,0);
    bell.rotation.z=-.3; bell.rotation.x=.79;
    turned(bell,gold,[[.102,0],[.14,.35],[.23,.6],[.42,.8],[.62,.9],[.64,.96],[.58,.97],[.38,.84],[.19,.63],[.092,.35],[0,.25]],0,0,0);
    for(let i=0;i<3;i++) {
      rod(horn,gold,[-.25+i*.22,.82,.04],[-.25+i*.22,1.42,.04],.066);
      C(horn,ivory,.09,.09,.04,-.25+i*.22,1.44,.04,12);
    }
    const pulse=pivot(bell,0,.98,0);
    R(pulse,ivory,.62,.032,0,0,0).rotation.x=Math.PI/2;
    // The rear rank are wind-up visitors from Brightside, with enamel visors.
    const units=[], arms=[];
    for(let i=0;i<8;i++) {
      const u=pivot(g,0,.984,0);
      for(const x of [-.065,.065]) B(u,ink,.1,.13,.16,x,.065,0);
      C(u,i<4?teal:red,.13,.16,.29,0,.265,0);
      B(u,ivory,.037,.28,.024,0,.27,.137).rotation.z=.32;
      const head=pivot(u,0,.4,0);
      if (i < 4) {
        S(head,'#dbac79',.113,0,.09,0);
        C(head,ink,.13,.113,.19,0,.245,0,10);
        S(head,gold,.057,.068,.372,0,1,1.7,1);
        for (const x of [-.044,.044]) S(head,ink,.017,x,.09,.105);
      } else {
        B(head,red,.26,.22,.2,0,.11,0);
        B(head,ink,.23,.12,.025,0,.12,.1);
        for (const x of [-.06,.06]) S(head,'#a2ffe3',.026,x,.12,.117);
        C(head,gold,.017,.024,.09,0,.26,0);
        for (const x of [-.043,.043]) R(head,gold,.044,.015,x,.33,0);
      }
      const arm=pivot(u,-.16,.38,0);
      B(arm,i<4?teal:red,.06,.2,.06,0,-.09,0);
      S(arm,'#dbac79',.035,0,-.2,0);
      units.push(u); arms.push(arm);
    }
    // Where unit i stands as the fan (p=0) wheels into a line facing out (p=1).
    const layout=(i,p)=>{
      const row=Math.floor(i/4), file=i%4-1.5, a=file*.47, slot=(i%4)*2+row;
      const fan={x:file*.65+(row-.5)*.24, z:.24+row*.68+Math.cos(a)*.24};
      return {x:fan.x+((slot-3.5)*.36-fan.x)*p, z:fan.z+(.62-fan.z)*p+.3*Math.sin(Math.PI*p), a:a*(1-p)};
    };
    const pose=(t,idle) => {
      const p=stage(t,.52,2.63), salute=stage(t,2.7,3.05);
      const wave=stage(t,.06,1.33);
      pulse.visible=t>=0&&wave<1; pulse.position.y=.98+wave*.9; pulse.scale.setScalar(.85+wave*.46);
      for(let i=0;i<units.length;i++) {
        const u=units[i], at=layout(i,p);
        u.position.x=at.x;
        u.position.z=at.z;
        u.rotation.y=at.a+(t<0?.15*Math.sin(idle+i):0);
        u.rotation.z=.09*Math.sin(5*Math.PI*p)*(1-p);
        arms[i].rotation.set(.5*salute,0,2.5*salute);
      }
    };
    return pose;
  }

  // A cast-iron school press. The slotted guide keeps the die square on the papers.
  function school(g) {
    B(g,stone,2.92,.22,1.8,0,.11,0);
    for(const x of [-.98,.98]) {
      relief(g,teal,[[-.32,0],[.32,0],[.19,.62],[.35,.83],[-.35,.83],[-.18,.62]],1.26,x,.22,-.64);
    }
    B(g,wood,2.8,.18,1.64,0,1.14,0);
    relief(g,teal,[[-.41,0],[.33,0],[.23,.83],[.42,1.09],[1.23,1.16],[1.24,1.58],[.23,1.65],[-.34,1.36]],.46,-.68,1.23,-.31);
    const wheel=pivot(g,-.71,2.38,.22);
    R(wheel,gold,.48,.069,0,0,0);
    for(let i=0;i<6;i++){
      const a=i*Math.PI/3; rod(wheel,gold,[0,0,0],[.47*Math.cos(a),.47*Math.sin(a),0],.042);
    }
    roundel(g,ink,.14,-.71,2.38,.29);
    C(g,gold,.235,.235,.34,.31,2.55,-.07);
    const die=pivot(g,.31,2.28,-.07);
    C(die,ink,.093,.093,1.06,0,.24,0);
    B(die,red,.67,.17,.55,0,-.36,0);
    const paper=pivot(g,.31,1.23,.53);
    for(let i=0;i<3;i++) B(paper,ivory,.63,.025,.5,i*.014,.014+i*.027,0,i*.034);
    B(g,wood,2.47,.24,.17,0,.943,.64);
    const grades=pivot(g,0,0,0);
    const diploma = sign(grades,'A+',.31,1.44,.29,.43,.26,red);
    diploma.name = 'GraduationGrade';
    const caps=[];
    for(let i=0;i<3;i++) {
      const x=(i-1)*.78;
      B(g,ink,.64,.29,.19,x,.94,.67);
      sign(g,['AI','ROBOTICS','FASHION'][i],x,.94,.769,.6,.215);
      const cap=pivot(g,x,1.23,.62);
      C(cap,blue,.165,.18,.14,0,.07,0);
      B(cap,ink,.39,.056,.39,0,.165,0,.65);
      rod(cap,gold,[0,.2,0],[.22,.18,.09],.016);
      S(cap,gold,.035,.22,.12,.09,.7,2,.7);
      caps.push(cap);
    }
    const pose=(t,idle)=>{
      const feed=stage(t,.13,1), hit=stage(t,1.0,1.55), rise=stage(t,1.55,2.05);
      wheel.rotation.z=t<0?.16*Math.sin(idle*1.4):.24-feed*2-hit*1.4+rise*.86;
      paper.position.z=.53-.6*feed;
      paper.position.y=1.23+.24*Math.sin(Math.PI*feed);
      die.position.y=2.28+.15*feed-.68*hit+.53*rise;
      grades.visible=hit===1;
      for(let i=0;i<caps.length;i++) {
        const cap=caps[i];
        const up=stage(t,1.67+i*.13,2.87+i*.13);
        cap.visible=up>0; cap.position.y=1.23+.89*Math.sin(up*Math.PI);
        cap.rotation.z=.55*Math.sin(up*2*Math.PI);
      }
    };
    return pose;
  }

  // Two blindfolded owl clerks guard a pigeonhole desk.
  function inquest(g) {
    B(g,wood,2.96,.92,1.27,0,.46,0);
    B(g,gold,3.05,.085,1.35,0,.95,0);
    for(let i=0;i<3;i++) {
      const x=(i-1)*.92;
      B(g,'#ad7654',.85,.68,.07,x,.48,.668);
      sign(g,['I','EVIDENCE','II'][i],x,.54,.71,.68,.21);
      B(g,gold,.23,.045,.09,x,.31,.735);
    }
    const heads=[];
    for(const x of [-.94,.94]) {
      C(g,ink,.39,.44,.17,x,1.075,0,16);
      turned(g,blue,[[0,0],[.32,0],[.41,.2],[.39,.52],[.26,.73],[0,.74]],x,1.16,0);
      for(const side of [-1,1]) S(g,teal,.22,x+side*.31,1.5,.015,.58,1.44,1);
      const head=pivot(g,x,1.93,0);
      S(head,wood,.41,0,.13,0,1,.88,.86);
      for(const s of [-1,1]){
        relief(head,wood,[[-.12,0],[.12,0],[s*.12,.32]],.16,s*.234,.29,-.04);
        S(head,ivory,.215,s*.154,.15,.21,1,1,.65);
      }
      B(head,ink,.72,.117,.08,0,.205,.34);
      relief(head,gold,[[-.084,0],[.084,0],[0,-.16]],.11,0,.123,.32);
      heads.push(head);
    }
    B(g,ink,.77,1.22,.27,0,1.6,-.13);
    for(const x of [-.39,.39]) B(g,gold,.075,1.26,.36,x,1.62,-.13);
    sign(g,'REVIEW',0,2.03,.011,.69,.195);
    const slip=pivot(g,0,1.29,.58);
    B(slip,ivory,.56,.47,.06,0,0,0);
    for(let i=0;i<4;i++) B(slip,i===1?red:ink,i===1?.43:.33,.033,.012,0,.155-i*.093,.036);
    const clamp=pivot(g,0,1.83,.105);
    for(const side of [-1,1]) {
      rod(clamp,gold,[side*.38,0,0],[side*.29,-.14,.15],.043);
      rod(clamp,gold,[side*.29,-.14,.15],[side*.19,-.14,.15],.043);
    }
    const drawer=pivot(g,0,.99,.24);
    B(drawer,ink,.74,.065,.58,0,.033,.16);
    B(drawer,red,.78,.18,.071,0,.09,.46);
    const stamp=pivot(g,0,1.48,.22);
    sign(stamp,'FILED',0,0,0,.63,.25,red);
    const pose=(t,idle)=>{
      const lift=stage(t,.15,1.15), catchSlip=stage(t,1.23,1.68), file=stage(t,1.83,2.8);
      for(let i=0;i<heads.length;i++) heads[i].rotation.y=t<0?.19*Math.sin(idle*.92+i):(i?-.36:.36)*lift;
      clamp.rotation.x=-.93*(1-catchSlip)+.48*file;
      const close=stage(t,2.81,3.43);
      drawer.position.z=.22+.37*lift-.34*close;
      slip.position.set(0,1.229+.62*lift-.763*file,.58-.4*lift+.57*file-.34*close);
      slip.rotation.z=t<0?0:.15*(1-catchSlip);
      slip.rotation.x=-file*Math.PI/2;
      stamp.visible=file===1;
      stamp.position.y=1.48+.34*catchSlip;
    };
    return pose;
  }

  Object.assign(window.TsukiExhibits ||= {}, {
    crossboard: exhibit(court,0,2,1.7),
    commander: exhibit(green,-1,1.8),
    crash: exhibit(school,1,1.9),
    bench: exhibit(inquest,-1,1.7),
  });
})();
