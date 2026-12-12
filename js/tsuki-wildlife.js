// The first swallowtail flies in the local frame of the gate. Its position
// doubles as the target for Tsuki's greeting, even if the camera orbits.
window.buildWildlife = function (scene, arch, flowers, height, workshopX) {
  'use strict';
  const {T, G, S, anim, pixelTexture} = Kit;
  const {canvasOf, mulberry} = Play.kit;
  const random = mulberry(9034);
  const smooth = T.MathUtils.smoothstep;
  const [paper, ink] = canvasOf(256, 320);
  function fill(path, color) {
    ink.fillStyle = color;
    ink.fill(new Path2D(path));
  }
  const dark = '#302239';
  // Two lobes, a scalloped trailing edge and a long spur. The translucent
  // patches are painted between the dark veins on a single curved wing.
  fill('M0 140 Q64 26 233 4 Q267 3 239 56 Q214 86 207 118 Q191 125 187 149 Q176 164 161 168 Q186 187 166 206 Q175 225 153 235 Q147 253 131 245 L149 315 Q137 323 108 256 Q89 269 77 252 Q45 261 27 228 L0 167Z', dark);
  fill('M11 142 Q77 52 193 28 L159 68Z M16 145 L159 74 L176 100 L150 113Z M17 150 L150 120 L137 147Z', '#ffb11f');
  fill('M12 159 L138 157 Q169 179 141 191Z M15 166 L126 195 L95 221Z M20 180 L88 225 Q31 243 20 180', '#ff7228');
  for (const [x,y,r,c] of [[217,26,9],[202,53,11],[184,72,6],[189,100,5],[166,132,8],
    [153,208,8,'#72e5ee'],[128,224,10,'#72e5ee'],[95,241,7,'#ffaf30'],[62,240,6]]) {
    ink.beginPath();
    ink.ellipse(x,y,r,r * .71,-.64,0,Math.PI * 2);
    ink.fillStyle = c || '#fff8bc';
    ink.fill();
  }
  const wing = new T.PlaneGeometry(.155,.212,4,4);
  wing.translate(.0775,0,0);
  wing.rotateX(Math.PI / 2);
  const pos = wing.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    pos.setY(i, .017 * Math.sin(Math.PI * pos.getX(i) / .155) - .6 * pos.getZ(i) ** 2);
  }
  const map = pixelTexture(paper);
  const paints = ['#ffffff','#ffbbdd','#fff88c'].map(color =>
    new T.MeshBasicMaterial({map, color, side:T.DoubleSide, alphaTest:.42}));
  function butterfly(parent, index) {
    const insect = G(parent);
    const wings = [-1,1].map(side => {
      const mesh = new T.Mesh(wing, paints[index % paints.length]);
      mesh.scale.x = side;
      insect.add(mesh);
      return mesh;
    });
    const body = S(insect,dark,.01,0,0,0,1,1,6);
    body.castShadow = false;
    function beat(t, effort) {
      // A short, strong downstroke followed by a slower fold.
      const phase = t * 27 + Math.sin(t * 5) * 1.4;
      const bend = .51 + effort * (.73 * Math.sin(phase) + .13 * Math.sin(phase * 2));
      wings[0].rotation.z = -bend;
      wings[1].rotation.z = bend;
    }
    return {insect, beat};
  }

  const {insect, beat} = butterfly(arch, 0);
  insect.name = 'Gate swallowtail';
  const feelers = new T.BufferGeometry().setFromPoints([-1,1].flatMap(s => [
    new T.Vector3(0,0,.05), new T.Vector3(s*.024,.023,.093),
  ]));
  insect.add(new T.LineSegments(feelers, new T.LineBasicMaterial({color:dark})));
  const arc = new T.CatmullRomCurve3([
    [-1.62,.84,7.05], [-1.12,1.18,7.39], [-.73,1.06,7.7], [-.62,1.22,7.74],
    [-.43,1.51,7.71], [.11,1.62,7.55], [.64,1.31,7.68], [.81,1.10,7.58],
    [1.26,1.23,7.34], [1.65,.9,6.85],
  ].map(p => new T.Vector3(...p)));
  function greet(t) {
    const u = smooth(t,0,6.2);
    arc.getPoint(u, insect.position);
    insect.position.y += .049 * Math.sin(6*t) + .016 * Math.cos(13*t);
    insect.position.x += .09 * Math.sin(3*t);
    insect.rotation.set(.32 * Math.cos(5*t), 1.06 + .55*Math.sin(2.4*t), .24*Math.sin(3*t), 'YXZ');
    beat(t, .8 + .2 * Math.sin(4*t));
    return insect.position;
  }

  for (let i = 0; i < 16 && flowers.length; i++) {
    const home = flowers[Math.floor(random() * flowers.length)];
    const {insect, beat} = butterfly(scene,i);
    const seed = random() * 10;
    anim(t => {
      const k = t * .62 + seed;
      const lift = smooth(Math.sin(k), -.95, .4);
      const x = home.x + lift * (Math.sin(k) * 1.55 + Math.cos(k * 3) * .34);
      const z = home.z + lift * Math.cos(k) * 1.28;
      insect.position.set(x,height(x,z) + .43 + lift * (.61 + .2 * Math.sin(5*k)),z);
      insect.rotation.set(.19*Math.cos(k*4), k + Math.PI/2, -.36*lift, 'YXZ');
      beat(t + seed, .09 + .91 * lift);
    });
  }

  // Swallows bank through the turn, alternating a burst of wingbeats with
  // a glide. The near and far surfaces share a swept, fork-tailed silhouette.
  const feather = new T.BufferGeometry();
  feather.setAttribute('position', new T.Float32BufferAttribute([
    .04,0,.13, .44,.07,.22, .84,-.06,-.23, .4,.01,-.06, .05,0,-.12,
  ],3));
  feather.setIndex([0,1,3, 1,2,3, 0,3,4]);
  const plumage = new T.MeshBasicMaterial({color:'#293147',side:T.DoubleSide});
  const tail = new T.BufferGeometry();
  tail.setAttribute('position', new T.Float32BufferAttribute([
    0,0,-.10, -.19,.03,-.57, 0,.01,-.32, .19,.03,-.57,
  ],3));
  tail.setIndex([0,1,2,0,2,3]);
  for (let i = 0; i < 6; i++) {
    const bird = G(scene);
    bird.name = 'Barn swallow';
    S(bird,plumage,.11,0,0,0,1,.94,2.7).castShadow = false;
    S(bird,'#fff5db',.09,0,-.047,.02,1,1,2.1).castShadow = false;
    bird.add(new T.Mesh(tail,plumage));
    const wings = [-1,1].map(s => {
      const mesh = new T.Mesh(feather,plumage);
      mesh.scale.x = s;
      bird.add(mesh);
      return mesh;
    });
    const cx = [0, workshopX, -workshopX][i % 3], r = 22 + i*2;
    anim(t => {
      const a = t * (.24 + i * .009) + i * 1.7;
      const flap = smooth(Math.cos(t * 1.63 + i), -.2, .45);
      const bend = .15 + flap * Math.sin(t * 19 + i) * .78;
      bird.position.set(cx + Math.cos(a)*r, 13 + i + 2*Math.sin(3*a), Math.sin(a)*r*.74);
      bird.rotation.set(-.2*Math.cos(3*a), Math.atan2(-Math.sin(a),.74*Math.cos(a)), .29 + .22*Math.sin(2*a),'YXZ');
      wings[0].rotation.z = -bend;
      wings[1].rotation.z = bend;
    });
  }
  return greet;
};
