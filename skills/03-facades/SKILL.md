---
name: stone-facades
description: "Relief façades (pilasters, cornices, pediments, arches, windows) built from references."
---
🇬🇧 English · [🇫🇷 Français](SKILL.fr.md)

# Stone

Our first attempt, flat painted façades, was not good. What changed the result: real volumes placed in front of the measured wall, catching the light.

- `outils/facades/relief.js`: `box`, `pilaster`, `cornice`, `modillions`, `fronton`, `archFrame`, `fenetre`, `oculus`, `niche`, `balustrade`.
- `outils/facades/kit.js`: `frontGroup` (local frame of a wall), `facadeDecal`, `pediment`, `belfry`.

## Method
1. References: street photos (Panoramax), Wikimedia Commons, your own photos.
2. Pick the main façade from photos: "the longest free side" is often wrong.
3. A row of similar buildings = one generator and one line of parameters per building.
4. Add only what the references show.

## Rights
Photos from search engines, videos and architects' drawings are for looking, never for publishing. For every republished image, record author and licence.

## Pitfalls
- An outline wound the wrong way flips normals (test the sign of the area).
- A new material per part prevents merging: use the `mat()` cache.
