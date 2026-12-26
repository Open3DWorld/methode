---
name: eau-meteo-shaders
description: "Eau, pluie, sol mouillé et règles pour les shaders sur une ville."
---
🇫🇷 Français · [🇬🇧 English](SKILL.md)

# Eau, météo, shaders

## Règles qu'on s'est fixées
- Greffer sur les matériaux existants (`onBeforeCompile`) plutôt qu'ajouter des passes de rendu.
- Compter les textures : 16 par shader est la limite sur Mac.
- Chaque effet a un paramètre d'adresse pour le couper et comparer (`?eau=0`).
- Coupé sur mobile tant qu'aucun vrai téléphone ne l'a testé.

## Eau
Couleur selon la distance à la rive, fond visible au bord, houle lente, reflet rasant (Fresnel). Pas de miroir ni de second rendu. Sans relevé du fond, la profondeur est une apparence, pas une mesure.

## Pluie et météo
La pluie s'appuie sur [AllWeatherJS](https://github.com/maxliebscher/AllWeatherJS) (MIT). Sol mouillé : flaques irrégulières, eau dans les joints, reflets des vitrines. Météo réelle : Open-Meteo (vérifier les conditions pour un usage commercial).

## Compiler sans carte graphique
Chromium avec `--use-angle=swiftshader` suffit pour lire l'erreur d'un shader.
