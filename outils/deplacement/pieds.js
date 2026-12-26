// Pieds sur le relief (pentes, marches). Appelé après la pose animée : replace les jambes par IK à deux os,
// verrouille le pied d'appui, incline la semelle et n'abaisse le bassin que si la jambe est trop courte.
import * as T from 'three'
const V=T.Vector3,Q=T.Quaternion,UP=new V(0,1,0)
const clamp=T.MathUtils.clamp,lisse=(a,b,r,dt)=>a+(b-a)*(1-Math.exp(-r*dt))
const tactile=globalThis.matchMedia?.('(pointer:coarse)').matches
const reglage=globalThis.__pieds={off:false}
const CELL=4
// ---------- sol visible : sol du marcheur, rues PCRS et marches ----------
let maillages=[],vus=null,tVu=0
const index=new WeakMap()
function indexer(g){
 let m=index.get(g);if(m)return m
 const p=g.attributes.position.array,ix=g.index.array,cells=new Map()
 for(let t=0;t<ix.length;t+=3){
  const a=3*ix[t],b=3*ix[t+1],c=3*ix[t+2]
  if(Math.abs((p[b]-p[a])*(p[c+2]-p[a+2])-(p[c]-p[a])*(p[b+2]-p[a+2]))<1e-6)continue // face verticale
  const x0=Math.floor(Math.min(p[a],p[b],p[c])/CELL),x1=Math.floor(Math.max(p[a],p[b],p[c])/CELL)
  const z0=Math.floor(Math.min(p[a+2],p[b+2],p[c+2])/CELL),z1=Math.floor(Math.max(p[a+2],p[b+2],p[c+2])/CELL)
  for(let i=x0;i<=x1;i++)for(let j=z0;j<=z1;j++){const k=i*100003+j;(cells.get(k)||cells.set(k,[]).get(k)).push(t)}
 }
 index.set(g,cells);return cells
}
function recenser(scene){
 const now=performance.now();if(scene===vus&&now-tVu<2000)return
 vus=scene;tVu=now;maillages=[]
 if(tactile)return
 // les rues et les marches sont des groupes posés à la racine : inutile de parcourir toute la ville
 for(const g of scene.children){
  if(!/^(rues |escaliers)/.test(g.name))continue
  g.traverse(o=>{if(o.isMesh&&o.geometry.index&&/^(streets-(?!mark)|escaliers )/.test(o.name)){if(!o.geometry.boundingBox)o.geometry.computeBoundingBox();maillages.push(o)}})
 }
}
// maillages autour du personnage, choisis une fois par image
let proches=[]
function cerner(x,z){
 proches=maillages.filter(o=>{const B=o.geometry.boundingBox;return o.parent&&x>B.min.x-2&&x<B.max.x+2&&z>B.min.z-2&&z<B.max.z+2})
}
// altitude du dessus visible en (x, z) three.js ; ref écarte ce qui passe au-dessus de la tête
function sol(st,x,z,ref){
 let h=st.sol?st.sol(x,-z):st.z
 const giron=st.marche?.(x,-z)??null
 if(giron!==null&&Math.abs(giron-h)<1&&giron<ref+.6&&giron>ref-1.2)return giron // sol et rues découpés ici
 if(h>ref+.6||h<ref-1.2)h=ref
 for(const o of proches){
  const g=o.geometry
  const B=g.boundingBox;if(x<B.min.x||x>B.max.x||z<B.min.z||z>B.max.z)continue
  const L=indexer(g).get(Math.floor(x/CELL)*100003+Math.floor(z/CELL));if(!L)continue
  const p=g.attributes.position.array,ix=g.index.array
  for(const t of L){
   const a=3*ix[t],b=3*ix[t+1],c=3*ix[t+2]
   const d=(p[b+2]-p[c+2])*(p[a]-p[c])+(p[c]-p[b])*(p[a+2]-p[c+2])
   const u=((p[b+2]-p[c+2])*(x-p[c])+(p[c]-p[b])*(z-p[c+2]))/d,v=((p[c+2]-p[a+2])*(x-p[c])+(p[a]-p[c])*(z-p[c+2]))/d
   if(u<-1e-4||v<-1e-4||u+v>1.0001)continue
   const y=u*p[a+1]+v*p[b+1]+(1-u-v)*p[c+1]
   if(y>h&&y<ref+.6)h=y
  }
 }
 return h
}
// ---------- squelette et semelles ----------
function preparer(pivot){
 const os={};let meshes=[]
 pivot.traverse(o=>{if(o.isBone)os[o.name]=o;if(o.isSkinnedMesh)meshes.push(o)})
 const jambes=['l','r'].map(c=>({cuisse:os['thigh_'+c],mollet:os['calf_'+c],pied:os['foot_'+c],pts:[],lock:null,poids:0,dx:0,dz:0,dy:0,tang:0,roul:0,appui:false}))
 for(const [n,J] of jambes.entries()){
  const tous=[],nom=n?/^(foot|ball.*|toe.*)_r$/:/^(foot|ball.*|toe.*)_l$/
  for(const m of meshes){
   const a=m.geometry.attributes,sk=m.skeleton,fi=sk.bones.indexOf(J.pied);if(fi<0||!a.skinIndex)continue
   const ids=new Set(sk.bones.map((b,i)=>nom.test(b.name)?i:-1).filter(i=>i>=0))
   for(let i=0;i<a.position.count;i++){
    if(a.position.getY(i)>.045)continue
    let w=0;for(let k=0;k<4;k++)if(ids.has(a.skinIndex.getComponent(i,k)))w+=a.skinWeight.getComponent(i,k)
    if(w<.6)continue
    const p=new V().fromBufferAttribute(a.position,i)
    tous.push([p.x,p.y,p.z,p.clone().applyMatrix4(m.bindMatrix).applyMatrix4(sk.boneInverses[fi])])
   }
  }
  if(!tous.length)continue
  const bas=Math.min(...tous.map(p=>p[1])),semelle=tous.filter(p=>p[1]<bas+.012),choix=new Set()
  for(let k=0;k<8;k++){const c=Math.cos(k*Math.PI/4),s=Math.sin(k*Math.PI/4);choix.add(semelle.reduce((m,p)=>p[0]*c+p[2]*s-p[1]*.5>m[0]*c+m[2]*s-m[1]*.5?p:m))}
  const z0=Math.min(...semelle.map(p=>p[2])),z1=Math.max(...semelle.map(p=>p[2]))
  for(const f of [.25,.5,.75]){const z=z0+(z1-z0)*f;choix.add(tous.filter(p=>Math.abs(p[2]-z)<.02).reduce((m,p)=>p[1]<m[1]?p:m,semelle[0]))}
  J.pts=[...choix].map(p=>p[3])
  J.talon=semelle.reduce((m,p)=>p[2]<m[2]?p:m)[3];J.pointe=semelle.reduce((m,p)=>p[2]>m[2]?p:m)[3]
 }
 return {os,jambes,bassin:0,corps:0,x:null,z:0,scene:null,model:os.pelvis}
}
const etats=new WeakMap()
// Hauteur de semelle voulue par l'animation, dans le repère du personnage, rapportée au point le plus bas
// des 0,7 dernières secondes : le cycle animé ne revient pas toujours à zéro.
const inv=new T.Matrix4(),vl=new V()
function levees(E,pivot,dt){
 inv.copy(pivot.matrixWorld).invert()
 const s=pivot.getWorldScale(new V).y
 const h=E.jambes.map(J=>{let m=1e9;for(const p of J.pts)m=Math.min(m,vl.copy(p).applyMatrix4(J.pied.matrixWorld).applyMatrix4(inv).y);return m*s})
 E.t=(E.t||0)+dt;const H=E.hist||(E.hist=[]);H.push([E.t,Math.min(...h)])
 while(H[0][0]<E.t-.7)H.shift()
 const bas=clamp(Math.min(...H.map(x=>x[1])),-.04,.07)
 return h.map(v=>Math.max(0,v-bas))
}
const va=new V(),vb=new V(),qa=new Q(),qb=new Q()
function tourner(os,delta){ // rotation exprimée dans le monde
 os.parent.getWorldQuaternion(qa);os.getWorldQuaternion(qb)
 os.quaternion.copy(qa.invert().multiply(delta).multiply(qb));os.updateWorldMatrix(false,true)
}
export function ancrer(pivot,dt,st){
 let E=etats.get(pivot);if(!E){E=preparer(pivot);etats.set(pivot,E)}
 let scene=pivot;while(scene.parent)scene=scene.parent
 if(reglage.off){ // banc : relever seulement l'appui voulu par l'animation
  pivot.updateWorldMatrix(true,true)
  levees(E,pivot,Math.min(dt,.05)).forEach((v,k)=>E.jambes[k].anim=v)
 }
 if(reglage.off||st.tramRide||!scene.isScene||!(dt>0)){E.x=null;return}
 dt=Math.min(dt,.05)
 pivot.updateWorldMatrix(true,true)
 recenser(scene)
 const base=new V().setFromMatrixPosition(pivot.matrixWorld),root=base.y
 const saut=E.x===null||Math.hypot(base.x-E.x,base.z-E.z)>1
 E.x=base.x;E.z=base.z
 cerner(base.x,base.z)
 const H=(x,z)=>sol(st,x,z,root)
 const centre=H(base.x,base.z)-root
 E.corps=saut?centre:lisse(E.corps,centre,11,dt)
 const vitesse=st.speed||0
 if(E.jambes.some(J=>!J.pts.length))return
 if(saut)E.hist=[]
 const hauteurs=levees(E,pivot,dt),cibles=[]
 for(const [k,J] of E.jambes.entries()){
  if(saut){J.lock=null;J.poids=0;J.appui=false}
  const M=J.pied.matrixWorld,A=new V().setFromMatrixPosition(M),q=J.pied.getWorldQuaternion(new Q())
  const rel=J.pts.map(p=>p.clone().applyMatrix4(M).sub(A))
  const talon=J.talon.clone().applyMatrix4(M).sub(A),pointe=J.pointe.clone().applyMatrix4(M).sub(A)
  const levee=pivot.userData.appui?.[k].on?0:hauteurs[k]
  J.anim=levee
  const av=new V(pointe.x-talon.x,0,pointe.z-talon.z).normalize(),dr=new V(-av.z,0,av.x)
  // verrou de l'appui : le pied reste où il s'est posé, avec son cap
  const ap=pivot.userData.appui?.[k]
  const pose=ap?ap.on:levee<(J.appui?.035:.018)
  // le verrou porte sur la cheville « pied à plat » : le déroulé du talon reste libre
  const fwd=ap?new V(0,0,1).applyQuaternion(pivot.getWorldQuaternion(qa)):null,rz=ap?ap.rz:0
  const bx=A.x-(fwd?fwd.x*rz:0),bz=A.z-(fwd?fwd.z*rz:0)
  const cap=Math.atan2(av.x,av.z)
  if(pose&&!J.appui){J.lock={x:bx+J.dx,z:bz+J.dz,cap:cap}}
  J.appui=pose
  if(J.lock&&pose){
   const ex=J.lock.x-bx,ez=J.lock.z-bz,ec=Math.atan2(Math.sin(J.lock.cap-cap),Math.cos(J.lock.cap-cap))
   // trop loin de l'animation : le verrou est traîné, sans saut
   const loin=Math.hypot(ex,ez),max=vitesse<.1?.16:.26
   if(loin>max){J.lock.x=bx+ex*max/loin;J.lock.z=bz+ez*max/loin}
   if(Math.abs(ec)>.6)J.lock.cap=cap+Math.sign(ec)*.6
   J.dx=J.lock.x-bx;J.dz=J.lock.z-bz;J.tourne=Math.atan2(Math.sin(J.lock.cap-cap),Math.cos(J.lock.cap-cap))
  }else{J.lock=null;J.dx=lisse(J.dx,0,14,dt);J.dz=lisse(J.dz,0,14,dt);J.tourne=lisse(J.tourne||0,0,14,dt)}
  const qy=new Q().setFromAxisAngle(UP,J.tourne||0)
  for(const p of rel)p.applyQuaternion(qy)
  talon.applyQuaternion(qy);pointe.applyQuaternion(qy);av.applyQuaternion(qy);dr.applyQuaternion(qy)
  let X=A.x+J.dx,Z=A.z+J.dz
  // nez de marche : avancer ou reculer le pied pour qu'il tienne sur une seule marche (pointe hors de la contremarche)
  {const m=(talon.dot(av)+pointe.dot(av))/2
   let vise=0
   const pres=pose||levee<.06 // décaler avant le contact, pas pendant l'appui
   if(pres){
    // de combien le sol, sous un point quelconque de la semelle, dépasse la marche qui porte le milieu du pied
    // marge de 2,5 cm autour de la semelle : au bord d'une marche, quelques millimètres changent tout
    const bords=rel.map(q=>{const dx=q.x-av.x*m,dz=q.z-av.z*m,l=Math.hypot(dx,dz)||1;return [q.x+dx/l*.025,q.z+dz/l*.025]})
    const heurt=s=>{const porte=H(X+av.x*(m+s),Z+av.z*(m+s));let d=0;for(const [u,v] of bords)d=Math.max(d,H(X+u+av.x*s,Z+v+av.z*s)-porte);return d}
    let mieux=heurt(0)
    // sur une pente régulière le dépassement ne change pas avec s : le pied n'est pas déplacé
    if(mieux>.05)for(const s of [-.04,.04,-.08,.08,-.12,.12,-.16,.16,-.2,.2]){const d=heurt(s);if(d<mieux-.012){mieux=d;vise=s;if(d<=.05)break}}
   }
   J.nez=saut?vise:lisse(J.nez||0,vise,pres?30:10,dt)
   X+=av.x*J.nez;Z+=av.z*J.nez}
  // pente sous la semelle ; à cheval sur un nez de marche, le pied reste à plat
  const ft=talon.dot(av),fp=pointe.dot(av),fm=(ft+fp)/2,L=fp-ft
  const ht=H(X+av.x*(ft+.02),Z+av.z*(ft+.02)),hm=H(X+av.x*fm,Z+av.z*fm),hp=H(X+av.x*(fp-.02),Z+av.z*(fp-.02))
  const marche=Math.abs(hm-(ht+hp)/2)>.02||Math.abs(hp-ht)>.13
  const tang=marche?0:clamp((hp-ht)/(L-.04),-.55,.55)
  const hg=H(X+av.x*fm-dr.x*.05,Z+av.z*fm-dr.z*.05),hd=H(X+av.x*fm+dr.x*.05,Z+av.z*fm+dr.z*.05)
  const roul=Math.abs(hd-hg)>.06?0:clamp((hd-hg)/.1,-.35,.35)
  J.tang=saut?tang:lisse(J.tang,tang,pose?22:12,dt);J.roul=saut?roul:lisse(J.roul,roul,pose?22:12,dt)
  // altitude de référence au milieu du pied
  let ref=marche?Math.max(ht,hm,hp):hm
  if(!pose){ // en l'air : franchir la marche avant de l'atteindre
   ref=Math.max(ref,H(X+av.x*(fp+.12),Z+av.z*(fp+.12))-.01)
  }
  J.dy=saut?ref-root:lisse(J.dy,ref-root,pose?28:ref-root>J.dy?22:12,dt)
  if(pose)J.dy=clamp(J.dy,ref-root-.02,ref-root+.04)
  // semelle alignée : rotation minimale de la verticale vers la normale, pondérée pendant l'envol
  const w=clamp(1-(levee-.02)/.12,0,1)
  J.poids=saut?w:lisse(J.poids,w,20,dt)
  const n=new V(0,1,0).addScaledVector(av,-J.tang*J.poids).addScaledVector(dr,-J.roul*J.poids).normalize()
  const qn=new Q().setFromUnitVectors(UP,n)
  // hauteur de cheville : aucun point de semelle sous le sol, l'appui le touche
  let ymin=-1e9
  for(const p of rel){
   p.applyQuaternion(qn)
   const plan=root+J.dy+J.tang*(p.dot(av)-fm)+J.roul*p.dot(dr)
   ymin=Math.max(ymin,plan-p.y)
  }
  if(!marche&&pose){ // marge : sol réel sous talon et pointe
   const q2=talon.clone().applyQuaternion(qn),q3=pointe.clone().applyQuaternion(qn)
   ymin=Math.max(ymin,H(X+q2.x,Z+q2.z)-q2.y-.004,H(X+q3.x,Z+q3.z)-q3.y-.004)
  }
  const cible=new V(X,ymin+levee*T.MathUtils.smoothstep(levee,.008,.05),Z)
  cibles.push({J,cible,q:qn.multiply(qy).multiply(q),A})
 }
 // bassin : suit le sol sous le corps, puis descend seulement si une jambe n'atteint pas sa cible
 let dy=E.corps
 for(const {J,cible} of cibles){
  const h=va.setFromMatrixPosition(J.cuisse.matrixWorld),k=vb.setFromMatrixPosition(J.mollet.matrixWorld)
  J.a=h.distanceTo(k);J.b=k.distanceTo(va.setFromMatrixPosition(J.pied.matrixWorld));h.setFromMatrixPosition(J.cuisse.matrixWorld)
  const plat=Math.hypot(h.x-cible.x,h.z-cible.z),L=(J.a+J.b)*.998
  dy=Math.min(dy,cible.y+Math.sqrt(Math.max(.04,L*L-plat*plat))-h.y)
 }
 dy=Math.max(dy,E.corps-.38)
 const manque=dy-E.corps
 E.bassin=saut?manque:lisse(E.bassin,manque,manque<E.bassin?30:8,dt)
 const bouge=E.corps+E.bassin
 const modele=pivot.children[0]
 modele.position.y+=bouge/pivot.getWorldScale(va).y
 pivot.updateWorldMatrix(false,true)
 for(const {J,cible,q} of cibles){
  const h=new V().setFromMatrixPosition(J.cuisse.matrixWorld),k=new V().setFromMatrixPosition(J.mollet.matrixWorld),f=new V().setFromMatrixPosition(J.pied.matrixWorld)
  const dir=cible.clone().sub(h),d=clamp(dir.length(),Math.abs(J.a-J.b)+.02,J.a+J.b-.0005);dir.normalize()
  const pole=k.clone().sub(h);pole.addScaledVector(dir,-pole.dot(dir))
  if(pole.lengthSq()<1e-6)pole.set(0,0,1).applyQuaternion(pivot.getWorldQuaternion(qa))
  const l=(J.a*J.a-J.b*J.b+d*d)/(2*d)
  const genou=h.clone().addScaledVector(dir,l).addScaledVector(pole.normalize(),Math.sqrt(Math.max(0,J.a*J.a-l*l)))
  tourner(J.cuisse,new Q().setFromUnitVectors(k.sub(h).normalize(),genou.clone().sub(h).normalize()))
  k.setFromMatrixPosition(J.mollet.matrixWorld);f.setFromMatrixPosition(J.pied.matrixWorld)
  tourner(J.mollet,new Q().setFromUnitVectors(f.sub(k).normalize(),h.addScaledVector(dir,d).sub(k).normalize()))
  J.pied.parent.getWorldQuaternion(qa);J.pied.quaternion.copy(qa.invert().multiply(q));J.pied.updateWorldMatrix(false,true)
 }
}
// ---------- mesure (bancs) : écart entre le point le plus bas de chaque semelle et le sol visible ----------
reglage.mesure=(pivot,st)=>{
 const E=etats.get(pivot)||preparer(pivot);etats.set(pivot,E)
 let scene=pivot;while(scene.parent)scene=scene.parent
 pivot.updateWorldMatrix(true,true);recenser(scene)
 const o=pivot.getWorldPosition(new V),root=o.y;cerner(o.x,o.z)
 return E.jambes.map(J=>{
  let gap=1e9,anim=1e9
  for(const p of J.pts){const w=p.clone().applyMatrix4(J.pied.matrixWorld);gap=Math.min(gap,w.y-sol(st,w.x,w.z,root))}
  const c=J.talon.clone().add(J.pointe).multiplyScalar(.5).applyMatrix4(J.pied.matrixWorld)
  return {gap,x:c.x,z:c.z,y:c.y,appui:J.anim<.018}
 })
}
reglage.sol=(st,x,y)=>{cerner(x,-y);return sol(st,x,-y,st.z)}

