🇬🇧 English · [🇫🇷 Français](README.fr.md)

# The OpenWorldFrance Method

**Open data to rebuild the real world, and live data to bring it to life.**

How to recreate a piece of France in 3D with public data, Three.js and an AI agent. The guide, the skills and the tools come from building Montpellier: what worked, and what failed.

![The Arbre Blanc tower and the Lez river, Montpellier in 3D](docs/img/arbre-blanc.jpg)

## What we built with it

| | |
|---|---|
| ![Arc de triomphe, street level](docs/img/arc.jpg) | ![Place de la Comédie, street level](docs/img/comedie.jpg) |
| ![Antigone district from above](docs/img/antigone.jpg) | ![Old town at dusk](docs/img/nuit.jpg) |
| ![Peyrou water tower, street level](docs/img/peyrou-rue.jpg) | ![Peyrou and the aqueduct from above](docs/img/peyrou.jpg) |

## Getting started

1. Clone this repository.
2. Give your agent (Claude Code, Codex or another) the `skills/` folder.
3. Tell it: "Read skills/00-methode, then do level 1 for my town."

**The fastest way to see your town:** `node outils/demarrer.mjs <INSEE code>` in the [openworldfrance](https://github.com/Open3DWorld/openworldfrance) repository (IGN terrain and buildings, non-commercial licence).

## The ladder

| Level | Result | Skill |
|---|---|---|
| 0 | Work with an agent without being fooled | [00-methode](skills/00-methode/SKILL.md) |
| 1 | Terrain, buildings, measured colours | [01-carte](skills/01-carte/SKILL.md) |
| 2 | Volumes faithful to LiDAR | [02-volumes](skills/02-volumes/SKILL.md) |
| 3 | Façades and stone | [03-facades](skills/03-facades/SKILL.md) |
| 4 | Ground, streets, walls, stairs | [04-sols](skills/04-sols/SKILL.md) |
| 5 | Light, night, seasons | [05-lumiere](skills/05-lumiere/SKILL.md) |
| 6 | Water, rain, shaders | [06-eau-shaders](skills/06-eau-shaders/SKILL.md) |
| 7 | Trees and 3D objects | [07-modeles](skills/07-modeles/SKILL.md) |
| 8 | Walking inside: collisions and footsteps | [08-deplacement](skills/08-deplacement/SKILL.md) |
| 9 | Interface and sound | [09-interface-son](skills/09-interface-son/SKILL.md) |
| 10 | Staying smooth | [10-performance](skills/10-performance/SKILL.md) |
| 11 | Proving it is faithful | [11-controle](skills/11-controle/SKILL.md) |
| 12 | Bringing the city to life with live data | [12-donnees-en-direct](skills/12-donnees-en-direct/SKILL.md) |

## What this repository is, and is not

- It contains the method and reusable tools.
- It contains neither the Montpellier map, nor its monuments, nor our reference photos.
- It does not ship a ready-made 3D viewer: your agent writes it with Three.js.
- The full chain has **not yet been replayed from scratch on another town**. Feedback is welcome.
- Code comments and tool messages are currently in French.

## The standard

To connect your map with others: [OpenWorld Standard](https://github.com/Open3DWorld/openworld-standard).

## Credits and licence

Code and texts: MIT (texts also CC BY 4.0). Third-party data and tools: [CREDITS.md](CREDITS.md).

Screenshots: Montpellier in Pocket 3D, © Enzo Valvasori, **not covered by the MIT licence**. Data shown: © IGN (Licence Ouverte 2.0), © OpenStreetMap contributors (ODbL), Montpellier Méditerranée Métropole (ODbL); 3D trees by PlantCatalog and others (CC BY 4.0).

Project: [openworldfrance.fr](https://openworldfrance.fr).
