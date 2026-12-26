---
name: performance-ville-3d
description: "Fusion, instances, préchauffage et mesure des saccades."
---
🇫🇷 Français · [🇬🇧 English](SKILL.md)

# Rester fluide

Chez nous la limite était le plus souvent le nombre d'appels de dessin, pas la taille de l'écran.

- Fusionner le fixe par matériau : `bakeStatic` (`outils/rendu/fusion-statique.js`).
- Instancier les répétitions. Ombre portée seulement pour les vrais volumes.
- Préchauffer autour du marcheur (`outils/rendu/prechauffe.js`) : sans cela, textures et shaders partent dans la première image qui les voit et elle se fige.
- Étaler les envois à la carte graphique ; réutiliser les tableaux pour éviter les pauses du ramasse-miettes.

## Mesurer juste
- Attendre deux images complètes après avoir bougé la caméra : mesuré trop tôt, nous lisions 7,7 millions de triangles au lieu de 14,5.
- Le rendu logiciel compte juste les triangles, mais ne dit rien de la fluidité.
- Comparer en alternance (A, B, B, A), même caméra, plusieurs passages.
