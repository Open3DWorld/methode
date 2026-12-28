---
name: open-data-map
description: "Construire relief, bâtiments, classes et couleurs d'une commune française depuis LiDAR HD, BD TOPO et BD ORTHO."
---
🇫🇷 Français · [🇬🇧 English](SKILL.md)

# Niveau 1 · La ville sort du sol

![Un quartier de Sète reconstruit avec les commandes ci-dessous ](../../docs/img/map-result.jpg)

*Un quartier de 500 m de Sète, produit depuis un clone neuf avec les commandes de cette page.*

## Les données
| Donnée | Apporte | Source |
|---|---|---|
| Modèle de surface LiDAR HD (MNS), 0,5 m | toits, arbres, tout ce qui se voit d'en haut | IGN |
| Modèle de terrain LiDAR HD (MNT), 0,5 m | le sol nu | IGN |
| BD TOPO | emprises, routes, eau, végétation, rails | IGN |
| BD ORTHO, couleur et infrarouge | couleurs, végétaux | IGN |

Aucune clé d'API.

## Comment une ville est identifiée
![Surface, hauteur, photo aérienne et classes (légendes en anglais) ](../../docs/img/map-layers.jpg)

La hauteur au-dessus du sol est simplement MNS − MNT. Puis `prepare.mjs` donne **une classe à chaque case de 50 cm**.

**1. Peindre les couches vectorielles** : végétation, sport, parking, eau, puis routes et rails.
- Largeur d'une route : la largeur de chaussée de la BD TOPO, sinon une valeur par type (5 m à une chaussée, 7 m à deux, 6 m en rond-point, 2,5 m pour un chemin, 1,6 m pour un sentier). Une route carrossable fait au moins 3,5 m.
- Sentiers, escaliers et rues à accès restreint deviennent *piétons*. Les tronçons en hauteur deviennent *ponts*, les souterrains sont ignorés.
- Les emprises de bâtiments sont numérotées : chaque case connaît son bâtiment.

**2. Corriger avec le LiDAR**
- Dans une emprise, une case à moins de 1,5 m du sol ne porte pas de bâtiment : retour au sol.
- Murs et débords de toit : le numéro du bâtiment s'étend jusqu'à 2 m autour, seulement en descendant.
- Part de toit en pente : cases dont la pente est entre 15 % et 100 %.
- Plus haut que 2 m hors de tout bâtiment : *houppier*.

**3. Repérer les véhicules** : des taches de 0,7 à 2,8 m de haut sur routes, parkings et places, de 8 à 160 cases. Si au moins 35 % de la tache est dans la voie de circulation, le véhicule roulait : on l'aplatit. Sinon il est garé et conservé. Tout ce qui dépasse 0,7 m sur les rails du tram est aplati.

![Véhicules candidats ](../../docs/img/map-vehicles.jpg)

*Restez critique : dans ce test, beaucoup de « véhicules garés » sont des liserés le long des murs ou des arbustes dans les jardins. Vérifiez avant d'en faire des voitures.*

## Comment les couleurs sont mesurées
La photo aérienne contient des ombres, des voitures et un dévers de perspective : un toit à 20 m n'est pas exactement au-dessus de son emprise.
1. `lean_field.mjs` estime ce dévers par bloc de 250 m.
2. `sun_probe2.mjs` essaie toutes les directions et hauteurs du soleil, et garde celle dont les ombres calculées séparent le mieux pixels sombres et éclairés.
3. `colorize.mjs` lit la photo à la position corrigée et retire l'effet de la lumière et des ombres.

![Photo aérienne et couleurs mesurées ](../../docs/img/map-albedo.jpg)

Les murs ne se voient pas d'en haut : `walls.mjs` choisit une palette de façade selon l'époque, l'usage, la hauteur, le matériau et la couleur du toit. **Ces palettes sont calées sur Montpellier : à adapter.**

## Lancer
Il faut Node 18+ et ImageMagick (Python 3.10+ pour les niveaux 2, 4 et 5).
~~~
npm install
cd tools/map
cp config/example-nimes.json config.json      # changer sw / ne (longitude, latitude), commencer petit
cd src
node fetch_data.mjs ../config.json ../data    # terrain, surface, BD TOPO
node prepare.mjs ../data                      # classes et bâtiments
node fetch_ortho.mjs ../data --irc            # photo aérienne
node lean_field.mjs ../data                   # dévers de perspective
node sun_probe2.mjs ../data                   # direction du soleil
node colorize.mjs ../data --workers 4         # couleurs mesurées
node fetch_bdtopo_attrs.mjs ../data
node walls.mjs ../data                        # couleurs de façade
cd ../../..
node tools/model3d/prep3d.mjs tools/map/data - site/data           # données pour un visualiseur 3D
node tools/map/src/tiles.mjs --data tools/map/data --out out --style day   # image isométrique
~~~
Le visualiseur qui affiche `site/data` en 3D n'est pas fourni.

## Piège : les sources n'ont pas la même date
![Un jardin dans le LiDAR, un chantier sur la photo ](../../docs/img/pitfall-dates.jpg)

Le même endroit à Sète. Notez la date de chaque source et décidez laquelle l'emporte.

## Autres pièges
- Le LiDAR lit les façades vitrées comme du feuillage (`fix_facade_noise.mjs`, `fix_roof_edges.mjs`).
- Une grille de fenêtres posée partout donne des fenêtres à un arc de triomphe : traiter les monuments à part.

---
*Figures : données © IGN (Licence Ouverte 2.0) ; couches de Montpellier © Montpellier Méditerranée Métropole et TaM (ODbL) ; © les contributeurs OpenStreetMap (ODbL). Captures 3D © OpenWorldFrance, non couvertes par la licence MIT.*

[← 00-method](../00-method/SKILL.fr.md) · [Tous les niveaux](../../README.fr.md) · [02-volumes →](../02-volumes/SKILL.fr.md)
