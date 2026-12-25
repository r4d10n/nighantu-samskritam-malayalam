# നിഘണ്ടു — Saṃskṛtam–Malayalam Nighaṇṭu

A Sanskrit → Malayalam dictionary and thesaurus built from the traditional nighaṇṭus (Amarakośa, Halāyudha, Vaijayantī) and the major Sanskrit lexica, with AI-assisted Malayalam translation that is always traceable to its source.

- **Plan:** [docs/PLAN.md](docs/PLAN.md) covers sources, data model, pipeline, phases and features.
- **Status:** phase 1 (the three verse nighaṇṭus: 5,644 verses, 15,868 synonym groups, about 42,000 word entries) is in progress.
- **Next:** phase 2a, 8,681 full dictionary entries for the core vocabulary, is prepared and starts when phase 1 finishes.
- **Licences and source list:** [docs/SOURCES.md](docs/SOURCES.md). 367,629 distinct Sanskrit headwords are available across 40 lexica.
- **Sources:** the open dataset behind [ashtadhyayi.com](https://ashtadhyayi.com) (<https://github.com/ashtadhyayi-com/data>, `kosha/`).

The Malayalam is AI-assisted and needs review by a qualified scholar before it is relied on.

## Tools

```
python3 -I tools/build_inputs.py <ashtadhyayi-com-data> work      # source -> translation chunks
python3 -I tools/validate_chunk.py work/chunks/amara-001.json work/outputs/amara-001.json
```
