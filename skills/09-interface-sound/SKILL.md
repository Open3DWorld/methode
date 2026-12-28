---
name: interface-and-sound
description: "An interface that fades behind the map, and a synthesised soundscape."
---
🇬🇧 English · [🇫🇷 Français](SKILL.fr.md)

# Level 9 · Interface and sound

![Spectrograms of the test scenes ](../../docs/img/sound-scenes.jpg)

*Our sound test scenes (labels in French): bells, fountains, garden by day and night, river weir, passing tram.*

## Interface
- The city is the product: little text, no useless labels.
- Click a building for a card with source and licence.
- Test at 390 px wide: buttons and labels overlap quickly.

## Sound without any audio file
Web Audio synthesises air, traffic, birds, fountains, river, trams and bells.
- You **listen from the point you look at**; orientation follows the camera.
- Each source has a range that grows as you zoom in.
- An inaudible source is disconnected: it costs nothing.
- Off by default. Enabled, about 0.3 ms per update.

## Test without ears, then listen
Render the scenes offline (`OfflineAudioContext`) and check levels (about −30 dBFS in a street, −40 overhead, peaks under −6), distance and zoom effects, left/right balance. Numbers do not say whether it is pleasant: **someone has to listen**. The sound module is not included.

## Pitfalls
- Water and wind: filtered pink noise. White noise hisses.
- A slow oscillator plugged into a parameter **adds** to its value: its depth is an absolute amplitude. One of ours made the air bed seven times too loud.

---
*Figures: data © IGN (Licence Ouverte 2.0); Montpellier layers © Montpellier Méditerranée Métropole and TaM (ODbL); © OpenStreetMap contributors (ODbL). 3D screenshots © OpenWorldFrance, not covered by the MIT licence.*

[← 08-movement](../08-movement/SKILL.md) · [All levels](../../README.md) · [10-performance →](../10-performance/SKILL.md)
