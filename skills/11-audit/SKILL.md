---
name: audit-and-judge
description: "Automated audit of views and review by an independent agent."
---
🇬🇧 English · [🇫🇷 Français](SKILL.fr.md)

# Level 11 · Proving it is faithful

![Automated audit in five steps ](../../docs/img/audit-flow.jpg)

## Run it
~~~
node tools/audit/audit.mjs site audits/try [--only centre] [--gpu] [--chrome PATH]
python tools/audit/audit_board.py audits/try [audits/previous]
~~~
Views are listed in `tools/audit/audit_views.json`. A run fails on a page error, a nearly empty capture, a view above its ceiling, or more than 15% above the baseline you record in `tools/audit/audit_baseline.json`. Install with `npm install` and point `--chrome` to a Chromium executable.

## What your page must provide
- `window.lookAt(x, y, zoom, azimuth, tilt)`
- `window.__three = { renderer, scene, camera }`
- a `#load` element removed when the scene is ready

## The judge
A fresh agent that did not write the code gets the boards and this instruction:
~~~
Read only. Describe only what you see, write "to check" when in doubt.
Look for: floating or intersecting elements, stair-step edges, holes,
plastic-looking materials, repetitions, flat lighting, overlapping text.
For each defect: view, place, severity. Then the three to fix first.
~~~
Treat its answer as an opinion: on reduced boards it misses fine details. Give it the original screenshots for those.

## Fidelity
The audit proves stability, not likeness. For likeness, put your render and reference photos side by side, and label what is measured, observed, estimated or invented.

---
*Figures: data © IGN (Licence Ouverte 2.0); Montpellier layers © Montpellier Méditerranée Métropole and TaM (ODbL); © OpenStreetMap contributors (ODbL). 3D screenshots © OpenWorldFrance, not covered by the MIT licence.*

[← 10-performance](../10-performance/SKILL.md) · [All levels](../../README.md) · [12-live-data →](../12-live-data/SKILL.md)
