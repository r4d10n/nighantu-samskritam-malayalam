# നിഘണ്ടു — Saṃskṛtam–Malayalam Nighaṇṭu

A Sanskrit → Malayalam dictionary and thesaurus built from the traditional nighaṇṭus (Amarakośa, Halāyudha, Vaijayantī) and the major Sanskrit lexica, with AI-assisted Malayalam translation that is always traceable to its source.

- **Plan:** [docs/PLAN.md](docs/PLAN.md) covers sources, data model, pipeline, phases and features.
- **Status:** phase 1 is complete: all three verse nighaṇṭus, 5,644 verses, 15,868 synonym groups and 18,787 distinct headwords, every chunk independently reviewed (3,271 fixes logged). Phase 2a (the 8,681 core Apte entries) is complete, and phase 2b (the remaining 23,039 Apte entries) is partly done. `data/dictionary/` holds 16,825 independently reviewed full entries with 56,446 senses, 15,661 translated citations and 28,671 compounds and phrases. Entries from phase 2b use only Malayalam equivalents attested in the dictionaries below; those from phase 2a have not been through that pass yet.
- **Malayalam dictionaries:** Śabdatārāvalī, Datuk, Gundert, Olam and the E. K. Kurup thesaurus are integrated: 83.7% of proposed Malayalam equivalents are attested in them, and 10,898 headwords carry the Malayalam dictionaries' own definitions.
- **Licences and source list:** [docs/SOURCES.md](docs/SOURCES.md). 367,629 distinct Sanskrit headwords are available across 40 lexica.
- **Sources:** the open dataset behind [ashtadhyayi.com](https://ashtadhyayi.com) (<https://github.com/ashtadhyayi-com/data>, `kosha/`).

The Malayalam is AI-assisted and needs review by a qualified scholar before it is relied on.

## Tools

```
python3 -I tools/build_inputs.py <ashtadhyayi-com-data> work      # source -> translation chunks
python3 -I tools/validate_chunk.py work/chunks/amara-001.json work/outputs/amara-001.json
```
