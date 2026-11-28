# Chess Variations

An interactive catalog, sequencer and practice board for chess opening variations — every named line from the start of the game up to where opening theory hands over to the middlegame.

**Live:** https://kashyaprayas.github.io/chess-variations/

## What's inside

- **Explore** — a free-play analysis board. At every position it lists the book continuations (merged across transpositions), the variation each one leads to, and how many named lines sit beneath it. Hover a book move to preview it as an arrow.
- **Variations tree** — the whole move tree below the current position, collapsible, with single-move chains compressed so you can scan a full system at a glance.
- **Sequencer** — load any line and play it through with autoplay (three speeds), a timeline scrubber, step controls and keyboard shortcuts. "Random line" plays a random book continuation from where you are.
- **Engine** — Stockfish 19 (lite, single-threaded WASM) runs locally in the browser: evaluation bar, best-move arrow and the top three lines. Click any move in a line to play it.
- **Spar** — the opponent replies with weighted book moves while theory lasts, then hands over to Stockfish, so you can take any opening into the middlegame.
- **Library** — 3,865 named variations across 126 opening families, searchable by name, ECO code or moves, with filters by first move, gambits and favourites. Each family page has a summary of the key ideas and the full variation list.
- **Practice** — the trainer plays the other side from the book. Learn mode shows each move with an arrow, then you replay the line from memory; test mode goes straight to memory. Hints, take-backs of wrong moves, also-book alternatives, streaks, and per-line mastery (two perfect runs) saved in your browser.

The board supports drag-and-drop and click-to-move (mouse and touch), smooth move animation, legal-move hints, promotion picker, right-click arrows and square marks (Shift/Ctrl/Alt for other colours), sounds, five board themes and three piece sets. The layout adapts to phones, with the board pinned while the panel scrolls.

**Keyboard:** ← → step, ↑ / Home first move, ↓ / End last move, Space play/pause, F flip.

## Development

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # rebuilds src/data/openings.json, type-checks and bundles to dist/
```

`scripts/build-data.mjs` turns the dataset TSVs in `scripts/data/` into a compact move tree with a position hash per node (used for transposition lookups).

Pushing to `main` deploys to GitHub Pages through `.github/workflows/deploy.yml`.

## Credits and licences

- Opening names and lines: [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings) (CC0).
- Pieces: *cburnett* by Colin M.L. Burnett (GPLv2+), *merida* by Armando Hernandez Marroquin (GPLv2+), *chessnut* by Alexis Luengas (Apache 2.0), via the lichess repository.
- Engine: [Stockfish](https://stockfishchess.org/) via [stockfish.js](https://github.com/nmrugg/stockfish.js) (GPLv3).
- Sounds are synthesised in the browser with the Web Audio API.

Because it bundles Stockfish, this project is distributed under the GNU GPL v3 (see `LICENSE`).
