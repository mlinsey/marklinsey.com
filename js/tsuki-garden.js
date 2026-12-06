// Meshes for the meadow. Grass and wildflower stems share the same breeze and
// instance transform, so a flower head stays attached as the patch moves.
window.TsukiGarden = (() => {
  'use strict';
  const T = window.THREE;
  const breeze = { value: 0 };
  window.Kit.anim(time => { breeze.value = time; });

  function plantGeometry(flowers) {
    const positions = [];
    const colors = [];
    const append = (a, b, c, color) => {
      positions.push(...a, ...b, ...c);
      const tint = new T.Color(color);
      for (let i = 0; i < 3; i++) colors.push(tint.r, tint.g, tint.b);
    };
    const random = window.Play.kit.mulberry(flowers ? 527 : 802);
    const blades = flowers ? 6 : 12;
    for (let i = 0; i < blades; i++) {
      const angle = random() * 2 * Math.PI;
      const dx = Math.cos(angle), dz = Math.sin(angle);
      const r = random() * 0.31;
      const x = r * dx, z = r * dz;
      const h = 0.15 + random() * (flowers ? 0.18 : 0.29);
      const w = 0.022 + random() * 0.018;
      const left = [x - w * dz, 0, z + w * dx];
      const right = [x + w * dz, 0, z - w * dx];
      const bend = [x + dx * 0.05, h * 0.60, z + dz * 0.05];
      const tip = [x + dx * 0.19, h, z + dz * 0.19];
      append(left, right, bend, '#64885a');
      append(left, bend, tip, i % 2 ? '#9cb36a' : '#b2c27b');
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
    return geometry;
  }

  function plantMaterial() {
    const material = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide });
    material.onBeforeCompile = shader => {
      shader.uniforms.breeze = breeze;
      shader.vertexShader = 'uniform float breeze;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        vec2 field = instanceMatrix[3].xz;
        float gust = sin(dot(field, vec2(.57, .28)) - breeze * 1.7);
        transformed.x += (gust + .4) * position.y * position.y * .42;
      `);
    };
    return material;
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
  return { plantGeometry, plantMaterial, crown };
})();
