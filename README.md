# La Méthode OpenWorldFrance

Comment recréer un morceau de France en 3D, avec des données ouvertes, Three.js et un agent IA.
**Le principe : des données ouvertes pour recréer le monde réel, et des données en direct pour le faire vivre.**

Le guide, les skills et les outils viennent de la construction de Montpellier : ce qui a marché, et ce qui a raté.

![Montpellier, place de la Comédie](docs/comedie.png)

## Commencer

1. Cloner ce dépôt.
2. Donner à son agent (Claude Code, Codex, ou autre) le dossier `skills/`.
3. Lui dire : « Lis skills/00-methode, puis fais le niveau 1 pour ma commune. »

**Le plus rapide pour voir sa commune :** `node outils/demarrer.mjs <code INSEE>` dans le dépôt [openworldfrance](https://github.com/Open3DWorld/openworldfrance) (terrain et bâtiments IGN, licence non commerciale).

## L'échelle

| Niveau | Résultat | Skill |
|---|---|---|
| 0 | Travailler avec un agent sans se faire balader | [00-methode](skills/00-methode/SKILL.md) |
| 1 | Relief, bâtiments, couleurs mesurées | [01-carte](skills/01-carte/SKILL.md) |
| 2 | Volumes fidèles au LiDAR | [02-volumes](skills/02-volumes/SKILL.md) |
| 3 | Façades et pierre | [03-facades](skills/03-facades/SKILL.md) |
| 4 | Sols, rues, murs, escaliers | [04-sols](skills/04-sols/SKILL.md) |
| 5 | Lumière, nuit, saisons | [05-lumiere](skills/05-lumiere/SKILL.md) |
| 6 | Eau, pluie, shaders | [06-eau-shaders](skills/06-eau-shaders/SKILL.md) |
| 7 | Arbres et objets 3D | [07-modeles](skills/07-modeles/SKILL.md) |
| 8 | Marcher dedans : collisions et pas | [08-deplacement](skills/08-deplacement/SKILL.md) |
| 9 | Interface et son | [09-interface-son](skills/09-interface-son/SKILL.md) |
| 10 | Rester fluide | [10-performance](skills/10-performance/SKILL.md) |
| 11 | Prouver que c'est fidèle | [11-controle](skills/11-controle/SKILL.md) |
| 12 | Faire vivre la ville en direct | [12-donnees-en-direct](skills/12-donnees-en-direct/SKILL.md) |

## Ce que ce dépôt est, et n'est pas

- Il contient la méthode et des outils réutilisables.
- Il ne contient ni la carte de Montpellier, ni ses monuments, ni nos photos de référence.
- Il ne fournit pas de visualiseur 3D clé en main : l'agent l'écrit avec Three.js.
- La chaîne complète n'a **pas encore été rejouée de zéro sur une autre commune**. Vos retours sont bienvenus.

Données et outils tiers : [CREDITS.md](CREDITS.md). Projet : [openworldfrance.fr](https://openworldfrance.fr).

## Le standard

Pour connecter votre carte aux autres : [Standard OpenWorld](https://github.com/Open3DWorld/openworld-standard).
