# Sources and licences

**Licence position (recorded 2026-12-25):** the project owner states that licences have been obtained covering the digitised lexica that carry non-commercial terms and the in-copyright works. On that basis the project now uses every lexicon in the dataset as translation grounding, and may publish source text alongside the Malayalam.

**Still to do before the repository is made public:** file the licence documents (or a summary of their terms: licensor, works covered, permitted uses, attribution wording, expiry) under `docs/licences/`, and fill in the "Licence on file" column below. Nothing in this file is legal advice; it records what the project has been told.

Source of all digital texts: the open dataset behind ashtadhyayi.com, <https://github.com/ashtadhyayi-com/data> (`kosha/`), which for the dictionaries mirrors the Cologne Digital Sanskrit Lexicon (`sanskrit-lexicon/csl-json`). Headword and entry counts are in `data/lexicon-stats.json`; across all Sanskrit-headword lexica there are **367,629 distinct headwords**.

| Code | Work | Definitions in | Used in | Licence on file |
|---|---|---|---|---|
| amara, halayudha, vaijayanti | Amarakośa, Abhidhānaratnamālā, Vaijayantī (verse nighaṇṭus) | Sanskrit | phase 1 | public domain text |
| ap90 | Apte, Practical Sanskrit–English Dictionary (1890) | English | phases 1–2 (primary grounding) | to file |
| mw, mw72 | Monier-Williams (1899, 1872) | English | phases 2–3 | to file |
| skd | Śabdakalpadruma | Sanskrit | phases 2–3 | to file |
| vcp | Vācaspatyam | Sanskrit | phases 2–3 | to file |
| aptehindi | Apte, Sanskrit–Hindi | Hindi | phase 2 cross-check | to file |
| shs, wil, yat, ben, md, cae, lan, gst | Śabdasāgara, Wilson, Yates, Benfey, Macdonell, Cappeller, Lanman, Goldstücker | English | phase 3 | to file |
| pwg, pw, ccs, sch, gra | Böhtlingk–Roth, Böhtlingk, Cappeller, Schmidt, Grassmann | German | phase 3 | to file |
| bur, stc, bop | Burnouf, Stchoupak, Bopp | French, Latin | phase 3 | to file |
| skk, bharati, armh | Śabdārtha-kaustubha, Bhāratī-kośa, Abhidhānaratnamālā (Cologne) | Sanskrit | phase 3 | to file |
| krm, akhyata_chandrika, upasargartha_chandrika, dhatu/ | Dhātu commentaries, verb synonyms, prefixed-root meanings, Dhātupāṭha with forms | Sanskrit | phase 4 | to file |
| abhyankar | Abhyankar, Dictionary of Sanskrit Grammar | English | phase 4 | to file |
| bhs | Edgerton, Buddhist Hybrid Sanskrit | English | phase 5 | to file |
| pe, pui, vei, mci, inm, pgn, ieg, acc, snp | Purāṇic encyclopaedia and indexes, Vedic index, Mahābhārata indexes, epigraphy, Aufrecht | English | phase 5 | to file |
| ae, mwe, bor | English–Sanskrit (Apte, Monier-Williams, Borooah) | — | phase 5 reverse lookup | to file |

## Malayalam dictionaries (supplied by the project owner, 2026-12-25)

The original archives are kept in `sources/malayalam/`; `tools/malayalam.py` reads them.

| Folder | Work | Direction | Size | Licence |
|---|---|---|---|---|
| stv | Śabdatārāvalī (Sreekanteswaram Padmanabha Pillai, 1917), Sayahna Foundation XML | Malayalam → Malayalam | 56,433 headword forms | CC BY-SA 4.0 (stated in the files) |
| datuk | Datuk corpus (Olam) | Malayalam → Malayalam | 79,645 headwords | Olam open data; confirm terms |
| gundert | Gundert, Malayalam–English (1872), Wikisource text | Malayalam → English | 24,413 headwords | public domain work; Wikisource transcription |
| enml | Olam English → Malayalam | English → Malayalam | 192,310 rows | Olam open data; confirm terms |
| ekkurup | E. K. Kurup corpus, English–Malayalam thesaurus and synsets | English ↔ Malayalam | 17,143 heads, 900,000+ synonyms | CC BY-SA 4.0 (LICENSE in archive) |

How they are used:
- **Attestation:** every Malayalam equivalent the translators propose is checked against the 413,774 words and phrases in these five works; unattested ones are listed in `data/attestation.json` for review.
- **Tatsama lookup:** each Sanskrit headword is looked up in its Malayalam spelling, and the Malayalam dictionaries' own definitions are attached to the entry (`malayalam` field).
- **Grounding:** from phase 2 on, translators see those Malayalam definitions next to Apte and the other lexica.

CC BY-SA sources require attribution and share-alike for derived data; record the chosen licence for this project's output before publishing.

**Still not in hand:** modern printed Sanskrit–Malayalam dictionaries.
