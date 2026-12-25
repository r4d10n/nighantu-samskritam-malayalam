#!/usr/bin/env python3
"""Validate a fix unit: every equivalent must be attested.  Usage: validate_fix.py <work_dir> <fix-NNN>"""
import json, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mlcheck import load, attested
ML = re.compile(r"[\u0D00-\u0D7F]")

def main():
    work, u = sys.argv[1], sys.argv[2]; C = load(os.path.join(work, "mlcache"))
    src = json.load(open(os.path.join(work, "fixes", u + ".in.json"), encoding="utf-8"))
    try: out = json.load(open(os.path.join(work, "fixes", u + ".out.json"), encoding="utf-8"))
    except Exception as e: print("FAIL: output does not parse:", e); sys.exit(1)  # noqa: BLE001
    got = {o.get("gid"): o for o in out if isinstance(o, dict)}; P = []
    for s in src:
        o = got.get(s["gid"])
        if not o: P.append(f"{s['gid']}: missing"); continue
        eq = o.get("equivalents_ml"); desc = o.get("descriptions_ml", [])
        if not isinstance(eq, list) or not isinstance(desc, list): P.append(f"{s['gid']}: equivalents_ml and descriptions_ml must be lists"); continue
        for w in eq:
            if not isinstance(w, str) or not attested(C, w): P.append(f"{s['gid']}: '{w}' is not attested; replace it or move it to descriptions_ml")
        if len(eq) > 6: P.append(f"{s['gid']}: at most 6 equivalents")
        if not eq and o.get("status") != "no-attested-word": P.append(f"{s['gid']}: no equivalents; give at least one attested word, or set status 'no-attested-word' with a description")
        if not eq and not desc: P.append(f"{s['gid']}: needs a description when there is no equivalent")
        for d in desc:
            if not isinstance(d, str) or not ML.search(d): P.append(f"{s['gid']}: descriptions must be Malayalam strings")
        if o.get("status") not in ("fixed", "no-attested-word"): P.append(f"{s['gid']}: status must be 'fixed' or 'no-attested-word'")
    if P: print(f"FAIL: {len(P)} problem(s)"); [print(" -", p) for p in P[:80]]; sys.exit(1)
    print("PASS")

if __name__ == "__main__":
    main()
