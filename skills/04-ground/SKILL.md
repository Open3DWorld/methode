---
name: streets-and-ground
description: "Identify roadway and sidewalk, and rebuild kerbs, markings, walls, stairs and street furniture."
---
🇬🇧 English · [🇫🇷 Français](SKILL.fr.md)

# Level 4 · Streets and ground

![Four steps from aerial image to roadway and sidewalk ](../../docs/img/streets-steps.jpg)

*Around the Opéra Comédie, Montpellier.*

## Why an aerial photo is not enough
Roadway recognised from colours alone gave wavy edges and holes. What fixed it: a **surveyed street plan**. In France it is called PCRS; some local authorities publish it in vector form. Montpellier's (ODbL) comes from vehicle-mounted surveys of 2021 to 2023, with an announced accuracy of 7.5 cm: kerbs, façades, doorsteps, walls, stairs and road paint are separate 3D lines.

## How roadway and sidewalk are told apart
`tools/streets/classify.py` works on a 10 cm grid.
1. **Barriers**: façades, doorsteps, walls, fences, low kerbs, planters, tree surrounds, and building footprints shrunk by 0.8 m.
2. **Public space**: close gaps up to about 2 m, then keep the connected areas that contain street objects.
3. **Which side of the kerb**: cast rays from each kerb line. Reaching a façade first means sidewalk; reaching another kerb or road paint first means roadway. Heights vote too: the road side sits about 12 cm below the kerb top.
4. **Spread** from those seeds without crossing kerbs: roadway on one side, pedestrian on the other, including gutters and façade feet.
5. **Raise field**: 1 for a raised sidewalk, 0 for a flush platform, smoothed for ramps and driveways.
6. **Clean up** with the aerial imagery: check the material and remove gardens.

## Run it
~~~
python tools/streets/prepare_window.py SHP_DIR work/window -850 -130 -610 50 --origin 771675,6279175
CLS_WIN=-850,-610,-130,50 python tools/streets/classify.py work/window work/out site/data/buildings.json
~~~
Note the order: `prepare_window` takes `xmin ymin xmax ymax`, `CLS_WIN` takes `xmin,xmax,ymin,ymax`. Use the same origin as your 3D model. `--crs l93` if your file is in Lambert-93 rather than CC43. Layer names follow Montpellier's file: rename them for another one. Output: `cls.npy` and `raise.npy`. Turning them into a 3D mesh is not included.

## No street plan in your town?
We drew the roadway from BD TOPO centre lines: constant width per segment (otherwise lanes × 3.1 m), rounded ends, merged junctions, buildings subtracted, a 2.5 m sidewalk band behind a kerb.

## Rebuilding what stands on the street
These scripts are specific to Montpellier and not included; the rules are what matters.

| Element | Source | Rule |
|---|---|---|
| Lane markings | OpenStreetMap | French dashed line 3 m / 10 m, solid before lights; arrows only where lanes are tagged |
| Signs and lights | OpenStreetMap points | placed on the right edge, facing incoming traffic |
| Tram rails | OpenStreetMap tracks | heights from BD TOPO on bridges |
| Street lamps | city open data | wall bracket if within 0.8 m of a building, otherwise a 4, 8 or 10 m pole by street width, arm towards the road |
| Shelters, bike racks, toilets | city open data | turned towards the nearest road |
| Retaining walls | street plan, top and bottom lines | keep sections at least 0.4 m high |
| Stairs | street plan, 3D step edges | between two opposite risers, the step takes the lower height |

## Diagnosing strange ground
The ground stacks several layers (terrain, road, markings). Hide them one by one before touching the shader.

---
*Figures: data © IGN (Licence Ouverte 2.0); Montpellier layers © Montpellier Méditerranée Métropole and TaM (ODbL); © OpenStreetMap contributors (ODbL). 3D screenshots © OpenWorldFrance, not covered by the MIT licence.*

[← 03-facades](../03-facades/SKILL.md) · [All levels](../../README.md) · [05-light →](../05-light/SKILL.md)
