// The basket floor is the passenger's origin. Its bow points along local +Z.
window.buildBalloon = function buildBalloon(scene, reducedMotion) {
  'use strict';
  const {T, G, B, C, R, N, S, mat, prism, add, anim, batchScenery, pixelTexture} = window.Kit;
  const {canvasOf} = window.Play.kit;
  const balloon = G(scene);
  balloon.name = 'Moon balloon';
  const tau = Math.PI * 2, brass = '#f9b64e', leather = '#70402b', jade = '#165350';
  const polar = (a, r, y) => new T.Vector3(r * Math.sin(a), y, r * Math.cos(a));

  // One quarter of the envelope, in centimetres at its widest point. Each
  // panel has its own rolled seam. Repeat the moon on all four bearings.
  const [silk, ink] = canvasOf(660, 960);
  for (let i = 0; i < 4; i++) {
    const x = i * 165;
    const shade = ink.createLinearGradient(x, 0, x + 165, 0);
    const colors = i % 2 ? ['#ad2331', '#ff5948', '#f33d32', '#bc1932'] :
      ['#cc895e', '#ffecae', '#fff6d9', '#e2a363'];
    [0, .21, .72, 1].forEach((u, j) => shade.addColorStop(u, colors[j]));
    ink.fillStyle = shade;
    ink.fillRect(x, 0, 165, 960);
    ink.fillStyle = '#ffbf4e';
    ink.fillRect(x, 0, 3, 960);
    ink.fillStyle = '#60233577';
    for (let y = 0; y < 950; y += 9) ink.fillRect(x + 5, y, 1.5, 6);
  }
  for (const end of [0, 1]) {
    ink.save();
    if (end) { ink.translate(0, 960); ink.scale(1, -1); }
    for (const [y, color] of [[125, leather], [121, '#ffcd5a'], [107, jade], [92, brass], [88, jade]]) {
      ink.fillStyle = color;
      ink.beginPath();
      ink.moveTo(0, 0);
      for (let x = 0; x < 660; x += 165) {
        ink.lineTo(x, y);
        ink.quadraticCurveTo(x + 82.5, y + 84, x + 165, y);
      }
      ink.lineTo(660, 0);
      ink.fill();
    }
    ink.restore();
  }
  function star(x, y, radius) {
    ink.fillStyle = '#ffe690';
    ink.beginPath();
    for (let i = 0; i < 8; i++) {
      const r = i % 2 ? radius * .31 : radius;
      ink.lineTo(x + Math.sin(i * tau / 8) * r, y + Math.cos(i * tau / 8) * r);
    }
    ink.fill();
  }
  ink.translate(330, 395);
  for (const [r, color] of [[171, leather], [167, '#ffe088'], [150, jade], [139, brass], [136, '#164043']]) {
    ink.fillStyle = color;
    ink.beginPath();
    ink.arc(0, 0, r, 0, tau);
    ink.fill();
  }
  ink.fillStyle = '#ffc74c';
  ink.beginPath();
  ink.arc(-8, -5, 98, .59, tau - .59);
  ink.bezierCurveTo(-43, -93, -49, 55, 88, 32);
  ink.fill();
  star(49, -16, 40);
  star(82, -65, 15);
  star(16, -39, 9);
  for (const side of [-1, 1]) {
    star(side * 247, 0, 48);
    star(side * 117, 221, 35);
    star(side * 234, 265, 18);
  }
  const cloth = pixelTexture(silk);
  cloth.wrapS = T.RepeatWrapping;
  const profile = new T.Path();
  profile.moveTo(.84, 3.2);
  profile.bezierCurveTo(1.5, 4.75, 4.19, 6.2, 4.19, 8.75);
  profile.bezierCurveTo(4.19, 11.1, 2.6, 12.7, 0, 12.7);
  const vertices = [], uv = [], indices = [];
  const segments = 96;
  for (const {x: radius, y} of profile.getPoints(16)) {
    for (let i = 0; i <= segments; i++) {
      const v = vertices.length / 3;
      const r = radius * (.973 + .027 * Math.sin(Math.PI * (i % 6) / 6));
      vertices.push(...polar(tau * i / segments, r, y).toArray());
      uv.push(.5 + 4 * i / segments, (y - 3.2) / 9.5);
      if (v > segments && i) {
        const b = v - segments - 1;
        indices.push(b - 1, b, v, b - 1, v, v - 1);
      }
    }
  }
  const envelope = new T.BufferGeometry();
  envelope.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
  envelope.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  envelope.setIndex(indices);
  envelope.computeVertexNormals();
  // Some daylight passes through even on the shaded side of the silk.
  add(balloon, envelope, new T.MeshLambertMaterial({
    map: cloth, emissiveMap: cloth, emissive: '#555047', side: T.DoubleSide,
  }));

  // Wicker weave wrapping the round basket, with leather cuffs and brass studs.
  const [cane, dye] = canvasOf(256, 128);
  for (let j = 0; j < 8; j++) {
    for (let i = -1; i < 4; i++) {
      const x = 64 * i + (j % 2) * 32;
      const wicker = dye.createLinearGradient(x, 0, x + 64, 0);
      wicker.addColorStop(0, '#88502f');
      wicker.addColorStop(.4, '#efaf60');
      wicker.addColorStop(1, '#8e4f26');
      dye.fillStyle = wicker;
      dye.fillRect(x, j * 16, 64, 16);
      dye.fillStyle = '#6b3422';
      dye.fillRect(x, j * 16, 64, 3);
      dye.fillStyle = '#ffdd9466';
      dye.fillRect(x, j * 16 + 3, 64, 2);
    }
  }
  const weave = pixelTexture(cane);
  weave.wrapS = T.RepeatWrapping;
  weave.repeat.x = 8;
  add(balloon, new T.CylinderGeometry(1.43, 1.27, .62, 48, 1, true),
    new T.MeshLambertMaterial({map: weave, side: T.DoubleSide}), 0, .2);
  C(balloon, leather, 1.31, 1.26, .14, 0, -.09, 0, 48);
  for (let i = -5; i <= 5; i++) {
    const x = .226 * i;
    B(balloon, i % 2 ? '#a9663f' : '#9f613d', .219, .023,
      2 * Math.sqrt(1.29 ** 2 - (Math.abs(x) + .11) ** 2), x, -.0115, 0);
  }
  for (const [radius, width, y, color] of [
    [1.28, .06, -.1, jade], [1.30, .03, -.05, brass], [1.42, .08, .5, leather],
    [1.42, .03, .43, brass], [1.43, .046, .55, jade], [.84, .055, 3.2, brass],
  ]) R(balloon, color, radius, width, 0, y, 0).rotation.x = Math.PI / 2;

  function cord(a, b, radius, color) {
    const mesh = C(balloon, color, radius, radius, a.distanceTo(b), 0, 0, 0, 6);
    mesh.position.lerpVectors(a, b, .5);
    mesh.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  }
  const flag = prism(.366, .396, .014);
  const bead = new T.IcosahedronGeometry(.047, 1);
  for (let i = 0; i < 8; i++) {
    const a = tau * (i + .5) / 8;
    cord(polar(a, 1.29, -.09), polar(a, 1.438, .52), .055, leather);
    for (const y of [.04, .39]) add(balloon, bead, mat(brass), ...polar(a, 1.36 + y * .25, y).toArray());
    // Pair the lines on the port and starboard cleats, leaving the view
    // through both the bow and stern clear at Tsuki's eye level.
    const cleat = [1, 1, 2, 2, 5, 5, 6, 6][i];
    const pin = polar(tau * (cleat + .5) / 8, 1.42, .65);
    const eye = polar(a, 1.13, 2.52);
    if (cleat === i) R(balloon, brass, .11, .03, ...pin.toArray()).rotation.y = a;
    cord(pin, eye, .022, '#93603c');
    cord(eye, polar(a, 2.27, 5.02), .028, leather);
    cord(eye, polar(a, .24, 2.52), .027, '#514033');
    add(balloon, bead, mat(brass), ...eye.toArray()).scale.setScalar(1.55);
    // Bunting hangs outboard of the burner, draped between the load tapes.
    for (let j = 0; j < 3; j++) {
      const at = k => polar(a + tau * k / 24, 1.936, k === 0 || k === 3 ? 4.29 : 4.1);
      const from = at(j), to = at(j + 1);
      cord(from, to, .017, leather);
      const pennant = add(balloon, flag, mat(['#ed433a', '#ffbf3b', '#ffedbf'][(j + i) % 3]));
      pennant.position.lerpVectors(from, to, .5);
      pennant.rotation.set(.18, a + tau * (j + .5) / 24,
        Math.PI + Math.atan2(to.y - from.y, .506), 'YXZ');
    }
    if (i % 2) continue;
    const anchor = polar(a, 1.51, .42);
    S(balloon, '#edb56c', .166, anchor.x, .155, anchor.z, 1, 1.38, 1);
    C(balloon, '#dea14c', .11, .055, .1, anchor.x, .41, anchor.z);
    C(balloon, leather, .085, .085, .05, anchor.x, .369, anchor.z);
  }
  C(balloon, jade, .37, .31, .26, 0, 2.48, 0, 16);
  for (const y of [2.38, 2.6]) C(balloon, brass, .38, .38, .05, 0, y, 0, 16);
  const flame = G(balloon, 0, 2.62, 0);
  const plume = new T.ConeGeometry(.223, .85, 12, 6).translate(0, .425, 0);
  const heat = [], vertex = plume.attributes.position;
  for (let i = 0; i < vertex.count; i++) {
    const y = vertex.getY(i);
    vertex.setX(i, vertex.getX(i) + .225 * y * y);
    heat.push(1, .97 - y * .71, .52 - y * .57);
  }
  plume.setAttribute('color', new T.Float32BufferAttribute(heat, 3));
  add(flame, plume, new T.MeshBasicMaterial({vertexColors: true})).castShadow = false;

  // The pilot wears her goggles up on her forehead so she can keep an eye on
  // her passenger. Everything above the scarf turns as a unit.
  const russet = '#e07133', cream = '#ffebbd', black = '#30212a';
  S(balloon, russet, .34, .96, .55, .1, .9, 1.4, .91);
  S(balloon, cream, .24, .96, .52, .25, .77, 1.3, .85);
  R(balloon, '#e83d37', .28, .09, .96, .8, .1).rotation.x = Math.PI / 2;
  // Paws on the helm, brush curled behind the basket seat.
  R(balloon, leather, .17, .032, .88, .596, .64).rotation.x = -.44;
  C(balloon, brass, .044, .072, .53, .88, .272, .69);
  for (const s of [-1, 1]) {
    S(balloon, russet, .11, .924 + s * .192, .59, .405, .86, .97, 2.27).rotation.y = -.16;
    S(balloon, '#603227', .107, .89 + s * .176, .597, .591, .93, .93, 1.28);
    S(balloon, black, .133, .96 + s * .16, .104, .171, .94, 1, 1.36);
  }
  S(balloon, russet, .195, .866, .39, -.374, 1, 1, 2).rotation.x = .37;
  S(balloon, cream, .161, .772, .527, -.65, 1, 1.04, 1.6).rotation.set(.62, .31, 0);
  const pilot = G(balloon, .96, 1.09, .1, -.45);
  pilot.name = 'Fox pilot';
  S(pilot, russet, .421, 0, 0, 0, 1.04, .92, .95);
  S(pilot, leather, .44, 0, .13, -.063, 1.04, .87, .92);
  const strap = new T.TorusGeometry(.42, .031, 6, 24, tau * .78);
  strap.rotateZ(-tau * .14).rotateX(-Math.PI / 2);
  add(pilot, strap, mat('#482937'), 0, .233, -.061);
  B(pilot, brass, .16, .04, .046, 0, .266, .329);
  const eyes = G(pilot, 0, .006, .345);
  for (const s of [-1, 1]) {
    N(pilot, russet, .187, .48, s * .32, .39, -.056, 7).rotation.z = -.36 * s;
    N(pilot, '#84362e', .12, .33, s * .33, .414, .027, 7).rotation.z = -.36 * s;
    S(pilot, cream, .183, s * .197, -.117, .199, 1.32, .86, .9);
    S(eyes, black, .058, s * .18, 0, .019, .9, 1.22, .72);
    S(eyes, '#fffbe8', .017, s * .18 + .014, .023, .053);
    const x = s * .169;
    R(pilot, brass, .133, .032, x, .271, .296).rotation.x = -.46;
    S(pilot, '#1d606c', .129, x, .271, .296, 1, 1, .3).rotation.x = -.46;
    S(pilot, '#9fe8e0', .036, x - .047, .304, .323, 1.1, .62, .5);
  }
  S(pilot, cream, .151, 0, -.109, .362, 1.19, .84, 1.17);
  S(pilot, black, .079, 0, -.062, .499, 1.15, .81, .78);
  batchScenery(balloon);
  if (!reducedMotion) anim(t => {
    if (!balloon.visible) return;
    pilot.rotation.y = -.5 + .66 * Math.sin(t * 1.16);
    pilot.rotation.z = Math.sin(t * 1.82) * .115;
    eyes.scale.y = Math.min(1, .045 + Math.abs(Math.sin(t * .89)) * 15);
    flame.scale.y = 1 + .084 * Math.sin(t * 15);
  });
  return balloon;
};
