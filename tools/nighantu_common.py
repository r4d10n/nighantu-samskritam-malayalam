"""Shared by lookup.py and export.py: script conversion, search keys and readers for data/. Standard library only.

The conversions mirror web/src/lib.js, so the command line, the exports and the web app accept the same spellings.
"""
import glob, json, os, re, unicodedata

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "data")
KOSHAS = ("amara", "halayudha", "vaijayanti")
KOSHA_ML = {"amara": "അമരകോശം", "halayudha": "ഹലായുധകോശം", "vaijayanti": "വൈജയന്തീകോശം"}

_CHILLU_DEVA = {"ൺ": "ण्", "ൻ": "न्", "ർ": "र्", "ൽ": "ल्", "ൾ": "ळ्", "ൿ": "क्", "ൎ": "र्", "ൗ": "ौ"}
_OLD_CHILLU = {"ണ": "ൺ", "ന": "ൻ", "ര": "ർ", "ല": "ൽ", "ള": "ൾ", "ക": "ൿ"}
_V = dict(zip("अ आ इ ई उ ऊ ऋ ॠ ऌ ॡ ए ऐ ओ औ ऎ ऒ".split(), "a ā i ī u ū ṛ ṝ ḷ ḹ e ai o au e o".split()))
_M = dict(zip("ा ि ी ु ू ृ ॄ ॢ ॣ े ै ो ौ ॆ ॊ".split(), "ā i ī u ū ṛ ṝ ḷ ḹ e ai o au e o".split()))
_C = dict(zip("क ख ग घ ङ च छ ज झ ञ ट ठ ड ढ ण त थ द ध न प फ ब भ म य र ल व श ष स ह ळ ऱ ऴ".split(),
              "k kh g gh ṅ c ch j jh ñ ṭ ṭh ḍ ḍh ṇ t th d dh n p ph b bh m y r l v ś ṣ s h ḻ ṟ ḻ".split()))
_O = {"ं": "ṃ", "ः": "ḥ", "ँ": "m̐", "ऽ": "'", "ॐ": "oṃ", "।": "|", "॥": "||"}


def to_ml(s):
    """Devanagari -> Malayalam script."""
    out = []
    for c in s:
        n = ord(c)
        if c == "ॐ": out.append("ഓം")
        elif c == "ौ": out.append("ൗ")
        elif 0x966 <= n <= 0x96F: out.append(str(n - 0x966))
        elif 0x900 <= n <= 0x97F and n not in (0x964, 0x965): out.append(chr(n + 0x400))
        else: out.append(c)
    s = re.sub("മ്(?=[ബഭ])", "ം", "".join(out))
    s = re.sub("ര്(?=[ക-മര-ഹ])", "ർ", s)
    return re.sub("([നണലളര])്(?![\u0D00-\u0D7F])", lambda m: _OLD_CHILLU[m[1]], s)


def to_deva(s):
    """Malayalam script -> Devanagari."""
    return "".join(_CHILLU_DEVA.get(c) or (str(ord(c) - 0xD66) if 0xD66 <= ord(c) <= 0xD6F else chr(ord(c) - 0x400) if 0xD00 <= ord(c) <= 0xD7F else c) for c in s)


def to_iast(s):
    out, i = [], 0
    while i < len(s):
        c, n = s[i], s[i + 1:i + 2]
        if c in _C:
            out.append(_C[c])
            if n == "्": i += 1
            elif n in _M: out.append(_M[n]); i += 1
            else: out.append("a")
        elif c in _V or c in _O: out.append(_V.get(c) or _O[c])
        elif "०" <= c <= "९": out.append(str(ord(c) - 0x966))
        elif c not in "\u200c\u200d": out.append(c)
        i += 1
    return "".join(out)


def norm(s):
    """Comparison key of a Devanagari word: NFC, no joiners, anusvara before a stop -> class nasal."""
    s = re.sub(r"\s+", " ", re.sub("[\u200c\u200d]", "", unicodedata.normalize("NFC", s)).replace("_", " ")).strip()
    for cls, nasal in (("क-ङ", "ङ्"), ("च-ञ", "ञ्"), ("ट-ण", "ण्"), ("त-न", "न्"), ("प-म", "म्")):
        s = re.sub(f"ं(?=[{cls}])", nasal, s)
    return s


