---
name: sols-voirie
description: "Rues, pavages, marquages, murs et escaliers précis."
---
🇫🇷 Français · [🇬🇧 English](SKILL.md)

# Le sol

- Photo aérienne : BD ORTHO partout ; le PCRS image (environ 5 cm) là où la collectivité l'a produit (`pcrs_fetch.py`).
- Murs et marches : si votre métropole publie son PCRS vecteur (précision annoncée de quelques centimètres), tirer les arêtes hautes et basses plutôt que deviner.
- Marquages : les dessiner en texture sur des contours lissés (depuis OpenStreetMap), ne pas étirer la photo floue.
- Draper une forme sur le terrain : grille fine et hauteur sommet par sommet, sinon de grands triangles traversent le sol.

## Diagnostiquer un sol bizarre
Le sol empile plusieurs couches (terrain, chaussée, marquages). Les masquer une à une avant de toucher au shader.
