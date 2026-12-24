// The town as a pop-up book. The streets lie folded flat until Tsuki's first bark. Then the
// ripple of that bark runs down the hill, and each shop, tree and lamp springs up as it passes.
window.TsukiPopUp = (streets, {yards, stay, height, from, onSpring}) => {
  const RISE = .95;  // seconds for one piece to spring up and settle
  const LIT = .42;   // when its bulbs, halos and planting join it
  const pieces = [];

  function fold(node, x, z, ground, at, yard = false) {
    // Kit.batchScene packs a still prop once, so it can't be scaled, and a halo sets its own size.
    // They appear in one go, and so does the empty group that holds a yard.
    const late = node.isSprite || (node.isInstancedMesh && node.userData.still);
    pieces.push({node, x, z, ground, yard, springs: !late && !yard, at: late ? at + LIT : at, up: true, scale: node.scale.clone()});
    if (!late && !yard) for (const child of node.children) foldLate(child, x, z, at);
  }
  function foldLate(node, x, z, at) {
    if (node.isSprite || (node.isInstancedMesh && node.userData.still)) fold(node, x, z, 0, at);
    else for (const child of node.children) foldLate(child, x, z, at);
  }
  for (const node of streets.children) {
    if (stay.includes(node)) continue;
    const {x, z} = node.position, yard = yards.includes(node);
    const at = window.TsukiGarden.rippleTime(Math.hypot(x - from.x, z - from.z));
    fold(node, x, z, height(x, z), at, yard);
    // Within a yard the paving unrolls first, the walls follow, and the roof lands last.
    if (yard) node.children.forEach((child, i) => fold(child, x, z, 0, at + .035 * i + .07 * Math.max(0, child.position.y)));
  }
  const last = Math.max(...pieces.map(piece => piece.at)) + RISE;

  let clock = Infinity; // -1 while folded, Infinity once the whole town is up

  function settle({node, springs, scale, y, turn}) {
    if (!springs) return;
    node.scale.copy(scale);
    node.position.y = y;
    node.rotation.y = turn;
  }
  // Squash, stretch and wobble about the ground, like card springing out of a page.
  function pose({node, ground, scale, y, turn}, t) {
    const tall = 1 - Math.exp(-6.4 * t) * Math.cos(12.4 * t);
    const wide = Math.min(1, t / .1) * (1 + .3 * (1 - tall));
    node.scale.set(scale.x * wide, scale.y * Math.max(.001, tall), scale.z * wide);
    node.position.y = ground + (y - ground) * tall;
    node.rotation.y = turn + .5 * Math.exp(-7 * t);
  }
  // Everything in its place at once. Unless the town is finished, the next update() folds it away again.
  function spread() {
    if (clock === Infinity) return;
    for (const piece of pieces) {
      if (piece.up) continue;
      piece.node.visible = piece.shown;
      settle(piece);
    }
  }
  return {
    spread,
    fold() {
      spread();
      clock = -1;
      // Playing with an exhibit can move or hide its parts, so each one comes back as it is now.
      for (const piece of pieces) {
        const {node} = piece;
        Object.assign(piece, {shown: node.visible, y: node.position.y, turn: node.rotation.y, up: false, sprung: false});
        piece.scale.copy(node.scale);
      }
    },
    rise() { if (clock === -1) clock = 0; },
    finish() {
      spread();
      clock = Infinity;
    },
    get folded() { return clock === -1; },
    get share() { return Math.min(1, Math.max(0, clock / last)); }, // how much of the town is up
    update(dt) {
      if (clock === Infinity) return;
      if (clock !== -1) clock += dt;
      for (const piece of pieces) {
        if (piece.up) continue;
        const t = clock - piece.at;
        // Distance culling also sets these flags, so keep hiding a piece until its turn.
        if (t < 0) { piece.node.visible = false; continue; }
        if (!piece.sprung) {
          piece.sprung = true;
          piece.node.visible = piece.shown;
          onSpring?.(piece);
        }
        piece.up = !piece.springs || t >= RISE;
        if (piece.up) settle(piece);
        else pose(piece, t);
      }
      if (clock >= last) clock = Infinity;
    },
  };
};
