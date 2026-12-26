---
name: methode-ville-3d
description: "À lire avant tout chantier 3D avec un agent : brief, références, boucle de contrôle, critères d'arrêt."
---
🇫🇷 Français · [🇬🇧 English](SKILL.md)

# Travailler avec un agent

Un brief d'une phrase donne un premier jet. Un brief avec une « définition de terminé » donne un résultat qui tient.

## Le brief
~~~
OBJECTIF : quoi, où, pour quel effet (une phrase).
RÉFÉRENCES : ce qui est vérifié (photo, relevé) séparé de ce qui est supposé.
CONTRAINTES : droites droites, courbes lisses, rien d'inventé, matériaux partagés.
INTERDITS : photo plaquée à la place d'un modèle, bruit du LiDAR recopié tel quel.
TERMINÉ QUAND : zéro erreur de page, captures regardées (ensemble, oblique, rasant),
                relecture par un agent qui n'a pas écrit le code, mesures avant/après.
~~~

## La boucle
1. Chercher si ça existe déjà (projet, module, dépôt open source) avant de coder.
2. Réunir les références, puis **un seul** changement à la fois, sur une copie.
3. Regarder les captures. Un agent qui code la 3D sans regarder livre des défauts évidents.
4. Faire juger par un agent neuf, en lecture seule. Trois tours au plus.
5. Noter la méthode retenue ET les ratés dans un registre, pour ne pas les repayer.

## À refuser
- « C'est fait » sans capture ni mesure.
- Une hypothèse présentée comme une cause : on a cherché un défaut de rendu logiciel pendant que la vraie cause était une couche de peinture posée sur le pavage. On l'a trouvée en masquant les couches une à une.
