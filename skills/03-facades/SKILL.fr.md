---
name: stone-facades
description: "Façades en relief (pilastres, corniches, frontons, arcs, fenêtres) à partir de références."
---
🇫🇷 Français · [🇬🇧 English](SKILL.md)

# Niveau 3 · La pierre

![Fenêtres à plat et façade en relief (légendes en anglais) ](../../docs/img/facade-relief.jpg)

*Même mur, même lumière. Un bâtiment de démonstration fait avec le kit publié, pas un vrai monument.*

![L'Arc de triomphe de Montpellier à hauteur d'homme ](../../docs/img/arc.jpg)

## Ce qui a tout changé
Notre premier essai, des façades peintes à plat, n'était pas bon. Ce qui a marché : **de vrais volumes posés devant le mur mesuré**, pour que le soleil dessine des ombres.

## Le kit
| Élément | Fonction |
|---|---|
| Pilastre avec base et chapiteau | `pilaster` |
| Corniche à degrés, modillons | `cornice`, `modillions` |
| Fronton triangulaire ou cintré | `fronton`, `frontonArc` |
| Fenêtre avec encadrement, appui, volets, balcon | `fenetre` |
| Arc, oculus, niche, balustrade | `archFrame`, `oculus`, `niche`, `balustrade` |

~~~js
const g = frontGroup(scene, x, y, nx, ny, solZ);      // repère local du mur
const stone = mat('#e2d4b6'), glass = mat('#2f3a4a'); // matériaux partagés
pilaster(g, stone, -5, 0, 9);
fenetre(g, { stone, glass }, 0, 4.2, 1.3, 2.4, { ped: 'tri' });
cornice(g, stone, -7, 7, 9);
~~~

## Méthode
1. Réunir photos de rue et images Commons.
2. Choisir la façade principale sur les photos : « le côté libre le plus long » est souvent faux.
3. Une série d'immeubles semblables = un générateur et une ligne de paramètres par immeuble.
4. N'ajouter que ce qu'on voit sur les références.
5. Fusionner par matériau (niveau 10).

## Droits
Les photos de moteurs de recherche, les vidéos et les plans d'architecte servent à regarder, jamais à publier. Pour toute image republiée : noter auteur et licence.

## Pièges
- Un contour tourné dans le mauvais sens inverse les normales : tester le signe de l'aire.
- Un matériau neuf par pièce empêche la fusion : utiliser `mat()`.
- Un panneau posé à la profondeur 0 cache les fenêtres posées à la profondeur 0.

---
*Figures : données © IGN (Licence Ouverte 2.0) ; couches de Montpellier © Montpellier Méditerranée Métropole et TaM (ODbL) ; © les contributeurs OpenStreetMap (ODbL). Captures 3D © OpenWorldFrance, non couvertes par la licence MIT.*

[← 02-volumes](../02-volumes/SKILL.fr.md) · [Tous les niveaux](../../README.fr.md) · [04-ground →](../04-ground/SKILL.fr.md)
