# Contributing

New example toys are the most welcome contribution. Put the recipe in `examples/`, run `npm test`, and say in the pull request if you printed and built it. A photo helps.

- No dependencies. You need Node.js 20 or newer and nothing else.
- `src/core` is the geometry and the printing. It runs in the browser and in Node.
- `src/web` is the page. `npm run build` joins everything into `snipfold.html` and refreshes `skills/snipfold/SKILL.md`. Commit both.
- `src/core/prompt.js` is what every AI reads. If you change the recipe format, change it there too.
- `npm test` folds every net mathematically and checks that it closes, that no paper overlaps and that every tab ends up hidden inside.

If a printed toy doesn't fit together, please open an issue with the recipe and a photo. That is the most useful bug report there is.
