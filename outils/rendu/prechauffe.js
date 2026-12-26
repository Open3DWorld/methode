// Préchauffage (V73) : envoie à la carte graphique, par petites doses, ce qui entoure le marcheur AVANT qu'il entre dans le champ.
// Sans lui, textures, géométries et shaders partent tous dans la première image qui les voit (images figées de 0,1 à 0,3 s).
import * as THREE from 'three';

const CARTES = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'alphaMap', 'aoMap', 'bumpMap', 'specularMap', 'lightMap'];
export const octets = (g) => { let n = g.index ? g.index.array.byteLength : 0; for (const k in g.attributes) n += g.attributes[k].array?.byteLength || 0; return n; };

export function creerPrechauffe({ renderer, scene, rayon = 2600, rayonTextures = 9000, budgetMs = 4, budgetOctets = 1.5e6, decodeur = null }) {
  const fait = new WeakSet(), vuTex = new WeakSet(), cible = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
  const atelier = new THREE.Scene(); atelier.matrixWorldAutoUpdate = false;
  const centre = new THREE.Vector3();
  let file = [], textures = [], lumieres = [], prochain = 0, image6 = 0;
  const lointaines = new WeakSet();
  const bilan = { geometries: 0, textures: 0, decodees: 0, erreurs: 0 };
  // Grandes images HTML (toitures) : initTexture les décoderait sur le fil principal (30 à 40 ms pièce).
  const prets = []; let enCours = 0;
  const envoyee = (tx) => renderer.properties.get(tx).__version === tx.version;
  const grande = (tx) => decodeur && tx.flipY && !tx.premultiplyAlpha && typeof HTMLImageElement !== 'undefined' && tx.image instanceof HTMLImageElement
    && tx.image.width * tx.image.height >= 262144 && /^https?:/.test(tx.image.src);
  async function decoder(tx) {
    const image = tx.image; enCours++;
    try { const r = await fetch(image.src); if (!r.ok) throw new Error('HTTP ' + r.status); prets.push([tx, image, await createImageBitmap(await r.blob(), decodeur.options)]); }
    catch (e) { bilan.erreurs++; console.warn('préchauffage', e); }
    finally { enCours--; }
  }

  // L'inventaire est étalé sur plusieurs images : d'un bloc, il coûtait à lui seul une image.
  let liste = null, rang = 0, trouvesG = [], trouvesT = [];
  function commencer() {
    liste = []; rang = 0; trouvesG = []; trouvesT = []; lumieres = [];
    scene.traverseVisible((o) => { if (o.isLight) lumieres.push(o); else if (o.geometry && o.material) liste.push(o); });
  }
  function examiner(o, x, z) {
    const g = o.geometry, m = o.material;
    if (!g.attributes?.position) return;
    let s = o.isInstancedMesh ? o.boundingSphere : g.boundingSphere;
    if (!s) { if (o.isInstancedMesh) { o.computeBoundingSphere(); s = o.boundingSphere; } else { g.computeBoundingSphere(); s = g.boundingSphere; } }
    centre.copy(s.center).applyMatrix4(o.matrixWorld);
    const d = Math.hypot(centre.x - x, centre.z - z) - s.radius * o.matrixWorld.getMaxScaleOnAxis();
    if (!(d < rayonTextures)) return;
    if (d < rayon && !fait.has(g)) trouvesG.push([d, o]);
    for (const mat of Array.isArray(m) ? m : [m]) for (const k of CARTES) {
      const tx = mat[k];
      if (tx?.isTexture && !vuTex.has(tx) && !tx.isRenderTargetTexture && tx.version > 0 && tx.image && tx.image.complete !== false) { vuTex.add(tx); trouvesT.push([d, tx]); }
    }
  }
  function avancer(x, z, ms) {
    const t0 = performance.now();
    while (rang < liste.length) { examiner(liste[rang++], x, z); if (!(rang & 63) && performance.now() - t0 > ms) return; }
    trouvesG.sort((a, b) => b[0] - a[0]); trouvesT.sort((a, b) => b[0] - a[0]);   // le plus proche en dernier : pris en premier par pop()
    file = trouvesG.map((e) => e[1]); textures = trouvesT.map((e) => e[1]); for (const e of trouvesT) if (e[0] >= rayon) lointaines.add(e[1]); liste = null;
  }

  function dessiner(lot, camera) {
    const coupe = lot.map((o) => o.frustumCulled), rt = renderer.getRenderTarget(), auto = renderer.shadowMap.autoUpdate, maj = renderer.shadowMap.needsUpdate;
    for (const o of lot) o.frustumCulled = false;
    atelier.children = [...lumieres, ...lot];   // affectation directe : les objets ne changent pas de parent
    atelier.fog = scene.fog; atelier.environment = scene.environment;
    renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = false;
    try { renderer.setRenderTarget(cible); renderer.render(atelier, camera); }
    catch (e) { bilan.erreurs++; console.warn('préchauffage', e); }
    finally {
      renderer.setRenderTarget(rt); renderer.shadowMap.autoUpdate = auto; renderer.shadowMap.needsUpdate = maj;
      atelier.children = []; lot.forEach((o, i) => { o.frustumCulled = coupe[i]; });
    }
  }

  function envoyerPret() {   // une grande image décodée par image affichée
    if (!prets.length) return;
    const [tx, image, bitmap] = prets.shift();
    if (tx.image === image && !envoyee(tx)) { decodeur.envoyer(tx, bitmap); bilan.decodees++; } else bitmap.close();
  }

  function tick(walk, now = performance.now()) {
    if (!liste && now >= prochain && !file.length && !textures.length) { prochain = now + 2500; commencer(); return; }
    if (liste) { envoyerPret(); avancer(walk.state.x, -walk.state.y, 1.5); return; }
    const t0 = performance.now();
    envoyerPret();
    while (textures.length && performance.now() - t0 < budgetMs) {
      const tx = textures[textures.length - 1];
      if (envoyee(tx)) { textures.pop(); continue; }
      if (lointaines.has(tx) && ++image6 % 6) break;
      if (grande(tx)) { if (enCours + prets.length >= 3) break; textures.pop(); decoder(tx); continue; }
      textures.pop(); renderer.initTexture(tx); bilan.textures++;
    }
    if (!file.length || performance.now() - t0 >= budgetMs) return;
    const lot = []; let n = 0;
    while (file.length && lot.length < 24 && n < budgetOctets) {
      const o = file.pop(); if (!o.parent || fait.has(o.geometry)) continue;
      fait.add(o.geometry); n += octets(o.geometry); lot.push(o);
    }
    if (lot.length) { dessiner(lot, walk.camera); bilan.geometries += lot.length; }
  }
  return { tick, bilan, get attente() { return (liste ? liste.length - rang : 0) + file.length + textures.length + prets.length + enCours; } };
}
