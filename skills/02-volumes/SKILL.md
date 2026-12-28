---
name: lidar-volumes
description: "Large buildings, roofs and complex structures faithful to LiDAR without copying its noise."
---
🇬🇧 English · [🇫🇷 Français](SKILL.fr.md)

# Level 2 · Getting volumes right

![Raw and simplified roof mesh ](../../docs/img/volumes-roof.jpg)

*A roof from the Sète test: 14,795 triangles down to 5,695, outline unchanged.*

## How it works
1. **Cut** the surface model exactly along the BD TOPO footprint.
2. **Clean** it: median filters and 0.5 m steps remove cars, overhanging trees and small roof clutter.
3. **Mesh** the roof on a 1 m grid and drape the aerial photo on it.
4. **Raise walls** from the ground to the roof edge, following the outline every metre.
5. **Simplify** with meshoptimizer, outline locked, 0.15 m error.

## Run it
~~~
pip install -r requirements.txt
DATA_DIR=tools/map/data python tools/volumes/lidar_mass.py NAME 0.25 building_id …
node tools/volumes/mass_simplify.mjs NAME 0.15
~~~
Run level 1 first. The building identifiers are in `site/data/buildings.json`. `FLAT=id,id` forces a flat roof. `LAYER=PCRS34` uses the 5 cm imagery available in Hérault; the default is the national orthophoto.

## Golden rule: regularise
Copying the survey gives stair-step edges, broken slabs and zigzags.
- Smooth outlines (iso-line of a blurred mask) and connect continuous parts.
- Cut only at real steps (slope above 45%). Do not round ramps into "floors".
- LiDAR sees nothing under a footbridge: fill in if the height matches on both sides.
- Take heights from the core of the object: at the edge, the median mixes in the ground.

## Check
Look at one overhead view and one close oblique view against photos. A faithful copy of the noise is a defect.

---
*Figures: data © IGN (Licence Ouverte 2.0); Montpellier layers © Montpellier Méditerranée Métropole and TaM (ODbL); © OpenStreetMap contributors (ODbL). 3D screenshots © OpenWorldFrance, not covered by the MIT licence.*

[← 01-map](../01-map/SKILL.md) · [All levels](../../README.md) · [03-facades →](../03-facades/SKILL.md)
