# snipfold

**Ask any AI for a paper toy. Print it, cut it, fold it.**

**[Open snipfold](https://ravistakumar.github.io/snipfold/)** on your phone or computer. Nothing to install, no account.

[![Someone types an idea into snipfold and taps their AI, and the AI writes a small recipe. They come back, tap once to paste the answer, and the pieces of an orange cat fold themselves up into a paper toy. Then the printed sheets slide in.](docs/film.gif)](docs/film.mp4)

<sub>23 seconds, no sound. [Sharper video](docs/film.mp4). The page is real. The chat is a mock-up, and its answer is [one of the examples](examples/cat.json).</sub>

Your dog. Your car. Your kid's drawing of a six-eyed monster. Describe it to ChatGPT, Claude, Gemini or any other chatbot, and snipfold turns the answer into sheets you can print, with fold lines, glue tabs and building steps.

Chatbots are good at ideas, but nothing checks that a template they draw can really be folded. With snipfold the AI only describes the toy. snipfold works out the paper, and checks the toy before you waste any:

- Does every side meet, with a tab to glue it?
- Is there a flat spot to glue each part to?
- Do any parts run into each other?
- Will it stand up, or fall on its face?

If something is wrong, it writes a message you can paste back to your AI to get it fixed.

## Make one

1. [Open snipfold](https://ravistakumar.github.io/snipfold/).
2. Type your idea and tap **ChatGPT**, **Claude** or **Gemini**. Your request is copied and the chat opens: paste it there and send it. Any other chatbot works too. The answer looks like code. That is right: copy all of it.
3. Come back and press **Paste the answer**. Watch your toy fold itself up, then download the PDF.

Print at 100% ("actual size") on thick paper. You need scissors and a glue stick. Nobody has built one from real paper yet, so start with a simple toy.

The whole app is one file, so you can also keep it: open [`snipfold.html`](snipfold.html) here on GitHub, press the download button, and open the saved file on your computer. It works offline. snipfold itself sends nothing anywhere: the only thing that sees your idea is the chatbot you paste it into.

![A printed sheet's pieces lift off a cutting mat, fold up and become a robot, then a cat](docs/demo.gif)

## How it works

```mermaid
flowchart TD
    A[Your idea] --> B[Your AI writes<br/>a small recipe]
    B --> C[snipfold<br/>checks that it folds and stands]
    C -->|good| D[Print, cut and fold it]
    C -->|a problem| E[A message to paste<br/>back to your AI]
    E --> B
```

## Let your AI agent do all of it

You need [Node.js](https://nodejs.org) 20 or newer and a copy of this repository. There is nothing else to install.

**Apps that support MCP** (Claude Desktop, Cursor and many others): add this to the app's MCP settings, with your own path.

```json
{
  "mcpServers": {
    "snipfold": { "command": "node", "args": ["/path/to/snipfold/bin/snipfold.mjs", "mcp"] }
  }
}
```

Then say "make me a paper toy of our cat". The PDF lands in a `snipfold` folder in your home folder.

**Coding agents** (Claude Code, Codex and others that read skills): point the agent at [`skills/snipfold/SKILL.md`](skills/snipfold/SKILL.md).

**Scripts:**

```bash
node bin/snipfold.mjs make examples/robot.json
```

It exits with 0 when the toy is ready to print and 1 when the recipe needs changes, and says which. `--json` prints the same as data.

## What a recipe looks like

<details>
<summary>See a complete example</summary>

This is all the AI has to write:

```json
{
  "name": "Pip the Chick",
  "parts": [
    { "name": "body", "shape": "ball", "size": [50, 46, 46], "color": "#ffd23f",
      "draw": [ { "shape": "eyes", "size": 0.42, "at": [0.5, 0.35] } ] },
    { "name": "beak", "shape": "pyramid", "size": [12, 10, 12], "points": "front",
      "color": "#f08a24", "on": "body", "at": "front", "shift": [0, -3] },
    { "name": "feet", "shape": "box", "size": [40, 10, 40], "taper": 0.8,
      "color": "#f08a24", "on": "body", "at": "bottom", "shift": [0, 3] }
  ]
}
```

The full format is in the [guide the AI reads](skills/snipfold/SKILL.md). There are eight toys to start from in [`examples`](examples).

</details>

## Good to know

- snipfold is brand new. Every net is checked by folding it in software, but we have not built one from real paper yet. If one doesn't fit together, please [open an issue](https://github.com/ravistakumar/snipfold/issues) with a photo.
- Toys are built from simple shapes: boxes, balls, cones, roofs, wheels, wings. Expect a chunky, charming version of your dog, not a portrait.
- "Will it stand up" is worked out from the paper alone. Glue and neat folding matter too.
- Text on a toy can use Latin letters, numbers and accents. Other alphabets aren't supported yet.
- Small round parts are the hardest to fold. For young children, ask your AI for "only boxes, at most six parts".

## Licence

[MIT](LICENSE). The toys you make are yours, to give away or to sell.
