🇫🇷 Français · [🇬🇧 English](README.md)

# La Méthode OpenWorldFrance

Comment recréer un morceau de France en 3D, avec des données ouvertes, Three.js et un agent IA.
**Le principe : des données ouvertes pour recréer le monde réel, et des données en direct pour le faire vivre.**

Le guide, les skills et les outils viennent de la construction de Montpellier : ce qui a marché, et ce qui a raté.

![La tour de l'Arbre Blanc et le Lez, Montpellier en 3D](docs/img/arbre-blanc.jpg)

## Ce qu'on a construit avec

| | |
|---|---|
| ![Arc de triomphe, à hauteur d'homme](docs/img/arc.jpg) | ![Place de la Comédie](docs/img/comedie.jpg) |
| ![Quartier Antigone vu du ciel](docs/img/antigone.jpg) | ![La vieille ville à la tombée de la nuit](docs/img/nuit.jpg) |
| ![Château d'eau du Peyrou](docs/img/peyrou-rue.jpg) | ![Le Peyrou et l'aqueduc vus du ciel](docs/img/peyrou.jpg) |

## Chaque niveau est illustré

![De la photo aérienne à la chaussée et au trottoir](docs/img/streets-steps.jpg)

Comment les rues, les bâtiments, les arbres et les véhicules sont identifiés, avec les règles, les chiffres et les ratés. Chaque page a ses figures.

## Commencer

1. Cloner ce dépôt, puis lancer `npm install` et `pip install -r requirements.txt`.
2. Donner à son agent (Claude Code, Codex, ou autre) le dossier `skills/`.
3. Lui dire : « Lis skills/00-method, puis fais le niveau 1 pour ma commune. »

**Le plus rapide pour voir sa commune :** `node tools/start.mjs <code INSEE>` dans [openworld-standard](https://github.com/Open3DWorld/openworld-standard) (terrain et bâtiments IGN, MIT). Documentation : <https://doc.openworldfrance.fr>.

## L'échelle

| Niveau | Résultat | Skill |
|---|---|---|
| 0 | Travailler avec un agent sans se faire balader | [00-method](skills/00-method/SKILL.fr.md) |
| 1 | Relief, bâtiments, couleurs mesurées | [01-map](skills/01-map/SKILL.fr.md) |
| 2 | Volumes fidèles au LiDAR | [02-volumes](skills/02-volumes/SKILL.fr.md) |
| 3 | Façades et pierre | [03-facades](skills/03-facades/SKILL.fr.md) |
| 4 | Sols, rues, murs, escaliers | [04-ground](skills/04-ground/SKILL.fr.md) |
| 5 | Lumière, nuit, saisons | [05-light](skills/05-light/SKILL.fr.md) |
| 6 | Eau, pluie, shaders | [06-water-shaders](skills/06-water-shaders/SKILL.fr.md) |
| 7 | Arbres et objets 3D | [07-models](skills/07-models/SKILL.fr.md) |
| 8 | Marcher dedans : collisions et pas | [08-movement](skills/08-movement/SKILL.fr.md) |
| 9 | Interface et son | [09-interface-sound](skills/09-interface-sound/SKILL.fr.md) |
| 10 | Rester fluide | [10-performance](skills/10-performance/SKILL.fr.md) |
| 11 | Prouver que c'est fidèle | [11-audit](skills/11-audit/SKILL.fr.md) |
| 12 | Faire vivre la ville en direct | [12-live-data](skills/12-live-data/SKILL.fr.md) |
| 13 | Refaire un objet et le publier en pack 3D | [13-assets](skills/13-assets/SKILL.fr.md) |

## Ce que ce dépôt est, et n'est pas

- Il contient la méthode et des outils réutilisables.
- Il ne contient ni la carte de Montpellier, ni ses monuments, ni nos photos de référence.
- Il ne fournit pas de visualiseur 3D clé en main : l'agent l'écrit avec Three.js.
- La chaîne complète n'a **pas encore été rejouée de zéro sur une autre commune**. Vos retours sont bienvenus.

Données et outils tiers : [CREDITS.fr.md](CREDITS.fr.md). Projet : [openworldfrance.fr](https://openworldfrance.fr).

## Le standard

Pour connecter votre carte aux autres : [Standard OpenWorld](https://github.com/Open3DWorld/openworld-standard).

## Images

Captures de Montpellier en Pocket 3D, © OpenWorldFrance, **non couvertes par la licence MIT**. Données montrées : © IGN (Licence Ouverte 2.0), © les contributeurs OpenStreetMap (ODbL), Montpellier Méditerranée Métropole (ODbL) ; arbres 3D de PlantCatalog et d'autres auteurs (CC BY 4.0).
