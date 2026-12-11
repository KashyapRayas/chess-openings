# Chess Openings

An interactive catalog, sequencer and practice board for chess opening variations — every named line from the start of the game up to where opening theory hands over to the middlegame.

**Live:** https://chess.kashyaprayas.com

The source is public: fork it and make your own tweaks. The app's sidebar (or the tab bar on phones) links back here.

## What's inside

- **Theory to the middlegame** — every named line is extended with the masters' main continuation (lichess masters database): from the last named move the most-played master move is followed while it holds at least 40% of 20+ games. It stops where play scatters — the point where the players' own choices take over — or at move 20. Where too few masters played a line to follow, Stockfish's best line carries it on to move 20 (or until one side is clearly winning); engine moves are marked separately, with their evaluation. Book positions also carry results from 248k recent games between players rated 2000+.
- **Explore** — a free-play analysis board. The panel is grouped into what the position is (name, ECO, category, theory depth), what can happen next (tabs: **Moves**, **Tree**, **Engine**, **About**), the move history, and playback. Moves lists named variations, the master or engine continuation, master sidelines and an "End of theory" card showing where players' choices split. About also explains the idea behind the last move and every move played so far.
- **Sequencer** — load any line (named moves plus theory) and play it through with autoplay, a timeline scrubber, step controls and keyboard shortcuts.
- **Engine and sparring** — Stockfish 19 lite runs in the browser (evaluation bar, best-move arrow, top three lines). Spar mode answers with book and theory moves, then hands over to Stockfish.
- **Library** — 3,865 variations in 126 openings, organised into Open Games, Semi-Open Games, Closed Games, Indian Defences, Other 1.d4 Defences, Flank and Irregular openings, plus Gambits and Favourites. Search by name, ECO code or moves. Family pages show the key ideas, stats, results and every variation with its theory depth.
- **Practice** — the trainer plays the other side through the named line and its theory. Each distinct branch is drilled once (a parent line is covered by the deeper line it leads into), and the next drill branches off as early as possible from the last one. Learn mode shows each move with an arrow, then you replay it from memory; hints, take-backs, streaks and per-line mastery are saved in your browser. A drill stays on the line you started when you switch Learn/Test or side, and an alternative book move is explained (“it leads to another variation”) rather than silently switching lines. The opening summary and key ideas stay available in the drill, every move gets a plain-language idea (development, centre control, keeping the tension, delayed captures), and the full move-by-move reasoning is one tap away.

The board supports drag-and-drop and click-to-move (mouse and touch), smooth move animation, legal-move hints, promotion picker, right-click arrows and square marks, sounds, haptics on Android, six board themes and three piece sets. On phones the board stays pinned while the panel scrolls, tabs stick beneath it, playback and practice actions sit above the tab bar, and menus open as bottom sheets.

**Look:** modelled on [kashyaprayas.com](https://kashyaprayas.com): off-white cells with 9px corners on a mint grid, Stara with Lora italic accents, `< Bracket />` navigation, dark popovers and a mint board. Layout and base components are in `src/styles.css`; the look is layered on top in `src/studio.css`.

**Keyboard:** ← → step, ↑ / Home first move, ↓ / End last move, Space play/pause, F flip.

## Development

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # rebuilds src/data/openings.json, type-checks and bundles to dist/
```

`scripts/build-data.mjs` turns the dataset TSVs in `scripts/data/` into a compact move tree with a position hash per node (for transpositions), merging two vendored inputs:

- `scripts/data/masters.json` — theory continuations, from `npm run data:masters` (queries the lichess masters explorer sequentially, with a resumable cache).
- `scripts/data/engine.json` — Stockfish lines for the leaves the masters could not extend, from `npm run data:engine` (runs the bundled Stockfish in parallel Node processes, 400k nodes per position, with a resumable cache; about 45 minutes on 10 cores).
- `scripts/data/theory.json` — per-position results, from `npm run data:stats` with lichess broadcast PGNs (`database.lichess.org/#broadcasts`) in `games/`.

Pushing to `main` deploys to GitHub Pages through `.github/workflows/deploy.yml`.

## Credits and licences

- Opening names and lines: [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings) (CC0).
- Theory continuations: the [lichess masters opening explorer](https://lichess.org/analysis#explorer).
- Game statistics: the [lichess broadcast database](https://database.lichess.org/#broadcasts) (CC0).
- Pieces: *cburnett* by Colin M.L. Burnett (GPLv2+), *merida* by Armando Hernandez Marroquin (GPLv2+), *chessnut* by Alexis Luengas (Apache 2.0), via the lichess repository.
- Engine: [Stockfish](https://stockfishchess.org/) via [stockfish.js](https://github.com/nmrugg/stockfish.js) (GPLv3).
- Fonts: Stara, from kashyaprayas.com; Lora from Google Fonts (OFL).
- Sounds are synthesised in the browser with the Web Audio API.

Because it bundles Stockfish, this project is distributed under the GNU GPL v3 (see `LICENSE`).
