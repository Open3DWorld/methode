---
name: water-weather-shaders
description: "Water, rain, wet ground and rules for shaders over a city."
---
🇬🇧 English · [🇫🇷 Français](SKILL.fr.md)

# Level 6 · Water, weather, shaders

![The Peyrou water tower and its basin ](../../docs/img/peyrou-rue.jpg)

## Rules we set ourselves
| Rule | Why |
|---|---|
| Patch existing materials (`onBeforeCompile`) instead of adding passes | every pass costs a full frame |
| Count textures: 16 per shader | the limit we hit on Mac |
| One URL parameter to switch each effect off (`?eau=0`) | compare before and after |
| Off on mobile until a real phone has tested it | emulation is not a phone |

## Water
- Colour follows the **distance to the bank**, with a visible bed at the edge and a contact line.
- Slow swell, sun glints, grazing reflection (Fresnel).
- No mirror and no second render of the scene.
- Without a survey of the bed, depth is an appearance, not a measurement. Say so.

## Rain and wet ground
Rain relies on [AllWeatherJS](https://github.com/maxliebscher/AllWeatherJS) (MIT). The wet ground uses irregular puddles, water in the joints and reflections of lit shop windows, without adding a single texture. Real weather comes from Open-Meteo (check the terms for commercial use).

## Debugging
- Chromium with `--use-angle=swiftshader` is enough to read a shader compile error without a graphics card.
- To find the object under a pixel, cast a ray and list every surface it crosses.

---
*Figures: data © IGN (Licence Ouverte 2.0); Montpellier layers © Montpellier Méditerranée Métropole and TaM (ODbL); © OpenStreetMap contributors (ODbL). 3D screenshots © OpenWorldFrance, not covered by the MIT licence.*

[← 05-light](../05-light/SKILL.md) · [All levels](../../README.md) · [07-models →](../07-models/SKILL.md)
