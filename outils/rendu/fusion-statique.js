// Fusion des maillages statiques d'un monument, par matériau (skill threejs-performance : « Merge static geometry » ;
// threejs-geometry : mergeGeometries exige les mêmes attributs et le même état d'index). Un monument fait de centaines de petits
// pavés (marches, colonnes, garde-corps…) devient quelques maillages : moins d'appels de dessin, y compris pour les ombres.
// Non fusionnés : InstancedMesh, maillages multi-matériaux, tout ce qui est sous un nœud marqué userData.dynamic (animé).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
export function bakeStatic(scene, roots, name) {
  for (const r of roots) r.updateMatrixWorld(true);
  const groups = new Map(), victims = [];
  const visit = (o) => {
    if (o.userData.dynamic) return;
    if (o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && !Array.isArray(o.material) && o.geometry?.attributes?.position && !o.morphTargetInfluences) {
      const m = o.material, key = `${m.uuid}|${o.castShadow ? 1 : 0}${o.receiveShadow ? 1 : 0}|${o.renderOrder}`;
      let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      g.applyMatrix4(o.matrixWorld);
      if (o.matrixWorld.determinant() < 0) for (const a of Object.values(g.attributes)) { const n = a.itemSize, arr = a.array;   // pièce en miroir : rétablir le sens des triangles
        for (let t = 0; t + 2 < a.count; t += 3) for (let k = 0; k < n; k++) { const i1 = (t + 1) * n + k, i2 = (t + 2) * n + k, tmp = arr[i1]; arr[i1] = arr[i2]; arr[i2] = tmp; } a.needsUpdate = true; }
      if (!g.attributes.normal) g.computeVertexNormals();
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      for (const a of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', ...(m.vertexColors ? ['color'] : [])].includes(a)) g.deleteAttribute(a);
      if (m.vertexColors && !g.attributes.color) g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3));
      g.clearGroups(); g.morphAttributes = {};
      const e = groups.get(key) || groups.set(key, { m, cs: o.castShadow, rs: o.receiveShadow, ro: o.renderOrder, geos: [] }).get(key); e.geos.push(g); victims.push(o);
    }
    for (const c of o.children) visit(c);
  };
  for (const r of roots) visit(r);
  let made = 0;
  for (const e of groups.values()) {
    if (e.geos.length < 2) { e.geos[0].dispose(); continue; }   // seul : on garde l'objet d'origine
    const g = mergeGeometries(e.geos, false); for (const x of e.geos) x.dispose(); if (!g) continue;
    const mesh = new THREE.Mesh(g, e.m); mesh.castShadow = e.cs; mesh.receiveShadow = e.rs; mesh.renderOrder = e.ro; mesh.userData.landmark = name;
    mesh.matrixAutoUpdate = false; mesh.updateMatrix(); scene.add(mesh); made++;
    e.done = true;
  }
  let removed = 0;
  for (const o of victims) { const key = `${o.material.uuid}|${o.castShadow ? 1 : 0}${o.receiveShadow ? 1 : 0}|${o.renderOrder}`; if (!groups.get(key).done) continue; o.parent?.remove(o); removed++; }
  return { removed, made };
}
