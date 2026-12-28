---
name: stone-facades
description: "Relief façades (pilasters, cornices, pediments, arches, windows) built from references."
---
🇬🇧 English · [🇫🇷 Français](SKILL.fr.md)

# Level 3 · Stone

![Flat windows and relief façade ](../../docs/img/facade-relief.jpg)

*Same wall, same light. A demonstration building made with the published kit, not a real monument.*

![The Arc de triomphe of Montpellier at street level ](../../docs/img/arc.jpg)

## What changed everything
Our first attempt, flat painted façades, was not good. What worked: **real volumes placed in front of the measured wall**, so that the sun draws shadows.

## The kit
| Element | Function |
|---|---|
| Pilaster with base and capital | `pilaster` |
| Stepped cornice, modillions | `cornice`, `modillions` |
| Triangular or arched pediment | `fronton`, `frontonArc` |
| Window with frame, sill, shutters, balcony | `fenetre` |
| Arch, round window, niche, balustrade | `archFrame`, `oculus`, `niche`, `balustrade` |

~~~js
const g = frontGroup(scene, x, y, nx, ny, groundZ);   // local frame of the wall
const stone = mat('#e2d4b6'), glass = mat('#2f3a4a'); // shared materials
pilaster(g, stone, -5, 0, 9);
fenetre(g, { stone, glass }, 0, 4.2, 1.3, 2.4, { ped: 'tri' });
cornice(g, stone, -7, 7, 9);
~~~

## Method
1. Gather street photos and Commons pictures.
2. Pick the main façade from the photos: "the longest free side" is often wrong.
3. A row of similar buildings = one generator and one line of parameters per building.
4. Add only what the references show.
5. Merge by material (level 10).

## Rights
Photos from search engines, videos and architects' drawings are for looking, never for publishing. For every republished image, record author and licence.

## Pitfalls
- An outline wound the wrong way flips the normals: test the sign of the area.
- A new material per part prevents merging: use `mat()`.
- A panel placed at depth 0 hides the windows placed at depth 0.

---
*Figures: data © IGN (Licence Ouverte 2.0); Montpellier layers © Montpellier Méditerranée Métropole and TaM (ODbL); © OpenStreetMap contributors (ODbL). 3D screenshots © OpenWorldFrance, not covered by the MIT licence.*

[← 02-volumes](../02-volumes/SKILL.md) · [All levels](../../README.md) · [04-ground →](../04-ground/SKILL.md)
