---
name: assets-3d-reutilisables
description: "Refaire un objet du projet (tram, panneau, mobilier, voiture) et le publier en pack GLB téléchargeable."
---
[🇬🇧 English](SKILL.md) · 🇫🇷 Français

# Niveau 13 · Des objets 3D réutilisables

![Les cinq rames de tramway exportées, avec leurs livrées](../../docs/img/assets-trams.jpg)

*Cinq rames dessinées par code, exportées depuis la carte puis relues dans Blender.*

## La boucle
1. **Trouver la dernière version.** Le fichier de l'application publiée peut être en retard sur les scripts de travail. Nous avons exporté deux fois d'anciens trams.
2. **Vérifier les droits** avant d'exporter (voir plus bas).
3. **Améliorer** : photos de référence, une modification à la fois, sur une copie.
4. **Exporter** en GLB, en mètres, les roues et pièces mobiles séparées.
5. **Relire le fichier exporté**, pas la scène de travail, et regarder l'image.
6. **Faire juger** par la personne qui décide, sur trois pilotes, avant de produire la série.
7. **Publier** le ZIP, le retélécharger et comparer un fichier.

## Quelle technique
| Objet | Ce qui a marché | Ce qui n'a pas marché |
|---|---|---|
| Panneaux | SVG libres de Wikimedia Commons, puis PNG et GLB | les redessiner sans chercher d'abord s'ils existaient |
| Tramway, mobilier | dessin par code (three.js), photos à côté, plusieurs passes | |
| Voitures | repartir d'un modèle qu'on a le droit de modifier | les dessiner entièrement par code : pas assez ressemblantes |

Le code donne de bons résultats sur les formes régulières. Sur une carrosserie, nous n'avons pas atteint le niveau attendu.

**Retravailler une voiture** (roues séparées, teintes au choix, peinture brillante) rend le fichier plus utile, mais **ne change presque pas son aspect** : la forme reste celle de l'auteur.

## Les tramways, étape par étape
1. Une silhouette juste : longueurs, nombre de caisses, profil du nez.
2. La livrée dessinée sur un canevas, comme une texture.
3. Les détails qui font vrai : vitrages avec reflets, girouette avec la destination, feux blancs et rouges, roues, soufflets, toiture.
4. Une trajectoire unique suivie par toute la rame, pour qu'elle ne se disloque pas en courbe.

## Les droits
- **Modifier un modèle ne donne pas de droits dessus.** La licence et le crédit d'origine suivent la version retravaillée.
- CC BY : modification et partage permis, en citant l'auteur et en signalant les changements. CC0 : libre. « Standard » Sketchfab : pas de redistribution des fichiers.
- Une licence affichée ne prouve rien si les textures viennent d'un jeu. Regarder les noms des matières et des images.
- Les marques, logos et œuvres (une livrée d'artiste) restent à leurs titulaires.
- Dire clairement ce qui n'est pas de vous.

## Les outils
| Outil | Rôle |
|---|---|
| [export_glb.mjs](../../tools/assets/export_glb.mjs) | un objet three.js vers GLB dans Node, textures dessinées comprises |
| [rework_car.py](../../tools/assets/rework_car.py) | Blender : roues séparées, teintes au choix, peinture brillante |
| [check_glb.py](../../tools/assets/check_glb.py) | Blender : recharge les GLB, une image par teinte, roues tournées |
| [studio.py](../../tools/assets/studio.py) | éclairage neutre, identique pour comparer |
| [board.py](../../tools/assets/board.py) | planche contact |

~~~
npm install && pip install -r requirements.txt
cd tools/assets
node export_glb.mjs examples/street-plate.mjs plaque.glb
blender -b --factory-startup -P rework_car.py -- mes-voitures.json out     # modèle : examples/cars.example.json
blender -b --factory-startup -P check_glb.py -- out rendus
python board.py planche.jpg 3 rendus/*.png
~~~

![Deux voitures, trois teintes chacune](../../docs/img/assets-variants.jpg)

Les teintes utilisent l'extension glTF `KHR_materials_variants`. Nous l'avons contrôlée en relisant les fichiers, pas dans Unity, Unreal ou Godot.

## Les pièges rencontrés
- Hors navigateur, l'export three.js écrit des **textures noires** : on réinjecte les images dans le GLB.
- Des SVG en millimètres ou en points sont refusés par `resvg` tant qu'on ne précise pas la résolution (`dpi=96`).
- Wikimedia limite le débit : un User-Agent avec contact, et respecter `Retry-After`.
- Les modèles téléchargés ne sont pas à la même échelle : mesurer chaque fichier.
- Une roue ne se détache proprement que si elle forme des pièces à part dans le maillage.
- Vérifier sur une image : un fichier peut s'exporter sans erreur et sortir sans roues ou tout blanc.

## Les packs produits
[Signalisation](https://github.com/Open3DWorld/signalisation-france) · [Rue](https://github.com/Open3DWorld/rue-francaise) · [Transports](https://github.com/Open3DWorld/transports-france) · [Végétation](https://github.com/Open3DWorld/vegetation-sud)

---
*Voitures de l'illustration : « Nouvelle Peugeot 208 - lowpoly » par [GrunyStudio](https://sketchfab.com/3d-models/3d4a1578573645de9a2915e93b7edcf7) et « Peugeot 3008 » par [David_Holiday](https://sketchfab.com/3d-models/3e5e14fdb1f94f25a5b572caf518f55d), CC BY 4.0, modifiées. Rames © OpenWorldFrance. Images non couvertes par la licence MIT.*

[← 12-live-data](../12-live-data/SKILL.fr.md) · [Tous les niveaux](../../README.fr.md)
