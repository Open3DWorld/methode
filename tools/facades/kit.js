// Common toolkit for monuments (facade decorations painted on polylines, configurable classical facade, pediments, bell towers).
import * as THREE from 'three';
export const lam = (c, o = {}) => new THREE.MeshLambertMaterial({ color: c, ...o });
export const shadowy = (m) => { m.castShadow = true; m.receiveShadow = true; return m; };
export function canvasTex(w, h, S, draw, repeat = false) { const c = document.createElement('canvas'); c.width = Math.max(2, Math.round(w * S)); c.height = Math.max(2, Math.round(h * S)); const g = c.getContext('2d');
  draw(g, c.width, c.height, (u) => u * S, (z) => c.height - z * S); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; }
export const plen = (pts) => pts.slice(1).reduce((a, p, i) => a + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]), 0);
// point + normal (to the right of the direction of travel) at abscissa s
export function along(pts, s) { let acc = 0; for (let i = 0; i + 1 < pts.length; i++) { const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], L = Math.hypot(x1 - x0, y1 - y0); if (s <= acc + L || i === pts.length - 2) { const t = (s - acc) / L; return [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, (y1 - y0) / L, -(x1 - x0) / L]; } acc += L; } }
// decoration painted on a polyline (facade to the right of the direction of travel), from zb to zt ; draw(c, W, H, X, Y, L, H) ; a single texture along the polyline
export function facadeDecal(scene, pts, zb, zt, draw, S = 26, off = .15, opts = {}) {
  const L = plen(pts), H = zt - zb, tex = canvasTex(L, H, S, (c, W, Hh, X, Y) => draw(c, W, Hh, X, Y, L, H)), P = [], U = []; let s = 0;
  for (let i = 0; i + 1 < pts.length; i++) { const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], l = Math.hypot(x1 - x0, y1 - y0); if (l < .01) continue; const nx = (y1 - y0) / l * off, ny = -(x1 - x0) / l * off;
    const V = [[x0 + nx, zb - .3, y0 + ny, s], [x1 + nx, zb - .3, y1 + ny, s + l], [x1 + nx, zt, y1 + ny, s + l], [x0 + nx, zt, y0 + ny, s]];
    for (const k of [0, 1, 2, 0, 2, 3]) { P.push(V[k][0], V[k][1], -V[k][2]); U.push(V[k][3] / L, (V[k][1] - zb) / H); } s += l; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: tex, polygonOffset: true, polygonOffsetFactor: -2, transparent: !!opts.transparent, alphaTest: opts.transparent ? .3 : 0, side: opts.double ? THREE.DoubleSide : THREE.FrontSide })); m.receiveShadow = true; m.userData.noMerge = true; scene.add(m); return m;
}
// --- classical facade painter: courses, rustication, string courses, cornice, window bays (rectangular, arched, with pediment), shutters, balconies
// o : { stone, bw (bay width), levels: [{z, h, w, kind:'rect'|'arch'|'door'|'none', ped:'tri'|'arc'|'flat'|null, balcony, shutters}], rustic (height of the rusticated ground floor),
//       bands: [z...], cornice: h, doorAt: [bay indices], doorH, shop: height of ground-floor shop windows (apartment buildings), win, frame, shutter }
export function paintClassic(c, W, Hh, X, Y, L, H, o) {
  const stone = o.stone || '#e6dbc3', frame = o.frame || '#efe7d6', win = o.win || '#3a4855', shut = o.shutter || null;
  c.fillStyle = stone; c.fillRect(0, 0, W, Hh);
  c.fillStyle = 'rgba(120,100,70,.22)'; for (let z = .5; z < H; z += .5) c.fillRect(0, Y(z), W, 1);
  if (o.rustic) { c.fillStyle = 'rgba(105,85,55,.42)'; for (let z = .5; z < o.rustic; z += .5) c.fillRect(0, Y(z), W, 2); }
  for (const z of o.bands || []) { c.fillStyle = 'rgba(255,250,238,.85)'; c.fillRect(0, Y(z + .3), W, X(.3) - X(0)); c.fillStyle = 'rgba(90,70,45,.35)'; c.fillRect(0, Y(z), W, 2); }
  if (o.cornice) { c.fillStyle = '#f2eada'; c.fillRect(0, Y(H), W, X(o.cornice) - X(0)); c.fillStyle = 'rgba(80,60,40,.45)'; c.fillRect(0, Y(H - o.cornice), W, 3); for (let u = .2; u < L; u += .45) c.fillRect(X(u), Y(H - o.cornice * .4), X(.2) - X(0), X(.22) - X(0)); }
  const nb = Math.max(1, Math.round(L / (o.bw || 3))), bw = L / nb;
  for (let b = 0; b < nb; b++) { const u0 = b * bw + bw / 2;
    if (o.shop) { c.fillStyle = '#2c343b'; c.fillRect(X(u0 - bw / 2 + .35), Y(o.shop - .2), X(bw - .7) - X(0), Y(0) - Y(o.shop - .2)); c.fillStyle = 'rgba(255,230,180,.18)'; c.fillRect(X(u0 - bw / 2 + .35), Y(o.shop - .2), X(bw - .7) - X(0), X(.8) - X(0)); }
    for (const lv of o.levels) { let kind = lv.kind || 'rect'; if (kind === 'none') continue; if (o.doorAt && o.doorAt.includes(b) && lv.z < 1) kind = 'door';
      const w = kind === 'door' ? Math.min(bw - .6, (lv.w || 1.3) * 1.5) : (lv.w || 1.3), h = kind === 'door' ? Math.max(lv.h, 3.2) : lv.h, zb = kind === 'door' ? 0 : lv.z, x0 = X(u0 - w / 2), yt = Y(zb + h);
      c.fillStyle = frame; c.fillRect(x0 - X(.15) + X(0), yt - X(.15) + X(0), X(w + .3) - X(0), Y(zb) - yt + X(.15) - X(0));
      const path = () => { c.beginPath(); if (kind === 'arch' || kind === 'door' && lv.archDoor !== false) { c.moveTo(X(u0 - w / 2), Y(zb)); c.lineTo(X(u0 - w / 2), Y(zb + h - w / 2)); c.ellipse(X(u0), Y(zb + h - w / 2), X(w / 2) - X(0), X(w / 2) - X(0), 0, Math.PI, 0); c.lineTo(X(u0 + w / 2), Y(zb)); } else c.rect(x0, yt, X(w) - X(0), Y(zb) - yt); };
      if (kind === 'door') { c.fillStyle = lv.doorColor || '#5b3c28'; path(); c.fill(); c.fillStyle = 'rgba(0,0,0,.25)'; c.fillRect(X(u0) - 1, Y(zb + h - w / 2), 3, Y(zb) - Y(zb + h - w / 2)); }
      else { const gr = c.createLinearGradient(0, yt, 0, Y(zb)); gr.addColorStop(0, '#8095a6'); gr.addColorStop(.35, win); gr.addColorStop(1, '#262f37'); c.fillStyle = gr; path(); c.fill(); c.fillStyle = frame; c.fillRect(X(u0) - 1, yt, 2, Y(zb) - yt); c.fillRect(x0, Y(zb + h * .62), X(w) - X(0), 2); }
      if (lv.shutters && shut) { c.fillStyle = shut; c.fillRect(X(u0 - w / 2 - .5), yt, X(.46) - X(0), Y(zb) - yt); c.fillRect(X(u0 + w / 2 + .04), yt, X(.46) - X(0), Y(zb) - yt); c.fillStyle = 'rgba(0,0,0,.15)'; for (let z = zb + .15; z < zb + h; z += .18) { c.fillRect(X(u0 - w / 2 - .5), Y(z), X(.46) - X(0), 1); c.fillRect(X(u0 + w / 2 + .04), Y(z), X(.46) - X(0), 1); } }
      if (lv.ped === 'tri') { c.fillStyle = '#f1e8d5'; c.beginPath(); c.moveTo(X(u0 - w / 2 - .3), Y(zb + h + .25)); c.lineTo(X(u0), Y(zb + h + .9)); c.lineTo(X(u0 + w / 2 + .3), Y(zb + h + .25)); c.closePath(); c.fill(); }
      if (lv.ped === 'flat') { c.fillStyle = '#f1e8d5'; c.fillRect(X(u0 - w / 2 - .25), Y(zb + h + .45), X(w + .5) - X(0), X(.22) - X(0)); }
      if (lv.balcony) { c.fillStyle = '#34383b'; const bx = X(u0 - w / 2 - .25), bw2 = X(w + .5) - X(0); c.fillRect(bx, Y(zb + .95), bw2, X(.08) - X(0)); c.fillRect(bx, Y(zb + .05), bw2, X(.1) - X(0)); for (let k = 0; k <= 8; k++) c.fillRect(bx + k * bw2 / 8 - 1, Y(zb + .95), 2, X(.9) - X(0)); }
      c.fillStyle = 'rgba(210,198,175,.9)'; c.fillRect(x0 - X(.2) + X(0), Y(zb) - 1, X(w + .4) - X(0), X(.14) - X(0)); } }
}
// triangular pediment in relief (oriented group: +X along the facade, +Z outward)
export function frontGroup(scene, x, y, nx, ny, z) { const g = new THREE.Group(); g.position.set(x, z, -y); g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(nx, 0, -ny)); scene.add(g); return g; }
export function pediment(g, w, h, depth, mat, z = 0, zoff = 0) { const s = new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(0, h)]);
  const m = shadowy(new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false }), mat)); m.position.set(0, z, zoff); g.add(m); return m; }
