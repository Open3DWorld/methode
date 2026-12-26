---
name: audit-and-judge
description: "Automated audit of views and review by an independent agent."
---
🇬🇧 English · [🇫🇷 Français](SKILL.fr.md)

# Proving it is faithful

~~~
node outils/controle/audit.mjs site audits/try [--only centre] [--gpu] [--chrome PATH]
python outils/controle/audit_board.py audits/try [audits/previous]
~~~
Dependency: `playwright-core`. Describe views in `outils/controle/audit_views.json`.

Your page must provide:
- `window.lookAt(x, y, zoom, azimuth, tilt)`;
- `window.__three = { renderer, scene, camera }`;
- a `#load` element removed when the scene is ready.

## The judge
A fresh agent that did not write the code gets the boards and this instruction:
~~~
Read only. Describe only what you see, write "to check" when in doubt.
Look for: floating or intersecting elements, stair-step edges, holes,
plastic-looking materials, repetitions, flat lighting, overlapping text.
For each defect: view, place, severity. Then the three to fix first.
~~~
On reduced boards it misses fine details: give it the original screenshots to judge those.
