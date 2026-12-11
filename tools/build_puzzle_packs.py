#!/usr/bin/env python3
"""Build small static Rated Practice packs from the Lichess puzzle CSV export.

Usage:
  python -m pip install zstandard
  python tools/build_puzzle_packs.py lichess_db_puzzle.csv.zst --output puzzles/packs

The official Lichess puzzle export is CC0. The script streams it and writes
only the selected puzzle metadata and UCI solution moves needed by the site.
"""
from __future__ import annotations

import argparse
import csv
import heapq
import io
import json
import math
import sys
from pathlib import Path

BANDS = [
    ("under-1000", 400, 999),
    ("1000-1399", 1000, 1399),
    ("1400-1799", 1400, 1799),
    ("1800-2199", 1800, 2199),
    ("2200-plus", 2200, 99999),
]
MIXED_THEMES = {
    "fork", "pin", "skewer", "discoveredAttack", "discoveredCheck",
    "doubleCheck", "sacrifice", "deflection", "attraction", "hangingPiece",
    "advancedPawn", "clearance", "interference", "xRayAttack", "quietMove",
    "trappedPiece", "promotion", "underPromotion", "capturingDefender",
}
DEFENSE_THEMES = {"defensiveMove", "intermezzo"}
REQUIRED = {"PuzzleId", "FEN", "Moves", "Rating", "RatingDeviation",
            "Popularity", "NbPlays", "Themes", "GameUrl"}

def open_csv(path: Path):
    raw = path.open("rb")
    if path.suffix == ".zst":
        try:
            import zstandard
        except ImportError as exc:
            raw.close()
            raise SystemExit("Install zstandard first: python -m pip install zstandard") from exc
        reader = zstandard.ZstdDecompressor().stream_reader(raw)
        return io.TextIOWrapper(reader, encoding="utf-8", newline="")
    return io.TextIOWrapper(raw, encoding="utf-8-sig", newline="")

def categories(themes: set[str]) -> list[str]:
    result = []
    if "mate" in themes:
        result.append("mates")
    if "mate" not in themes and themes.intersection(MIXED_THEMES):
        result.append("mixed")
    if themes.intersection(DEFENSE_THEMES):
        result.append("defense")
    return result

def quality(row: dict[str, str]) -> float:
    # A soft rank favors puzzles with more solves, positive community feedback,
    # and lower rating uncertainty without excluding less-played rating bands.
    plays = max(0, int(row.get("NbPlays") or 0))
    popularity = int(row.get("Popularity") or 0)
    deviation = max(0, int(row.get("RatingDeviation") or 0))
    return popularity * 1.5 + math.log1p(plays) * 5 - deviation * 0.2

def pack_record(row: dict[str, str]) -> dict:
    moves = row["Moves"].split()
    if len(moves) < 2 or any(len(move) not in (4, 5) for move in moves):
        raise ValueError(f"bad UCI solution for puzzle {row['PuzzleId']}")
    return {
        "id": row["PuzzleId"],
        "fen": row["FEN"],
        "moves": moves,
        "rating": int(row["Rating"]),
        "ratingDeviation": int(row["RatingDeviation"]),
        "popularity": int(row["Popularity"]),
        "plays": int(row["NbPlays"]),
        "themes": row["Themes"].split(),
        "gameUrl": row["GameUrl"],
    }

def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv_file", type=Path, help="Lichess CSV or .csv.zst export")
    parser.add_argument("--output", type=Path, default=Path("puzzles/packs"))
    parser.add_argument("--per-pack", type=int, default=120,
                        help="maximum puzzles in each category/rating band (default: 120)")
    args = parser.parse_args()
    if args.per_pack < 1:
        parser.error("--per-pack must be at least 1")
    if not args.csv_file.is_file():
        parser.error(f"input file not found: {args.csv_file}")

    keys = [(category, band[0]) for category in ("mates", "mixed", "defense") for band in BANDS]
    heaps: dict[tuple[str, str], list[tuple[float, str, dict]]] = {key: [] for key in keys}
    available = {key: 0 for key in keys}

    with open_csv(args.csv_file) as stream:
        reader = csv.DictReader(stream)
        missing = REQUIRED - set(reader.fieldnames or [])
        if missing:
            parser.error("CSV is missing columns: " + ", ".join(sorted(missing)))
        for row in reader:
            try:
                rating = int(row["Rating"])
                puzzle_themes = set((row.get("Themes") or "").split())
                puzzle_categories = categories(puzzle_themes)
                if not puzzle_categories:
                    continue
                score = quality(row)
                record = pack_record(row)
            except (ValueError, KeyError):
                continue
            for band_name, lower, upper in BANDS:
                if not lower <= rating <= upper:
                    continue
                for category in puzzle_categories:
                    key = (category, band_name)
                    available[key] += 1
                    item = (score, record["id"], record)
                    heap = heaps[key]
                    if len(heap) < args.per_pack:
                        heapq.heappush(heap, item)
                    elif item[:2] > heap[0][:2]:
                        heapq.heapreplace(heap, item)

    args.output.mkdir(parents=True, exist_ok=True)
    print("Rated pack coverage (available / written):")
    for category, band_name in keys:
        selected = [item[2] for item in sorted(heaps[(category, band_name)], reverse=True)]
        payload = {
            "version": 1,
            "source": "Lichess Open Database puzzle export (CC0)",
            "category": category,
            "ratingBand": band_name,
            "puzzles": selected,
        }
        target = args.output / category / f"{band_name}.json"
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(json.dumps(payload, separators=(",", ":"), ensure_ascii=False) + "\n",
                          encoding="utf-8")
        print(f"  {category:7} {band_name:12} {available[(category, band_name)]:7} / {len(selected):4}")
    print(f"Wrote static packs to {args.output}")
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
