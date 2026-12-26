---
name: water-weather-shaders
description: "Water, rain, wet ground and rules for shaders over a city."
---
🇬🇧 English · [🇫🇷 Français](SKILL.fr.md)

# Water, weather, shaders

## Rules we set ourselves
- Patch existing materials (`onBeforeCompile`) rather than adding render passes.
- Count textures: 16 per shader is the limit on Mac.
- Every effect has a URL parameter to switch it off and compare (`?eau=0`).
- Off on mobile until a real phone has tested it.

## Water
Colour by distance to the bank, visible bed at the edge, slow swell, grazing reflection (Fresnel). No mirror, no second render. Without a survey of the bed, depth is an appearance, not a measurement.

## Rain and weather
Rain relies on [AllWeatherJS](https://github.com/maxliebscher/AllWeatherJS) (MIT). Wet ground: irregular puddles, water in the joints, shop window reflections. Real weather: Open-Meteo (check the terms for commercial use).

## Compiling without a graphics card
Chromium with `--use-angle=swiftshader` is enough to read a shader error.
