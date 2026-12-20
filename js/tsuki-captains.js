// The four army captains from Crossboard, carved as jointed figures for Dropstone Court.
window.buildCaptains = (stage, pivot) => {
  'use strict';
  const {T, add, mat, B, C, S, R, N} = window.Kit;
  const ink = '#141b31', cream = '#fff3d9', gold = '#ffbd38', orange = '#fc681c';
  const blue = '#224fba', steel = '#93b7da', jade = '#10675c', scarlet = '#d82d1b';
  const bunnyFur = '#eeab57', crimson = '#c83422', darkCheck = '#5b1e1d';
  const sides = [-1, 1];

  function arc(parent, color, points, radius) {
    const path = new T.CatmullRomCurve3(points.map(xyz => new T.Vector3(...xyz)));
    return add(parent, new T.TubeGeometry(path, 12, radius, 6), mat(color));
  }

  function captain(name, x, y, z, yaw, armor, trim) {
    const fox = name === 'Fox', panda = name === 'Panda', rabbit = name === 'Rabbit';
    const fur = fox ? orange : rabbit ? bunnyFur : cream;
    const body = pivot(stage, x, y, z);
    body.name = name;
    body.rotation.y = yaw;
    const head = pivot(body, 0, 2.13, 0);
    head.name = name + ' head';
    const eyes = pivot(head, 0, 0, 0);
    const smile = pivot(head, 0, 0, 0);
    const arms = [];
    // Short boots, flared cuirass and overlapping shoulder plates.
    C(body, armor, .49, .61, .91, 0, .95, 0, 18);
    for (const h of [.56,.76,1.23]) {
      const r = .62 - (h-.56)*.13;
      C(body, trim, r, r, .055, 0,h,0,18);
    }
    for (const s of sides) {
      S(body,ink,.29,s*.32,.35,.12,1,.9,1.4);
      S(body,armor,.27,s*.32,.36,.27,1,.7,1.1);
      B(body,gold,.22,.13,.08,s*.32,.41,.53);
      const arm = pivot(body, s*.53,1.31,0);
      arms.push(arm);
      C(arm,ink,.195,.17,.6,0,-.27,0,12);
      S(arm,armor,.26,0,0,0);
      for (let j=0; j<2; j++) {
        C(arm,armor,.24,.3,.18,0,-.04-j*.17,0,12);
        C(arm,trim,.3,.3,.048,0,-.13-j*.17,0,12);
      }
      S(arm,panda ? ink : cream,.23,0,-.63,0,1,1.12,1);
      S(arm,panda ? ink : fur,.104,-s*.135,-.56,.115);
      C(arm,gold,.19,.21,.085,0,-.44,0,12);
    }
    // Face markings follow the curve of the cheeks.
    S(head,fur,.77,0,0,0,1.08,.92,1);
    const ears = [];
    for (const s of sides) {
      if (fox) {
        N(head,orange,.34,1.08,s*.65,.64,.045,12).rotation.z=-s*.34;
        N(head,cream,.2,.71,s*.69,.708,.18,12).rotation.z=-s*.34;
        S(head,cream,.37,s*.34,-.27,.49,1.18,.69,.54).rotation.z=s*.25;
      } else if (rabbit) {
        // Upright golden-tan rabbit ears poking out of the red hood, plus fluffy cream cheeks.
        const ear = pivot(head, s * .34, .66, .04);
        ear.rotation.set(-.18, 0, -s * .28);
        S(ear, bunnyFur, .19, 0, .44, 0, .92, 2.55, .58);
        S(ear, '#f9d4a6', .12, 0, .42, .085, .86, 2.2, .38);
        ears.push(ear);
        S(head, cream, .36, s * .34, -.26, .48, 1.15, .72, .56).rotation.z = s * .22;
      } else {
        S(head,panda ? ink : cream,.255,s*.72,.34,.035);
        S(head,panda ? '#33304a' : '#f19974',.14,s*.73,.35,.224,1,1,.38);
      }
      if (panda) S(head,ink,.202,s*.352,.02,.651,.93,1.34,.48).rotation.z=s*.5;
      const eyeZ = panda ? .747 : .703;
      S(eyes,ink,.106,s*.32,0,eyeZ,.9,1.34,.64);
      S(eyes,'#ffffff',.037,s*.32-.019,.042,eyeZ+.06);
      arc(smile,panda ? cream : ink,[[-.11,0,0],[0,.065,.015],[.11,0,0]],.028)
        .position.set(s*.32,0,eyeZ+.05);
      if (!panda) S(head,ink,.09,s*.34,.155,.692,1.4,.35,.52).rotation.z=s*.38;
      S(head,'#ff8061',.107,s*.53,-.172,fox || rabbit ? .663 : .577,1,.78,.36).rotation.y=s*.64;
    }
    S(head,cream,.32,0,-.205,.66,1.04,.79,fox ? .99 : .78);
    S(head,ink,.111,0,-.095,fox ? .954 : .897,1.2,.8,.78);
    arc(head,ink,[[-.145,-.22,.872],[0,-.272,.905],[.145,-.22,.872]],.022).position.z=fox ? .068 : 0;

    // Helmet, hood, plume socket and visor or ear guards.
    let plume, visor;
    if (rabbit) {
      // Crimson hooded cloak with gold trim, checkered collar and round checker medallion clasp.
      S(head, crimson, .845, 0, .14, -.16, 1.08, .98, 1.05);
      // Gold hood rim framing the face.
      arc(head, gold, [
        [-.74, -.28, .44], [-.79, .24, .48], [-.44, .76, .50],
        [0, .92, .48], [.44, .76, .50], [.79, .24, .48], [.74, -.28, .44],
      ], .068);
      // Trailing red hood-ties with gold tips behind the hood.
      plume = pivot(head, 0, .26, -.96);
      for (const s of sides) {
        arc(plume, crimson, [[s * .08, 0, 0], [s * .28, -.28, -.28], [s * .46, -.66, -.52]], .11);
        S(plume, gold, .09, s * .46, -.68, -.53, 1.1, .7, .9);
      }
      // Flared cape & red-and-cream checkered collar around the shoulders.
      C(body, crimson, .54, .82, .72, 0, 1.02, -.04, 20);
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        const col = k % 2 ? cream : darkCheck;
        B(body, col, .21, .16, .12, Math.sin(a) * .54, 1.40, Math.cos(a) * .54, a);
      }
      C(body, gold, .56, .59, .055, 0, 1.49, 0, 20);
      C(body, gold, .59, .62, .055, 0, 1.31, 0, 20);
      // Big round gold-rimmed red checker-piece clasp at the throat.
      C(body, gold, .24, .24, .09, 0, 1.38, .58, 20).rotation.x = Math.PI / 2;
      C(body, crimson, .185, .185, .11, 0, 1.38, .59, 20).rotation.x = Math.PI / 2;
      R(body, gold, .13, .016, 0, 1.38, .65);
    } else {
      S(head,armor,.812,0,.275,-.084,1,.84,1);
      C(head,trim,.82,.86,.10,0,.31,-.07,28);
      if (!fox) {
        C(head,gold,.11,.16,.21,0,1,-.08,12);
        plume = pivot(head,0,1.05,-.08);
        if (panda) plume.rotation.y = -1.14;
        for (let j=0;j<3;j++) {
          const k = j*.115;
          arc(plume,j===1 ? '#ff6025' : scarlet,[[0,0,0],[0,.21+k,-.35],[0,.15+k,-.78],[0,-.25+k,-1.08],[0,-.39+2*k,-1.36]],.135-k*.2);
        }
      }
      if (name === 'Bear') {
        visor = pivot(head,0,.17,0);
        visor.name = 'Bear visor';
        for (const [h,color] of [[.245,ink],[.2,steel]]) {
          add(visor,new T.CylinderGeometry(.89,.92,h*2,28,1,true,-1.55,3.10),mat(color),0,0,color===ink ? 0 : .018);
        }
        for (let j=-3;j<=3;j++) {
          const a = j*.225;
          B(visor,ink,.105,.27,.062,.92*Math.sin(a),0,.92*Math.cos(a),a);
        }
        for (const s of sides) S(head,gold,.113,s*.89,.17,.04);
        // Royal blue cloak pinned across the breastplate.
        S(body,blue,.66,0,.97,-.39,1.25,1.14,.71);
        for (const s of sides) S(body,blue,.42,s*.345,1.35,.31,1.14,.42,.63).rotation.z=s*.3;
        S(body,gold,.177,0,1.27,.573,1,1,.52);
        R(body,ink,.136,.018,0,1.27,.627);
      } else {
        for (const s of sides) {
          for (let j=0;j<3;j++) {
            const x=s*(.72+j*.059), y=.16-j*.205;
            B(head,armor,.235,.225,.83,x,y,-.09,s*.16).rotation.z=s*.27;
            B(head,gold,.26,.051,.85,x,y-.098,-.09,s*.16);
          }
          for (let j=0;j<3;j++) S(body,gold,.036,s*.26,.87+.126*j,.49);
          R(body,panda ? gold : scarlet,.116,.045,s*.125,1.29,.528).scale.y=.67;
          B(body,panda ? gold : scarlet,.06,.27,.066,s*.078,1.146,.555).rotation.z=s*.34;
        }
        S(head,gold,.143,0,.383,.756);
        if (fox) {
          const moon = new T.Shape();
          moon.moveTo(-.54,1.18);
          moon.bezierCurveTo(-.53,.16,.53,.16,.54,1.18);
          moon.bezierCurveTo(.26,.54,-.26,.54,-.54,1.18);
          add(head,new T.ExtrudeGeometry(moon,{depth:.085,bevelSize:.018,bevelThickness:.016,bevelSegments:2}),mat(gold),0,0,.69);
        } else {
          arc(head,gold,[[0,.36,.75],[0,.74,.63],[0,.94,.3],[0,.96,-.28]],.052);
        }
      }
    }
    function grin(on) {
      eyes.visible = !on;
      smile.visible = on;
    }
    return {body, head, grin, arms, plume, visor, ears};
  }

  for (const s of sides) {
    const x = s*2.43;
    for (const [y,r,col] of [[.11,1.04,ink],[.22,1.01,gold],[.33,.96,s<0 ? blue : jade]]) {
      C(stage,col,r,r,.115,x,y,-.05,24);
    }
  }
  const bear = captain('Bear',-2.43,.28,-.05,.59,steel,ink);
  const fox = captain('Fox',2.43,.28,-.05,-.59,jade,gold);
  const tail = pivot(fox.body,.3,.62,-.42);
  S(tail,orange,.395,.37,.32,-.23,1,1.86,1).rotation.z=-.66;
  N(tail,cream,.332,.73,.85,.95,-.27,14).rotation.z=-.61;

  // Panda (xiangqi) and Rabbit (checkers) share the back gallery behind the board.
  for (const [px, accent] of [[-.92, gold], [.92, crimson]]) {
    C(stage, ink, .68, .80, 1.58, px, .83, -1.16, 16);
    C(stage, gold, .72, .72, .12, px, 1.61, -1.16, 16);
    C(stage, accent, .66, .66, .06, px, 1.69, -1.16, 16);
  }
  const panda = captain('Panda', -.92, 1.56, -1.16, .16, scarlet, gold);
  const rabbit = captain('Rabbit', .92, 1.56, -1.16, -.16, crimson, gold);

  // Crowned crimson & cream checker stack perched on the top center rail between Panda and Rabbit.
  const checkerStack = pivot(stage, 0, 3.16, .08);
  checkerStack.name = 'CheckersStack';
  C(stage, gold, .26, .28, .08, 0, 3.14, .08, 16);
  for (let k = 0; k < 3; k++) {
    const col = k === 1 ? cream : crimson;
    C(checkerStack, col, .23, .23, .085, 0, .07 + k * .095, 0, 20);
    R(checkerStack, k === 1 ? crimson : gold, .17, .014, 0, .115 + k * .095, 0).rotation.x = Math.PI / 2;
  }
  // Tiny brass crown resting atop the checker stack.
  C(checkerStack, gold, .14, .115, .095, 0, .355, 0, 12);
  for (let p = 0; p < 5; p++) {
    const a = (p / 5) * Math.PI * 2;
    N(checkerStack, gold, .04, .10, Math.cos(a) * .11, .44, Math.sin(a) * .11, 6);
  }

  // Local -Y is the hanging arm. Swing it forward, then out to the side.
  function wave(arm, s, lift) {
    arm.rotation.set(-.46,0,s*(.23+2.58*lift),'ZXY');
  }
  return ({time, move, take, check, jump = 0, file, settled}) => {
    // Keep the winning position on the board. Between cheers the bear
    // gets its visor up just long enough to see what happened.
    if (settled) {
      check = .5+.5*Math.cos(time*2);
      take = check;
    }
    const breathe = Math.sin(time*2.6), laugh = Math.sin(time*15);
    const surprise = Math.max(take,check);
    const hopCheer = Math.max(jump, check * .65);
    bear.head.rotation.set(.06+.045*breathe-.32*surprise, .16-.28*surprise, .12*move-.21*surprise);
    bear.visor.rotation.x = -.46 + .44*surprise;
    bear.plume.rotation.x = .09*breathe-.3*surprise;
    bear.grin(surprise > .78);
    wave(bear.arms[0],-1,.48*surprise);
    wave(bear.arms[1],1,.44*move+.7*surprise);

    fox.head.rotation.set(.04-.12*check+.08*surprise*laugh, -.14, -.045*breathe);
    fox.grin(surprise > .6);
    tail.rotation.z = .23*Math.sin(time*3.5) + .36*check;
    wave(fox.arms[0],-1,.38*surprise+.39*check);
    wave(fox.arms[1],1,.16+.29*surprise+.43*check);

    panda.head.rotation.set(.15+.05*breathe+.1*laugh*surprise, .31*file, -.15*file);
    panda.plume.rotation.z = -.22*file+.06*breathe;
    panda.body.position.y = 1.56+.38*check+.075*surprise*Math.abs(laugh);
    panda.grin(surprise > .72);
    for (const [i,s] of sides.entries()) {
      panda.arms[i].rotation.set(-1.92-.74*check,0,s*(.16+.6*check));
    }

    // Checkers Rabbit tracks the action eagerly and performs real rhythmic hops from its pedestal.
    const hopBounce = Math.abs(Math.sin(time * 5.2));
    const rabbitLift = (.42 * jump + .30 * check) * hopBounce;
    rabbit.head.rotation.set(.10 + .05 * breathe - .16 * hopCheer, .28 * file, -.12 * file + .08 * Math.sin(time * 4.2) * hopCheer);
    rabbit.body.position.y = 1.56 + rabbitLift;
    rabbit.plume.rotation.x = .12 * breathe + .28 * hopCheer;
    rabbit.grin(hopCheer > .52 || surprise > .74);
    for (const [i, s] of sides.entries()) {
      rabbit.arms[i].rotation.set(-1.65 - .85 * hopCheer, 0, s * (.20 + .68 * hopCheer));
      if (rabbit.ears[i]) {
        rabbit.ears[i].rotation.x = -.18 + .16 * Math.sin(time * 3.1 + i * 1.4) + .22 * hopCheer;
        rabbit.ears[i].rotation.z = -s * (.28 - .10 * hopCheer);
      }
    }
    checkerStack.rotation.y = .32 * Math.sin(time * 1.4) + 1.8 * jump;
    checkerStack.position.y = 3.16 + .16 * jump * hopBounce;
  };
};
