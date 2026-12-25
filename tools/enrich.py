#!/usr/bin/env python3
"""Enrich the assembled data with the Malayalam dictionaries (run after assemble.py).

Usage: python3 -I enrich.py <ml_dir>

For every headword in data/entries.json:
  malayalam     the word's own entries in Shabdatharavali, Datuk and Gundert (tatsama lookup)
  senses[].unattested_ml   AI-proposed equivalents not found in any Malayalam dictionary
Writes data/attestation.json (statistics and the list of unattested equivalents for review).
"""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from malayalam import Malayalam

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

def main():
    M = Malayalam(sys.argv[1]); p = os.path.join(ROOT, "data", "entries.json")
    E = json.load(open(p, encoding="utf-8"))
    n_tat = tot = att = 0; un = {}
    for hw, e in E.items():
        t = M.tatsama(hw)
        if t: e["malayalam"] = t; n_tat += 1
        for s in e["senses"]:
            bad = [w for w in s["equivalents_ml"] if not M.attested(w)]
            tot += len(s["equivalents_ml"]); att += len(s["equivalents_ml"]) - len(bad)
            if bad: s["unattested_ml"] = bad
            for w in bad: un.setdefault(w, []).append(hw)
    json.dump(E, open(p, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    stats = {"headwords": len(E), "headwords_found_in_malayalam_dictionaries": n_tat, "equivalents_checked": tot, "equivalents_attested": att,
             "attested_pct": round(100 * att / max(tot, 1), 1), "distinct_unattested": len(un)}
    json.dump({"stats": stats, "unattested": dict(sorted(un.items()))}, open(os.path.join(ROOT, "data", "attestation.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(stats)

if __name__ == "__main__":
    main()
