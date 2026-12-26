---
name: open-data-map
description: "Build the terrain, buildings and colours of a French town from LiDAR HD, BD TOPO and BD ORTHO."
---
🇬🇧 English · [🇫🇷 Français](SKILL.fr.md)

# The city rises from the ground

Scripts: `outils/carte/src/` (Node). No API key: everything comes from the IGN Géoplateforme.

1. Copy `outils/carte/config/exemple-nimes.json` and change the `sw` / `ne` corners (longitude, latitude). Start small.
2. Run in order:
~~~
node fetch_data.mjs config.json data          # 0.5 m LiDAR terrain and surface + BD TOPO
node prepare.mjs data                         # classes, buildings
node fetch_ortho.mjs data --irc               # colour and infrared aerial photo
node lean_field.mjs data                      # perspective offset of the photo
node sun_probe2.mjs data --out sun2.json      # sun direction when the photo was taken
node colorize.mjs data --workers 4            # measured colours, shadows removed
node fetch_bdtopo_attrs.mjs data
node walls.mjs data                           # façade colours
~~~
3. Then choose:
   - 3D model: `ORIGINE=E,N node outils/maquette/prep3d.mjs data - site/data` (needs ImageMagick; E,N = origin point in Lambert-93);
   - isometric view: `node tiles.mjs --data data --out out --style day`, then `make_pyramid.mjs` and `assemble_level.mjs`.

## Check
- Verify LiDAR HD coverage before downloading everything.
- Compare ground colour with the aerial photo (`colorize.mjs` discards shadows and cars).
- `walls.mjs` holds palettes and monuments tuned for Montpellier: **adapt them** (`LANDMARKS` and `ANTIGONE` lists).

## Pitfalls
- LiDAR sees trees as obstacles and glass façades as foliage (`fix_facade_noise.mjs`, `fix_roof_edges.mjs`).
- A window grid applied everywhere gives windows to a triumphal arch: treat monuments separately.
- The main Overpass server can ban your address: have a mirror and send one request at a time.
