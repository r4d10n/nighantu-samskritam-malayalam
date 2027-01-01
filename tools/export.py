#!/usr/bin/env python3
"""Export the dictionary in formats other programs read. Standard library only; reads data/, writes exports/.

  python3 tools/export.py [--out exports] [--sources]

  nighantu.sqlite        relational tables with indexes, and an FTS5 full-text table when SQLite has FTS5
  headwords.tsv          one line per headword: headword, ml, iast, gloss, has_dictionary, has_nighantu
  entries.jsonl          one merged entry per line, same shape as the web API (--sources adds Apte/MW/SKD/VCP text)
  stardict/              two StarDict dictionaries (Sanskrit->Malayalam, Malayalam->Sanskrit) for GoldenDict, KOReader, etc.
"""
import argparse, html, json, os, sqlite3, struct, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from nighantu_common import KOSHAS, KOSHA_ML, ROOT, clean, fold, iter_dictionary, load_groups, load_nighantu, ml_key, norm, read_json, to_iast, to_ml

LEXICA = (("stv", "ശബ്ദതാരാവലി"), ("datuk", "ദതുക്"), ("gundert", "ഗുണ്ടർട്ട്"))

SCHEMA = """
CREATE TABLE meta(key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE headwords(id INTEGER PRIMARY KEY, headword TEXT NOT NULL UNIQUE, ml TEXT, iast TEXT, norm TEXT, fold TEXT, ml_form TEXT, gloss TEXT, has_dictionary INTEGER, has_nighantu INTEGER);
CREATE TABLE dictionary(id TEXT PRIMARY KEY, headword_id INTEGER NOT NULL REFERENCES headwords(id), forms TEXT, pos TEXT, linga TEXT, etymology_ml TEXT, note_ml TEXT, review TEXT);
CREATE TABLE senses(id INTEGER PRIMARY KEY, dictionary_id TEXT NOT NULL REFERENCES dictionary(id), n INTEGER, meaning_ml TEXT, equivalents_ml TEXT, descriptions_ml TEXT, domain TEXT);
CREATE TABLE citations(sense_id INTEGER NOT NULL REFERENCES senses(id), sa TEXT, ref TEXT, ml TEXT);
CREATE TABLE phrases(dictionary_id TEXT NOT NULL REFERENCES dictionary(id), sa TEXT, norm TEXT, meaning_ml TEXT);
CREATE TABLE sources(dictionary_id TEXT NOT NULL REFERENCES dictionary(id), work TEXT, text TEXT);
CREATE TABLE verses(kosha TEXT, num TEXT, seq INTEGER, text TEXT, ml TEXT, PRIMARY KEY(kosha, num)) WITHOUT ROWID;
CREATE TABLE groups(gid TEXT PRIMARY KEY, kosha TEXT, artha TEXT, meaning_ml TEXT, equivalents_ml TEXT, descriptions_ml TEXT, pos TEXT, domain TEXT, note_ml TEXT) WITHOUT ROWID;
CREATE TABLE group_verses(gid TEXT, kosha TEXT, num TEXT);
CREATE TABLE group_words(gid TEXT, n INTEGER, headword TEXT, linga TEXT, gloss_ml TEXT);
CREATE TABLE reverse_ml(word TEXT, headword_id INTEGER, PRIMARY KEY(word, headword_id)) WITHOUT ROWID;
CREATE TABLE malayalam_definitions(headword_id INTEGER, work TEXT, form TEXT, definition TEXT);
"""
INDEXES = """
CREATE INDEX i_hw_norm ON headwords(norm); CREATE INDEX i_hw_fold ON headwords(fold); CREATE INDEX i_hw_ml ON headwords(ml); CREATE INDEX i_hw_iast ON headwords(iast);
CREATE INDEX i_dict_hw ON dictionary(headword_id); CREATE INDEX i_sense_dict ON senses(dictionary_id); CREATE INDEX i_cit_sense ON citations(sense_id);
CREATE INDEX i_phr_dict ON phrases(dictionary_id); CREATE INDEX i_phr_norm ON phrases(norm); CREATE INDEX i_src_dict ON sources(dictionary_id);
CREATE INDEX i_gv_verse ON group_verses(kosha, num); CREATE INDEX i_gv_gid ON group_verses(gid); CREATE INDEX i_gw_hw ON group_words(headword); CREATE INDEX i_gw_gid ON group_words(gid);
CREATE INDEX i_mld_hw ON malayalam_definitions(headword_id);
"""
J = lambda x: json.dumps(x, ensure_ascii=False, separators=(",", ":"))
uniq = lambda xs: list(dict.fromkeys(xs))


