---
name: audit-and-judge
description: "Audit automatique des vues et relecture par un agent indépendant."
---
🇫🇷 Français · [🇬🇧 English](SKILL.md)

# Niveau 11 · Prouver que c'est fidèle

![L'audit automatique en cinq étapes (schéma en anglais) ](../../docs/img/audit-flow.jpg)

## Lancer
~~~
node tools/audit/audit.mjs site audits/essai [--only centre] [--gpu] [--chrome CHEMIN]
python tools/audit/audit_board.py audits/essai [audits/precedent]
~~~
Les vues sont listées dans `tools/audit/audit_views.json`. Un passage échoue sur une erreur de page, une capture presque vide, une vue au-dessus de son plafond, ou plus de 15 % au-dessus de la référence enregistrée dans `tools/audit/audit_baseline.json`. Installer avec `npm install` et désigner un exécutable Chromium avec `--chrome`.

## Ce que votre page doit fournir
- `window.lookAt(x, y, zoom, azimut, inclinaison)`
- `window.__three = { renderer, scene, camera }`
- un élément `#load` retiré quand la scène est prête

## Le juge
Un agent neuf, qui n'a pas écrit le code, reçoit les planches et la consigne :
~~~
Lecture seule. Décris uniquement ce que tu vois, écris « à vérifier » si tu doutes.
Cherche : éléments qui flottent ou se traversent, bords en escalier, trous,
matière plastique, répétitions, lumière plate, textes superposés.
Pour chaque défaut : vue, endroit, gravité. Puis les trois à corriger d'abord.
~~~
Sa réponse est un avis : sur des planches réduites il rate les détails fins. Pour ceux-là, lui donner les captures d'origine.

## Fidélité
L'audit prouve la stabilité, pas la ressemblance. Pour la ressemblance, mettre le rendu et les photos de référence côte à côte, et dire ce qui est mesuré, observé, estimé ou inventé.

---
*Figures : données © IGN (Licence Ouverte 2.0) ; couches de Montpellier © Montpellier Méditerranée Métropole et TaM (ODbL) ; © les contributeurs OpenStreetMap (ODbL). Captures 3D © OpenWorldFrance, non couvertes par la licence MIT.*

[← 10-performance](../10-performance/SKILL.fr.md) · [Tous les niveaux](../../README.fr.md) · [12-live-data →](../12-live-data/SKILL.fr.md)
