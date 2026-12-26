---
name: donnees-en-direct
description: "Animer une ville 3D avec des données ouvertes en direct : transports, vélos, rivières, météo."
---
🇫🇷 Français · [🇬🇧 English](SKILL.md)

# Le monde en direct

Les données ouvertes permettent de recréer le réel (terrain, bâtiments), puis de le faire vivre.

| Donnée | Où | À faire |
|---|---|---|
| Trams et bus | GTFS-RT sur transport.data.gouv.fr | placer les véhicules sur leur tracé |
| Vélos | GBFS | remplir les stations |
| Rivières | Hub'Eau | régler le niveau de l'eau |
| Météo | Open-Meteo | pluie, nuages, lumière |

- Afficher source et heure. Une donnée périmée ne se présente jamais comme du direct.
- Entre deux relevés, la position est calculée : le dire.
- Si le navigateur ne peut pas lire le flux, passer par un relais à liste fermée, avec cache.
- Prévoir la panne : la ville doit rester utilisable sans le flux.
- Jamais de personnes identifiables.

Licences différentes d'un flux à l'autre (Licence Ouverte, ODbL, CC BY) : les lire et les citer.
