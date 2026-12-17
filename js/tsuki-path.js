// Routes for tapping the scenery and focusing a distant landmark. Keyboard
// steering stays continuous. Build the walkable grid once, after scenery settles.
window.TsukiPaths = function (bounds, edge, solids, surface) {
  const cell = surface ? 1.0 : 1.25, margin = 0.65;
  // Match the player's 0.4 collision radius on the first/last step. The
  // coarser routing grid gets extra clearance for corners between waypoints.
  const footRadius = 0.4 - 1e-7;
  const left = bounds.x - bounds.rx, top = bounds.z - bounds.rz;
  const cols = Math.ceil(2 * bounds.rx / cell) + 1, rows = Math.ceil(2 * bounds.rz / cell) + 1;
  const open = new Uint8Array(rows * cols);
  const cellY = surface ? new Float32Array(rows * cols) : null;
  const at = (i) => ({x: left + i % cols * cell, z: top + Math.floor(i / cols) * cell});
  for (let row = 0; row < rows; row++) {
    const z = top + row * cell;
    const rowOff = row * cols;
    for (let col = 0; col < cols; col++) {
      const x = left + col * cell;
      if (edge(x, z) < .994) {
        const idx = rowOff + col;
        open[idx] = 1;
        if (cellY) cellY[idx] = surface.height(x, z);
      }
    }
  }
  for (const obstacle of solids) {
    // Keep the whole cell clear. This also makes a diagonal between adjacent
    // open centers safe when it cuts close to a tiny prop between samples.
    const r = obstacle.r + 0.41 + cell / Math.SQRT2;
    for (let row = Math.max(0, Math.ceil((obstacle.z - r - top) / cell)); row <= Math.min(rows - 1, Math.floor((obstacle.z + r - top) / cell)); row++) {
      for (let col = Math.max(0, Math.ceil((obstacle.x - r - left) / cell)); col <= Math.min(cols - 1, Math.floor((obstacle.x + r - left) / cell)); col++) {
        if ((left + col * cell - obstacle.x) ** 2 + (top + row * cell - obstacle.z) ** 2 <= r * r) open[row * cols + col] = 0;
      }
    }
  }
  function stepAllowed(i, j) {
    if (!cellY) return true;
    const dy = cellY[j] - cellY[i];
    return dy <= surface.maxClimb && -dy <= surface.maxDrop;
  }
  function clearSolids(a, b, radius = margin) {
    if (edge(b.x, b.z) > 1) return false;
    const dx = b.x - a.x, dz = b.z - a.z, length2 = dx * dx + dz * dz;
    for (const s of solids) {
      const t = length2 ? Math.max(0, Math.min(1, ((s.x - a.x) * dx + (s.z - a.z) * dz) / length2)) : 0;
      if ((a.x + t * dx - s.x) ** 2 + (a.z + t * dz - s.z) ** 2 < (s.r + radius) ** 2) return false;
    }
    return true;
  }
  function clear(a, b, radius = margin) {
    if (!clearSolids(a, b, radius)) return false;
    if (surface) {
      const dist = Math.hypot(b.x - a.x, b.z - a.z);
      if (dist > 0.05) {
        const samples = Math.max(1, Math.ceil(dist / 0.55));
        let prevY = surface.height(a.x, a.z);
        for (let s = 1; s <= samples; s++) {
          const u = s / samples;
          const y = surface.height(a.x + (b.x - a.x) * u, a.z + (b.z - a.z) * u);
          const dy = y - prevY;
          if (dy > surface.maxClimb || -dy > surface.maxDrop) return false;
          prevY = y;
        }
      }
    }
    return true;
  }
  function closest(point, accessibleFrom, reverse = false) {
    const col = Math.round((point.x - left) / cell), row = Math.round((point.z - top) / cell);
    for (let ring = 0; ring < Math.max(rows, cols); ring++) {
      let best = -1, dist = Infinity;
      for (let y = Math.max(0, row - ring); y <= Math.min(rows - 1, row + ring); y++) {
        for (let x = Math.max(0, col - ring); x <= Math.min(cols - 1, col + ring); x++) {
          if (Math.max(Math.abs(x - col), Math.abs(y - row)) !== ring) continue;
          const i = y * cols + x;
          if (!open[i]) continue;
          const p = at(i), d = (p.x - point.x) ** 2 + (p.z - point.z) ** 2;
          const ok = !accessibleFrom || (reverse ? clear(p, accessibleFrom, footRadius) : clear(accessibleFrom, p, footRadius));
          if (d < dist && ok) {
            dist = d; best = i;
          }
        }
      }
      if (best >= 0) return best;
    }
    return -1;
  }
  const directions = [[0, -1], [1, 0], [0, 1], [-1, 0], [1, -1], [1, 1], [-1, 1], [-1, -1]];
  function route(start, end) {
    if (clear(start, end, footRadius)) return [end];
    const first = closest(start, start, false);
    const last = closest(end, clearSolids(end, end, footRadius) ? end : null, true);
    if (first < 0 || last < 0) return [];
    const prev = new Int32Array(open.length).fill(-1);
    const queue = new Int32Array(open.length);
    queue[0] = first; prev[first] = first;
    for (let read = 0, count = 1; read < count && prev[last] < 0; read++) {
      const i = queue[read];
      for (const [dx, dz] of directions) {
        const j = i + dx + dz * cols;
        if (!open[j] || prev[j] !== -1 || !stepAllowed(i, j)) continue;
        if (dx && dz) {
          const n1 = i + dx, n2 = i + dz * cols;
          if (!open[n1] || !open[n2] || !stepAllowed(i, n1) || !stepAllowed(n1, j) || !stepAllowed(i, n2) || !stepAllowed(n2, j)) continue;
        }
        prev[j] = i;
        queue[count++] = j;
      }
    }
    if (prev[last] < 0) return [];
    const steps = [at(last)];
    for (let i = last; i !== first; i = prev[i]) steps.push(at(prev[i]));
    steps.reverse();
    if (clear(steps[steps.length - 1], end, footRadius)) steps.push(end);
    const path = [];
    let from = start;
    for (let i = 0; i < steps.length;) {
      let endIndex = i;
      while (endIndex + 1 < steps.length && clear(from, steps[endIndex + 1])) endIndex++;
      from = steps[endIndex];
      path.push(from);
      i = endIndex + 1;
    }
    return path;
  }
  // Pointing at water or a solid still offers the nearby clear cell used by the route.
  route.destinationFor = point => {
    if (edge(point.x, point.z) >= 1) return null;
    if (clearSolids(point, point, footRadius)) return point;
    const cellIndex = closest(point, null);
    return cellIndex < 0 ? null : at(cellIndex);
  };
  // Sight needs an unobstructed centerline, without the walking clearance for paws.
  route.hasSightline = (start, end) => clearSolids(start, end, 0);
  return route;
};
