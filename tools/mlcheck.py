#!/usr/bin/env python3
"""Fast Malayalam attestation checker and synonym finder (uses a cache built from sources/malayalam).

  python3 -I mlcheck.py build <ml_dir> <cache_dir>      build the cache once
  python3 -I mlcheck.py check <cache_dir> WORD [WORD…]  attested? (exact, or every space-separated part attested)
  python3 -I mlcheck.py syn   <cache_dir> WORD [WORD…]  dictionary definitions and thesaurus synonyms of an attested word
"""
import json, os, pickle, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from malayalam import Malayalam, norm

def build(ml_dir, cache):
    M = Malayalam(ml_dir); syn = {}
    p = os.path.join(ml_dir, "ekkurup", "ekkurup.yml")
    for ln in open(p, encoding="utf-8"):
        if ln.lstrip().startswith("ml:"):
            for grp in re.findall(r"\[([^\[\]]+)\]", ln):
                ws = [norm(w) for w in grp.split(",") if re.search(r"[\u0D00-\u0D7F]", w)]
                for w in ws:
                    s = syn.setdefault(w, [])
                    if len(s) < 40: s.extend(x for x in ws if x != w and x not in s)
    os.makedirs(cache, exist_ok=True)
    pickle.dump({"words": M.words, "stv": M.stv, "datuk": M.datuk, "syn": syn}, open(os.path.join(cache, "ml.pkl"), "wb"))
    print("words", len(M.words), "synonym heads", len(syn))

def load(cache): return pickle.load(open(os.path.join(cache, "ml.pkl"), "rb"))

def attested(C, w):
    w = norm(w)
    return bool(w) and (w in C["words"] or all(p in C["words"] for p in w.split(" ")))

if __name__ == "__main__":
    cmd = sys.argv[1]
    if cmd == "build": build(sys.argv[2], sys.argv[3])
    else:
        C = load(sys.argv[2])
        for w in sys.argv[3:]:
            if cmd == "check": print(("OK   " if attested(C, w) else "NO   ") + w)
            else:
                n = norm(w)
                print(json.dumps({"word": w, "attested": attested(C, w), "stv": C["stv"].get(n, [])[:8], "datuk": C["datuk"].get(n, [])[:8], "synonyms": C["syn"].get(n, [])[:40]}, ensure_ascii=False))
