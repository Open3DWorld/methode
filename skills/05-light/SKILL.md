---
name: light-and-mood
description: "Shadows, precomputed sky visibility, colour grading, night and seasons."
---
🇬🇧 English · [🇫🇷 Français](SKILL.fr.md)

# Level 5 · Light

![Sky visibility computed from LiDAR ](../../docs/img/light-sky.jpg)

*How much sky each point of central Montpellier sees. Narrow streets are dark, squares are bright.*

## Precomputed sky visibility: our best effect for its cost
A narrow street receives far less sky than a square. Sun shadows cannot see it, screen-space occlusion only looks a few metres around.

For each metre of ground: look in **32 directions up to 120 m**, keep the highest horizon, average the squared cosine. The result is an image multiplied onto the ground, with a factor between 0.45 and 1 and no measurable display cost.

**The main trap: trees.** A treetop just above a point was read as a wall. Computing the horizon without vegetation, then darkening under canopy, raised the correlation with an exact computation from **0.21 to 0.99** on 60 points of one street.

~~~
DATA_DIR=tools/map/data BUILDINGS=site/data/buildings.json python tools/lighting/bake_ao.py NAME x0 y0 x1 y1
~~~
Coordinates are metres from the south-west corner of your data grid (`e0`, `n0` in `meta.json`). Allow about 20 s per 100,000 points.

## Rendering
![Old town at dusk ](../../docs/img/nuit.jpg)

- `tools/rendering/look.js`: soft bloom, haze, S curve, cool shadows and warm highlights, miniature blur.
- `grading.js`: a small colour table computed from time of day and clouds, no file to load.
- A single non-finite value can contaminate the bloom and blank the whole image: filter it first.

## Night and seasons (method; modules not included)
- Deep blue sky, never black; a cold moon replaces the sun; lamps light up where the data places them; about one window in three is lit.
- One shared season state drives foliage, grass, sky and sun height: about 54° in summer, 40° at equinoxes, 21° in winter at 43.6° N.

## Cost
Real-time shadows cost about 25% of frames per second on foot for us: give users a switch.

---
*Figures: data © IGN (Licence Ouverte 2.0); Montpellier layers © Montpellier Méditerranée Métropole and TaM (ODbL); © OpenStreetMap contributors (ODbL). 3D screenshots © OpenWorldFrance, not covered by the MIT licence.*

[← 04-ground](../04-ground/SKILL.md) · [All levels](../../README.md) · [06-water-shaders →](../06-water-shaders/SKILL.md)
