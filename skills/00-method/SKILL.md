---
name: 3d-city-method
description: "Read before any 3D work with an agent: brief, references, review loop, stop criteria."
---
🇬🇧 English · [🇫🇷 Français](SKILL.fr.md)

# Working with an agent

A one-sentence brief gives a first draft. A brief with a "definition of done" gives a result that holds.

## The brief
~~~
GOAL: what, where, for which effect (one sentence).
REFERENCES: what is verified (photo, survey) kept apart from what is assumed.
CONSTRAINTS: straight lines straight, smooth curves, nothing invented, shared materials.
FORBIDDEN: a pasted photo instead of a model, LiDAR noise copied as is.
DONE WHEN: zero page errors, screenshots looked at (overview, oblique, low angle),
           reviewed by an agent that did not write the code, before/after measurements.
~~~

## The loop
1. Check whether it already exists (project, module, open-source repository) before coding.
2. Gather references, then **one** change at a time, on a copy.
3. Look at the screenshots. An agent that writes 3D without looking ships obvious defects.
4. Have a fresh agent judge it, read-only. Three rounds at most.
5. Write down the method kept AND the failures, so you do not pay for them twice.

## Reject
- "Done" without a screenshot or a measurement.
- A guess presented as a cause: we chased a software rendering bug while the real cause was a layer of road paint lying on the paving. We found it by hiding layers one by one.
