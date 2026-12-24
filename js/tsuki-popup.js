// The town as a pop-up book. The streets lie folded flat until Tsuki's first bark. Then the
// ripple of that bark runs down the hill, and each shop, tree and lamp springs up as it passes.
window.TsukiPopUp = (streets, {yards, stay, height, from, onSpring}) => {
  const T = window.THREE;
  const RISE = .95;  // seconds for one piece to spring up and settle
  const LIT = .42;   // when its bulbs, halos and planting join it
  const pieces = [];

  // Kit.batchScene packs a still prop once, so it can't be scaled. A halo sets its own size.
  const joinsLate = node => node.isSprite || (node.isInstancedMesh && node.userData.still);
  function lateParts(node, found = []) {
    for (const child of node.children) {
      if (joinsLate(child)) found.push(child);
      else lateParts(child, found);
    }
    return found;
  }
  function fold(node, x, z, ground, at) {
    const late = joinsLate(node);
    pieces.push({node, x, z, ground, late, at: late ? at + LIT : at, parts: late ? [] : lateParts(node),
      scale: node.scale.clone(), y: node.position.y, turn: node.rotation.y, up: true});
  }
  const delay = (x, z) => window.TsukiGarden.rippleTime(Math.hypot(x - from.x, z - from.z));
  for (const node of streets.children) {
    if (stay.includes(node)) continue;
    const {x, z} = node.position, yard = yards.includes(node), at = delay(x, z);
    fold(node, x, z, height(x, z), at);
    if (!yard) continue;
    // Within a yard the paving unrolls first, the walls follow, and the roof lands last.
    pieces.at(-1).yard = true;
    pieces.at(-1).parts = [];
    node.children.forEach((child, i) => fold(child, x, z, 0, at + .035 * i + .07 * Math.max(0, child.position.y)));
  }
  const last = Math.max(...pieces.map(piece => piece.at)) + RISE;

  let clock = Infinity; // negative while folded, Infinity once the whole town is up

  function settle(piece) {
    const {node, scale, y, turn, late} = piece;
    node.visible = true;
    for (const part of piece.parts) part.visible = true;
    if (late || piece.yard) return;
    node.scale.copy(scale);
    node.position.y = y;
    node.rotation.y = turn;
  }
  // Squash, stretch and wobble about the ground, like card springing out of a page.
  function pose(piece, t) {
    const {node, scale, ground, y, turn} = piece;
    const tall = 1 - Math.exp(-6.4 * t) * Math.cos(12.4 * t);
    const wide = Math.min(1, t / .1) * (1 + .3 * (1 - tall));
    node.scale.set(scale.x * wide, scale.y * Math.max(.001, tall), scale.z * wide);
    node.position.y = ground + (y - ground) * tall;
    node.rotation.y = turn + .5 * Math.exp(-7 * t);
    for (const part of piece.parts) part.visible = t >= LIT;
  }
  return {
    // Everything in its place for one picture. The next update() folds the rest away again.
    spread() { pieces.forEach(settle); },
    fold() {
      clock = -1;
      for (const piece of pieces) piece.up = piece.sprung = false;
    },
    rise() { if (clock === -1) clock = 0; },
    finish() {
      if (clock === Infinity) return;
      clock = Infinity;
      pieces.forEach(settle);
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
        if (!piece.sprung) { piece.sprung = true; piece.node.visible = true; onSpring?.(piece); }
        piece.up = piece.late || piece.yard || t >= RISE;
        if (piece.up) settle(piece);
        else pose(piece, t);
      }
      if (clock >= last) clock = Infinity;
    },
  };
};
