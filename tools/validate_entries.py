#!/usr/bin/env python3
"""Validate a phase-2 chunk of dictionary entries.

Usage: validate_entries.py <source.json> <output.json> [<ml_cache_dir>]
With a cache dir, every equivalents_ml item must be attested in the Malayalam dictionaries;
unattested but useful phrases belong in the sense's descriptions_ml list.
"""
import json, re, sys
ML = re.compile(r"[\u0D00-\u0D7F]"); DEVA = re.compile(r"[\u0900-\u097F]")
POS = {"noun", "adjective", "verb", "indeclinable", "pronoun", "numeral", "proper-noun", "prefix", "suffix", "particle"}

def check(sp, op, C=None):
    src = json.load(open(sp, encoding="utf-8"))
    try: out = json.load(open(op, encoding="utf-8"))
    except Exception as e: return [f"output does not parse: {e}"]  # noqa: BLE001
    if not isinstance(out, list): return ["output must be a JSON array"]
    P = []; got = {str(o.get("id")): o for o in out if isinstance(o, dict)}
    if [str(o.get("id")) for o in out if isinstance(o, dict)] != [u["id"] for u in src]: P.append("ids must match the source units, in order")
    for u in src:
        o = got.get(u["id"]); tag = f"{u['id']} {u['headword']}"
        if not o: P.append(f"{tag}: missing"); continue
        if o.get("pos") not in POS: P.append(f"{tag}: pos must be one of {sorted(POS)}")
        senses = o.get("senses")
        if not isinstance(senses, list) or not senses: P.append(f"{tag}: senses missing"); continue
        want = len(set(re.findall(r"--(\d+)\b", u["apte"]))) + 1
        if len(senses) < max(1, int(want * 0.8)): P.append(f"{tag}: {len(senses)} senses but Apte numbers about {want}; cover every numbered sense")
        for n, s in enumerate(senses, 1):
            if not ML.search(str(s.get("meaning_ml", ""))): P.append(f"{tag} sense {n}: meaning_ml missing")
            if DEVA.search(str(s.get("meaning_ml", ""))): P.append(f"{tag} sense {n}: meaning_ml contains Devanagari")
            eq = s.get("equivalents_ml")
            desc = s.get("descriptions_ml") or []
            if not isinstance(eq, list) or not all(isinstance(x, str) and ML.search(x) and len(x) <= 60 for x in eq) or (not eq and not desc):
                P.append(f"{tag} sense {n}: equivalents_ml must be a non-empty list of Malayalam words/short phrases")
            elif C:
                for x in eq:
                    if not attested(C, x): P.append(f"{tag} sense {n}: '{x}' is not attested; replace it with an attested word or move it to descriptions_ml")
            for c in s.get("citations") or []:
                if not isinstance(c, dict) or not c.get("sa") or c["sa"] not in u["apte"]: P.append(f"{tag} sense {n}: citation is not an exact substring of the Apte entry: {str(c)[:60]}")
                elif not ML.search(str(c.get("ml", ""))): P.append(f"{tag} sense {n}: citation lacks Malayalam translation")
        for ph in o.get("phrases") or []:
            if not isinstance(ph, dict) or not ph.get("sa") or not ML.search(str(ph.get("meaning_ml", ""))): P.append(f"{tag}: phrase needs sa and meaning_ml")
        for k in ("etymology_ml", "note_ml"):
            if not isinstance(o.get(k, ""), str): P.append(f"{tag}: {k} must be a string")
            elif DEVA.search(o.get(k, "")): P.append(f"{tag}: {k} contains Devanagari")
    return P

if __name__ == "__main__":
    C = None
    if len(sys.argv) > 3:
        import os
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
        from mlcheck import load, attested
        C = load(sys.argv[3])
    P = check(sys.argv[1], sys.argv[2], C)
    if P: print(f"FAIL: {len(P)} problem(s)"); [print(" -", p) for p in P[:60]]; sys.exit(1)
    print("PASS")
