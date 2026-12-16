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
  const copy = {
    'blog': ["The Morning Edition",
      "The ink is still wet. If you find a paw print halfway down a page, that’s how my editor says it’s ready to publish."],
    'lantern-reader': ["A Feed You Chose",
      "Lantern Reader rewrites clickbait, too. “You won’t BELIEVE what’s in this pocket!” becomes “One biscuit.” Still front-page news around here."],
    'lantern-podcasts': ["Five Stories, One Little Orchestra",
      "Each brass horn gets one story in the daily show. The wren just recorded the opening jingle. Tsuki would like a credit on the record."],
    'ownthread': ["The Biscuit Pocket",
      "There’s your biscuit pocket. For a real coat, Ownthread puts the measurements and sewing instructions into a tech pack for a designer to check."],
    'beanmap': ["The House Espresso",
      "A café can swap its machine or change beans overnight. That’s why I keep the sources with the café on Espresso Map. Tsuki checks the water bowl daily."],
    'tsukiland': ["The Town Inside the Town",
      "I put a tiny model of the town inside the town. You can download the whole place and the windmill still turns with the internet unplugged."],
    'ebb': ["The Tide Beneath the Waves",
      "One dip can fool you. Ebb smooths out the daily ups and downs so I can see the longer trend. I even brought my old logs along."],
    'launchmas': ["The Unwrapping Party",
      "That’s a little sample of Launchmas. Pick an unwrapped project to visit. Tsuki has already claimed all three cardboard boxes."],
    'github': ["The Public Merge",
      "Two branches, one merge. You can read the source for this whole town on GitHub. Our octopus has eight arms and still prefers to use a fork."],
  };
  function performance(id, x, z, animate, markerX = Math.sign(x)*3.1) {
    let elapsed = -1;
    const [title, line] = copy[id];
    const egg = {x: markerX, z: 5.9, title, line, reveal() {
      if (elapsed < 0) { elapsed = 0; animate(0, 0); }
    }};
    if (id === 'ownthread') egg.lineReady = () => elapsed >= 3.2;
    return {egg, focus: {x, z, y: 2}, tick(t, dt) {
      if (elapsed >= 0) elapsed = Math.min(6, elapsed+Math.max(0,dt));
      animate(elapsed, t);
    }};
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

  // Flush brass inlays give Tsuki a clue even when the machine is still.
  function inlay(g,x,symbol) {
    const disk=G(g,x,.065,5.9);
    C(disk,brass,.35,.35,.034,0,0,0,20);
    C(disk,ink,.30,.30,.018,0,.023,0,20);
    const face=G(disk,0,.039,0); face.rotation.x=-PI/2;
    for(const path of symbol) pipe(face,ivory,path.map(([u,v])=>[u,v,0]),.025,12);
    batch(disk,[]);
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
    const editions = [
      print(page,'THE GAZETTE','MORNING  ·  EDITION',1.22,.72,0,-.36,0,true),
      print(page,'DOG SPEAKS','Exclusive interview: “Woof.”',1.22,.72,0,-.36,0,true),
    ];
    editions[1].name = 'GazetteInterview';
    editions[1].visible = false;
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
    const exhibit = performance('blog',x,z,(s,t)=>{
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
    const quote = Kit.bubble(p, -.5, 1.65, 1.55, 1.45);
    let api;
    exhibit.toy = {
      heading: 'Give the Gazette a quote.',
      start(controls) {
        api = controls;
        quote.userData.say('On the record?');
        api.say('The bottle is open. Bark into it for the morning edition.');
      },
      update(dt, io) {
        if (!io.barks) return;
        quote.userData.say('“Woof.”');
        api.win('DOG SPEAKS. The Gazette has its front page.');
      },
      stop(reason) {
        quote.userData.say('');
        editions[0].visible = reason !== 'win';
        editions[1].visible = reason === 'win';
      },
    };
    return exhibit;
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
    const clue=G(g,3.1,.067,5.9);
    pipe(clue,brass,[[-.12,0,-.11],[0,0,-.2],[.12,0,-.11],[.10,0,.12],[0,0,.19],[-.10,0,.12],[-.12,0,-.11]],.027);
    // A glazed barrel vault carried on three transverse brass hoops.
    const arch=[];
    for(let i=0;i<=16;i++) {const a=i*PI/16; arch.push([1.54*cos(a),2.58+.97*sin(a)]);}
    const glazing=glass('#89c5ac',.32);
    cut(p,glazing,[...arch,...arch.slice().reverse().map(([u,v])=>[u*.98,v-.065])],2.16,0,0,-.05);
    const lamps=[], sliders=[], leaves=[], pools=[], halos=[];
    const feeds = ['Field', 'Letters', 'Tides'];
    const headlines = ['Squirrel denies everything', 'Dear Dog, please return my stick', 'Puddle reaches record depth'];
    const rules = ['Follow the squirrel investigation', 'Show me letters to the editor', 'Track the water level'];
    const lit=[glow('#ffcf81'),glow('#ffdc90'),glow('#9bf2d1')];
    const dim = mat('#68766e');
    let selected = null;
    const unlit=glow('#dec895');
    let filterCard;
    for(let j=0;j<3;j++) {
      const dz=j-1;
      pipe(p,brass,[[-1.54,.14,dz],...arch.slice().reverse().map(([u,v])=>[u,v,dz]),[1.54,.14,dz]],.066,36);
      for(const side of [-1,1]) {
        C(p,stone,.17,.24,.38,side*1.54,.19,dz);
        block(x+side*1.54*cos(.25)-dz*sin(.25),z+side*1.54*sin(.25)+dz*cos(.25),.23,true);
      }
      const lx=(j-1)*.86;
      const top=2.58+.97*Math.sqrt(1-(lx/1.54)**2);
      const l=G(p,lx,top,0);
      C(l,ink,.026,.026,.38,0,-.19,0);
      turned(l,brass,[[0,-.38],[.12,-.38],[.33,-.55],[.34,-.61],[0,-.61]].reverse(),0,0,0,8);
      lamps.push(turned(l,unlit,[[0,-.57],[.26,-.57],[.31,-.77],[.16,-1.04],[0,-1.06]].reverse(),0,0,0,8));
      lamps[j].userData.mount=l;
      halos.push(lamplight(l,j===2?'#b3ffe1':'#ffe2a2',1.04,1.15,0,-.8,-.11));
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
    block(x,z,.99,true);
    batch(p,[...lamps,...lamps.map(l=>l.userData.mount),...sliders,...leaves,...pools,...halos,filterCard]);
    function pose(s,t) {
      filterCard.visible=s>1.20 && selected !== 1;
      for(let j=0;j<3;j++) {
        const enabled = selected === null ? j !== 1 : selected === j;
        const k=phase(s,.15+j*.32,1.15+j*.32);
        lamps[j].userData.mount.rotation.z=s<0?.065*sin(t*1.2+j):.08*(1-k);
        sliders[j].position.y=.23+k * (enabled ? .32 : -.1);
        lamps[j].scale.x=lamps[j].scale.z=1+k * (enabled ? .12 : -.45);
        lamps[j].material=k > .45 ? (enabled ? lit[j] : dim) : unlit;
        pools[j].material.opacity=.26+k * (enabled ? .67 : -.24);
        halos[j].material.opacity=.17+k * (enabled ? .43 : -.16);
        const rise = enabled ? phase(s,1.2,2.7) : 0;
        leaves[j].rotation.x=-1.48+1.48*rise;
        leaves[j].position.y=1.15+.66*rise;
      }
    }
    const exhibit = performance('lantern-reader',x,z,pose);
    const headline = Kit.bubble(p, 0, 3.9, .25, 2.5);
    let api;
    function tune(index) {
      selected = index;
      headline.userData.say(headlines[index]);
      api.say('“' + rules[index] + '” finds “' + headlines[index] + '.” Bark to save this rule.');
    }
    exhibit.toy = {
      heading: 'Edit Tsuki’s morning feed.',
      start(controls) {
        api = controls;
        api.buttons(feeds.map((label, index) => ({label, name: 'Tune to ' + label, press: () => tune(index)})));
        tune(0);
      },
      update(dt, io) {
        if (io.barks) api.win('Rule saved for ' + feeds[selected] + '. Delivery by good nose.');
      },
      pose() { pose(3, 0); },
      stop(reason) {
        headline.userData.say('');
        if (reason !== 'win') selected = null;
        pose(-1, 0);
      },
    };
    return exhibit;
  }
  function orchestra(g,block) {
    clearCourt(g,-5.7,-.82,.4,6.1);
    const x=-3.1,z=3.84,p=G(g,x,0,z,.34);
    inlay(g,Math.sign(x)*3.1,[[[-.18,-.09],[-.17,.09],[0,.19],[.17,.09],[.18,-.09]],[[-.18,-.13],[-.12,-.13],[-.12,0]],[ [.18,-.13],[.12,-.13],[.12,0]]]);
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
    const horns=[], tongues=[], inlays=[], bells=[];
    const sounding=['#efbd69','#e88c64','#70c4ac','#c499c7','#efbe71'].map(color=>
      Kit.toon({color,emissive:color,emissiveIntensity:.35}));
    const dormantBell=mat(brass);
    const silent=mat(ink);
    for(let i=0;i<5;i++){
      const dx=(i-2)*.69, height=1.15+.24*Math.abs(i-2);
      pipe(p,brass,[[dx,.39,.18],[dx-.13,.68,.19],[dx+.08,height-.32,.25],[dx,height,.22]],.094);
      const horn=G(p,dx,height,.22); horn.rotation.x=.96;
      bells.push(turned(horn,brass,[[.06,0],[.12,.07],[.15,.34],[.25,.53],[.41,.68],[.42,.73],
        [.36,.74],[.22,.58],[.105,.38],[.055,.11],[.06,0]],0,0,0,16));
      R(horn,brass,.394,.024,0,.722,0).rotation.x=PI/2;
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
    batch(p,[wing,...horns,...tongues,...inlays,...bells]);
    function pose(s,t) {
      wing.rotation.z=s<0?.22*sin(t*2):.6*cos(phase(s,0,3.5)*PI*10);
      for(let i=0;i<5;i++) {
        const k=phase(s,.35+i*.47,.94+i*.47);
        inlays[i].rotation.y=k*PI;
        horns[i].rotation.x=.96+.24*k-.44*sin(PI*k);
        bells[i].material=k>.12?sounding[i]:dormantBell;
        tongues[i].material=k>.25?gold:silent;
      }
    }
    const exhibit = performance('lantern-podcasts',x,z,pose);
    const cue = Kit.bubble(p, 0, 3.5, .1, 1.9);
    const notes = ['DO', 'MI', 'SOL', 'MI'];
    let api, played, untilNext, solo;
    function playNote() {
      cue.userData.say(notes[played] + '!');
      api.sound('horn' + played);
      played++;
      untilNext = .48;
    }
    function countIn() {
      played = 0;
      api.say('Four horns take the intro. Tsuki gets the last note.');
      playNote();
    }
    exhibit.toy = {
      heading: 'Record the five-note jingle.',
      start(controls) {
        api = controls;
        played = 0;
        solo = false;
        cue.userData.say('ON AIR');
        api.say('Cue the wren, then bark the last note.');
        api.buttons([{label:'Cue band', name:'Cue the horn section', press:countIn}]);
      },
      update(dt, io) {
        if (!played) {
          if (io.barks) countIn();
          return;
        }
        if (played <= notes.length) {
          untilNext -= dt;
          if (untilNext <= 0) {
            if (played < notes.length) playNote();
            else {
              played++;
              cue.userData.say('YOUR SOLO!');
              api.say('The wren holds the downbeat. Bark whenever you’re ready.');
            }
          }
        } else if (io.barks) {
          solo = true;
          cue.userData.say('WOOF!');
          api.win('Four horns and one very short lead vocal. That’s the theme tune.');
        }
      },
      pose() {
        const count = solo ? 5 : Math.min(played, 4);
        for (let i=0; i<horns.length; i++) {
          const on = i < count;
          bells[i].material = on ? sounding[i] : dormantBell;
          tongues[i].material = on ? gold : silent;
          inlays[i].rotation.y = on ? PI : 0;
          horns[i].rotation.x = on ? 1.2 : .96;
        }
        wing.rotation.z = played ? (played % 2 ? .65 : -.35) : .22;
      },
      stop() {
        cue.userData.say('');
        pose(-1, 0);
      },
    };
    return exhibit;
  }

  function tailor(g,block) {
    const x=3.34,z=3.91,p=G(g,x,0,z,-.25);
    const booth=G(p,0,0,-.25); booth.scale.set(1.17,1.27,1.03);
    TownModels.place(booth,'MarketFrame');
    TownModels.cloth(booth,'StripedCanvas','#b33c35');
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
    const wool='#387370';
    const body=turned(coat,wool,[[0,-1.94],[.53,-1.92],[.54,-1.85],[.34,-1.07],
      [.34,-.89],[.43,-.42],[.45,-.24],[.39,-.14],[.16,-.045],[.13,.015],[0,.015]],0,0,0,24);
    body.scale.z=.57;
    for(const side of [-1,1]){
      const sleeve=turned(coat,wool,[[0,-.99],[.142,-.99],[.154,-.89],[.143,-.52],
        [.166,-.29],[.167,-.17],[.125,-.1],[0,-.07]],side*.355,0,0,16);
      sleeve.rotation.z=side*.3;
      pipe(coat,'#548a7d',[[side*.28,-1.14,.14],[side*.35,-1.54,.158],
        [side*.42,-1.87,.168]],.017,9);
    }
    for(const dir of [-1,1]){
      cut(coat,ivory,[[0,-.67],[dir*.31,-.21],[dir*.21,-.17],[dir*.29,-.11],[dir*.13,.015]],.036,0,0,.24);
      const cuff=B(coat,ink,.25,.13,.33,dir*.637,-.91,0); cuff.rotation.z=dir*.3;
    }
    for(let i=0;i<3;i++) S(coat,brass,.048,-.05,-.75-i*.24,.225,1,1,.48);
    // A stitched patch has a fixed face and a separate top-hinged flap.
    // The biscuit slides between the coat and the face; its lower end stays tucked in.
    const pocket=G(coat,.17,-1.33,.198); pocket.rotation.y=.25;
    cut(pocket,'#3f736c',[[-.21,.08],[.21,.08],[.20,-.25],[.05,-.34],[-.16,-.29]],.092,0,0,.088);
    pipe(pocket,'#e4c48f',[[-.174,.055,.153],[-.155,-.25,.153],[.043,-.298,.153],[.166,-.235,.153],[.179,.055,.153]],.011,14);
    const treat=TownModels.place(pocket,'BakedBiscuit',0,0,.096);
    treat.scale.set(.83,.83,.37); treat.rotation.z=.88;
    const flap=G(pocket,0,.12,.105);
    cut(flap,'#507d70',[[-.21,0],[.21,0],[.205,-.095],[.03,-.17],[-.20,-.12]],.032,0,0,.055);
    block(x-.7*cos(.25)-.12*sin(.25),z-.7*sin(.25)+.12*cos(.25),.79,true);
    block(x+.84*cos(.25)-.4*sin(.25),z+.84*sin(.25)+.4*cos(.25),.69,true);
    batch(p,[reed,shuttle,button,hanger,pocket,flap,treat]);
    function pose(s,t) {
      const roll=phase(s,0,1), beat=sin(phase(s,.65,2.19)*PI*6), swing=phase(s,1.38,2.69), open=phase(s,2.65,3.2);
      const buttonX=-.16*roll, buttonZ=2.22-2*roll;
      button.position.set(buttonX,clothHeight(buttonX,buttonZ-.08)+.28,buttonZ);
      button.rotation.set(0,-.45,-roll*7,'YXZ');
      shuttle.position.x=.4*(s<0?sin(t*1.35):beat);
      shuttle.position.y=reed.position.y=1.22+.18*beat;
      hanger.rotation.y=-.36+.43*swing+.34*sin(swing*PI*2);
      hanger.rotation.z=s<0?.028*sin(t):.055*(1-swing);
      flap.rotation.x=-open*3.04; treat.visible=open>.16;
      treat.position.y=-.14+.375*open;
    }
    const exhibit = performance('ownthread',x+.4,z,pose);
    const spots = [{x:1.6,z:6.65,lx:x,lz:z}, {x:5.15,z:6.65,lx:x,lz:z}];
    // Unroll a tailor’s measure across the paving from whichever pin she finds first.
    const tape = G(g);
    tape.name = 'PocketMeasure';
    tape.visible = false;
    const length = spots[1].x - spots[0].x - .68;
    B(tape, '#ffce61', length, .012, .18, length / 2, 0, 0);
    for (let i = 0; i <= 30; i++)
      B(tape, ink, .018, .008, i % 5 ? .065 : .13, i * length / 30, .01, .018);
    Kit.batchScenery(tape);
    const buttons = spots.map((spot, i) => {
      const pin = G(g, spot.x, .055, spot.z);
      const enamel = C(pin,i ? jade : coral,.36,.36,.045,0,0,0,20);
      for (const dx of [-.09,.09]) for (const dz of [-.09,.09])
        C(pin,ink,.036,.036,.012,dx,.027,dz,8);
      return enamel;
    });
    const fitting = Kit.bubble(p, .65, 3.55, .3, 2);
    let api, first, unrolled;
    exhibit.toy = {
      heading: 'Pace out a biscuit pocket.',
      spots,
      start(controls) {
        api = controls;
        first = -1;
        unrolled = 0;
        fitting.userData.say('HOW WIDE?');
        api.say('Walk between the two sewing buttons. The tailor measures in dog steps.');
        api.buttons(['Red button','Green button'].map((label,i) => ({label, name:'Walk to the ' + label.toLowerCase(), press:() => api.walkTo(i)})));
      },
      update(dt, io) {
        if (io.near < 0 || io.near === first) {
          if (io.barks) api.say('The tailor measures in pawsteps. Try the ' + (first === 0 ? 'green button.' : 'red button.'));
          return;
        }
        if (first < 0) {
          first = io.near;
          tape.position.set(spots[first].x + (first ? -.34 : .34), .065, spots[first].z);
          tape.rotation.y = first ? PI : 0;
          buttons[first].material = gold;
          fitting.userData.say('PIN HERE');
          api.say('First pin in. Walk to the other button to set the width.');
        } else {
          buttons[io.near].material = gold;
          fitting.userData.say('FAMILY SIZE');
          api.win('One dog-length pocket. For a perfectly ordinary biscuit, obviously.');
        }
      },
      pose(dt) {
        if (first >= 0) {
          unrolled = api.reduced ? 1 : Math.min(1, unrolled + dt * 1.5);
          tape.visible = unrolled > 0;
          tape.scale.x = unrolled;
        }
        hanger.rotation.y = first < 0 ? -.36 : first === 0 ? -.65 : .35;
      },
      stop(reason) {
        fitting.userData.say('');
        tape.visible = false;
        buttons[0].material = mat(coral);
        buttons[1].material = mat(jade);
        pocket.scale.x = reason === 'win' ? 1.45 : 1;
        pose(-1, 0);
      },
    };
    return exhibit;
  }
  function tideChart(g,block) {
    const x=-3.24, z=3.6, p=G(g,x,0,z,.29);
    const tide='#0e8fa3', sea='#164d61', foam='#dcf5e5';
    const markerX=-2.36;
    inlay(g,markerX,[[[-.19,-.01],[-.1,.08],[0,0],[.11,-.08],[.19,.01]]]);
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
    let tracing=false, api;
    function pose(s,t) {
      const show=tracing || s>=0;
      curve.visible=show;
      hand.rotation.z=show ? .42 : .72*sin(t*1.8);
      buoys.forEach((b,i)=>{
        const wave=show ? 0 : sin(t*2.1-i*.73);
        b.position.y=points[i][1]+wave*.085;
        b.rotation.z=wave*.14;
      });
    }
    pose(-1,0);
    const exhibit=performance('ebb',x,z,pose,markerX);
    const note=Kit.bubble(p,0,3.98,.17,2.4);
    function answer(rising) {
      tracing=true;
      pose(-1,0);
      if (!rising) {
        note.userData.say('LOOK AGAIN');
        api.say('The last buoy dipped. Follow the teal line from the first day to the last.');
        return;
      }
      note.userData.say('RISING TIDE');
      api.sound('ding');
      api.win('The tide rose over the week, even with that last dip.');
    }
    exhibit.toy={
      heading:'Which way did the tide go?',
      start(controls) {
        api=controls;
        tracing=false;
        pose(-1,0);
        api.say('Seven days, seven buoys. Bark to trace the trend, or take a guess.');
        api.buttons([
          {label:'Up',name:'Up, the tide rose',press:()=>answer(true)},
          {label:'Down',name:'Down, the tide fell',press:()=>answer(false)},
        ]);
      },
      update(dt,io) {
        if (!io.barks) return;
        tracing=true;
        pose(-1,0);
        note.userData.say('ONE WEEK');
        api.say('The line starts low on the left and ends higher on the right. Up or down?');
      },
      stop(reason) {
        tracing=false;
        note.userData.say('');
        pose(reason==='cancel' ? -1 : 0,0);
      },
    };
    return exhibit;
  }

  function launchmas(g,block) {
    const x=-3.31, z=3.72, p=G(g,x,0,z,.29);
    const fir='#175347', berry='#bb3b38', snow='#fff0d4';
    const markerX=-2.36;
    inlay(g,markerX,[[[-.16,-.15],[-.16,.1],[.16,.1],[.16,-.15],[-.16,-.15]],[[0,-.15],[0,.19]]]);
    // A sampler, independent of the real release calendar.
    const gifts=[
      {id:'lantern-reader', label:'Left', color:berry, hint:'A newspaper ruled in plain English.'},
      {id:'beanmap', label:'Middle', color:'#288881', hint:'Espresso beans from across town.'},
      {id:'crossboard', label:'Right', color:'#c8792c', hint:'A chess knight ready to swap sides.'},
    ];
    B(p,fir,4.02,2.46,1.05,0,1.42,-.12);
    B(p,brass,4.16,.26,1.22,0,.17,-.1);
    B(p,berry,4.19,.16,1.31,0,2.65,-.08);
    B(p,snow,4.27,.12,1.38,0,2.76,-.08);
    Kit.bulbs(p,'#fff3ae',15,.273,2.63,.61);
    print(p,'LAUNCHMAS','UNWRAP A PROJECT',2.37,.87,0,3.17,.02);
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
    const opened=new Set();
    let api;
    function pose(s,t) {
      chime.rotation.z=s<0 ? .067*sin(t*2) : .15*sin(s*10)*(1-phase(s,0,1.8));
      stars.forEach((star,i)=>{
        const k=phase(s,i*.038,1.92+i*.038);
        star.visible=k>0 && k<1;
        star.position.set(1.96*sin(i*5.4)*k,2.5+1.48*sin(k*PI)-1.97*k,1.02+.37*cos(i)*k);
        star.rotation.z=i+k*9;
      });
      if (s>=0) doors.forEach(door=>{door.visible=false;});
    }
    pose(-1,0);
    const exhibit=performance('launchmas',x,z,pose,markerX);
    exhibit.destinations=gifts.map(gift=>gift.id);
    const note=Kit.bubble(p,0,4.08,.32,2.43);
    function unwrap(i) {
      const gift=gifts[i], project=SITE.landmarks.find(m=>m.id===gift.id);
      const name=project ? project.name : (window.TsukiPlots.entries[gift.id]?.[0] || gift.id);
      if (opened.has(i)) {
        api.say(name+' is open. Try another parcel.');
        return;
      }
      opened.add(i);
      api.sound('ding');
      note.userData.say(name.toUpperCase());
      const line=name+'! '+gift.hint;
      if (opened.size===gifts.length) api.win(line+' All three are open!');
      else api.say(line+' Pick another or bark.');
    }
    exhibit.toy={
      heading:'Unwrap the Launchmas windows.',
      start(controls) {
        api=controls;
        api.buttons(gifts.map(({label},i)=>({label,name:'Unwrap '+label.toLowerCase()+' parcel',press:()=>unwrap(i)})));
        api.say('Choose a parcel, or bark to open the next one.');
      },
      update(dt,io) {
        if (io.barks) unwrap(gifts.findIndex((_,i)=>!opened.has(i)));
      },
      pose(dt) {
        for (const i of opened) {
          const door=doors[i];
          door.scale.y=api.reduced ? 0 : Math.max(0,door.scale.y-dt*3.8);
          door.visible=door.scale.y>0;
        }
      },
      stop(reason) {
        opened.clear();
        note.userData.say('');
        for (const door of doors) {
          door.scale.y=1;
          door.visible=reason==='cancel';
        }
      },
    };
    return exhibit;
  }

  function bucketFerry(g,block) {
    const p=G(g);
    inlay(g,3.1,[[[-.17,.13],[0,-.015],[.17,.13]],[[0,-.015],[0,-.18]]]);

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
    return performance('github',1.91,3.46,(s,t)=>{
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
    inlay(g,Math.sign(x)*3.1,[[[-.15,.02],[-.12,-.14],[.12,-.14],[.15,.02],[-.15,.02]],[[.14,-.02],[.21,-.04],[.20,-.11],[.13,-.11]]]);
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
    const stream=C(bar,'#4c2818',.024,.02,.28,0,.28,.22,8);
    stream.visible=false;
    const cup=G(bar,0,.14,.22);
    turned(cup,ivory,[[0,0],[.09,0],[.13,.15],[.11,.16],[.08,.03],[0,.03]],0,0,0,14);
    const crema=C(cup,'#9c6238',.105,.105,.02,0,.135,0,12);
    crema.visible=false;
    const steam=[0,1,2].map(()=>{
      const s=S(bar,glass('#fff6e5',.55),.07,0,.45,.22);
      s.castShadow=false;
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
    // Espresso Map field notes (NYC records 50044781, 50170362, 40957726).
    // The years date the machine reports. Today's bar may have changed.
    const shops=[
      {label:'Chelsea', bean:'Terremoto · rotating single origins · Strada X (2024)', x:-.30, y:.65},
      {label:'SoHo', bean:'La Cabra · seasonal espresso · Mavam undercounter (2023)', x:.21, y:.37},
      {label:'West Village', bean:'Joe Coffee · The Waverly · Linea (2025)', x:-.06, y:.51},
    ];
    const litPin=glow('#ffcd62'), dimPin=mat('#9c5c3e');
    const pins=shops.map(shop=>{
      const pin=S(board,dimPin,.075,shop.x,shop.y,.08);
      return pin;
    });
    const receipt=print(board,'SHOT PULLED','MANHATTAN',.84,.3,0,1.58,.05,true);
    receipt.name='BeanMapReceipt';
    receipt.visible=false;
    block(x,z,1.35,true);
    batch(p,[lever,stream,crema,receipt,...steam,...pins]);
    let chosen=0, pulled=false;
    function pose(s,t) {
      const pull=phase(s,.15,1.15), pour=phase(s,.95,2.2), stamp=phase(s,2.1,2.8);
      lever.rotation.x=s<0?.12*sin(t*1.2):1.15*pull-.35*phase(s,2.2,3.1);
      stream.visible=s>=0 && pour>.05 && pour<.95;
      crema.visible=pulled || pour>.45;
      receipt.visible=pulled || stamp>.5;
      receipt.position.y=1.50+.12*(pulled ? 1 : stamp);
      for(let i=0;i<pins.length;i++) {
        // On Skip the machine demonstrates a pour without picking a café.
        const on=i===chosen || (!pulled && s>1.8);
        pins[i].material=on ? litPin : dimPin;
        pins[i].scale.setScalar(on ? 1.3 : 1);
      }
      steam.forEach((w,i)=>{
        const k=((s<0?t:s)*.55+i/3)%1;
        w.visible=pulled || s>=0;
        w.position.set(sin(k*6+i)*.05,.35+k*.65,.22);
        w.scale.setScalar(.6+k*.8);
        w.material.opacity=(1-k)*.55;
      });
    }
    const exhibit=performance('beanmap',x,z,pose);
    const note=Kit.bubble(p,.1,3.3,.1,2.3);
    let api;
    function pick(i) {
      chosen=i;
      const shop=shops[i];
      note.userData.say(shop.label.toUpperCase());
      api.say(shop.bean + '. Bark to pull a shot.');
    }
    exhibit.toy={
      heading:'Taste the Manhattan field notes.',
      start(controls) {
        api=controls;
        pulled=false;
        api.buttons(shops.map((s,i)=>({label:s.label, name:'Inspect ' + s.label, press:()=>pick(i)})));
        pick(0);
      },
      update(dt,io) {
        if (!io.barks) return;
        pulled=true;
        note.userData.say('FRESH SHOT!');
        api.sound('ding');
        api.win('One shot from ' + shops[chosen].label + '. Fresh water for the tasting assistant.');
      },
      pose() {
        lever.rotation.x=pulled ? 1.05 : .15;
        stream.visible=pulled;
        crema.visible=pulled;
        receipt.visible=pulled;
        receipt.position.y=1.62;
        for(let i=0;i<pins.length;i++) {
          pins[i].material=i===chosen ? litPin : dimPin;
          pins[i].scale.setScalar(i===chosen ? 1.35 : 1);
        }
      },
      stop(reason) {
        note.userData.say('');
        if (reason!=='win') { pulled=false; chosen=0; }
        pose(reason==='win' ? 3 : -1, 0);
      },
    };
    return exhibit;
  }

  function townModel(g,block) {
    const x=3.1,z=3.7,p=G(g,x,0,z,-.28);
    inlay(g,Math.sign(x)*3.1,[[[-.18,.04],[0,.19],[.18,.04]],[[-.13,.04],[-.13,-.15],[.13,-.15],[.13,.04]]]);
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
    const listNames = (id) => {
      const names = SITE.landmarks.filter(m => m.district === id).map(m => m.name);
      if (names.length <= 1) return names[0] || '';
      return names.slice(0, -1).join(', ') + ' and ' + names.at(-1);
    };
    const districts=[
      {label:'Main Street', line:'Main Street: ' + listNames('main') + '.'},
      {label:'Lantern Quarter', line:'Lantern Quarter: ' + listNames('lantern') + '.'},
      {label:'Workshop Row', line:'Workshop Row: ' + listNames('workshop') + '.'},
    ];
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
    let focus=-1, woke=false;
    function pose(s,t) {
      sails.rotation.z=s<0 ? t*.55 : s*3.4;
      orbit.rotation.y=s<0 ? t*.4 : s*2.4;
      for(let i=0;i<beacons.length;i++) {
        const on=woke || s>=0 || i===focus;
        beacons[i].material=on ? lit : dim;
        beacons[i].scale.setScalar(on ? 1.35 : 1);
      }
    }
    const exhibit=performance('tsukiland',x,z,pose);
    const banner=Kit.bubble(p,0,2.75,0,2.2);
    let api;
    function inspect(i) {
      focus=i;
      banner.userData.say(districts[i].label.toUpperCase());
      api.say(districts[i].line + ' Bark to light the whole town.');
    }
    exhibit.toy={
      heading:'Light up TsukiLand.',
      start(controls) {
        api=controls;
        woke=false;
        api.buttons(districts.map((d,i)=>({label:d.label, name:'Inspect ' + d.label, press:()=>inspect(i)})));
        inspect(0);
      },
      update(dt,io) {
        if (!io.barks) return;
        woke=true;
        banner.userData.say('TSUKILAND!');
        api.sound('ding');
        api.win('All three districts lit! TsukiLand is open for walkies.');
      },
      pose(dt) {
        sails.rotation.z+=dt*(woke ? 3.2 : 1.1);
        orbit.rotation.y+=dt*(woke ? 2.2 : .8);
        for(let i=0;i<beacons.length;i++) {
          const on=woke || i===focus;
          beacons[i].material=on ? lit : dim;
          beacons[i].scale.setScalar(on ? 1.35 : 1);
        }
      },
      stop(reason) {
        banner.userData.say('');
        if (reason!=='win') { woke=false; focus=-1; }
        pose(reason==='win' ? 3 : -1, 0);
      },
    };
    return exhibit;
  }

  Object.assign(window.TsukiExhibits ||= {},{blog:gazette,'lantern-reader':reader,
    'lantern-podcasts':orchestra,ownthread:tailor,beanmap:espressoBar,tsukiland:townModel,ebb:tideChart,launchmas,github:bucketFerry});
})();
