#!/usr/bin/env python3
"""Look a word up in the Sanskrit-Malayalam nighantu from the command line. Standard library only.

  python3 tools/lookup.py समुद्र                 headword in Devanagari
  python3 tools/lookup.py സമുദ്രം                 ... in Malayalam script
  python3 tools/lookup.py samudra                 ... in IAST or plain Latin letters
  python3 tools/lookup.py --reverse കടൽ          Malayalam word -> Sanskrit headwords
  python3 tools/lookup.py --json अंश             machine-readable output (add --sources for Apte/MW/SKD/VCP text)

Exit status: 0 found, 1 not found, 2 usage error.
"""
import argparse, json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from nighantu_common import (KOSHA_ML, clean, fold, iter_dictionary, load_groups, load_nighantu, ml_key, norm, read_json, resolve, script_of, stem_key,
                             to_deva, to_iast, to_ml)


def lookup(q, sources=False):
    nigh = load_nighantu()
    dict_heads = (read_json("dictionary", "index.json", default={"headwords": {}}))["headwords"]
    heads = list(dict.fromkeys([*nigh, *map(clean, dict_heads)]))
    forms = {h: e["malayalam"]["form"] for h, e in nigh.items() if (e["malayalam"] or {}).get("form")}
    hits = resolve(q, heads, forms)
    if not hits:
        if script_of(q) == "latin": k = fold(q); near = [h for h in heads if k and fold(to_iast(h)).startswith(k)]
        else: k = stem_key(to_deva(q)); near = [h for h in heads if k and norm(h).startswith(k)]
        return [], sorted(near, key=len)[:10]
    letters = {h[0] for h in hits if h in dict_heads}; full = {h: [] for h in hits}
    if letters:
        for e in iter_dictionary(letters):
            h = clean(e["headword"])
            if h in full: full[h].append(e if sources else {k: v for k, v in e.items() if k != "sources"})
    groups = load_groups(); out = []
    for h in hits:
        n = nigh.get(h, {"malayalam": None, "senses": []})
        senses = [{**s, "descriptions_ml": (groups.get(s.get("gid")) or {}).get("descriptions_ml") or []} for s in n["senses"]]
        ml = n["malayalam"] or next((e["malayalam"] for e in full[h] if e.get("malayalam")), None)
        out.append({"headword": h, "ml": to_ml(h), "iast": to_iast(h), "dictionary": full[h], "nighantu": senses, "malayalam": ml or None})
    return out, []


def reverse(q):
    w = ml_key(q); out = []
    for k, hs in (read_json("reverse-ml.json", default={})).items():
        if ml_key(k) == w: out += map(clean, hs)
    for e in iter_dictionary():
        if any(ml_key(x) == w for s in e.get("senses") or [] for x in s.get("equivalents_ml") or []): out.append(clean(e["headword"]))
    return list(dict.fromkeys(out))


def show(e):
    L = [f"{e['headword']}  {e['ml']}  {e['iast']}"]
    for d in e["dictionary"]:
        L.append("\n[നിഘണ്ടു] " + " · ".join(x for x in (", ".join(d.get("forms") or []), d.get("pos"), d.get("linga")) if x))
        if d.get("etymology_ml"): L.append("  നിരുക്തി: " + d["etymology_ml"])
        for i, s in enumerate(d.get("senses") or [], 1):
            L.append(f"  {i}. {', '.join(s.get('equivalents_ml') or [])}".rstrip()); L.append("     " + s.get("meaning_ml", ""))
            L += ["     • " + x for x in s.get("descriptions_ml") or []]
            L += [f"     “{c.get('sa', '')}” — {c.get('ml', '')}" + (f" ({c['ref']})" if c.get("ref") else "") for c in s.get("citations") or []]
        L += [f"  – {p.get('sa', '')}: {p.get('meaning_ml', '')}" for p in d.get("phrases") or []]
        if d.get("note_ml"): L.append("  കുറിപ്പ്: " + d["note_ml"])
    for s in e["nighantu"]:
        L.append(f"\n[{KOSHA_ML.get(s['kosha'], s['kosha'])} {s['ref']}] {s.get('meaning_ml', '')}")
        if s.get("equivalents_ml"): L.append("  " + ", ".join(s["equivalents_ml"]))
        L += ["  • " + x for x in s.get("descriptions_ml") or []]
        if s.get("gloss_ml"): L.append("  " + s["gloss_ml"])
        if s.get("synonyms"): L.append("  പര്യായങ്ങൾ: " + ", ".join(s["synonyms"]))
    m = e["malayalam"] or {}
    for k, label in (("stv", "ശബ്ദതാരാവലി"), ("datuk", "ദതുക്"), ("gundert", "ഗുണ്ടർട്ട്")):
        if m.get(k): L.append(f"\n[{label}] {m.get('form', '')}: " + "; ".join(m[k]))
    for d in e["dictionary"]:
        L += [f"\n[{k}] {v}" for k, v in (d.get("sources") or {}).items() if v]
    return "\n".join(L)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("word", nargs="+", help="word in Devanagari, Malayalam script or Latin letters")
    ap.add_argument("-r", "--reverse", action="store_true", help="Malayalam word -> Sanskrit headwords")
    ap.add_argument("-j", "--json", action="store_true", help="print JSON")
    ap.add_argument("-s", "--sources", action="store_true", help="include the source lexicon text")
    a = ap.parse_args(); q = " ".join(a.word)
    if a.reverse:
        hw = reverse(q)
        if a.json: print(json.dumps({"query": q, "total": len(hw), "results": [{"headword": h, "ml": to_ml(h), "iast": to_iast(h)} for h in hw]}, ensure_ascii=False, indent=1))
        elif hw: print("\n".join(f"{h}\t{to_ml(h)}\t{to_iast(h)}" for h in hw))
        else: print(f"“{q}”: no Sanskrit headword found", file=sys.stderr)
        return 0 if hw else 1
    entries, near = lookup(q, a.sources)
    if a.json: print(json.dumps({"query": q, "count": len(entries), "entries": entries, **({"suggestions": near} if near else {})}, ensure_ascii=False, indent=1))
    elif entries: print(("\n\n" + "─" * 60 + "\n").join(map(show, entries)))
    else: print(f"“{q}”: no entry" + (". Similar: " + ", ".join(near) if near else "") + ". For a Malayalam word, try --reverse.", file=sys.stderr)
    return 0 if entries else 1


if __name__ == "__main__":
    try: sys.exit(main())
    except BrokenPipeError: os.dup2(os.open(os.devnull, os.O_WRONLY), 1); sys.exit(0)
