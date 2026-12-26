---
name: 3d-city-performance
description: "Merging, instancing, warm-up and measuring stutters."
---
🇬🇧 English · [🇫🇷 Français](SKILL.fr.md)

# Staying smooth

For us the limit was mostly the number of draw calls, not the screen size.

- Merge static geometry by material: `bakeStatic` (`outils/rendu/fusion-statique.js`).
- Instance repetitions. Cast shadows only for real volumes.
- Warm up around the walker (`outils/rendu/prechauffe.js`): otherwise textures and shaders all go in the first frame that sees them, and it freezes.
- Spread uploads to the graphics card; reuse arrays to avoid garbage collection pauses.

## Measure correctly
- Wait two full frames after moving the camera: measured too early, we read 7.7 million triangles instead of 14.5.
- Software rendering counts triangles correctly but says nothing about smoothness.
- Compare alternately (A, B, B, A), same camera, several runs.
