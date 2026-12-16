// The fox flies the balloon. Tsuki must work out the addresses from the letters.
// The return flight visits the other courtyard in each pair (plus a bonus stop if odd).
window.airMail = function ({scene, camera, balloon, hero, actor, marks, stage, reducedMotion, el, smooth, depart, land}) {
  const {T, G, B, C, batchScenery} = Kit;
  const dialog = document.querySelector('#flight');
  const addresses = dialog.querySelector('#addresses');
  const title = dialog.querySelector('#delivery');
  const message = dialog.querySelector('#message');
  const letters = {
    ownthread: ['Please sew a raincoat for a very short dog. Two biscuit pockets, please.', 'The tailor made both pockets waterproof. The biscuits lasted six seconds.'],
    blog: ['Dear editor, I have a scoop about the squirrel in the town square.', 'The Gazette is running the story. The squirrel declined to comment.'],
    beanmap: ['Which Manhattan cafés serve my favorite espresso beans? I have a map and a very small cup.', 'The café marked its machine and beans on the map. Tsuki got a bowl of water.'],
    tsukiland: ['I’m looking for a town inside a town. Does its tiny windmill turn?', 'The model village lit up. Its smallest resident has ears just like yours.'],
    ebb: ['My morning readings bob up and down. How can I see the trend for the whole week?', 'Seven buoys marked the readings. Tsuki followed the line beneath the waves.'],
    launchmas: ['I have three project launches to gift-wrap. Which workshop has the ribbons?', 'Three projects tucked behind three little windows. Tsuki gets the empty boxes.'],
    github: ['For the public code repositories. Please send a bucket down for my latest commit.', 'The octopus hauled up your code. Eight arms make short work of a merge.'],
    'lantern-reader': ['My newspaper needs a new rule. More local birds, fewer distant cats.', 'The news feed now has a whole section for sightings at the duck pond.'],
    'lantern-podcasts': ['Please record a ten-minute show about migrating geese. Our choir can sing the jingle.', 'Five stories, five reactions and a surprisingly tuneful honk.'],
    lens: ['I came to YouTube to learn to sew a pocket. Can you hide all these dog videos?', 'One sewing lesson left on the screen. One biscuit pocket on the coat.'],
    lanternos: ['I keep unlocking my phone and forgetting why. Could my home screen ask me first?', 'The launcher asked what you came for. You remembered the weather forecast.'],
    commander: ['My tiny robots are lined up on the lawn. Can I give orders with my voice?', 'One bark and the whole squad saluted. Even the one facing backwards.'],
    crossboard: ['My chess knight was captured at a shogi tournament. Can he play for the other side?', 'The shogi player dropped the knight back on the board. Check!'],
    crash: ['I have twelve weeks to learn fashion design. Where do I hand in my homework?', 'The design course accepted your sketch. Next lesson, sleeves for four legs.'],
    bench: ['Please test this AI on work I already shipped. I hid one awful tip in the code review.', 'The judges caught the bad advice. The owls never even saw the model names.'],
  };
  const hasFull = marks.some(m => m.id === 'ownthread');
  const pairIds = hasFull ? [
    ['ownthread', 'blog'], ['beanmap', 'tsukiland'], ['github', 'ebb'],
    ['lens', 'lanternos'], ['lantern-reader', 'lantern-podcasts'],
    ['commander', 'crossboard'], ['crash', 'bench'],
  ] : [
    ['beanmap', 'ebb'], ['lantern-reader', 'lantern-podcasts'], ['crossboard', 'launchmas'],
  ];
  const pairs = pairIds
    .map(pair => pair.map(id => marks.find(m => m.id === id)))
    .filter(pair => pair.every(Boolean));
  const paired = new Set(pairs.flat());
  const extras = marks.filter(m => !paired.has(m) && Object.hasOwn(letters, m.id));
  while (extras.length >= 2) pairs.push([extras.shift(), extras.shift()]);
  // When an odd number of courtyards are open, pair the extra stop on the
  // outbound flight with an already visited courtyard as its decoy, so no delivery repeats.
  const holidayStop = extras.length === 1 && pairs.length ? [extras[0], pairs[0][0]] : null;
  const routes = [holidayStop ? [...pairs, holidayStop] : pairs, pairs];
  const launch = document.querySelector('#mail-open');
  if (!pairs.length) {
    launch.style.display = 'none';
    return {open: false, close() {}, drift};
  }

  let stop = 0, circuit = 0, delivered = false, time = 0;
  const route = () => routes[circuit];
  const answer = () => route()[stop][circuit];
  const view = new T.Vector3(), from = new T.Vector3(), to = new T.Vector3();
  let previousYaw = 0, yaw = 0;
  let trip = 0, elapsed = 0, drop = 0;
  let queued = false;
  const envelope = G(scene);
  envelope.name = 'Air mail';
  B(envelope, '#fff1bf', 1.16, .76, .07, 0, 0, 0);
  for (const s of [-1, 1]) B(envelope, '#c08155', .72, .034, .02, s * .286, .16, .04).rotation.z = s * .61;
  C(envelope, '#dc4a38', .116, .116, .06, 0, -.026, .06, 16).rotation.x = Math.PI / 2;
  batchScenery(envelope);
  envelope.visible = false;

  function headFor(mark, instant) {
    previousYaw = yaw;
    from.copy(view);
    to.set(mark.x + mark.nx * 19, mark.group.position.y + 14, mark.z + 20);
    trip = instant || reducedMotion ? 0 : Math.min(2.9, 1 + from.distanceTo(to) / 70);
    elapsed = 0;
    drop = 0;
    envelope.visible = false;
  }
  function button(text, action, mark) {
    const b = el('button', {type: 'button'});
    if (mark) {
      const stamp = window.Paintings.painting(mark);
      stamp.setAttribute('aria-hidden', 'true');
      b.append(stamp);
    }
    b.append(text);
    b.addEventListener('click', action);
    addresses.append(b);
    return b;
  }
  function advance() {
    queued = false;
    stop = (stop + 1) % route().length;
    if (stop === 0) circuit = 1 - circuit;
    delivered = false;
    headFor(answer(), false);
    show();
  }
  function show() {
    const destination = answer();
    const [clue, reply] = letters[destination.id];
    const last = stop === route().length - 1;
    title.textContent = delivered ? (last ? 'All letters delivered!' : 'Delivered to ' + destination.name)
      : 'Where does this go?  ·  ' + (stop + 1) + ' of ' + route().length;
    message.textContent = delivered ? reply : '“' + clue + '”';
    addresses.replaceChildren();
    if (delivered) {
      button('Land at ' + destination.name, () => {
        close();
        land(destination);
      });
      const next = button(last ? 'Fly the return route' : 'Next letter', () => {
        // An early answer can arrive while the balloon is still climbing.
        // Start the next leg only after this envelope reaches its rooftop.
        if (drop > 0) {
          queued = true;
          next.textContent = 'Delivering…';
          next.setAttribute('aria-disabled', 'true');
        } else advance();
      });
      next.focus({preventScroll:true});
    } else {
      const choices = route()[stop].slice().sort((a, b) => a.x - b.x);
      for (const mark of choices) {
        const b = button(mark.name, () => {
          if (mark !== destination) {
            title.textContent = 'Return to sender';
            message.textContent = mark.name + ' sent it back. Try ' + destination.name + '.';
            b.disabled = true;
            addresses.querySelector('button:enabled').focus({preventScroll:true});
            return;
          }
          delivered = true;
          destination.postmarked = true;
          actor?.bark();
          drop = reducedMotion ? 0 : 1;
          show();
        }, mark);
      }
      addresses.firstChild.focus({preventScroll:true});
    }
  }
  function close() {
    if (!dialog.open) return;
    queued = false;
    stage.classList.remove('flying');
    dialog.close();
    scene.fog.far = walkingFog;
    if (document.activeElement === document.body) launch.focus({preventScroll:true});
    envelope.visible = false;
    actor?.reset();
  }
  const walkingFog = scene.fog.far;
  launch.addEventListener('click', () => {
    depart();
    dialog.showModal();
    stage.classList.add('flying');
    actor?.reset();
    headFor(answer(), true);
    show();
  });
  dialog.querySelector('#mail-close').addEventListener('click', close);
  dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });

  // Keep the basket just inside the lens. The route moves beneath it, with
  // a little lift at mid-flight so we see the ridge between neighbourhoods.
  const passenger = {grounded:true, idle:0, speed:0, heading:Math.PI, x:0, z:0};
  const parcel = new T.Vector3();
  function fly(dt, width, height) {
    const portrait = width / height < .95;
    elapsed += dt;
    if (!reducedMotion) time += dt;
    const t = trip ? smooth(0, trip, elapsed) : 1;
    view.lerpVectors(from, to, t);
    const lift = Math.sin(Math.PI * t);
    scene.fog.far = 235;
    for (const mark of marks) mark.group.visible = true;
    camera.clearViewOffset();
    camera.fov = portrait ? 68 : 50;
    camera.position.copy(view);
    camera.position.y += 16 * lift;
    const bearing = answer().nx * .76 + (portrait ? .13 : .29);
    yaw = previousYaw + (bearing - previousYaw) * t;
    camera.rotation.set((portrait ? -.32 : -.425) - lift * .19, yaw, 0, 'YXZ');
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    const half = Math.tan(camera.fov * Math.PI / 360);
    const depth = portrait ? Math.max(6.4, 2.35 / (camera.aspect * half)) : 5.85;
    const bx = portrait ? -.22 : -Math.min(.48, .3 * camera.aspect);
    balloon.position.set(bx * depth * half * camera.aspect, depth * half * (portrait ? .28 : -.045), -depth);
    balloon.position.applyMatrix4(camera.matrixWorld);
    balloon.position.y += .074 * Math.sin(time * 1.8);
    balloon.rotation.y = yaw + .5;
    hero.position.copy(balloon.position);
    hero.rotation.set(0, yaw + .42, 0);
    actor?.pose(passenger, dt, {gazeYaw: -.11, greeting: true});
    envelope.visible = drop > 0 && t === 1;
    if (envelope.visible) {
      const dest = answer();
      const u = 1 - drop;
      parcel.set(dest.x, dest.tall + dest.group.position.y, dest.z);
      envelope.position.copy(balloon.position);
      envelope.position.x += 1.5 * Math.cos(yaw);
      envelope.position.z -= 1.5 * Math.sin(yaw);
      envelope.rotation.y = yaw;
      envelope.position.y += .85;
      envelope.position.lerp(parcel, u);
      envelope.position.y += 3.8 * Math.sin(u * Math.PI);
      envelope.rotation.z = .45 * Math.sin(u * Math.PI * 4);
      envelope.rotation.x = -.32;
      drop = Math.max(0, drop - dt * .8);
      if (!drop && queued) advance();
    }
  }
  function drift(clock) {
    const t = reducedMotion ? 0 : clock;
    balloon.position.set(30 + Math.sin(t * .05) * 40, 18 + Math.sin(t * .4) * 1.5, -46 + Math.cos(t * .05) * 14);
    balloon.rotation.y = -.7;
  }
  return {get open() { return dialog.open; }, close, drift, fly};
};
