#!/usr/bin/env python3
"""Collect synonym groups whose Malayalam equivalents are not all attested, as units for a fix pass.

Usage: python3 -I build_fixes.py <work_dir> [--per-unit 200]     (needs work/mlcache from mlcheck.py build)
"""
import glob, json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mlcheck import load, attested
from malayalam import tatsama_forms

def main():
    work = sys.argv[1]; per = int(sys.argv[sys.argv.index("--per-unit") + 1]) if "--per-unit" in sys.argv else 200
    C = load(os.path.join(work, "mlcache")); items = []
    for cp in sorted(glob.glob(os.path.join(work, "chunks", "*-[0-9]*.json"))):
        cid = os.path.basename(cp)[:-5]; op = os.path.join(work, "outputs", cid + ".json")
        if not os.path.exists(op): continue
        src = {g["gid"]: g for v in json.load(open(cp, encoding="utf-8"))["verses"] for g in v["groups"]}
        for g in json.load(open(op, encoding="utf-8"))["groups"]:
            bad = [w for w in g["equivalents_ml"] if not attested(C, w)]
            if not bad: continue
            defs = {}
            for w in src[g["gid"]]["words"][:3]:
                for f in tatsama_forms(w["sa"]):
                    d = (C["stv"].get(f, []) + C["datuk"].get(f, []))[:6]
                    if d: defs[f] = d; break
            items.append({"gid": g["gid"], "sanskrit": [w["sa"] for w in src[g["gid"]]["words"]][:8], "artha": src[g["gid"]]["artha"],
                          "meaning_ml": g["meaning_ml"], "equivalents_ml": g["equivalents_ml"], "unattested": bad, "malayalam_dictionary": defs})
    os.makedirs(os.path.join(work, "fixes"), exist_ok=True)
    n = 0
    for i in range(0, len(items), per):
        n += 1; json.dump(items[i:i + per], open(os.path.join(work, "fixes", f"fix-{n:03d}.in.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print("groups needing a fix:", len(items), "units:", n)

if __name__ == "__main__":
    main()
