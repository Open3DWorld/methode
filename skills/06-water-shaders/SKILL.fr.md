---
name: water-weather-shaders
description: "Eau, pluie, sol mouillé et règles pour les shaders sur une ville."
---
🇫🇷 Français · [🇬🇧 English](SKILL.md)

# Niveau 6 · Eau, météo, shaders

![Le château d'eau du Peyrou et son bassin ](../../docs/img/peyrou-rue.jpg)

## Règles qu'on s'est fixées
| Règle | Pourquoi |
|---|---|
| Greffer sur les matériaux existants (`onBeforeCompile`) plutôt qu'ajouter des passes | chaque passe coûte une image entière |
| Compter les textures : 16 par shader | la limite rencontrée sur Mac |
| Un paramètre d'adresse pour couper chaque effet (`?eau=0`) | comparer avant et après |
| Coupé sur mobile tant qu'aucun vrai téléphone ne l'a testé | une émulation n'est pas un téléphone |

## Eau
- La couleur suit la **distance à la rive**, avec le fond visible au bord et un liseré de contact.
- Houle lente, éclats de soleil, reflet rasant (Fresnel).
- Ni miroir ni second rendu de la scène.
- Sans relevé du fond, la profondeur est une apparence, pas une mesure. Le dire.

## Pluie et sol mouillé
La pluie s'appuie sur [AllWeatherJS](https://github.com/maxliebscher/AllWeatherJS) (MIT). Le sol mouillé combine flaques irrégulières, eau dans les joints et reflets des vitrines, sans ajouter une seule texture. La météo réelle vient d'Open-Meteo (vérifier les conditions pour un usage commercial).

## Déboguer
- Chromium avec `--use-angle=swiftshader` suffit pour lire une erreur de shader sans carte graphique.
- Pour trouver l'objet sous un pixel, lancer un rayon et lister toutes les surfaces traversées.

---
*Figures : données © IGN (Licence Ouverte 2.0) ; couches de Montpellier © Montpellier Méditerranée Métropole et TaM (ODbL) ; © les contributeurs OpenStreetMap (ODbL). Captures 3D © OpenWorldFrance, non couvertes par la licence MIT.*

[← 05-light](../05-light/SKILL.fr.md) · [Tous les niveaux](../../README.fr.md) · [07-models →](../07-models/SKILL.fr.md)