def merged_entries():
    """Yield (entry, source texts) for every headword, in Devanagari order."""
    nigh, groups, full = load_nighantu(), load_groups(), {}
    for e in iter_dictionary(): full.setdefault(clean(e["headword"]), []).append(e)
    for h in sorted(set(nigh) | set(full) - {""}):
        if not h: continue
        n, ds = nigh.get(h, {"malayalam": None, "senses": []}), full.get(h, [])
        ns = [{**s, "descriptions_ml": (groups.get(s.get("gid")) or {}).get("descriptions_ml") or []} for s in n["senses"]]
        ml = n["malayalam"] or next((d["malayalam"] for d in ds if d.get("malayalam")), None)
        eq = [w for s in ns[:1] for w in (s.get("equivalents_ml") or [])[:2]] + [w for d in ds for s in d["senses"][:3] for w in s.get("equivalents_ml") or []] + \
             [w for s in ns for w in (s.get("equivalents_ml") or s["descriptions_ml"] or [s.get("meaning_ml", "")])[:2]]
        yield ({"headword": h, "ml": to_ml(h).replace("_", " "), "iast": to_iast(h).replace("_", " "), "gloss": ", ".join(uniq(w for w in eq if w)[:5]),
                "dictionary": [{k: v for k, v in d.items() if k not in ("sources", "nighantu", "malayalam", "headword")} for d in ds], "nighantu": ns, "malayalam": ml or None},
               {d["id"]: {k: v for k, v in (d.get("sources") or {}).items() if v} for d in ds})


def reverse_index(entries):
    rev = {}; known = {e["headword"] for e, _ in entries}
    for w, hs in (read_json("reverse-ml.json", default={})).items():
        for h in map(clean, hs):
            if h in known: rev.setdefault(ml_key(w), {})[h] = 1
    for e, _ in entries:
        for d in e["dictionary"]:
            for s in d["senses"]:
                for w in s.get("equivalents_ml") or []: rev.setdefault(ml_key(w), {})[e["headword"]] = 1
    return {w: list(hs) for w, hs in sorted(rev.items()) if w}


