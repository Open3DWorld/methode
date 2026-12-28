---
name: live-data
description: "Bring a 3D city to life with live open data: transit, bikes, rivers, weather."
---
🇬🇧 English · [🇫🇷 Français](SKILL.fr.md)

# Level 12 · The world, live

![Trams and buses of Montpellier at one instant ](../../docs/img/live-vehicles.jpg)

*A real reading of the open feed, drawn over the BD TOPO roads.*

## The feeds
| Data | Where | What to do |
|---|---|---|
| Trams and buses | GTFS-RT on transport.data.gouv.fr | place vehicles on their route |
| Bikes | GBFS | fill the stations |
| Rivers | Hub'Eau | set the water level |
| Weather | Open-Meteo | rain, clouds, light |

The [OpenWorld standard](https://github.com/Open3DWorld/openworld-standard) finds the feeds of a town: `node tools/live.mjs <INSEE code>`.

## Rules
- Show source and time. Stale data is never presented as live.
- Between two readings the position is computed: say so.
- If a browser cannot read the feed, use a closed-list relay with caching. Public servers refuse requests that come too fast.
- Plan for failure: the city stays usable without the feed.
- Never identifiable people.

Licences differ from feed to feed (Licence Ouverte, ODbL, CC BY): read and credit them.

---
*Figures: data © IGN (Licence Ouverte 2.0); Montpellier layers © Montpellier Méditerranée Métropole and TaM (ODbL); © OpenStreetMap contributors (ODbL). 3D screenshots © OpenWorldFrance, not covered by the MIT licence.*

[← 11-audit](../11-audit/SKILL.md) · [All levels](../../README.md) · [13-assets →](../13-assets/SKILL.md)
