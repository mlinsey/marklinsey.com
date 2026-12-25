// The lightweight Tsuki, used when the rigged GLB cannot load. It follows the
// sculpt's proportions in game space (+Y up, nose along +Z, paws on Y=0) and
// keeps the pivots js/tsuki.js animates: the body at the ground origin, the
// head at the crown, ears at their bases, legs hung from Y=0.4.
window.createTsuki = function createTsuki(K) {
  'use strict';
  const { T, G, add } = K;
  const smooth = T.MathUtils.smoothstep;
  const hero = new T.Group();
  const body = G(hero);
  // A short coat wants softer light bands than the town's four-step masonry ramp.
  const bands = [52, 64, 80, 94, 104, 120, 140, 156, 166, 180, 198, 214, 224, 234, 244, 250];
  const furRamp = new T.DataTexture(new Uint8Array(bands.flatMap((v) => [v, v, v, 255])), bands.length, 1, T.RGBAFormat);
  furRamp.minFilter = furRamp.magFilter = T.LinearFilter;
  furRamp.needsUpdate = true;
  const coat = new T.MeshToonMaterial({ vertexColors: true, gradientMap: furRamp });
  const harness = K.toon({ vertexColors: true, side: T.DoubleSide, bounce: 0 });

  // Grey brindle: fine diagonal streaks of fawn and charcoal over a mouse-grey coat,
  // broken up so they never read as stripes.
  const grey = new T.Color('#6c6868'), fawn = new T.Color('#988b7f'), charcoal = new T.Color('#4c4b50');
  const cream = new T.Color('#e8e0cf');
  function brindle(x, y, z) {
    const wobble = Math.sin(9 * x + 5 * y) * Math.cos(7 * z - 3 * x);
    const band = Math.sin(62 * z - 30 * y + 7 * Math.sin(5 * y + 4 * x) + 4 * wobble);
    const broken = smooth(Math.sin(13 * x + 17 * y - 11 * z) + wobble, -0.4, 0.6);
    return grey.clone().lerp(fawn, 0.42 * smooth(band, 0.2, 0.9) * broken).lerp(charcoal, 0.2 * smooth(-band, -0.1, 0.8));
  }
  // The white flash narrows from the brisket up towards the throat.
  function chestColor(x, y, z) {
    const half = 0.035 + 0.075 * smooth(y, 0.36, 0.6) * (1 - smooth(y, 0.66, 0.76));
    const flash = smooth(z, 0.36, 0.44) * smooth(y, 0.3, 0.36) * (1 - smooth(Math.abs(x + 0.012 * Math.sin(20 * y)), half * 0.6, half));
    return brindle(x, y, z).lerp(cream, flash);
  }

  function painted(geometry, paint, offset = [0, 0, 0]) {
    const pos = geometry.attributes.position;
    const colors = [];
    for (let i = 0; i < pos.count; i++) {
      const c = paint(pos.getX(i) + offset[0], pos.getY(i) + offset[1], pos.getZ(i) + offset[2]);
      colors.push(c.r, c.g, c.b);
    }
    geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    return geometry;
  }
  // Rings of ellipses swept along +Z, closed at both ends.
  function sweep(stations, sides = 40, steps = 6) {
    const path = new T.CatmullRomCurve3(stations.map(([z, y]) => new T.Vector3(0, y, z)));
    const size = new T.CatmullRomCurve3(stations.map(([z, , w, h]) => new T.Vector3(w, h, z)));
    const rows = (stations.length - 1) * steps;
    const pos = [], index = [];
    for (let i = 0; i <= rows; i++) {
      const c = path.getPoint(i / rows), s = size.getPoint(i / rows);
      for (let j = 0; j < sides; j++) {
        const a = (j / sides) * Math.PI * 2;
        pos.push(Math.max(s.x, 0.001) * Math.cos(a), c.y + Math.max(s.y, 0.001) * Math.sin(a), c.z);
        if (i < rows) {
          const n = i * sides + j, m = i * sides + ((j + 1) % sides);
          index.push(n, m, n + sides, m, m + sides, n + sides); // outward faces
        }
      }
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    return geometry;
  }
  // A limb as a tube of varying radius through [x, y, z, radius] points.
  function limb(points, sides = 18, steps = 5) {
    const path = new T.CatmullRomCurve3(points.map(([x, y, z]) => new T.Vector3(x, y, z)));
    const rows = (points.length - 1) * steps;
    const geometry = new T.TubeGeometry(path, rows, 1, sides, false);
    const pos = geometry.attributes.position;
    const centre = new T.Vector3();
    for (let i = 0; i <= rows; i++) {
      const u = i / rows, k = u * (points.length - 1), a = Math.floor(Math.min(k, points.length - 2));
      const radius = T.MathUtils.lerp(points[a][3], points[a + 1][3], k - a);
      path.getPointAt(u, centre);
      for (let j = 0; j <= sides; j++) {
        const v = i * (sides + 1) + j;
        pos.setXYZ(v, centre.x + (pos.getX(v) - centre.x) * radius, centre.y + (pos.getY(v) - centre.y) * radius,
          centre.z + (pos.getZ(v) - centre.z) * radius);
      }
    }
    geometry.computeVertexNormals();
    return geometry;
  }
  function blob(parent, paint, x, y, z, sx, sy, sz, detail = [24, 16], offset) {
    const geometry = new T.SphereGeometry(1, detail[0], detail[1]);
    geometry.scale(sx, sy, sz);
    geometry.translate(x, y, z);
    return add(parent, painted(geometry, paint, offset), coat);
  }
  const flat = (hex) => () => new T.Color(hex);

  // ---------- body: barrel, nape and screw tail ----------
  add(body, painted(sweep([
    [-0.58, 0.63, 0.02, 0.05], [-0.51, 0.634, 0.177, 0.19], [-0.41, 0.648, 0.233, 0.222],
    [-0.3, 0.652, 0.226, 0.213], [-0.16, 0.627, 0.242, 0.223], [0.03, 0.605, 0.284, 0.268],
    [0.23, 0.6, 0.286, 0.279], [0.38, 0.59, 0.251, 0.266], [0.48, 0.59, 0.163, 0.195], [0.53, 0.6, 0.015, 0.04],
  ], 72, 7), chestColor), coat);
  blob(body, chestColor, 0, 0.763, 0.36, 0.244, 0.218, 0.237, [40, 28]);
  const tail = blob(body, brindle, 0, 0.71, -0.53, 0.08, 0.075, 0.07, [16, 12], [0.02, 0, 0]);

  // ---------- head: pivot at the crown so the tongue hangs at y = -0.2 ----------
  const head = G(body, 0, 0.97, 0.5);
  const headPaint = (x, y, z) => brindle(x, y + 0.97, z + 0.5);
  blob(head, headPaint, 0, -0.01, 0.06, 0.235, 0.215, 0.2, [32, 22]);
  blob(head, headPaint, 0, -0.07, 0.22, 0.215, 0.13, 0.12);                 // flat broad face
  blob(head, headPaint, 0, -0.04, 0.3, 0.19, 0.045, 0.07);                  // fold over the nose
  for (const side of [-1, 1]) {
    blob(head, headPaint, side * 0.095, -0.13, 0.29, 0.115, 0.085, 0.085);  // jowls
    blob(head, headPaint, side * 0.11, 0.07, 0.17, 0.1, 0.03, 0.06);        // brows
  }
  blob(head, (x, y, z) => new T.Color('#514047').lerp(new T.Color('#a28b87'), smooth(-y, 0.19, 0.24) * 0.9),
    0, -0.205, 0.24, 0.19, 0.045, 0.11);
  const nose = new T.SphereGeometry(1, 24, 16);
  nose.scale(0.095, 0.05, 0.03);
  add(head, painted(nose, (x, y) => new T.Color('#3a3537').lerp(new T.Color('#141318'),
    Math.exp(-(((Math.abs(x) - 0.05) / 0.02) ** 2) - (((y + 0.005) / 0.014) ** 2)))), coat).position.set(0, -0.06, 0.37);
  const tongue = blob(head, (x, y, z) => new T.Color('#c78389').lerp(new T.Color('#905862'), Math.exp(-((x / 0.008) ** 2)) * 0.6),
    0, 0, 0.32, 0.07, 0.018, 0.075, [20, 12]);
  tongue.position.y = -0.2;
  // Amber eyes with dark pupils and a catchlight, set under the brow.
  for (const side of [-1, 1]) {
    const eye = new T.SphereGeometry(0.046, 24, 16);
    add(head, painted(eye, (x, y, z) => {
      const r = Math.hypot(x, y) / 0.046;
      const iris = new T.Color('#7a5a3f').lerp(new T.Color('#a07c55'), 0.5 + 0.3 * Math.sin(Math.atan2(y, x) * 9));
      return z < 0.02 ? new T.Color('#3d302b') : iris.lerp(new T.Color('#1f1b1e'), 1 - smooth(r, 0.42, 0.52));
    }), coat).position.set(side * 0.165, 0.025, 0.2);
    add(head, new T.SphereGeometry(0.008, 8, 6), K.toon({ color: '#fff5d8', bounce: 0 })).position.set(side * 0.158, 0.042, 0.243);
  }

  // Bat ears: a thin rounded shell, fur on the back and a pink bowl in front.
  const ears = [-1, 1].map((side) => {
    const ear = G(head, side * 0.17, 0.06, 0.02);
    ear.rotation.z = -side * 0.2;
    const shape = new T.Shape();
    shape.moveTo(-0.105, 0);
    shape.bezierCurveTo(-0.15, 0.17, -0.11, 0.34, 0, 0.36);
    shape.bezierCurveTo(0.11, 0.34, 0.15, 0.17, 0.105, 0);
    shape.closePath();
    const geometry = new T.ExtrudeGeometry(shape, { depth: 0.02, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 2, curveSegments: 16 });
    painted(geometry, (x, y, z) => {
      const bowl = smooth(z, 0.0, 0.03) * (1 - smooth(Math.abs(x), 0.07, 0.1)) * smooth(y, 0.02, 0.08) * (1 - smooth(y, 0.3, 0.34));
      return brindle(x + side * 0.2, y + 1.05, z + 0.5).lerp(new T.Color('#6c5556').lerp(new T.Color('#bf9289'), smooth(y, 0.05, 0.3)), bowl);
    });
    const pos = geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i);
      pos.setZ(i, pos.getZ(i) - 0.06 * Math.max(0, 1 - (x / 0.11) ** 2) * smooth(y, 0, 0.12));  // cup the bowl
    }
    geometry.computeVertexNormals();
    add(ear, geometry, coat).position.z = -0.01;
    return ear;
  });

  // ---------- legs, hung from y = 0.4: forelegs first, then the haunches ----------
  const legs = [[-0.19, 0.3, true], [0.19, 0.3, true], [-0.205, -0.33, false], [0.205, -0.33, false]].map(([x, z, front]) => {
    const leg = G(body, x, 0.4, z);
    const at = [x, 0.4, z];
    const paint = (px, py, pz) => brindle(px + at[0], py + at[1], pz + at[2]);
    if (front) {
      // Point of shoulder, elbow tucked back under the brisket, short forearm to the carpus.
      add(leg, painted(limb([[0, 0.2, 0, 0.1], [0, 0.12, 0.03, 0.1], [0, -0.04, -0.05, 0.085], [0, -0.25, -0.015, 0.066], [0, -0.31, 0.01, 0.06]]), paint), coat);
    } else {
      // Muscled haunch, forward stifle, high hock set back over the paw.
      blob(leg, paint, -Math.sign(x) * 0.025, 0.17, -0.0, 0.115, 0.19, 0.14);
      add(leg, painted(limb([[0, 0.12, 0, 0.1], [0, -0.01, 0.07, 0.085], [0, -0.25, -0.055, 0.06], [0, -0.31, -0.01, 0.056]]), paint), coat);
    }
    blob(leg, paint, 0, -0.335, 0.02, 0.08, 0.055, 0.1, [18, 12]);
    for (const toe of [-1, 0, 1]) blob(leg, paint, toe * 0.04, -0.355, 0.085 - Math.abs(toe) * 0.012, 0.03, 0.04, 0.05, [12, 8]);
    return leg;
  });

  // ---------- rose Y harness ----------
  // Ribbons hug the barrel: each point is pushed out along the body's local normal.
  const rose = new T.Color('#bd4056'), binding = new T.Color('#e59493'), seam = new T.Color('#772e3c');
  function ribbon(points, width, lift = 0.016) {
    const centre = (z) => (z > 0.3 ? 0.66 : 0.615);
    const pos = [], colors = [], index = [];
    const across = [-0.5, -0.4, -0.25, 0.25, 0.4, 0.5];
    const tone = [seam, binding, rose, rose, binding, seam];
    const tangent = new T.Vector3(), normal = new T.Vector3(), side = new T.Vector3();
    points.forEach((p, i) => {
      const a = points[Math.max(0, i - 1)], b = points[Math.min(points.length - 1, i + 1)];
      tangent.subVectors(b, a).normalize();
      normal.set(p.x, p.y - centre(p.z), p.z > 0.42 ? (p.z - 0.3) * 1.5 : 0).normalize();
      side.crossVectors(tangent, normal).normalize();
      across.forEach((t, j) => {
        pos.push(p.x + normal.x * lift + side.x * t * width, p.y + normal.y * lift + side.y * t * width, p.z + normal.z * lift + side.z * t * width);
        colors.push(tone[j].r, tone[j].g, tone[j].b);
        if (i < points.length - 1 && j < across.length - 1) {
          const n = i * across.length + j;
          index.push(n, n + across.length, n + 1, n + 1, n + across.length, n + across.length + 1);
        }
      });
    });
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    return add(body, geometry, harness);
  }
  const around = (z, cy, rx, ry, from, to, count = 48) => Array.from({ length: count + 1 }, (_, i) => {
    const a = from + ((to - from) * i) / count;
    return new T.Vector3(rx * Math.sin(a), cy + ry * Math.cos(a), z);
  });
  ribbon(around(-0.06, 0.615, 0.272, 0.258, -Math.PI, Math.PI, 64), 0.07);                 // girth strap
  ribbon(Array.from({ length: 21 }, (_, i) => {                                             // saddle over the back
    const z = 0.31 - (0.42 * i) / 20;
    return new T.Vector3(0, 0.615 + 0.272 - 0.02 * Math.abs(z - 0.1), z);
  }), 0.22, 0.02);
  for (const side of [-1, 1]) {
    // Each breast strap rises from the sternum, around the flash and over the shoulder to the saddle.
    const strap = new T.CatmullRomCurve3([
      new T.Vector3(side * 0.02, 0.42, 0.5), new T.Vector3(side * 0.12, 0.6, 0.51), new T.Vector3(side * 0.2, 0.77, 0.45),
      new T.Vector3(side * 0.2, 0.86, 0.3), new T.Vector3(side * 0.08, 0.9, 0.17),
    ]).getPoints(36);
    ribbon(strap, 0.062, 0.018);
  }
  // Raised carry handle on the saddle.
  const handle = new T.CatmullRomCurve3([
    new T.Vector3(0, 0.9, 0.23), new T.Vector3(0, 0.97, 0.12), new T.Vector3(0, 0.96, 0.0), new T.Vector3(0, 0.89, -0.06),
  ]).getPoints(20);
  ribbon(handle.map((p) => p.clone().setY(p.y - 0.016)), 0.055, 0.016);

  return { hero, body, head, tail, legs, ears, tongue };
};
