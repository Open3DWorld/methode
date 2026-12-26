---
name: lidar-volumes
description: "Large buildings, roofs and complex structures faithful to LiDAR without copying its noise."
---
🇬🇧 English · [🇫🇷 Français](SKILL.fr.md)

# Getting volumes right

~~~
python outils/volumes/lidar_mass.py NAME 0.25 building_id …
node outils/volumes/mass_simplify.mjs NAME 0.15
~~~
`DATA_DIR` and `ORIGINE` point to your data. `FLAT=id,id` forces a flat roof. The roof photo uses the IGN layer in `COUCHE` (`PCRS34` = Hérault; elsewhere `ORTHOIMAGERY.ORTHOPHOTOS`).

## Golden rule: regularise
Copying the survey gives stair-step edges, broken slabs and zigzags.
- Smooth outlines (iso-line of a blurred mask) and connect continuous parts.
- Cut only at real steps (slope > 45%). Do not round ramps into "floors".
- LiDAR sees nothing under a footbridge: fill in if the height matches on both sides.
- Take heights from the core of the object: at the edge, the median mixes in the ground.
- Before modelling, check on the aerial view which building is the right one.
