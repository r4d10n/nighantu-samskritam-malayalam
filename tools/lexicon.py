#!/usr/bin/env python3
"""Uniform access to the Cologne-format lexica in the ashtadhyayi.com dataset (kosha/*.json).

Each lexicon is {words: headword -> "id,id,...", text: id -> [text, page, hom]}; large ones are
split into <code>-0.json (words) and <code>-1.. (text). Usage as a script prints coverage stats:
  python3 -I lexicon.py <dataset_dir> [--write-stats data/lexicon-stats.json]
"""
import glob, json, os, re, sys

# code -> (title, language of the definitions)
LEXICA = {
    "ap90": ("Apte, Practical Sanskrit-English Dictionary (1890)", "en"), "mw": ("Monier-Williams, Sanskrit-English (1899)", "en"),
    "mw72": ("Monier-Williams (1872)", "en"), "wil": ("Wilson (1832)", "en"), "yat": ("Yates (1846)", "en"), "ben": ("Benfey (1866)", "en"),
    "md": ("Macdonell (1893)", "en"), "cae": ("Cappeller, Sanskrit-English (1891)", "en"), "lan": ("Lanman's Reader vocabulary", "en"),
    "shs": ("Shabda-Sagara (1900)", "en"), "bhs": ("Edgerton, Buddhist Hybrid Sanskrit", "en"), "skd": ("Shabdakalpadruma", "sa"),
    "vcp": ("Vachaspatyam", "sa"), "skk": ("Shabdarthakaustubha / Kalpadruma", "sa"), "aptehindi": ("Apte, Sanskrit-Hindi", "hi"),
    "pwg": ("Boehtlingk-Roth, Grosses Petersburger Woerterbuch", "de"), "pw": ("Boehtlingk, kuerzerer Fassung", "de"),
    "ccs": ("Cappeller, Sanskrit-Woerterbuch", "de"), "sch": ("Schmidt, Nachtraege", "de"), "gra": ("Grassmann, Rig-Veda", "de"),
    "bur": ("Burnouf", "fr"), "stc": ("Stchoupak", "fr"), "bop": ("Bopp, Glossarium", "la"),
    "pe": ("Puranic Encyclopedia", "en"), "pui": ("Purana Index", "en"), "vei": ("Vedic Index", "en"), "mci": ("Mahabharata Cultural Index", "en"),
    "inm": ("Index to the Names in the Mahabharata", "en"), "pgn": ("Personal and Geographical Names in the Gupta Inscriptions", "en"),
    "ieg": ("Indian Epigraphical Glossary", "en"), "acc": ("Aufrecht, Catalogus Catalogorum", "en"), "krm": ("Kshiratarangini / dhatu commentaries", "sa"),
    "bharati": ("Bharati Kosha", "sa"), "armh": ("Abhidhanaratnamala (Cologne)", "sa"), "gst": ("Goldstuecker", "en"), "snp": ("Shastriya glossary", "en"),
    "pd": ("Deccan College Dictionary sample", "en"), "ae": ("Apte, English-Sanskrit", "en-sa"), "mwe": ("Monier-Williams, English-Sanskrit", "en-sa"),
    "bor": ("Borooah, English-Sanskrit", "en-sa"),
}

class Lexicon:
    def __init__(self, dataset, code):
        K = os.path.join(dataset, "kosha"); self.code = code; self.words, self.text = {}, {}
        parts = sorted(glob.glob(os.path.join(K, f"{code}-[0-9]*.json")), key=lambda p: int(re.search(r"-(\d+)\.json$", p).group(1)))
        if parts:
            for p in parts:
                d = json.load(open(p, encoding="utf-8"))
                (self.words if d.get("chunk") == "words" else self.text).update(d["data"])
        else:
            d = json.load(open(os.path.join(K, code + ".json"), encoding="utf-8"))["data"]
            self.words, self.text = d.get("words", {}), d.get("text", {})
    def lookup(self, word):
        """All entry texts for a headword (tries common nominative spellings)."""
        for key in (word, word + "ः", word + "म्", word + "ं"):
            ids = self.words.get(key)
            if ids:
                out = []
                for i in ids.split(","):
                    t = self.text.get(i)
                    if t: out.append(t[0] if isinstance(t, list) else t)
                return out
        return []

def main():
    ds = sys.argv[1]; stats, union = {}, set()
    for code, (title, lang) in LEXICA.items():
        try: L = Lexicon(ds, code)
        except FileNotFoundError: continue
        stats[code] = {"title": title, "lang": lang, "headwords": len(L.words), "entries": len(L.text)}
        if lang != "en-sa": union |= set(L.words)
    stats["_union_sanskrit_headwords"] = len(union)
    if "--write-stats" in sys.argv:
        json.dump(stats, open(sys.argv[sys.argv.index("--write-stats") + 1], "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    for c, s in stats.items(): print(c, s if isinstance(s, int) else (s["headwords"], s["entries"]))

if __name__ == "__main__":
    main()
