# നിഘണ്ടു — Saṃskṛtam–Malayalam Nighaṇṭu

A Sanskrit → Malayalam dictionary and thesaurus built from the traditional nighaṇṭus (Amarakośa, Halāyudha, Vaijayantī) and the major Sanskrit lexica, with AI-assisted Malayalam translation that is always traceable to its source.

- **Plan:** [docs/PLAN.md](docs/PLAN.md) covers sources, data model, pipeline, phases and features.
- **Status:** phase 1 (the three verse nighaṇṭus) is 100 of 121 chunks reviewed: 4,233 verses, 13,360 synonym groups, 14,277 headwords. Phase 2a (8,681 full entries) has 39 of 214 chunks reviewed. Both paused on a usage limit and resume automatically.
- **Malayalam dictionaries:** Śabdatārāvalī, Datuk, Gundert, Olam and the E. K. Kurup thesaurus are integrated: 85.6% of proposed Malayalam equivalents are attested in them, and 9,092 headwords carry the Malayalam dictionaries' own definitions.
- **Next:** phase 2a, 8,681 full dictionary entries for the core vocabulary, is prepared and starts when phase 1 finishes.
- **Licences and source list:** [docs/SOURCES.md](docs/SOURCES.md). 367,629 distinct Sanskrit headwords are available across 40 lexica.
- **Sources:** the open dataset behind [ashtadhyayi.com](https://ashtadhyayi.com) (<https://github.com/ashtadhyayi-com/data>, `kosha/`).

The Malayalam is AI-assisted and needs review by a qualified scholar before it is relied on.

## Tools

```
python3 -I tools/build_inputs.py <ashtadhyayi-com-data> work      # source -> translation chunks
python3 -I tools/validate_chunk.py work/chunks/amara-001.json work/outputs/amara-001.json
```
