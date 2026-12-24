---
name: snipfold
description: Make a paper toy the user can print, cut out and fold (papercraft). Use when someone asks for a paper toy, papercraft, a printable 3D model, a foldable or cut-out figure, a paper version of their pet, house, car, character or logo, or a rainy-day craft for kids. Produces a true-to-size PDF with fold lines and glue tabs, plus a 3D page that shows how it folds.
license: MIT
---

# snipfold

You describe the toy as a small JSON recipe. The snipfold program does the geometry: it unfolds every part, adds glue tabs, checks that the toy can be built, and writes the PDF. Never draw a net yourself.

## Steps

1. Write the recipe to a file such as `toy.json`, following the guide below.
2. Run `node <snipfold folder>/bin/snipfold.mjs make toy.json`. The snipfold folder is two levels above this file.
3. If it reports problems, change the recipe and run it again until it says the toy is ready. Read the tips too, and fix a toy that would tip over.
4. Give the user the PDF and the HTML page. Tell them to print at 100% (actual size) on thick paper.

Add `--paper letter` for US Letter paper. A4 is the default.

## Recipe guide

A toy is a set of simple closed paper shapes glued together. You write a recipe in JSON. snipfold turns it into flat pieces with fold lines and glue tabs, so you never draw a net yourself.

SPACE
- Sizes are millimetres. "left" and "right" are as seen by someone looking at the front of the toy.
- One main part has no "on". Every other part is glued onto a part with "on" (its name) and "at" (which side of it): top, bottom, front, back, left, right.
- A glued part is centred on that side. "shift": [a, b] slides it in mm. On top/bottom: [right, forward]. On front/back: [right, up]. On left/right: [forward, up].

SOLID PARTS: "size": [width, height, depth], always as the finished part sits in the toy.
- "box": add "taper" 0 to 1 to make the top smaller (1 = straight, 0 = a point).
- "roof": a ridge on top. "ridge": "side" runs left to right, "front" runs front to back.
- "pyramid", "cone": end in a point. "taper": 0.3 gives a flat tip.
- "cylinder", "ball", "dome": low-poly, 8 sided. "sides" can be 3 to 12.
- "turned": round with your own outline. "profile": [[height, width], ...] from bottom to top, both 0 to 1, for example [[0,0.5],[0.3,1],[1,0.2]].
- "points": the side the top or tip of the shape aims at. Default "top". A nose cone uses "front". A wheel on the left side is a cylinder with "points": "left".
- "color": "#rrggbb". "colors": {"top": "#..."} recolours single sides.

FLAT PARTS (ears, wings, tails, fins, leaves): "shape": "flat", "size": [width of the base side, length it sticks out].
- "outline": triangle, round, wing, leaf, heart, star, rectangle, spike.
- "facing": where its printed side looks. On top or on the sides the default is "front". For a fin or tail along the middle use "left". For flat aeroplane wings use "top".

PAIRS: "mirror": true makes a second, mirrored copy (ears, arms, legs, wheels). Use "at": "left", or a "shift" to one side; the copy lands on the other side.

DRAWINGS on a part: "draw": [ ... ], each with
- "shape": eyes (a pair), circle, rectangle, triangle, heart, star, smile, frown, line, text (with "text").
- "side": front (default), back, left, right, top, bottom.
- "at": [x, y] from -1 to 1, where [0, 0] is the middle and [1, 1] the top right corner.
- "size": 1 is as wide as the shorter side of that face. A number, or [width, height].
- "color", "turn" (degrees clockwise), "mirror": true for a second copy on the other half.

RULES THAT KEEP IT BUILDABLE
- Glue needs flat contact. You cannot glue onto a point or a slope (cone tip, pyramid side, roof slope). The top of a ball is a flat spot about half as wide as the ball.
- Parts must touch but not run into each other. Work out the sizes and shifts.
- A flat part needs at least 3 mm of flat paper in front of and behind its base.
- Keep solid parts at least 10 mm in every direction, also thin things such as bumpers, rotors and scarves, and the whole toy about 90 to 160 mm tall. Use 5 to 12 parts.
- It should stand up: put feet, wheels or a wide base under its weight. A tail can help.
- Give it character: big eyes, bold flat colours, chunky shapes, one funny detail. Include every feature the person asked for, in the number they asked for, and the one shape that makes the thing recognisable (sails on a ship, a long body on a sausage dog). Mix shapes: balls, domes and "taper" look friendlier than plain boxes.

## Example

```json
{
  "name": "Pip the Chick",
  "parts": [
    { "name": "body", "shape": "ball", "size": [50, 46, 46], "color": "#ffd23f",
      "draw": [ { "shape": "eyes", "size": 0.42, "at": [0.5, 0.35] } ] },
    { "name": "beak", "shape": "pyramid", "size": [12, 10, 12], "points": "front", "color": "#f08a24", "on": "body", "at": "front", "shift": [0, -3] },
    { "name": "wing", "shape": "flat", "outline": "wing", "size": [16, 20], "color": "#f7b52c", "on": "body", "at": "left", "mirror": true },
    { "name": "tuft", "shape": "flat", "outline": "leaf", "size": [18, 16], "color": "#f08a24", "on": "body", "at": "top" },
    { "name": "feet", "shape": "box", "size": [40, 10, 40], "taper": 0.8, "color": "#f08a24", "on": "body", "at": "bottom", "shift": [0, 3] }
  ]
}
```