def write_sqlite(path, entries, rev, with_sources):
    db = sqlite3.connect(path); db.executescript("PRAGMA journal_mode=OFF; PRAGMA synchronous=OFF;" + SCHEMA); ids = {}; sid = 0
    try: db.execute("CREATE VIRTUAL TABLE search USING fts5(headword, ml, iast, meaning, tokenize=\"unicode61 remove_diacritics 0 categories 'L* N* M* Co'\")"); fts = True
    except sqlite3.OperationalError: fts = False       # M*: vowel signs belong to the word in Indic scripts
    for i, (e, src) in enumerate(entries, 1):
        h = e["headword"]; ids[h] = i; m = e["malayalam"] or {}; text = []
        db.execute("INSERT INTO headwords VALUES(?,?,?,?,?,?,?,?,?,?)", (i, h, e["ml"], e["iast"], norm(h), fold(e["iast"]), m.get("form"), e["gloss"], int(bool(e["dictionary"])), int(bool(e["nighantu"]))))
        for d in e["dictionary"]:
            db.execute("INSERT INTO dictionary VALUES(?,?,?,?,?,?,?,?)", (d["id"], i, J(d.get("forms") or []), d.get("pos"), d.get("linga"), d.get("etymology_ml"), d.get("note_ml"), d.get("review")))
            for n, s in enumerate(d["senses"], 1):
                sid += 1; eq, de = s.get("equivalents_ml") or [], s.get("descriptions_ml") or []
                db.execute("INSERT INTO senses VALUES(?,?,?,?,?,?,?)", (sid, d["id"], n, s.get("meaning_ml"), J(eq), J(de), s.get("domain")))
                db.executemany("INSERT INTO citations VALUES(?,?,?,?)", [(sid, c.get("sa"), c.get("ref"), c.get("ml")) for c in s.get("citations") or []])
                text += [s.get("meaning_ml") or "", *eq, *de]
            db.executemany("INSERT INTO phrases VALUES(?,?,?,?)", [(d["id"], p.get("sa"), norm(p.get("sa") or ""), p.get("meaning_ml")) for p in d.get("phrases") or []])
            if with_sources: db.executemany("INSERT INTO sources VALUES(?,?,?)", [(d["id"], k, v) for k, v in src[d["id"]].items()])
        for s in e["nighantu"]: text += [s.get("meaning_ml") or "", s.get("gloss_ml") or "", *(s.get("equivalents_ml") or []), *s["descriptions_ml"]]
        db.executemany("INSERT INTO malayalam_definitions VALUES(?,?,?,?)", [(i, k, m.get("form"), x) for k, _ in LEXICA for x in m.get(k) or []])
        if fts: db.execute("INSERT INTO search(rowid,headword,ml,iast,meaning) VALUES(?,?,?,?,?)", (i, h, e["ml"] + " " + (m.get("form") or ""), e["iast"], " | ".join(uniq(text))))
    for k in KOSHAS:
        K = read_json("nighantu", k + ".json", default={"verses": [], "groups": []})
        db.executemany("INSERT INTO verses VALUES(?,?,?,?,?)", [(k, v["num"], n, v.get("text"), v.get("ml")) for n, v in enumerate(K["verses"], 1)])
        for g in K["groups"]:
            db.execute("INSERT INTO groups VALUES(?,?,?,?,?,?,?,?,?)", (g["gid"], k, g.get("artha"), g.get("meaning_ml"), J(g.get("equivalents_ml") or []), J(g.get("descriptions_ml") or []), g.get("pos"), g.get("domain"), g.get("note_ml")))
            db.executemany("INSERT INTO group_verses VALUES(?,?,?)", [(g["gid"], k, n) for n in g.get("verses") or []])
            db.executemany("INSERT INTO group_words VALUES(?,?,?,?,?)", [(g["gid"], n, clean(w["sa"]), w.get("linga"), w.get("gloss_ml")) for n, w in enumerate(g.get("words") or [], 1)])
    db.executemany("INSERT INTO reverse_ml VALUES(?,?)", [(w, ids[h]) for w, hs in rev.items() for h in hs])
    db.executemany("INSERT INTO meta VALUES(?,?)", [("title", "Saṃskṛtam–Malayalam Nighaṇṭu"), ("generated", time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())), ("headwords", str(len(entries))),
                   ("fts5", str(int(fts))), ("notice", "AI-assisted Malayalam; needs review by a qualified scholar.")])
    db.executescript(INDEXES); db.commit(); db.execute("ANALYZE"); db.commit()
    assert db.execute("PRAGMA integrity_check").fetchone()[0] == "ok"
    db.close(); return fts


def entry_html(e):
    x = lambda s: html.escape(str(s or "")); o = [f"<div><b>{x(e['ml'])}</b> · <i>{x(e['iast'])}</i></div>"]
    for d in e["dictionary"]:
        o.append("<div>" + x(" · ".join(v for v in (", ".join(d.get("forms") or []), d.get("linga")) if v)) + "</div>")
        if d.get("etymology_ml"): o.append(f"<div><i>നിരുക്തി:</i> {x(d['etymology_ml'])}</div>")
        o.append("<ol>")
        for s in d["senses"]:
            o.append(f"<li><b>{x(', '.join(s.get('equivalents_ml') or []))}</b> {x(s.get('meaning_ml'))}" + "".join(f"<br>• {x(t)}" for t in s.get("descriptions_ml") or []) +
                     "".join(f"<blockquote>{x(c.get('sa'))}<br>{x(c.get('ml'))}{' — ' + x(c['ref']) if c.get('ref') else ''}</blockquote>" for c in s.get("citations") or []) + "</li>")
        o.append("</ol>")
        if d.get("phrases"): o.append("<div>" + "<br>".join(f"<b>{x(p.get('sa'))}</b> {x(p.get('meaning_ml'))}" for p in d["phrases"]) + "</div>")
        if d.get("note_ml"): o.append(f"<div><i>കുറിപ്പ്:</i> {x(d['note_ml'])}</div>")
    for s in e["nighantu"]:
        o.append(f"<p><b>{x(KOSHA_ML.get(s['kosha'], s['kosha']))} {x(s['ref'])}</b>: {x(s.get('meaning_ml'))}" + "".join(f"<br>• {x(t)}" for t in s["descriptions_ml"]) +
                 (f"<br>{x(s['gloss_ml'])}" if s.get("gloss_ml") else "") + (f"<br>പര്യായങ്ങൾ: {x(', '.join(s['synonyms']))}" if s.get("synonyms") else "") + "</p>")
    m = e["malayalam"] or {}
    for k, label in LEXICA:
        if m.get(k): o.append(f"<p><b>{label}</b>: {x('; '.join(m[k]))}</p>")
    return "".join(o)


