---
name: volumes-lidar
description: "Gros bâtiments, toits et structures complexes fidèles au LiDAR sans recopier son bruit."
---
🇫🇷 Français · [🇬🇧 English](SKILL.md)

# Les volumes justes

~~~
python outils/volumes/lidar_mass.py NOM 0.25 id_batiment …
node outils/volumes/mass_simplify.mjs NOM 0.15
~~~
`DATA_DIR` et `ORIGINE` désignent vos données. `FLAT=id,id` force un toit plat. La photo du toit utilise la couche IGN de `COUCHE` (`PCRS34` = Hérault ; ailleurs `ORTHOIMAGERY.ORTHOPHOTOS`).

## La règle d'or : régulariser
Recopier le relevé donne des bords en escalier, des dalles coupées et des zigzags.
- Lisser les contours (iso-ligne d'un masque flouté), relier les pièces continues.
- Ne couper qu'aux vraies marches (pente > 45 %). N'arrondissez pas les rampes en « niveaux ».
- Sous une passerelle, le LiDAR ne voit rien : combler si la hauteur est la même des deux côtés.
- Prendre les hauteurs au cœur de l'objet : au bord, la médiane mélange le sol.
- Avant de modéliser, vérifier sur la vue aérienne quel bâtiment est le bon.
