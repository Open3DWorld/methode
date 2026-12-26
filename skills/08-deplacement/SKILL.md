---
name: walking-in-the-city
description: "Street-level view, collisions, steps on slopes, guided tours."
---
🇬🇧 English · [🇫🇷 Français](SKILL.fr.md)

# Walking inside

We did **not** use a physics engine for the city: simple rules are enough.

- Collisions: building footprints in a grid, 45 cm radius, sliding along walls, 30 cm step at most. Trees and street furniture: `outils/deplacement/collisions.js`.
- Feet on slopes and steps: `outils/deplacement/pieds.js` (inverse kinematics, support foot locked). Written for our skeleton: adapt it.
- Camera at 1.70 m; the map stays the reference for loading.
- Test: dozens of random walks into walls, zero positions inside.
- Guided tours: route computed in the streets (A* on a grid), not drawn by hand.

For vehicles or falling objects, look at Rapier: we only tested it separately.
