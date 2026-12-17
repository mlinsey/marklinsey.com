// Meshes for the meadow. Grass and wildflower stems share the same breeze and
// instance transform, so a flower head stays attached as the patch moves.
window.TsukiGarden = (() => {
  'use strict';
  const T = window.THREE;
  const breeze = { value: 0 };
  window.Kit.anim(time => { breeze.value = time; });

  const MAX_STAMPS = 28;
  const trampleBody = new T.Vector4(0, -100, 0, 0.86);
  const trampleHeading = new T.Vector4(0, -1, 1, 0);
  const tramplePos = Array.from({ length: MAX_STAMPS }, () => new T.Vector4(0, -100, 0, 0));
  const trampleFlow = Array.from({ length: MAX_STAMPS }, () => new T.Vector4(0, -1, 0.82, 0));
  let stampCursor = 0;
  let lastStampX = NaN, lastStampZ = NaN;
  let wasGrounded = true;

  function addStamp(x, y, z, fwdX, fwdZ, strength, radius) {
    tramplePos[stampCursor].set(x, y, z, strength);
    trampleFlow[stampCursor].set(fwdX, fwdZ, radius, 0);
    stampCursor = (stampCursor + 1) % MAX_STAMPS;
    lastStampX = x;
    lastStampZ = z;
  }

  function trampleBurst(x, y, z, fwdX, fwdZ, strength = 1.25, radius = 1.04) {
    addStamp(x, y, z, fwdX, fwdZ, strength, radius);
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
  }

  function trampleState() {
    let activeStamps = 0, maxStrength = 0;
    const stamps = [];
    for (let i = 0; i < MAX_STAMPS; i++) {
      const s = tramplePos[i];
      if (s.w > 0.01) {
        activeStamps++;
        if (s.w > maxStrength) maxStrength = s.w;
        stamps.push({ x: s.x, y: s.y, z: s.z, strength: s.w, radius: trampleFlow[i].z });
      }
    }
    return {
      activeStamps,
      maxStrength,
      body: { x: trampleBody.x, y: trampleBody.y, z: trampleBody.z, radius: trampleBody.w },
      stamps,
    };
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

  let sharedPlantMaterial = null;
  function plantMaterial() {
    if (sharedPlantMaterial) return sharedPlantMaterial;
    const material = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide });
    material.customProgramCacheKey = () => 'tsuki-plant';
    material.onBeforeCompile = shader => {
      shader.uniforms.breeze = breeze;
      shader.uniforms.uTime = window.Kit.atmosphere.uTime;
      shader.uniforms.uSunDir = window.Kit.atmosphere.uSunDir;
      shader.uniforms.trampleBody = { value: trampleBody };
      shader.uniforms.trampleHeading = { value: trampleHeading };
      shader.uniforms.tramplePos = { value: tramplePos };
      shader.uniforms.trampleFlow = { value: trampleFlow };
      shader.vertexShader = `
        uniform float breeze;
        uniform vec4 trampleBody;
        uniform vec4 trampleHeading;
        uniform vec4 tramplePos[${MAX_STAMPS}];
        uniform vec4 trampleFlow[${MAX_STAMPS}];
        varying float vCrush;
        varying float vGust;
        varying float vBladeT;
        varying vec3 vWorldPos;
      ` + shader.vertexShader.replace('#include <begin_vertex>', `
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
          vec3 worldDelta = vec3(windDisp.x + pushXZ.x, dropY, windDisp.y + pushXZ.y);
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
          diffuseColor.rgb *= 1.0 + vGust * 0.17 * (1.0 - vCrush);
          diffuseColor.rgb *= 1.0 - vCrush * 0.22;
        `)
        .replace('#include <output_fragment>', `
          vec3 _dl = reflectedLight.directDiffuse;
          float _lit = clamp((_dl.r + _dl.g + _dl.b) / max(0.001, (diffuseColor.r + diffuseColor.g + diffuseColor.b) * 0.65), 0.0, 1.0);
          outgoingLight *= mix(vec3(0.78, 0.88, 1.05), vec3(1.06, 1.02, 0.92), smoothstep(0.12, 0.75, _lit));
          vec2 _cUv = vWorldPos.xz * 0.022 + vec2(uTime * 0.014, uTime * 0.008);
          float _cw1 = sin(_cUv.x * 2.1 + sin(_cUv.y * 1.7)) * 0.5 + 0.5;
          float _cw2 = cos(_cUv.x * 1.1 - _cUv.y * 2.3 + 1.4) * 0.5 + 0.5;
          float _cld = smoothstep(0.38, 0.86, _cw1 * 0.6 + _cw2 * 0.4);
          outgoingLight *= 1.0 - _cld * 0.13 * 0.85 * (0.35 + 0.65 * _lit);
          #include <output_fragment>
        `)
        .replace('#include <fog_fragment>', `
          #ifdef USE_FOG
            float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
            float elevFade = 1.0 - smoothstep(1.5, 22.0, vWorldPos.y) * 0.35;
            vec3 viewRay = normalize(vWorldPos - cameraPosition);
            float sunAlign = pow(max(0.0, dot(viewRay, uSunDir)), 3.0);
            vec3 horizonHaze = mix(fogColor, vec3(0.97, 0.91, 0.78), 0.22 + 0.28 * sunAlign);
            gl_FragColor.rgb = mix(gl_FragColor.rgb, horizonHaze, clamp(fogFactor * elevFade, 0.0, 1.0));
          #endif
        `);
    };
    sharedPlantMaterial = material;
    return material;
  }

  function bindFoliageTrample(material) {
    return window.Kit.composeShader(material, 'foliage-trample', shader => {
      shader.uniforms.trampleBody = { value: trampleBody };
      shader.uniforms.trampleHeading = { value: trampleHeading };
      shader.uniforms.tramplePos = { value: tramplePos };
      shader.uniforms.trampleFlow = { value: trampleFlow };
      shader.vertexShader = `
        uniform vec4 trampleBody;
        uniform vec4 trampleHeading;
        uniform vec4 tramplePos[${MAX_STAMPS}];
        uniform vec4 trampleFlow[${MAX_STAMPS}];
        varying float vCrush;
      ` + shader.vertexShader.replace('#include <begin_vertex>', `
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
        vCrush = 0.0;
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

        crush = min(crush, 1.0);
        vCrush = crush;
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
      `);
      shader.fragmentShader = 'varying float vCrush;\n' + shader.fragmentShader.replace('#include <color_fragment>', `
        #include <color_fragment>
        diffuseColor.rgb *= 1.0 - vCrush * 0.16;
      `);
    });
  }

  // Give each patch its own origin. Three r149 can then cull it using a
  // shared local bounding sphere, including from the atlas.
  function plantPatches(scene, geometry, material, matrices, name) {
    const cells = new Map(), size = 32;
    const local = new T.Vector3();
    for (const matrix of matrices) {
      local.setFromMatrixPosition(matrix);
      const key = Math.floor(local.x / size) + ',' + Math.floor(local.z / size);
      if (!cells.has(key)) cells.set(key, {bounds:new T.Box3(), plants:[]});
      const {bounds,plants} = cells.get(key);
      bounds.expandByPoint(local);
      plants.push(matrix);
    }
    const sphere = geometry.boundingSphere = new T.Sphere();
    for (const {bounds,plants} of cells.values()) {
      const mesh = new T.InstancedMesh(geometry, material, plants.length);
      bounds.getCenter(mesh.position);
      // Leave room for tall stems, flower heads and motion in the wind.
      sphere.radius = Math.max(sphere.radius, mesh.position.distanceTo(bounds.max) + 2);
      plants.forEach((matrix,i) => {
        local.setFromMatrixPosition(matrix).sub(mesh.position);
        mesh.setMatrixAt(i, matrix.setPosition(local));
      });
      mesh.name = name;
      mesh.frustumCulled = mesh.receiveShadow = true;
      scene.add(mesh);
    }
  }

  function plantPatchesFlat(scene, geometry, material, matArray, count, name) {
    if (!count) return;
    const cells = new Map(), size = 32;
    for (let i = 0; i < count; i++) {
      const off = i * 16;
      const x = matArray[off + 12], y = matArray[off + 13], z = matArray[off + 14];
      const key = (Math.floor(x / size) + 512) * 1024 + (Math.floor(z / size) + 512);
      let cell = cells.get(key);
      if (!cell) {
        cell = { minX: x, maxX: x, minY: y, maxY: y, minZ: z, maxZ: z, indices: [] };
        cells.set(key, cell);
      } else {
        if (x < cell.minX) cell.minX = x; else if (x > cell.maxX) cell.maxX = x;
        if (y < cell.minY) cell.minY = y; else if (y > cell.maxY) cell.maxY = y;
        if (z < cell.minZ) cell.minZ = z; else if (z > cell.maxZ) cell.maxZ = z;
      }
      cell.indices.push(i);
    }
    const sphere = geometry.boundingSphere || (geometry.boundingSphere = new T.Sphere());
    for (const cell of cells.values()) {
      const n = cell.indices.length;
      const mesh = new T.InstancedMesh(geometry, material, n);
      const cx = (cell.minX + cell.maxX) * 0.5;
      const cy = (cell.minY + cell.maxY) * 0.5;
      const cz = (cell.minZ + cell.maxZ) * 0.5;
      mesh.position.set(cx, cy, cz);
      const hx = cell.maxX - cx, hy = cell.maxY - cy, hz = cell.maxZ - cz;
      const r = Math.sqrt(hx * hx + hy * hy + hz * hz) + 2;
      if (r > sphere.radius) sphere.radius = r;
      const dst = mesh.instanceMatrix.array;
      const indices = cell.indices;
      for (let i = 0; i < n; i++) {
        const srcOff = indices[i] * 16, dstOff = i * 16;
        for (let k = 0; k < 12; k++) dst[dstOff + k] = matArray[srcOff + k];
        dst[dstOff + 12] = matArray[srcOff + 12] - cx;
        dst[dstOff + 13] = matArray[srcOff + 13] - cy;
        dst[dstOff + 14] = matArray[srcOff + 14] - cz;
        dst[dstOff + 15] = matArray[srcOff + 15];
      }
      mesh.instanceMatrix.needsUpdate = true;
      mesh.name = name;
      mesh.frustumCulled = mesh.receiveShadow = true;
      scene.add(mesh);
    }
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
        faces.push(base, l, b, base, b, tip, base, tip, l, l, tip, b);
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

  function borders(scene, height, entrance, paths, meadow, verge, rocks, normalAt) {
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
    for (const [ax, az, bx, bz] of paths) {
      const length = Math.hypot(bx - ax, bz - az);
      const ux = (bx - ax) / length, uz = (bz - az) / length;
      for (const side of [-1, 1]) {
        for (let d = 1; d < length; d += 1.4 + random() * 2.6) {
          const kind = species();
          for (let i = 0; i < 11; i++) {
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
    for (const side of [-1,1]) {
      for (let i = 0; i < 120; i++) {
        const z = 19 + random() * 31;
        if (Math.abs(z - 25.5) < 2.3 || (side < 0 && z > 30 && z < 42)) continue;
        const x = -38 + side * (5.35 + random() * 1.59);
        if (!meadow(x,z)) continue;
        plant('leaves', x,z, random() * 6, .68);
        if (i % 2) plant(i % 3 ? 'daisy' : 'poppy', x,z, random() * 6, .76);
      }
    }
    // Grow the local flowers through the split rails, beyond Tsuki's paws.
    for (const {x,z,yaw} of verge) {
      if (random() < .38) continue;
      const kind = x < -36 ? 'spire' : x > 36 ? 'gold' : 'poppy';
      for (let i = 0; i < 9; i++) {
        const u = x + (random() - .5)*1.02, v = z + (random() - .5)*1.02;
        const scale = .6 + .59*random();
        plant('leaves',u,v,random()*6,scale);
        if (i%2) plant(i === 3 ? 'daisy' : kind,u,v,yaw+random()-.5,scale);
      }
    }
    const material = plantMaterial();
    for (const [kind, flat] of Object.entries(beds)) {
      plantPatchesFlat(scene, borderPlant(kind), material, flat, flat.length / 16, 'Roadside ' + kind);
    }
  }

  // Each spray has depth and a visible woody fork. Painted cutouts overlap
  // at different angles so the crown has a silhouette from every street.
  const crownTemplates = new Map();
  function crown(parent, amber) {
    if (crownTemplates.has(amber)) {
      parent.add(crownTemplates.get(amber).clone());
      return;
    }
    const { paintedTexture, mat } = window.Kit;
    const random = window.Play.kit.mulberry(amber ? 27 : 41);
    const positions = [], uvs = [], indices = [];
    const twig = new T.CylinderGeometry(0.095, 0.2, 1.7, 9);
    const forks = new T.InstancedMesh(twig, mat('#735544'), 7);
    twig.boundingSphere = new T.Sphere(new T.Vector3(), 2.5);
    forks.frustumCulled = true;
    const transform = new T.Object3D();
    const up = new T.Vector3(0, 1, 0);
    for (let i = 0; i < 7; i++) {
      const angle = i * 2.39996;
      const reach = i < 5 ? 1.15 : 0.43;
      const x = Math.cos(angle) * reach, z = Math.sin(angle) * reach;
      const y = i < 5 ? random() * 0.7 : 1.2 + random() * 0.3;
      transform.position.set(x * 0.45, y - 0.78, z * 0.45);
      transform.quaternion.setFromUnitVectors(up, new T.Vector3(x, 1.25, z).normalize());
      transform.scale.setScalar(1);
      transform.updateMatrix();
      forks.setMatrixAt(i, transform.matrix);
      for (let j = 0; j < 2; j++) {
        transform.position.set(x, y, z);
        transform.rotation.set(-0.16, angle + j * Math.PI / 2, (random() - 0.5) * 0.3);
        transform.scale.set(3.5 + random() * 0.45, 2.9 + random() * 0.25, 1);
        transform.updateMatrix();
        const offset = positions.length / 3;
        for (const [u,v] of [[0,0],[1,0],[1,1],[0,1]]) {
          const point = new T.Vector3(u - 0.5, v - 0.5, 0).applyMatrix4(transform.matrix);
          positions.push(point.x, point.y, point.z);
          uvs.push((i % 2 + u) / 2, (Math.floor(i / 2) % 2 + v) / 2);
        }
        indices.push(offset, offset + 1, offset + 2, offset, offset + 2, offset + 3);
      }
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    const spray = new T.Mesh(geometry, new T.MeshBasicMaterial({
      map: paintedTexture('foliage'), color: amber ? '#ffcc96' : '#ecedcb',
      side: T.DoubleSide, alphaTest: 0.45,
    }));
    forks.castShadow = spray.castShadow = true;
    const template = new T.Group();
    template.add(forks, spray);
    crownTemplates.set(amber, template);
    parent.add(template.clone());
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
    lanterns.frustumCulled = lanterns.castShadow = true;
    lanterns.instanceMatrix.setUsage(T.DynamicDrawUsage);
    group.add(lanterns);
    hooks.forEach((_,i) => lanterns.setColorAt(i, new T.Color(i%2 ? '#ff9966' : '#fff9dc')));
    const pivot = new T.Object3D();
    Kit.anim(t => {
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

  // Festival walks. Amber lanterns identify the quiet reading quarter,
  // painted pinwheels spin along Workshop Row and the square flies bunting.
  function festival(scene, height) {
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
    for (const [x,rows] of [[-74, [17, 1, -11, -26]], [74, [17, 4, -8, -24]], [0, [-11, -24, -36]]]) {
      for (const [i,z] of rows.entries()) {
        const y = height(x,z);
        const points = [];
        for (const s of [-1,1]) {
          const px = x + s * (i === 0 && x ? 5.75 : 4.45), pz = z + s * .94;
          const py = height(px, pz) - 0.1;
          const top = py + 5.2;
          points.push(new T.Vector3(px, top, pz));
          C(garlands, wood, .065,.12,5.32,px,py + 2.66,pz);
          C(garlands, green, .18,.27,.78,px,py + .39,pz);
          for (const h of [.78,5.03,5.26]) C(garlands, gold, .15,.15,.09,px,py + h,pz);
          S(garlands, gold, .155,px,top + .2,pz);
          solids.push({x:px,z:pz,r:.22});
          if (x !== 74) continue;
          const wheel = G(scene,px,top - .4,pz + .19);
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
        if (x === 74) continue;
        if (!x) {
          pennants(garlands,a.x,a.y,a.z,b.x,b.y,b.z,14,.84,.66);
          continue;
        }
        const c = new T.QuadraticBezierCurve3(a, new T.Vector3(x, Math.min(a.y, b.y) - 2.1, z), b);
        add(garlands, new T.TubeGeometry(c,26,.027,5),mat(wood));
        for (let j = 1; j < 10; j++) hooks.push(c.getPoint(j / 10));
      }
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
    scene.add(motePoints);
    Kit.anim(t => {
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
    });
  }
  return { plantGeometry, plantMaterial, bindFoliageTrample, plantPatches, plantPatchesFlat, crown, borders, paperLantern, festival, drift, trample, trampleBurst, trampleState };
})();
