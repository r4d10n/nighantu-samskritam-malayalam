#!/usr/bin/env python3
"""Merge reviewed chunk outputs into the published dictionary data.

Usage: python3 -I assemble.py <work_dir> [--allow-unreviewed]

Only chunks that pass the validator and have a review log are included. Writes:
  data/nighantu/<kosha>.json   verses (Sanskrit + Malayalam) and synonym groups in kosha order
  data/entries.json            headword index: every word with all its senses across the kosas
  data/reverse-ml.json         Malayalam equivalent -> Sanskrit headwords
  data/stats.json              coverage and review statistics
Apte grounding glosses are deliberately left out (see docs/PLAN.md, licensing).
"""
import glob, json, os, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NAMES = {"amara": "അമരകോശം", "halayudha": "ഹലായുധകോശം", "vaijayanti": "വൈജയന്തീകോശം"}

def to_ml(s):
    out = []
    for c in s:
        n = ord(c)
        out.append(chr(n + 0x400) if 0x0900 <= n <= 0x097F and n not in (0x0964, 0x0965) else c)
    return "".join(out)

def main():
    work = sys.argv[1]; allow = "--allow-unreviewed" in sys.argv
    index = json.load(open(os.path.join(work, "chunks", "index.json")))
    stats = {k: {"chunks": 0, "chunks_done": 0, "verses": 0, "groups": 0, "words": 0, "review_fixes": 0} for k in NAMES}
    koshas = {k: {"name": NAMES[k], "verses": [], "groups": []} for k in NAMES}
    entries, reverse = {}, {}
    # Attestation fixes (tools/build_fixes.py + fix pass): gid -> replacement equivalents, checked against the Malayalam dictionaries.
    att_fix = {}
    for fp in glob.glob(os.path.join(work, "fixes", "*.out.json")):
        u = os.path.basename(fp)[:-9]
        if subprocess.run([sys.executable, "-I", os.path.join(ROOT, "tools", "validate_fix.py"), work, u], capture_output=True).returncode: continue
        for f in json.load(open(fp, encoding="utf-8")): att_fix[f["gid"]] = f
    stats_fix = {"groups_fixed": 0, "meanings_corrected": 0, "no_attested_word": 0}
    for cid in sorted(index):
        k = cid.rsplit("-", 1)[0]; stats[k]["chunks"] += 1
        src_p = os.path.join(work, "chunks", cid + ".json"); out_p = os.path.join(work, "outputs", cid + ".json")
        rev_p = os.path.join(work, "outputs", cid + ".review.json")
        if not os.path.exists(out_p) or (not allow and not os.path.exists(rev_p)): continue
        if subprocess.run([sys.executable, "-I", os.path.join(ROOT, "tools", "validate_chunk.py"), src_p, out_p], capture_output=True).returncode: continue
        src = json.load(open(src_p, encoding="utf-8")); out = json.load(open(out_p, encoding="utf-8"))
        fixes = json.load(open(rev_p, encoding="utf-8")) if os.path.exists(rev_p) else []
        stats[k]["chunks_done"] += 1; stats[k]["review_fixes"] += len(fixes)
        vml = {v["num"]: v["ml"] for v in out["verses"]}; gml = {g["gid"]: g for g in out["groups"]}
        stage = "reviewed" if os.path.exists(rev_p) else "machine"
        for v in src["verses"]:
            koshas[k]["verses"].append({"num": v["num"], "text": v["text"], "ml": vml[v["num"]], "groups": [g["gid"] for g in v["groups"]]})
            stats[k]["verses"] += 1
            for g in v["groups"]:
                o = dict(gml[g["gid"]]); fx = att_fix.get(g["gid"])
                if fx:
                    stats_fix["groups_fixed"] += 1
                    o["equivalents_ml"] = fx["equivalents_ml"]; o["descriptions_ml"] = fx.get("descriptions_ml", [])
                    if fx.get("meaning_ml"): o["meaning_ml"] = fx["meaning_ml"]; stats_fix["meanings_corrected"] += 1
                    if fx.get("status") == "no-attested-word": stats_fix["no_attested_word"] += 1
                glosses = {w["sa"]: w["gloss_ml"] for w in o["words"]}
                rec = {"gid": g["gid"], "artha": g["artha"], "meaning_ml": o["meaning_ml"], "equivalents_ml": o["equivalents_ml"],
                       "descriptions_ml": o.get("descriptions_ml", []),
                       "pos": o["pos"], "domain": o["domain"], "note_ml": o.get("note_ml", ""), "verses": g["verses"], "review": stage,
                       "attestation": ("dictionary-checked" if fx else "as-translated"),
                       "words": [{"sa": w["sa"], "ml": to_ml(w["sa"]), "linga": w["linga"], "gloss_ml": glosses[w["sa"]]} for w in g["words"]]}
                koshas[k]["groups"].append(rec); stats[k]["groups"] += 1; stats[k]["words"] += len(rec["words"])
                for w in rec["words"]:
                    e = entries.setdefault(w["sa"], {"headword": w["sa"], "ml": w["ml"], "senses": []})
                    e["senses"].append({"kosha": k, "gid": g["gid"], "ref": g["verses"][0], "linga": w["linga"], "pos": o["pos"], "domain": o["domain"],
                                        "meaning_ml": o["meaning_ml"], "gloss_ml": w["gloss_ml"], "equivalents_ml": o["equivalents_ml"],
                                        "synonyms": [x["sa"] for x in g["words"] if x["sa"] != w["sa"]], "review": stage})
                    for m in o["equivalents_ml"]:
                        r = reverse.setdefault(m, [])
                        if w["sa"] not in r: r.append(w["sa"])
    os.makedirs(os.path.join(ROOT, "data", "nighantu"), exist_ok=True)
    dump = lambda p, o: json.dump(o, open(os.path.join(ROOT, "data", p), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    for k, d in koshas.items():
        if d["verses"]: dump(f"nighantu/{k}.json", d)
    dump("entries.json", dict(sorted(entries.items())))
    dump("reverse-ml.json", dict(sorted(reverse.items())))
    stats["total"] = {"headwords": len(entries), "malayalam_equivalents": len(reverse),
                      **{f: sum(stats[k][f] for k in NAMES) for f in ("chunks", "chunks_done", "verses", "groups", "words", "review_fixes")}}
    stats["attestation_fixes"] = stats_fix
    dump("stats.json", stats)
    print(json.dumps(stats["total"]))

if __name__ == "__main__":
    main()
