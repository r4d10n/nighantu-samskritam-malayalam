# Work in progress: unfinished, do not merge as is

Snapshot taken 2027-01-01, after processing was stopped at 15:00 UTC.

- `work.tar.zst`: the whole `work/` folder (source chunks, drafts, review logs, fixes). Restore from the repository root with `tar -I zstd -xf wip/work.tar.zst`. Rebuild `work/mlcache` with `tools/mlcheck.py build` after extracting `sources/malayalam/`.
- `p2status.json`: state of each phase 2 chunk before the last run. `lane-c-done.json`: results of that run.
- `*-lane.js`, `entries-lane-c.js`: the agent workflow scripts. They contain absolute paths from the original session.

## Phase 2b (chunks e-0215 to e-0726)

| Chunks | State |
|---|---|
| 181 | reviewed and already on `main` |
| 155 | translated but **not fully reviewed**; 2 were reviewed and still fail a check |
| 176 | still to translate (34 have a partial draft) |

`*.review-partial.json` marks a review that was cut off or did not pass. Redo it, and treat that chunk's output as possibly half-edited.
The attested-word pass over chunks e-0001 to e-0214 has not started.

## Packaging

`web/`, `tools/export.py`, `tools/lookup.py` and `tools/nighantu_common.py` are **untested**. `docs/API.md`, `web/README.md` and the deploy settings are missing. `web/dist/` and `exports/` are generated and not committed.
