// Optional offline pass after exporting from Blender. Keep the source meshes
// editable and the two runtime files self-contained, including on file://.
import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {NodeIO, PropertyType, VertexLayout} from '@gltf-transform/core';
import {joinPrimitives, prune, simplifyPrimitive} from '@gltf-transform/functions';
import {MeshoptSimplifier} from 'meshoptimizer';

const io = new NodeIO().setVertexLayout(VertexLayout.SEPARATE).registerExtensions(ALL_EXTENSIONS);
await MeshoptSimplifier.ready;

// Preserve the animated lid loops and the skin seams around the muzzle.
// Tallies are per primitive, so another run won't keep halving a model.
function budget(model, mesh) {
  if (model === 'town') return mesh === 'TownGateway' ? 11400 : 3100;
  if (mesh === 'Ribcage and loin') return 15200;
  if (mesh.startsWith('Cranium')) return 7800;
  if (/^(Upper lip|Amber cornea)/.test(mesh)) return 2150;
  if (/^(Nose wings|Over-nose)/.test(mesh)) return 2900;
  return Infinity;
}

// These rigidly bound pieces only move through their joint weights. Join
// compatible ones in bind space and keep the moving eyelids, lips and ears
// with shape keys or separate fur as independent meshes.
async function joinDetails(doc) {
  for (const pattern of [
    /^(Rib strap|Shoulder binding|Y harness chest webbing|Harness handle|Side tape|Gunmetal slide|Saddle with bound edges)/,
    /^Amber cornea/, /^Upper canine/, /^Ear cartilage/, /^(Median lip|Over-nose fold)/,
  ]) {
    const nodes = doc.getRoot().listNodes().filter(n => n.getMesh() && pattern.test(n.getName()));
    if (nodes.length < 2) continue;
    const parts = nodes.map(node => node.getMesh().listPrimitives()[0]);
    const first = nodes.find(n => n.getName() === 'Rib strap') || nodes[0];
    if (nodes.some(n => n.getSkin() !== first.getSkin() || n.getMesh().listPrimitives().length !== 1 ||
        n.getParentNode() !== first.getParentNode() || n.getMatrix().some((v,i) => v !== first.getMatrix()[i])) ||
        parts.some(p => p.listTargets().length || p.getMaterial() !== parts[0].getMaterial())) continue;
    first.getMesh().addPrimitive(joinPrimitives(parts));
    for (const part of parts) part.dispose();
    for (const node of nodes) if (node !== first) {
      node.getMesh().dispose();
      node.dispose();
    }
  }
  await doc.transform(prune({propertyTypes:[PropertyType.ACCESSOR]}));
}

for (const model of process.argv.slice(2)) {
  if (!['town', 'tsuki'].includes(model)) throw new Error('Expected town or tsuki');
  const path = 'assets/' + model + '.glb';
  const doc = await io.read(path);
  for (const mesh of doc.getRoot().listMeshes()) {
    const target = budget(model, mesh.getName());
    for (const prim of mesh.listPrimitives()) {
      const count = prim.getIndices().getCount() / 3;
      if (count <= target) continue;
      // Preserve changes in pigment and surface direction on curved shapes.
      // The original joint weights, UVs and shape keys follow the kept vertices.
      const channels = ['NORMAL', 'COLOR_0'].map(key => prim.getAttribute(key)).filter(Boolean);
      if (!channels.length) continue;
      const weights = channels.flatMap((a, i) => Array(a.getElementSize()).fill(i ? .015 : .008));
      const data = new Float32Array(weights.length * prim.getAttribute('POSITION').getCount());
      for (let i = 0; i < channels[0].getCount(); i++) {
        data.set(channels.flatMap(a => a.getElement(i, [])), i * weights.length);
      }
      const simplifier = {
        simplify(indices, xyz, stride, limit, error, flags) {
          return MeshoptSimplifier.simplifyWithAttributes(indices, xyz, stride,
            data, weights.length, weights, null, limit, error, [...flags, 'RegularizeLight']);
        },
      };
      simplifyPrimitive(prim, {ratio: target / count, error: .008, lockBorder: true, simplifier});
      console.log(mesh.getName(), count, '→', prim.getIndices().getCount() / 3);
    }
  }
  if (model === 'tsuki') await joinDetails(doc);
  await io.write(path, doc);
}
