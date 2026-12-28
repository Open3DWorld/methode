---
name: live-data
description: "Faire vivre une ville 3D avec des données ouvertes en direct : transports, vélos, rivières, météo."
---
🇫🇷 Français · [🇬🇧 English](SKILL.md)

# Niveau 12 · Le monde en direct

![Trams et bus de Montpellier à un instant donné (légende en anglais) ](../../docs/img/live-vehicles.jpg)

*Une vraie lecture du flux ouvert, dessinée sur les routes de la BD TOPO.*

## Les flux
| Donnée | Où | À faire |
|---|---|---|
| Trams et bus | GTFS-RT sur transport.data.gouv.fr | placer les véhicules sur leur tracé |
| Vélos | GBFS | remplir les stations |
| Rivières | Hub'Eau | régler le niveau de l'eau |
| Météo | Open-Meteo | pluie, nuages, lumière |

Le [standard OpenWorld](https://github.com/Open3DWorld/openworld-standard) trouve les flux d'une commune : `node tools/live.mjs <code INSEE>`.

## Règles
- Afficher source et heure. Une donnée périmée ne se présente jamais comme du direct.
- Entre deux relevés, la position est calculée : le dire.
- Si un navigateur ne peut pas lire le flux, passer par un relais à liste fermée, avec cache. Les serveurs publics refusent les demandes trop rapprochées.
- Prévoir la panne : la ville reste utilisable sans le flux.
- Jamais de personnes identifiables.

Les licences changent d'un flux à l'autre (Licence Ouverte, ODbL, CC BY) : les lire et les citer.

---
*Figures : données © IGN (Licence Ouverte 2.0) ; couches de Montpellier © Montpellier Méditerranée Métropole et TaM (ODbL) ; © les contributeurs OpenStreetMap (ODbL). Captures 3D © OpenWorldFrance, non couvertes par la licence MIT.*

[← 11-audit](../11-audit/SKILL.fr.md) · [Tous les niveaux](../../README.fr.md) · [13-assets →](../13-assets/SKILL.fr.md)
