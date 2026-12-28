---
name: interface-and-sound
description: "Une interface qui s'efface devant la carte, et une ambiance sonore synthétisée."
---
🇫🇷 Français · [🇬🇧 English](SKILL.md)

# Niveau 9 · Interface et son

![Spectrogrammes des scènes de test ](../../docs/img/sound-scenes.jpg)

*Nos scènes de test : cloches, fontaines, jardin de jour et de nuit, seuil du Lez, passage d'un tram.*

## Interface
- La ville est le produit : peu de texte, pas d'étiquettes inutiles.
- Un clic sur un bâtiment ouvre une fiche avec source et licence.
- Tester à 390 px de large : boutons et étiquettes se chevauchent vite.

## Du son sans aucun fichier audio
Web Audio synthétise l'air, la circulation, les oiseaux, les fontaines, la rivière, les trams et les cloches.
- On **écoute depuis le point regardé** ; l'orientation suit la caméra.
- Chaque source a une portée qui grandit quand on zoome.
- Une source inaudible est débranchée : elle ne coûte rien.
- Désactivé par défaut. Activé, environ 0,3 ms par mise à jour.

## Tester sans oreilles, puis écouter
Rendre les scènes hors ligne (`OfflineAudioContext`) et vérifier les niveaux (environ −30 dBFS en rue, −40 en vue d'ensemble, pics sous −6), l'effet de la distance et du zoom, l'équilibre gauche/droite. Les chiffres ne disent pas si c'est agréable : **quelqu'un doit écouter**. Le module sonore n'est pas fourni.

## Pièges
- Eau et vent : bruit rose filtré. Le bruit blanc siffle.
- Un oscillateur lent branché sur un réglage **s'ajoute** à sa valeur : sa profondeur est une amplitude absolue. L'un des nôtres a rendu le fond d'air sept fois trop fort.

---
*Figures : données © IGN (Licence Ouverte 2.0) ; couches de Montpellier © Montpellier Méditerranée Métropole et TaM (ODbL) ; © les contributeurs OpenStreetMap (ODbL). Captures 3D © OpenWorldFrance, non couvertes par la licence MIT.*

[← 08-movement](../08-movement/SKILL.fr.md) · [Tous les niveaux](../../README.fr.md) · [10-performance →](../10-performance/SKILL.fr.md)
