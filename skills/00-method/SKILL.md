---
name: 3d-city-method
description: "Read before any 3D work with an agent: brief, references, review loop, stop criteria."
---
🇬🇧 English · [🇫🇷 Français](SKILL.fr.md)

# Level 0 · Working with an agent

![The loop that works with an agent ](../../docs/img/method-loop.jpg)

A one-sentence brief gives a first draft. A brief with a "definition of done" gives a result that holds. This page is the working method behind every other level.

## The brief
~~~
GOAL: what, where, for which effect (one sentence).
REFERENCES: what is verified (photo, survey) kept apart from what is assumed.
CONSTRAINTS: straight lines straight, smooth curves, nothing invented, shared materials.
FORBIDDEN: a pasted photo instead of a model, LiDAR noise copied as is.
DONE WHEN: zero page errors, screenshots looked at (overview, oblique, low angle),
           reviewed by an agent that did not write the code, before/after measurements.
~~~

## Gathering references
| Need | Where we looked |
|---|---|
| Façades, shop fronts | street-level photos (Panoramax), Wikimedia Commons, our own photos |
| Roof shapes, layout | aerial imagery and LiDAR |
| Heights | LiDAR: surface model minus terrain model |
| Complex structures | architects' published descriptions, checked one by one |

Before modelling, confirm on the aerial view **which building** is the right one: the coordinates of a place often fall on its neighbour.

## The loop
1. Check whether it already exists (project, module, open-source repository) before coding.
2. One change at a time, on a copy.
3. Look at the screenshots.
4. Have a fresh agent judge them, read-only. Three rounds at most.
5. Write down what worked AND what failed, so you do not pay for it twice.

## A real example
A flat cream patch appeared on the ground of a narrow street. Our first guess was a software rendering artefact. It was wrong: hiding the ground layers one by one showed a 40 m² sheet of road paint lying on the paving. **A guess is not a cause.**

## Reject
- "Done" without a screenshot or a measurement.
- A figure without saying how it was measured.

---
*Figures: data © IGN (Licence Ouverte 2.0); Montpellier layers © Montpellier Méditerranée Métropole and TaM (ODbL); © OpenStreetMap contributors (ODbL). 3D screenshots © OpenWorldFrance, not covered by the MIT licence.*

[All levels](../../README.md) · [01-map →](../01-map/SKILL.md)
