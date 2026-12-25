#!/usr/bin/env python3
"""Malayalam lexical resources: loaders, spelling normalisation, tatsama lookup.

Resources (archives in sources/malayalam/, extracted to a directory passed as <ml_dir> with
sub-folders stv/ datuk/ enml/ ekkurup/ gundert/):
  stv      Shabdatharavali (Sreekanteswaram, 1917), Sayahna XML, CC BY-SA 4.0   Malayalam -> Malayalam
  datuk    Datuk corpus (Olam)                                                  Malayalam -> Malayalam
  gundert  Gundert, Malayalam-English (1872), from Wikisource                   Malayalam -> English
  enml     Olam English -> Malayalam
  ekkurup  E.K. Kurup English-Malayalam thesaurus/synsets, CC BY-SA 4.0

Script use prints coverage:  python3 -I malayalam.py <ml_dir>
"""
import glob, json, os, re, sys
import xml.etree.ElementTree as ET

_CHILLU = {"ണ്\u200d": "ൺ", "ന്\u200d": "ൻ", "ര്\u200d": "ർ", "ല്\u200d": "ൽ", "ള്\u200d": "ൾ", "ക്\u200d": "ൿ"}

def norm(s):
    """Normalise Malayalam spelling: atomic chillus, no joiners, samvruthokaram -> virama."""
    for a, b in _CHILLU.items(): s = s.replace(a, b)
    s = s.replace("\u200d", "").replace("\u200c", "").replace("ു്", "്")
    return re.sub(r"\s+", " ", s).strip()

def to_ml(s):
    """Devanagari -> Malayalam script (the two blocks share the ISCII layout)."""
    return "".join(chr(ord(c) + 0x400) if 0x0900 <= ord(c) <= 0x097F and ord(c) not in (0x0964, 0x0965) else c for c in s)

def tatsama_forms(stem_deva):
    """Likely Malayalam dictionary spellings of a Sanskrit stem (nominative-style endings)."""
    m = norm(to_ml(stem_deva)); out = [m]
    V = "ാിീുൂൃെേൈൊോൌ"
    if m.endswith("്"):                       # consonant stems: വാച് -> വാക്ക്, രാജന് -> രാജാവ് ...
        b = m[:-1]
        if b.endswith("ന"): out += [b[:-1] + "ാവ്", b[:-1] + "ൻ", b[:-1] + "ം", b[:-1], b[:-1] + "ി"]
        elif b.endswith("ത"): out += [b + "്ത്", b[:-1] + "ത്ത്", b[:-1] + "ൽ", b[:-1] + "ാൻ"]
        elif b.endswith("സ"): out += [b + "്സ്", b[:-1] + "സ്സ്", b[:-1] + "സ്"]
        out += [b]
    elif m[-1] not in V and m[-1] != "ം":     # a-stems
        out += [m + "ം", m + "ൻ", m + "ാ"]
    elif m.endswith("ാ"): out += [m[:-1]]
    elif m.endswith("ീ"): out += [m[:-1] + "ി"]
    elif m.endswith("ൂ"): out += [m[:-1] + "ു"]
    elif m.endswith("ൃ"): out += [m[:-1] + "ാവ്", m[:-1] + "ാ"]
    return list(dict.fromkeys(out))

class Malayalam:
    def __init__(self, d):
        self.stv, self.datuk, self.gundert = {}, {}, {}
        self.words = set()                                   # every attested Malayalam word/phrase
        for f in sorted(glob.glob(os.path.join(d, "stv", "*", "*.xml"))):
            for ar in ET.parse(f).getroot().iter("ar"):
                ks = [norm(k.text or "") for k in ar.findall("k")]
                defs = [norm("".join(x.itertext())) for x in ar.iter("deftext")]
                for k in ks:
                    for form in re.split(r"\s*,\s*", k):
                        if form: self.stv.setdefault(form, []).extend(defs)
        p = os.path.join(d, "datuk", "files", "datuk")
        if os.path.exists(p):
            for ln in open(p, encoding="utf-8").read().split("\n")[1:]:
                c = ln.split("\t")
                if len(c) == 3: self.datuk.setdefault(norm(re.sub(r"\d+$", "", c[0])), []).append(norm(c[2]))
        p = os.path.join(d, "gundert", "gundert_dictionary.json")
        if os.path.exists(p):
            for e in json.load(open(p, encoding="utf-8"))["entries"]:
                for hw in e.get("headwords") or [e.get("headword", "")]:
                    if hw: self.gundert.setdefault(norm(hw), []).append(e["text"])
        self.words |= set(self.stv) | set(self.datuk) | set(self.gundert)
        p = os.path.join(d, "enml", "files", "enml")
        if os.path.exists(p):
            for ln in open(p, encoding="utf-8").read().split("\n")[1:]:
                c = ln.split("\t")
                if len(c) == 3: self.words.add(norm(c[2]))
        p = os.path.join(d, "ekkurup", "ekkurup.yml")
        if os.path.exists(p):
            for ln in open(p, encoding="utf-8"):
                if ln.lstrip().startswith("ml:"):
                    for w in re.findall(r"[\u0D00-\u0D7F][\u0D00-\u0D7F \u200c\u200d-]*", ln): self.words.add(norm(w))
    def attested(self, w):
        w = norm(w)
        return w in self.words or all(p in self.words for p in w.split(" ")) if w else False
    def tatsama(self, stem_deva):
        """Entries for a Sanskrit stem's Malayalam form: {form, stv[], datuk[], gundert[]} or None."""
        for f in tatsama_forms(stem_deva):
            if f in self.stv or f in self.datuk or f in self.gundert:
                return {"form": f, "stv": self.stv.get(f, [])[:12], "datuk": self.datuk.get(f, [])[:12], "gundert": [t[:600] for t in self.gundert.get(f, [])[:3]]}
        return None

if __name__ == "__main__":
    M = Malayalam(sys.argv[1])
    print({"stv": len(M.stv), "datuk": len(M.datuk), "gundert": len(M.gundert), "attested_words": len(M.words)})
    for w in ("अंश", "राजन्", "वाच्", "समुद्र", "नदी", "पितृ", "मनस्"): print(w, json.dumps(M.tatsama(w), ensure_ascii=False)[:200])
