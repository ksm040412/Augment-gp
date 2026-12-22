# Academy still photography · source set

The academy loads one garage plate and two pages of four independent WebP photographs. The plate contains no UI; all text, buttons, progress and card states in the menu are HTML. No pixels from the submitted references are used. The JPEGs used for comparison are not runtime resources.

**Source of truth.** `render.py` is the editable Blender set, with procedural workshop architecture, lighting, camera, diagnostics and lesson props. It imports the exact production chassis, team paint/detail mesh, original per-vertex normals, high-detail wheel geometry and the four wheel anchors from `art/ag04/car-model.json` and `car-geometry.bin` (also used by the AG07 renderer). Chassis geometry isn't duplicated in this directory. The race and its renderer never import the authoring scripts or staged meshes. The parked car is unoccupied; scene and camera are photographs, not a claim of matching the in-game cockpit camera.

The day's *training dioramas* are intentionally framed for tiny cards; they aren't claimed to be screenshots of lesson judgments. The active game captures in the review documentation are separate. The eight shots depict:

1. Stock player car, three-quarter view, direction chevrons.
2. Five working-light housings, grid boxes, checkered line.
3. A curb-lined training bend and apex arrows.
4. Stock player and red team car, side-by-side, cloth blue flag.
5. Stock car + illustrated examples using the local C01/R04/L01 card icons.
6. C01 → evolution + engine synergy represented on a beveled display plinth; the C01 and Engine icons are from the official catalog. The center evolved tachometer is an original educational illustration.
7. Art-only bent outer endplate and a front-wing inspection/repair callout. It does not alter how damage is rendered or calculated in a real race.
8. Checkered gantry and fabric flag over a finishing car.

## Regenerate locally (authoring only)

Tested with Blender 4.3.2 in CPU Cycles, Inkscape, Python 3, Pillow, NumPy, and system DejaVu Sans Bold strictly for baked micro-labels. The game has no new runtime dependency, font, download or build step. Inkscape rasterizes the **local** game-authored SVGs; no services or AI concept-art outputs are required.

From the repository root:

```sh
mkdir -p /tmp/agp-academy-stills
blender -b --factory-startup -t 4 --python-exit-code 1 \
  -P tools/academy-art/render.py -- /tmp/agp-academy-stills all 100
python3 tools/academy-art/pack.py /tmp/agp-academy-stills all
```

Use `garage` or `cards` instead of `all` to run the stages separately. `lesson-01` through `lesson-08` can be rendered individually for art iteration. An optional final resolution percentage (e.g. 40) produces a *draft only*. High-quality packaging expects full-size sources. The packing step removes high-frequency sampling noise while preserving major color boundaries and adds card-sized insets where applicable. Outputs live in `assets/academy/`: garage 1600×680 and eight cards 432×260. Intermediate PNGs and Blender caches are not shipped.

**Scope:** Thumbnail accent lights, tool damage diagrams and staged road arrows are illustration only. The moving AG07 HUD, course-bound guide meshes, target thresholds and actual lesson judgments are separate runtime components. The academy assets aren't fetched by ordinary race pages.
