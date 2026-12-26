---
name: controle-et-juge
description: "Audit automatique des vues et relecture par un agent indépendant."
---
🇫🇷 Français · [🇬🇧 English](SKILL.md)

# Prouver que c'est fidèle

~~~
node outils/controle/audit.mjs site audits/essai [--only centre] [--gpu] [--chrome CHEMIN]
python outils/controle/audit_board.py audits/essai [audits/precedent]
~~~
Dépendance : `playwright-core`. Vues à décrire dans `outils/controle/audit_views.json`.

Votre page doit fournir :
- `window.lookAt(x, y, zoom, azimut, inclinaison)` ;
- `window.__three = { renderer, scene, camera }` ;
- un élément `#load` retiré quand la scène est prête.

## Le juge
Un agent neuf, qui n'a pas écrit le code, reçoit les planches et la consigne :
~~~
Lecture seule. Décris uniquement ce que tu vois, écris « à vérifier » si tu doutes.
Cherche : éléments qui flottent ou se traversent, bords en escalier, trous,
matière plastique, répétitions, lumière plate, textes superposés.
Pour chaque défaut : vue, endroit, gravité. Puis les trois à corriger d'abord.
~~~
Sur des planches réduites il rate les détails fins : lui donner les captures d'origine pour les juger.
