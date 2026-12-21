#!/usr/bin/env python3
"""Recompute every number in README.md's "Results" section from results/metrics/*.json, and check that
SUMMARY.md agrees. Prints the checks; exits 1 on any mismatch. Reads committed files only.

Usage: python3 scripts/check_readme.py
"""
import csv
import glob
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
readme = (ROOT / "README.md").read_text()
results = " ".join(re.search(r"^## Results.*?(?=^## )", readme, re.S | re.M).group(0).split())
summary = (ROOT / "results/metrics/SUMMARY.md").read_text()
versions = {(v["review"], v["sha256"]): v["version"] for v in json.loads((ROOT / "criteria/versions.json").read_text())}
files = [json.loads(Path(p).read_text()) for p in sorted(glob.glob(str(ROOT / "results/metrics/*.json")))]
bad = 0


def check(name, text, where=results):
    global bad
    ok = text in where
    bad += not ok
    print(f"{'ok ' if ok else 'BAD'} {name}: {text}")


def pct(x):
    return f"{x * 100:.1f}%"


def full(review, model, version):
    """The full-pool result: the five-run set for Haiku and Sonnet, the single run for Opus."""
    for f in files:
        if f["kind"] == "vote" and (f["review"], f["pool"], f["mode"], f["model"]) == (review, review, "abstract", model):
            r = f["runs"][0]
        elif f["kind"] == "run" and model == "claude-opus-5-5" and f["run"]["review"] == review and f["run"]["sample"] is None and f["run"]["model"] == model:
            r = f["run"]
        else:
            continue
        if versions[(review, r["criteriaSha256"])] == version:
            return f
    raise SystemExit(f"No metrics for {review} {model} version {version}")


def row(review, model, version):
    f = full(review, model, version)
    short = model.replace("claude-", "")
    if f["kind"] == "vote":
        c, gold = f["consistency"], f["vote"]["all"]["gold"]
        assert c["runs"] == 5 and c["recall"]["min"] == c["recall"]["max"]
        vals = [f"{round(c['recall']['mean'] * gold)}/{gold}"] + [pct(c[k]["mean"]) for k in ("precisionLowerBound", "workSavedAtDecisions", "wss95Worst")]
        same, cost = pct(c["sameDecisionAllRuns"]), f["cost"]["meanUsdPer1000Records"]
        s = [l for l in summary.split("\n") if l.startswith(f"| {review} | v{version} | {short} | abstract | 5 |")]
        cons = [l for l in summary.split("\n") if l.startswith(f"| `{f['id']}`") and f"| 5 | {c['records']} | {same} |" in l]
        assert len(cons) == 1, f"{f['id']}: consistency not in SUMMARY.md"
    else:
        a = f["metrics"]["all"]
        vals = [f"{a['recall']['k']}/{a['recall']['n']}", pct(a["precisionLowerBound"]["value"]), pct(a["workSavedAtDecisions"]["value"]), pct(a["wss95"]["worst"]["wss"])]
        same, cost = "one run only", f["cost"]["usdPer1000Records"]
        s = [l for l in summary.split("\n") if l.startswith(f"| `{f['id']}` | {review} | v{version} | {short} |")]
    assert s, f"{review} {model} v{version}: no row in SUMMARY.md"
    for v in vals[1:] + [f"{cost:.3f}"]:
        assert v in s[0], f"{review} {model} v{version}: {v} not in SUMMARY.md"
    return vals, same, f"{cost:.2f}"


NAMES = {"claude-haiku-5-5": "Haiku 5.5", "claude-sonnet-5-5": "Sonnet 5.5", "claude-opus-5-5": "Opus 5.5"}
for review in ("jaha-2021", "erj-2022"):
    for model, name in NAMES.items():
        vals, same, cost = row(review, model, 1)
        runs = "one run" if model.endswith("opus-5-5") else "mean of 5"
        check(f"{review} v1", "| " + " | ".join([f"{name} ({runs})", *vals, same, cost]) + " |")

for review, label in (("jaha-2021", "JAHA"), ("erj-2022", "ERJ")):
    for model in ("claude-haiku-5-5", "claude-sonnet-5-5"):
        cells = []
        for version in (1, 2):
            vals, _, _ = row(review, model, version)
            cells.append((vals[0], vals[2], vals[3]))
        old, new = cells
        assert old[0] == new[0]
        check(f"{review} v1 to v2", f"| {label} | {NAMES[model]} | {new[0]} | {old[1]} to {new[1]} | {old[2]} to {new[2]} |")

humans = next(f for f in files if f["kind"] == "humans")["overlap"]
check("expert teams", f"{humans['either']} studies were included by at least one team and {humans['both']} by both (an overlap of {humans['jaccard']:.2f})")

hard = {}
for f in files:
    if f["kind"] == "run" and f["run"]["pool"] == "jaha-2021-hard-cases":
        for r in f["metrics"]["hardCases"]["records"]:
            hard.setdefault(r["pmid"], []).append(r["decision"] != "exclude")
kept = sorted(p for p, d in hard.items() if all(d))
missed = sorted(p for p, d in hard.items() if not any(d))
assert len(hard) == 3 and all(len(d) == 10 for d in hard.values())
check("hard cases", f"kept {len(kept)} of the {len(hard)} in all five runs and left out the third (PMID {missed[0]}) in all five")

rows = []
for p in glob.glob(str(ROOT / "results/error-analysis/*.csv")):
    if not Path(p).name.startswith("categories-"):
        rows += [r for r in csv.DictReader(l for l in open(p) if not l.startswith("#")) if r["category"]]
for kind, text in (("FP", "{n} wrongly kept records ({s} different studies)"), ("FN", "{n} missed records ({s} different studies)")):
    part = [r for r in rows if r["error_type"] == kind]
    check(kind, text.format(n=len(part), s=len({r["pmid"] for r in part})))
fp = [r for r in rows if r["error_type"] == "FP"]
for c in sorted({r["category"] for r in fp}):
    n = sum(r["category"] == c for r in fp)
    check("FP category", f"| {c[0].upper() + c[1:]} | {n} |")
none = sum(r["note"].startswith("no abstract; kept automatically by design") for r in fp)
check("no abstract", f"{none} of the {sum(r['category'] == 'abstract lacks detail' for r in fp)}")
total = next(l for l in summary.split("\n") if l.startswith("| **Total** | FP |"))
assert f"| {len(fp)} |" in total and f"| {none} |" in total

spend = {}
total_usd = 0
for p in glob.glob(str(ROOT / "results/runs/*.json")):
    m = json.loads(Path(p).read_text())
    total_usd += m["cost"]["actualUsd"]
    if m["records"]["selected"] in (787, 1421) and m["mode"] == "abstract" and versions[(m["review"], m["criteria"]["sha256"])] == 1:
        spend[m["model"]] = spend.get(m["model"], 0) + m["cost"]["actualUsd"]
repro = " ".join(re.search(r"^## Reproducing.*?(?=^## )", readme, re.S | re.M).group(0).split())
for model, usd in spend.items():
    check("version 1 cost", f"{NAMES[model]} US${usd:.2f}", repro)
check("total spend", f"US${total_usd:.2f}", repro)
print(f"{bad} mismatch(es)")
sys.exit(bad > 0)
