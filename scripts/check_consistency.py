#!/usr/bin/env python3
"""Independent hand count for repeated runs (brief 004, Review 003 note 3).

Recounts, straight from the five raw decisions.jsonl files and the gold CSV, each run's recall and
the number of records with the same decision in every run, and compares them with what
`sarc score --runs` wrote to results/metrics/<vote-id>.json. Shares no code with packages/eval.
Prints numbers and PMIDs only (raw decisions hold reasons, which are never printed).

Usage: python3 scripts/check_consistency.py <vote-id>
"""
import csv
import json
import sys
from pathlib import Path

root = Path(__file__).resolve().parent.parent
vote_id = sys.argv[1]
vote = json.loads((root / "results" / "metrics" / f"{vote_id}.json").read_text())
review, pool_name = vote["review"], vote["pool"]
run_ids = [r["runId"] for r in vote["runs"]]

pool = {l.strip() for l in (root / "gold" / "pools" / f"{pool_name}.pmids.txt").read_text().splitlines() if l.strip() and not l.startswith("#")}
with open(root / "gold" / f"{review}.csv", newline="") as f:
    gold = {r["pmid"] for r in csv.DictReader(f) if r["pmid"].isdigit()} & pool


def load(run_id):
    out = {}
    for line in (root / "results" / "raw" / run_id / "decisions.jsonl").read_text().splitlines():
        if line.strip():
            d = json.loads(line)
            if d["pmid"] in pool:
                out[d["pmid"]] = d["decision"]  # pass-through and failed records carry include / unsure
    return out


runs = [load(r) for r in run_ids]
pmids = set(runs[0])
assert all(set(r) == pmids for r in runs), "runs hold different records"

ok = True
print(f"{vote_id}: {len(run_ids)} runs, {len(pmids)} records in {pool_name}, {len(gold & pmids)} gold")
for run_id, r, reported in zip(run_ids, runs, vote["consistency"]["perRun"]):
    tp = sum(1 for p in gold if r[p] != "exclude")
    recall = tp / len(gold) if gold else None
    match = (recall is None and reported["recall"] is None) or (recall is not None and abs(recall - reported["recall"]) < 1e-12)
    ok &= match
    print(f"  {run_id}: hand recall {tp}/{len(gold)} = {recall if recall is None else round(recall, 4)}; sarc score {reported['recall'] if reported['recall'] is None else round(reported['recall'], 4)} -> {'match' if match else 'MISMATCH'}")

same = sum(1 for p in pmids if len({r[p] for r in runs}) == 1)
same_side = sum(1 for p in pmids if len({r[p] != "exclude" for r in runs}) == 1)
c = vote["consistency"]
for label, hand, reported in [
    ("same decision in every run", same / len(pmids), c["sameDecisionAllRuns"]),
    ("same side in every run", same_side / len(pmids), c["sameScreeningAllRuns"]),
]:
    match = abs(hand - reported) < 1e-12
    ok &= match
    print(f"  {label}: hand {round(hand * len(pmids))}/{len(pmids)} = {hand:.4f}; sarc score {reported:.4f} -> {'match' if match else 'MISMATCH'}")

flips = sorted((p for p in pmids if len({r[p] != "exclude" for r in runs}) == 2), key=int)
match = flips == c["flips"]["pmids"]
ok &= match
print(f"  records that flip: hand {len(flips)}; sarc score {c['flips']['count']} -> {'match' if match else 'MISMATCH'}")

vote_in = {p for p in pmids if 2 * sum(r[p] != "exclude" for r in runs) >= len(runs)}
vote_recall = len(gold & vote_in) / len(gold) if gold else None
reported = vote["vote"]["all"]["recall"]["value"]
match = (vote_recall is None and reported is None) or (vote_recall is not None and abs(vote_recall - reported) < 1e-12)
ok &= match
print(f"  majority-vote recall: hand {vote_recall}; sarc score {reported} -> {'match' if match else 'MISMATCH'}")
print("ALL MATCH" if ok else "MISMATCH FOUND")
sys.exit(0 if ok else 1)
