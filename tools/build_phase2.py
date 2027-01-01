#!/usr/bin/env python3
"""Phase 2 chunks: full dictionary entries, one unit per Apte (1890) entry.

Usage: python3 -I build_phase2.py <dataset_dir> <work_dir> [--scope kosha|all] [--weight 28000]

--scope kosha (default) takes only Apte entries whose headword occurs in the three verse
nighantus (the core vocabulary); --scope all takes every Apte entry not already built.
Each unit carries the full Apte entry plus Monier-Williams, Shabdakalpadruma, Vachaspatyam and
Apte-Hindi excerpts as grounding, and the nighantu synonym groups the word belongs to.
"""
import argparse, json, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lexicon import Lexicon

def clip(texts, n):
    s = re.sub(r"\s+", " ", " ‖ ".join(texts)).strip()
    return s if len(s) <= n else s[:n] + " …[truncated]"

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("dataset"); ap.add_argument("work")
    ap.add_argument("--scope", default="kosha"); ap.add_argument("--weight", type=int, default=28000)
    ap.add_argument("--ml-cache", help="work/mlcache: attach the Malayalam dictionaries' own definitions"); a = ap.parse_args()
    C = None
    if a.ml_cache:
        from mlcheck import load
        from malayalam import tatsama_forms
        C = load(a.ml_cache)
    apte = Lexicon(a.dataset, "ap90"); others = {c: Lexicon(a.dataset, c) for c in ("mw", "skd", "vcp", "aptehindi")}
    # nighantu senses per stem
    kos = {}
    for kid, fn in (("amara", "amara.json"), ("halayudha", "halayudha.json"), ("vaijayanti", "yaadavakosha.json")):
        for v in json.load(open(os.path.join(a.dataset, "kosha", fn), encoding="utf-8"))["data"]:
            for w in v.get("words") or []:
                L = kos.setdefault(w["word"], [])
                if len(L) < 8 and not any(x["artha"] == w.get("artha") and x["kosha"] == kid for x in L):
                    L.append({"kosha": kid, "ref": v["num"], "artha": w.get("artha", ""), "linga": w.get("linga", ""), "synonyms": (w.get("synonyms") or [])[:12]})
    # Apte entry id -> headword spellings
    by_id = {}
    for word, ids in apte.words.items():
        for i in ids.split(","): by_id.setdefault(i, []).append(word)
    done = set()
    dp = os.path.join(a.work, "p2", "done.json")
    if os.path.exists(dp): done = set(json.load(open(dp)))
    units = []
    for i in sorted(apte.text, key=int):
        if i in done: continue
        forms = by_id.get(i, [])
        stems = [f for f in forms if f in kos]
        if a.scope == "kosha" and not stems: continue
        t = apte.text[i]; t = t[0] if isinstance(t, list) else t
        head = min(forms, key=len) if forms else ""
        u = {"id": i, "headword": head, "forms": forms, "apte": t[:9000],
             "mw": clip(others["mw"].lookup(head), 1500), "skd": clip(others["skd"].lookup(head), 1500),
             "vcp": clip(others["vcp"].lookup(head), 1200), "apte_hindi": clip(others["aptehindi"].lookup(head), 500),
             "nighantu": [s for f in stems for s in kos[f]][:8]}
        if C:
            u["malayalam"] = {}
            for f in tatsama_forms(head):
                d = {"form": f, "stv": C["stv"].get(f, [])[:12], "datuk": C["datuk"].get(f, [])[:12]}
                if d["stv"] or d["datuk"]: u["malayalam"] = d; break
        units.append(u)
    os.makedirs(os.path.join(a.work, "p2", "chunks"), exist_ok=True)
    start = len([f for f in os.listdir(os.path.join(a.work, "p2", "chunks")) if f.startswith("e-")])
    chunks, cur, w = [], [], 0
    for u in units:
        uw = len(u["apte"]) * 3 + 600
        if cur and (w + uw > a.weight * 3 or len(cur) >= 45): chunks.append(cur); cur, w = [], 0
        cur.append(u); w += uw
    if cur: chunks.append(cur)
    index = {}
    ip = os.path.join(a.work, "p2", "chunks", "index.json")
    if os.path.exists(ip): index = json.load(open(ip))
    for n, c in enumerate(chunks, start + 1):
        cid = f"e-{n:04d}"; json.dump(c, open(os.path.join(a.work, "p2", "chunks", cid + ".json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
        index[cid] = [u["id"] for u in c]
    json.dump(index, open(ip, "w")); json.dump(sorted(done | {u["id"] for u in units}, key=int), open(dp, "w"))
    print("units", len(units), "new chunks", len(chunks), "total chunks", len(index))

if __name__ == "__main__":
    main()
