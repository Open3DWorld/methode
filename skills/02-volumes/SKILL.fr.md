---
name: lidar-volumes
description: "Gros bâtiments, toits et structures complexes fidèles au LiDAR sans recopier son bruit."
---
🇫🇷 Français · [🇬🇧 English](SKILL.md)

# Niveau 2 · Les volumes justes

![Toit brut et toit simplifié (légendes en anglais) ](../../docs/img/volumes-roof.jpg)

*Un toit du test de Sète : 14 795 triangles ramenés à 5 695, contour inchangé.*

## Comment ça marche
1. **Découper** le modèle de surface exactement selon l'emprise BD TOPO.
2. **Nettoyer** : des filtres médians et des paliers de 0,5 m enlèvent voitures, arbres qui débordent et petits édicules.
3. **Mailler** le toit sur une grille de 1 m et y poser la photo aérienne.
4. **Monter les murs** du sol au bord du toit, en suivant le contour tous les mètres.
5. **Simplifier** avec meshoptimizer, contour figé, erreur de 0,15 m.

## Lancer
~~~
pip install -r requirements.txt
DATA_DIR=tools/map/data python tools/volumes/lidar_mass.py NOM 0.25 id_batiment …
node tools/volumes/mass_simplify.mjs NOM 0.15
~~~
Faire d'abord le niveau 1. Les identifiants sont dans `site/data/buildings.json`. `FLAT=id,id` force un toit plat. `LAYER=PCRS34` utilise la photo à 5 cm disponible dans l'Hérault ; par défaut, c'est l'orthophoto nationale.

## La règle d'or : régulariser
Recopier le relevé donne des bords en escalier, des dalles coupées et des zigzags.
- Lisser les contours (iso-ligne d'un masque flouté) et relier les pièces continues.
- Ne couper qu'aux vraies marches (pente supérieure à 45 %). Ne pas arrondir les rampes en « niveaux ».
- Sous une passerelle, le LiDAR ne voit rien : combler si la hauteur est la même des deux côtés.
- Prendre les hauteurs au cœur de l'objet : au bord, la médiane mélange le sol.

## Contrôler
Regarder une vue plongeante et une vue oblique rapprochée à côté des photos. Une copie fidèle du bruit est un défaut.

---
*Figures : données © IGN (Licence Ouverte 2.0) ; couches de Montpellier © Montpellier Méditerranée Métropole et TaM (ODbL) ; © les contributeurs OpenStreetMap (ODbL). Captures 3D © OpenWorldFrance, non couvertes par la licence MIT.*

[← 01-map](../01-map/SKILL.fr.md) · [Tous les niveaux](../../README.fr.md) · [03-facades →](../03-facades/SKILL.fr.md)