def write_stardict(base, title, items, synonyms=()):
    """items: [(word, html)]; synonyms: [(alternative spelling, word)]."""
    low = bytes(range(65)) + bytes(range(97, 123)) + bytes(range(91, 256))      # StarDict order: ASCII case-insensitive, then bytes
    key = lambda w: (w.translate(low), w)
    data, idx, pos, off = bytearray(), bytearray(), {}, 0
    for n, (w, h) in enumerate(sorted(((w.encode(), h.encode()) for w, h in items if 0 < len(w.encode()) < 256), key=lambda t: key(t[0]))):
        pos[w] = n; idx += w + b"\0" + struct.pack(">II", off, len(h)); data += h; off += len(h)
    syn = sorted({(a.encode(), pos[w.encode()]) for a, w in synonyms if a and a != w and w.encode() in pos and len(a.encode()) < 256}, key=lambda t: (key(t[0]), t[1]))
    with open(base + ".dict", "wb") as f: f.write(data)
    with open(base + ".idx", "wb") as f: f.write(idx)
    if syn:
        with open(base + ".syn", "wb") as f: f.writelines(a + b"\0" + struct.pack(">I", n) for a, n in syn)
    with open(base + ".ifo", "w", encoding="utf-8", newline="\n") as f:
        f.write(f"StarDict's dict ifo file\nversion=2.4.2\nbookname={title}\nwordcount={len(pos)}\n" + (f"synwordcount={len(syn)}\n" if syn else "") +
                f"idxfilesize={len(idx)}\nsametypesequence=h\ndescription=AI-assisted Malayalam; needs review by a qualified scholar.\n")
    return len(pos), len(syn)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--out", default=os.path.join(ROOT, "exports")); ap.add_argument("--sources", action="store_true", help="include the source lexicon text in SQLite and JSONL")
    a = ap.parse_args(); out = os.path.abspath(a.out); sd = os.path.join(out, "stardict"); os.makedirs(sd, exist_ok=True)
    entries = list(merged_entries()); rev = reverse_index(entries); flat = lambda s: " ".join(str(s or "").split())
    if not entries: sys.exit("no entries found in data/")
    with open(os.path.join(out, "headwords.tsv"), "w", encoding="utf-8", newline="\n") as f:
        f.write("headword\tml\tiast\tgloss\thas_dictionary\thas_nighantu\n")
        for e, _ in entries: f.write("\t".join([*(flat(e[k]) for k in ("headword", "ml", "iast", "gloss")), str(int(bool(e["dictionary"]))), str(int(bool(e["nighantu"])))]) + "\n")
    with open(os.path.join(out, "entries.jsonl"), "w", encoding="utf-8", newline="\n") as f:
        for e, src in entries: f.write(J({**e, "sources": src} if a.sources else e) + "\n")
    tmp = os.path.join(out, "nighantu.sqlite.tmp")
    if os.path.exists(tmp): os.remove(tmp)
    fts = write_sqlite(tmp, entries, rev, a.sources); os.replace(tmp, os.path.join(out, "nighantu.sqlite"))
    n1 = write_stardict(os.path.join(sd, "nighantu-sa-ml"), "സംസ്കൃത–മലയാള നിഘണ്ടു", [(e["headword"], entry_html(e)) for e, _ in entries],
                        [(x, e["headword"]) for e, _ in entries for x in (e["ml"], e["iast"], (e["malayalam"] or {}).get("form"))])
    info = {e["headword"]: e for e, _ in entries}
    n2 = write_stardict(os.path.join(sd, "nighantu-ml-sa"), "മലയാളം–സംസ്കൃതം", [(w, "<br>".join(f"<b>{html.escape(h)}</b> {html.escape(info[h]['ml'])} · <i>{html.escape(info[h]['iast'])}</i>" for h in hs)) for w, hs in rev.items()])
    print(f"{len(entries)} headwords, {len(rev)} Malayalam words; FTS5 {'yes' if fts else 'not available'}; StarDict sa-ml {n1[0]} words + {n1[1]} spellings, ml-sa {n2[0]} words")
    for d, _, fs in os.walk(out):
        for n in sorted(fs): p = os.path.join(d, n); print(f"  {os.path.relpath(p, out)}  {os.path.getsize(p) / 1048576:.1f} MB")


if __name__ == "__main__":
    main()
