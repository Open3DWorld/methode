---
name: carte-donnees-ouvertes
description: "Construire relief, bâtiments et couleurs d'une commune française depuis LiDAR HD, BD TOPO et BD ORTHO."
---
🇫🇷 Français · [🇬🇧 English](SKILL.md)

# La ville sort du sol

Scripts : `outils/carte/src/` (Node). Aucune clé d'API : tout vient de la Géoplateforme IGN.

1. Copier `outils/carte/config/exemple-nimes.json`, changer les coins `sw` / `ne` (longitude, latitude). Commencer petit.
2. Lancer dans l'ordre :
~~~
node fetch_data.mjs config.json data          # relief et surface LiDAR 0,5 m + BD TOPO
node prepare.mjs data                         # classes, bâtiments
node fetch_ortho.mjs data --irc               # photo aérienne couleur et infrarouge
node lean_field.mjs data                      # décalage de perspective de la photo
node sun_probe2.mjs data --out sun2.json      # direction du soleil de la prise de vue
node colorize.mjs data --workers 4            # couleurs mesurées, ombres retirées
node fetch_bdtopo_attrs.mjs data
node walls.mjs data                           # couleurs de façade
~~~
3. Au choix :
   - maquette 3D : `ORIGINE=E,N node outils/maquette/prep3d.mjs data - site/data` (demande ImageMagick ; E,N = point d'origine en Lambert-93) ;
   - vue isométrique : `node tiles.mjs --data data --out out --style day`, puis `make_pyramid.mjs` et `assemble_level.mjs`.

## Contrôler
- Vérifier la couverture LiDAR HD avant de tout télécharger.
- Regarder la couleur au sol à côté de la photo aérienne (`colorize.mjs` invalide les ombres et les voitures).
- `walls.mjs` contient des palettes et des monuments calés sur Montpellier : **à adapter** (listes `LANDMARKS` et `ANTIGONE`).

## Pièges
- Le LiDAR voit les arbres comme des obstacles et les façades vitrées comme du feuillage (`fix_facade_noise.mjs`, `fix_roof_edges.mjs`).
- Une grille de fenêtres posée partout donne des fenêtres à un arc de triomphe : traiter les monuments à part.
- Le serveur Overpass principal peut bannir votre adresse : prévoir un miroir et une requête à la fois.
