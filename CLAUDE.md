# PersonAI — Persona Fusion Recommender (P3R, P4G, P5R)

Web app that recommends Velvet Room persona fusions for Persona 3 Reload (incl. Episode Aigis), Persona 4 Golden and Persona 5 Royal. Also pitched as a CS 441 (UIUC, machine learning) project.

## What it does
- Recommends which persona to fuse next and which skills to inherit, given the player's state (level, date, owned personas, compendium, social link/confidant ranks, skill cards).
- Shows a full fusion tree (including prerequisites) for any target.
- Compendium checklist: tick manually, or drop a PC save file to auto-fill it. Unfilled entries open their fusion tree.

## Architecture decisions
- Static, client-side TypeScript web app. No backend needed for core features.
- Save files are parsed **in the browser** (ideally in a Web Worker). **Never upload saves. Read-only: never write or re-save files.**
- ML ranks candidates; a deterministic rule engine filters to fusable ones and builds trees.
- Shared interfaces, agree on these first:
  - `playerState` = { game, level, date, ownedPersonas[{id, level, skills}], compendium[], linkRanks, skillCards, dlcOwned, ngPlus }
  - Canonical persona IDs (slug) with per-game display names and aliases.

## Data
- Primary source: `aqiu384/megaten-fusion-tool` (Unlicense / public domain).
  - P3R: `src/app/p3r/data/` (Episode Aigis files use the `aeg-` prefix)
  - P4G: `src/app/p4/data/golden-*`
  - P5R: `src/app/p5/data/roy-*`
  - Files: demon-data, skill-data, fusion-chart, special-recipes, demon-unlocks, comp-config (+ P5R roy-element-chart for treasure demons).
  - Skill records are positional arrays; decode with the repo's `skill-importer.ts` logic.
  - DLC / max-link / treasure flags are NOT on persona records; derive from unlock/prereq files.
- Rosters overlap far less than expected: ~134 of 266 base personas are in all three games, and shared personas still differ in level, arcana and skills. **Keep per-game data**, joined through canonical IDs.
- Watch name variants: Arsene/Arsène, Nidhoggr/Niddhoggr, Naga Raja/Raja Naga, Qitian Dasheng/Seiten Taisei, "Drain X" vs "Absorb X".
- Cross-check source for P5R: `chinhodado/persona5_calculator` (Apache-2.0).

## Save parsing (PC only; consoles not practical)
- **P3R**: port `Luckyseer/p3r-save-editor` (MIT, browser JS). UE4 GVAS; Steam saves XOR + bit-swap obfuscated. SaveGameVersion 2 shifts indices by +4. Episode Aigis uses a different save class.
- **P4G**: unencrypted, fixed size 0x34D3D. Offsets from `fendevel/P4G-Save-Tool` (MIT, 2016). Compendium at 0x25D8 (249 × 48 bytes). **Offsets unverified on post-Jan-2023 PC saves — test first.**
- **P5R**: AES-256-CBC (public key, zero padding → use `@noble/ciphers` or `aes-js`, not WebCrypto) then zlib (`DecompressionStream("deflate")`). Offsets from `j0nnyDiGITAL/change-of-heart` (MIT; young, AI-assisted, several offset fixes) — verify. Compendium flags 0x09973, records 0x04270 (mirrors at 0x21E83 / 0x1C780 — use as sanity check). Reject version 0x2D (PS4-converted) saves.
- **Game Pass**: files have GUID names in `%LOCALAPPDATA%\Packages\...\SystemAppData\wgs\`. Detect by content (magic bytes / exact size), not filename.
- Always: validate magic/version, sanity-check values, fall back to the manual checklist on failure.
- Full details: `docs/research-notes/p3r_save_files.md`, `p4g_save_files.md`, `p5r_save_files.md`.

## Fusion rules (per game; see docs/research-notes/fusion_mechanics.md)
- Normal fusion: arcana chart → first persona in that arcana at or above the average level (+1); same-arcana goes down.
- Can't fuse above protagonist level (except P5R Strength rank 10). Ultimate personas need the arcana's link at rank 10.
- P3R: 2-persona + special fusion only. P4G: also triangle and 4–6 persona fusions (from July 10). P5R: no 3-way; treasure demons shift ranks based on current level; Itemization turns personas into skill cards.
- Inheritance: per-persona inherit-type bans elements; slot count depends on total ingredient skills. P3R's slot table is undocumented — mark as an assumption.
- Summon costs are unknown for all games; label yen figures as estimates.
- Random mechanics (accidents, P5R Fusion Alarm, Network Fusion) stay out of deterministic trees.

## ML (CS 441)
- Task: rank target personas (+ predict skill sets) for a player state.
- Baseline: kNN / most-popular-at-level. Proposed: LightGBM LambdaRank + multi-label skill classifier, with rule-engine filtering.
- Metrics: hit rate@5, NDCG@5; precision/recall for skills.
- Data: community builds (labeled) + donated save files (consecutive slots give "state → next fusion" labels). Hold out by source and game stage.

## Licensing
- Credit MIT/Apache sources in the README. Treat LGPL (rirurin) and unlicensed repos as reference only.
- No bundled or hotlinked official Atlus art. Add a "not affiliated with SEGA/Atlus" notice.

## Layout
- `frontend/` — Vite + React + TS app. Imports game data via `@data/<game>/...` (aliased to `data/games/`).
- `data/raw/` — vendored upstream files (don't edit). `data/games/{p3r,p3r-aigis,p4g,p5r}/` — generated by `node scripts/build-data.mjs` (don't hand-edit). `data/canonical/` — cross-game persona IDs. See `data/README.md`.
- `ml/` — Python for the CS 441 models; reads `data/games/*` (JSON or `compendium.csv`).

## Docs
- `docs/feasibility-report.md` — full research report
- `docs/plan.md` — roadmap, roadblocks, team split, data collection
- `docs/research-notes/` — detailed sourced notes
