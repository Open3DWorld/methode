---
name: vegetation-and-3d-models
description: "Trees, 3D objects, image to 3D, Blender and licences."
---
🇬🇧 English · [🇫🇷 Français](SKILL.fr.md)

# Trees and objects

## Trees
Positions and heights from LiDAR or the town's inventory. Up close: [EZ-Tree](https://github.com/dgreenheck/ez-tree) or [ProcThreeTree](https://github.com/SamG-Coder/ProcThreeTree) (MIT). Far away: impostors (the tree is photographed from several angles at load time, then shown on a single rectangle).

## Objects and monuments
- Code first (parametric shapes): light, editable, no third-party rights. Statues can be sculpted with distance fields.
- Downloaded models: read each file's licence and keep a credits page.
- Image to 3D (TripoSG, runs on 8 GB of graphics memory): shape is often good, surface weak. In our tests meshes were not watertight and far too dense. Clean and reduce before use.
- Slim down with gltf-transform and meshoptimizer.

## Blender with an agent
Have it render views (front, side, top) and compare them with the reference after each pass.
