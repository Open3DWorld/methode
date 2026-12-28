---
name: 3d-city-method
description: "À lire avant tout chantier 3D avec un agent : brief, références, boucle de contrôle, critères d'arrêt."
---
🇫🇷 Français · [🇬🇧 English](SKILL.md)

# Niveau 0 · Travailler avec un agent

![La boucle qui marche avec un agent (schéma en anglais) ](../../docs/img/method-loop.jpg)

Un brief d'une phrase donne un premier jet. Un brief avec une « définition de terminé » donne un résultat qui tient. Cette page est la méthode de travail derrière tous les autres niveaux.

## Le brief
~~~
OBJECTIF : quoi, où, pour quel effet (une phrase).
RÉFÉRENCES : ce qui est vérifié (photo, relevé) séparé de ce qui est supposé.
CONTRAINTES : droites droites, courbes lisses, rien d'inventé, matériaux partagés.
INTERDITS : photo plaquée à la place d'un modèle, bruit du LiDAR recopié tel quel.
TERMINÉ QUAND : zéro erreur de page, captures regardées (ensemble, oblique, rasant),
                relecture par un agent qui n'a pas écrit le code, mesures avant/après.
~~~

## Réunir les références
| Besoin | Où nous avons cherché |
|---|---|
| Façades, devantures | photos de rue (Panoramax), Wikimedia Commons, nos photos |
| Forme des toits, plan | photo aérienne et LiDAR |
| Hauteurs | LiDAR : modèle de surface moins modèle de terrain |
| Structures complexes | descriptions publiées par les architectes, vérifiées une à une |

Avant de modéliser, confirmer sur la vue aérienne **quel bâtiment** est le bon : les coordonnées d'un lieu tombent souvent sur le voisin.

## La boucle
1. Chercher si ça existe déjà (projet, module, dépôt open source) avant de coder.
2. Un changement à la fois, sur une copie.
3. Regarder les captures.
4. Les faire juger par un agent neuf, en lecture seule. Trois tours au plus.
5. Noter ce qui a marché ET ce qui a raté, pour ne pas le repayer.

## Un exemple réel
Une plaque crème est apparue au sol d'une rue étroite. Première hypothèse : un défaut du rendu logiciel. Elle était fausse : en masquant les couches du sol une à une, on a trouvé une nappe de peinture routière de 40 m² posée sur le pavage. **Une hypothèse n'est pas une cause.**

## À refuser
- « C'est fait » sans capture ni mesure.
- Un chiffre sans dire comment il a été mesuré.

---
*Figures : données © IGN (Licence Ouverte 2.0) ; couches de Montpellier © Montpellier Méditerranée Métropole et TaM (ODbL) ; © les contributeurs OpenStreetMap (ODbL). Captures 3D © OpenWorldFrance, non couvertes par la licence MIT.*

[Tous les niveaux](../../README.fr.md) · [01-map →](../01-map/SKILL.fr.md)
