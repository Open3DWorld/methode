---
name: streets-and-ground
description: "Identifier chaussée et trottoir, et reconstruire bordures, marquages, murs, escaliers et mobilier."
---
🇫🇷 Français · [🇬🇧 English](SKILL.md)

# Niveau 4 · Rues et sol

![Quatre étapes de la photo aérienne à la chaussée et au trottoir (légendes en anglais) ](../../docs/img/streets-steps.jpg)

*Autour de l'Opéra Comédie, à Montpellier.*

## Pourquoi la photo aérienne ne suffit pas
La chaussée reconnue d'après les seules couleurs donnait des bords en vagues et des trous. Ce qui a réglé le problème : un **plan de voirie relevé**, le PCRS. Certaines collectivités le publient en vecteur. Celui de Montpellier (ODbL) vient de relevés par véhicule de 2021 à 2023, avec une précision annoncée de 7,5 cm : bordures, façades, seuils, murs, escaliers et marquages sont des lignes 3D distinctes.

## Comment on distingue chaussée et trottoir
`tools/streets/classify.py` travaille sur une grille de 10 cm.
1. **Barrières** : façades, seuils, murs, clôtures, bordurettes, bacs, entourages d'arbres, et emprises bâties rétrécies de 0,8 m.
2. **Espace public** : fermer les brèches jusqu'à 2 m environ, puis garder les zones connexes qui contiennent des objets de voirie.
3. **De quel côté de la bordure** : lancer des rayons depuis chaque ligne de bordure. Atteindre d'abord une façade = trottoir ; atteindre d'abord une autre bordure ou un marquage = chaussée. Les altitudes votent aussi : le côté route est environ 12 cm sous le haut de bordure.
4. **Propager** ces graines sans franchir les bordures : chaussée d'un côté, piéton de l'autre, caniveaux et pieds de façade compris.
5. **Champ de relief** : 1 pour un trottoir surélevé, 0 pour un plateau à niveau, lissé pour les rampes et bateaux.
6. **Nettoyer** avec la photo aérienne : contrôle du matériau et retrait des jardins.

## Lancer
~~~
python tools/streets/prepare_window.py DOSSIER_SHP work/window -850 -130 -610 50 --origin 771675,6279175
CLS_WIN=-850,-610,-130,50 python tools/streets/classify.py work/window work/out site/data/buildings.json
~~~
Attention à l'ordre : `prepare_window` prend `xmin ymin xmax ymax`, `CLS_WIN` prend `xmin,xmax,ymin,ymax`. Utiliser la même origine que la maquette. `--crs l93` si le fichier est en Lambert-93 et non en CC43. Les noms de couches sont ceux du fichier de Montpellier : à renommer ailleurs. Sortie : `cls.npy` et `raise.npy`. La transformation en maillage 3D n'est pas fournie.

## Pas de plan de voirie chez vous ?
Nous avons dessiné la chaussée depuis les axes de la BD TOPO : largeur constante par tronçon (sinon voies × 3,1 m), extrémités rondes, carrefours fusionnés, bâtiments soustraits, bande de trottoir de 2,5 m derrière une bordure.

## Reconstruire ce qui est posé sur la rue
Ces scripts sont propres à Montpellier et ne sont pas fournis ; ce sont les règles qui comptent.

| Élément | Source | Règle |
|---|---|---|
| Marquage des voies | OpenStreetMap | tirets 3 m / 10 m, continu avant les feux ; flèches seulement si les voies sont renseignées |
| Panneaux et feux | points OpenStreetMap | posés au bord droit, face au trafic qui arrive |
| Rails du tram | tracés OpenStreetMap | altitude de la BD TOPO sur les ponts |
| Lampadaires | open data de la ville | console murale à moins de 0,8 m d'un bâtiment, sinon mât de 4, 8 ou 10 m selon la rue, crosse vers la voie |
| Abris, arceaux, toilettes | open data de la ville | tournés vers la voie la plus proche |
| Murs de soutènement | plan de voirie, lignes haute et basse | garder les tronçons d'au moins 0,4 m |
| Escaliers | plan de voirie, arêtes 3D | entre deux contremarches opposées, la marche prend la hauteur la plus basse |

## Diagnostiquer un sol bizarre
Le sol empile plusieurs couches (terrain, chaussée, marquages). Les masquer une à une avant de toucher au shader.

---
*Figures : données © IGN (Licence Ouverte 2.0) ; couches de Montpellier © Montpellier Méditerranée Métropole et TaM (ODbL) ; © les contributeurs OpenStreetMap (ODbL). Captures 3D © OpenWorldFrance, non couvertes par la licence MIT.*

[← 03-facades](../03-facades/SKILL.fr.md) · [Tous les niveaux](../../README.fr.md) · [05-light →](../05-light/SKILL.fr.md)
