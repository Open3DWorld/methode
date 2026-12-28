---
name: open-data-map
description: "Build terrain, buildings, classes and colours of a French town from LiDAR HD, BD TOPO and BD ORTHO."
---
🇬🇧 English · [🇫🇷 Français](SKILL.fr.md)

# Level 1 · The city rises from the ground

![A district of Sète rebuilt with the commands below ](../../docs/img/map-result.jpg)

*A 500 m district of Sète, produced from a fresh clone with the commands on this page.*

## The data
| Data | Gives | Source |
|---|---|---|
| LiDAR HD surface model (DSM), 0.5 m | roofs, trees, everything seen from above | IGN |
| LiDAR HD terrain model (DTM), 0.5 m | bare ground | IGN |
| BD TOPO | footprints, roads, water, vegetation, rails | IGN |
| BD ORTHO, colour and infrared | colours, plants | IGN |

No API key is needed.

## How a town is identified
![Surface model, height, aerial photo and classes ](../../docs/img/map-layers.jpg)

Height above ground is simply DSM − DTM. Then `prepare.mjs` gives **every 50 cm cell one class**.

**1. Paint the vector layers**, in this spirit: vegetation, sport, parking, water, then roads and rails.
- Road width: the BD TOPO carriageway width, otherwise a default by type (5 m single carriageway, 7 m dual, 6 m roundabout, 2.5 m track, 1.6 m path). Drivable roads are at least 3.5 m.
- Paths, stairs and restricted streets become *pedestrian*. Segments above ground become *bridge*, underground ones are skipped.
- Building footprints are numbered, so every cell knows its building.

**2. Correct with the LiDAR**
- Inside a footprint, a cell less than 1.5 m above the ground holds no building: back to ground.
- Walls and roof overhangs: the building number spreads up to 2 m outwards, only downhill.
- Share of sloped roof: cells with a slope between 15% and 100%.
- Higher than 2 m outside any building: *tree crown*.

**3. Find vehicles**: blobs 0.7 to 2.8 m high on roads, parking and squares, of 8 to 160 cells. If at least 35% of a blob lies in the traffic lane, it was moving: it is flattened. Otherwise it is parked and kept. Anything more than 0.7 m high on tram rails is flattened.

![Vehicle candidates ](../../docs/img/map-vehicles.jpg)

*Be critical: in this test many "parked vehicles" are slivers along walls or shrubs in gardens. Check before showing them as cars.*

## How colours are measured
The aerial photo contains shadows, parked cars and a perspective lean. A roof 20 m high is not exactly above its footprint.
1. `lean_field.mjs` estimates that lean per 250 m block.
2. `sun_probe2.mjs` tries every sun azimuth and elevation, and keeps the one whose computed shadows best separate dark and lit pixels.
3. `colorize.mjs` reads the photo at the corrected position and divides out the light and shadow.

![Aerial photo and measured colours ](../../docs/img/map-albedo.jpg)

Walls are invisible from above: `walls.mjs` picks a façade palette from the building's period, use, height, material and roof colour. **These palettes were calibrated on Montpellier: adapt them.**

## Run it
Needs Node 18+ and ImageMagick (Python 3.10+ for levels 2, 4 and 5).
~~~
npm install
cd tools/map
cp config/example-nimes.json config.json      # edit sw / ne (longitude, latitude), start small
cd src
node fetch_data.mjs ../config.json ../data    # terrain, surface, BD TOPO
node prepare.mjs ../data                      # classes and buildings
node fetch_ortho.mjs ../data --irc            # aerial photo
node lean_field.mjs ../data                   # perspective lean
node sun_probe2.mjs ../data                   # sun direction
node colorize.mjs ../data --workers 4         # measured colours
node fetch_bdtopo_attrs.mjs ../data
node walls.mjs ../data                        # façade colours
cd ../../..
node tools/model3d/prep3d.mjs tools/map/data - site/data           # data for a 3D viewer
node tools/map/src/tiles.mjs --data tools/map/data --out out --style day   # isometric image
~~~
The viewer that displays `site/data` in 3D is not included.

## Pitfall: sources do not share the same date
![A garden in the LiDAR, a building site in the photo ](../../docs/img/pitfall-dates.jpg)

Same place in Sète. Write down the date of each source and decide which one wins.

## Other pitfalls
- LiDAR reads glass façades as foliage (`fix_facade_noise.mjs`, `fix_roof_edges.mjs`).
- A window grid applied everywhere gives windows to a triumphal arch: treat monuments separately.

---
*Figures: data © IGN (Licence Ouverte 2.0); Montpellier layers © Montpellier Méditerranée Métropole and TaM (ODbL); © OpenStreetMap contributors (ODbL). 3D screenshots © OpenWorldFrance, not covered by the MIT licence.*

[← 00-method](../00-method/SKILL.md) · [All levels](../../README.md) · [02-volumes →](../02-volumes/SKILL.md)
