// Surface class codes shared between prepare.mjs and render.mjs
export const C = {
  GROUND: 0,    // mineral ground / paving / sidewalk
  BUILDING: 1,  // building (BD TOPO, widened to roof overhangs)
  ROAD: 2,      // roadway
  WATER: 3,
  GRASS: 4,     // lawn / low vegetation area
  SPORT: 5,
  RAIL: 7,      // tram platform / railway track
  BRIDGE: 8,    // structure deck
  PARKING: 9,
  PED: 10,      // pedestrian street, path, stairs (light stone)
  CANOPY: 11,   // tree crown (LiDAR: height > 2 m outside buildings); also serves as a fallback for non-plant objects until fix_objects.mjs has run
  DECK: 13,     // parapet, edge and side face of a bridge deck (beyond the BD TOPO footprint): color taken from the neighboring deck
  OBJECT: 12,   // non-plant object over 2 m (orthophoto infrared): awning, parasol, furniture, bridge side, kiosk, pole; painted with its measured color
};
