# Saṃskṛtam–Malayalam Nighaṇṭu: project plan

A Sanskrit → Malayalam dictionary and thesaurus built from the traditional nighaṇṭus (kośas) and the major modern Sanskrit lexica, with AI-assisted Malayalam translation that is always traceable to a named source.

## 1. Goals

1. **Every headword in the open Sanskrit lexica** has a Malayalam entry: meanings, gender, part of speech, synonyms, source citations.
2. **Nighaṇṭus first.** The classical kośas are the tradition's own thesaurus; their synonym groups become the backbone that the modern dictionaries are attached to.
3. **Nothing unsourced.** Every Malayalam gloss records which source text it was translated from and whether a second pass reviewed it.
4. **Dictionary, thesaurus and study tool in one:** lookup in any script, synonyms and related words, the kośa verse a word comes from, root and derivation, declension and conjugation, usage citations.

## 2. Sources

All of these are present in the open dataset behind ashtadhyayi.com (`github.com/ashtadhyayi-com/data`, folder `kosha/`; 77 files, 834 MB). Sizes are headword counts unless stated.

### 2.1 Verse nighaṇṭus (the thesaurus backbone)

| Kośa | Author | Size | Phase |
|---|---|---|---|
| Amarakośa (Nāmaliṅgānuśāsana) | Amarasiṃha | 1,551 verses, 4,056 synonym groups, 11,515 words | **1** |
| Abhidhānaratnamālā | Halāyudha | 887 verses, 2,580 groups, 7,647 words | **1** |
| Vaijayantī | Yādavaprakāśa | 3,206 verses, 9,232 groups, 23,305 words | **1** |

### 2.2 Sanskrit–Sanskrit lexica

| Work | File | Phase |
|---|---|---|
| Śabdakalpadruma (Rādhākāntadeva) | `skd` | 3 |
| Vācaspatyam (Tārānātha) | `vcp` | 3 |
| Śabdasāgara / Kalpadruma family | `shs`, `skk` | 3 |
| Abhyankar's grammatical dictionary | `abhyankar` | 4 |

### 2.3 Sanskrit–English, –German, –French, –Hindi lexica

| Work | File | Phase |
|---|---|---|
| Apte, Practical Sanskrit–English (1890) | `ap90` | **2** (core vocabulary) |
| Monier-Williams (1899, 1872) | `mw`, `mw72` | 2–3 |
| Apte, Sanskrit–Hindi | `aptehindi` | 3 (cross-check) |
| Wilson, Yates, Benfey, Macdonell, Cappeller, Lanman, Burnouf, Stchoupak, Bopp | `wil`, `yat`, `ben`, `md`, `cae`/`ccs`, `lan`, `bur`, `stc`, `bop` | 3 (cross-check only) |
| Böhtlingk–Roth, Böhtlingk, Schmidt, Grassmann | `pwg`, `pw`, `sch`, `gra` | 3 (cross-check; Vedic senses) |

### 2.4 Specialised lexica

| Work | File | Use | Phase |
|---|---|---|---|
| Dhātupāṭha with forms; Kṣīrataraṅgiṇī, Mādhavīyā | `dhatu/`, `krm` | verb roots, meanings, conjugation | 4 |
| Ākhyātacandrikā, Upasargārthacandrikā | `akhyata_chandrika`, `upasargartha_chandrika` | verb synonyms; meanings of prefixed roots | 4 |
| Edgerton, Buddhist Hybrid Sanskrit | `bhs` | Buddhist vocabulary | 5 |
| Purāṇic encyclopaedia, Purāṇa index, Vedic index, Mahābhārata index, epic names | `pe`, `pui`, `vei`, `mci`/`inm`, `pgn` | proper names, mythology | 5 |
| Indian epigraphical glossary; Āyurveda, śāstra glossaries | `ieg`, `bharati`, `armh`, `gst`, `snp` | domain terms | 5 |
| English–Sanskrit (Apte, Monier-Williams, Borooah) | `ae`, `mwe`, `bor` | reverse lookup | 5 |

### 2.5 Malayalam side (not in the dataset; to be sourced)

| Work | Status | Use |
|---|---|---|
| Śabdatārāvalī (Sreekanteswaram, d. 1946) | public domain; needs a clean digital text | check that Malayalam equivalents are attested words |
| Gundert, Malayalam–English (1872) | public domain; digitised by Cologne | same |
| Olam, English–Malayalam | open licence (ODbL) | bridge for English-sourced glosses |
| Modern printed Sanskrit–Malayalam dictionaries | in copyright | **not used**; may be consulted by human reviewers only |

### 2.6 Licensing

The project owner has stated (2026-12-25) that licences are in hand for the non-commercial digitisations and the in-copyright works. All lexica in the dataset are therefore used, and source text may be published with the Malayalam. [SOURCES.md](SOURCES.md) lists every work and tracks which licence documents have been filed; they should be filed before the repository is made public.

## 3. Data model

One JSON record per **headword**, built by merging per-source records.

```
entry
  id, headword {deva, ml, iast, slp1}        # ml = Malayalam-script transliteration
  pos, linga[]                               # gender(s) as the kośa gives them
  senses[]
    meaning_ml, equivalents_ml[], note_ml    # equivalents = attested Malayalam words
    domain                                   # e.g. deity, plant, kinship, grammar
    sources[] {work, ref, text_sa?}          # e.g. amara 1.1.11; apte s.v.
    review {stage, reviewer, date}           # machine | reviewed | scholar
  thesaurus
    groups[] {gid, kosha, artha, members[]}  # synonym sets it belongs to
    related[], antonyms[]                    # phase 3
  grammar                                    # phase 4
    root, upasarga, derivation, forms{}
  citations[] {text_sa, ref, translation_ml, origin}   # origin: source | ai-composed
```