def stem_key(s): return re.sub("(ः|ं|म्)$", "", norm(s))


def fold(s):
    """Loose key for romanised input (no diacritics, sh -> s, aa -> a ...)."""
    s = re.sub("[\u0300-\u036f]", "", unicodedata.normalize("NFD", s)).lower()
    for a, b in (("chh", "c"), ("ch", "c"), ("sh", "s"), ("w", "v"), ("ri", "r"), ("aa", "a"), ("ii|ee", "i"), ("uu|oo", "u"), ("[^a-z]", ""), ("n(?=[sh])", "m")):
        s = re.sub(a, b, s)
    return s


def ml_key(s):
    """Key of a Malayalam word in the reverse index."""
    s = re.sub("([ണനരലളക])്\u200d", lambda m: _OLD_CHILLU[m[1]], unicodedata.normalize("NFC", s))
    return re.sub(r"\s+", " ", re.sub("[\u200c\u200d]", "", s).replace("ൌ", "ൗ").replace("ൎ", "ർ")).strip()


def script_of(q):
    return "deva" if re.search("[\u0900-\u097F]", q) else "ml" if re.search("[\u0D00-\u0D7F]", q) else "latin" if re.search("[a-zA-Z\u00c0-\u024f\u1e00-\u1eff]", q) else "other"


def resolve(q, headwords, ml_forms=None):
    """Headwords that a query names exactly, in any script; best candidates first. ml_forms: {headword: Malayalam spelling}."""
    q = unicodedata.normalize("NFC", q).strip()
    if script_of(q) == "latin":
        f = fold(q); hit = {f: [], f[:-1] if f[-1:] in ("h", "m") else f: []}
        for h in headwords:
            k = fold(to_iast(h))
            if k in hit: hit[k].append(h)
        return [h for v in hit.values() for h in v]
    d = to_deva(q); wanted = [norm(d), stem_key(d)]
    if script_of(q) == "ml":
        a = re.sub("र्([कगचजटडतदपबमयवणलस])्\\1", "र्\\1", stem_key(d))
        wanted.append(re.sub("र्(?:क्(?=ख)|ग्(?=घ)|च्(?=छ)|ज्(?=झ)|ट्(?=ठ)|ड्(?=ढ)|त्(?=थ)|द्(?=ध)|प्(?=फ)|ब्(?=भ))", "र्", a))
        if wanted[0].endswith("न्"): wanted.append(wanted[0][:-2])
    wanted = list(dict.fromkeys(wanted)); found = {w: [] for w in wanted}; stems = {w: [] for w in wanted}; exact, forms = [], []
    mk = ml_key(q)
    for h in headwords:
        if h == q: exact.append(h); continue
        n = norm(h); s = re.sub("(ः|ं|म्)$", "", n)
        if n in found: found[n].append(h)
        elif s in stems: stems[s].append(h)
        elif ml_forms and h in ml_forms and ml_key(ml_forms[h]) == mk: forms.append(h)
    return list(dict.fromkeys(exact + forms + [h for w in wanted for h in found[w] + stems[w]]))


# ---------- data ----------
def read_json(*parts, default=None):
    p = os.path.join(DATA, *parts)
    if not os.path.exists(p): return default
    with open(p, encoding="utf-8") as f: return json.load(f)


def clean(h): return unicodedata.normalize("NFC", h).strip()


def load_nighantu():
    """{headword: {"malayalam":…, "senses": […]}} from entries.json; stray spaces in headwords are trimmed."""
    out = {}
    for k, v in (read_json("entries.json", default={})).items():
        e = out.setdefault(clean(k), {"malayalam": v.get("malayalam"), "senses": []})
        e["senses"] += v.get("senses") or []
    return out


def load_groups():
    return {g["gid"]: {**g, "kosha": k} for k in KOSHAS for g in (read_json("nighantu", k + ".json", default={"groups": []}))["groups"]}


def iter_dictionary(only_letters=None):
    """Full dictionary entries, optionally only the files of the given first letters."""
    for p in sorted(glob.glob(os.path.join(DATA, "dictionary", "*.json"))):
        name = os.path.splitext(os.path.basename(p))[0]
        if name == "index" or (only_letters is not None and name not in only_letters): continue
        with open(p, encoding="utf-8") as f: yield from json.load(f)
