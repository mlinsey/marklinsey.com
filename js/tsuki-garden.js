// Meshes for the meadow. Grass and wildflower stems share the same breeze and
// instance transform, so a flower head stays attached as the patch moves.
window.TsukiGarden = (() => {
  'use strict';
  const T = window.THREE;
  const breeze = { value: 0 };
  window.Kit.anim(time => { breeze.value = time; });

  // Defensive Kit.atmosphere uniform lookup so standalone branches work before merge
  // and automatically share live uniform objects once Kit.atmosphere defines them.
  const atmFallbacks = {};
  function atmUniform(name, fallback) {
    const a = window.Kit && window.Kit.atmosphere;
    if (a && a[name]) return a[name];
    return atmFallbacks[name] || (atmFallbacks[name] = { value: fallback() });
  }
  function bindAtmosphere(uniforms) {
    uniforms.uTime = atmUniform('uTime', () => 0);
    uniforms.uSunDir = atmUniform('uSunDir', () => new T.Vector3(-40, 43, -10).normalize());
    uniforms.uShadowTint = atmUniform('uShadowTint', () => new T.Color(0.76, 0.85, 1.06));
    uniforms.uSunTint = atmUniform('uSunTint', () => new T.Color(1.06, 1.02, 0.93));
    uniforms.uRimColor = atmUniform('uRimColor', () => new T.Color(0.20, 0.17, 0.11));
    uniforms.uHazeTint = atmUniform('uHazeTint', () => new T.Color(0.97, 0.91, 0.78));
    uniforms.uSkyTint = atmUniform('uSkyTint', () => new T.Color(1.0, 1.0, 1.0));
    uniforms.uDusk = atmUniform('uDusk', () => 0.0);
  }

  const MAX_STAMPS = 28;
  const trampleBody = new T.Vector4(0, -100, 0, 0.86);
  const trampleHeading = new T.Vector4(0, -1, 1, 0);
  const trampleBounds = new T.Vector4(0, -100, 0, 0);
  const tramplePos = Array.from({ length: MAX_STAMPS }, () => new T.Vector4(0, -100, 0, 0));
  const trampleFlow = Array.from({ length: MAX_STAMPS }, () => new T.Vector4(0, -1, 0.82, 0));
  let stampCursor = 0;
  let lastStampX = NaN, lastStampZ = NaN;
  let wasGrounded = true;

  function updateTrampleBounds(refY) {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, active = 0;
    for (let i = 0; i < MAX_STAMPS; i++) {
      const s = tramplePos[i];
      if (s.w <= 0.005) continue;
      if (s.x < minX) minX = s.x;
      if (s.x > maxX) maxX = s.x;
      if (s.z < minZ) minZ = s.z;
      if (s.z > maxZ) maxZ = s.z;
      active++;
    }
    if (!active) {
      trampleBounds.set(0, -100, 0, 0);
      return;
    }
    const cx = (minX + maxX) * 0.5;
    const cz = (minZ + maxZ) * 0.5;
    const r = Math.hypot(maxX - cx, maxZ - cz) + 2.2;
    trampleBounds.set(cx, refY, cz, r * r);
  }

  function addStamp(x, y, z, fwdX, fwdZ, strength, radius) {
    tramplePos[stampCursor].set(x, y, z, strength);
    trampleFlow[stampCursor].set(fwdX, fwdZ, radius, 0);
    stampCursor = (stampCursor + 1) % MAX_STAMPS;
    lastStampX = x;
    lastStampZ = z;
  }

  function trampleBurst(x, y, z, fwdX, fwdZ, strength = 1.25, radius = 1.04) {
    addStamp(x, y, z, fwdX, fwdZ, strength, radius);
    updateTrampleBounds(y);
  }

  function trample(player, dt, reducedMotion) {
    const fwdX = Math.sin(player.heading);
    const fwdZ = -Math.cos(player.heading);
    const sit = player.sit || 0;
    const landBoost = player.land > 0 ? 0.22 * (player.land / 0.18) : 0;
    const liveRadius = 0.86 + sit * 0.14 + landBoost;
    const lift = Math.max(0, player.y - (player.floorY ?? player.y));
    const liveStrength = player.grounded ? 1.0 : Math.max(0, 1 - lift * 1.35);
    trampleBody.set(player.x, player.y, player.z, liveRadius);
    trampleHeading.set(fwdX, fwdZ, liveStrength, reducedMotion ? 1 : 0);

    const recovery = reducedMotion ? 2.5 : 8.5;
    if (dt > 0) {
      const decay = dt / recovery;
      for (let i = 0; i < MAX_STAMPS; i++) {
        if (tramplePos[i].w > 0) tramplePos[i].w = Math.max(0, tramplePos[i].w - decay);
      }
    }

    const movedDist = Number.isFinite(lastStampX)
      ? Math.hypot(player.x - lastStampX, player.z - lastStampZ)
      : Infinity;
    if (movedDist > 2.5) {
      // Teleport or initial spawn: reset tracking cleanly without stretching a trail.
      lastStampX = player.x;
      lastStampZ = player.z;
    } else if (player.grounded) {
      if (!wasGrounded) {
        addStamp(player.x, player.y, player.z, fwdX, fwdZ, 1.28, 1.04);
      } else if (movedDist >= 0.36) {
        addStamp(player.x, player.y, player.z, fwdX, fwdZ, 1.0, 0.82);
      } else if (sit > 0.55) {
        // Keep a cozy flattened nest under Tsuki while she sits in the grass.
        const prev = (stampCursor + MAX_STAMPS - 1) % MAX_STAMPS;
        if (Math.hypot(tramplePos[prev].x - player.x, tramplePos[prev].z - player.z) < 0.35) {
          tramplePos[prev].set(player.x, player.y, player.z, Math.max(tramplePos[prev].w, 1.0));
          trampleFlow[prev].set(fwdX, fwdZ, 0.94, 0);
        } else {
          addStamp(player.x, player.y, player.z, fwdX, fwdZ, 1.0, 0.94);
        }
      }
    }
    wasGrounded = player.grounded;
    updateTrampleBounds(player.y);
  }

  function plantGeometry(flowers) {
    const positions = [];
    const colors = [];
    const append = (a, b, c, color) => {
      positions.push(...a, ...b, ...c);
      const tint = new T.Color(color);
      for (let i = 0; i < 3; i++) colors.push(tint.r, tint.g, tint.b);
    };
    const random = window.Play.kit.mulberry(flowers ? 527 : 802);
    const blades = flowers ? 7 : 14;
    for (let i = 0; i < blades; i++) {
      const angle = random() * 2 * Math.PI;
      const dx = Math.cos(angle), dz = Math.sin(angle);
      const r = random() * 0.33;
      const x = r * dx, z = r * dz;
      const h = 0.18 + random() * (flowers ? 0.20 : 0.26);
      const w = 0.025 + random() * 0.020;
      const left = [x - w * dz, 0, z + w * dx];
      const right = [x + w * dz, 0, z - w * dx];
      const bend = [x + dx * 0.06, h * 0.58, z + dz * 0.06];
      const tip = [x + dx * 0.21, h, z + dz * 0.21];
      append(left, right, bend, i % 3 ? '#4f8b42' : '#5c9748');
      append(left, bend, tip, i % 2 ? '#87b84f' : '#b6d35e');
    }
    if (flowers) {
      for (let stalk = 0; stalk < 3; stalk++) {
        const x = (random() - 0.5) * 0.6, z = (random() - 0.5) * 0.55;
        const y = 0.28 + random() * 0.23;
        append([x - 0.016, 0, z], [x + 0.016, 0, z], [x, y, z], '#557850');
        const center = [x, y, z];
        for (let p = 0; p < 6; p++) {
          const a = p * Math.PI / 3, dx = Math.cos(a), dz = Math.sin(a);
          const left = [x + 0.064 * dx - 0.03 * dz, y + 0.017, z + 0.064 * dz + 0.03 * dx];
          const right = [x + 0.064 * dx + 0.03 * dz, y + 0.017, z + 0.064 * dz - 0.03 * dx];
          const end = [x + 0.102 * dx, y + 0.028, z + 0.102 * dz];
          append(center, left, right, flowers);
          append(left, end, right, flowers);
        }
        append([x - 0.034, y + 0.011, z], [x + 0.027, y + 0.011, z + 0.029],
          [x + 0.021, y + 0.011, z - 0.032], '#ffc45e');
      }
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    geometry.computeVertexNormals();
    // Softly bias grass blade normals upward so sunlit hills read velvety instead of spiky.
    const posAttr = geometry.attributes.position;
    const normAttr = geometry.attributes.normal;
    const up = new T.Vector3(0, 1, 0), n = new T.Vector3();
    for (let i = 0; i < normAttr.count; i++) {
      if (flowers && posAttr.getY(i) >= 0.25) continue;
      n.fromBufferAttribute(normAttr, i).lerp(up, 0.76).normalize();
      normAttr.setXYZ(i, n.x, n.y, n.z);
    }
    return geometry;
  }

  // A bark runs out through the meadow as a ring. rippleTime is how long the ring takes to reach
  // something, so a building can spring up as it passes.
  const FAR = 110, SPEED = 23;
  const ripple = { value: new T.Vector4(0, 0, FAR, 0) }; // centre x and z, radius, strength
  const rippleTime = distance => Math.min(FAR, distance) / SPEED;
  const bark = (x, z) => ripple.value.set(x, z, 0, 0);
  window.Kit.anim((time, dt) => {
    const ring = ripple.value;
    if (ring.z >= FAR) return;
    ring.z = Math.min(FAR, ring.z + SPEED * (dt || 0));
    ring.w = Math.min(1, ring.z / 3) * (1 - (ring.z / FAR) ** 2);
  });
  // Three turns the normal round on back faces, which lit half of every tuft from below.
  const BLADE_NORMAL = '#include <normal_fragment_begin>\n normal = normalize(vNormal);';
  const RIPPLE = `
    uniform vec4 ripple;
    vec3 rippleHop(vec2 at) {
      vec2 away = at - ripple.xy;
      float d = length(away);
      float ring = (d - ripple.z) / (.9 + .05 * ripple.z);
      return ripple.w * exp(-ring * ring) * vec3(away.x / max(d, .01), 1.0, away.y / max(d, .01));
    }
  `;

  let sharedPlantMaterial = null;
  function plantMaterial() {
    if (sharedPlantMaterial) return sharedPlantMaterial;
    const material = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide });
    window.Kit.composeShader(material, 'tsuki-plant', shader => {
      shader.uniforms.ripple = ripple;
      shader.uniforms.breeze = breeze;
      bindAtmosphere(shader.uniforms);
      shader.uniforms.trampleBody = { value: trampleBody };
      shader.uniforms.trampleHeading = { value: trampleHeading };
      shader.uniforms.trampleBounds = { value: trampleBounds };
      shader.uniforms.tramplePos = { value: tramplePos };
      shader.uniforms.trampleFlow = { value: trampleFlow };
      shader.vertexShader = `
        uniform float breeze;
        uniform vec4 trampleBody;
        uniform vec4 trampleHeading;
        uniform vec4 trampleBounds;
        uniform vec4 tramplePos[${MAX_STAMPS}];
        uniform vec4 trampleFlow[${MAX_STAMPS}];
        varying float vCrush;
        varying float vGust;
        varying float vBladeT;
        varying vec3 vWorldPos;
      ` + RIPPLE + shader.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        #ifdef USE_INSTANCING
          mat3 instM = mat3(instanceMatrix);
          vec3 tuftWorld = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          vec3 vWorld = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
          float h = max(0.0, position.y * length(instM[1]));
        #else
          mat3 instM = mat3(1.0);
          vec3 tuftWorld = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          vec3 vWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
          float h = max(0.0, position.y);
        #endif
        vCrush = 0.0;
        vGust = 0.0;
        vBladeT = clamp(h / 0.30, 0.0, 1.0);
        vWorldPos = vWorld;
        if (h > 0.002) {
          vec2 pXZ = mix(tuftWorld.xz, vWorld.xz, 0.55);
          float gust = sin(dot(tuftWorld.xz, vec2(0.57, 0.28)) - breeze * 1.7);
          vGust = (gust * 0.5 + 0.5) * smoothstep(0.05, 0.28, h);
          float swayH = min(h, 0.48);
          vec2 windDisp = vec2(0.88, 0.47) * ((gust + 0.4) * swayH * swayH * 0.36 * (1.0 - trampleHeading.w));

          float crush = 0.0;
          vec2 pushAccum = vec2(0.0);

          vec2 fwd = trampleHeading.xy;
          vec2 segA = trampleBody.xz - fwd * 0.24;
          vec2 segB = trampleBody.xz + fwd * 0.28;
          vec2 segAB = segB - segA;
          float segLen2 = max(dot(segAB, segAB), 0.0001);
          float tTuft = clamp(dot(tuftWorld.xz - segA, segAB) / segLen2, 0.0, 1.0);
          vec2 closestTuft = segA + segAB * tTuft;
          vec2 diffTuft = tuftWorld.xz - closestTuft;
          float tVert = clamp(dot(vWorld.xz - segA, segAB) / segLen2, 0.0, 1.0);
          vec2 closestVert = segA + segAB * tVert;
          vec2 diffVert = vWorld.xz - closestVert;
          float dTuft2 = dot(diffTuft, diffTuft);
          float dVert2 = dot(diffVert, diffVert);
          vec2 bodySample = dVert2 < dTuft2 ? vWorld.xz : tuftWorld.xz;
          vec2 diffBody = dVert2 < dTuft2 ? diffVert : diffTuft;
          float dBody2 = min(dTuft2, dVert2);
          float bodyR = trampleBody.w;
          if (dBody2 < bodyR * bodyR) {
            float bodyVert = 1.0 - smoothstep(0.32, 0.88, abs(trampleBody.y - tuftWorld.y));
            float dBody = sqrt(dBody2);
            float cBody = (1.0 - smoothstep(bodyR * 0.40, bodyR, dBody)) * bodyVert * trampleHeading.z;
            if (cBody > 0.001) {
              vec2 sideDir = vec2(-fwd.y, fwd.x);
              float sideSign = dot(bodySample - trampleBody.xz, sideDir) >= 0.0 ? 1.0 : -1.0;
              vec2 dirBody = dBody > 0.03 ? diffBody / dBody : sideDir * sideSign;
              crush = max(crush, cBody);
              pushAccum += dirBody * (cBody * cBody + 0.05 * cBody);
            }
          }

          vec2 _tbDiff = pXZ - trampleBounds.xz;
          if (trampleBounds.w > 0.0 && dot(_tbDiff, _tbDiff) < trampleBounds.w) {
            for (int i = 0; i < ${MAX_STAMPS}; i++) {
              float st = tramplePos[i].w;
              if (st <= 0.005) continue;
              vec2 diff = pXZ - tramplePos[i].xz;
              float r = trampleFlow[i].z;
              float d2 = dot(diff, diff);
              if (d2 >= r * r) continue;
              float vert = 1.0 - smoothstep(0.45, 0.95, abs(tramplePos[i].y - tuftWorld.y));
              float d = sqrt(d2);
              float c = (1.0 - smoothstep(r * 0.28, r, d)) * st * vert;
              if (c > 0.001) {
                vec2 flow = trampleFlow[i].xy;
                vec2 away = d > 0.03 ? diff / d : flow;
                vec2 dir = normalize(mix(flow, away, smoothstep(0.0, r * 0.65, d)) + vec2(0.0001, 0.0));
                crush = max(crush, c);
                pushAccum += dir * (c * c);
              }
            }
          }

          crush = min(crush, 1.0);
          vCrush = crush;
          vec2 pushXZ = vec2(0.0);
          float dropY = 0.0;
          if (crush > 0.001) {
            vec2 pushDir = normalize(pushAccum + vec2(0.0001, 0.0));
            float angle = crush * 1.38;
            windDisp *= (1.0 - crush * 0.85);
            dropY = max(h * (cos(angle) - 1.0), -max(0.0, h - 0.025));
            pushXZ = pushDir * (h * sin(angle));
          }
          vec3 hop = rippleHop(tuftWorld.xz);
          vGust += 3.2 * hop.y;
          vec3 worldDelta = vec3(windDisp.x + pushXZ.x, dropY, windDisp.y + pushXZ.y) + hop * h * vec3(.5, .4, .5);
          vWorldPos = vWorld + worldDelta;
          vec3 c0 = instM[0], c1 = instM[1], c2 = instM[2];
          transformed += vec3(
            dot(worldDelta, c0) / max(dot(c0, c0), 0.00001),
            dot(worldDelta, c1) / max(dot(c1, c1), 0.00001),
            dot(worldDelta, c2) / max(dot(c2, c2), 0.00001)
          );
        }
      `);
      shader.fragmentShader = `
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uShadowTint;
        uniform vec3 uSunTint;
        uniform vec3 uRimColor;
        uniform vec3 uHazeTint;
        uniform float uDusk;
        varying float vCrush;
        varying float vGust;
        varying float vBladeT;
        varying vec3 vWorldPos;
      ` + shader.fragmentShader
        .replace('#include <color_fragment>', `
          #include <color_fragment>
          float hillGlow = smoothstep(0.15, 1.8, vWorldPos.y);
          vec3 meadowGround = mix(vec3(0.36, 0.66, 0.28), vec3(0.66, 0.80, 0.34), hillGlow * 0.55 + 0.30);
          float westCool = 1.0 - smoothstep(-55.0, -30.0, vWorldPos.x);
          float eastWarm = smoothstep(40.0, 68.0, vWorldPos.x);
          meadowGround = mix(meadowGround, vec3(0.30, 0.58, 0.42), westCool * 0.42);
          meadowGround = mix(meadowGround, vec3(0.82, 0.66, 0.34), eastWarm * 0.38);
          float rootMatch = (1.0 - smoothstep(0.0, 0.48, vBladeT)) * 0.48;
          diffuseColor.rgb = mix(diffuseColor.rgb, meadowGround, rootMatch);
          diffuseColor.rgb *= 1.0 + vGust * 0.17 * (1.0 - vCrush) * (1.0 - uDusk * 0.55);
          diffuseColor.rgb *= 1.0 - vCrush * 0.22;
        `)
        .replace('#include <normal_fragment_begin>', BLADE_NORMAL)
        .replace('#include <output_fragment>', `
          vec3 _dl = reflectedLight.directDiffuse;
          float _lit = clamp((_dl.r + _dl.g + _dl.b) / max(0.001, (diffuseColor.r + diffuseColor.g + diffuseColor.b) * 0.65), 0.0, 1.0);
          float _litMix = smoothstep(0.12, 0.75, _lit);
          outgoingLight *= mix(uShadowTint, uSunTint, _litMix);
          vec3 _vRay = normalize(vWorldPos - cameraPosition);
          float _sunBack = pow(clamp(dot(_vRay, normalize(uSunDir)), 0.0, 1.0), 3.0);
          outgoingLight += diffuseColor.rgb * uSunTint * (_sunBack * 0.20 * vBladeT * (1.0 - uDusk * 0.78));
          outgoingLight += uRimColor * (0.12 * vBladeT * (0.35 + 0.65 * _litMix));
          vec2 _cUv = vWorldPos.xz * 0.022 + vec2(uTime * 0.014, uTime * 0.008);
          float _cw1 = sin(_cUv.x * 2.1 + sin(_cUv.y * 1.7)) * 0.5 + 0.5;
          float _cw2 = cos(_cUv.x * 1.1 - _cUv.y * 2.3 + 1.4) * 0.5 + 0.5;
          float _cld = smoothstep(0.38, 0.86, _cw1 * 0.6 + _cw2 * 0.4);
          outgoingLight *= 1.0 - _cld * 0.13 * 0.85 * (1.0 - uDusk * 0.72) * (0.35 + 0.65 * _lit);
          #include <output_fragment>
        `)
        .replace('#include <fog_fragment>', `
          #ifdef USE_FOG
            float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
            float elevFade = 1.0 - smoothstep(1.5, 22.0, vWorldPos.y) * 0.35;
            vec3 viewRay = normalize(vWorldPos - cameraPosition);
            float sunAlign = pow(max(0.0, dot(viewRay, normalize(uSunDir))), 3.0);
            vec3 horizonHaze = mix(fogColor, uHazeTint, 0.22 + 0.28 * sunAlign);
            gl_FragColor.rgb = mix(gl_FragColor.rgb, horizonHaze, clamp(fogFactor * elevFade, 0.0, 1.0));
          #endif
        `);
    });
    sharedPlantMaterial = material;
    return material;
  }

  function bindFoliageTrample(material) {
    return window.Kit.composeShader(material, 'foliage-trample', shader => {
      shader.uniforms.ripple = ripple;
      shader.uniforms.trampleBody = { value: trampleBody };
      shader.uniforms.trampleHeading = { value: trampleHeading };
      shader.uniforms.trampleBounds = { value: trampleBounds };
      shader.uniforms.tramplePos = { value: tramplePos };
      shader.uniforms.trampleFlow = { value: trampleFlow };
      shader.vertexShader = `
        uniform vec4 trampleBody;
        uniform vec4 trampleHeading;
        uniform vec4 trampleBounds;
        uniform vec4 tramplePos[${MAX_STAMPS}];
        uniform vec4 trampleFlow[${MAX_STAMPS}];
      ` + RIPPLE + shader.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        #ifdef USE_INSTANCING
          mat3 toWorld = mat3(modelMatrix) * mat3(instanceMatrix);
          vec3 clumpWorld = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          vec3 vWorld = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
        #else
          mat3 toWorld = mat3(modelMatrix);
          vec3 clumpWorld = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          vec3 vWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
        #endif
        float sy = length(toWorld[1]);
        float crush = 0.0;
        float crushY = trampleBody.y;
        vec2 pushAccum = vec2(0.0);

        vec2 fwd = trampleHeading.xy;
        vec2 segA = trampleBody.xz - fwd * 0.36;
        vec2 segB = trampleBody.xz + fwd * 0.34;
        vec2 segAB = segB - segA;
        float segLen2 = max(dot(segAB, segAB), 0.0001);
        float tClump = clamp(dot(clumpWorld.xz - segA, segAB) / segLen2, 0.0, 1.0);
        vec2 closestClump = segA + segAB * tClump;
        vec2 diffClump = clumpWorld.xz - closestClump;
        float tVert = clamp(dot(vWorld.xz - segA, segAB) / segLen2, 0.0, 1.0);
        vec2 closestVert = segA + segAB * tVert;
        vec2 diffVert = vWorld.xz - closestVert;
        float dClump2 = dot(diffClump, diffClump);
        float dVert2 = dot(diffVert, diffVert);
        vec2 bodySample = dVert2 < dClump2 ? vWorld.xz : clumpWorld.xz;
        vec2 diffBody = dVert2 < dClump2 ? diffVert : diffClump;
        float dBody2 = min(dClump2, dVert2);
        float bodyR = trampleBody.w + 0.16;
        if (dBody2 < bodyR * bodyR) {
          float bodyVert = 1.0 - smoothstep(0.65, 1.35, abs(trampleBody.y - clumpWorld.y));
          float dBody = sqrt(dBody2);
          float cBody = (1.0 - smoothstep(bodyR * 0.45, bodyR, dBody)) * bodyVert * trampleHeading.z;
          if (cBody > 0.001) {
            vec2 sideDir = vec2(-fwd.y, fwd.x);
            float sideSign = dot(bodySample - trampleBody.xz, sideDir) >= 0.0 ? 1.0 : -1.0;
            vec2 dirBody = dBody > 0.03 ? diffBody / dBody : sideDir * sideSign;
            crush = max(crush, cBody);
            crushY = trampleBody.y;
            pushAccum += dirBody * (cBody * cBody + 0.08 * cBody);
          }
        }

        vec2 pXZ = mix(clumpWorld.xz, vWorld.xz, 0.45);
        vec2 _tbDiff = pXZ - trampleBounds.xz;
        if (trampleBounds.w > 0.0 && dot(_tbDiff, _tbDiff) < trampleBounds.w) {
          for (int i = 0; i < ${MAX_STAMPS}; i++) {
            float st = tramplePos[i].w;
            if (st <= 0.005) continue;
            vec2 diff = pXZ - tramplePos[i].xz;
            float r = trampleFlow[i].z + 0.14;
            float d2 = dot(diff, diff);
            if (d2 >= r * r) continue;
            float vert = 1.0 - smoothstep(0.65, 1.35, abs(tramplePos[i].y - clumpWorld.y));
            float d = sqrt(d2);
            float c = (1.0 - smoothstep(r * 0.32, r, d)) * st * vert;
            if (c > 0.001) {
              vec2 flow = trampleFlow[i].xy;
              vec2 away = d > 0.03 ? diff / d : flow;
              vec2 dir = normalize(mix(flow, away, smoothstep(0.0, r * 0.6, d)) + vec2(0.0001, 0.0));
              if (c > crush) {
                crush = c;
                crushY = tramplePos[i].y;
              }
              pushAccum += dir * (c * c);
            }
          }
        }

        crush = min(crush, 1.0);
        vColor *= 1.0 - crush * 0.16;
        if (crush > 0.001) {
          vec2 pushDir = normalize(pushAccum + vec2(0.0001, 0.0));
          float groundApprox = sy < 0.10
            ? min(clumpWorld.y - sy * 0.65, crushY - 0.04)
            : (clumpWorld.y - sy * 0.65);
          float above = max(0.0, vWorld.y - groundApprox);
          float dropY = -above * crush * 0.86;
          float topMask = sy < 0.10 ? 1.0 : (0.35 + 0.65 * clamp((position.y + 1.0) * 0.5, 0.0, 1.0));
          vec2 pushXZ = pushDir * (crush * 0.44 * topMask);
          vec3 worldDelta = vec3(pushXZ.x, dropY, pushXZ.y);
          vec3 c0 = toWorld[0], c1 = toWorld[1], c2 = toWorld[2];
          transformed += vec3(
            dot(worldDelta, c0) / max(dot(c0, c0), 0.00001),
            dot(worldDelta, c1) / max(dot(c1, c1), 0.00001),
            dot(worldDelta, c2) / max(dot(c2, c2), 0.00001)
          );
        }
        vec3 hop = rippleHop(clumpWorld.xz) * .3;
        transformed += vec3(dot(hop, toWorld[0]) / max(dot(toWorld[0], toWorld[0]), .00001),
          dot(hop, toWorld[1]) / max(dot(toWorld[1], toWorld[1]), .00001),
          dot(hop, toWorld[2]) / max(dot(toWorld[2], toWorld[2]), .00001));
      `);
    });
  }

  // One draw call per kind of plant. Whole patches fade in with distance, and
  // Kit.packCopies skips the smaller cells of a patch that lie out of view.
  const foliagePatches = [];
  let lastCullX = NaN, lastCullZ = NaN, lastCullDist = -1;

  function cullFoliage(px, pz, maxDist) {
    if (maxDist === lastCullDist) {
      const mx = px - lastCullX, mz = pz - lastCullZ;
      if (mx * mx + mz * mz < 2.25) return;
    }
    lastCullX = px;
    lastCullZ = pz;
    lastCullDist = maxDist;
    for (const p of foliagePatches) {
      p.near = (p.cx - px) ** 2 + (p.cz - pz) ** 2 <= (maxDist + p.r) ** 2;
    }
  }

  function plantPatches(scene, geometry, material, matrices, count, name, size = 32) {
    if (!count) return;
    const patches = new Map(), home = [];
    for (let i = 0; i < count; i++) {
      const x = matrices[i * 16 + 12], z = matrices[i * 16 + 14];
      const key = (Math.floor(x / size) + 512) * 1024 + (Math.floor(z / size) + 512);
      let patch = patches.get(key);
      if (!patch) patches.set(key, patch = {near: true, minX: x, maxX: x, minZ: z, maxZ: z});
      patch.minX = Math.min(patch.minX, x);
      patch.maxX = Math.max(patch.maxX, x);
      patch.minZ = Math.min(patch.minZ, z);
      patch.maxZ = Math.max(patch.maxZ, z);
      home.push(patch);
    }
    for (const patch of patches.values()) {
      const {minX, maxX, minZ, maxZ} = patch;
      foliagePatches.push(Object.assign(patch, {cx: (minX + maxX) / 2, cz: (minZ + maxZ) / 2,
        r: Math.hypot(maxX - minX, maxZ - minZ) / 2 + 2}));
    }
    const mesh = new T.InstancedMesh(geometry, material, count);
    mesh.instanceMatrix.array.set(matrices.length > count * 16 ? matrices.subarray(0, count * 16) : matrices);
    mesh.name = name;
    mesh.receiveShadow = true;
    mesh.raycast = () => {};
    scene.add(mesh);
    // Leave room for stems swaying in the wind or bending around Tsuki.
    window.Kit.packCopies(mesh, size / 2, 1, home);
  }

  // Build a rosette, a spire of blue flowers or a single cupped bloom. Local
  // +Z is the sunward side, so we can turn the faces toward the path.
  function borderPlant(kind) {
    const positions = [], colors = [], faces = [];
    const color = new T.Color();
    function point(x, y, z, tint) {
      color.set(tint);
      colors.push(color.r, color.g, color.b);
      return positions.push(x, y, z) / 3 - 1;
    }
    const leaves = kind === 'leaves';
    const root = point(0, 0, 0, '#254e32');
    const stemHeight = kind === 'spire' ? .84 : .67;
    if (!leaves) {
      const up = point(0, stemHeight, .04, '#88a442');
      const left = point(-.012, 0, -.008, '#365930');
      const right = point(.012, 0, -.008, '#365930');
      faces.push(left, right, up, right, root, up, root, left, up);
    }
    // Each leaf has a raised, pale rib. Tilt successive blades out from the stem.
    for (let i = 0; i < (leaves ? 11 : 4); i++) {
      const a = i * 2.4, dx = Math.cos(a), dz = Math.sin(a);
      const h = leaves ? 0 : .08 * i;
      const base = leaves ? root : point(0, h, h * .04 / stemHeight, '#487339');
      const w = i % 2 ? .021 : .048;
      const r = leaves ? .30 - .02 * i : .17;
      const rise = leaves ? .21 + .03 * i : .14;
      const middle = h + rise * .79;
      const l = point(dx * r * .43 - dz * w, middle, dz * r * .43 + dx * w, '#557f32');
      const m = point(dx * r * .38, middle + .032, dz * r * .38, '#a8c347');
      const b = point(dx * r * .43 + dz * w, middle, dz * r * .43 - dx * w, '#719835');
      const tip = point(dx * r, h + rise, dz * r, i % 2 ? '#bfd84e' : '#a5c340');
      faces.push(base, l, m, base, m, b, m, l, tip, m, tip, b);
    }
    if (kind === 'spire') {
      // Small bells climb the stem in a spiral, fading to lilac at the tip.
      for (let i = 0; i < 15; i++) {
        const dx = Math.sin(i * 2.4), dz = Math.cos(i * 2.4);
        const y = .39 + .033 * i, r = .10 - .0044 * i;
        const base = point(0, y - .05, (y - .05) * .04 / stemHeight, '#39308f');
        const l = point(r * (dx - dz * .66), y, .04 + r * (dz + dx * .66), '#504cea');
        const b = point(r * (dx + dz * .66), y, .04 + r * (dz - dx * .66), '#5869ff');
        const tip = point(dx * r * .49, y + .064, .04 + dz * r * .49, '#bbbaff');
        faces.push(base, b, l, base, tip, b, base, l, tip, l, b, tip);
      }
    } else if (!leaves) {
      const poppy = kind === 'poppy';
      const count = poppy ? 6 : 11;
      const rim = poppy ? '#f23925' : kind === 'gold' ? '#f4b334' : '#efe8d9';
      const lip = poppy ? '#ff6d4e' : kind === 'gold' ? '#ffd740' : '#fff9ec';
      // Tilt the whole corolla towards the lane, including the dome of pollen.
      const petal = (a, length, side, depth, tint) => {
        const x = length * Math.cos(a) - side * Math.sin(a);
        const y = length * Math.sin(a) + side * Math.cos(a);
        return point(x, .67 + .8 * y + .6 * depth, .04 - .6 * y + .8 * depth, tint);
      };
      const pollen = petal(0, 0, 0, .046, poppy ? '#52333d' : '#ffdb40');
      const edge = [];
      for (let i = 0; i < count; i++) {
        const a = i * Math.PI * 2 / count;
        const w = poppy ? .078 : .023;
        const length = .133 + .01 * Math.cos(i * 4);
        const cup = poppy ? .061 : -.004;
        const base = petal(a, .012, 0, 0, poppy ? '#8a2034' : '#e4bf7f');
        const l = petal(a, .086, -w, .018, rim);
        const b = petal(a, .086, w, .018, rim);
        const outerL = petal(a, length, -w * .71, cup, lip);
        const outerR = petal(a, length, w * .71, cup, lip);
        const end = petal(a, length + .012, 0, cup - .007, lip);
        faces.push(base, l, b, l, outerL, b, b, outerL, outerR, outerL, end, outerR);
        edge.push(petal(a, .042, 0, .014, poppy ? '#33192b' : '#ef8b16'));
      }
      for (let i = 0; i < count; i++) faces.push(pollen, edge[i], edge[(i + 1) % count]);
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    geometry.setIndex(faces);
    geometry.computeVertexNormals();
    return geometry;
  }

  function borders(scene, height, entrance, paths, meadow, verge, rocks, normalAt, marks = []) {
    const random = window.Play.kit.mulberry(751);
    const beds = {leaves: [], daisy: [], gold: [], spire: [], poppy: []};
    const flowers = ['daisy', 'spire', 'poppy', 'daisy'];
    const species = () => flowers[Math.floor(random() * flowers.length)];
    const posV = new T.Vector3(), scaleV = new T.Vector3();
    const up = new T.Vector3(0, 1, 0), slopeN = new T.Vector3();
    const tiltQ = new T.Quaternion(), spinQ = new T.Quaternion();
    const mat4 = new T.Matrix4();
    function plant(kind, x, z, yaw, scale) {
      if (rocks && rocks.covers(x, z, 0.15)) return;
      const y = height(x, z);
      if (normalAt) {
        normalAt(x, z, slopeN);
      } else {
        slopeN.set(height(x - 0.35, z) - height(x + 0.35, z), 0.7,
          height(x, z - 0.35) - height(x, z + 0.35)).normalize();
      }
      slopeN.lerp(up, 0.55).normalize();
      tiltQ.setFromUnitVectors(up, slopeN);
      spinQ.setFromAxisAngle(up, yaw);
      const sy = scale * (.8 + random() * .4);
      posV.set(x, y - .032, z);
      scaleV.set(scale, sy, scale);
      mat4.compose(posV, tiltQ.multiply(spinQ), scaleV);
      if (kind === 'daisy' && sy < .92 && random() < .63) kind = 'gold';
      const arr = beds[kind], el = mat4.elements;
      for (let k = 0; k < 16; k++) arr.push(el[k]);
    }
    // A pair of curved beds frames the first view. Leave a clear walk to the
    // gate, with the tall flowers behind the low, spilling edge of leaves.
    const dx = Math.cos(entrance.heading), dz = Math.sin(entrance.heading);
    for (const side of [-1, 1]) {
      let kind = species();
      for (let i = 0; i < 62; i++) {
        const along = i * .15 - 8.7;
        if (random() < .24) kind = species();
        for (let row = 0; row < 4; row++) {
          const depth = along + random() * .32;
          const width = 1.37 + (along + 8.7) * .15 + Math.sin(along * 1.6) * .19 + row * .38 + random() * .5;
          const x = entrance.x + dz * depth + dx * side * width;
          const z = entrance.z - dx * depth + dz * side * width;
          const size = .58 + row * .16 + random() * .5;
          plant('leaves', x, z, random() * 6.28, size);
          if (random() < .51) {
            plant(random() < .8 ? kind : species(), x, z, -entrance.heading - side * .8 + random() * 1.8 - .9, size);
          }
        }
      }
    }
    // Smaller drifts along all roads, skipping paths, buildings and junctions.
    const mobile = !!window.Kit.isMobile;
    const roadClump = mobile ? 7 : 11;
    for (const [ax, az, bx, bz] of paths) {
      const length = Math.hypot(bx - ax, bz - az);
      const ux = (bx - ax) / length, uz = (bz - az) / length;
      for (const side of [-1, 1]) {
        for (let d = 1; d < length; d += 1.4 + random() * 2.6) {
          const kind = species();
          for (let i = 0; i < roadClump; i++) {
            const offset = side * (2.05 + random() * 1.42), along = d + random() * 2.4;
            const x = ax + ux * along - uz * offset, z = az + uz * along + ux * offset;
            if (!meadow(x, z)) continue;
            plant('leaves', x, z, random() * 6.28, .65 + random() * .45);
            if (i % 2) {
              const local = x < -36 ? 'spire' : x > 36 ? 'gold' : 'poppy';
              plant(i === 1 || i === 3 ? local : kind, x, z, random() * 6.28, .60 + random() * .55);
            }
          }
        }
      }
    }
    // Banks of lower flowers between the sporadic tall clumps.
    const bankCount = mobile ? 72 : 120;
    for (const side of [-1,1]) {
      for (let i = 0; i < bankCount; i++) {
        const z = 19 + random() * 31;
        if (Math.abs(z - 25.5) < 2.3 || (side < 0 && z > 30 && z < 42)) continue;
        const x = -38 + side * (5.35 + random() * 1.59);
        if (!meadow(x,z)) continue;
        plant('leaves', x,z, random() * 6, .68);
        if (i % 2) plant(i % 3 ? 'daisy' : 'poppy', x,z, random() * 6, .76);
      }
    }
    // Grow the local flowers through the split rails, beyond Tsuki's paws.
    const vergeCount = mobile ? 6 : 9;
    for (const {x,z,yaw} of verge) {
      if (random() < .38) continue;
      const kind = x < -36 ? 'spire' : x > 36 ? 'gold' : 'poppy';
      for (let i = 0; i < vergeCount; i++) {
        const u = x + (random() - .5)*1.02, v = z + (random() - .5)*1.02;
        const scale = .6 + .59*random();
        plant('leaves',u,v,random()*6,scale);
        if (i%2) plant(i === 3 ? 'daisy' : kind,u,v,yaw+random()-.5,scale);
      }
    }
    // Beds of leaves and flowers along the edge of each yard's paving.
    for (const mark of marks) {
      const local = mark.x < -36 ? 'spire' : mark.x > 36 ? 'gold' : 'poppy';
      let kind = species();
      for (let i = 0; i < (mobile ? 1000 : 1500); i++) {
        const across = random() * 20 - 10, along = random() * 20 - 7;
        const x = mark.x + mark.nx * along + mark.nz * across, z = mark.z + mark.nz * along - mark.nx * across;
        const edge = [0, 1, 2, 3, 4, 5, 6, 7].some(k => mark.paved(x + Math.cos(k * Math.PI / 4) * 1.2, z + Math.sin(k * Math.PI / 4) * 1.2));
        if (!edge || !meadow(x, z)) continue;
        if (random() < .1) kind = species();
        plant('leaves', x, z, random() * 6.28, .55 + random() * .35);
        if (random() < .5) plant(random() < .6 ? kind : local, x, z, random() * 6.28, .55 + random() * .4);
      }
    }
    const material = plantMaterial();
    const borderCell = mobile ? 44 : 32;
    for (const [kind, flat] of Object.entries(beds)) {
      plantPatches(scene, borderPlant(kind), material, flat, flat.length / 16, 'Roadside ' + kind, borderCell);
    }
  }

  // Each spray has depth and a visible woody fork. Spherical canopy normal
  // transfer lets the overlapping painted cutouts shade as one lush sunlit volume
  // with cool shadow undersides, backlit translucent leaf glow and breeze flutter.
  const crownTemplates = new Map();
  const crownMaterials = new Map();
  function crownMaterial(amber) {
    const key = !!amber;
    if (crownMaterials.has(key)) return crownMaterials.get(key);
    const { paintedTexture, composeShader } = window.Kit;
    const material = new T.MeshLambertMaterial({
      map: paintedTexture('foliage'),
      color: key ? '#ffd59c' : '#edf2ce',
      side: T.DoubleSide,
      alphaTest: 0.45,
    });
    composeShader(material, 'volumetric-canopy', shader => {
      shader.uniforms.breeze = breeze;
      shader.uniforms.trampleHeading = { value: trampleHeading };
      shader.uniforms.uAmber = { value: key ? 1.0 : 0.0 };
      bindAtmosphere(shader.uniforms);
      shader.vertexShader = `
        attribute vec2 aCanopy;
        uniform float breeze;
        uniform vec4 trampleHeading;
        varying vec3 vWorldPos;
        varying vec3 vCanopyN;
        varying vec2 vCanopy;
      ` + shader.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        vCanopy = aCanopy;
        mat4 _tree = modelMatrix;
        #ifdef USE_INSTANCING
          _tree = modelMatrix * instanceMatrix;
        #endif
        vec3 _wp0 = (_tree * vec4(transformed, 1.0)).xyz;
        float _swayW = smoothstep(0.16, 1.0, aCanopy.x) * (1.0 - trampleHeading.w);
        if (_swayW > 0.001) {
          float _wPhase = dot(_wp0.xz, vec2(0.42, 0.31)) + _wp0.y * 0.65 - breeze * 1.85;
          float _wGust = sin(_wPhase) + 0.45 * cos(_wPhase * 1.7 + 1.1);
          transformed.x += _wGust * 0.072 * _swayW;
          transformed.y += cos(_wPhase * 1.3 + 0.7) * 0.045 * _swayW;
          transformed.z += cos(_wPhase * 0.92 - 0.5) * 0.062 * _swayW;
        }
        vWorldPos = (_tree * vec4(transformed, 1.0)).xyz;
        vCanopyN = normalize(mat3(_tree) * objectNormal);
      `);
      shader.fragmentShader = `
        uniform float uTime;
        uniform float uAmber;
        uniform vec3 uSunDir;
        uniform vec3 uShadowTint;
        uniform vec3 uSunTint;
        uniform vec3 uRimColor;
        uniform vec3 uHazeTint;
        uniform float uDusk;
        varying vec3 vWorldPos;
        varying vec3 vCanopyN;
        varying vec2 vCanopy;
      ` + shader.fragmentShader
        .replace('#include <normal_fragment_begin>', `
          #include <normal_fragment_begin>
          normal = normalize(vNormal);
        `)
        .replace('#include <color_fragment>', `
          #include <color_fragment>
          float _coreAO = 0.80 + 0.22 * smoothstep(0.10, 0.92, vCanopy.x);
          float _domeLift = 0.85 + 0.25 * vCanopy.y;
          diffuseColor.rgb *= _coreAO * _domeLift;
        `)
        .replace('#include <output_fragment>', `
          vec3 _wN = normalize(vCanopyN);
          vec3 _sunD = normalize(uSunDir);
          float _sunDot = dot(_wN, _sunD);
          float _sunWrap = smoothstep(-0.36, 0.72, _sunDot);
          // Soft wrap-diffuse bounce keeps shadowed undersides lush and painterly.
          outgoingLight += diffuseColor.rgb * uShadowTint * (0.17 * (1.0 - _sunWrap) + 0.07 * (1.0 - uDusk * 0.55));
          vec3 _litPop = uAmber > 0.5
            ? mix(vec3(1.0), vec3(1.13, 1.04, 0.86), _sunWrap * (1.0 - uDusk * 0.55))
            : mix(vec3(1.0), vec3(1.13, 1.11, 0.82), _sunWrap * (1.0 - uDusk * 0.65));
          outgoingLight *= mix(uShadowTint, uSunTint * _litPop, smoothstep(0.08, 0.78, _sunWrap));
          // Backlit translucent leaf-glow subsurface scattering + sunlit/moonlit crown rim.
          vec3 _vRay = normalize(vWorldPos - cameraPosition);
          float _backLight = pow(clamp(dot(_vRay, _sunD), 0.0, 1.0), 2.8);
          float _edgeRim = pow(1.0 - clamp(abs(dot(_wN, -_vRay)), 0.0, 1.0), 2.0);
          float _outer = smoothstep(0.20, 0.92, vCanopy.x);
          vec3 _sssTint = uAmber > 0.5 ? vec3(0.56, 0.34, 0.12) : vec3(0.42, 0.52, 0.14);
          outgoingLight += diffuseColor.rgb * _sssTint * uSunTint
            * (_backLight * 0.88 + _edgeRim * 0.42 * _sunWrap) * _outer * (1.0 - uDusk * 0.76);
          float _skyUp = smoothstep(-0.2, 0.85, _wN.y);
          outgoingLight += (uRimColor * (0.26 + 0.58 * _sunWrap) + vec3(0.06, 0.10, 0.18) * _skyUp * (0.55 + 0.75 * uDusk)) * _edgeRim * _outer;
          #include <output_fragment>
        `)
        .replace('#include <fog_fragment>', `
          #ifdef USE_FOG
            float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
            float elevFade = 1.0 - smoothstep(1.5, 22.0, vWorldPos.y) * 0.35;
            vec3 viewRay = normalize(vWorldPos - cameraPosition);
            float sunAlign = pow(max(0.0, dot(viewRay, normalize(uSunDir))), 3.0);
            vec3 horizonHaze = mix(fogColor, uHazeTint, 0.22 + 0.28 * sunAlign);
            gl_FragColor.rgb = mix(gl_FragColor.rgb, horizonHaze, clamp(fogFactor * elevFade, 0.0, 1.0));
          #endif
        `);
    });
    crownMaterials.set(key, material);
    return material;
  }
  function crown(parent, amber) {
    if (crownTemplates.has(amber)) {
      const crown = crownTemplates.get(amber).clone();
      crown.children[0].raycast = () => {};
      parent.add(crown);
      return;
    }
    const { mat, fuse } = window.Kit;
    const random = window.Play.kit.mulberry(amber ? 27 : 41);
    const positions = [], normals = [], uvs = [], canopies = [], indices = [];
    const twig = new T.CylinderGeometry(0.095, 0.2, 1.7, 9);
    const twigs = [];
    const transform = new T.Object3D();
    const up = new T.Vector3(0, 1, 0);
    const centerY = 0.45;
    const pushCard = (cellIdx, px, py, pz, rx, ry, rz, sx, sy) => {
      transform.position.set(px, py, pz);
      transform.rotation.set(rx, ry, rz);
      transform.scale.set(sx, sy, 1);
      transform.updateMatrix();
      const offset = positions.length / 3;
      for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
        const point = new T.Vector3(u - 0.5, v - 0.5, 0).applyMatrix4(transform.matrix);
        positions.push(point.x, point.y, point.z);
        // Spherical canopy normal transfer: radial outward + skyward bias from crown center.
        const dy = point.y - centerY;
        let nx = point.x, ny = dy * 0.88 + 0.72, nz = point.z;
        const nLen = Math.hypot(nx, ny, nz) || 1;
        normals.push(nx / nLen, ny / nLen, nz / nLen);
        uvs.push((cellIdx % 2 + u) / 2, (Math.floor(cellIdx / 2) % 2 + v) / 2);
        const radial = Math.min(1, Math.max(0, (Math.hypot(point.x, dy, point.z) - 0.5) / 2.35));
        const heightT = Math.min(1, Math.max(0, (point.y + 1.05) / 3.7));
        canopies.push(radial, heightT);
      }
      indices.push(offset, offset + 1, offset + 2, offset, offset + 2, offset + 3);
    };
    for (let i = 0; i < 7; i++) {
      const angle = i * 2.39996;
      const reach = i < 5 ? 1.15 : 0.43;
      const x = Math.cos(angle) * reach, z = Math.sin(angle) * reach;
      const y = i < 5 ? random() * 0.7 : 1.2 + random() * 0.3;
      transform.position.set(x * 0.45, y - 0.78, z * 0.45);
      transform.quaternion.setFromUnitVectors(up, new T.Vector3(x, 1.25, z).normalize());
      transform.scale.setScalar(1);
      transform.updateMatrix();
      twigs.push([twig, transform.matrix.clone()]);
      for (let j = 0; j < 2; j++) {
        pushCard(
          i, x, y, z,
          -0.16, angle + j * Math.PI / 2, (random() - 0.5) * 0.3,
          3.5 + random() * 0.45, 2.9 + random() * 0.25,
        );
      }
    }
    // Two domed crown-cap puffs round out the sunlit peak from street and aerial views.
    for (let k = 0; k < 2; k++) {
      const a = k * Math.PI + 0.65;
      pushCard(
        k + 1, Math.cos(a) * 0.32, 1.48 + k * 0.14, Math.sin(a) * 0.32,
        -0.88, a, (random() - 0.5) * 0.25,
        3.15, 2.75,
      );
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new T.Float32BufferAttribute(normals, 3));
    geometry.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
    geometry.setAttribute('aCanopy', new T.Float32BufferAttribute(canopies, 2));
    geometry.setIndex(indices);
    const forks = new T.Mesh(fuse(twigs), mat('#735544'));
    const spray = new T.Mesh(geometry, crownMaterial(amber));
    forks.castShadow = true;
    spray.castShadow = !window.Kit.isMobile;
    const template = new T.Group();
    template.add(forks, spray);
    crownTemplates.set(amber, template);
    crown(parent, amber);
  }
  // Turn the whole paper lantern, from tassel to hook, around its axis.
  // The folded ribs catch light on both sides of the string.
  function paperLantern() {
    const green = '#1e5146', brass = '#ffc464';
    const profile = [
      [0,-1.13,'#b83b23'], [.055,-1.13,'#de5226'], [.022,-.94,'#b23119'],
      [.05,-.91,brass], [.022,-.87,brass], [.022,-.82,green],
      [.16,-.82,green], [.182,-.78,green], [.17,-.757,brass],
    ];
    for (let i = 0; i <= 20; i++) {
      const r = .315 * Math.sqrt(1 - ((i - 10) * .085) ** 2);
      profile.push([r - (i%2 ? .012 : 0), -.75 + i * .031, i%2 ? '#f2b451' : '#ffe18c']);
    }
    profile.push([.17,-.125,brass], [.18,-.10,green], [.17,-.065,green],
      [.02,-.065,green], [.02,0,brass], [0,0,brass]);
    const geo = new T.LatheGeometry(profile.map(([r,y]) => new T.Vector2(r,y)), 16);
    const colors = [];
    for (let i = 0; i < geo.attributes.position.count; i++) {
      colors.push(...new T.Color(profile[i % profile.length][2]).toArray());
    }
    geo.setAttribute('color', new T.Float32BufferAttribute(colors,3));
    return geo;
  }
  function lanterns(group, hooks) {
    const geo = paperLantern();
    const lanterns = new T.InstancedMesh(geo, Kit.toon({vertexColors:true, emissive:'#230e02'}), hooks.length);
    lanterns.name = 'Paper lanterns';
    geo.boundingSphere = new T.Box3().setFromPoints(hooks).expandByScalar(1.2).getBoundingSphere(new T.Sphere());
    lanterns.frustumCulled = true;
    lanterns.castShadow = false;
    lanterns.instanceMatrix.setUsage(T.DynamicDrawUsage);
    group.add(lanterns);
    hooks.forEach((_,i) => lanterns.setColorAt(i, new T.Color(i%2 ? '#ff9966' : '#fff9dc')));
    const pivot = new T.Object3D();
    const dayEmissive = new T.Color('#230e02');
    const duskEmissive = new T.Color('#d97822');
    let hookCX = 0, hookCZ = 0;
    for (let i = 0; i < hooks.length; i++) { hookCX += hooks[i].x; hookCZ += hooks[i].z; }
    if (hooks.length) { hookCX /= hooks.length; hookCZ /= hooks.length; }
    let lastDusk = -1, lanternsInited = false;
    Kit.anim(t => {
      const dusk = (window.Kit.atmosphere && window.Kit.atmosphere.uDusk) ? window.Kit.atmosphere.uDusk.value : 0;
      if (Math.abs(dusk - lastDusk) > 0.002) {
        lastDusk = dusk;
        lanterns.material.emissive.copy(dayEmissive).lerp(duskEmissive, dusk * dusk * 0.85 + dusk * 0.15);
      }
      if (lanternsInited && window.Kit.playerPos) {
        const dx = window.Kit.playerPos.x - hookCX, dz = window.Kit.playerPos.z - hookCZ;
        if (dx * dx + dz * dz > 72 * 72) return;
      }
      lanternsInited = true;
      hooks.forEach((p,i) => {
        pivot.position.copy(p);
        const gust = t * 2.7 - p.x * .53 + p.z * .4;
        pivot.rotation.set(.087 * Math.sin(gust), 0, -.17 - .16 * Math.sin(gust + i * .07));
        pivot.updateMatrix();
        lanterns.setMatrixAt(i, pivot.matrix);
      });
      lanterns.instanceMatrix.needsUpdate = true;
    });
  }

  // Each way out of the fountain square has its own decorations. Bunting leads to
  // the windmill, paper lanterns to Brookside and pinwheels to Workshop Row.
  // No bunting pole stands in a lane to a yard.
  function festival(scene, height, windmillZ, lanes, cross, crossWest, crossEast) {
    const {G, C, S, solids, add, mat, batchScenery, anim, pennants} = Kit;
    const wood = '#764631', gold = '#e6ad4e', green = '#255545';
    const garlands = G(scene);
    const spinners = [], hooks = [];
    // Fold the paper back into a pocket. The inner curl stays in shadow
    // as the bright face of each blade turns through the sun.
    const paper = Kit.toon({vertexColors:true, side:T.DoubleSide});
    const vane = new T.BufferGeometry();
    vane.setAttribute('position', new T.Float32BufferAttribute([
      0,0,.04, -.14,.42,.055, -.32,.89,0, .18,.56,.02, .17,.37,.2, .08,.14,.12,
    ],3));
    vane.setIndex([0,3,1, 1,3,2, 0,5,4, 0,4,3, 3,4,2]);
    vane.computeVertexNormals();
    const spots = [];
    for (let z = -11; z > windmillZ + 9; z -= 11) {
      if ([...lanes, crossWest || crossEast ? cross : Infinity].every(lane => Math.abs(lane - z) > 3)) spots.push({kind:'bunting', x:0, z, dx:1, dz:0, half:4.45});
    }
    for (const x of [-15, -24, -33]) spots.push({kind:'lanterns', x, z:-3, dx:0, dz:1, half:2.7});
    for (const z of [8, 16]) spots.push({kind:'lanterns', x:-50, z, dx:1, dz:0, half:3.6});
    for (const x of [15.5, 22]) spots.push({kind:'pinwheels', x, z:-3, dx:0, dz:1, half:2.8});
    // The cross lane carries the same decorations to the same places.
    if (crossWest) for (const x of [-14, -25, -36]) spots.push({kind:'lanterns', x, z:cross, dx:0, dz:1, half:2.7});
    if (crossEast) for (const x of [14, 25]) spots.push({kind:'pinwheels', x, z:cross, dx:0, dz:1, half:2.8});
    for (const {kind, x, z, dx, dz, half} of spots) {
      const points = [];
      for (const s of [-1,1]) {
        // Stagger each pair a little so the poles don't hide behind each other.
        const px = x + s * (half * dx + .94 * dz), pz = z + s * (half * dz + .94 * dx);
        const py = height(px, pz) - 0.1;
        const top = py + 5.2;
        points.push(new T.Vector3(px, top, pz));
        C(garlands, wood, .065,.12,5.32,px,py + 2.66,pz);
        C(garlands, green, .18,.27,.78,px,py + .39,pz);
        for (const h of [.78,5.03,5.26]) C(garlands, gold, .15,.15,.09,px,py + h,pz);
        S(garlands, gold, .155,px,top + .2,pz);
        solids.push({x:px,z:pz,r:.22});
        if (kind !== 'pinwheels') continue;
        const mount = G(scene,px - .19 * dz,top - .4,pz + .19 * dx,dz ? -Math.PI / 2 : 0);
        const wheel = G(mount);
        spinners.push(wheel);
        for (let j = 0; j < 6; j++) {
          const angle = j * Math.PI / 3;
          add(wheel, vane, mat(j % 2 ? '#e04a33' : '#ffbd28')).rotation.z = angle;
        }
        S(wheel, green,.15,0,0,.08);
        S(wheel, gold,.082,0,0,.207);
        batchScenery(wheel, paper);
      }
      const [a,b] = points;
      if (kind === 'bunting') pennants(garlands,[[...a.toArray(),...b.toArray()]],14,.84,.66);
      if (kind !== 'lanterns') continue;
      const c = new T.QuadraticBezierCurve3(a, new T.Vector3(x, Math.min(a.y, b.y) - 1.5, z), b);
      add(garlands, new T.TubeGeometry(c,26,.027,5),mat(wood));
      const count = Math.round(half * 2.2);
      for (let j = 1; j < count; j++) hooks.push(c.getPoint(j / count));
    }
    batchScenery(garlands);
    lanterns(garlands, hooks);
    anim(t => spinners.forEach((wheel,i) => { wheel.rotation.z = t * (1.4 + i * .12) + Math.sin(t * 2.2 + i) * .26; }));
  }
  // A curled petal also reads as a falling leaf under the elms. Each one
  // starts on a real branch or climbing rose, then tumbles in the crosswind.
  function drift(scene, crowns, arch) {
    const random = Play.kit.mulberry(338);
    const seeds = [];
    function sow(origin, count, spread, palette) {
      for (let i = 0; i < count; i++) {
        const x = origin.x + (random()-.5)*spread;
        const z = origin.z + (random()-.5)*spread;
        const fall = origin.y + (random()-.5)*spread*.32;
        seeds.push({x,z,fall,phase:random(),period:4 + random()*4,scale:.65 + random()*.6,
          tint:palette[i % palette.length]});
      }
    }
    for (const {center} of crowns) {
      sow(center,3,3.2,['#ffc349','#c1c752','#e99743']);
    }
    for (const side of [-1,1]) {
      const rose = arch.localToWorld(new T.Vector3(side * 3.46,4.15,.65));
      sow(rose,11,1.35,['#ffafa0','#fa5d67','#ffdfb6']);
    }
    const petal = new T.BufferGeometry();
    petal.setAttribute('position',new T.Float32BufferAttribute([
      0,0,-.062, -.041,.013,.014, -.025,.026,.054, 0,.014,.046,
      .029,.027,.054, .041,.012,.014, 0,0,.009,
    ],3));
    petal.setIndex([0,1,6, 1,2,6, 2,3,6, 3,4,6, 4,5,6, 5,0,6]);
    petal.computeVertexNormals();
    const material = new T.MeshLambertMaterial({side:T.DoubleSide, emissive:'#361816'});
    const petals = new T.InstancedMesh(petal,material,seeds.length);
    petals.name = 'Petals in the breeze';
    petals.instanceMatrix.setUsage(T.DynamicDrawUsage);
    seeds.forEach(({tint},i) => petals.setColorAt(i,new T.Color(tint)));
    scene.add(petals);
    const pose = new T.Object3D();
    // Soft round sunlit pollen motes floating lazily under the flower arch and sunny verge.
    const moteCount = 42;
    const motes = [];
    const motePos = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i++) {
      const local = new T.Vector3((random() - 0.5) * 14, 0.7 + random() * 3.8, (random() - 0.5) * 16);
      const world = arch.localToWorld(local);
      motes.push({
        x: world.x, y: world.y, z: world.z,
        phase: random() * 6.28,
        speed: 0.35 + random() * 0.50,
      });
      motePos[i * 3] = world.x;
      motePos[i * 3 + 1] = world.y;
      motePos[i * 3 + 2] = world.z;
    }
    const [moteCanvas, mg] = Play.kit.canvasOf(64, 64);
    const mGrad = mg.createRadialGradient(32, 32, 0, 32, 32, 32);
    mGrad.addColorStop(0, 'rgba(255, 244, 195, 0.95)');
    mGrad.addColorStop(0.35, 'rgba(255, 222, 130, 0.38)');
    mGrad.addColorStop(1, 'rgba(255, 210, 110, 0)');
    mg.fillStyle = mGrad;
    mg.fillRect(0, 0, 64, 64);
    const moteGeo = new T.BufferGeometry();
    const moteAttr = new T.Float32BufferAttribute(motePos, 3);
    moteGeo.setAttribute('position', moteAttr);
    const motePoints = new T.Points(moteGeo, new T.PointsMaterial({
      map: Kit.pixelTexture(moteCanvas), color: '#fff2b8',
      size: 0.16, sizeAttenuation: true,
      transparent: true, opacity: 0.62,
      blending: T.AdditiveBlending, depthWrite: false, toneMapped: false,
    }));
    motePoints.name = 'Sunlit motes';
    motePoints.frustumCulled = false;
    motePoints.raycast = () => {};
    scene.add(motePoints);
    Kit.anim(t => {
      const dusk = (window.Kit.atmosphere && window.Kit.atmosphere.uDusk) ? window.Kit.atmosphere.uDusk.value : 0;
      const moteOp = 0.62 * (1 - dusk * 0.82);
      motePoints.material.opacity = moteOp;
      motePoints.visible = moteOp > 0.015;
      seeds.forEach(({x,z,fall,phase,period,scale},i) => {
        const age = (t / period + phase) % 1;
        const spin = age * 15 + i;
        pose.position.set(x + age*2.7 + .37*Math.cos(spin),
          fall - age*4.8 + Math.sin(spin*2)*.078, z + age + .45*Math.sin(spin));
        pose.rotation.set(spin,spin*.73,.8*Math.cos(spin*1.7));
        pose.scale.setScalar(scale * Math.min(1,age*9,(1-age)*7));
        pose.updateMatrix();
        petals.setMatrixAt(i,pose.matrix);
      });
      petals.instanceMatrix.needsUpdate = true;
      if (motePoints.visible) {
        motes.forEach((m, i) => {
          const a = t * m.speed + m.phase;
          moteAttr.setXYZ(
            i,
            m.x + Math.sin(a * 0.7) * 0.65 + Math.cos(a * 0.33) * 0.3,
            m.y + Math.sin(a * 1.1) * 0.35,
            m.z + Math.cos(a * 0.6) * 0.65,
          );
        });
        moteAttr.needsUpdate = true;
      }
    });
  }

  // ---------- tiered meadow ground cover (tall stalks, clover, tiny blooms) ----------

  function buildSeedStalkGeometry() {
    const positions = [], colors = [];
    const tint = new T.Color();
    const tri = (a, b, c, hex) => {
      positions.push(...a, ...b, ...c);
      tint.set(hex);
      for (let k = 0; k < 3; k++) colors.push(tint.r, tint.g, tint.b);
    };
    const rand = window.Play.kit.mulberry(613);
    // 3 slender arching oat/meadow-grass stalks topped with golden seed plumes.
    for (let i = 0; i < 3; i++) {
      const a = i * 2.1 + rand() * 0.5;
      const dx = Math.cos(a), dz = Math.sin(a);
      const px = -dz, pz = dx;
      const bx = dx * (0.04 + rand() * 0.09);
      const bz = dz * (0.04 + rand() * 0.09);
      const h = 0.44 + rand() * 0.32;
      const lean = 0.14 + rand() * 0.14;
      const w0 = 0.015, w1 = 0.010;
      const midX = bx + dx * lean * 0.36, midY = h * 0.56, midZ = bz + dz * lean * 0.36;
      const tipX = bx + dx * lean, tipY = h, tipZ = bz + dz * lean;
      tri([bx - px * w0, 0, bz - pz * w0], [bx + px * w0, 0, bz + pz * w0], [midX - px * w1, midY, midZ - pz * w1], '#4d823d');
      tri([bx + px * w0, 0, bz + pz * w0], [midX + px * w1, midY, midZ + pz * w1], [midX - px * w1, midY, midZ - pz * w1], '#5f9442');
      tri([midX - px * w1, midY, midZ - pz * w1], [midX + px * w1, midY, midZ + pz * w1], [tipX, tipY, tipZ], '#9fc152');
      // Feathery crossed golden seed plume near the arching top.
      const plumeBaseX = bx + dx * lean * 0.72, plumeBaseY = h * 0.80, plumeBaseZ = bz + dz * lean * 0.72;
      const plumeTipX = tipX + dx * 0.07, plumeTipY = tipY + 0.055, plumeTipZ = tipZ + dz * 0.07;
      const pw = 0.036;
      const goldA = i === 1 ? '#f2df8b' : '#e6ca70';
      const goldB = i === 1 ? '#fff0ad' : '#f4df8d';
      tri([plumeBaseX, plumeBaseY, plumeBaseZ], [tipX - px * pw, tipY - 0.01, tipZ - pz * pw], [plumeTipX, plumeTipY, plumeTipZ], goldA);
      tri([plumeBaseX, plumeBaseY, plumeBaseZ], [plumeTipX, plumeTipY, plumeTipZ], [tipX + px * pw, tipY - 0.01, tipZ + pz * pw], goldB);
      tri([plumeBaseX, plumeBaseY, plumeBaseZ], [tipX - dx * pw * 0.7, tipY + 0.015, tipZ - dz * pw * 0.7], [plumeTipX, plumeTipY, plumeTipZ], goldB);
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const norm = geo.attributes.normal;
    const up = new T.Vector3(0, 1, 0), v = new T.Vector3();
    for (let i = 0; i < norm.count; i++) {
      v.fromBufferAttribute(norm, i).lerp(up, 0.72).normalize();
      norm.setXYZ(i, v.x, v.y, v.z);
    }
    return geo;
  }

  function buildCloverTuftGeometry() {
    const positions = [], colors = [];
    const tint = new T.Color();
    const tri = (a, b, c, hex) => {
      positions.push(...a, ...b, ...c);
      tint.set(hex);
      for (let k = 0; k < 3; k++) colors.push(tint.r, tint.g, tint.b);
    };
    const rand = window.Play.kit.mulberry(641);
    for (let i = 0; i < 6; i++) {
      const a = i * 1.08 + rand() * 0.35;
      const r = 0.05 + rand() * 0.22;
      const cx = Math.cos(a) * r, cz = Math.sin(a) * r;
      const h = 0.075 + rand() * 0.095;
      // Short petiole
      tri([cx - 0.008, 0, cz], [cx + 0.008, 0, cz], [cx, h, cz], '#3c743a');
      // 3 rounded clover leaflets around stem top
      const baseAngle = rand() * 6.283;
      const leafCol = i % 2 ? '#4d9246' : '#5da44e';
      const tipCol = i % 2 ? '#7dbb5b' : '#8ec768';
      for (let l = 0; l < 3; l++) {
        const la = baseAngle + l * (Math.PI * 2 / 3);
        const lx = Math.cos(la), lz = Math.sin(la);
        const px = -lz, pz = lx;
        const len = 0.068 + rand() * 0.024;
        const wid = 0.036;
        const midX = cx + lx * len * 0.58, midY = h + 0.012, midZ = cz + lz * len * 0.58;
        const endX = cx + lx * len, endY = h + 0.004, endZ = cz + lz * len;
        tri([cx, h, cz], [midX - px * wid, midY, midZ - pz * wid], [endX, endY, endZ], leafCol);
        tri([cx, h, cz], [endX, endY, endZ], [midX + px * wid, midY, midZ + pz * wid], tipCol);
      }
    }
    // One tiny white clover puff bloom nestled in the tuft
    const fx = 0.04, fy = 0.145, fz = -0.03;
    tri([fx - 0.007, 0, fz], [fx + 0.007, 0, fz], [fx, fy, fz], '#4e8442');
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI * 0.5;
      const dx = Math.cos(a) * 0.038, dz = Math.sin(a) * 0.038;
      tri([fx, fy + 0.022, fz], [fx + dx, fy, fz + dz], [fx - dz * 0.7, fy + 0.008, fz + dx * 0.7], '#fff8e8');
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const norm = geo.attributes.normal;
    const up = new T.Vector3(0, 1, 0), v = new T.Vector3();
    for (let i = 0; i < norm.count; i++) {
      v.fromBufferAttribute(norm, i).lerp(up, 0.80).normalize();
      norm.setXYZ(i, v.x, v.y, v.z);
    }
    return geo;
  }

  function buildMeadowBloomGeometry() {
    const positions = [], colors = [];
    const tint = new T.Color();
    const tri = (a, b, c, hex) => {
      positions.push(...a, ...b, ...c);
      tint.set(hex);
      for (let k = 0; k < 3; k++) colors.push(tint.r, tint.g, tint.b);
    };
    const rand = window.Play.kit.mulberry(677);
    const palettes = [
      ['#ffd858', '#f7b932'], // buttercup
      ['#fffaf0', '#ffd85c'], // chamomile
      ['#9db8f5', '#eef4ff'], // speedwell
      ['#f7a59e', '#ffe0a8'], // blush meadow bloom
    ];
    for (let i = 0; i < 4; i++) {
      const a = i * 1.65 + rand() * 0.5;
      const r = 0.06 + rand() * 0.24;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const h = 0.21 + rand() * 0.21;
      const tipX = x + Math.cos(a) * 0.05, tipZ = z + Math.sin(a) * 0.05;
      tri([x - 0.009, 0, z], [x + 0.009, 0, z], [tipX, h, tipZ], '#528744');
      const [petalCol, centerCol] = palettes[i];
      for (let p = 0; p < 5; p++) {
        const pa = p * (Math.PI * 2 / 5);
        const dx = Math.cos(pa), dz = Math.sin(pa);
        const px = -dz * 0.022, pz = dx * 0.022;
        const rad = 0.052;
        tri(
          [tipX, h + 0.004, tipZ],
          [tipX + dx * rad * 0.65 - px, h + 0.015, tipZ + dz * rad * 0.65 - pz],
          [tipX + dx * rad, h + 0.012, tipZ + dz * rad],
          petalCol,
        );
        tri(
          [tipX, h + 0.004, tipZ],
          [tipX + dx * rad, h + 0.012, tipZ + dz * rad],
          [tipX + dx * rad * 0.65 + px, h + 0.015, tipZ + dz * rad * 0.65 + pz],
          petalCol,
        );
      }
      tri([tipX - 0.018, h + 0.018, tipZ], [tipX + 0.016, h + 0.018, tipZ + 0.014], [tipX + 0.010, h + 0.018, tipZ - 0.016], centerCol);
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const norm = geo.attributes.normal;
    const up = new T.Vector3(0, 1, 0), v = new T.Vector3();
    for (let i = 0; i < norm.count; i++) {
      v.fromBufferAttribute(norm, i).lerp(up, 0.72).normalize();
      norm.setXYZ(i, v.x, v.y, v.z);
    }
    return geo;
  }

  function meadowStalks(scene, fastHeight, terrainNormal, meadow, rocks, town) {
    const uStalkTime = { value: 0 };
    const uTsukiPos = { value: new T.Vector4(0, -100, 0, 0) };
    const stalkMat = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide });
    window.Kit.composeShader(stalkMat, 'tsuki-meadow-stalks', shader => {
      shader.uniforms.ripple = ripple;
      shader.uniforms.uStalkTime = uStalkTime;
      shader.uniforms.uTsukiPos = uTsukiPos;
      shader.uniforms.trampleBody = { value: trampleBody };
      shader.uniforms.trampleHeading = { value: trampleHeading };
      bindAtmosphere(shader.uniforms);
      shader.vertexShader = `
        uniform float uStalkTime;
        uniform vec4 uTsukiPos;
        uniform vec4 trampleBody;
        uniform vec4 trampleHeading;
        varying float vStalkT;
        varying float vCrush;
        varying float vGust;
        varying vec3 vWorldPos;
      ` + RIPPLE + shader.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        #ifdef USE_INSTANCING
          mat3 instM = mat3(instanceMatrix);
          vec3 baseW = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          vec3 vertW = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
          float h = max(0.0, position.y * length(instM[1]));
        #else
          mat3 instM = mat3(1.0);
          vec3 baseW = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          vec3 vertW = (modelMatrix * vec4(transformed, 1.0)).xyz;
          float h = max(0.0, position.y);
        #endif
        vStalkT = clamp(h / 0.55, 0.0, 1.0);
        vCrush = 0.0;
        vGust = 0.0;
        vWorldPos = vertW;
        if (h > 0.004) {
          float motionMask = 1.0 - trampleHeading.w;
          float gust = sin(dot(baseW.xz, vec2(0.46, 0.27)) - uStalkTime * 1.65)
            + 0.38 * sin(dot(baseW.xz, vec2(-0.22, 0.54)) - uStalkTime * 2.4);
          vGust = clamp(gust * 0.35 + 0.5, 0.0, 1.0) * smoothstep(0.08, 0.45, h);
          float swayAmt = min(h, 0.68);
          vec2 windDisp = vec2(0.86, 0.50) * ((gust + 0.32) * swayAmt * swayAmt * 0.29 * motionMask);

          vec3 activeDog = uTsukiPos.w > 0.5 ? uTsukiPos.xyz : trampleBody.xyz;
          vec2 diff = baseW.xz - activeDog.xz;
          float d2 = dot(diff, diff);
          float pushR = 0.96;
          vec2 pushXZ = vec2(0.0);
          float dropY = 0.0;
          if (d2 < pushR * pushR && abs(activeDog.y - baseW.y) < 0.95) {
            float d = sqrt(d2);
            float c = 1.0 - smoothstep(pushR * 0.25, pushR, d);
            vCrush = c;
            vec2 dir = d > 0.02 ? diff / d : vec2(1.0, 0.0);
            float bend = c * 1.28;
            windDisp *= (1.0 - c * 0.8);
            dropY = max(h * (cos(bend) - 1.0), -max(0.0, h - 0.03));
            pushXZ = dir * (h * sin(bend));
          }
          vec3 hop = rippleHop(baseW.xz);
          vGust += 2.0 * hop.y;
          vec3 worldDelta = vec3(windDisp.x + pushXZ.x, dropY, windDisp.y + pushXZ.y) + hop * h * vec3(.4, .2, .4);
          vWorldPos = vertW + worldDelta;
          vec3 c0 = instM[0], c1 = instM[1], c2 = instM[2];
          transformed += vec3(
            dot(worldDelta, c0) / max(dot(c0, c0), 0.00001),
            dot(worldDelta, c1) / max(dot(c1, c1), 0.00001),
            dot(worldDelta, c2) / max(dot(c2, c2), 0.00001)
          );
        }
      `);
      shader.fragmentShader = `
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uShadowTint;
        uniform vec3 uSunTint;
        uniform vec3 uRimColor;
        uniform vec3 uHazeTint;
        uniform float uDusk;
        varying float vStalkT;
        varying float vCrush;
        varying float vGust;
        varying vec3 vWorldPos;
      ` + shader.fragmentShader
        .replace('#include <color_fragment>', `
          #include <color_fragment>
          diffuseColor.rgb *= 1.0 + vGust * 0.14 * (1.0 - vCrush) * (1.0 - uDusk * 0.55);
          diffuseColor.rgb *= 1.0 - vCrush * 0.18;
        `)
        .replace('#include <normal_fragment_begin>', BLADE_NORMAL)
        .replace('#include <output_fragment>', `
          vec3 _dl = reflectedLight.directDiffuse;
          float _lit = clamp((_dl.r + _dl.g + _dl.b) / max(0.001, (diffuseColor.r + diffuseColor.g + diffuseColor.b) * 0.65), 0.0, 1.0);
          float _litMix = smoothstep(0.12, 0.76, _lit);
          outgoingLight *= mix(uShadowTint, uSunTint, _litMix);
          vec3 _vRay = normalize(vWorldPos - cameraPosition);
          float _sunBack = pow(clamp(dot(_vRay, normalize(uSunDir)), 0.0, 1.0), 2.8);
          outgoingLight += diffuseColor.rgb * uSunTint * (_sunBack * 0.28 * vStalkT * (1.0 - uDusk * 0.78));
          outgoingLight += uRimColor * (0.14 * vStalkT * (0.35 + 0.65 * _litMix));
          vec2 _cUv = vWorldPos.xz * 0.022 + vec2(uTime * 0.014, uTime * 0.008);
          float _cw1 = sin(_cUv.x * 2.1 + sin(_cUv.y * 1.7)) * 0.5 + 0.5;
          float _cw2 = cos(_cUv.x * 1.1 - _cUv.y * 2.3 + 1.4) * 0.5 + 0.5;
          float _cld = smoothstep(0.38, 0.86, _cw1 * 0.6 + _cw2 * 0.4);
          outgoingLight *= 1.0 - _cld * 0.12 * (1.0 - uDusk * 0.72) * (0.35 + 0.65 * _lit);
          #include <output_fragment>
        `)
        .replace('#include <fog_fragment>', `
          #ifdef USE_FOG
            float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
            float elevFade = 1.0 - smoothstep(1.5, 22.0, vWorldPos.y) * 0.35;
            vec3 viewRay = normalize(vWorldPos - cameraPosition);
            float sunAlign = pow(max(0.0, dot(viewRay, normalize(uSunDir))), 3.0);
            vec3 horizonHaze = mix(fogColor, uHazeTint, 0.22 + 0.28 * sunAlign);
            gl_FragColor.rgb = mix(gl_FragColor.rgb, horizonHaze, clamp(fogFactor * elevFade, 0.0, 1.0));
          #endif
        `);
    });

    const bounds = town || { x: 0, z: -12, rx: 108, rz: 62 };
    const rand = window.Play.kit.mulberry(829);
    const up = new T.Vector3(0, 1, 0), slopeN = new T.Vector3();
    const tiltQ = new T.Quaternion(), spinQ = new T.Quaternion();
    const posV = new T.Vector3(), scaleV = new T.Vector3(), mat4 = new T.Matrix4();

    const sampleNormal = (x, z, out) => {
      if (terrainNormal) return terrainNormal(x, z, out);
      return out.set(
        fastHeight(x - 0.35, z) - fastHeight(x + 0.35, z), 0.7,
        fastHeight(x, z - 0.35) - fastHeight(x, z + 0.35),
      ).normalize();
    };

    const isClear = (x, z) => {
      if (Math.abs(x - bounds.x) > bounds.rx * 0.94 || Math.abs(z - bounds.z) > bounds.rz * 0.94) return false;
      if (meadow && !meadow(x, z)) return false;
      if (rocks && rocks.covers && rocks.covers(x, z, 0.78)) return false;
      if (meadow) {
        // Check a 0.75m safety halo so stalks/clover never poke through curbs, paving, or buildings.
        if (!meadow(x + 0.75, z) || !meadow(x - 0.75, z) || !meadow(x, z + 0.75) || !meadow(x, z - 0.75)) {
          return false;
        }
      }
      const y = fastHeight(x, z);
      if (y < -1.35) return false;
      sampleNormal(x, z, slopeN);
      return slopeN.y >= 0.85;
    };

    const sunnyPatch = (x, z) =>
      Math.sin(x * 0.14 + Math.cos(z * 0.11) * 1.4) * Math.cos(z * 0.13 - x * 0.06)
      + 0.45 * Math.sin(x * 0.29 - z * 0.24 + 1.2);

    const buildLayer = (name, geo, targetCount, patchThreshold, minScale, maxScale, tallMin, tallMax) => {
      const mats = new Float32Array(targetCount * 16);
      let count = 0;
      const maxAttempts = targetCount * 12;
      for (let i = 0; i < maxAttempts && count < targetCount; i++) {
        // Favor sunny front & pond meadows on ~25% of draws so arrival & pond views feel rich.
        let x, z;
        if (i % 4 === 0) {
          x = -32 + rand() * 72;
          z = 8 + rand() * 36;
        } else {
          x = bounds.x + (rand() * 2 - 1) * bounds.rx * 0.93;
          z = bounds.z + (rand() * 2 - 1) * bounds.rz * 0.93;
        }
        if (sunnyPatch(x, z) < patchThreshold) continue;
        if (!isClear(x, z)) continue;
        const y = fastHeight(x, z);
        // slopeN was already populated by isClear(x, z)
        slopeN.lerp(up, 0.55).normalize();
        tiltQ.setFromUnitVectors(up, slopeN);
        spinQ.setFromAxisAngle(up, rand() * 6.283);
        const s = minScale + rand() * (maxScale - minScale);
        const sy = s * (tallMin + rand() * (tallMax - tallMin));
        posV.set(x, y - 0.028, z);
        scaleV.set(s, sy, s);
        mat4.compose(posV, tiltQ.multiply(spinQ), scaleV);
        mats.set(mat4.elements, count * 16);
        count++;
      }
      if (!count) return null;
      plantPatches(scene, geo, stalkMat, mats, count, name, 56);
      return count;
    };

    const mobile = !!window.Kit.isMobile;
    const sBoost = mobile ? 1.08 : 1;
    const cBoost = mobile ? 1.10 : 1;
    buildLayer('Meadow seed stalks', buildSeedStalkGeometry(), mobile ? 560 : 1150, 0.08, 0.85 * sBoost, 1.32 * sBoost, 0.88, 1.24);
    buildLayer('Meadow clover tufts', buildCloverTuftGeometry(), mobile ? 520 : 1050, -0.18, 0.88 * cBoost, 1.38 * cBoost, 0.85, 1.18);
    buildLayer('Meadow tiny wildflowers', buildMeadowBloomGeometry(), mobile ? 400 : 820, 0.02, 0.85 * sBoost, 1.30 * sBoost, 0.88, 1.22);

    return {
      update(t, tsukiPos) {
        uStalkTime.value = t || 0;
        if (tsukiPos && tsukiPos.x !== undefined) {
          uTsukiPos.value.set(tsukiPos.x, tsukiPos.y ?? 0, tsukiPos.z, 1.0);
        }
      },
    };
  }

  // ---------- fireflies (warm-amber additive circular glow particles) ----------

  function fireflies(scene, fastHeight, POND, entrance, marks) {
    const rand = window.Play.kit.mulberry(917);
    const pond = POND || { x: -12, z: 35, r: 3.4 };
    const gate = entrance || { x: 0, z: 21, heading: 1.18 };
    const list = Array.isArray(marks) ? marks : [];
    const seeds = [];
    const pushFly = (x, z, minLift, maxLift, minYFloor) => {
      const ground = fastHeight ? fastHeight(x, z) : 0;
      const baseY = Math.max(ground, minYFloor ?? -Infinity) + minLift + rand() * (maxLift - minLift);
      seeds.push({
        x, y: baseY, z,
        phase: rand() * 6.283,
        speed: 0.36 + rand() * 0.44,
        radXZ: 0.42 + rand() * 0.95,
        radY: 0.22 + rand() * 0.48,
        size: 0.28 + rand() * 0.24,
        pulseFreq: 1.45 + rand() * 1.9,
        warmShift: rand(),
      });
    };

    // 1. Duck Pond rim & overhanging reeds (~30)
    for (let i = 0; i < 30; i++) {
      const a = rand() * 6.283;
      const r = pond.r * (0.35 + rand() * 1.15);
      pushFly(pond.x + Math.cos(a) * r, pond.z + Math.sin(a) * r, 0.38, 2.05, 0.0);
    }
    // 2. Mill Brook banks, waterfall mist & Mill Bridge (~32)
    for (let i = 0; i < 32; i++) {
      const z = 14.5 + rand() * 29.0;
      const x = -38 + (rand() - 0.5) * 11.5;
      pushFly(x, z, 0.45, 2.35, -1.5);
    }
    // 3. Welcome arch entrance & opening flower borders (~26)
    const entCos = Math.cos(gate.heading), entSin = Math.sin(gate.heading);
    for (let i = 0; i < 26; i++) {
      const along = -6.5 + rand() * 14.5;
      const across = (rand() - 0.5) * 11.5;
      const x = gate.x + entSin * along + entCos * across;
      const z = gate.z - entCos * along + entSin * across;
      pushFly(x, z, 0.55, 2.55);
    }
    // 4. Main Square, Heron Fountain & surrounding benches (~14)
    for (let i = 0; i < 14; i++) {
      const a = rand() * 6.283;
      const r = 2.6 + rand() * 8.2;
      pushFly(Math.cos(a) * r, Math.sin(a) * r, 0.65, 2.6);
    }
    // 5. Courtyard herbs & hero landmarks/lanterns (~50)
    if (list.length) {
      const targetLandmarkFlies = 50;
      for (let i = 0; i < targetLandmarkFlies; i++) {
        const m = list[i % list.length];
        const anchorX = (i % 2 === 0 && m.sx !== undefined) ? m.sx : m.x;
        const anchorZ = (i % 2 === 0 && m.sz !== undefined) ? m.sz : m.z;
        const a = rand() * 6.283;
        const r = 1.6 + rand() * 5.6;
        pushFly(anchorX + Math.cos(a) * r, anchorZ + Math.sin(a) * r, 0.55, 2.65);
      }
    }

    const count = seeds.length;
    const posArr = new Float32Array(count * 3);
    const phaseArr = new Float32Array(count * 4);
    const styleArr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const s = seeds[i];
      posArr[i * 3] = s.x;
      posArr[i * 3 + 1] = s.y;
      posArr[i * 3 + 2] = s.z;
      phaseArr[i * 4] = s.phase;
      phaseArr[i * 4 + 1] = s.speed;
      phaseArr[i * 4 + 2] = s.radXZ;
      phaseArr[i * 4 + 3] = s.radY;
      styleArr[i * 3] = s.size;
      styleArr[i * 3 + 1] = s.pulseFreq;
      styleArr[i * 3 + 2] = s.warmShift;
    }

    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(posArr, 3));
    geo.setAttribute('aPhase', new T.Float32BufferAttribute(phaseArr, 4));
    geo.setAttribute('aStyle', new T.Float32BufferAttribute(styleArr, 3));

    const uniforms = {
      uTime: { value: 0 },
      uDusk: { value: (window.Kit.atmosphere && window.Kit.atmosphere.uDusk) ? window.Kit.atmosphere.uDusk.value : 0 },
      uReduced: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
    };

    const material = new T.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      toneMapped: false,
      vertexShader: `
        attribute vec4 aPhase;
        attribute vec3 aStyle;
        uniform float uTime;
        uniform float uDusk;
        uniform float uReduced;
        uniform float uPixelRatio;
        varying float vAlpha;
        varying vec3 vColor;
        void main() {
          float mt = uTime * (1.0 - uReduced * 0.85);
          float a = mt * aPhase.y + aPhase.x;
          vec3 drift = vec3(
            sin(a * 0.73) * aPhase.z + cos(a * 0.41 + 1.3) * aPhase.z * 0.42,
            sin(a * 1.12 + 0.7) * aPhase.w + cos(a * 0.53) * aPhase.w * 0.34,
            cos(a * 0.67 + 2.1) * aPhase.z + sin(a * 0.37) * aPhase.z * 0.42
          );
          vec3 pos = position + drift;
          vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          float dist = max(-mvPosition.z, 1.0);

          // Early drifters wake gently in Golden Hour (~0.38); full swarm glows at Dusk (1.0).
          float earlyThreshold = 0.05 + fract(aPhase.x * 1.37) * 0.46;
          float duskRamp = smoothstep(earlyThreshold, earlyThreshold + 0.30, uDusk);
          float globalDusk = smoothstep(0.05, 0.30, uDusk) * (0.56 + 0.44 * smoothstep(0.30, 0.92, uDusk));
          float pulseWave = 0.5 + 0.5 * sin(uTime * aStyle.y + aPhase.x * 3.7);
          float pulse = mix(0.32 + 0.68 * pow(pulseWave, 1.9), 0.84, uReduced);
          float distFade = 1.0 - smoothstep(46.0, 115.0, dist);
          vAlpha = duskRamp * globalDusk * pulse * distFade;
          vColor = mix(vec3(1.0, 0.72, 0.22), vec3(1.0, 0.93, 0.52), aStyle.z);
          float sizePulse = 0.82 + 0.38 * pulse;
          gl_PointSize = clamp(aStyle.x * sizePulse * uPixelRatio * (245.0 / dist), 5.0, 48.0);
        }
      `,
      fragmentShader: `
        varying float vAlpha;
        varying vec3 vColor;
        void main() {
          vec2 uv = gl_PointCoord - vec2(0.5);
          float d = length(uv) * 2.0;
          if (d > 1.0) discard;
          float core = exp(-d * d * 9.0);
          float halo = pow(max(0.0, 1.0 - d), 2.1) * 0.82;
          float glow = (core * 1.25 + halo) * vAlpha;
          if (glow < 0.004) discard;
          vec3 col = mix(vColor, vec3(1.0, 0.99, 0.90), core * 0.78);
          gl_FragColor = vec4(col * glow, min(1.0, glow));
        }
      `,
    });

    const points = new T.Points(geo, material);
    points.name = 'Fireflies';
    points.raycast = () => {};
    points.frustumCulled = false;
    points.renderOrder = 5;
    points.visible = uniforms.uDusk.value >= 0.05;
    scene.add(points);

    return {
      update(t, duskFactor, reducedMotion) {
        const dusk = duskFactor !== undefined
          ? duskFactor
          : ((window.Kit.atmosphere && window.Kit.atmosphere.uDusk) ? window.Kit.atmosphere.uDusk.value : 0);
        uniforms.uTime.value = t || 0;
        uniforms.uDusk.value = dusk;
        uniforms.uReduced.value = reducedMotion ? 1.0 : 0.0;
        uniforms.uPixelRatio.value = Math.min(window.devicePixelRatio || 1, 2);
        points.visible = dusk >= 0.05;
      },
    };
  }

  return { plantGeometry, plantMaterial, bindFoliageTrample, plantPatches, cullFoliage, crown, borders, paperLantern, festival, drift, meadowStalks, fireflies, trample, trampleBurst, bark, rippleTime };
})();
