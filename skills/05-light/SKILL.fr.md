---
name: lumiere-ambiance
description: "Ombres, ciel visible précalculé, étalonnage, nuit et saisons."
---
🇫🇷 Français · [🇬🇧 English](SKILL.md)

# La lumière

## Ciel visible précalculé (le meilleur rapport effet / coût chez nous)
Une rue étroite reçoit bien moins de ciel qu'une place. Ni les ombres du soleil ni l'occlusion à l'écran ne le voient.
~~~
DATA_DIR=data BUILDINGS=site/data/buildings.json python tools/lighting/bake_ao.py NOM x0 y0 x1 y1
~~~
Résultat : une image à multiplier sur le sol, sans coût mesurable à l'affichage.
**Piège central : les arbres.** Une cime est prise pour un mur. En les séparant des bâtiments, la corrélation avec un calcul exact est passée de 0,21 à 0,99 sur 60 points d'une rue.

## Rendu
- `tools/rendering/look.js` : halo, brume, étalonnage, effet maquette. `grading.js` : table de couleurs selon l'heure et les nuages, sans fichier à charger.
- Une seule valeur non finie peut contaminer le halo et vider toute l'image : la filtrer avant.
- Nuit : garder un ciel bleu profond, jamais noir ; allumer les lampadaires là où les données les placent.
- Saisons : un seul état partagé qui pilote feuillage, herbe, ciel et hauteur du soleil.
- Les ombres temps réel coûtent cher (environ 25 % des images par seconde à pied chez nous) : prévoir de les couper.
