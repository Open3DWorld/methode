---
name: reusable-3d-assets
description: "Improve a project object (tram, sign, furniture, car) and publish it as a downloadable GLB pack."
---
🇬🇧 English · [🇫🇷 Français](SKILL.fr.md)

# Level 13 · Reusable 3D objects

![The five exported trams with their liveries](../../docs/img/assets-trams.jpg)

*Five trams drawn in code, exported from the map and reloaded in Blender.*

## The loop
1. **Find the latest version.** The published app can lag behind the working scripts. We exported old trams twice.
2. **Check the rights** before exporting (below).
3. **Improve**: reference photos, one change at a time, on a copy.
4. **Export** to GLB, in metres, with wheels and moving parts separate.
5. **Reload the exported file**, not the working scene, and look at the picture.
6. **Get a decision** on three pilots before producing the series.
7. **Publish** the ZIP, download it again and compare one file.

## Which technique
| Object | What worked | What did not |
|---|---|---|
| Road signs | free SVG files from Wikimedia Commons, then PNG and GLB | redrawing them without first looking for existing ones |
| Trams, street furniture | code (three.js), photos side by side, several passes | |
| Cars | starting from a model we are allowed to modify | drawing them entirely in code: not convincing enough |

Code works well for regular shapes. For car bodies we did not reach the expected level.

**Reworking a car** (separate wheels, colour choice, glossy paint) makes the file more useful but **barely changes its look**: the shape is still the author's.

## The trams, step by step
1. A correct outline: lengths, number of cars, nose profile.
2. The livery painted on a canvas, used as a texture.
3. The details that sell it: reflective glazing, destination display, head and tail lights, wheels, bellows, roof equipment.
4. One continuous path followed by the whole set, so it does not break apart in curves.

## Rights
- **Changing a model gives you no rights over it.** The original licence and credit follow the reworked version.
- CC BY: modifying and sharing allowed, with credit and a note of changes. CC0: free. Sketchfab "Standard": the files may not be redistributed.
- A displayed licence proves nothing if the textures come from a game. Read the material and image names.
- Brands, logos and artworks (an artist's livery) stay with their owners.
- Say clearly what is not yours.

## Tools
| Tool | Purpose |
|---|---|
| [export_glb.mjs](../../tools/assets/export_glb.mjs) | a three.js object to GLB in Node, drawn textures included |
| [rework_car.py](../../tools/assets/rework_car.py) | Blender: separate wheels, colour variants, glossy paint |
| [check_glb.py](../../tools/assets/check_glb.py) | Blender: reload the GLB files, one image per colour, wheels turned |
| [studio.py](../../tools/assets/studio.py) | the same neutral lighting for every comparison |
| [board.py](../../tools/assets/board.py) | contact sheet |

~~~
npm install && pip install -r requirements.txt
cd tools/assets
node export_glb.mjs examples/street-plate.mjs plate.glb
blender -b --factory-startup -P rework_car.py -- my-cars.json out     # template: examples/cars.example.json
blender -b --factory-startup -P check_glb.py -- out renders
python board.py board.jpg 3 renders/*.png
~~~

![Two cars, three colours each](../../docs/img/assets-variants.jpg)

Colours use the glTF extension `KHR_materials_variants`. We checked it by reloading the files, not in Unity, Unreal or Godot.

## Pitfalls we hit
- Outside a browser, the three.js exporter writes **black textures**: we put the images back into the GLB.
- `resvg` rejects SVG files sized in millimetres or points until you give a resolution (`dpi=96`).
- Wikimedia limits request rates: send a User-Agent with a contact and honour `Retry-After`.
- Downloaded models do not share a scale: measure each file.
- A wheel only separates cleanly if it is made of its own mesh parts.
- Check a picture: a file can export without error and come out with no wheels, or all white.

## Packs made this way
[Road signs](https://github.com/Open3DWorld/signalisation-france) · [Street](https://github.com/Open3DWorld/rue-francaise) · [Transit](https://github.com/Open3DWorld/transports-france) · [Vegetation](https://github.com/Open3DWorld/vegetation-sud)

---
*Cars in the picture: "Nouvelle Peugeot 208 - lowpoly" by [GrunyStudio](https://sketchfab.com/3d-models/3d4a1578573645de9a2915e93b7edcf7) and "Peugeot 3008" by [David_Holiday](https://sketchfab.com/3d-models/3e5e14fdb1f94f25a5b572caf518f55d), CC BY 4.0, modified. Trams © OpenWorldFrance. Pictures are not covered by the MIT licence.*

[← 12-live-data](../12-live-data/SKILL.md) · [All levels](../../README.md)
