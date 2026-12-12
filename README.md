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

## Training plans and playlists

Open Training from the header over HTTPS. Replay both sides of a finished game on the local board, select your color and time control, and optionally enter an opponent name. There is no automatic capture of games from other sites. Saved games are shared across this browser profile. Reviews compare your played moves to depth 10 Stockfish suggestions using a 140 centipawn threshold and special scores for mate. Theme estimates are heuristic. The last named position identifies the opening, including transpositions. Opponent trends use at least three locally logged games with that side and family.

Opening catalog: [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings) (CC0), a.tsv through e.tsv concatenated without headers. Some opening names may have no Lichess puzzle set.

Connect using Lichess OAuth PKCE with puzzle:read. Access is kept in session storage. Disconnect clears this tab's access, while local lists remain. To revoke a grant use Lichess account settings. Each connected account has separate lists, plans and a rolling 30-day puzzle history in local storage. Browser storage does not sync across devices.

Generate playlist and Add more are the only puzzle insertion paths. Lichess supplies an opening or theme batch at relative difficulty. Opening batches prefer the chosen tactic when available. Review draws from synced misses. Create an empty plan, add existing playlists, and move them up to reorder. Results sync on connection, page load with an active session, return from practice or manual sync. Only matching activity dated after insertion counts. Lichess may not expose every retry or linked puzzle result. A link click never counts as a solve. No results are submitted by Chess Lab.
