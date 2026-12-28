---
name: walking-in-the-city
description: "Vue à pied, collisions, pas sur les pentes, visites guidées."
---
🇫🇷 Français · [🇬🇧 English](SKILL.md)

# Niveau 8 · Marcher dedans

![Emprises des bâtiments et marge bloquée (légendes en anglais) ](../../docs/img/movement-collisions.jpg)

Nous n'avons **pas** utilisé de moteur physique pour la ville : des règles simples suffisent.

## Règles
| Sujet | Valeur utilisée |
|---|---|
| Hauteur des yeux | 1,70 m |
| Marche, marche rapide, course | 1,6 ; 4,6 ; 12 m/s |
| Rayon du corps contre les murs | 45 cm, avec glissement |
| Plus grand pas par mise à jour | 30 cm, pour ne traverser aucun mur |
| Murs | emprises BD TOPO dans une grille de 40 m, cours comprises |

Arbres, poteaux et mobilier : `tools/movement/collisions.js` déduit l'obstacle de la forme du modèle affiché.

## Les pieds au sol
`tools/movement/feet.js` replace les jambes par cinématique inverse à deux os sur les pentes et les marches, verrouille le pied d'appui, incline la semelle. Écrit pour notre squelette : adapter les noms d'os.

## Tester sans les yeux
Envoyer 40 marches aléatoires contre les murs et exiger **zéro position dans un bâtiment**.

## Visites guidées
Les itinéraires sont calculés dans les rues (A* sur une grille de 2 m, murs élargis de 0,75 m, coins arrondis puis vérifiés), jamais dessinés à la main. Le nôtre va de la Comédie au Peyrou, 937 m.

Pour des véhicules ou des objets qui tombent, regarder Rapier : nous ne l'avons que testé à part.

---
*Figures : données © IGN (Licence Ouverte 2.0) ; couches de Montpellier © Montpellier Méditerranée Métropole et TaM (ODbL) ; © les contributeurs OpenStreetMap (ODbL). Captures 3D © OpenWorldFrance, non couvertes par la licence MIT.*

[← 07-models](../07-models/SKILL.fr.md) · [Tous les niveaux](../../README.fr.md) · [09-interface-sound →](../09-interface-sound/SKILL.fr.md)
