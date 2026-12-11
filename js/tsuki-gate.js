// The entrance, in the local frame of the road. Keep the cut stone, roses and
// individual shingles from the model library, lifting the ridge over the moon.
window.buildGate = function buildGate(arch) {
  'use strict';
  const {T, add, mat, pixelTexture, batchScenery, anim, R} = window.Kit;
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
  const sign = new T.MeshBasicMaterial({map: pixelTexture(panel)});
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
  const lit = new T.SpriteMaterial({map: pixelTexture(halo), blending: T.AdditiveBlending, depthWrite: false});
  function lantern(x, y, z, size) {
    window.TownModels.place(arch, 'StreetLantern', x, y - .86 * size, z, .2).scale.setScalar(size);
    R(arch, '#663820', .08, .02, x, y, z);
    const spark = new T.Sprite(lit);
    spark.position.set(x, y - .51 * size, z + .226 * size);
    spark.scale.setScalar(1.08 * size);
    arch.add(spark);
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
};
