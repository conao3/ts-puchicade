# puchicade

Static collection of browser mini games for `https://s.conao3.com/games/`. One repository and one Cloudflare Worker hold every game. The Worker serves the pages as assets and runs its script only for `/games/api/*`.

## Commands

- `nix develop --command vp install`: install the packages with the pnpm of the dev shell.
- `nix develop --command vp run check`: the single check (format, lint, types, unit tests). The pre-commit hook and CI run it too.
- `nix develop --command pnpm run build`: build and check `dist/`.
- `nix develop --command pnpm run test:browser [DIRECTORY]`: play the built site in Chromium, and save screenshots when a directory is given. Run it after any change to the interface or to a game.
- `nix develop --command pnpm run assets`: redraw the images in `public/` after changing a name, tagline, thumbnail, or the icon.
- `nix develop --command pnpm run stats [--days N] [--local]`: print the daily statistics. Without `--local` it reads the published database.
- `nix build`: build offline. After changing `pnpm-lock.yaml`, update the `pnpmDeps` hash in `flake.nix`.

## Rules

- React 19, React Aria Components, Tailwind CSS v4, and TanStack Store. Navigation is a small `pushState` handler in `src/App.tsx`, because every page is static.
- A new game is one entry in `src/games/registry.ts` and one directory with `play.ts` and `thumbnail.webp`. Do not add routes, metadata, or links by hand.
- `src/games/registry.ts`, `src/site.ts`, `src/routes.ts`, and `src/seo.ts` also run in plain Node, so they must not import TSX or assets.
- Metadata always uses `SITE_BASE`. Local links use `PAGE_BASE`, which `PUCHICADE_BASE` can change for a preview.
- Every text in the interface, on the canvas, and in the metadata exists in Japanese and English. Code, comments, tests, and documents are in English.
- Do not use U+00B7, U+30FB, U+2014, U+00B6, or U+00A7 anywhere. Name the author only as `conao3`. The tests check both.
- `localStorage` belongs to every site on the host. Use only `games.<slug>.v1`, `games.sound.v1`, and `games.profile.v1`, all through `src/cabinet/records.ts`.
- The first screen of a game page holds the whole cabinet, and the canvas takes at least 82% of the height.
- `public/favicon.svg` is the icon for small sizes. `src/assets/mark.webp` is the same cabinet as a picture, and the Apple icon and the share images use it.
- `src/worker.ts` and `src/api/schema.ts` must not use `PAGE_BASE` or browser globals. Never return the `player_id` of an entry, because it is the only key to change that entry. Never return the `ad_*` counts either. Every page must work when the API does not answer.
- The database `puchicade` changes only through a new file in `migrations/`. Applying it with `--remote` needs explicit approval.
- Ads have two places: `AdSlot` below the cabinet, and `src/ads/adBreak.ts` between two runs. Never put an ad slot inside `Cabinet` or over the canvas.
- Pictures load through `src/games/shared/sprites.ts`. Every one has a drawing in canvas code that shows until it is ready, and that the unit tests use.
- The canvas and every `cachedLayer` share one pixel ratio, `canvasRatio()` in `src/games/shared/sprites.ts`. It changes only between two runs, when `src/cabinet/frameWatch.ts` finds the device too slow.
- Sounds play only from the `effects.ts` files through `src/games/shared/sound.ts`, never from the rules. The game must work when the browser blocks audio.

## Deployment

`.github/workflows/deploy.yml` runs by hand on `master` and pushes to the `deploy` branch, which Cloudflare Workers Builds publishes. Get explicit approval before running it.
