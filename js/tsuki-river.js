// Mill Brook cuts into the terrace between Main Street and Lantern Quarter.
// The bridge is a second walkable surface above the riverbed.
window.MillBrook = (() => {
  const { T, G, B, C, S, add, mat, solids, batchScenery } = Kit;
  const water = -1.65, crossing = 25.5;
  const mid = z => -38 + (z > 42 ? 4 * Math.sin((z - 42) * .14) ** 2 : 0);
  const radius = z => 4.7 + .3 * Math.cos(z * .6) + Math.max(0, Math.min(2, (z - 46) / 4));
  const shore = (x, z) => {
    const dx = x - mid(z), dz = z < 16 ? 16 - z : 0;
    return Math.sqrt(dx * dx + dz * dz) - radius(z);
  };
  const onBridge = (x, z) => Math.abs(z - crossing) < 2.45 && Math.abs(x + 38) <= 7;
  function deck(x) {
    const t = Math.min(1, Math.max(0, (x + 45) / 14));
    return -1.3 + 1.3 * t + .86 * Math.sin(Math.PI * t);
  }
  function build(scene) {
    const random = Play.kit.mulberry(482);
    const bridge = G(scene, -38, 0, crossing);
    bridge.name = 'Mill Bridge';
    const oak = '#96502d', pine = '#22544c', brass = '#e7b14f';
    // Planks, rivets and curved stringers share the same crown as the walkway.
    const width = .35;
    for (let i = 0; i < 40; i++) {
      const x = -7 + width * (i + .5), y = deck(x - 38);
      const pitch = Math.atan2(deck(x - 38 + width / 2) - deck(x - 38 - width / 2), width);
      B(bridge, ['#cc8654','#d89761','#bd794e','#cf8d5d'][i % 4],
        width / Math.cos(pitch) - .008, .2, 4.9, x, y - .092, 0).rotation.z = pitch;
      for (const s of [-1, 1]) {
        B(bridge, oak, .39, .36, .28, x, y - .27, s * 2.2).rotation.z = pitch;
        C(bridge, '#6d462f', .029, .032, .016, x, y + .014, s * 1.92, 6);
      }
    }
    const rails = [];
    for (const s of [-1, 1]) {
      const rail = G(bridge);
      const z = s * 2.27;
      rails.push({rail, z: crossing + z});
      for (let i = 0; i <= 8; i++) {
        const x = -7 + 1.75 * i, y = deck(x - 38);
        B(rail, pine, .24, 1.46, .24, x, y + .41, z);
        B(rail, brass, .29, .09, .29, x, y + 1.07, z);
        if (i % 4 === 0) {
          C(rail, pine, .1, .16, .24, x, y + 1.23, z);
          C(rail, '#ffda83', .16, .14, .38, x, y + 1.51, z);
          C(rail, pine, .05, .28, .2, x, y + 1.8, z, 6);
          S(rail, brass, .08, x, y + 1.93, z);
          B(rail, oak, .47, 2.4, .4, x, y - 1.42, z);
        } else S(rail, brass, .12, x, y + 1.19, z);
        if (!i) continue;
        const rise = y - deck(x - 39.75);
        for (const dy of [.4, .92]) {
          B(rail, dy > .5 ? '#b94f35' : pine, Math.hypot(1.75, rise), .14, .16,
            x - .875, y - rise / 2 + dy, z).rotation.z = Math.atan2(rise, 1.75);
        }
        for (const dx of [.48, .86, 1.24])
          B(rail, oak, .075, .51, .08, x - dx, y - rise * dx / 1.75 + .67, z);
      }
      for (let i = -7; i <= 7; i++) solids.push({x: i - 38, z: crossing + z, r: .29});
    }
    for (const z of [22.2, 28.8]) {
      for (let x = -42; x <= -34; x += 2) solids.push({x, z, r: 1.05});
    }
    // The deck is walkable ground, including the planks nearest the lens.
    // Only reveal() below can hide the railing that crosses the sightline.
    batchScenery(bridge, Kit.toon({vertexColors:true}));

    // A strip with vertex-painted shallows and a drifting pencil texture.
    const points = [], colors = [], uvs = [], faces = [];
    const [canvas, ctx] = Play.kit.canvasOf(512, 512);
    ctx.fillStyle = '#d1eaf0';
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 320; i++) {
      ctx.fillStyle = i % 6 ? '#83c1cc70' : '#ffffff';
      ctx.beginPath();
      ctx.ellipse(512 * random(), 512 * random(), 2 + random() * 15, 1 + random() * 1.9, -.09, 0, Math.PI * 2);
      ctx.fill();
    }
    const map = Kit.pixelTexture(canvas);
    map.wrapT = map.wrapS = T.RepeatWrapping;
    const banks = G(scene);
    const rock = new T.DodecahedronGeometry(1, 0);
    const boulder = (x, y, z, size, tint) => {
      const stone = add(banks, rock, mat(tint), x, y, z);
      stone.scale.set(size, size * (.65 + random() * .45), size * .8);
      stone.rotation.set(random() * .6, random() * 6, random() * .4);
    };
    const colDeep = new T.Color('#339aa8'), colShallow = new T.Color('#b6f2cb'), colTmp = new T.Color();
    for (let i = 0; i <= 162; i++) {
      const z = 10 + i * .5, x = mid(z), r = radius(z);
      for (let j = -8; j <= 8; j++) {
        const u = j / 8;
        points.push(x + (r + 1) * u, water, z);
        colTmp.copy(colDeep).lerp(colShallow, Math.pow(Math.abs(u), 2.6));
        colors.push(colTmp.r, colTmp.g, colTmp.b);
        uvs.push(u, z / 7);
        if (j < 8 && i < 162) {
          const a = i * 17 + j + 8;
          faces.push(a, a + 17, a + 1, a + 1, a + 17, a + 18);
        }
      }
      // Rows of touching circles keep the shore, including the ends of
      // the bridge, continuous for both steering and tap-to-walk.
      if (i % 3 || z < 16 || z > 82 || Math.abs(z - crossing) < 4) continue;
      for (const side of [-1, 0, 1]) {
        const radius = Math.min(r * .42, Math.abs(z - crossing) - 2.2);
        solids.push({x: x + side * (r - radius), z, r: radius});
      }
      for (const side of [-1, 1]) {
        if (side < 0 && z > 32 && z < 40) continue;
        const sx = x + side * (r - .29 + random() * .46);
        boulder(sx, water + random() * .3, z, .56 + random() * .67, i % 2 ? '#807b68' : '#999279');
        if (random() < .42) continue;
        for (let k = 0; k < 9; k++) {
          const h = .55 + random() * .96, px = sx - side * random(), pz = z + random();
          const stem = C(banks, k % 2 ? '#8fa433' : '#557a36', .015, .054, h, px, water + h / 2, pz, 5);
          if (k % 3) stem.rotation.z = side * (.5 - random());
          else C(banks, '#8a502d', .055, .058, .3, px, water + h, pz, 6);
        }
      }
    }
    const surface = new T.BufferGeometry();
    surface.setAttribute('position', new T.Float32BufferAttribute(points, 3));
    surface.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    surface.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
    surface.setIndex(faces);
    surface.computeVertexNormals();
    const brook = add(scene, surface, new T.MeshLambertMaterial({map, vertexColors:true, emissive:'#123542'}));
    brook.castShadow = false;
    brook.name = 'Mill Brook';
    Kit.anim(t => { map.offset.y = -t * .13; });

    // The spring falls between basalt columns into the head of the brook.
    solids.push({x:-38, z:14, r:2});
    for (let i = -4; i <= 4; i++) {
      const x = -38 + i * .95, z = 12 + .15 * i ** 2;
      const h = 3.4 - Math.abs(i) * .47 + random() * .43;
      C(banks, '#716e69', .86, 1.18, h + 2.7, x, (h - 2.7) / 2, z, 7);
      boulder(x, h, z, .86, '#63834c');
      solids.push({x, z, r: 1.18, tall:true});
    }
    for (const side of [-1,1]) {
      for (let i = 0; i < 12; i++) {
        const x = -38 + side * (2.2 + random() * 1.32);
        const z = 13.1 + i * .29, h = 2.1 - i * .31 + random() * .36;
        boulder(x,h,z,.73 + random() * .41, i%3 ? '#796c67' : '#5e6564');
        if (i%2) boulder(x,h + .49,z,.54,'#85a547');
      }
    }
    cascade(scene, random);
    const foam = G(scene, -38, water, 16.5);
    for (let i = -5; i <= 5; i++) {
      const x = i * .34;
      for (let j = 0; j < 3; j++) S(foam, j ? '#ddf6e6' : '#9de2d3', .25 + random() * .3, x * 1.4, 0, random() * 1.2, 1, .85, 1.4);
    }
    batchScenery(banks);
    batchScenery(foam);
    Kit.anim(t => { foam.scale.y = 1 + Math.sin(t * 6) * .18; });
    // Cut away the near railing if it crosses the sightline to Tsuki.
    function reveal(eye, dog) {
      for (const {rail,z} of rails) {
        const t = (z - eye.z) / (dog.z - eye.z);
        const x = eye.x + (dog.x - eye.x) * t;
        rail.visible = !(t > 0 && t < 1 && Math.abs(x + 38) < 7.5);
      }
    }
    return {span: bridge, reveal};
  }
  function cascade(scene, random) {
    // Rows represent equal times since spilling over the lip. Gravity
    // stretches the painted streaks as the sheet descends and fans out.
    const sheet = new T.PlaneGeometry(1,1,50,22);
    const {position, uv} = sheet.attributes;
    const colors = [];
    const fallA = new T.Color('#65bcca'), fallB = new T.Color('#eeffeb'), fallTmp = new T.Color();
    for (let i = 0; i < position.count; i++) {
      const u = uv.getX(i) * 2 - 1, t = 1 - uv.getY(i);
      const lip = 3.42 - 1.14 * Math.abs(u) + .09 * Math.sin(u*12);
      const vein = .5 + .32 * Math.cos(19*u) + .18 * Math.sin(44*u);
      position.setXYZ(i, u * (1.92 + t * .49), lip + (water - lip) * t*t,
        12.1 + 4.72 * t + .35 * vein);
      fallTmp.copy(fallA).lerp(fallB, .72 * vein + .26 * t*t);
      colors.push(fallTmp.r,fallTmp.g,fallTmp.b);
    }
    sheet.setAttribute('color', new T.Float32BufferAttribute(colors,3));
    const [canvas, ink] = Play.kit.canvasOf(256,512);
    ink.fillStyle = '#fff';
    ink.fillRect(0,0,256,512);
    for (let i = 0; i < 150; i++) {
      const x = random() * 256, y = random() * 512;
      ink.fillStyle = i%3 ? '#5cacd857' : '#329da757';
      const w = 1 + random()*6, h = 15 + random()*135;
      for (const top of [y,y-512]) ink.fillRect(x,top,w,h);
    }
    const map = Kit.pixelTexture(canvas);
    map.wrapT = T.RepeatWrapping;
    const falls = add(scene, sheet, new T.MeshBasicMaterial({map,vertexColors:true,side:T.DoubleSide}), -38);
    falls.name = 'Mill falls';
    falls.castShadow = false;
    const spray = new T.InstancedMesh(new T.IcosahedronGeometry(.05), Kit.glow('#e3fff5'), 48);
    const drop = new T.Object3D();
    falls.add(spray);
    Kit.anim(t => {
      map.offset.y = t * .97;
      for (let i = 0; i < spray.count; i++) {
        const age = (i * .617 + t * (1.3 + (i%7) * .12)) % 1;
        const arc = 4 * age * (1 - age);
        drop.position.set(Math.sin(i*2.42) * (2.18 + age*.49),
          water + .15 + arc * (.43 + (i%5)*.13), 17 + age * (1.1 + .74 * Math.cos(i)));
        drop.scale.set(arc,1.47 * arc,arc);
        drop.updateMatrix();
        spray.setMatrixAt(i,drop.matrix);
      }
      spray.instanceMatrix.needsUpdate = true;
    });
  }
  // Carry the sky down into the water. Shape each wake in the bird's own
  // frame so that it turns with the duck even during a scattering bark.
  function pond(group, radius, ducks) {
    const time = {value:0};
    const swimmers = ducks.map(() => new T.Vector4());
    const surface = new T.MeshLambertMaterial({emissive:'#092023'});
    surface.customProgramCacheKey = () => 'mill-pond';
    surface.onBeforeCompile = shader => {
      shader.uniforms.lakeTime = time;
      shader.uniforms.ducks = {value:swimmers};
      shader.uniforms.valley = {value:Kit.paintedTexture('valley')};
      shader.uniforms.radius = {value:radius};
      shader.vertexShader = 'varying vec2 pond; varying vec3 eye;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>', `
          #include <begin_vertex>
          pond = vec2(position.x,-position.y);
          eye = cameraPosition - (modelMatrix * vec4(position,1.)).xyz;
        `);
      shader.fragmentShader = `
        varying vec2 pond;
        varying vec3 eye;
        uniform vec4 ducks[3];
        uniform float lakeTime, radius;
        uniform sampler2D valley;
      ` + shader.fragmentShader.replace('#include <color_fragment>', `
        vec3 ray = normalize(eye);
        float t = lakeTime, x = pond.x, z = pond.y;
        float wave = sin(z*19. + t*2. + 2.3*sin(x*4. - t)) + .52*sin(x*13. - z*26. + t + sin(z*9.));
        float bank = smoothstep(.58,1.,(length(pond) + wave*.04) / radius);
        vec3 water = mix(vec3(.18,.53,.52),vec3(.49,.71,.43),bank);
        float horizon = atan(-ray.z,ray.x) * .63662 + .57;
        vec3 sky = texture2D(valley,vec2(horizon + .014*wave,clamp(.065 + ray.y*1.35 + .09*wave,.01,.99))).rgb;
        water = mix(water, sky, .085 + .22*pow(max(0.,1.-abs(ray.y)),2.));
        water += .023*wave + vec3(.44,.42,.32)*smoothstep(1.46,1.52,wave);
        for (int i=0; i<3; ++i) {
          vec2 p = pond - ducks[i].xy;
          vec2 dir = ducks[i].zw;
          vec2 local = vec2(dot(p,vec2(dir.y,-dir.x)),dot(p,dir)) / (i==0 ? 1. : .6);
          float r = length(local * vec2(1.,.62));
          water *= .58 + .42*smoothstep(.10,.4,r);
          float trailing = 1.-smoothstep(-.21,.34,local.y);
          float ring = sin(25.*(r + local.y*.24) - 5.*t + .45*wave);
          water += vec3(.48,.43,.33) * smoothstep(.84,.99,ring) * (.24 + trailing)
            * smoothstep(.16,.24,r) * (1.-smoothstep(.28,1.,r));
        }
        diffuseColor.rgb = water;
      `);
    };
    const water = new T.Mesh(new T.CircleGeometry(radius,72),surface);
    water.name = 'Duck pond';
    water.position.y = .05;
    water.rotation.x = -Math.PI / 2;
    water.receiveShadow = true;
    group.add(water);
    return t => {
      time.value = t;
      ducks.forEach(({position,rotation},i) => {
        swimmers[i].set(position.x,position.z,Math.sin(rotation.y),Math.cos(rotation.y));
      });
    };
  }
  return {shore, onBridge, deck, build, pond};
})();
