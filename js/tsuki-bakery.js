// Morning bread stall at the bend into Main Street. Local +z faces the path.
window.TsukiBakery = (scene, height, x, z, yaw) => {
  'use strict';
  const {T, G, B, S, C, R, solids, batchScenery, cutaway, toon} = window.Kit;
  const stall = G(scene, x, height(x, z) + .2, z, yaw);
  stall.name = 'Morning bakery';
  window.Kit.showNearby(stall, 50);
  const sides = [-1, 1];
  const oak = '#89442b', honey = '#de903e', green = '#236058', gold = '#ffcb65';
  const cream = '#fff6da', fur = '#ae5b32', ink = '#2f2026', scarf = '#c33729';
  for (const dx of [-.83, 0, .83]) {
    solids.push({x: x + dx * Math.cos(yaw), z: z - dx * Math.sin(yaw), r: .86, tall: true});
  }
  // A deep stone footing meets the sloping pavement on the downhill side.
  B(stall, '#ac8967', 2.66, 1.03, 1.53, 0, -.31, 0);
  B(stall, '#eed5a4', 2.77, .13, 1.63, 0, .2, 0);
  B(stall, green, 2.59, .78, 1.52, 0, .6, 0);
  for (let i = -6; i <= 6; i++) B(stall, '#37786a', .18, .61, .05, i * .19, .6, .76);
  B(stall, oak, 2.85, .11, .67, 0, .99, .5);
  B(stall, honey, 2.81, .035, .68, 0, 1.055, .5);
  for (const s of sides) {
    B(stall, oak, .14, .77, 1.6, s * 1.24, .6, 0);
    B(stall, oak, 2.6, .065, .055, 0, .6 + s * .27, .8);
    for (const dx of [.64, .98]) {
      S(stall, gold, .055, s * dx, .6, .8);
      for (const d of sides)
        S(stall, gold, .05, s * dx - .1, .6 + d * .08, .8, 1.6, .7, 1).rotation.z = -d * .55;
    }
  }
  // A brass pretzel on the counter and a striped runner.
  B(stall, cream, 1.09, .02, .67, 0, 1.08, .51);
  for (const s of sides) {
    B(stall, scarf, .045, .015, .67, s * .43, 1.095, .51);
    R(stall, gold, .144, .043, s * .115, .62, .85);
    B(stall, gold, .49, .085, .09, 0, .57, .89).rotation.z = s * .49;
  }

  // The baker is a smaller cousin of the carved bear on Workshop Row.
  const baker = G(stall, 0, 0, -.4);
  baker.name = 'Baker';
  C(baker, cream, .35, .46, .73, 0, 1.19, 0, 16);
  C(baker, scarf, .33, .4, .15, 0, 1.5, 0, 16);
  const head = G(baker, 0, 1.85, 0);
  S(head, fur, .4, 0, 0, 0, 1.12, .92, .96);
  for (const s of sides) {
    S(head, fur, .156, s * .39, .19, 0);
    S(head, '#ff9775', .093, s * .398, .19, .094, 1, 1, .55);
    S(head, ink, .055, s * .17, .012, .355, .92, 1.3, .72);
    S(head, cream, .018, s * .17 - .01, .037, .39);
    S(head, '#f27951', .066, s * .277, -.07, .283, 1, .56, .47);
  }
  S(head, '#ffce8b', .154, 0, -.105, .364, 1.1, .8, .6);
  S(head, ink, .065, 0, -.05, .455, 1.24, .8, .72);
  C(head, cream, .31, .31, .15, 0, .33, 0, 16);
  for (let i = -1; i <= 1; i++) S(head, cream, .21, i * .21, .5 - .065 * i * i, 0, 1, 1, 1.4);

  const tray = G(stall);
  tray.name = 'Fresh bread';
  B(tray, oak, 1.4, .08, .55, 0, 0, 0);
  B(tray, gold, 1.34, .03, .55, 0, .044, 0);
  for (let i = -1; i <= 1; i++) {
    S(tray, '#ac4c1c', .213, i * .419, .155, 0, 1, .77, 1.12);
    S(tray, honey, .205, i * .419, .2, 0, 1, .77, 1.13);
    for (const s of sides)
      S(tray, '#ffdb94', .041, i * .419 + s * .054, .338, 0, .8, .54, 3.44).rotation.y = -.33;
  }
  // The separately posed paws must fade with the batched body as Tsuki walks past.
  const paws = [], linen = cutaway(toon(cream)), brown = cutaway(toon(fur));
  for (const s of sides) {
    const sleeve = S(stall, linen, .15, 0, 0, 0);
    const paw = S(stall, brown, .136, 0, 0, 0, 1, .93, 1.09);
    sleeve.name = 'Sleeve';
    paw.name = 'Paw';
    paws.push({s, sleeve, paw});
  }
  batchScenery(stall);
  const phase = T.MathUtils.smoothstep;
  const shoulder = new T.Vector3(), reachVector = new T.Vector3(), forward = new T.Vector3(0, 0, 1);
  let last;
  return elapsed => {
    elapsed = Math.min(elapsed, 4.35);
    if (elapsed === last) return;
    last = elapsed;
    const rise = phase(elapsed, 2.29, 2.95);
    const reach = phase(elapsed, 2.87, 3.6);
    const release = phase(elapsed, 3.93, 4.35);
    baker.visible = tray.visible = rise > 0;
    baker.position.y = -1.61 * (1 - rise);
    head.rotation.x = .16 * (rise - release) - .12 * release;
    tray.position.set(0, baker.position.y + 1.26 - .12 * reach, -.11 + .62 * reach);
    // Keep both paws on the tray until it rests on the counter.
    for (const {s, sleeve, paw} of paws) {
      sleeve.visible = paw.visible = baker.visible;
      shoulder.set(s * .34, baker.position.y + 1.35, -.39);
      paw.position.set(s * (.76 - .14 * release), tray.position.y + .04, tray.position.z - .52 * release);
      reachVector.subVectors(paw.position, shoulder);
      sleeve.position.lerpVectors(shoulder, paw.position, .5);
      sleeve.scale.z = reachVector.length() / .3;
      sleeve.quaternion.setFromUnitVectors(forward, reachVector.normalize());
    }
  };
};
