---
name: live-data
description: "Bring a 3D city to life with live open data: transit, bikes, rivers, weather."
---
🇬🇧 English · [🇫🇷 Français](SKILL.fr.md)

# The world, live

Open data lets you recreate reality (terrain, buildings), then bring it to life.

| Data | Where | What to do |
|---|---|---|
| Trams and buses | GTFS-RT on transport.data.gouv.fr | place vehicles on their route |
| Bikes | GBFS | fill the stations |
| Rivers | Hub'Eau | set the water level |
| Weather | Open-Meteo | rain, clouds, light |

- Show source and time. Stale data is never presented as live.
- Between two readings the position is computed: say so.
- If the browser cannot read the feed, use a closed-list relay with caching.
- Plan for failure: the city must stay usable without the feed.
- Never identifiable people.

Licences differ from feed to feed (Licence Ouverte, ODbL, CC BY): read and credit them.