Rules:
- A sense is never merged across sources silently; merging is a recorded step with both source refs kept.
- `equivalents_ml` holds real Malayalam words; explanation goes in `meaning_ml`.
- AI-composed example sentences are allowed only in `citations` with `origin: ai-composed`; attested citations are preferred.

## 4. Pipeline

1. **Extract** (`tools/build_inputs.py`): source files → balanced chunks; one unit of work is a synonym group (nighaṇṭus) or a headword (dictionaries). Apte glosses are attached as grounding.
2. **Translate:** an agent writes Malayalam for each unit from the source text only.
3. **Validate** (`tools/validate_chunk.py`): completeness, exact word lists, Malayalam script in Malayalam fields, controlled vocabulary for `pos`.
4. **Review:** a second agent checks every unit against the Sanskrit and the grounding gloss, fixes errors in place and logs each fix.
5. **Assemble** (`tools/assemble.py`): chunks → per-kośa data, merged headword index, thesaurus graph, statistics.
6. **Human review:** sampled per chunk; anything a scholar corrects is marked `scholar` and is never overwritten by a later machine pass.

Quality gates per phase: 100% of chunks pass the validator; 100% reviewed; a random 2% sample read by a Sanskrit–Malayalam scholar with an error rate recorded in `docs/QUALITY.md`.

## 5. Phases

| Phase | Scope | Output | Status |
|---|---|---|---|
| **1. Nighaṇṭus** | Amarakośa, Halāyudha, Vaijayantī: every verse and synonym group | verse translations; 15,868 synonym groups; ~42,000 word entries; thesaurus graph | **done** (121/121 chunks reviewed) |
| **2a. Core dictionary** | the 8,681 Apte entries whose headword occurs in the three kośas; grounded in Apte, Monier-Williams, Śabdakalpadruma, Vācaspatyam, Apte-Hindi | sense-by-sense Malayalam entries, etymology, Apte's citations translated, phrases and compounds | **done** (214/214 chunks reviewed; attested-word pass pending) |
| **2b. Rest of Apte** | the remaining ~23,000 Apte entries | same | **in progress** (181 of 512 chunks reviewed: 8,144 entries) |
| **3. Full lexicon** | Monier-Williams (~195,000 headwords), enriched from Śabdakalpadruma and Vācaspatyam; other lexica as cross-checks | complete headword coverage; related words, antonyms | planned |
| **4. Grammar layer** | Dhātupāṭha, prefixed-root meanings, declension and conjugation tables, derivations | root pages; forms; links to the Aṣṭādhyāyī edition | planned |
| **5. Specialised** | Names, Purāṇic and Vedic indexes, Buddhist Sanskrit, Āyurveda, epigraphy; English → Sanskrit reverse index | domain supplements | planned |
| **6. App** | Reader and search | see §6 | planned |

Rough scale: phase 1 is about 120 chunks; phase 2 about 400; phase 3 about 2,500. Phase 3 should not start until phase 2's sampled error rate is acceptable.

## 6. Features of the finished dictionary

- **Lookup:** Devanagari, Malayalam script, IAST or plain Latin; inflected forms resolve to the headword (phase 4); prefix and fuzzy matching.
- **Entry page:** senses in order with source badges; gender; the kośa verse(s) with Malayalam meaning; synonyms from each kośa; root and derivation; forms; citations.
- **Thesaurus:** browse by kośa (kāṇḍa → varga → verse), by topic, or from any word to its synonym sets; compare how the three kośas group the same concept.
- **Reverse lookup:** Malayalam → Sanskrit (from `equivalents_ml`), English → Sanskrit.
- **Study aids:** verse-by-verse Amarakośa reader for memorisation, word of the day, bookmarks, word lists, export to Anki.
- **Review tools:** every gloss shows its review stage; a correction form feeds the scholar-review queue.
- **Delivery:** the same static, offline-capable approach as the Aṣṭādhyāyī reader (hash routing, per-entry JSON, Pagefind full-text index), deployable to GitHub Pages, Cloudflare Pages or Vercel.

## 7. Repository layout

```
docs/      PLAN.md, SOURCES.md (licences), QUALITY.md (review results)
tools/     build_inputs.py, validate_chunk.py, assemble.py
data/      nighantu/<kosha>.json, entries/, thesaurus.json, stats.json
web/       reader app (phase 6)
```

## 8. Risks

| Risk | Mitigation |
|---|---|
| Plausible but wrong Malayalam equivalents (plant, animal and technical names especially) | grounding gloss attached to every word; reviewer pass; `note_ml` must say when identification is uncertain; scholar sampling |
| Sanskrit words passed off as Malayalam (tatsama reuse) | allowed, since Malayalam uses them, but a native equivalent is required as well wherever one exists |
| Dataset errors in synonym grouping | groups keep their source ids; fixes are logged, not silent |
| Licence of digitised lexica | licences stated to be in hand; documents to be filed (SOURCES.md) before going public |
| Cost of phase 3 | gate on phase 2 quality; reuse kośa senses; translate distinct senses once |
