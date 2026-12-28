---
name: 3d-city-performance
description: "Fusion, instances, préchauffage et mesure des saccades."
---
🇫🇷 Français · [🇬🇧 English](SKILL.md)

# Niveau 10 · Rester fluide

![Appels de dessin et triangles par vue (légendes en anglais) ](../../docs/img/performance-views.jpg)

Chez nous la limite était surtout **le nombre d'appels de dessin**, pas la taille de l'écran. Sur une RTX 2070 SUPER en 1280×800, la marche avec la ville entière chargée tournait à 27 à 39 images par seconde, avec 2 000 à 4 900 appels.

## Ce qui a aidé
| Technique | Outil |
|---|---|
| Fusionner le fixe par matériau | `bakeStatic` dans `tools/rendering/static-merge.js` |
| Partager les matériaux | cache `mat()` |
| Instancier les répétitions (poteaux, balustres) | `InstancedMesh` |
| Ombre portée seulement pour les vrais volumes | pas les marches plates, rails, marquages |
| Préchauffer autour du marcheur | `tools/rendering/warmup.js` |

## Images figées
Sans préchauffage, textures et shaders partent tous dans la première image qui les voit : gels de 0,1 à 0,3 s. Les envoyer par petites doses, étaler l'inventaire lui-même sur plusieurs images, décoder les grandes images hors du fil principal. Réutiliser les tableaux pour limiter les pauses du ramasse-miettes.

## Mesurer juste
- Attendre **deux images complètes** après avoir bougé la caméra.
- Le rendu logiciel compte juste les triangles, mais ne dit rien de la fluidité.
- Comparer en alternance (A, B, B, A), même caméra, plusieurs passages.

---
*Figures : données © IGN (Licence Ouverte 2.0) ; couches de Montpellier © Montpellier Méditerranée Métropole et TaM (ODbL) ; © les contributeurs OpenStreetMap (ODbL). Captures 3D © OpenWorldFrance, non couvertes par la licence MIT.*

[← 09-interface-sound](../09-interface-sound/SKILL.fr.md) · [Tous les niveaux](../../README.fr.md) · [11-audit →](../11-audit/SKILL.fr.md)
