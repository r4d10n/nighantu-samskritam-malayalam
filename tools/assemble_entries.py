#!/usr/bin/env python3
"""Assemble reviewed phase-2 dictionary entries.

Usage: python3 -I assemble_entries.py <work_dir> <dataset_dir> [<ml_cache_dir>]

Writes data/dictionary/<letter>.json (entries grouped by first letter of the headword, each with
the Malayalam senses, citations, phrases, the source texts it was compiled from and, when the
cache is given, which Malayalam equivalents are attested) and data/dictionary/index.json.
"""
import json, os, subprocess, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

def main():
    work = os.path.join(sys.argv[1], "p2"); C = None
    if len(sys.argv) > 3:
        from mlcheck import load, attested
        C = load(sys.argv[3])
    index = json.load(open(os.path.join(work, "chunks", "index.json")))
    by_letter, n_chunks, n_fix, n_sense, n_cit, n_phr, eq_tot, eq_att = {}, 0, 0, 0, 0, 0, 0, 0
    for cid in sorted(index):
        sp, op, rp = (os.path.join(work, d, cid + e) for d, e in (("chunks", ".json"), ("outputs", ".json"), ("outputs", ".review.json")))
        if not (os.path.exists(op) and os.path.exists(rp)): continue
        if subprocess.run([sys.executable, "-I", os.path.join(ROOT, "tools", "validate_entries.py"), sp, op], capture_output=True).returncode: continue
        n_chunks += 1; n_fix += len(json.load(open(rp, encoding="utf-8")))
        src = {u["id"]: u for u in json.load(open(sp, encoding="utf-8"))}
        for o in json.load(open(op, encoding="utf-8")):
            u = src[str(o["id"])]
            for s in o["senses"]:
                n_sense += 1; n_cit += len(s.get("citations") or [])
                if C:
                    bad = [w for w in s["equivalents_ml"] if not attested(C, w)]
                    eq_tot += len(s["equivalents_ml"]); eq_att += len(s["equivalents_ml"]) - len(bad)
                    if bad: s["unattested_ml"] = bad
            n_phr += len(o.get("phrases") or [])
            e = {"id": f"apte:{o['id']}", "headword": u["headword"], "forms": u["forms"], "pos": o.get("pos"), "linga": o.get("linga", ""),
                 "etymology_ml": o.get("etymology_ml", ""), "senses": o["senses"], "phrases": o.get("phrases") or [], "note_ml": o.get("note_ml", ""),
                 "nighantu": u.get("nighantu") or [], "malayalam": u.get("malayalam") or {}, "review": "reviewed",
                 "sources": {"apte": u["apte"], "mw": u.get("mw", ""), "skd": u.get("skd", ""), "vcp": u.get("vcp", "")}}
            by_letter.setdefault((u["headword"] or "?")[0], []).append(e)
    out = os.path.join(ROOT, "data", "dictionary"); os.makedirs(out, exist_ok=True)
    idx = {}
    for L, es in sorted(by_letter.items()):
        json.dump(es, open(os.path.join(out, f"{L}.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
        for e in es: idx.setdefault(e["headword"], []).append(e["id"])
    stats = {"chunks_done": n_chunks, "chunks": len(index), "entries": sum(map(len, by_letter.values())), "senses": n_sense, "citations": n_cit,
             "phrases": n_phr, "review_fixes": n_fix, "equivalents": eq_tot, "equivalents_attested": eq_att}
    json.dump({"stats": stats, "headwords": idx}, open(os.path.join(out, "index.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(stats)

if __name__ == "__main__":
    main()
