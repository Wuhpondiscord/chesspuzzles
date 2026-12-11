# Chess Lab

Browser-only chess training by wuhp.

## Deployment
Open Settings > Pages, choose Deploy from a branch, main / (root), and Save. Expected URL: https://wuhpondiscord.github.io/chesspuzzles/

## Features
- Procedural mating and endgame positions, randomized legal game continuations for defense and best-move puzzles.
- Three heuristic difficulty settings; not calibrated Elo.
- Opening book exercises (finite curated lines, not endless generated openings).
- Stockfish 19 Lite single-threaded in a Web Worker, chess.js 1.4.0 for move legality.
- Versioned Cache Storage for dependencies; localStorage for progress and recent positions.
- Mate puzzles continue through opponent replies; other modes currently grade one move.

No server, API keys, or native installation. First visit requires network access to jsDelivr. Browser storage can be evicted. This is an initial prototype; bounded generation may fail and require a retry, and finite-depth engine evaluation is not a mathematical proof. Serve over HTTPS or localhost for local testing.

## Dependencies
Stockfish 19.0.1 (GPL-3.0): https://github.com/nmrugg/stockfish.js — loaded unmodified from https://cdn.jsdelivr.net/npm/stockfish@19.0.1/ ; license https://cdn.jsdelivr.net/npm/stockfish@19.0.1/Copying.txt .

chess.js 1.4.0 (BSD-2-Clause): https://github.com/jhlywa/chess.js — loaded from https://cdn.jsdelivr.net/npm/chess.js@1.4.0/ .
