---
name: vegetation-and-3d-models
description: "Arbres, objets 3D, image vers 3D, Blender et licences."
---
🇫🇷 Français · [🇬🇧 English](SKILL.md)

# Niveau 7 · Arbres et objets

![Cimes d'arbres trouvées dans le LiDAR (légendes en anglais) ](../../docs/img/trees.jpg)

*Un jardin public à Sète.*

## Comment chaque arbre est trouvé
1. Garder les cases *houppier* du niveau 1, entre 3,5 et 32 m de haut.
2. Une **cime** est un point plus haut que ses voisins jusqu'à 3 m autour.
3. Garder des cimes à 5 m au moins les unes des autres, les plus hautes d'abord : on obtient position et hauteur.

Certains cercles peuvent tomber sur des toits ou des structures absentes de la BD TOPO. `fix_objects.mjs` utilise la photo infrarouge pour séparer végétaux et objets ; il n'était pas dans la séquence testée.

**Espèces** : les étiquettes OpenStreetMap (genre, espèce) rattachées à l'arbre détecté le plus proche distinguent palmiers, pins parasols et cyprès.

## Les dessiner
| Distance | Technique |
|---|---|
| Près | arbres générés : [EZ-Tree](https://github.com/dgreenheck/ez-tree), [ProcThreeTree](https://github.com/SamG-Coder/ProcThreeTree) (MIT) |
| Loin | imposteurs : chaque variante photographiée sous 12 directions et 4 hauteurs au chargement, puis affichée sur un rectangle |

## Objets et monuments
![Un tramway et un abribus ](../../docs/img/tram.jpg)

- **D'abord le code** : des formes paramétrables sont légères, modifiables et sans droits tiers. Les tramways ont été modélisés ainsi ; les statues sculptées par champ de distance.
- **Modèles téléchargés** : lire la licence de chaque fichier, tenir une page de crédits.
- **Image vers 3D** (TripoSG, tourne sur 8 Go de mémoire graphique) : forme souvent bonne, surface faible. Nos maillages n'étaient pas étanches et bien trop denses. Nettoyer et réduire d'abord.
- Alléger avec gltf-transform et meshoptimizer.

## Blender avec un agent
Lui faire rendre des vues de face, de profil et de dessus, et les comparer à la référence après chaque passe.

---
*Figures : données © IGN (Licence Ouverte 2.0) ; couches de Montpellier © Montpellier Méditerranée Métropole et TaM (ODbL) ; © les contributeurs OpenStreetMap (ODbL). Captures 3D © OpenWorldFrance, non couvertes par la licence MIT.*

[← 06-water-shaders](../06-water-shaders/SKILL.fr.md) · [Tous les niveaux](../../README.fr.md) · [08-movement →](../08-movement/SKILL.fr.md)
