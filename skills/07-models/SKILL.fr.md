---
name: vegetation-modeles-3d
description: "Arbres, objets 3D, image vers 3D, Blender et licences."
---
🇫🇷 Français · [🇬🇧 English](SKILL.md)

# Arbres et objets

## Arbres
Positions et hauteurs tirées du LiDAR ou de l'inventaire communal. De près : [EZ-Tree](https://github.com/dgreenheck/ez-tree) ou [ProcThreeTree](https://github.com/SamG-Coder/ProcThreeTree) (MIT). De loin : « imposteurs » (l'arbre photographié sous plusieurs angles au chargement, puis affiché sur un seul rectangle).

## Objets et monuments
- D'abord le code (formes paramétrables) : léger, modifiable, sans droits tiers. Les statues peuvent se sculpter par champ de distance.
- Modèles téléchargés : lire la licence de chaque fichier, tenir une page de crédits.
- Image vers 3D (TripoSG, tourne sur 8 Go de mémoire graphique) : la forme est souvent bonne, la surface faible. Nos essais : maillages non étanches et bien trop denses. Nettoyer et réduire avant usage.
- Alléger avec gltf-transform et meshoptimizer.

## Blender avec un agent
Lui faire rendre des vues (face, profil, dessus) et les comparer à la référence après chaque passe.
