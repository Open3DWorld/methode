---
name: vegetation-and-3d-models
description: "Trees, 3D objects, image to 3D, Blender and licences."
---
🇬🇧 English · [🇫🇷 Français](SKILL.fr.md)

# Level 7 · Trees and objects

![Tree tops found in the LiDAR ](../../docs/img/trees.jpg)

*A public garden in Sète.*

## How each tree is found
1. Keep the *tree crown* cells of level 1, between 3.5 and 32 m high.
2. A **tree top** is a point higher than its neighbours up to 3 m around.
3. Keep tops at least 5 m apart, tallest first: you get position and height.

Some circles can fall on roofs or structures missing from BD TOPO. `fix_objects.mjs` uses the infrared photo to separate plants from objects; it was not part of our test sequence.

**Species**: OpenStreetMap tags (genus, species) attached to the nearest detected tree tell palms, stone pines and cypresses apart.

## Drawing them
| Distance | Technique |
|---|---|
| Close | generated trees: [EZ-Tree](https://github.com/dgreenheck/ez-tree), [ProcThreeTree](https://github.com/SamG-Coder/ProcThreeTree) (MIT) |
| Far | impostors: each variant photographed from 12 directions and 4 heights at load time, then shown on one rectangle |

## Objects and monuments
![A tram and a bus shelter ](../../docs/img/tram.jpg)

- **Code first**: parametric shapes are light, editable and free of third-party rights. Trams were modelled this way; statues were sculpted with distance fields.
- **Downloaded models**: read each file's licence, keep a credits page.
- **Image to 3D** (TripoSG, runs on 8 GB of graphics memory): shape often good, surface weak. Our meshes were not watertight and far too dense. Clean and reduce first.
- Slim down with gltf-transform and meshoptimizer.

## Blender with an agent
Have it render front, side and top views, and compare them with the reference after each pass.

---
*Figures: data © IGN (Licence Ouverte 2.0); Montpellier layers © Montpellier Méditerranée Métropole and TaM (ODbL); © OpenStreetMap contributors (ODbL). 3D screenshots © OpenWorldFrance, not covered by the MIT licence.*

[← 06-water-shaders](../06-water-shaders/SKILL.md) · [All levels](../../README.md) · [08-movement →](../08-movement/SKILL.md)
