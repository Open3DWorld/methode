---
name: 3d-city-performance
description: "Merging, instancing, warm-up and measuring stutters."
---
🇬🇧 English · [🇫🇷 Français](SKILL.fr.md)

# Level 10 · Staying smooth

![Draw calls and triangles per view ](../../docs/img/performance-views.jpg)

For us the limit was mostly **the number of draw calls**, not the screen size. On a RTX 2070 SUPER at 1280×800, walking with the whole town loaded ran at 27 to 39 frames per second, with 2,000 to 4,900 draw calls.

## What helped
| Technique | Tool |
|---|---|
| Merge static geometry by material | `bakeStatic` in `tools/rendering/static-merge.js` |
| Share materials | `mat()` cache |
| Instance repetitions (posts, balusters) | `InstancedMesh` |
| Cast shadows only for real volumes | not for flat steps, rails, markings |
| Warm up around the walker | `tools/rendering/warmup.js` |

## Frozen frames
Without warm-up, textures and shaders are all sent in the first frame that sees them: 0.1 to 0.3 s freezes. Send them in small doses, spread the inventory itself over several frames, decode large images off the main thread. Reuse arrays to limit garbage collection pauses.

## Measure correctly
- Wait **two full frames** after moving the camera.
- Software rendering counts triangles correctly but says nothing about smoothness.
- Compare alternately (A, B, B, A), same camera, several runs.

---
*Figures: data © IGN (Licence Ouverte 2.0); Montpellier layers © Montpellier Méditerranée Métropole and TaM (ODbL); © OpenStreetMap contributors (ODbL). 3D screenshots © OpenWorldFrance, not covered by the MIT licence.*

[← 09-interface-sound](../09-interface-sound/SKILL.md) · [All levels](../../README.md) · [11-audit →](../11-audit/SKILL.md)
