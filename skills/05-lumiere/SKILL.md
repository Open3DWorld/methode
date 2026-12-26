---
name: light-and-mood
description: "Shadows, precomputed sky visibility, colour grading, night and seasons."
---
🇬🇧 English · [🇫🇷 Français](SKILL.fr.md)

# Light

## Precomputed sky visibility (our best effect for its cost)
A narrow street receives much less sky than a square. Neither sun shadows nor screen-space occlusion can see it.
~~~
DATA_DIR=data BATIMENTS=site/data/buildings.json python outils/lumiere/bake_ao.py NAME x0 y0 x1 y1
~~~
The result is an image multiplied onto the ground, with no measurable display cost.
**The main trap: trees.** A treetop is read as a wall. Separating them from buildings raised the correlation with an exact computation from 0.21 to 0.99 on 60 points of one street.

## Rendering
- `outils/rendu/look.js`: bloom, haze, grading, miniature effect. `etalonnage.js`: colour table by time of day and clouds, no file to load.
- A single non-finite value can contaminate the bloom and blank the whole image: filter it first.
- Night: keep a deep blue sky, never black; light street lamps where the data places them.
- Seasons: one shared state driving foliage, grass, sky and sun height.
- Real-time shadows are expensive (about 25% of frames per second on foot for us): plan a switch to turn them off.