// square bell tower: shaft (texture), bell stage with openings, pyramidal spire or roof
export function belfry(scene, x, y, z0, w, h, opts = {}) {
  const g = new THREE.Group(); g.position.set(x, z0, -y); g.rotation.y = opts.rot || 0; scene.add(g);
  const st = opts.stone || '#d9c9a8', hb = opts.bellH || Math.min(5, h * .3);
  const tex = canvasTex(w, h, 30, (c, W, H, X, Y) => { c.fillStyle = st; c.fillRect(0, 0, W, H); c.fillStyle = 'rgba(110,90,60,.25)'; for (let zz = .45; zz < h; zz += .45) c.fillRect(0, Y(zz), W, 1);
    c.fillStyle = '#2c2f33'; const bw = Math.min(1.4, w * .3); for (const k of opts.twin ? [-1, 1] : [0]) { const u = w / 2 + k * bw * .75; c.beginPath(); c.moveTo(X(u - bw / 2), Y(h - hb + .4)); c.lineTo(X(u - bw / 2), Y(h - .9 - bw / 2)); c.ellipse(X(u), Y(h - .9 - bw / 2), X(bw / 2) - X(0), X(bw / 2) - X(0), 0, Math.PI, 0); c.lineTo(X(u + bw / 2), Y(h - hb + .4)); c.fill(); }
    c.fillStyle = 'rgba(255,250,235,.7)'; c.fillRect(0, Y(h - hb + .3), W, X(.25) - X(0)); c.fillRect(0, Y(h), W, X(.5) - X(0));
    if (opts.clock) { c.fillStyle = '#f5f0e4'; c.beginPath(); c.arc(W / 2, Y(h - hb - 1.3), X(.75) - X(0), 0, 7); c.fill(); c.strokeStyle = '#222'; c.lineWidth = 3; c.stroke(); c.beginPath(); c.moveTo(W / 2, Y(h - hb - 1.3)); c.lineTo(W / 2, Y(h - hb - .75)); c.moveTo(W / 2, Y(h - hb - 1.3)); c.lineTo(W / 2 + X(.4) - X(0), Y(h - hb - 1.3)); c.stroke(); }
    c.fillStyle = '#2c2f33'; c.fillRect(W / 2 - X(.2) + X(0), Y(h * .45), X(.4) - X(0), X(1.2) - X(0)); });
  const mats = [0, 1, 2, 3, 4, 5].map((k) => (k === 2 || k === 3 ? lam(st) : new THREE.MeshLambertMaterial({ map: tex })));
  const body = shadowy(new THREE.Mesh(new THREE.BoxGeometry(w, h, w), mats)); body.position.y = h / 2; g.add(body);
  const corn = shadowy(new THREE.Mesh(new THREE.BoxGeometry(w + .5, .4, w + .5), lam('#efe6d2'))); corn.position.y = h + .2; g.add(corn);
  if (opts.spire) { const sp = shadowy(new THREE.Mesh(new THREE.ConeGeometry(w * .72, opts.spire, opts.spireSides || 8), lam(opts.spireColor || st, { flatShading: true }))); sp.position.y = h + .4 + opts.spire / 2; sp.rotation.y = Math.PI / (opts.spireSides || 8); g.add(sp);
    const cr = new THREE.Mesh(new THREE.BoxGeometry(.08, 1.2, .08), lam('#3a3a3a')); cr.position.y = h + .4 + opts.spire + .6; g.add(cr); const cb = new THREE.Mesh(new THREE.BoxGeometry(.6, .08, .08), lam('#3a3a3a')); cb.position.y = h + .4 + opts.spire + .8; g.add(cb); }
  else if (opts.roof) { const r = shadowy(new THREE.Mesh(new THREE.ConeGeometry(w * .78, opts.roof, 4), lam(opts.roofColor || '#b4684a', { flatShading: true }))); r.rotation.y = Math.PI / 4; r.position.y = h + .4 + opts.roof / 2; g.add(r); }
  return g;
}
