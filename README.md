# Chess Lab

Static chess puzzle practice by wuhp. No server or API key is required.

## Practice modes

- **Rated Practice** uses prebuilt Lichess puzzles and their human solve ratings. Choose Mates, Mixed Tactics, or Defense, then a puzzle rating band. Puzzles are shuffled without replacement until that selected pack is exhausted. Puzzle rating is separate from your own chess rating.
- **Generated Lab** keeps engine-generated checkmate, defense, tactics, endgame, and opening drills. Its difficulty labels are heuristics, not Elo ratings. Stockfish is required for analysis-based activities; Opening Practice and Rated Practice work without it.

The Lichess CSV stores the position before the opponent's setup move. The site applies that first UCI move before showing the puzzle; the player's solution starts with the next move.

## Rated puzzle packs

The checked-in starter packs are small static JSON subsets of the CC0 Lichess puzzle export. They were selected from the 1,118-puzzle sample published with [imecai/chess-apo-bench](https://github.com/imec-ailabs/Automatic-Prompt-Optimization-with-Chess); the original puzzle records come from the [Lichess Open Database](https://database.lichess.org/#puzzles). Some category/rating combinations, especially Defense at lower ratings, can be empty in a small subset. The site reports that instead of substituting puzzles from a different rating band.

To refresh packs from the full official export, download `lichess_db_puzzle.csv.zst` from the Lichess Open Database, then run:

```bash
python -m pip install zstandard
python tools/build_puzzle_packs.py lichess_db_puzzle.csv.zst --output puzzles/packs --per-pack 120
```

The builder streams the compressed export and writes static JSON files to `puzzles/packs/{mates,mixed,defense}/{rating-band}.json`. Its soft quality ranking favors higher popularity, more plays, and lower rating deviation; it does not impose a hard cutoff that can empty a rating band. Commit the generated files to publish them with GitHub Pages.

Rating bands: under 1000, 1000–1399, 1400–1799, 1800–2199, and 2200+.

## Deployment

In GitHub, open Settings > Pages, choose Deploy from a branch, select `main / (root)`, and Save. The expected URL is https://wuhpondiscord.github.io/chesspuzzles/.

## Dependencies

- Stockfish 19.0.1 Lite single-threaded (GPL-3.0): [source](https://github.com/nmrugg/stockfish.js), loaded from jsDelivr with unpkg fallback.
- chess.js 1.4.0 (BSD-2-Clause): [source](https://github.com/jhlywa/chess.js), used for legal moves and puzzle lines.
- Piece theme reference: [chess.com boards and pieces](https://github.com/GiorgioMegrelli/chess.com-boards-and-pieces).

First visit requires network access to the dependency CDN. Browser storage can be evicted; local progress and no-repeat history are stored in localStorage.
