---
name: marcher-dans-la-ville
description: "Vue à pied, collisions, pas sur les pentes, visites guidées."
---
🇫🇷 Français · [🇬🇧 English](SKILL.md)

# Marcher dedans

Nous n'avons **pas** utilisé de moteur physique pour la ville : des règles simples suffisent.

- Collisions : emprises des bâtiments dans une grille, rayon de 45 cm, glissement le long des murs, pas de 30 cm au plus. Arbres et mobilier : `outils/deplacement/collisions.js`.
- Pieds sur les pentes et les marches : `outils/deplacement/pieds.js` (cinématique inverse, pied d'appui verrouillé). Écrit pour notre squelette : à adapter.
- Caméra à 1,70 m ; la carte reste la référence pour les chargements.
- Test : des dizaines de marches aléatoires contre les murs, zéro position à l'intérieur.
- Visites guidées : itinéraire calculé dans les rues (A* sur grille), pas dessiné à la main.

Pour des véhicules ou des objets qui tombent, regarder Rapier : nous ne l'avons que testé à part.
