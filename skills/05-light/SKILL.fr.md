---
name: light-and-mood
description: "Ombres, ciel visible précalculé, étalonnage, nuit et saisons."
---
🇫🇷 Français · [🇬🇧 English](SKILL.md)

# Niveau 5 · La lumière

![Ciel visible calculé depuis le LiDAR (légendes en anglais) ](../../docs/img/light-sky.jpg)

*La part de ciel vue par chaque point du centre de Montpellier. Les rues étroites sont sombres, les places claires.*

## Ciel visible précalculé : notre meilleur rapport effet / coût
Une rue étroite reçoit bien moins de ciel qu'une place. Les ombres du soleil ne le voient pas, l'occlusion à l'écran ne regarde qu'à quelques mètres.

Pour chaque mètre de sol : regarder dans **32 directions jusqu'à 120 m**, garder l'horizon le plus haut, moyenner le carré du cosinus. Le résultat est une image à multiplier sur le sol, avec un facteur de 0,45 à 1 et sans coût mesurable à l'affichage.

**Le piège central : les arbres.** Une cime juste au-dessus d'un point était prise pour un mur. Calculer l'horizon sans végétation, puis assombrir sous les arbres, a fait passer la corrélation avec un calcul exact de **0,21 à 0,99** sur 60 points d'une rue.

~~~
DATA_DIR=tools/map/data BUILDINGS=site/data/buildings.json python tools/lighting/bake_ao.py NOM x0 y0 x1 y1
~~~
Les coordonnées sont en mètres depuis le coin sud-ouest de la grille de données (`e0`, `n0` dans `meta.json`). Compter environ 20 s pour 100 000 points.

## Rendu
![La vieille ville à la tombée de la nuit ](../../docs/img/nuit.jpg)

- `tools/rendering/look.js` : halo doux, brume, courbe en S, ombres froides et lumières chaudes, flou de maquette.
- `grading.js` : une petite table de couleurs calculée selon l'heure et les nuages, sans fichier à charger.
- Une seule valeur non finie peut contaminer le halo et vider toute l'image : la filtrer avant.

## Nuit et saisons (méthode ; modules non fournis)
- Ciel bleu profond, jamais noir ; une lune froide remplace le soleil ; les lampadaires s'allument là où les données les placent ; environ une fenêtre sur trois est éclairée.
- Un seul état de saison pilote feuillage, herbe, ciel et hauteur du soleil : environ 54° en été, 40° aux équinoxes, 21° en hiver à 43,6° N.

## Coût
Les ombres temps réel coûtent environ 25 % des images par seconde à pied chez nous : prévoir un bouton.

---
*Figures : données © IGN (Licence Ouverte 2.0) ; couches de Montpellier © Montpellier Méditerranée Métropole et TaM (ODbL) ; © les contributeurs OpenStreetMap (ODbL). Captures 3D © OpenWorldFrance, non couvertes par la licence MIT.*

[← 04-ground](../04-ground/SKILL.fr.md) · [Tous les niveaux](../../README.fr.md) · [06-water-shaders →](../06-water-shaders/SKILL.fr.md)
