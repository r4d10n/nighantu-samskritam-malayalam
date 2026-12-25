#!/usr/bin/env python3
"""Build translation chunks for the three verse nighantus from the ashtadhyayi.com dataset.

Usage: python3 -I build_inputs.py <dataset_dir> <work_dir> [--verses-per-chunk 50]

A "group" is one synonym set as the dataset marks it (same artha + same synonym list). Each group
is translated once, in the chunk of the verse where it first appears. Apte (1890) glosses are
attached as grounding for the translator; they are not copied into the published data.
"""
import argparse, json, os, re

KOSHAS = [("amara", "amara.json", "അമരകോശം"), ("halayudha", "halayudha.json", "ഹലായുധകോശം (അഭിധാനരത്നമാല)"),
          ("vaijayanti", "yaadavakosha.json", "വൈജയന്തീകോശം")]

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("dataset"); ap.add_argument("work")
    ap.add_argument("--verses-per-chunk", type=int, default=70); ap.add_argument("--groups-per-chunk", type=int, default=150); a = ap.parse_args()
    K = os.path.join(a.dataset, "kosha")
    apte = json.load(open(os.path.join(K, "ap90.json"), encoding="utf-8"))["data"]
    aw, at = apte["words"], apte["text"]
    def gloss(w):
        for key in (w, w + "ः", w + "म्", w + "ं"):
            ids = aw.get(key)
            if ids:
                t = at.get(ids.split(",")[0])
                t = t[0] if isinstance(t, list) else t
                return re.sub(r"\s+", " ", t or "")[:240]
        return ""
    os.makedirs(os.path.join(a.work, "chunks"), exist_ok=True)
    index, stats = {}, {}
    for kid, fn, _ in KOSHAS:
        D = json.load(open(os.path.join(K, fn), encoding="utf-8"))["data"]
        seen, verses = {}, []
        for v in D:
            groups = []
            for w in v.get("words") or []:
                key = (w.get("artha", ""), tuple(w.get("synonyms") or [w["word"]]))
                if key not in seen:
                    g = {"gid": f"{kid}:{len(seen) + 1}", "artha": key[0], "words": [], "verses": []}
                    seen[key] = g; groups.append(g)
                g = seen[key]
                if v["num"] not in g["verses"]: g["verses"].append(v["num"])
                if not any(x["sa"] == w["word"] for x in g["words"]):
                    g["words"].append({"sa": w["word"], "linga": w.get("linga", ""), "apte": gloss(w["word"])})
            verses.append({"num": v["num"], "text": v["text"], "groups": groups})
        # Balance chunks by synonym groups (the unit of work), with a cap on verses.
        chunks, cur, ng = [], [], 0
        for v in verses:
            if cur and (ng + len(v["groups"]) > a.groups_per_chunk or len(cur) >= a.verses_per_chunk):
                chunks.append(cur); cur, ng = [], 0
            cur.append(v); ng += len(v["groups"])
        if cur: chunks.append(cur)
        for i, c in enumerate(chunks, 1):
            cid = f"{kid}-{i:03d}"
            json.dump({"kosha": kid, "verses": c}, open(os.path.join(a.work, "chunks", cid + ".json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
            index[cid] = {"verses": len(c), "groups": sum(len(v["groups"]) for v in c)}
        stats[kid] = {"verses": len(verses), "groups": len(seen), "words": sum(len(g["words"]) for g in seen.values())}
    json.dump(index, open(os.path.join(a.work, "chunks", "index.json"), "w"), indent=1)
    print(stats, "chunks:", len(index))

if __name__ == "__main__":
    main()
