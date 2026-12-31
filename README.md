<p align="center"><img src="docs/assets/banner.png" alt="puchicade: bite-sized browser arcade games playable in one second on mobile and desktop" width="880"></p>
<p align="center"><strong>Bite-sized browser arcade games playable in one second on mobile and desktop</strong></p>
<p align="center"><a href="https://github.com/conao3/ts-puchicade/actions/workflows/ci.yml"><img src="https://github.com/conao3/ts-puchicade/actions/workflows/ci.yml/badge.svg?branch=master" alt="CI"></a> <a href="LICENSE"><img src="https://img.shields.io/github/license/conao3/ts-puchicade" alt="License: Apache-2.0"></a> <a href="flake.nix"><img src="https://img.shields.io/badge/Node.js-26-blue" alt="Node.js 26"></a> <a href="https://github.com/conao3/ts-puchicade/stargazers"><img src="https://img.shields.io/github/stars/conao3/ts-puchicade?style=flat" alt="GitHub stars"></a></p>
<p align="center"><a href="#quick-start">Quick start</a> | <a href="#games">Games</a> | <a href="#architecture">Architecture</a> | <a href="#adding-a-game">Adding a game</a> | <a href="#verification">Verification</a> | <a href="#license">License</a></p>
<h1>puchicade</h1>

A link to a small game often opens an app store, a loading bar, or a sign-up form before the first move. `puchicade` is a set of static pages that skip all of that: the game is on the first screen, it is already running, and one finger or a mouse is enough to play.

## Quick start

Play every game on your own machine with one command, then open http://127.0.0.1:4173/games/.

```bash
nix run github:conao3/ts-puchicade
```

The published path is `https://s.conao3.com/games/`.

## Games

| Game             | Path                  | One line                                                         |
| ---------------- | --------------------- | ---------------------------------------------------------------- |
| Split Blade      | `/games/split-blade/` | Slice a big slime in two and shoot the halves into their matches |
| Ice Hole Fishing | `/games/ice-fishing/` | Match fish to grow your catch and smash the ice hole wider       |
| Cork Pull        | `/games/cork-pull/`   | Pull out the tiny cork that holds the big slimes apart           |

Every page exists in Japanese (`/games/...`) and in English (`/games/en/...`). The list also links to [Find Pekora](https://pekopuzzle.conao3.com/?lang=en), a logic puzzle by the same author on its own site.

## Architecture

- One static site and one Cloudflare Worker (`wrangler.toml`), mounted at `/games/` on a host that other Workers share. Pages are plain assets, and the script `src/worker.ts` runs only for `/games/api/*`.
- `src/worker.ts` keeps the play counts and the leaderboards in a D1 database (`migrations/`). `src/api/schema.ts` is the contract that the Worker and the browser both check. The games work without the API.
- `src/games/registry.ts` lists the games. Routes, cards, metadata, structured data, share images, `sitemap.xml`, and `llms.txt` are all made from that list.
- `src/games/<slug>/play.ts` draws one run on a canvas and implements the `Play` type in `src/cabinet/play.ts`. It loads as a separate script, so the list page stays light.
- `src/cabinet/` runs any game: pointers, keys, the clock, pausing while the canvas is off the screen, and the best score.
- `vite build` writes complete HTML for every page. React then takes over the same markup.
- Best scores stay in the browser under `games.<slug>.v1`, with the pace of the best run, which the next runs race. Data that cannot be read is never overwritten, and the first stored value is kept under `games.<slug>.v1.original`. The sound button uses `games.sound.v1` in the same way, and `games.profile.v1` holds the name and the random id of the player for the leaderboards.
- A score leaves the browser only when the player enters a name and submits it. A play is counted at the first press or key of a run.
- `src/ads/adBreak.ts` asks for a full-screen ad between two runs. It never blocks the next run when there is no ad. Open a page with `?adtest=1` to get the test ads of Google.

## Adding a game

1. Add one entry to `GAMES` in `src/games/registry.ts` with the text in both languages and the highest stage, which the leaderboard accepts.
2. Create `src/games/<slug>/play.ts`, which exports `open` and `drawIcon`, and `src/games/<slug>/thumbnail.webp` (800 x 500).
3. Run `nix develop --command pnpm run assets` to draw the share images.
4. Run the checks below. They fail when a page, an image, or a translation is missing.

## Verification

```bash
nix develop --command vp install
nix develop --command vp run check
nix develop --command pnpm run build
nix develop --command pnpm run test:browser
nix build
```

- `vp run check` formats, lints, type-checks, and runs the unit tests for the rules, the records, the pages, and the API on an SQLite database in memory.
- `pnpm run build` also checks every page and local reference in `dist/`.
- `pnpm run test:browser` plays all games in headless Chromium at four screen sizes and fails on any console error or hydration warning. It answers the API with the code of the Worker and never reaches the real one.

To look at the site under another path, export it with `node scripts/export-preview.mjs <directory> /<path>/`.

## Etymology

Japanese _puchi_ (petite, bite-sized) + _arcade_.

## License

Licensed under the [Apache License 2.0](LICENSE).
