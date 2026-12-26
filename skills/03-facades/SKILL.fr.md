---
name: facades-pierre
description: "Façades en relief (pilastres, corniches, frontons, arcs, fenêtres) à partir de références."
---
🇫🇷 Français · [🇬🇧 English](SKILL.md)

# La pierre

Notre premier essai, des façades peintes à plat, n'était « pas ouf ». Ce qui a changé le résultat : de vrais volumes posés devant le mur mesuré, qui accrochent la lumière.

- `outils/facades/relief.js` : `box`, `pilaster`, `cornice`, `modillions`, `fronton`, `archFrame`, `fenetre`, `oculus`, `niche`, `balustrade`.
- `outils/facades/kit.js` : `frontGroup` (repère local d'un mur), `facadeDecal`, `pediment`, `belfry`.

## Méthode
1. Références : photos de rue (Panoramax), Wikimedia Commons, vos propres photos.
2. Choisir la façade principale sur les photos : « le côté libre le plus long » est souvent faux.
3. Une série d'immeubles semblables = un générateur et une ligne de paramètres par immeuble.
4. N'ajouter que ce qu'on voit sur les références.

## Droits
Les photos de moteurs de recherche, de vidéos et les plans d'architecte servent à regarder, jamais à publier. Pour toute image republiée : noter auteur et licence.

## Pièges
- Un contour tourné dans le mauvais sens inverse les normales (tester le signe de l'aire).
- Un matériau neuf par pièce empêche la fusion : utiliser le cache `mat()`.
