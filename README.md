# നിഘണ്ടു — Saṃskṛtam–Malayalam Nighaṇṭu

A Sanskrit → Malayalam dictionary and thesaurus built from the traditional nighaṇṭus (Amarakośa, Halāyudha, Vaijayantī) and the major Sanskrit lexica, with AI-assisted Malayalam translation that is always traceable to its source.

- **Plan:** [docs/PLAN.md](docs/PLAN.md) covers sources, data model, pipeline, phases and features.
- **Status:** phase 1 is complete: all three verse nighaṇṭus, 5,644 verses, 15,868 synonym groups and 18,787 distinct headwords, every chunk independently reviewed (3,271 fixes logged). Phase 2a is 208 of 214 chunks reviewed: 8,426 full dictionary entries in `data/dictionary/` with 38,424 senses, 10,172 translated citations and 26,308 compounds and phrases.
- **Malayalam dictionaries:** Śabdatārāvalī, Datuk, Gundert, Olam and the E. K. Kurup thesaurus are integrated: 83.7% of proposed Malayalam equivalents are attested in them, and 10,898 headwords carry the Malayalam dictionaries' own definitions.
- **Licences and source list:** [docs/SOURCES.md](docs/SOURCES.md). 367,629 distinct Sanskrit headwords are available across 40 lexica.
- **Sources:** the open dataset behind [ashtadhyayi.com](https://ashtadhyayi.com) (<https://github.com/ashtadhyayi-com/data>, `kosha/`).

The Malayalam is AI-assisted and needs review by a qualified scholar before it is relied on.

## Tools

```
python3 -I tools/build_inputs.py <ashtadhyayi-com-data> work      # source -> translation chunks
python3 -I tools/validate_chunk.py work/chunks/amara-001.json work/outputs/amara-001.json
```
