// Workshop Row's four hand-operated street automata.
(() => {
  'use strict';
  const K = window.Kit, T = K.T;
  const {B, C, S, R, G, add, mat} = K;
  const ink = '#334344', wood = '#84523b', gold = '#d6a35d', ivory = '#fff0cf';
  const teal = '#36837d', red = '#b84d3a', stone = '#c4ae8e', blue = '#4c6984';
  const copy = {
    crossboard: [0, 6.1, 'Capture, Hand, Drop', 'Only the shogi side can bring a captured piece back into play. Try it against a xiangqi army next. Tsuki, that’s what “drop it” means here.'],
    commander: [-1.5, 5.8, 'Wheel Into Formation', 'In Commander you can give orders by voice or text. On the Saltworks map you can even send a squad round the back. Don’t say “back door” too loudly around Tsuki.'],
    crash: [1.6, 5.7, 'A Page a Week', 'For Crash Atelier I build a tech pack for one garment, a page a week. Then I compare it with Ownthread’s version. Neither pattern calls for tooth marks.'],
    bench: [-1.55, 5.7, 'A Second Opinion', 'In Ownbench two judges grade the work without seeing the model names. Sometimes the right answer to a code review is “No, and here’s why.” Or one very firm bark.'],
  };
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
  function exhibit(id, build, side, look, z = 3.45) {
    return (g,block) => {
      const x = side*3.15;
      const root = G(g,x,0,z,side*-.34);
      const [ex,ez,title,line] = copy[id];
      const built = build(root);
      const pose = built.pose || built;
      block(x,z,1.94,true);
      // An inlaid maker's mark sits flush with the yard paving and can be tapped.
      const marker = G(g,ex,.043,ez);
      C(marker,gold,.33,.33,.009,0,.0045,0,24);
      C(marker,ink,.275,.275,.005,0,.0115,0,24);
      const badge = {crossboard:'歩', commander:'♫', crash:'A+', bench:'II'};
      sign(marker,badge[id],0,.015,0,.34,.34,ink,gold).rotation.x=-Math.PI/2;
      batch(marker); batch(root, built.material);
      let clock = -1;
      pose(-1,0);
      // A toy works in plot coordinates; root-local points are turned into them.
      const plot = (lx, lz) => ({x: x + lx*Math.cos(root.rotation.y) + lz*Math.sin(root.rotation.y),
        z: z - lx*Math.sin(root.rotation.y) + lz*Math.cos(root.rotation.y)});
      // settle(t) lets a won toy pick up the reveal from its own last pose.
      const settle = (t) => { clock = t; pose(t,0); };
      const toy = built.toy && built.toy({g, root, plot, marker: {x: ex, z: ez}, settle});
      return {toy, focus:{x,z,y:look}, egg:{x:ex,z:ez,title,line,
        reveal() { if (clock < 0) { clock = 0; pose(0,0); } }
      }, tick(t,dt) {
        if (clock >= 3.5 && !built.keepMoving) return;
        if (clock >= 0) clock = Math.min(3.5,clock+dt);
        pose(clock,t);
      }};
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
    for(const i of [-4,-2,0,2,4]) {
      if (Math.abs(i)===4) {
        const rook=G(g,i*cell,.836,.19);
        turned(rook,ivory,[[0,0],[.092,0],[.085,.043],[.055,.072],[.052,.19],[.088,.209],[.088,.246],[0,.246]],0,0,0);
        for(let j=0;j<4;j++) B(rook,ivory,.052,.051,.053,.056*Math.cos(j*Math.PI/2),.264,.056*Math.sin(j*Math.PI/2));
      } else knight(g,i*cell,.836,.73);
      tile(g,i*cell,2.429,.78);
    }
    const pawn=pivot(g,0,0,0), captive=pivot(g,0,0,0);
    tile(pawn,0,0,.78); knight(captive,0,0,.96);
    // The toy's king waits on the top ledge, between two pawns.
    const king=pivot(g,cell,2.429,0);
    king.name = 'Shogi king';
    tile(king,0,0,.86,'玉',ivory,red);
    S(king,red,.035,0,.31,.2);
    king.visible=false;
    B(g,wood,.63,.17,.64,1.55,1.64,0);
    rod(g,gold,[1.18,1.19,0],[1.66,1.56,0],.055);
    sign(g,'IN HAND',1.54,1.64,.325,.56,.14);
    B(g,wood,1.94,.27,.17,0,.417,.035);
    sign(g,'DROPSTONE  •  IX',0,.417,.126,1.83,.21);
    const captains = window.buildCaptains(g,pivot);
    // On approach the bear plays an L, the fox takes the knight and the
    // bear's visor drops. Rewind the capture before setting up the next turn.
    const pose=(t,time,play) => {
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
        take:hand, check:drop, miss:0, file:captive.position.x/1.54, ...play,
      });
    };
    // Lift the backlit faces on the east-facing court.
    const material = K.toon({vertexColors:true, color:new T.Color(1.85,1.9,2)});
    return {pose, material, keepMoving:true, toy:(spec)=>crossToy(spec,{g,captive,king,cell,pose})};
  }

  // Crossboard's toy: the pawn captures, and Tsuki drops the captured knight
  // back in to check the king. Files run 1-9 left to right; the knight sits
  // on the middle ledge, so it attacks the top ledge one file either side.
  // The reveal's own drop lands on file 7, so that is the one answer.
  const KING = 1, ANSWER = 2, START = 4;
  function crossToy({settle}, {g, captive, king, cell, pose}) {
    const ledgeY = (row) => 1.629 + cell*(row + .5);
    const bubble = K.bubble(g, 0, 1.39, .43, 1.49);
    // Mark the forward destinations on the king's ledge.
    const rings = [-1,1].map(() => { const r = R(g, gold, .12, .02, 0, 0, .21); r.visible = false; return r; });
    const hits = (f) => [[f-1,2.5],[f+1,2.5]].filter(([x]) => Math.abs(x) <= 4);
    const file = (f) => f + 5;
    const at = new T.Vector3(), goal = new T.Vector3();
    let api, f, down, hold, misses, time, intro, check, done;
    function clearRings() { for (const r of rings) r.visible = false; }
    function showRings() {
      hits(f).forEach(([fx,row], i) => {
        const r = rings[i];
        r.visible = true;
        r.position.set(fx*cell, ledgeY(row) + .14, .21);
        r.material = mat(fx === KING && row === 2.5 ? red : gold);
      });
    }
    return {
      heading: 'Drop the captured knight. Give check.',
      start(a) {
        api = a;
        f = START; down = false; hold = 0; misses = 0; time = 0; check = 0; done = false;
        intro = api.reduced ? 1.4 : 0;
        pose(1.4, 0);
        at.copy(captive.position);
        king.visible = true;
        king.rotation.z = 0;
        clearRings();
        bubble.userData.say('');
        api.say('Our pawn took the knight. The king is on file ' + file(KING) + '. Pick a file, then bark to drop.');
        const step = (d) => () => {
          if (done) return;
          if (down) {
            hold = 0;
            down = false;
            clearRings();
            bubble.userData.say('');
          }
          f = Math.max(-4, Math.min(4, f + d));
          api.say('Knight over file ' + file(f) + (f === 0 ? ', where our pawn now stands.' : '.'));
        };
        api.buttons([
          {label: '◀', name: 'Move the knight one file left', press: step(-1)},
          {label: '▶', name: 'Move the knight one file right', press: step(1)},
        ]);
      },
      update(dt, io) {
        time += dt;
        if (hold > 0 && (hold -= dt) <= 0) {
          // A miss goes back into hand.
          down = false; clearRings(); bubble.userData.say('');
        }
        if (!io.barks || down || done) return;
        intro = 1.4;
        down = true;
        if (f === ANSWER) {
          done = true;
          showRings();
          bubble.userData.say('CHECK!');
          api.sound('ding');
          api.win('Check! In shogi, a captured knight can come back and bite.');
          return;
        }
        misses++;
        hold = 1.6;
        api.sound('hoo');
        if (f === 0) {
          bubble.userData.say('OCCUPIED');
          api.say('Clonk. File 5 is taken: our pawn moved in when it captured.');
          return;
        }
        showRings();
        const top = hits(f).filter(([, row]) => row === 2.5).map(([fx]) => file(fx));
        const eyes = (top.length > 1 ? 'files ' : 'file ') + top.join(' and ');
        bubble.userData.say(f === KING ? 'NOT A ROOK' : 'MISSED');
        api.say((f === KING ? 'Straight up? Knights don’t charge; they hop two up and one across.' :
          'From file ' + file(f) + ' the knight eyes the top ledge at ' + eyes + '.') +
          (misses >= 2 ? ' Try file ' + file(ANSWER) + '.' : ' The king is on ' + file(KING) + '.'));
      },
      pose(dt) {
        const still = api.reduced;
        // First the pawn takes and the knight goes to hand, as in the reveal.
        if (intro < 1.4) {
          pose(intro = Math.min(1.4, intro + dt), time);
          at.copy(captive.position);
          return;
        }
        // Then it hovers before the board over a file, and drops onto the middle ledge;
        // an occupied square stops it short.
        const hover = !down;
        goal.set(f*cell, ledgeY(.5) + (hover ? .5 + (still ? 0 : .04*Math.sin(time*3)) : f === 0 ? .28 : 0), hover ? .32 : f === 0 ? .14 : 0);
        at.lerp(goal, still ? 1 : Math.min(1, dt*(hover ? 9 : 14)));
        if (done && at.distanceTo(goal) < .02) check = still ? 1 : Math.min(1, check + dt*2.5);
        pose(1.4, still ? 0 : time, {
          file:at.x/1.54, check, take:still || down ? 0 : 1-stage(time,1.4,1.92),
          miss:hold > 0 ? (still ? 1 : stage(hold,0,.3)*stage(1.6-hold,0,.23)) : 0,
        });
        captive.position.copy(at);
        captive.rotation.z = hover && !still ? .1*Math.sin(time*2) : 0;
        king.rotation.z = -.38*check;
        // The king chuckles at a miss.
        if (!still && hold > 0 && f !== 0) king.rotation.z = .07*Math.sin(time*16);
      },
      stop(reason) {
        clearRings();
        bubble.userData.say('');
        if (reason === 'win') {
          // The knight already stands where the reveal's drop would put it.
          settle(3.5);
          king.rotation.z = -.38;
          return;
        }
        pose(-1, 0);
        king.rotation.z = 0;
        king.visible = false;
      },
    };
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
    const units=[], heads=[], arms=[];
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
      units.push(u); heads.push(head); arms.push(arm);
    }
    const heard=K.bubble(g,0,2.7,.85,1.55);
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
      // FORM UP! stays up through the wheel.
      if (t>=3.3) heard.userData.say('');
    };
    return {pose, toy:()=>commanderToy(units,heads,arms,layout,heard)};
  }

  // Commander's toy: bark an order. The army's speech recognition is keen
  // rather than good: the first bark is always misheard, the third always lands.
  const MISHEARD = [
    {word:'ROOF?', line:'They heard “ROOF!” Eight soldiers check the sky for one.', gag:'roof'},
    {word:'GOOF?', line:'They heard “GOOF!” Eight smart salutes, all to the hedge.', gag:'goof'},
    {word:'DOWN?', line:'They heard “DOWN!” Excellent dogs. Terrible soldiers.', gag:'down'},
    {word:'POOF?', line:'They heard “POOF!” and did their best impression.', gag:'poof'},
    {word:'HOOF IT?', line:'They heard “HOOF IT!” They hoofed it. Into each other.', gag:'hoof'},
  ];
  let mishearing = 0;
  function commanderToy(units,heads,arms,layout,heard) {
    const plateau=k=>stage(k,0,.18)*(1-stage(k,.8,1));
    // Offsets for each misheard order at progress k; still holds the peak pose.
    const gags={
      roof:(i,k,still)=>{ const up=still?1:plateau(k); return {head:-.95*up, rx:-.12*up}; },
      goof:(i,k,still)=>{ const up=still?1:plateau(k); return {ry:1.57*up, arm:up, y:still?0:.1*Math.abs(Math.sin(k*Math.PI*3))*up}; },
      down:(i,k,still)=>{ const up=still?1:stage(k,.05,.3)*(1-stage(k,.82,1)); return {rx:1.45*up, head:-1.2*up, y:-.05*up}; },
      poof:(i,k,still)=>({rx:-1.45*(still?1:stage(k,.04+i*.045,.2+i*.045)*(1-stage(k,.8,.96)))}),
      hoof:(i,k,still)=>{
        const squeeze=still?1:stage(k,.04,.42)*(1-stage(k,.62,.96));
        const bonk=still?0:stage(k,.36,.42)*(1-stage(k,.5,.75));
        return {squeeze, y:still?0:.06*Math.abs(Math.sin(k*28)), rz:.35*bonk*Math.sin(k*44+i)};
      },
      attention:(i,k,still)=>({y:still?0:.16*Math.sin(Math.PI*Math.min(1,k*1.6)), arm:Math.min(1,k*2)}),
    };
    let api, act, gagTime, barks, quiet, base;
    // Put every soldier back exactly where the toy found him.
    function clear() {
      act=null;
      units.forEach((u,i)=>{ u.position.copy(base[i].position); u.rotation.copy(base[i].rotation); heads[i].rotation.set(0,0,0); arms[i].rotation.set(0,0,0); });
    }
    return {
      heading: 'Bark an order. They mostly listen.',
      skew: -.35,
      start(a) {
        api=a; act=null; gagTime=0; barks=0; quiet=0;
        base=units.map(u=>({position:u.position.clone(), rotation:u.rotation.clone()}));
        heard.userData.say('');
        api.say('Eight soldiers, awaiting orders.');
        if (navigator.mediaDevices?.getUserMedia) api.buttons([{label:'Use your mic', name:'Use your microphone: shout an order', press:(button)=>{
          button.disabled=true;
          api.listen()?.then(on=>{ button.hidden=!on; if (on) { button.textContent='Listening…'; api.say('Listening. Shout an order.'); } });
        }}]);
      },
      update(dt,io) {
        gagTime+=dt; quiet+=dt;
        if (io.barks) {
          barks++; quiet=0; gagTime=0;
          if (barks===1 || (barks===2 && Math.random()<.5)) {
            act=MISHEARD[mishearing++ % MISHEARD.length];
            heard.userData.say(act.word);
            api.say(act.line);
            api.sound('hoo');
          } else {
            act={gag:'attention'};
            heard.userData.say('FORM UP!');
            api.sound('ding');
            api.win('They heard “FORM UP!” At last.');
          }
        } else if (!act && quiet>9) {
          quiet=-99;
          api.say('Eight hats. Sixteen boots. One commanding bulldog.');
        }
        if (act && !api.reduced && gagTime>2.2) { act=null; heard.userData.say(''); }
      },
      pose() {
        if (!act) return;
        const k=Math.min(1,gagTime/(act.gag==='attention'?.9:2.1));
        units.forEach((u,i)=>{
          const at=layout(i,0), o=gags[act.gag](i,k,api.reduced);
          const pull=o.squeeze||0;
          u.position.set(at.x*(1-.72*pull), base[i].position.y+(o.y||0), at.z+(.6-at.z)*.55*pull);
          u.rotation.set(o.rx||0, at.a+(o.ry||0), o.rz||0);
          heads[i].rotation.x=o.head||0;
          arms[i].rotation.set(.5*(o.arm||0),0,2.5*(o.arm||0));
        });
      },
      stop(reason) {
        clear();
        if (reason!=='win') heard.userData.say('');
      },
    };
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
    let graduated = false;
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
        cap.visible=graduated || up>0; cap.position.y=1.23+.89*Math.sin(up*Math.PI);
        cap.rotation.z=.55*Math.sin(up*2*Math.PI);
      }
    };
    return {pose, toy:({settle}) => schoolToy({g,grades,caps,pose, graduate(material) {
      diploma.material = material;
      graduated = true;
      settle(DOWN);
    }})};
  }

  // Crash School's toy: hand in homework for each course and bark to bring
  // the die down. The LLM grader is generous, except about that sleeve.
  const COURSES = [
    {name:'AI', handIn:['AI homework under the die: “Explain attention.” Bark to stamp it.'],
      grades:[['A', 'A: ON TOPIC', 'Tsuki’s answer was “SQUIRREL!” The grader calls that a fine demo of attention. A.']]},
    {name:'Robotics', handIn:['Robotics homework: one fetch bot, slightly damp. Bark to stamp it.'],
      grades:[['A+', 'A+: LIFELIKE', 'The fetch bot fetched the stick and refused to give it back. The grader: “Lifelike.” A+.']]},
    {name:'Fashion', handIn:['Fashion homework: one hemmed sleeve. Mostly hemmed. Bark to stamp it.',
      'Fashion, take two: same sleeve, bolder title. Bark to stamp it.'],
      grades:[['F', 'F: SEE ME', 'The grader found tooth marks in the sleeve. F. Hand Fashion in again?'],
        ['A+', 'A+: COUTURE', 'Resubmitted as “deconstructed.” The grader adores it. A+.']]},
  ];
  const DOWN = 1.55, UP = 2.05;
  function schoolToy({g, grades, caps, pose, graduate}) {
    const bubble = K.bubble(g, 0, 3.4, .3, 1.6);
    const marks = new Map(['A','A+','F'].map(grade => {
      const mark = grade === 'F' ? sign(g,grade,.31,1.44,.29,.43,.26,ivory,red) : sign(g,grade,.31,1.44,.29,.43,.26,red);
      mark.name = 'HomeworkGrade' + grade;
      mark.visible = false;
      return [grade, mark];
    }));
    let api, press, goal, course, tries, passed, hops, hold, buttons, time, done, lifting, lastGrade;
    const showMark = (grade) => marks.forEach((m, key) => { m.visible = key === grade; });
    function grade() {
      const c = COURSES[course], [mark, words, line] = c.grades[Math.min(tries[course], c.grades.length - 1)];
      tries[course]++;
      lastGrade = mark;
      showMark(mark);
      bubble.userData.say(words);
      if (mark === 'F') { api.sound('hoo'); api.say(line); }
      else {
        passed[course] = true; hops[course] = 0;
        buttons[course].textContent = c.name + ' ✓';
        buttons[course].setAttribute('aria-label', c.name + ' homework: passed');
        api.sound('ding');
        if (passed.every(Boolean)) {
          done = true;
          api.win(line + ' Three passes: mortarboards up!');
          return;
        }
        api.say(line);
      }
      hold = 1;
    }
    return {
      heading: 'Hand in homework. Bark to stamp it.',
      start(a) {
        api = a;
        press = goal = -1; course = -1; tries = [0,0,0]; passed = [false,false,false]; hops = [1,1,1];
        hold = 0; time = 0; done = false; lifting = false; buttons = [];
        showMark('');
        bubble.userData.say('');
        api.say('Three crash courses, one LLM grader. Pick a course to hand in.');
        api.buttons(COURSES.map((c, i) => ({label: c.name, name: 'Hand in your ' + c.name + ' homework', press(button) {
          if (done || (goal === DOWN && (lifting || press < DOWN))) return; // Wait for the falling die to land.
          buttons[i] = button;
          if (passed[i]) { api.say(c.name + ' is passed already. The grader says: “Overachiever.”'); return; }
          course = i;
          lifting = press >= DOWN && press < UP;
          if (!lifting && (press < 0 || press >= UP)) press = 0;
          goal = 1; hold = 0;
          showMark('');
          bubble.userData.say(c.name.toUpperCase() + ' HOMEWORK');
          api.say(c.handIn[Math.min(tries[i], c.handIn.length - 1)]);
        }})));
      },
      update(dt, io) {
        time += dt;
        if (hold > 0 && (hold -= dt) <= 0) { goal = UP; course = -1; }
        if (!io.barks || done) return;
        if (course < 0) api.say(hold > 0 || press >= DOWN ? 'That one’s graded. Pick a course to hand in.' : 'Nothing under the die. Pick a course first.');
        else if (goal === 1) goal = DOWN;
      },
      pose(dt) {
        const still = api.reduced;
        // An immediate resubmission can queue a bark while the previous stamp rises.
        if (lifting) {
          press = still ? UP : Math.min(UP, press + dt * 2.2);
          if (press === UP) { lifting = false; press = 0; }
        }
        if (!lifting && press < goal) {
          press = still ? goal : Math.min(goal, press + dt*(goal === 1 ? 1.6 : goal === DOWN ? 2.2 : 1.2));
          if (press === DOWN && goal === DOWN) grade();
        }
        pose(press, still ? 0 : time);
        grades.visible = false;
        caps.forEach((cap, i) => {
          if (passed[i] && !still) hops[i] = Math.min(1, hops[i] + dt*1.8);
          cap.visible = passed[i];
          cap.position.y = 1.23 + .45*Math.sin(Math.PI*hops[i]);
          cap.rotation.z = (i - 1) * .14 + (still ? 0 : .5*Math.sin(2*Math.PI*hops[i]));
        });
      },
      stop(reason) {
        showMark('');
        bubble.userData.say('');
        // A win hands the reveal the die at the moment of impact, so the caps fly next.
        if (reason === 'win') graduate(marks.get(lastGrade).material);
        else pose(-1, 0);
      },
    };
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
    return {pose, toy:(spec)=>benchToy(spec,heads,slip)};
  }

  // The Bench's toy: three review slips on stakes, one of them planted.
  // Each set has two sound pieces of advice and one that only sounds sound;
  // the plain-language set comes first.
  const SLIPS = [
    ['Show the error where it happens.',
      'Give the mystery button a label.',
      'Hide the error so the screen looks fixed.'],
    ['Add a test for the empty list. That’s where bugs nap.',
      'This loop asks the database the same question 500 times. Ask once.',
      'Wrap it all in try/except: pass. No errors, no bugs.'],
    ['Check the user may edit this before saving it.',
      'Pin the library version so tomorrow’s update can’t surprise us.',
      'Keep the API key in the front end. Pages load faster.'],
    ['Split this 900-line function. It has its own weather.',
      'Return early on bad input instead of nesting six ifs.',
      'The tests are slow. Mark them all “skip” until launch.'],
    ['Use the date library. Time zones have eaten braver coders.',
      'Log the order ID with the error, for whoever’s up at 3 a.m.',
      'Rename the database column on Friday at five. It’s tiny.'],
  ];
  const CLEARED = ['Hoo-hoo, no. Slip # is sound advice. Sniff on.',
    'Objection overruled. Even blindfolded, we know slip # is fine.',
    'The judges confer. Slip # is innocent. Try another.'];
  let benchRound = 0;
  function benchToy({g, root, plot}, heads, deskSlip) {
    const ry = root.rotation.y, face = {x: Math.sin(ry), z: Math.cos(ry)}, side = {x: Math.cos(ry), z: -Math.sin(ry)};
    const stakes = [[-1.7,2.45],[0,3.35],[1.7,2.45]].map(([lx,lz], i) => {
      const at = plot(lx,lz);
      const base = G(g, at.x, .02, at.z, ry);
      C(base, wood, .028, .034, 1.05, 0, .52, 0, 8);
      const card = G(base, 0, 1.2, 0);
      const paper = G(card);
      paper.rotation.x = -.32;
      B(paper, ivory, .64, .46, .03, 0, 0, 0);
      sign(paper, String(i + 1), 0, .11, .017, .3, .19, ivory, ink);
      for (let r = 0; r < 3; r++) B(paper, ink, .46 - r*.08, .022, .008, -.02*r, -.03-r*.07, .018);
      const ok = sign(paper, 'FINE', .06, -.08, .021, .44, .2, teal, ivory);
      ok.rotation.z = .18;
      return {card, paper, ok, at, home: card.position.clone()};
    });
    // Stand a little to one side, so the slip shows past Tsuki's ears.
    const spots = stakes.map(({at}) => ({x: at.x + face.x*.6 + side.x*.35, z: at.z + face.z*.6 + side.z*.35, lx: at.x, lz: at.z}));
    const owls = K.bubble(root, 0, 2.95, .3, 1.5);
    const deskAt = new T.Vector3();
    let api, guilty, near, wrong, time, react, flying, nervous;
    function rest() {
      for (const s of stakes) {
        s.cleared = s.ok.visible = false;
        s.card.visible = true;
        s.card.position.copy(s.home);
        s.card.rotation.set(0, 0, 0);
        s.card.scale.setScalar(1);
      }
    }
    function settle() {
      for (const h of heads) h.rotation.z = 0;
      owls.userData.say('');
    }
    rest(); // No FINE stamps before the first accusation.
    return {
      heading: 'Sniff the slips. Bark at the bad advice.',
      spots,
      start(a) {
        api = a;
        const set = SLIPS[benchRound++ % SLIPS.length];
        const order = [0,1,2].sort(() => Math.random() - .5);
        rest();
        stakes.forEach((s, i) => { s.words = set[order[i]]; });
        guilty = order.indexOf(2);
        near = -1; wrong = 0; time = 0; react = 0; flying = -1; nervous = false;
        settle();
        api.say('Three review slips. One is planted.');
        api.buttons(stakes.map((s, i) => ({label: String(i + 1), name: 'Walk to slip ' + (i + 1), press: () => api.walkTo(i)})));
      },
      update(dt, io) {
        time += dt; react = Math.max(0, react - dt);
        if (io.near !== near) {
          near = io.near;
          if (near >= 0) {
            api.sniff(near);
            api.say('Slip ' + (near + 1) + (stakes[near].cleared ? ' (cleared): “' : ': “') + stakes[near].words + '”');
          }
        }
        if (!nervous && (wrong >= 2 || time > 14)) {
          nervous = true;
          if (near < 0) api.say('Psst. One slip is sweating.');
        }
        if (!io.barks) return;
        if (near < 0) {
          api.say('Bark beside a slip to accuse it.');
        } else if (near === guilty) {
          flying = 0;
          deskSlip.getWorldPosition(deskAt);
          stakes[near].card.parent.worldToLocal(deskAt);
          stakes[near].from = stakes[near].card.position.clone();
          owls.userData.say('GUILTY!');
          api.sound('ding');
          api.look();
          api.win('Guilty! The judges file slip ' + (near + 1) + ' as evidence.');
        } else {
          if (!stakes[near].cleared) wrong++;
          stakes[near].cleared = stakes[near].ok.visible = true;
          react = 2.4;
          owls.userData.say(['HOO? NO.', 'OVERRULED.', 'INNOCENT!'][wrong % 3]);
          api.say(CLEARED[wrong % 3].replace('#', near + 1));
          api.sound('hoo');
        }
      },
      pose(dt) {
        const still = api.reduced;
        stakes.forEach((s, i) => {
          if (i === guilty && flying >= 0) {
            const k = still ? 1 : stage(flying += dt, 0, .85);
            s.card.position.lerpVectors(s.from, deskAt, k);
            s.card.position.y += Math.sin(Math.PI * k) * .9;
            s.card.rotation.y = k * 6.3;
            s.card.scale.setScalar(1 - .55 * k);
            s.card.visible = k < 1;
            return;
          }
          const close = i === near, sweat = nervous && i === guilty && !still;
          s.card.position.y = s.home.y + (close ? .1 : 0);
          s.card.scale.setScalar(close ? 1.18 : 1);
          s.card.rotation.z = sweat ? .07 * Math.sin(time * 31) : close && !still ? .05 * Math.sin(time * 7) : 0;
          s.paper.rotation.x = s.ok.visible ? -.6 : -.32;
        });
        // Both judges tilt their heads at a wrong guess, and shake them unless motion is reduced.
        if (react > 0 || (still && wrong && flying < 0)) {
          const k = 1 - react / 2.4, tilt = still ? 1 : stage(k, 0, .12) * (1 - stage(k, .85, 1));
          heads.forEach((h, i) => {
            if (!still) h.rotation.y = .4 * Math.sin(k * 24 + i) * (1 - k);
            h.rotation.z = (i ? -.35 : .35) * tilt;
          });
        } else if (!still) for (const h of heads) h.rotation.z = 0;
        if (react <= 0 && flying < 0 && !still && owls.userData.text) owls.userData.say('');
      },
      stop(reason) {
        settle();
        if (reason === 'cancel') rest();
        // A slip still in flight lands in the drawer at once.
        else if (flying >= 0) stakes[guilty].card.visible = false;
      },
    };
  }

  Object.assign(window.TsukiExhibits ||= {}, {
    crossboard: exhibit('crossboard',court,0,2,1.7),
    commander: exhibit('commander',green,-1,1.8),
    crash: exhibit('crash',school,1,1.9),
    bench: exhibit('bench',inquest,-1,1.7),
  });
})();
