#!/usr/bin/env python3
"""Validate one chunk of Malayalam output against its source chunk.

Usage: python3 -I validate_chunk.py <source_chunk.json> <output_chunk.json>   (exit 0 = PASS)
"""
import json, re, sys

ML = re.compile(r"[\u0D00-\u0D7F]")
DEVA = re.compile(r"[\u0900-\u097F]")
POS = {"noun", "adjective", "verb", "indeclinable", "pronoun", "numeral", "proper-noun"}

def check(src_path, out_path):
    src = json.load(open(src_path, encoding="utf-8"))
    try:
        out = json.load(open(out_path, encoding="utf-8"))
    except Exception as e:  # noqa: BLE001
        return [f"output does not parse: {e}"]
    P = []
    if not isinstance(out, dict) or "verses" not in out or "groups" not in out:
        return ["output must be an object with 'verses' and 'groups'"]
    want_v = [v["num"] for v in src["verses"]]
    got_v = {v.get("num"): v for v in out["verses"] if isinstance(v, dict)}
    for n in want_v:
        v = got_v.get(n)
        if not v: P.append(f"verse {n}: missing"); continue
        if not ML.search(str(v.get("ml", ""))): P.append(f"verse {n}: ml missing or not Malayalam")
        if DEVA.search(str(v.get("ml", ""))): P.append(f"verse {n}: ml contains Devanagari (use Malayalam script)")
    if set(got_v) - set(want_v): P.append(f"unknown verses: {sorted(set(got_v) - set(want_v))[:5]}")
    want_g = {g["gid"]: g for v in src["verses"] for g in v["groups"]}
    got_g = {g.get("gid"): g for g in out["groups"] if isinstance(g, dict)}
    for gid, g in want_g.items():
        o = got_g.get(gid)
        if not o: P.append(f"group {gid}: missing"); continue
        if not ML.search(str(o.get("meaning_ml", ""))): P.append(f"group {gid}: meaning_ml missing or not Malayalam")
        eq = o.get("equivalents_ml")
        if not isinstance(eq, list) or not eq or not all(isinstance(x, str) and ML.search(x) for x in eq):
            P.append(f"group {gid}: equivalents_ml must be a non-empty list of Malayalam words")
        elif any(len(x) > 60 for x in eq): P.append(f"group {gid}: equivalents_ml entries must be words or short phrases, not sentences")
        if o.get("pos") not in POS: P.append(f"group {gid}: pos must be one of {sorted(POS)}")
        if not isinstance(o.get("domain"), str) or not o.get("domain"): P.append(f"group {gid}: domain missing")
        for k in ("meaning_ml", "note_ml"):
            if DEVA.search(str(o.get(k, ""))): P.append(f"group {gid}: {k} contains Devanagari (use Malayalam script)")
        ws = o.get("words")
        if not isinstance(ws, list) or [w.get("sa") for w in ws if isinstance(w, dict)] != [w["sa"] for w in g["words"]]:
            P.append(f"group {gid}: words must list exactly the source words, in order, as {{sa, gloss_ml}}")
        else:
            for w in ws:
                if not ML.search(str(w.get("gloss_ml", ""))): P.append(f"group {gid}: word {w['sa']} lacks gloss_ml")
                elif DEVA.search(w["gloss_ml"]): P.append(f"group {gid}: word {w['sa']} gloss_ml contains Devanagari")
    if set(got_g) - set(want_g): P.append(f"unknown groups: {sorted(map(str, set(got_g) - set(want_g)))[:5]}")
    return P

if __name__ == "__main__":
    P = check(sys.argv[1], sys.argv[2])
    if P:
        print(f"FAIL: {len(P)} problem(s)"); [print(" -", p) for p in P[:60]]; sys.exit(1)
    print("PASS")
