---
name: walking-in-the-city
description: "Street-level view, collisions, steps on slopes, guided tours."
---
🇬🇧 English · [🇫🇷 Français](SKILL.fr.md)

# Level 8 · Walking inside

![Building footprints and the blocked margin ](../../docs/img/movement-collisions.jpg)

We did **not** use a physics engine for the city: simple rules are enough.

## Rules
| Subject | Value we used |
|---|---|
| Eye height | 1.70 m |
| Walking, brisk, running | 1.6, 4.6, 12 m/s |
| Body radius against walls | 45 cm, sliding along them |
| Longest step per update | 30 cm, so nobody passes through a wall |
| Walls | BD TOPO footprints in a 40 m grid, courtyards included |

Trees, poles and furniture: `tools/movement/collisions.js` derives the obstacle from the shape of the displayed model.

## Feet on the ground
`tools/movement/feet.js` replaces the legs by two-bone inverse kinematics on slopes and steps, locks the supporting foot, tilts the sole. Written for our skeleton: adapt the bone names.

## Test it without eyes
Send 40 random walks into walls and require **zero position inside a building**.

## Guided tours
Routes are computed in the streets (A* on a 2 m grid, walls widened by 0.75 m, corners rounded then checked), never drawn by hand. Ours go from Place de la Comédie to the Peyrou, 937 m.

For vehicles or falling objects, look at Rapier: we only tested it separately.

---
*Figures: data © IGN (Licence Ouverte 2.0); Montpellier layers © Montpellier Méditerranée Métropole and TaM (ODbL); © OpenStreetMap contributors (ODbL). 3D screenshots © OpenWorldFrance, not covered by the MIT licence.*

[← 07-models](../07-models/SKILL.md) · [All levels](../../README.md) · [09-interface-sound →](../09-interface-sound/SKILL.md)
