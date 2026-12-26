---
name: ground-and-streets
description: "Accurate streets, paving, road markings, walls and stairs."
---
🇬🇧 English · [🇫🇷 Français](SKILL.fr.md)

# The ground

- Aerial photo: BD ORTHO everywhere; PCRS imagery (about 5 cm) where the local authority produced it (`pcrs_fetch.py`).
- Walls and steps: if your metropolis publishes its vector PCRS (announced accuracy of a few centimetres), use the top and bottom edges instead of guessing.
- Markings: draw them as textures on smoothed outlines (from OpenStreetMap), do not stretch the blurry photo.
- Draping a shape on terrain: fine grid and per-vertex height, otherwise large triangles cut through the ground.

## Diagnosing strange ground
The ground stacks several layers (terrain, road, markings). Hide them one by one before touching the shader.
