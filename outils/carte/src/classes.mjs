// Codes de classes de surface partagés entre prepare.mjs et render.mjs
export const C = {
  GROUND: 0,    // sol minéral / pavé / trottoir
  BUILDING: 1,  // bâtiment (BD TOPO, élargi aux débords de toit)
  ROAD: 2,      // chaussée
  WATER: 3,
  GRASS: 4,     // pelouse / zone de végétation basse
  SPORT: 5,
  RAIL: 7,      // plate-forme de tramway / voie ferrée
  BRIDGE: 8,    // tablier d'ouvrage
  PARKING: 9,
  PED: 10,      // rue piétonne, sentier, escalier (pierre claire)
  CANOPY: 11,   // houppier d'arbre (LiDAR : hauteur > 2 m hors bâti) ; sert aussi de repli pour les objets non végétaux tant que fix_objects.mjs n'est pas passé
  DECK: 13,     // parapet, bord et face latérale d'un tablier de pont (au-delà de l'emprise BD TOPO) : couleur prise sur le tablier voisin
  OBJECT: 12,   // objet de plus de 2 m NON végétal (infrarouge de l'orthophoto) : auvent, parasol, mobilier, flanc de pont, kiosque, mât ; peint avec sa couleur mesurée
};
