// Working courtyards on Main Street and the gift workshop. Each machine has its own local
// origin on the paving, with its audience on the positive-z side.
(() => {
  'use strict';
  const {T, B, C, S, G, R, PL, add, mat, glow, glass, art, skin} = Kit;
  const {sin, cos, PI} = Math;
  const oak = skin('plank', '#ba8962', '#725340'), stone = skin('stone', '#e4d7af', '#978674');
  const ink = '#253e41', brass = '#d69f53', ivory = '#fff0c9', jade = '#397e79';
  const coral = '#c25744', gold = glow('#ffcd62');
  const phase = (s, a, b) => {
    const u = Math.min(1, Math.max(0, (s-a)/(b-a)));
    return u*u*(3-2*u);
  };
  function display(x, z, tick, extra) {
    return extra ? {focus: {x, z, y: 2}, tick, ...extra} : {focus: {x, z, y: 2}, tick};
  }

  // Profiles in the sign painter's elevation, cut out and chamfered on both faces.
  function cut(g, color, points, depth, x=0, y=0, z=0) {
    const outline = new T.Shape(points.map(([u,v]) => new T.Vector2(u,v)));
    const geo = new T.ExtrudeGeometry(outline, {depth, bevelThickness:.022, bevelSize:.022, bevelSegments:1});
    return add(g, geo, typeof color === 'string' ? mat(color) : color, x,y,z-depth/2);
  }
  function pipe(g, color, points, radius, steps=16) {
    const path = new T.CatmullRomCurve3(points.map(p => new T.Vector3(...p)));
    return add(g, new T.TubeGeometry(path,steps,radius,7,false), typeof color === 'string' ? mat(color) : color);
  }
  const turns = new Map();
  function turned(g, color, profile, x,y,z, sides=20) {
    const key = [sides,...profile].join();
    if (!turns.has(key)) turns.set(key,new T.LatheGeometry(profile.map(p=>new T.Vector2(...p)),sides));
    return add(g, turns.get(key), typeof color === 'string' ? mat(color) : color,x,y,z);
  }
  const panels = new Map();
  function print(g, title, sub, w,h,x,y,z, paper=false) {
    const key = title + sub;
    if (!panels.has(key)) panels.set(key,art(512,192,c=>{
      c.fillStyle=paper ? '#f8e3b8' : '#244b48'; c.fillRect(0,0,512,192);
      c.strokeStyle=paper ? '#765334' : '#caa968'; c.lineWidth=4; c.strokeRect(9,9,494,174);
      c.fillStyle=paper ? '#263f42' : '#fff0c9'; c.textAlign='center';
      c.font='bold 62px Georgia'; c.fillText(title,256,87,451);
      c.fillRect(61,106,390,3);
      c.font='bold 29px Georgia'; c.fillText(sub,256,151,442);
    }));
    return PL(g,panels.get(key),w,h,x,y,z);
  }

  // Town buildings dress their forecourts before the exhibits arrive. Measure
  // their meshes in plot space so the facade and shared paving stay in place.
  function releaseSolid(g,x,z,radius) {
    const world=g.localToWorld(new T.Vector3(x,0,z));
    const index=Kit.solids.findIndex(s=>s.r===radius && Math.hypot(s.x-world.x,s.z-world.z)<.001);
    if(index>=0) Kit.solids.splice(index,1);
  }
  function clearCourt(g, left, right, back, front) {
    g.updateWorldMatrix(true,true);
    const local=g.matrixWorld.clone().invert(), transform=new T.Matrix4(), bounds=new T.Box3();
    const remove=[];
    g.traverse(mesh=>{
      if(!(mesh.isMesh || mesh.isLine) || mesh.isInstancedMesh) return;
      const geo=mesh.geometry;
      if(!geo.boundingBox) geo.computeBoundingBox();
      bounds.copy(geo.boundingBox).applyMatrix4(transform.multiplyMatrices(local,mesh.matrixWorld));
      if(bounds.min.x>=left && bounds.max.x<=right && bounds.min.z>=back && bounds.max.z<=front)
        remove.push(mesh);
    });
    for(const mesh of remove) mesh.removeFromParent();
    // tsuki.js gives each dressed forecourt a default prop solid on either side.
    const propX=left>0?2.5:-2.5;
    if(remove.length && propX-.9>=left && propX+.9<=right && 1.7-.9>=back && 1.7+.9<=front)
      releaseSolid(g,propX,1.7,.9);
  }

  function gazette(g,block) {
    clearCourt(g,-5.88,-2.12,1.80,5.78);
    const x=-3.05,z=3.55,p=G(g,x,0,z);
    // Two sluice walls carry the entire cast-iron bridge press.
    const water=G(p,0,.23,.12);
    B(water,'#3a8292',1.53,.045,4.08,0,0,0);
    const ripples=[];
    for(let i=0;i<10;i++) {
      const lane=i%2?-.34:.28, dz=-1.83+i*.4;
      ripples.push(pipe(water,i%3?'#80c4c5':'#b0dfd7',[[lane-.24,.026,dz],
        [lane-.07,.029,dz+.05],[lane+.21,.026,dz+.015]],.016,8));
    }
    for (const side of [-1,1]) {
      B(p,stone,.38,.52,4.15,side*.94,.26,.12);
      for (const dz of [-1.32,0,1.5]) block(x+side*.94,z+dz,.64);
      const cheek=cut(p,'#638b7c',[[-.39,0],[.36,0],[.18,.42],[.13,2.02],[.43,2.39],
        [.39,2.74],[-.37,2.74],[-.18,2.34],[-.19,.38]],.43,side*.94,.54,0);
      cheek.rotation.y=side*.13;
      C(p,brass,.23,.23,.13,side*.94,1.04,0);
    }
    B(p,oak,2.48,.23,1.22,0,.99,0);
    B(p,'#628678',2.52,.31,.5,0,2.99,0);
    print(p,'GAZETTE','LETTERPRESS',1.72,.44,0,3.01,.262);
    const drive=G(p,0,0,0);
    turned(drive,brass,[[0,1.48],[.15,1.48],[.12,3.57],[.19,3.6],[.12,3.71],[0,3.71]],0,0,0);
    const spiral=[];
    for(let i=0;i<=56;i++) spiral.push([.14*cos(i*PI/5),1.56+i*.035,.14*sin(i*PI/5)]);
    pipe(drive,ink,spiral,.033,100);
    B(drive,oak,1.48,.09,.09,0,3.53,0);
    for(const dx of [-.74,.74]) S(drive,brass,.12,dx,3.53,0);
    const platen=B(p,jade,1.56,.19,.95,0,1.47,0);
    // Hang the impression on a drying line to the outside of the press.
    const rack=-2.08;
    for(const dx of [rack-.67,rack+.67]) {
      C(p,oak,.052,.075,2.01,dx,1,.42);
      block(x+dx,z+.42,.10,true);
    }
    pipe(p,ivory,[[rack-.67,1.98,.42],[rack,1.94,.44],[rack+.67,1.98,.42]],.025);
    const page=G(p,rack,1.95,.48);
    print(page,'THE GAZETTE','MORNING  ·  EDITION',1.22,.72,0,-.36,0,true);
    for(const dx of [-.43,.43]) B(p,brass,.068,.13,.085,rack+dx,1.95,.48);
    const bottle=G(p,-.17,.34,1.35);
    const seaGreen=Kit.toon({color:'#75bca6',transparent:true,opacity:.63,depthWrite:false});
    turned(bottle,seaGreen,[[0,0],[.22,0],[.24,.09],[.23,.53],[.105,.69],[.09,.84],[.12,.85],[.12,.93],[0,.93]],0,0,0);
    turned(bottle,brass,[[.105,.81],[.123,.83],[.123,.855],[.104,.86]],0,0,0,16);
    C(bottle,ivory,.085,.085,.42,0,.31,0);
    const cork=C(bottle,'#bf8652',.105,.095,.18,0,1,0);
    // The arm and its clip project toward the street, clear of the type frame.
    pipe(p,brass,[[.94,1.87,.18],[1.16,2.23,.55],[1.36,2.2,.92]],.04);
    const note=print(p,'POST','BY WATER',.71,.40,0,.7,1,true);
    block(x,z,1.13,true);
    batch(p,[drive,platen,page,bottle,cork,note,...ripples]);
    return display(x,z,(s,t)=>{
      const arrive=phase(s,0,1), strike=sin(PI*phase(s,1,2.75)), feed=phase(s,2.15,3.6);
      const drift=s<0?sin(t*1.5):sin(arrive*PI);
      bottle.position.set(-.50,.33+.026*drift,1.74-.30*arrive);
      bottle.rotation.set(.25+.045*drift,-.25,-1.30);
      cork.position.y=1+arrive*.24; cork.position.x=arrive*.19;
      for(let i=0;i<ripples.length;i++) ripples[i].position.x=.08*sin((s<0?t:s)*1.3+i);
      note.visible=s>=0;
      note.position.set(.10+1.26*arrive,.66+1.34*arrive,1.95-1.02*arrive);
      drive.position.y=-.27*strike; drive.rotation.y=PI*2*strike;
      platen.position.y=1.47-.27*strike;
      // Slide the impression out toward the street before lifting it past
      // the left cheek. Its top edge lands under the two drying-line pegs.
      const slide=phase(s,2.15,2.68), transfer=phase(s,2.68,3.60);
      page.visible=feed>0; page.scale.y=.035+.965*slide;
      page.position.set(rack*transfer,1.112+.838*transfer+.28*sin(PI*transfer),
        .04+.89*slide-.45*transfer);
      page.rotation.x=-PI/2*(1-transfer);
    });
  }

  let lampWash;
  function lamplight(parent,color,w,h,x,y,z) {
    if(!lampWash) lampWash=art(64,64,ctx=>{
      const fade=ctx.createRadialGradient(32,32,1,32,32,32);
      fade.addColorStop(0,'#fff'); fade.addColorStop(.46,'rgba(255,255,255,.58)');
      fade.addColorStop(1,'rgba(255,255,255,0)');
      ctx.fillStyle=fade; ctx.fillRect(0,0,64,64);
    },false).map;
    const paint=new T.MeshBasicMaterial({color,map:lampWash,transparent:true,depthWrite:false});
    return PL(parent,paint,w,h,x,y,z);
  }

  function reader(g,block) {
    clearCourt(g,.9,5.4,.42,6.1);
    const x=3.25,z=3.65,p=G(g,x,0,z,-.25);
    // A glazed barrel vault carried on three transverse brass hoops.
    const arch=[];
    for(let i=0;i<=16;i++) {const a=i*PI/16; arch.push([1.54*cos(a),2.58+.97*sin(a)]);}
    const glazing=glass('#89c5ac',.32);
    cut(p,glazing,[...arch,...arch.slice().reverse().map(([u,v])=>[u*.98,v-.065])],2.16,0,0,-.05);
    const lamps=[], sliders=[], leaves=[], pools=[], halos=[];
    const feeds = ['Field', 'Letters', 'Tides'];
    const headlines = ['Squirrel denies everything', 'Dear Dog, please return my stick', 'Puddle reaches record depth'];
    const lit=[glow('#ffcf81'),glow('#ffd873'),glow('#ffea96'),glow('#ffd37a'),glow('#9bf2d1')];
    const dim = mat('#5c6b63');
    const unlit=glow('#dec895');
    let filterCard;
    for(let j=0;j<3;j++) {
      const dz=j-1;
      pipe(p,brass,[[-1.54,.14,dz],...arch.slice().reverse().map(([u,v])=>[u,v,dz]),[1.54,.14,dz]],.066,36);
      for(const side of [-1,1]) {
        C(p,stone,.17,.24,.38,side*1.54,.19,dz);
        block(x+side*1.54*cos(.25)-dz*sin(.25),z+side*1.54*sin(.25)+dz*cos(.25),.23,true);
      }
    }
    // Five hanging reading lanterns across the vault arch.
    for(let k=0;k<5;k++) {
      const lx=(k-2)*.56, lz=k%2?-.18:.14;
      const top=2.58+.97*Math.sqrt(Math.max(.05,1-(lx/1.54)**2));
      const l=G(p,lx,top,lz);
      const sc=Math.abs(k-2)===2?.84:.92;
      l.scale.setScalar(sc);
      C(l,ink,.026,.026,.38,0,-.19,0);
      turned(l,brass,[[0,-.38],[.12,-.38],[.33,-.55],[.34,-.61],[0,-.61]].reverse(),0,0,0,8);
      lamps.push(turned(l,unlit,[[0,-.57],[.26,-.57],[.31,-.77],[.16,-1.04],[0,-1.06]].reverse(),0,0,0,8));
      lamps[k].userData.mount=l;
      halos.push(lamplight(l,k===4?'#b3ffe1':'#ffe2a2',1.04,1.15,0,-.8,-.11));
      turned(l,brass,[[0,-1.12],[.16,-1.07],[.16,-1.025],[0,-1.025]],0,0,0,8);
      for(const dx of [-.23,.23]) pipe(l,brass,[[dx,-.58,0],[dx*1.29,-.78,0],[dx*.63,-1.03,0]],.023,6);
    }
    B(p,oak,2.55,.18,.82,0,1.04,.25);
    for(const dx of [-.93,.93]) {
      turned(p,oak,[[0,0],[.23,0],[.24,.11],[.14,.18],[.1,.42],[.16,.75],[.23,.94],[0,.96]],dx,0,.23);
    }
    B(p,oak,1.94,.12,.12,0,.29,.23);
    const desk=G(p,0,1.16,.31); desk.rotation.x=-.72;
    B(desk,oak,2.52,.72,.13,0,.34,0);
    B(desk,brass,2.6,.065,.15,0,.015,.086);
    for(let j=0;j<3;j++){
      const lx=(j-1)*.82;
      B(desk,ivory,.75,.6,.035,lx,.35,.084);
      const pool=lamplight(desk,j===2?'#5dfec7':'#ffca55',.83,.62,lx,.36,.119);
      pool.castShadow=false; pools.push(pool);
      B(desk,ink,.06,.47,.04,lx,.34,.15);
      sliders.push(B(desk,brass,.36,.11,.13,lx,.24,.20));
      B(p,oak,.72,1.4,.1,lx,1.58,-.15);
      print(p,['FIELD','LETTERS','TIDES'][j],'INDEX',.66,.40,lx,2.03,-.092,true);
      if(j===1) filterCard=print(p,'PAUSED','FILTERED',.66,.40,lx,2.03,-.085,true);
      const leaf=G(p,lx,1.12,-.06);
      leaf.name = 'Edition' + feeds[j];
      print(leaf,feeds[j].toUpperCase(),headlines[j],.71,.54,0,.28,0,true);
      leaves.push(leaf);
    }
    // Dynamic front headline dispatch card redrawn whenever a filter rule is cycled.
    const presets=[
      {
        label:'Skip clickbait', pill:'SKIP CLICKBAIT', headline:'Quiet Morning Dispatch',
        thought:'My podcast is this fence!', pillBg:'#1e5850',
        sliders:[.88,.10,.72], lamps:[true,false,true,false,true],
      },
      {
        label:'Local news only', pill:'LOCAL NEWS ONLY', headline:'Hilltop Market Opens',
        thought:'Don’t worry about the world, live in the moment like me. BALL!', pillBg:'#a64a37',
        sliders:[.18,.92,.44], lamps:[false,true,true,true,false],
      },
      {
        label:'More dog news!', pill:'MORE DOG NEWS!', headline:'Good Dog Runs Town!',
        thought:'What’s the gossip? *sniffs a lot*', pillBg:'#b87420',
        sliders:[.95,.86,.96], lamps:[true,true,true,true,true],
      },
    ];
    const cardGroup=G(p,0,1.98,.08);
    B(cardGroup,brass,1.32,.62,.04,0,0,-.025);
    B(cardGroup,ink,1.26,.56,.02,0,0,-.008);
    const cardMat=art(512,224,c=>{
      c.fillStyle='#fff4d8'; c.fillRect(0,0,512,224);
    },true);
    cardMat.emissive.set('#ffe4a8').multiplyScalar(.18);
    const cardMesh=PL(cardGroup,cardMat,1.22,.52,0,0,.015);
    cardGroup.visible=false;
    function drawCard(pr,idx) {
      const {ctx:c,tex}=cardMat.userData;
      c.clearRect(0,0,512,224);
      c.fillStyle='#fff4d8'; c.fillRect(0,0,512,224);
      c.strokeStyle='#c49445'; c.lineWidth=6; c.strokeRect(8,8,496,208);
      c.strokeStyle='#e2c98e'; c.lineWidth=2; c.strokeRect(16,16,480,192);
      // Rounded rule pill
      const pw=344, ph=52, px=(512-pw)/2, py=28, r=26;
      c.fillStyle=pr.pillBg;
      c.beginPath();
      c.moveTo(px+r,py); c.lineTo(px+pw-r,py);
      c.arcTo(px+pw,py,px+pw,py+r,r); c.arcTo(px+pw,py+ph,px+pw-r,py+ph,r);
      c.lineTo(px+r,py+ph);
      c.arcTo(px,py+ph,px,py+ph-r,r); c.arcTo(px,py,px+r,py,r);
      c.closePath(); c.fill();
      c.fillStyle='#fff7e0'; c.textAlign='center'; c.textBaseline='middle';
      c.font='bold 28px Georgia, serif';
      c.fillText(pr.pill,256,py+ph/2+1,pw-32);
      // Crisp headline
      c.fillStyle='#1d3538';
      c.font='bold 40px Georgia, serif';
      c.fillText(pr.headline,256,136,456);
      // Preset indicator dots
      for(let i=0;i<presets.length;i++) {
        c.fillStyle=i===idx?pr.pillBg:'#d8c298';
        c.beginPath(); c.arc(232+i*24,186,i===idx?8:5,0,PI*2); c.fill();
      }
      tex.needsUpdate=true;
    }
    block(x,z,.99,true);
    batch(p,[...lamps,...lamps.map(l=>l.userData.mount),...sliders,...leaves,...pools,...halos,filterCard,cardGroup,cardMesh]);
    let presetIdx=-1, playAt=-1, lastS=-1, lastT=0;
    let fromSliders=[.23,.23,.23];
    function pose(s,t) {
      lastS=s; lastT=t;
      if(presetIdx<0) {
        cardGroup.visible=false;
        filterCard.visible=s>1.20;
        for(let k=0;k<5;k++) {
          const enabled=k%2===0;
          const j=Math.min(2,Math.floor(k*3/5));
          const kp=phase(s,.15+j*.32,1.15+j*.32);
          lamps[k].userData.mount.rotation.z=s<0?.065*sin(t*1.2+k):.08*(1-kp);
          lamps[k].scale.x=lamps[k].scale.z=1+kp*(enabled?.12:-.45);
          lamps[k].material=kp>.45?(enabled?lit[k]:dim):unlit;
          halos[k].material.opacity=.17+kp*(enabled?.43:-.16);
          halos[k].scale.setScalar(1);
        }
        for(let j=0;j<3;j++) {
          const enabled = j !== 1;
          const k=phase(s,.15+j*.32,1.15+j*.32);
          sliders[j].position.y=.23+k * (enabled ? .32 : -.1);
          pools[j].material.opacity=.26+k * (enabled ? .67 : -.24);
          const rise = enabled ? phase(s,1.2,2.7) : 0;
          leaves[j].rotation.x=-1.48+1.48*rise;
          leaves[j].position.y=1.15+.66*rise;
        }
        return;
      }
      const pr=presets[presetIdx];
      const dtPlay=Math.max(0,t-playAt);
      const slideU=.25+.75*phase(dtPlay,0,.42);
      const bounceU=phase(dtPlay,0,.75);
      filterCard.visible=false;
      cardGroup.visible=true;
      cardGroup.position.y=1.98+.14*sin(PI*bounceU)*(1-bounceU*.5);
      cardGroup.scale.setScalar(1+.12*sin(PI*bounceU));
      cardGroup.rotation.z=.06*sin(PI*2*bounceU)*(1-bounceU);
      for(let k=0;k<5;k++) {
        const on=pr.lamps[k];
        lamps[k].userData.mount.rotation.z=.045*sin(t*1.4+k)+.08*sin(PI*2*bounceU)*(1-bounceU)*(k-2)*.3;
        lamps[k].scale.x=lamps[k].scale.z=on?1.16+.06*sin(t*3.5+k):.62;
        lamps[k].material=on?lit[k]:dim;
        halos[k].material.opacity=on?.68+.14*sin(t*3.2+k):.04;
        halos[k].scale.setScalar(on?1.18:.65);
      }
      for(let j=0;j<3;j++) {
        const targetY=.14+.43*pr.sliders[j];
        sliders[j].position.y=fromSliders[j]+(targetY-fromSliders[j])*slideU;
        const litDesk=pr.sliders[j]>.35;
        pools[j].material.opacity=litDesk?.45+.48*pr.sliders[j]:.08;
        const rise=litDesk?(j===1?0:1):0;
        leaves[j].rotation.x=-1.48+1.48*rise;
        leaves[j].position.y=1.15+.66*rise;
      }
    }
    function interact(clock) {
      const now=Number.isFinite(clock)?clock:lastT;
      fromSliders=sliders.map(sl=>sl.position.y);
      presetIdx=(presetIdx+1)%presets.length;
      playAt=now;
      drawCard(presets[presetIdx],presetIdx);
      pose(lastS,now);
      return {
        label:presets[presetIdx].label,
        thought:presets[presetIdx].thought,
        sound:'lantern-reader',
        step:presetIdx,
      };
    }
    return display(x,z,pose,{interact,interactLabel:'Cycle reading filter',interactGroup:p});
  }
  function orchestra(g,block) {
    clearCourt(g,-5.7,-.82,.4,6.1);
    const x=-3.1,z=3.84,p=G(g,x,0,z,.34);
    const shell=G(p,0,.36,-.48);
    // Alternating facets of a scallop valve; the hinge is hidden by the dais.
    for(let i=0;i<11;i++) {
      const a=(i-5)*.209;
      const pleat=G(shell,0,0,0); pleat.rotation.z=a;
      const length=3.36-.036*(i-5)**2;
      cut(pleat,i%2?'#ce8174':'#eaa389',[[0,0],[-.33,length-.17],[-.22,length],[0,length+.09],
        [.23,length],[.32,length-.17]],.16,0,0,-.05);
      pipe(pleat,ivory,[[0,.18,.11],[0,length*.5,.08],[0,length+.04,.055]],.028);
    }
    const stage=turned(p,oak,[[0,0],[2,0],[2,.18],[1.94,.27],[2,.33],[2,.41],[0,.41]],0,0,0);
    stage.scale.z=.53;
    const horns=[], tongues=[], inlays=[], bells=[], waveRings=[];
    const palette=['#efbd69','#e88c64','#70c4ac','#c499c7','#efbe71'];
    const sounding=palette.map(color=>Kit.toon({color,emissive:color,emissiveIntensity:.35}));
    const flareBells=palette.map(color=>Kit.toon({color,emissive:color,emissiveIntensity:.78}));
    const dormantBell=mat(brass);
    const silent=mat(ink);
    for(let i=0;i<5;i++){
      const dx=(i-2)*.69, height=1.15+.24*Math.abs(i-2);
      pipe(p,brass,[[dx,.39,.18],[dx-.13,.68,.19],[dx+.08,height-.32,.25],[dx,height,.22]],.094);
      const horn=G(p,dx,height,.22); horn.rotation.x=.96;
      bells.push(turned(horn,brass,[[.06,0],[.12,.07],[.15,.34],[.25,.53],[.41,.68],[.42,.73],
        [.36,.74],[.22,.58],[.105,.38],[.055,.11],[.06,0]],0,0,0,16));
      R(horn,brass,.394,.024,0,.722,0).rotation.x=PI/2;
      // Two pooled golden sound-wave rings per horn (hidden when idle).
      const pair=[];
      for(let r=0;r<2;r++) {
        const ringMat=new T.MeshBasicMaterial({color:'#ffe082',transparent:true,opacity:0,depthWrite:false});
        const ring=R(horn,ringMat,.38,.032,0,.75,0);
        ring.rotation.x=PI/2;
        ring.castShadow=false;
        ring.visible=false;
        pair.push(ring);
        waveRings.push(ring);
      }
      horn.userData.rings=pair;
      // Enamel note stops follow the fan. Each turns over to its gilded face.
      const stop=G(p,dx*1.13,2.53-.18*Math.abs(i-2),-.31);
      const ornament=G(stop);
      S(ornament,ink,.16,0,0,0,1,.71,.32);
      B(ornament,ink,.049,.37,.062,.123,.15,0);
      S(ornament,brass,.16,0,0,-.051,1,.71,.22);
      B(ornament,brass,.05,.37,.04,.123,.15,-.039);
      inlays.push(stop);
      tongues.push(C(horn,ink,.15,.15,.035,0,.41,0,16)); horns.push(horn);
    }
    // A tailcoated wren conducts from the lip of the stage.
    const bird=G(p,0,.41,.83);
    S(bird,ink,.24,0,.32,0,.84,1.3,.8);
    S(bird,ivory,.14,0,.37,.135,.76,1.28,.52);
    S(bird,ink,.19,0,.62,0);
    for(const dx of [-.09,.09]) S(bird,ivory,.035,dx,.65,.154);
    C(bird,brass,0,.079,.17,0,.57,.19).rotation.x=PI/2;
    const wing=G(bird,.13,.45,.05);
    S(wing,jade,.15,.09,0,0,1.3,.6,.65);
    pipe(wing,ivory,[[.18,0,0],[.33,.17,.02],[.5,.38,.02]],.022);
    C(p,ink,.32,.39,.13,0,.47,.83);
    block(x,z,1.58,true);
    batch(p,[bird,wing,...horns,...tongues,...inlays,...bells,...waveRings]);
    const themes=[
      {label:'Morning Briefing', thought:'Can you make one about snackies?', order:[0,1,2,3,4], ringColor:'#ffe082'},
      {label:'Tech Roundup', thought:'Talky-podcasts BORING', order:[2,1,3,0,4], ringColor:'#8ef5d8'},
      {label:'Neighborhood News', perkEars:true, order:[4,3,2,1,0], ringColor:'#ffb578'},
    ];
    let themeIdx=-1, playAt=-1, lastS=-1, lastT=0;
    function pose(s,t) {
      lastS=s; lastT=t;
      const dtPlay=playAt>=0?t-playAt:-1;
      const playing=themeIdx>=0 && dtPlay>=0 && dtPlay<3.2;
      if(!playing) {
        bird.position.y=.41;
        bird.rotation.z=0;
        for(const ring of waveRings) ring.visible=false;
        wing.rotation.z=s<0?.22*sin(t*2):.6*cos(phase(s,0,3.5)*PI*10);
        for(let i=0;i<5;i++) {
          const k=phase(s,.35+i*.47,.94+i*.47);
          inlays[i].rotation.y=k*PI;
          horns[i].rotation.x=.96+.24*k-.44*sin(PI*k);
          bells[i].scale.set(1,1,1);
          bells[i].material=k>.12?sounding[i]:dormantBell;
          tongues[i].material=k>.25?gold:silent;
        }
        return;
      }
      const theme=themes[themeIdx];
      const u=dtPlay+.16;
      bird.position.y=.41+.19*Math.abs(sin(u*PI*3.8));
      bird.rotation.z=.16*sin(u*PI*3.8);
      wing.rotation.z=.78*cos(u*PI*7.6);
      const finale=phase(dtPlay,2.25,2.62)*(1-phase(dtPlay,2.78,3.2));
      for(let idx=0;idx<5;idx++) {
        const h=theme.order[idx];
        const noteStart=idx*.42;
        const noteU=(u-noteStart)/.88;
        const noteEnv=noteU>0 && noteU<1?sin(PI*noteU):0;
        const flare=Math.max(noteEnv,.75*finale);
        inlays[h].rotation.y=(s>=0?PI:0)+PI*2*phase(u,noteStart,noteStart+.55);
        horns[h].rotation.x=.96-.36*flare;
        bells[h].scale.set(1+.24*flare,1+.12*flare,1+.24*flare);
        bells[h].material=flare>.08?flareBells[h]:(s>=0?sounding[h]:dormantBell);
        tongues[h].material=flare>.08?gold:(s>=0?gold:silent);
        const pair=horns[h].userData.rings;
        for(let r=0;r<2;r++) {
          const rU=(u-noteStart-r*.22)/.95;
          const activeR=rU>0 && rU<1;
          const finR=r===0 && finale>.08;
          const showR=activeR || finR;
          pair[r].visible=showR;
          if(showR) {
            const prog=activeR?rU:(1-finale*.5);
            pair[r].position.y=.76+prog*1.18;
            pair[r].scale.setScalar(.72+prog*1.55);
            pair[r].material.color.set(theme.ringColor);
            pair[r].material.opacity=activeR?.85*sin(PI*prog):.58*finale;
          }
        }
      }
    }
    function interact(clock) {
      const now=Number.isFinite(clock)?clock:lastT;
      themeIdx=(themeIdx+1)%themes.length;
      playAt=now;
      pose(lastS,now);
      return {
        label:themes[themeIdx].label,
        thought:themes[themeIdx].thought,
        perkEars:themes[themeIdx].perkEars,
        sound:'lantern-podcasts',
        step:themeIdx,
      };
    }
    return display(x,z,pose,{interact,interactLabel:'Play brass briefing',interactGroup:p});
  }

  function tailor(g,block) {
    const x=3.34,z=3.91,p=G(g,x,0,z,-.25);
    const booth=G(p,0,0,-.25); booth.scale.set(1.17,1.27,1.03);
    TownModels.place(booth,'MarketFrame');
    const canopy=TownModels.cloth(booth,'StripedCanvas','#b33c35');
    // The back seam stays pinned to the high beam. The roll travels along
    // the rails and releases its last turn into the scalloped valance.
    const roller=G(booth);
    for(let i=-3;i<=3;i++)
      C(roller,i%2?ivory:'#b33c35',.15,.15,.466,i*.466,0,0,12).rotation.z=PI/2;
    Kit.batchScenery(roller);
    const wake=elapsed=>{
      const u=phase(elapsed,4.24,5.47);
      canopy.visible=u>0;
      canopy.scale.set(1,u,u);
      canopy.position.set(0,2.97*(1-u),-.97*(1-u));
      roller.visible=u<1;
      roller.position.set(0,2.92-.39*u,-.92+1.9*u);
      roller.rotation.x=4*PI*u;
      roller.scale.y=roller.scale.z=1-phase(u,.72,1);
    };
    for(const side of [-1,1]) {
      const dx=side*1.46*booth.scale.x, dz=booth.position.z-.7*booth.scale.z;
      block(x+dx*cos(.25)-dz*sin(.25),z+dx*sin(.25)+dz*cos(.25),.2,true);
    }
    const loom=G(p,-.7,.04,.12);
    for(const dx of [-.62,.62]) {
      cut(loom,oak,[[-.12,0],[.14,0],[.09,1.92],[-.07,2.13],[-.12,2.06]],.34,dx,0,0);
      B(loom,ink,.26,.1,.82,dx,.06,0);
    }
    for(const h of [.64,1.94]) C(loom,brass,.13,.13,1.44,0,h,.04).rotation.z=PI/2;
    for(let i=0;i<17;i++) B(loom,i%3?ivory:coral,.034,1.26,.03,(i-8)*.065,1.29,.07);
    const reed=B(loom,oak,1.36,.13,.14,0,1.22,.14);
    const shuttle=B(loom,jade,.33,.078,.095,0,1.22,.245);
    // The yard's red selvage spills off the cloth beam and trails toward arrival.
    // Warp stripes follow the same draped surface as the button's contact point.
    function clothHeight(u,v) {
      const slope=.52*(1-phase(v,.04,1.38));
      return .038+slope+.026*cos(u*17+v*2.6)+.015*sin(v*9);
    }
    const fabric=new T.PlaneGeometry(.98,2.45,20,32);
    const positions=fabric.attributes.position;
    for(let i=0;i<positions.count;i++){
      const u=positions.getX(i), v=1.225-positions.getY(i);
      positions.setXYZ(i,u,clothHeight(u,v),v+.08);
    }
    fabric.computeVertexNormals();
    add(loom,fabric,skin('stripe','#b44743','#edc49d',1,1));
    const button=G(loom);
    C(button,brass,.28,.28,.105,0,0,0,20).rotation.x=PI/2;
    for(const dx of [-.07,.07]) for(const dy of [-.07,.07]) S(button,ink,.035,dx,dy,.053,1,1,.3);
    // Suspended on a swivel; shaped front and back, inset cuffs and lapels.
    B(p,oak,.13,3.15,.14,.84,1.58,-.64);
    B(p,brass,.13,.13,1.16,.84,3.12,-.1);
    const hanger=G(p,.84,3.05,.4);
    pipe(hanger,brass,[[-.06,.05,0],[-.06,.12,0],[.05,.12,0],[.09,.055,0],[0,-.065,0],[0,-.14,0]],.032);
    pipe(hanger,oak,[[0,-.14,0],[-.4,-.36,0],[-.34,-.40,0],[.33,-.40,0],[.4,-.36,0],[0,-.14,0]],.045);
    const coat=G(hanger,0,-.29,0);
    // Dedicated uncached materials for cycling bespoke coat styles without mutating Kit.mat().
    const styles=[
      {
        label:'Jade Wool', thought:'That one looks a lot prettier, it’s probably mom’s',
        coat:'#2c6a61', trim:'#e0b356', lapel:'#e6c273', cuff:'#1e423d', btn:'#f0c45d',
        pocket:'#265c54', flap:'#317369', stitch:'#f0cb78',
      },
      {
        label:'Coral Quilted', thought:'No Dad, I don’t want to wear clothes',
        coat:'#d45c42', trim:'#fff1cf', lapel:'#fff4d8', cuff:'#8f3728', btn:'#fff4d8',
        pocket:'#bd4c36', flap:'#e06e54', stitch:'#fff0c9',
      },
      {
        label:'Treat-Pocket Parka', thought:'Is that a ball in the pocket??',
        coat:'#c98f3b', trim:'#f6d992', lapel:'#f4dfb0', cuff:'#7d5223', btn:'#e8b64c',
        pocket:'#b0782c', flap:'#d9a14c', stitch:'#fff2cc',
      },
    ];
    const coatMat=Kit.toon({color:styles[0].coat});
    const trimMat=Kit.toon({color:styles[0].trim});
    const lapelMat=Kit.toon({color:styles[0].lapel});
    const cuffMat=Kit.toon({color:styles[0].cuff});
    const btnMat=Kit.toon({color:styles[0].btn});
    const pocketMat=Kit.toon({color:styles[0].pocket});
    const flapMat=Kit.toon({color:styles[0].flap});
    const stitchMat=Kit.toon({color:styles[0].stitch});
    const body=turned(coat,coatMat,[[0,-1.94],[.53,-1.92],[.54,-1.85],[.34,-1.07],
      [.34,-.89],[.43,-.42],[.45,-.24],[.39,-.14],[.16,-.045],[.13,.015],[0,.015]],0,0,0,24);
    body.scale.z=.57;
    const sleeves=[], seams=[], lapels=[], cuffs=[], coatBtns=[];
    for(const side of [-1,1]){
      const sleeve=turned(coat,coatMat,[[0,-.99],[.142,-.99],[.154,-.89],[.143,-.52],
        [.166,-.29],[.167,-.17],[.125,-.1],[0,-.07]],side*.355,0,0,16);
      sleeve.rotation.z=side*.3;
      sleeves.push(sleeve);
      seams.push(pipe(coat,trimMat,[[side*.28,-1.14,.14],[side*.35,-1.54,.158],
        [side*.42,-1.87,.168]],.017,9));
    }
    for(const dir of [-1,1]){
      lapels.push(cut(coat,lapelMat,[[0,-.67],[dir*.31,-.21],[dir*.21,-.17],[dir*.29,-.11],[dir*.13,.015]],.036,0,0,.24));
      const cuff=B(coat,cuffMat,.25,.13,.33,dir*.637,-.91,0); cuff.rotation.z=dir*.3;
      cuffs.push(cuff);
    }
    for(let i=0;i<3;i++) coatBtns.push(S(coat,btnMat,.048,-.05,-.75-i*.24,.225,1,1,.48));
    // Quilted horizontal cream piping bands (shown only in Coral Quilted style).
    const quiltGroup=G(coat);
    for(const [qy,qr,qz] of [[-.72,.38,.22],[-1.12,.36,.21],[-1.52,.44,.25]]) {
      pipe(quiltGroup,trimMat,[[-qr,qy,qz*.5],[-qr*.5,qy,qz],[0,qy,qz*1.05],[qr*.5,qy,qz],[qr,qy,qz*.5]],.015,12);
    }
    quiltGroup.visible=false;
    // A stitched patch has a fixed face and a separate top-hinged flap.
    // The biscuit slides between the coat and the face; its lower end stays tucked in.
    const pocket=G(coat,.17,-1.33,.198); pocket.rotation.y=.25;
    const pocketFace=cut(pocket,pocketMat,[[-.21,.08],[.21,.08],[.20,-.25],[.05,-.34],[-.16,-.29]],.092,0,0,.088);
    const pocketStitch=pipe(pocket,stitchMat,[[-.174,.055,.153],[-.155,-.25,.153],[.043,-.298,.153],[.166,-.235,.153],[.179,.055,.153]],.011,14);
    const treat=TownModels.place(pocket,'BakedBiscuit',0,0,.096);
    treat.scale.set(.83,.83,.37); treat.rotation.z=.88;
    const flap=G(pocket,0,.12,.105);
    const flapMesh=cut(flap,flapMat,[[-.21,0],[.21,0],[.205,-.095],[.03,-.17],[-.20,-.12]],.032,0,0,.055);
    // Oversized Biscuit-Pocket Parka patch + golden dog-biscuit peeking out (step 2 only!).
    const parkaPocket=G(coat,-.17,-1.28,.205); parkaPocket.rotation.y=-.24;
    cut(parkaPocket,pocketMat,[[-.27,.11],[.27,.11],[.25,-.31],[.05,-.40],[-.21,-.35]],.105,0,0,.095);
    pipe(parkaPocket,stitchMat,[[-.23,.08,.165],[-.21,-.30,.165],[.04,-.355,.165],[.21,-.28,.165],[.23,.08,.165]],.014,14);
    const parkaFlap=G(parkaPocket,0,.14,.112); parkaFlap.rotation.x=-2.2;
    cut(parkaFlap,flapMat,[[-.27,0],[.27,0],[.26,-.12],[.03,-.20],[-.25,-.14]],.036,0,0,.06);
    const parkaTreat=TownModels.place(parkaPocket,'BakedBiscuit',.02,.18,.115);
    parkaTreat.scale.set(.95,.95,.42); parkaTreat.rotation.z=-.62;
    parkaPocket.visible=false;
    block(x-.7*cos(.25)-.12*sin(.25),z-.7*sin(.25)+.12*cos(.25),.79,true);
    block(x+.84*cos(.25)-.4*sin(.25),z+.84*sin(.25)+.4*cos(.25),.69,true);
    batch(p,[canopy,roller,reed,shuttle,button,hanger,coat,body,...sleeves,...seams,...lapels,...cuffs,...coatBtns,
      quiltGroup,pocket,pocketFace,pocketStitch,flap,flapMesh,treat,parkaPocket,parkaFlap,parkaTreat]);
    let styleIdx=0, interacted=false, playAt=-1, lastS=-1, lastT=0;
    function applyStyle(idx) {
      const st=styles[idx];
      coatMat.color.set(st.coat);
      trimMat.color.set(st.trim);
      lapelMat.color.set(st.lapel);
      cuffMat.color.set(st.cuff);
      btnMat.color.set(st.btn);
      pocketMat.color.set(st.pocket);
      flapMat.color.set(st.flap);
      stitchMat.color.set(st.stitch);
      quiltGroup.visible=interacted && idx===1;
      parkaPocket.visible=interacted && idx===2;
    }
    function pose(s,t) {
      lastS=s; lastT=t;
      const roll=phase(s,0,1), beat=sin(phase(s,.65,2.19)*PI*6), swing=phase(s,1.38,2.69), open=phase(s,2.65,3.2);
      const dtPlay=playAt>=0?t-playAt:-1;
      const playPulse=dtPlay>=0 && dtPlay<1.8?(1-dtPlay/1.8):0;
      const uPlay=dtPlay>=0?dtPlay+.12:0;
      const buttonX=-.16*roll, buttonZ=2.22-2*roll;
      button.position.set(buttonX,clothHeight(buttonX,buttonZ-.08)+.28,buttonZ);
      button.rotation.set(0,-.45,-roll*7,'YXZ');
      const shuttlePulse=playPulse*sin(uPlay*PI*8);
      shuttle.position.x=.4*(s<0?sin(t*1.35):beat)+.36*shuttlePulse;
      shuttle.position.y=reed.position.y=1.22+.18*beat+.15*Math.abs(shuttlePulse);
      hanger.rotation.y=-.36+.43*swing+.34*sin(swing*PI*2)+1.15*sin(uPlay*PI*2.2)*playPulse;
      hanger.rotation.z=(s<0?.028*sin(t):.055*(1-swing))+.14*sin(uPlay*PI*3.4)*playPulse;
      coat.position.y=-.29+.10*Math.abs(sin(uPlay*PI*2.6))*playPulse;
      if(!interacted) {
        flap.rotation.x=-open*3.04; treat.visible=open>.16;
        treat.position.y=-.14+.375*open;
      } else if(styleIdx===2) {
        const pop=.85+.15*sin(uPlay*PI*3)*playPulse;
        flap.rotation.x=-2.95*pop;
        treat.visible=true;
        treat.position.y=.22+.05*sin(t*3.5);
        parkaTreat.position.y=.18+.05*sin(t*3.5+1.2);
      } else {
        flap.rotation.x=0;
        treat.visible=false;
      }
    }
    function interact(clock) {
      const now=Number.isFinite(clock)?clock:lastT;
      interacted=true;
      styleIdx=(styleIdx+1)%styles.length;
      playAt=now;
      applyStyle(styleIdx);
      pose(lastS,now);
      return {
        label:styles[styleIdx].label,
        thought:styles[styleIdx].thought,
        sound:'ownthread',
        step:styleIdx,
      };
    }
    return display(x+.4,z,pose,{wake,interact,interactLabel:'Switch coat style',interactGroup:p});
  }
  function tideChart(g,block) {
    const x=-3.24, z=3.6, p=G(g,x,0,z,.29);
    const tide='#0e8fa3', sea='#164d61', foam='#dcf5e5';
    // An illustrative week of bobs on a tidal recorder. There are no personal
    // measurements in the scene. The last dip hides the longer rise.
    const samples=[.16,.44,.28,.69,.55,.88,.58];
    const points=samples.map((level,i)=>[(i-3)*.5, .82 + level*1.96]);
    const trend=points.map(([px,y],i)=>{
      const prev=points[Math.max(0,i-1)][1], next=points[Math.min(points.length-1,i+1)][1];
      return [px,(prev+y+next)/3,.245];
    });
    B(p,sea,3.86,2.58,.56,0,1.78,-.25);
    B(p,tide,3.87,.45,1.22,0,.29,0);
    B(p,brass,4,.12,1.28,0,.56,0);
    for (const side of [-1,1]) {
      C(p,oak,.12,.16,3.06,side*1.88,1.54,.14);
      C(p,ivory,.16,.16,.16,side*1.88,3.1,.14);
      S(p,brass,.12,side*1.88,3.26,.14);
      for (let i=0;i<4;i++) R(p,ivory,.15,.034,side*1.88,.72+i*.07,.14).rotation.x=PI/2;
    }
    B(p,brass,3.84,.09,.59,0,3.04,-.19);
    for (let i=0;i<5;i++) B(p,'#327083',3.56,.024,.025,0,.9+i*.46,.045);
    const buoys=points.map(([px,py],i)=>{
      B(p,'#408999',.021,2.04,.02,px,1.83,.053);
      const float=G(p,px,py,.35);
      const color=glow(py>trend[i][1] ? '#e8603c' : '#1e9e62');
      C(float,color,.18,.112,.18,0,-.09,0,12);
      C(float,glow(ivory),.165,.18,.083,0,.04,0,12);
      C(float,color,.07,.165,.13,0,.145,0,12);
      R(float,brass,.054,.018,0,.26,0);
      return float;
    });
    // Separate the curve from the face so it can appear behind the floats.
    const curve=G(p);
    curve.name='EbbTrend';
    pipe(curve,glow('#85ffef'),trend,.046,48);
    const dial=G(p,0,3.1,.03);
    C(dial,brass,.37,.37,.18,0,0,0,24).rotation.x=PI/2;
    C(dial,foam,.31,.31,.18,0,0,.02,24).rotation.x=PI/2;
    const hand=G(dial,0,0,.14);
    B(hand,coral,.23,.052,.04,.1,0,0);
    S(hand,ink,.065,0,0,.02);
    for (const side of [-1,1]) block(x+side*.91,z-side*.27,1.04,true);
    Kit.batchScenery(p);
    function pose(s,t) {
      const show=s>=0;
      curve.visible=show;
      hand.rotation.z=show ? .42 : .72*sin(t*1.8);
      buoys.forEach((b,i)=>{
        const wave=show ? 0 : sin(t*2.1-i*.73);
        b.position.y=points[i][1]+wave*.085;
        b.rotation.z=wave*.14;
      });
    }
    return display(x,z,pose,{
      interactGroup:p,
      interact:() => ({sound:false, thought:'Carrying me around is good exercise, Dad!'}),
    });
  }

  function launchmas(g,block) {
    const x=-3.31, z=3.72, p=G(g,x,0,z,.29);
    const fir='#175347', berry='#bb3b38', snow='#fff0d4';
    // A sampler, independent of the real release calendar.
    const gifts=[
      {id:'lantern-reader', color:berry},
      {id:'beanmap', color:'#288881'},
      {id:'crossboard', color:'#c8792c'},
    ];
    B(p,fir,4.02,2.46,1.05,0,1.42,-.12);
    B(p,brass,4.16,.26,1.22,0,.17,-.1);
    B(p,berry,4.19,.16,1.31,0,2.65,-.08);
    B(p,snow,4.27,.12,1.38,0,2.76,-.08);
    Kit.bulbs(p,'#fff3ae',15,.273,2.63,.61);
    print(p,'LAUNCHMAS','PROJECT LAUNCHES',2.37,.87,0,3.17,.02);
    const chime=G(p,0,2.73,.12);
    for (const side of [-1,1]) {
      B(p,brass,.064,.83,.064,side*1.64,2.93,0);
      B(p,brass,.53,.06,.08,side*1.64,3.34,0);
      const bell=G(chime,side*1.64,.25,0);
      C(bell,brass,.09,.24,.32,0,.03,0);
      S(bell,gold,.084,0,-.14,0);
    }
    const doors=gifts.map(({id,color},i)=>{
      const dx=(i-1)*1.28;
      B(p,ink,1.22,1.68,.07,dx,1.52,.44);
      Kit.plaque(p,{id},.99,dx,1.53,.54);
      // A gift-wrapped roller blind lifts to reveal the painting behind it.
      const shutter=G(p,dx,2.39,.72);
      shutter.name='Wrapped-'+id;
      B(shutter,glow(color),1.19,1.73,.1,0,-.865,0);
      B(shutter,glow(snow),.16,1.75,.045,0,-.865,.059);
      B(shutter,glow(snow),1.19,.13,.05,0,-.85,.067);
      for (const s of [-1,1]) {
        const bow=R(shutter,glow('#ffc950'),.18,.042,s*.165,-.76,.15);
        bow.scale.y=.63;
        bow.rotation.z=s*.58;
      }
      S(shutter,gold,.096,0,-.86,.17);
      B(shutter,brass,1.24,.086,.16,0,-1.74,.02);
      return shutter;
    });
    const stars=Array.from({length:18},(_,i)=>{
      const star=G(p);
      B(star,[brass,ivory,coral][i%3],.095,.19,.034,0,0,0);
      return star;
    });
    for (const s of [-1,1]) block(x+s*.98,z-s*.29,1.13,true);
    Kit.batchScenery(p);
    function pose(s,t) {
      chime.rotation.z=s<0 ? .067*sin(t*2) : .15*sin(s*10)*(1-phase(s,0,1.8));
      stars.forEach((star,i)=>{
        const k=phase(s,i*.038,1.92+i*.038);
        star.visible=k>0 && k<1;
        star.position.set(1.96*sin(i*5.4)*k,2.5+1.48*sin(k*PI)-1.97*k,1.02+.37*cos(i)*k);
        star.rotation.z=i+k*9;
      });
      doors.forEach((door,i)=>{
        door.scale.y=1-phase(s,i*.25,1+i*.25);
        door.visible=door.scale.y>0;
      });
    }
    return {...display(x,z,pose), destinations:gifts.map(gift=>gift.id)};
  }

  function bucketFerry(g,block) {
    const p=G(g);

    // In this frame z runs along the rope and the sheave axles run across it.
    const yaw=.34, rig=G(p,.27,0,-1.41,yaw), span=5.53;
    const hemp=Kit.toon({color:'#f3ddad',emissive:'#a1855d',emissiveIntensity:.40});
    const radius=.14, startY=2.48, endY=3.38;
    function sheave(z,top) {
      C(rig,oak,radius,radius,.085,0,top-radius,z,20).rotation.z=PI/2;
      for(const side of [-1,1]){
        C(rig,brass,radius+.017,radius+.017,.027,side*.055,top-radius,z,20).rotation.z=PI/2;
        S(rig,ink,.043,side*.077,top-radius,z);
      }
    }
    sheave(0,startY);
    sheave(span,endY);
    // A timber cheek bears on the fixed windlass post, clear of the crank.
    pipe(p,oak,[[1.07,2.23,-1.6],[.76,2.29,-1.54],[.34,startY-radius,-1.44]],.061);
    const ropeY=u=>startY+(endY-startY)*u-.56*u*(1-u);
    const thread=[[0,1.95,-.20],[0,2.07,-radius]];
    function bend(z,top,from,to) {
      for(let j=0;j<=6;j++){
        const a=from+(to-from)*j/6;
        thread.push([0,top-radius+radius*cos(a),z+radius*sin(a)]);
      }
    }
    bend(0,startY,-PI/2,0);
    for(let j=1;j<24;j++) thread.push([0,ropeY(j/24),span*j/24]);
    bend(span,endY,0,PI/2);
    thread.push([0,2.10,span+radius],[0,1.03,span+radius]);
    pipe(rig,hemp,thread,.024,100);
    // A boarding line drops from a hitch on the span into the open side of the shaft.
    const boarding=.41, hitchY=ropeY(boarding/span);
    C(rig,hemp,.018,.018,hitchY-.80,0,(hitchY+.80)/2,boarding);
    S(rig,hemp,.040,0,hitchY,boarding);
    const toggle=G(rig,0,1.03,span+radius);
    C(toggle,oak,.057,.057,.31,0,0,0).rotation.z=PI/2;

    const x=rig.position.x+span*sin(yaw), z=rig.position.z+span*cos(yaw);
    const post=G(p,x,0,z,yaw);
    B(post,oak,.25,endY,.25,1.09,endY/2,0);
    B(post,jade,.31,.15,.31,1.09,.24,0);
    B(post,oak,1.12,.16,.18,.59,endY-radius,0);
    const brace=B(post,oak,.12,.89,.12,.80,endY-.51,0);
    brace.rotation.z=-.76;
    block(x+1.09*cos(yaw),z-1.09*sin(yaw),.34,true);

    // Painted wooden switchboard: coloured routes meet at a brass rosette.
    const board=G(post,1.09,0,.17,-yaw);
    const tracks=[],lamps=[];
    for(const side of [-1,1]){
      const points=[[side*.54,1.57,.09],[side*.50,1.84,.09],
        [side*.21,2.12,.09],[0,2.38,.09]];
      tracks.push(new T.CatmullRomCurve3(points.map(v=>new T.Vector3(...v))));
      pipe(board,oak,points,.085);
      pipe(board,side<0?'#73b878':'#6d9dca',points.map(([u,h,d])=>[u,h,d+.055]),.048);
      lamps.push(S(board,glow(side<0?'#95ed9e':'#8ac7ff'),.13,...points[0]));
    }
    C(board,brass,.24,.24,.13,0,2.38,.10,12).rotation.x=PI/2;
    const knot=S(board,gold,.22,0,2.38,.22,1,1,.45);
    const flash=R(board,gold,.27,.034,0,2.38,.24);
    print(board,'GitHub','PUBLIC REPOS',1.47,.57,0,1.12,.03,true);

    const rider=G(rig), plum='#a35576', blush='#e9a5a2';
    rider.name='FerryOctopus';
    S(rider,plum,.30,0,-.48,0,1,1.12,.93);
    for(const side of [-1,1]){
      S(rider,ivory,.09,side*.14,-.47,.235);
      S(rider,ink,.049,side*.14,-.47,.308);
      S(rider,blush,.058,side*.219,-.55,.166,1,.55,.48);
      const gripZ=side*.078;
      pipe(rider,plum,[[side*.18,-.57,0],[side*.34,-.40,gripZ],
        [side*.20,-.16,gripZ],[side*.088,.015,gripZ],[0,.068,gripZ],
        [-side*.075,.022,gripZ],[-side*.084,-.055,gripZ]],.056);
      for(const depth of [-.16,.11]){
        pipe(rider,plum,[[side*.15,-.57,depth],[side*.32,-.72,depth],
          [side*(depth<0?.53:.42),-.76,depth+.06],[side*(depth<0?.59:.50),-.65,depth+.09]],.069);
      }
      pipe(rider,plum,[[side*.17,-.62,.13],[side*.21,-.76,.17],
        [side*.13,-.83,.16],[side*.054,-.83,.09]],.060);
    }
    // A knotted short strop joins the two lower grips to the apex of the bail.
    pipe(rider,hemp,[[.10,-.80,.14],[.055,-.85,.09],[0,-.94,.09]],.032);
    const sling=G(rider,0,-.94,.09), pail=G(sling,0,-.70,0);
    turned(pail,jade,[[0,0],[.21,0],[.29,.39],[.30,.44],[.25,.44],[.18,.045],[0,.045]],0,0,0,16);
    R(pail,brass,.278,.029,0,.415,0).rotation.x=PI/2;
    pipe(pail,brass,[[-.27,.41,0],[-.22,.59,0],[0,.70,0],[.22,.59,0],[.27,.41,0]],.026);
    print(pail,'PUBLIC','GITHUB',.68,.32,0,.24,.286,true);
    const stop=span-.60;
    block(rig.position.x+stop*sin(yaw),rig.position.z+stop*cos(yaw),.36,true);
    batch(p,[rider,sling,toggle,knot,flash,...lamps]);
    return display(1.91,3.46,(s,t)=>{
      const join=phase(s,.10,1.18), pop=phase(s,1.0,1.75);
      toggle.rotation.z=s<0?.06*sin(t*1.7):0;
      lamps.forEach((lamp,i)=>{
        tracks[i].getPoint(join,lamp.position);
        lamp.position.z+=.09;
        lamp.visible=join<1;
      });
      knot.visible=join>.92;
      const size=1+.55*sin(PI*pop);
      knot.scale.set(size,size,.45);
      flash.visible=pop>0 && pop<1;
      flash.scale.setScalar(.84+1.15*pop);

      rider.visible=s>=0;
      const climb=phase(s,0,.68), travel=phase(s,.68,2.82);
      const along=boarding+(stop-boarding)*travel;
      rider.position.set(0,.85+(hitchY-.85)*climb+ropeY(along/span)-hitchY,along);
      // Lean away from the boarding line, then hang directly under the span.
      rider.rotation.z=-.94*(1-phase(s,.60,1.30));
      sling.rotation.z=-rider.rotation.z;
      rider.scale.setScalar(.56+.44*phase(s,1.26,2.06));
    });
  }
  // The r149 loader bundle tree-shakes BufferGeometryUtils down to its
  // triangle-mode converter. Pack triangles in pivot-local coordinates here.
  function batch(root, moving) {
    root.updateWorldMatrix(true,true);
    const pivots=new Set([root,...moving]), size=new T.Vector3();
    for(const pivot of pivots){
      const bins=new Map(), inverse=pivot.matrixWorld.clone().invert();
      function collect(node){
        if(node!==pivot && pivots.has(node)) return;
        if(node.isMesh){
          const geo=node.geometry;
          geo.computeBoundingBox();
          geo.boundingBox.clone().applyMatrix4(node.matrixWorld).getSize(size);
          if(Math.max(size.x,size.y,size.z)<.3 || node.material.transparent) node.castShadow=false;
          if(node!==pivot){
            const key=node.material.uuid+':'+node.castShadow;
            if(!bins.has(key)) bins.set(key,[]);
            bins.get(key).push(node);
          }
        }
        for(const child of node.children) collect(child);
      }
      collect(pivot);
      for(const meshes of bins.values()){
        if(meshes.length<2) continue;
        const names=Object.keys(meshes[0].geometry.attributes);
        const streams=names.map(()=>[]);
        for(const m of meshes){
          const geo=m.geometry.index?m.geometry.toNonIndexed():m.geometry.clone();
          geo.applyMatrix4(new T.Matrix4().multiplyMatrices(inverse,m.matrixWorld));
          names.forEach((name,i)=>{
            const attr=geo.getAttribute(name);
            for(let v=0;v<attr.count;v++){
              streams[i].push(attr.getX(v),attr.getY(v));
              if(attr.itemSize>=3) streams[i].push(attr.getZ(v));
              if(attr.itemSize===4) streams[i].push(attr.getW(v));
            }
          });
          m.removeFromParent();
        }
        const packed=new T.BufferGeometry();
        names.forEach((name,i)=>packed.setAttribute(name,new T.Float32BufferAttribute(streams[i],meshes[0].geometry.attributes[name].itemSize)));
        const mesh=add(pivot,packed,meshes[0].material);
        mesh.castShadow=meshes[0].castShadow;
      }
    }
  }

  function espressoBar(g,block) {
    const x=-3.1,z=3.7,p=G(g,x,0,z,.28);
    // An oak tasting counter with a brass lever espresso machine and Manhattan map board.
    B(p,stone,2.46,.22,1.28,0,.11,0);
    B(p,oak,2.32,.86,1.12,0,.64,0);
    B(p,'#f4ebd6',2.44,.1,1.22,0,1.12,0);
    // Brass lever machine on the left half of the bar.
    const bar=G(p,-.48,1.17,0);
    B(bar,ink,.92,.14,.74,0,.07,0);
    turned(bar,brass,[[0,.14],[.28,.14],[.3,.2],[.28,.78],[.24,.88],[.08,.94],[0,.95]],0,0,-.06,18);
    C(bar,coral,.12,.12,.06,0,.97,-.06,14);
    C(bar,ink,.14,.14,.12,0,.44,.22,14);
    const lever=G(bar,0,.66,.22);
    C(lever,brass,.032,.032,.62,0,.31,0,10);
    C(lever,oak,.052,.042,.2,0,.64,0,10);
    const defaultStreamMat=mat('#4c2818');
    const cremaStreamMat=Kit.toon({color:'#d48636',emissive:'#e8a248',emissiveIntensity:.45});
    const stream=C(bar,defaultStreamMat,.024,.02,.28,0,.28,.22,8);
    stream.visible=false;
    const cup=G(bar,0,.14,.22);
    turned(cup,ivory,[[0,0],[.09,0],[.13,.15],[.11,.16],[.08,.03],[0,.03]],0,0,0,14);
    const defaultCremaMat=mat('#9c6238');
    const cremaFoamMat=Kit.toon({color:'#d9954c',emissive:'#e8ab58',emissiveIntensity:.3});
    const crema=C(cup,defaultCremaMat,.105,.105,.02,0,.135,0,12);
    crema.visible=false;
    const steam=[0,1,2].map(()=>{
      const s=S(bar,glass('#fff6e5',.55),.07,0,.45,.22);
      s.castShadow=false;
      return s;
    });
    const extraSteam=[0,1].map(()=>{
      const s=S(bar,glass('#fff6e5',.65),.078,0,.45,.22);
      s.castShadow=false;
      s.visible=false;
      return s;
    });
    // Manhattan shop directory board on the right half of the counter.
    const board=G(p,.62,1.17,-.12);
    B(board,oak,.08,1.24,.08,-.52,.62,0);
    B(board,oak,.08,1.24,.08,.52,.62,0);
    print(board,'ESPRESSO MAP','MANHATTAN',1.02,.52,0,1.12,.04,true);
    B(board,'#284644',1.02,.58,.08,0,.52,0);
    const streets = art(384, 208, c => {
      c.fillStyle = '#527f79';
      c.fillRect(0, 0, 384, 208);
      c.translate(192,104);
      c.rotate(-.41);
      c.fillStyle = '#e2bf86';
      c.fillRect(-139,-200,370,400);
      c.fillStyle = '#fff3cb';
      for (let i = -6; i <= 6; i++) {
        c.fillRect(i * 50 + 20, -200, 6, 400);
        c.fillRect(-139, i * 31, 370, 4);
      }
    });
    PL(board, streets, .98, .54, 0, .52, .045);
    const litPin=glow('#ffcd62'), brightGoldPin=glow('#ffe46b'), dimPin=mat('#9c5c3e');
    const pinCoords=[[-.30,.65],[.21,.37],[-.06,.51]];
    const pins=pinCoords.map(([px,py])=>S(board,dimPin,.075,px,py,.08));
    const pinHalo=R(board,glow('#ffe98a'),.115,.022,0,0,.095);
    pinHalo.castShadow=false;
    pinHalo.visible=false;
    const receipt=print(board,'SHOT PULLED','MANHATTAN',.84,.3,0,1.58,.05,true);
    receipt.name='BeanMapReceipt';
    receipt.visible=false;
    block(x,z,1.35,true);
    batch(p,[lever,stream,crema,receipt,pinHalo,...steam,...extraSteam,...pins]);
    const cafes=[
      {label:'SoHo Ethiopian', thought:'Espresso?! Where’s my breakfast?'},
      {label:'East Village Gesha', thought:'You’re awake—breakfast time!'},
      {label:'Brooklyn Roaster', thought:'Coffee’s up… feed me!'},
    ];
    let cafeIdx=-1, playAt=-1, lastS=-1, lastT=0, onShotPulled=null, autoShotFired=false;
    function pose(s,t) {
      lastS=s; lastT=t;
      const dtPlay=playAt>=0?t-playAt:-1;
      const pulling=cafeIdx>=0 && dtPlay>=0 && dtPlay<2.8;
      if(cafeIdx<0) {
        const pull=phase(s,.15,1.15), pour=phase(s,.95,2.2), stamp=phase(s,2.1,2.8);
        if (s < 0) autoShotFired = false;
        else if (!autoShotFired && pour > .45) {
          autoShotFired = true;
          if (onShotPulled) onShotPulled(t);
        }
        lever.rotation.x=s<0?.12*sin(t*1.2):1.15*pull-.35*phase(s,2.2,3.1);
        stream.material=defaultStreamMat;
        stream.scale.set(1,1,1);
        stream.visible=s>=0 && pour>.05 && pour<.95;
        crema.material=defaultCremaMat;
        crema.position.y=.135;
        crema.visible=pour>.45;
        receipt.visible=stamp>.5;
        receipt.position.y=1.50+.12*stamp;
        pinHalo.visible=false;
        for(let i=0;i<pins.length;i++) {
          const on=i===0 || s>1.8;
          pins[i].material=on ? litPin : dimPin;
          pins[i].scale.setScalar(on ? 1.3 : 1);
        }
        steam.forEach((w,i)=>{
          const k=((s<0?t:s)*.55+i/3)%1;
          w.visible=s>=0;
          w.position.set(sin(k*6+i)*.05,.35+k*.65,.22);
          w.scale.setScalar(.6+k*.8);
          w.material.opacity=(1-k)*.55;
        });
        for(const w of extraSteam) w.visible=false;
        return;
      }
      if(pulling) {
        const pullDown=phase(dtPlay,0,.32), release=phase(dtPlay,2.1,2.8);
        lever.rotation.x=.96+.32*pullDown-1.15*release;
        const pouring=dtPlay<2.35;
        stream.material=cremaStreamMat;
        stream.visible=pouring;
        const shimmer=.92+.28*sin(dtPlay*24);
        stream.scale.set(shimmer,1,shimmer);
        crema.material=cremaFoamMat;
        crema.visible=true;
        crema.position.y=.118+.028*phase(dtPlay,0,1.8);
        receipt.visible=true;
        receipt.position.y=1.66+.28*sin(PI*phase(dtPlay,0,2.75))+.12*(1-release);
        const allSteam=[...steam,...extraSteam];
        allSteam.forEach((w,i)=>{
          const k=((dtPlay+.25)*.82+i/allSteam.length)%1;
          w.visible=true;
          w.position.set(sin(k*7.5+i*1.7)*.09,.34+k*.98,.22+cos(k*5+i)*.03);
          w.scale.setScalar(.78+k*1.12);
          w.material.opacity=(1-k)*.74;
        });
      } else {
        const pull=phase(s,.15,1.15), pour=phase(s,.95,2.2), stamp=phase(s,2.1,2.8);
        if (s < 0) autoShotFired = false;
        else if (!autoShotFired && pour > .45) {
          autoShotFired = true;
          if (onShotPulled) onShotPulled(t);
        }
        lever.rotation.x=s<0?.12*sin(t*1.2):1.15*pull-.35*phase(s,2.2,3.1);
        stream.material=defaultStreamMat;
        stream.scale.set(1,1,1);
        stream.visible=s>=0 && pour>.05 && pour<.95;
        crema.material=cremaFoamMat;
        crema.position.y=.135;
        crema.visible=true;
        receipt.visible=s>=0 && stamp>.5;
        receipt.position.y=1.50+.12*stamp;
        steam.forEach((w,i)=>{
          const k=((s<0?t:s)*.55+i/3)%1;
          w.visible=s>=0;
          w.position.set(sin(k*6+i)*.05,.35+k*.65,.22);
          w.scale.setScalar(.6+k*.8);
          w.material.opacity=(1-k)*.55;
        });
        for(const w of extraSteam) w.visible=false;
      }
      const [hx,hy]=pinCoords[cafeIdx];
      pinHalo.visible=true;
      pinHalo.position.set(hx,hy,.095);
      pinHalo.scale.setScalar(pulling?1.1+.38*sin((dtPlay+.15)*9):1.05+.15*sin(t*3.5));
      for(let i=0;i<pins.length;i++) {
        const sel=i===cafeIdx;
        pins[i].material=sel?brightGoldPin:dimPin;
        pins[i].scale.setScalar(sel?(pulling?1.65+.28*sin((dtPlay+.15)*8):1.5+.12*sin(t*3.2)):.92);
      }
    }
    function interact(clock) {
      const now=Number.isFinite(clock)?clock:lastT;
      cafeIdx=(cafeIdx+1)%cafes.length;
      playAt=now;
      pose(lastS,now);
      if (onShotPulled) onShotPulled(now);
      return {
        label:cafes[cafeIdx].label,
        thought:cafes[cafeIdx].thought,
        sound:'beanmap',
        step:cafeIdx,
      };
    }
    return display(x,z,pose,{interact,interactLabel:'Pull fresh espresso shot',interactGroup:p,onShot(fn){onShotPulled=fn;}});
  }

  function townModel(g,block) {
    const x=3.1,z=3.7,p=G(g,x,0,z,-.28);
    // An octagonal oak surveyor's table carrying a miniature hilltop TsukiLand.
    C(p,stone,.72,.84,.2,0,.1,0,8);
    C(p,oak,.36,.46,.78,0,.58,0,8);
    C(p,oak,1.38,1.32,.14,0,1.02,0,8);
    R(p,brass,1.36,.042,0,1.09,0).rotation.x=PI/2;
    // Miniature green hilltop, three terraces, tiny arch, tiny buildings, spinning sails.
    C(p,'#7d9b62',1.22,1.26,.14,0,1.16,0,16);
    B(p,'#d6c096',.22,.03,1.8,0,1.24,0);
    B(p,'#d6c096',1.95,.03,.18,0,1.24,.45);
    // Tiny entrance arch.
    for(const dx of [-.14,.14]) B(p,oak,.05,.24,.05,dx,1.36,.72);
    B(p,jade,.36,.08,.06,0,1.5,.72);
    // Three miniature district beacons: Main Street, Lantern Quarter, and Workshop Row.
    const beacons=[];
    const lit=glow('#ffe28a'), dim=mat('#80948c');
    // Main Street mini tailor shop
    B(p,'#efe4c8',.3,.22,.24,.28,1.35,.22);
    B(p,coral,.34,.09,.28,.28,1.49,.22);
    beacons.push(S(p,dim,.08,.28,1.64,.22));
    // Lantern Quarter mini lighthouse
    C(p,'#d9d2c2',.1,.13,.42,-.74,1.44,-.06,8);
    beacons.push(S(p,dim,.09,-.74,1.72,-.06));
    // Workshop Row mini schoolhouse + windmill
    B(p,'#c85c48',.3,.22,.24,.74,1.35,-.14);
    beacons.push(S(p,dim,.08,.74,1.62,-.14));
    C(p,'#ede3cb',.12,.16,.52,-.08,1.49,-.68,8);
    const sails=G(p,-.08,1.66,-.52);
    for(let i=0;i<4;i++) {
      const arm=B(sails,oak,.04,.46,.02,0,0,0);
      arm.rotation.z=i*PI/2;
    }
    // Miniature Tsuki orbiting the tiny town square.
    const orbit=G(p,0,1.25,.05);
    const miniDog=G(orbit,.28,0,0);
    B(miniDog,'#e8d9be',.1,.09,.16,0,.07,0);
    S(miniDog,'#e8d9be',.065,0,.14,.08);
    for(const dx of [-.035,.035]) B(miniDog,ink,.02,.05,.02,dx,.2,.08);
    block(x,z,1.42,true);
    batch(p,[sails,orbit,...beacons]);
    function pose(s,t) {
      sails.rotation.z=t*.55;
      orbit.rotation.y=t*.4;
      for(let i=0;i<beacons.length;i++) {
        const on=s>=0;
        beacons[i].material=on ? lit : dim;
        beacons[i].scale.setScalar(on ? 1.35 : 1);
      }
    }
    return display(x,z,pose);
  }

  // Mockfinch's songbird audition desk: studio mic, articulated clockwork finch,
  // and a three-paddle panel debrief rubric that flips through practice rounds.
  function audition(g, block) {
    const x = 3.15, z = 3.55, p = G(g, x, 0, z, -.28);
    B(p, stone, 2.72, .24, 1.46, 0, .12, 0);
    B(p, oak, 2.46, .88, 1.16, 0, .68, 0);
    B(p, brass, 2.56, .09, 1.26, 0, 1.16, 0);
    print(p, 'MOCKFINCH', 'AUDITION · DEBRIEF', 1.86, .46, 0, .68, .59);
    // Studio condenser mic on the left of the desk.
    const micBase = G(p, -.72, 1.21, .12);
    C(micBase, ink, .24, .28, .08, 0, .04, 0, 14);
    C(micBase, brass, .04, .045, .86, 0, .48, 0, 10);
    R(micBase, brass, .24, .025, 0, .94, 0);
    S(micBase, ivory, .18, 0, .94, 0, .88, 1.32, .88);
    for (let i = -1; i <= 1; i++) R(micBase, ink, .185, .016, 0, .94 + i * .1, 0).rotation.x = PI / 2;
    const tallyLight = G(micBase, 0, 1.28, 0);
    S(tallyLight, gold, .095, 0, 0, 0);
    const pulseRing = add(micBase, new T.TorusGeometry(.22, .022, 6, 18), glass('#ffd98a', .85), 0, .94, .26);
    pulseRing.castShadow = false;
    // Clockwork finch perched beside the mic.
    const finch = G(p, .56, 1.24, .16);
    C(finch, oak, .28, .34, .08, 0, .04, 0, 14);
    C(finch, brass, .035, .035, .22, 0, .18, 0, 8);
    B(finch, oak, .52, .055, .06, 0, .28, 0);
    S(finch, '#c47746', .25, 0, .5, 0, .95, 1.05, 1.25);
    S(finch, ivory, .17, 0, .47, .14, .82, .95, .6);
    B(finch, '#486073', .14, .055, .36, 0, .42, -.34).rotation.x = .32;
    const finchHead = G(finch, 0, .74, .16);
    S(finchHead, '#486073', .185, 0, .06, 0);
    for (const s of [-1, 1]) S(finchHead, ivory, .038, s * .11, .09, .13);
    cut(finchHead, brass, [[-.055, .055], [.055, .055], [0, -.06]], .16, 0, .04, .2);
    const wings = [-1, 1].map((s) => {
      const w = G(finch, s * .22, .56, -.02);
      S(w, '#486073', .16, s * .08, -.02, 0, .55, 1.25, 1.35);
      return w;
    });
    // Panel debrief rubric board with three flipping score paddles.
    B(p, ink, 2.32, 1.15, .14, 0, 1.82, -.42);
    for (const dx of [-1.18, 1.18]) {
      B(p, oak, .14, 1.32, .22, dx, 1.82, -.42);
      S(p, brass, .1, dx, 2.52, -.42);
    }
    print(p, 'PANEL RUBRIC', 'DEBRIEF', 1.66, .34, 0, 2.24, -.34);
    const paddles = ['CLEAR', 'PROOF', 'CALM'].map((tag, i) => {
      const pad = G(p, (i - 1) * .72, 1.48, -.34);
      B(pad, oak, .58, .54, .06, 0, .27, 0);
      print(pad, tag, '5 / 5', .52, .44, 0, .27, .04, true);
      return pad;
    });
    const badgeCard = G(p, 0, 2.48, -.34);
    badgeCard.name = 'MockfinchDebrief';
    print(badgeCard, 'STRONG HIRE', 'PANEL DEBRIEF', 1.44, .4, 0, .22, 0);
    block(x, z, 1.48, true);
    batch(p, [tallyLight, pulseRing, finch, finchHead, ...wings, ...paddles, badgeCard]);
    const rounds = [
      { label: 'Product Round · Clear Answer', thought: 'Cut squirrel latency 40%!', count: 1 },
      { label: 'Research Round · Blind Evidence', thought: 'Two blind sniff tests, Dad!', count: 2 },
      { label: 'Panel Debrief · Strong Hire', thought: 'Strong hire! Where’s my snackie?', count: 3 },
    ];
    let roundIdx = -1, playAt = -1, lastS = -1, lastT = 0;
    function pose(s, t) {
      lastS = s; lastT = t;
      const dtPlay = roundIdx >= 0 ? Math.max(0, t - playAt) : -1;
      const active = s >= 0 || roundIdx >= 0;
      const hop = roundIdx >= 0 ? phase(dtPlay, 0, .85) : phase(s, .05, .85);
      const rise = roundIdx >= 0 ? phase(dtPlay, .15, 1.0) : phase(s, 1.9, 3.1);
      tallyLight.visible = active;
      pulseRing.visible = active;
      const ringK = ((active ? (roundIdx >= 0 ? dtPlay : s) : t) * .9) % 1;
      pulseRing.position.z = .24 + ringK * .42;
      pulseRing.scale.setScalar(.7 + ringK * .9);
      pulseRing.material.opacity = active ? (1 - ringK) * .85 : 0;
      finch.position.y = 1.24 + (active ? .22 * sin(PI * hop) : 0);
      finchHead.rotation.y = !active ? .24 * sin(t * 1.4) : -.26 * (1 - hop) + .12 * sin(t * 2.2);
      finchHead.rotation.z = !active ? .08 * sin(t * 2.1) : .14 * sin(PI * hop);
      const flap = !active ? 0 : .22 + .72 * sin(PI * (roundIdx >= 0 ? phase(dtPlay, 0, 1.35) : phase(s, .15, 2.2)));
      wings[0].rotation.z = flap;
      wings[1].rotation.z = -flap;
      for (let i = 0; i < paddles.length; i++) {
        const up = roundIdx >= 0
          ? (i < rounds[roundIdx].count ? 1 : 0)
          : phase(s, .45 + i * .42, 1.15 + i * .42);
        paddles[i].rotation.x = -(1 - up) * 1.42;
      }
      const showBadge = roundIdx >= 0 ? rounds[roundIdx].count >= 3 : s >= 1.9;
      badgeCard.visible = showBadge;
      badgeCard.position.y = 2.44 + .26 * (roundIdx >= 0 ? 1 : rise);
    }
    function interact(clock) {
      const now = Number.isFinite(clock) ? clock : lastT;
      roundIdx = (roundIdx + 1) % rounds.length;
      playAt = now;
      pose(lastS, now);
      return {
        label: rounds[roundIdx].label,
        thought: rounds[roundIdx].thought,
        sound: 'mockfinch',
        step: roundIdx,
      };
    }
    return display(x, z, pose, { interact, interactLabel: 'Practice interview round', interactGroup: p });
  }

  // LikeSo's live-preview drafting cabinet: dual-tone storefront mockup, gliding
  // before/after seam, swinging brass loupe, swappable 3D prototypes, and Team Inbox chute.
  function sketchbox(g, block) {
    const x = -3.15, z = 3.55, p = G(g, x, 0, z, .28);
    B(p, stone, 2.72, .24, 1.46, 0, .12, 0);
    B(p, oak, 2.46, .92, 1.16, 0, .7, 0);
    B(p, brass, 2.56, .085, 1.26, 0, 1.2, 0);
    print(p, 'LIKESO', 'LIVE PREVIEW · INBOX', 1.92, .44, 0, .72, .59);
    // Upright storefront display frame.
    B(p, ink, 2.04, 1.48, .22, -.2, 1.98, -.16);
    B(p, brass, 2.12, .08, .26, -.2, 2.74, -.16);
    B(p, '#294952', .92, 1.24, .04, -.66, 1.98, -.03);
    B(p, ivory, .92, 1.24, .04, .26, 1.98, -.03);
    // Three miniature 3D prototype controls that swap live onto the storefront.
    const pSlider = G(p, -.2, 1.98, .02);
    pSlider.name = 'LikeSoProtoSlider';
    B(pSlider, jade, .7, .24, .04, -.36, .34, 0);
    B(pSlider, '#c47746', .7, .24, .04, .36, .34, 0);
    B(pSlider, brass, 1.42, .06, .04, 0, -.32, 0);
    S(pSlider, coral, .11, .2, -.32, .03);
    const pFav = G(p, -.2, 1.98, .02);
    pFav.name = 'LikeSoProtoFavorites';
    for (let i = -1; i <= 1; i++) {
      B(pFav, ivory, .48, .66, .04, i * .56, .04, 0);
      S(pFav, i === 0 ? coral : brass, .12, i * .56, .2, .04);
      B(pFav, ink, .34, .05, .03, i * .56, -.12, .03);
    }
    const pStars = G(p, -.2, 1.98, .02);
    pStars.name = 'LikeSoProtoStarVote';
    B(pStars, ink, 1.56, .42, .04, 0, .18, 0);
    for (let i = 0; i < 7; i++) S(pStars, brass, .085, -.66 + i * .22, .18, .04);
    print(pStars, '7 STARS', 'VOTE PROTOTYPE', 1.12, .34, 0, -.26, .03);
    const protos = [pSlider, pFav, pStars];
    // Gliding before/after brass comparison bar.
    const seam = G(p, -.2, 1.98, .08);
    B(seam, brass, .055, 1.32, .055, 0, 0, 0);
    S(seam, brass, .11, 0, 0, .03);
    // Swinging brass magnifier loupe mounted on the left upright.
    const loupe = G(p, -1.24, 1.52, .16);
    pipe(loupe, brass, [[0, 0, 0], [.22, .24, .06], [.44, .46, .1]], .032, 8);
    R(loupe, brass, .24, .035, .56, .58, .12);
    const lensPane = add(loupe, new T.CircleGeometry(.22, 18), glass('#bfe6ff', .42), .56, .58, .12);
    lensPane.castShadow = false;
    // Team Inbox chute on the right with a hinged red flag and rising SENT replay slip.
    const chute = G(p, 1.04, 1.24, .02);
    B(chute, jade, .54, .56, .62, 0, .28, 0);
    print(chute, 'INBOX', 'REPLAY', .48, .24, 0, .28, .32);
    const inboxFlag = G(chute, .29, .38, .06);
    B(inboxFlag, brass, .04, .44, .06, 0, .22, 0);
    B(inboxFlag, coral, .045, .15, .2, 0, .38, .08);
    const inboxSlip = G(chute, 0, .62, .06);
    inboxSlip.name = 'LikeSoInboxSent';
    print(inboxSlip, 'SENT!', 'LIKE SO', .58, .26, 0, .24, 0, true);
    block(x, z, 1.48, true);
    batch(p, [...protos, seam, loupe, inboxFlag, inboxSlip]);
    const steps = [
      { label: 'Compare Slider Prototype', thought: 'Slide it left! More biscuit!', seamX: -.58, loupeZ: .02, sent: false },
      { label: 'Favorites List Prototype', thought: 'Heart that one! And that one!', seamX: .02, loupeZ: -.14, sent: false },
      { label: 'Seven-Star Vote · Sent to Inbox', thought: 'Seven stars for snacks! Sent!', seamX: .34, loupeZ: .18, sent: true },
    ];
    let protoIdx = -1, playAt = -1, lastS = -1, lastT = 0;
    function pose(s, t) {
      lastS = s; lastT = t;
      const activeProto = protoIdx >= 0 ? protoIdx : 0;
      for (let i = 0; i < protos.length; i++) protos[i].visible = i === activeProto;
      if (protoIdx >= 0) {
        const st = steps[protoIdx];
        const dtPlay = Math.max(0, t - playAt);
        const pop = phase(dtPlay, 0, .65);
        seam.position.x = st.seamX + .12 * sin(dtPlay * 3.5);
        loupe.rotation.z = st.loupeZ + .05 * sin(t * 2.2);
        inboxFlag.rotation.x = st.sent ? 0 : -1.35;
        inboxSlip.visible = st.sent;
        inboxSlip.position.y = .56 + .28 * (st.sent ? pop : 0);
        return;
      }
      const sweep = phase(s, .1, 1.5), mail = phase(s, 1.5, 2.75);
      seam.position.x = s < 0 ? -.2 + .38 * sin(t * 1.3) : -.62 + .84 * sweep;
      loupe.rotation.z = s < 0 ? -.32 + .09 * sin(t * 1.1) : -.08 * (1 - sweep) + .18 * sweep;
      inboxFlag.rotation.x = -(1 - mail) * 1.35;
      inboxSlip.visible = s >= 0;
      inboxSlip.position.y = .56 + .28 * mail;
    }
    function interact(clock) {
      const now = Number.isFinite(clock) ? clock : lastT;
      protoIdx = (protoIdx + 1) % steps.length;
      playAt = now;
      pose(lastS, now);
      return {
        label: steps[protoIdx].label,
        thought: steps[protoIdx].thought,
        sound: 'likeso',
        step: protoIdx,
      };
    }
    return display(x, z, pose, { interact, interactLabel: 'Try next prototype', interactGroup: p });
  }

  Object.assign(window.TsukiExhibits ||= {},{blog:gazette,'lantern-reader':reader,
    'lantern-podcasts':orchestra,ownthread:tailor,mockfinch:audition,likeso:sketchbox,beanmap:espressoBar,tsukiland:townModel,ebb:tideChart,launchmas,github:bucketFerry});
})();
