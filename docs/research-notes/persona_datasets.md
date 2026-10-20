# Machine-readable Persona data sources for P3R (+Episode Aigis), P4G, P5R

Method note: I cloned and inspected the actual repositories (git clones on 2026-10-19) and computed counts with Python against the JSON/JS/TSV files. Counts below are computed from the files unless marked otherwise. Repo URLs are cited; file paths are relative to the repo root. GitHub REST API and raw.githubusercontent.com were blocked from this environment, so star counts were not collected; last-commit dates come from `git log -1` on the clone.

## Q1. Which open-source repos hold persona data, and what is in them?

### Takeaway
aqiu384/megaten-fusion-tool is the clear best single source: it is public-domain (Unlicense), maintained (last commit 2026-09-26), and has separate structured JSON for P3R, P3R Episode Aigis, P4G and P5R. That JSON covers personas, skills, the arcana fusion chart, special recipes, unlock conditions, DLC, inherit types, items, enemies and party personas. chinhodado/persona5_calculator (Apache-2.0) is a richer P5R-only alternative with explicit dlc/rare/max/special flags, but its last commit was 2024-04-07. arantius' calculator (Apache-2.0) only has minimal fields and has no P3R or P5R Royal data.

### Cited Findings

**1. aqiu384/megaten-fusion-tool** — [GitHub](https://github.com/aqiu384/megaten-fusion-tool)
- License: LICENSE.md is the Unlicense ("free and unencumbered software released into the public domain"). Last commit: 2026-09-26 (hash 0b207612). — [repo](https://github.com/aqiu384/megaten-fusion-tool)
- README lists supported games including "Persona 3 Reload" (/p3r/personas), "Persona 3 Reload: Episode Aigis" (/p3e/personas), "Persona 4 Golden" (/p4g/personas) and "Persona 5 Royal" (/p5r/personas). Features listed: compendium table, skill table, fusion table, normal/triple reverse and forward fusion calculators, enemy table, and "DLC Demon/Persona Settings". — [README](https://github.com/aqiu384/megaten-fusion-tool)
- Data file paths (Angular app; each game's `compendium.module.ts` imports the JSON):
  - P3R: `src/app/p3r/data/` → `demon-data.json` (194 personas), `skill-data.json` (602 skills), `fusion-chart.json`, `special-recipes.json` (22 recipes), `demon-unlocks.json`, `party-data.json` (9 party personas), `enemy-data.json`, `comp-config.json`
  - Episode Aigis: same folder, `aeg-` prefix → `aeg-demon-data.json` (194 personas, same names), `aeg-skill-data.json` (3 extra skills: Getsu-ei, Zan-ei, Weakness Boost), `aeg-party-data.json` (8: Psyche, Cerberus, Trismegistus, Isis, Juno, Kala-Nemi, Artemisia, Caesar), `aeg-enemy-data.json`, `aeg-demon-unlocks.json` (DLC only)
  - P4G: `src/app/p4/data/` → `golden-demon-data.json` (205), `skill-data.json` (467 base) + `golden-skill-data.json` (53 Golden additions/overrides), `golden-fusion-chart.json`, `special-recipes.json` (17), `inheritance-types.json`, `golden-demon-unlocks.json`, `golden-party-data.json` (7)
  - P5R: `src/app/p5/data/` → `roy-demon-data.json` (232), `skill-data.json` (378) + `roy-skill-data.json` (234 Royal overrides), `roy-fusion-chart.json`, `roy-element-chart.json` (treasure-demon rank-shift table), `roy-special-recipes.json` (32 keys, 9 of them treasure demons with empty recipes), `roy-fusion-prereqs.json`, `roy-demon-unlocks.json`, `roy-party-data.json` (10), `roy-accessories.json` (itemization skill→accessory map) — [repo](https://github.com/aqiu384/megaten-fusion-tool)
  - Vanilla P4 (`demon-data.json`, 187) and vanilla P5 (`demon-data.json`, 210) are also present. — [repo](https://github.com/aqiu384/megaten-fusion-tool)
- Persona record fields (example P3R Abaddon): `race` (arcana), `lvl`, `inherits` (inherit type key, e.g. "fireD"), `resists` (one char per element, e.g. "dd-nw--wd-"), `skills` (dict of skill → level learned; innate skills coded 0.1/0.2/0.3), `stats` [St,Ma,En,Ag,Lu], `steps` (stat growth), and for P3R `heart`/`heartlvl` (Heart Item, present on 75 of 194). — [p3r/data/demon-data.json](https://github.com/aqiu384/megaten-fusion-tool/tree/master/src/app/p3r/data)
- P5R records add `item`, `itemr` (itemize result / itemize with Rank-up or alarm variant), and `trait` on all 232. `resmods` appears on 3 of them (Legion, Michael, Red Rider). P4G records have only inherits/lvl/race/resists/skills/stats/steps. — [p5/data](https://github.com/aqiu384/megaten-fusion-tool/tree/master/src/app/p5/data)
- None of the demon-data files has a DLC, treasure or max flag. DLC status is in `*-demon-unlocks.json` (category "Downloadable Content" listing each persona and its pack, e.g. P3R "Persona 5 Set 1/2", "Persona 4 Set"). Max social link and story unlocks are listed there too (e.g. P3R "Orpheus Telos": "Max all Social Links"; P4G "Izanagi-no-Okami": "Clear True Ending"). P5R treasure-demon acquisition is in `roy-fusion-prereqs.json` (e.g. "Regent": "Recruit from Museum or Path of Chemdah"). — [repo](https://github.com/aqiu384/megaten-fusion-tool)
- `comp-config.json` per game defines arcana order, resist element order, inherit-type bitmasks (P3R has 32 inherit types such as fireA/fireD/fireL/almighty; P5R has 14 such as phys/fire/bless/curse), and resist code meanings. — [p3r/data/comp-config.json](https://github.com/aqiu384/megaten-fusion-tool/tree/master/src/app/p3r/data)
- Skill record format: compact arrays keyed by id, e.g. `{"a": ["Agi","fir","1 foe"], "b": [2,1003,40,1,1,99,0,0], "c": ["-","-","Sword 2"]}`. Fields are name, element and target; then numeric cost, power, hit, rank and similar (positional, decoded by `src/app/pq2/models/skill-importer.ts`); then effect text and an acquisition/card field. In P3R, 234 of 602 skills have a non-"-" third `c` value such as "Sword 2", "Sword J", which looks like the skill-card source. In P5R/P4G the field holds things like "Spaceport Treasure Route" or a persona name. — [p3r/data/skill-data.json](https://github.com/aqiu384/megaten-fusion-tool/tree/master/src/app/p3r/data)
- P3R skill elements breakdown: pas 249, rec 66, alm 49, sup 38, sla 24, ele 23, lig 22, dar 22, pie 22, ail 19, fir 16, ice 16, str 16, win 13, spe 7. — [p3r/data/skill-data.json](https://github.com/aqiu384/megaten-fusion-tool/tree/master/src/app/p3r/data)
- Fusion chart format: `{"races": [...], "table": [[...]]}`, a lower-triangular arcana × arcana result table. P3R has 22 arcana (Fool…Aeon); P4G 23 (adds Jester); P5R 24 (Faith, Councillor, World). — [fusion-chart.json files](https://github.com/aqiu384/megaten-fusion-tool)
- Episode Aigis vs P3R data: same 194 names. 191 entries differ, mostly in `skills` (191) and `heartlvl` (74). `lvl` differs only for Orpheus (1 → 25). — computed from [aeg-demon-data.json](https://github.com/aqiu384/megaten-fusion-tool/tree/master/src/app/p3r/data)

**2. aqiu384/megaten-database (upstream raw data)** — [GitHub](https://github.com/aqiu384/megaten-database)
- README lists Persona 3 Reload, Persona 3 Reload: Episode Aigis, Persona 4 Golden and Persona 5 Royal among supported games. Last commit 2026-09-26. — [README](https://github.com/aqiu384/megaten-database)
- Contains game-extracted tables. For P3R there are 211 file paths, e.g. `src/p3r/Content/Astrea/Battle/Tables/DatPersonaDataAsset.tsv`, `DatPersonaAffinityDataAsset.tsv`, `DatPersonaGrowthDataAsset.tsv`, `DatSkillDataAsset.tsv`, `Names/DatInheritTypeDataAsset.tsv`. For P4G/P5R there are binary dumps (`src/p345/dumps/p5r-demon-data.bin`, `p4g-skill-ranks.bin`) plus ID TSVs. There are also text docs such as `docs/p3r/inventory.md` and `docs/p5r/walkthrough-v113.md`. — [repo tree](https://github.com/aqiu384/megaten-database)
- No LICENSE file found in the tree listing. — [repo](https://github.com/aqiu384/megaten-database)

**3. chinhodado/persona5_calculator (P5 / P5R only)** — [GitHub](https://github.com/chinhodado/persona5_calculator)
- License Apache-2.0. Last commit 2024-04-07 ("Update node version"). — [repo](https://github.com/chinhodado/persona5_calculator)
- Data files in `data/`: `PersonaDataRoyal.ts/.js` (232 personas), `SkillDataRoyal.ts` (~525 skills), `ItemDataRoyal.ts` (items with type and description), `Data5Royal.ts` (rare/treasure persona list and the `rareCombosRoyal` rank-shift table), plus vanilla P5 equivalents. — [data/](https://github.com/chinhodado/persona5_calculator/tree/master/data)
- Persona fields across the file: arcana, level, inherits, elems (weak/resist/null/drain/repel per element), skills (with level), stats, trait, item, itemr, area, floor, personality, dlc, rare, max, special, note, skillCard. — [PersonaDataRoyal.ts](https://github.com/chinhodado/persona5_calculator/tree/master/data)
- Skill fields: effect, element, `personas` (persona → learn level), `fuse` (personas that can produce the skill card through itemize?), `card` (59 skills carry a skill-card source such as "Jazz 1/15 Foggy Day 50", "Network Fusion", "Fusion Mutation"). — [SkillDataRoyal.ts](https://github.com/chinhodado/persona5_calculator/tree/master/data)
- README documents P5 treasure-demon rules: rare-persona fusion shifts the result rank ±1/±2 depending on arcana; rare personas can't be fusion results; there's no triple fusion; DLC personas are skipped if not owned. It also notes a quirk: Judgement × Justice/Strength/Chariot/Death is listed in the official guide but "is actually not the case in game." — [README](https://github.com/chinhodado/persona5_calculator)
- I could not reach chinhodado P4G or P3R forks (`chinhodado/persona4_calculator`, `chinhodado/persona3reload_calculator`, `chinhodado/persona3_calculator`). git returned an auth prompt, which usually means the repo doesn't exist or is private. — (attempted git ls-remote; no source)

**4. arantius/persona-fusion-calculator** — [GitHub](https://github.com/arantius/persona-fusion-calculator)
- License Apache-2.0. Last commit 2026-01-03 (merge of PR #16). README: "A tool to help calcuate fusions in Persona 3, 4, and 5." — [repo](https://github.com/arantius/persona-fusion-calculator)
- Data files: `data3fes.js` (169), `data3portable.js` (173), `data4.js`, `data4golden.js` (205), `data5.js` (210, vanilla P5). There's no P3R and no P5 Royal file. — [repo](https://github.com/arantius/persona-fusion-calculator)
- Fields are minimal: `{arcana, level, name}` plus boolean `special`, `max` and (P3) `item`. data4golden.js has 25 max and 17 special. The header says "Derived from: https://aqiu384.github.io/megaten-fusion-tool/p4g/chart". data5.js is derived from GameFAQs FAQs 74769/74765. — [data4golden.js](https://github.com/arantius/persona-fusion-calculator)
- Fork Ashyaa/persona4-fusion-calculator (MIT) is an AngularJS app "to compute how to make a precise persona", based on arantius. Its README says the data covers Persona 5 with DLC and links a Google Sheet for rare-persona data. — [GitHub](https://github.com/Ashyaa/persona4-fusion-calculator)

**5. Squiddleton/Megaten (npm package `megaten`)** — [GitHub](https://github.com/Squiddleton/Megaten)
- MIT license. Last commit 2026-10-18. Coverage table: Persona 5 (Vanilla/Royal/Strikers) has skills, demons and party personas. Persona 4 (Vanilla/Golden) has skills, demons and party personas. Persona 3 (Vanilla/FES/Portable) has party personas only, and there's no P3R. — [README](https://github.com/Squiddleton/Megaten)
- README caveat: "not a 1:1 database of all past data. Information such as MP amounts and damage values may be adjusted to the latest mainstream release." `src/demonData.ts` entries have name, arcana, race, level, hp/mp, stats, learnset and skillPotential/inherit (the sample is SMT-style). 76 entries are tagged `game: 'p5'` and 34 `game: 'p4'`. — [src/demonData.ts](https://github.com/Squiddleton/Megaten)

**6. luyluish/persona-compendium (P3R TSV + FastAPI)** — [GitHub](https://github.com/luyluish/persona-compendium)
- BSD-3-Clause. Last commit 2026-04-28. The README says the API is "currently NOT online". Use `docs/compendium.tsv` and the `app/` .py files locally. Data is derived from aqiu384/megaten-database; images are hotlinked from megatenwiki.com. — [readme.MD](https://github.com/luyluish/persona-compendium)
- `docs/compendium.tsv`: 213 rows (192 dlc=0, 21 dlc=1). Columns: id, name, arcana, level, description (in-game lore text), image (megatenwiki URL), strength, magic, endurance, agility, luck, weak, resists, reflects, absorbs, nullifies, dlc, query. It has no skills or fusion data ("does not contain fusion possibilities, movesets nor prices"). — [docs/compendium.tsv](https://github.com/luyluish/persona-compendium)
- The 213 rows = aqiu384's 194 P3R personas + party/Episode Aigis personas (Io, Hermes, Polydeuces, Penthesilea, Lucia, Nemesis, Palladion, Castor, Cerberus, Trismegistus, Isis, Juno, Kala-Nemi, Artemisia, Caesar) and a few others (Athena, Hypnos, Medea, Moros). It also spells "Seiten Taisei" and "Arsène" where aqiu384 uses "Seiten Taisei A" and "Arsene". — computed vs [aqiu384 p3r data](https://github.com/aqiu384/megaten-fusion-tool/tree/master/src/app/p3r/data)

**7. Kaggle**
- Searching "kaggle persona 5 royal personas dataset" returned no Kaggle dataset. Results were wikis, calculators and SEO spam. — [search result example: Fandom list](https://megamitensei.fandom.com/wiki/List_of_Persona_5_Royal_Personas)

### Inferences
- For a three-game app, the practical path is to vendor aqiu384's JSON for p3r, p3e, p4g and p5r. Being public domain, it imposes no attribution or share-alike obligation, though crediting is courteous. Its compact positional skill arrays need the decoding logic in `skill-importer.ts` or a small converter.
- chinhodado's P5R data is the easiest to read (named fields, explicit dlc/rare/max/special flags, skill-card sources). It's useful for cross-validation, or for P5R if Apache-2.0 attribution is acceptable, but it's no longer actively maintained.
- Flags such as DLC, max-confidant/social-link (required for fusion) and treasure have to be derived from aqiu384's unlocks/prereqs files. They aren't on the persona record.

### Gaps
- Exact meaning of each positional number in aqiu384 skill `b` arrays was not verified; `skill-importer.ts` could not be fetched (raw.githubusercontent blocked).
- Whether P3R `c[2]` values like "Sword 2" are skill-card sources or Theurgy/Shuffle data is unconfirmed.
- No P4G-specific chinhodado-style repo was found; GitHub repo search API was unavailable from this session, so lesser-known P3R repos may exist.

## Q2. Do sources include fusion charts, special recipes, skills, skill cards, items?

### Takeaway
Yes for aqiu384 across all three games. It has arcana tables, special/multi-persona recipes, full skill lists with element, cost and power, P5R treasure-demon rank tables and P5R itemization. Skill-card info is partial and inconsistent between games. chinhodado adds richer P5R item and skill-card descriptions.

### Cited Findings
- P3R special recipes (22), e.g. "Orpheus Telos": [Thanatos, Asura, Chi You, Metatron, Helel, Messiah]; "Kohryu": [Genbu, Seiryu, Suzaku, Byakko]; "Satanael" (DLC): [Orpheus, Michael, Thanatos, Satan, Helel, Lucifer]. — [p3r/data/special-recipes.json](https://github.com/aqiu384/megaten-fusion-tool/tree/master/src/app/p3r/data)
- P4G special recipes (17), e.g. "Izanagi-no-Okami" needs a 12-persona recipe; "Yoshitsune": [Hachiman, Masakado, Hitokoto-Nushi, Okuninushi, Shiki-Ouji]. — [p4/data/special-recipes.json](https://github.com/aqiu384/megaten-fusion-tool/tree/master/src/app/p4/data)
- P5R special recipes (23 real recipes + 9 treasure demons with empty arrays), including "Izanagi-no-Okami Picaro" and "Satanael": [Arsene, Anzu, Ishtar, Satan, Lucifer, Michael]. — [p5/data/roy-special-recipes.json](https://github.com/aqiu384/megaten-fusion-tool/tree/master/src/app/p5/data)
- P5R `roy-element-chart.json` encodes the treasure-demon rank shift per arcana for 9 treasure demons (Crystal Skull … Orichalcum). chinhodado's `rareCombosRoyal` holds the same concept. — [aqiu384](https://github.com/aqiu384/megaten-fusion-tool/tree/master/src/app/p5/data); [chinhodado Data5Royal.ts](https://github.com/chinhodado/persona5_calculator/tree/master/data)
- Itemization: P5R `item`/`itemr` per persona (e.g. Abaddon → "Megaton Raid Belt" / "God's Hand Belt"), plus `roy-accessories.json` mapping accessory → skill. chinhodado `ItemDataRoyal.ts` gives item type and description (e.g. "Aid Charm": Accessory, "+Dia…"). P3R uses `heart` (Heart Item) and `heartlvl`. — [aqiu384](https://github.com/aqiu384/megaten-fusion-tool); [chinhodado](https://github.com/chinhodado/persona5_calculator/tree/master/data)
- Skill cards: chinhodado P5R `card` field on 59 skills (e.g. "Network Fusion", "Fusion Mutation", "Jazz 1/22"). In aqiu384, the P3R skill `c[2]` field is populated on 234 of 602 skills. — [chinhodado SkillDataRoyal.ts](https://github.com/chinhodado/persona5_calculator/tree/master/data); [aqiu384 p3r](https://github.com/aqiu384/megaten-fusion-tool/tree/master/src/app/p3r/data)
- Inheritance: P3R inherit types are 12-bit masks over [sla,str,pie,fir,ice,ele,win,lig,dar,ail,rec,sup] in `comp-config.json`. P4G `inheritance-types.json` has ratio tables (elems × inherit types). P5R inherit types are bitmasks over 12 elements. — [aqiu384](https://github.com/aqiu384/megaten-fusion-tool)

### Inferences
- A recommender can compute skill-inheritance eligibility directly from these masks and ratios. Building "fusion trees" needs only `fusion-chart.json` + level-sorted `demon-data.json` + `special-recipes.json` + unlocks (for max-link-gated personas).

### Gaps
- Fusion cost (yen) formulas are not in the data files. chinhodado README notes "the cost is estimated and is not accurate." — [README](https://github.com/chinhodado/persona5_calculator)
- No source checked holds a unified, cross-game skill-card availability list.

## Q3. Exact persona counts and roster overlap

### Takeaway
"Almost all personas are shared" is wrong. Using aqiu384 data with name normalization, only about 134–137 personas appear in all three games. The three-game union is about 266 (base) to 300 (incl. DLC/Picaro) distinct names. Each game has dozens of unique personas: P4G 38, P5R 34 (base). Even shared personas almost never have the same level, arcana or skill set, so per-game records are mandatory.

### Cited Findings (all computed from [aqiu384/megaten-fusion-tool](https://github.com/aqiu384/megaten-fusion-tool) data files)
- **P3R**: 194 entries in `demon-data.json` = 173 base + 21 DLC. The DLC is P5 Set 1 (Arsene, Captain Kidd, Zorro, Carmen, Goemon, Johanna, Milady, Robin Hood, Cendrillon), P5 Set 2 (Satanael, Seiten Taisei A, Mercurius, Hecate, Kamu Susano-o, Anat, Astarte, Loki A, Vanadis) and the P4 set (Izanagi, Magatsu-Izanagi, Kaguya). 22 arcana incl. Aeon (4: Ananta, Metatron, Nidhoggr, Uriel). The 173 base count matches PowerPyx's numbered list ending at 173 ("That's all of the Personas in Persona 3 Reload"). — [PowerPyx](https://www.powerpyx.com/persona-3-reload-full-persona-compendium-guide/)
- **P3R Episode Aigis**: same 194-name compendium (no new fusible personas in aqiu384's data). Learnsets and heart-item levels differ. Siliconera says you can use all Personas saved in your Compendium, via a second compendium tab. — [Siliconera](https://www.siliconera.com/can-you-use-persona-3-reload-compendium-in-episode-aigis/)
- **P4G**: 205 personas (no DLC). P4 vanilla is 187, and Golden adds 18 (Ame-no-Uzume, Baphomet, Chernobog, Gurr, Kaguya, Kingu, Kumbhanda, Kushinada-Hime, Lakshmi, Loa, Magatsu-Izanagi, Narcissus, Pale Rider, Quetzalcoatl, Raja Naga, Sati, Seiten Taisei, Take-Minakata). Arcana: Aeon (9) and Jester (9) are Golden-only, plus World (Izanagi-no-Okami). arantius' `data4golden.js` independently also has 205. — [arantius](https://github.com/arantius/persona-fusion-calculator)
- **P5R**: 232 entries = 207 base + 25 DLC/Picaro. The DLC is Orpheus, Orpheus F, Izanagi, Thanatos, Magatsu-Izanagi, Kaguya, Ariadne, Asterius, Tsukiyomi, Messiah, Izanagi-no-Okami, Athena (each with a Picaro form) plus Raoul. The 207 base includes 9 treasure demons. Royal adds 22 names over P5's 210 (e.g. Alilat, Atavaka, Byakhee, Cait Sith, Chimera, Fafnir, Hastur, Loa, Macabre, Maria, Mishaguji, Orichalcum, Tam Lin, Thunderbird, Vohu Manah). Faith arcana (9) and Councillor (8) are Royal additions. chinhodado also has 232 entries with identical names (except "Arsène" vs "Arsene"). — [chinhodado](https://github.com/chinhodado/persona5_calculator/tree/master/data)
- Conflicting count: the Fandom page's quick answer says "There are 192 Personas total available in the Persona 5 Royal compendium". Its own list contains ~261 names including Picaro variants, so that 192 figure looks unreliable. — [Fandom](https://megamitensei.fandom.com/wiki/List_of_Persona_5_Royal_Personas)
- **Overlap, base rosters (P3R 173 no DLC, P4G 205, P5R 207 no DLC; aliases normalized, e.g. Girimekhala=Girimehkala, Naga Raja=Raja Naga, Nidhoggr/Niddhoggr, Yakshini/Yaksini, Kusi/Kushi Mitama, Qitian Dasheng=Seiten Taisei, Kushinada-Hime=Kushinada, Pyro Jack=Jack-o'-Lantern, Mithra=Mithras):**
  - In all 3: **134**
  - P3R & P4G only: 12 (Baal Zebul, Ganga, Helel, Loki, Masakado, Nidhoggr, Omoikane, Samael, Sati, Saturnus, Seiten Taisei, Virtue)
  - P3R & P5R only: 18 (Bishamonten, Chi You, Chimera, Dakini, Dionysus, Hecatoncheires, Inugami, Jikokuten, Koumokuten, Mishaguji, Mitra, Naga, Nekomata, Onmoraki, Pisaca, Silky, Thunderbird, Zouchouten)
  - P4G & P5R only: 21 (Ame-no-Uzume, Andras, Anzu, Ardha, Belial, Cerberus, Fuu-Ki, Ippon-Datara, Ishtar, Isis, Kin-Ki, Kushinada, Makami, Obariyon, Ongyo-Ki, Phoenix, Queen Mab, Sraosha, Sui-Ki, Yoshitsune, Zaou-Gongen)
  - Unique to P3R: 9 (Gurulu, Houou, Messiah, Orpheus, Orpheus Telos, Queen Medb, Susano-o, Take-Mikazuchi, Thanatos)
  - Unique to P4G: 38 (e.g. Izanagi, Izanagi-no-Okami, Magatsu-Izanagi, Kaguya, Mahakala, Yatsufusa, Hachiman, Kartikeya, Yomotsu-Shikome, Pyro Jack-era names like Gdon, Ghoul, Titan, Undine, Sylph, Taotie, Taowu, Pabilsag)
  - Unique to P5R: 34 (e.g. Arsene, Satanael, Maria, Vohu Manah, Agathion, Bicorn, Kodama, Moloch, Black/Red Rider, Bugs, Byakhee, Hastur, Fafnir, and 9 treasure demons)
  - Union: **266** distinct base personas
- **Overlap incl. DLC/Picaro** (194/205/232): all 3 = 137; union = 300; unique P3R 22, P4G 34, P5R 50. Note that DLC makes some cross-game personas appear as DLC (e.g. Izanagi, Kaguya in P3R and P5R).
- Without alias normalization (exact string match), only 131 names are shared by all three, so naming differences matter. A canonical-ID mapping is needed.
- Of the 131 exact-name shared personas, only 1 has the same base level in all three games, 59 have the same arcana in all three, and 0 have identical skill sets. Examples: Abaddon is Devil (P3R) / Tower (P4G) / Judgement (P5R); Ananta is Aeon / Fortune / Councillor; Kaguya is Moon / Aeon / Moon.
- P4G's Jester arcana: Baphomet, Chernobog, Gurr, Kumbhanda, Loa, Magatsu-Izanagi, Pale Rider, Seiten Taisei, Take-Minakata. P5R Faith: Atavaka, Cu Chulainn, Maria, Okuninushi, Orichalcum, Phoenix, Siegfried, Tam Lin, Unicorn. P5R Councillor: Ananta, Decarabia, Dionysus, Kushi Mitama, Nigi Mitama, Seiryu, Vohu Manah, Yatagarasu.

### Inferences
- About 50% of the base union (134/266) is shared by all three games. "Almost all" overstates it; "about half shared, with significant per-game rosters" is accurate.
- Since level, arcana, stats and skills differ per game, the shared roster saves little data work. It mainly helps with shared assets such as names, lore and art.
- Different arcana sets (P3R 22, P4G 23 with Jester and Aeon, P5R 24 with Faith, Councillor, World) mean the fusion chart and compendium UI must be per-game.

### Gaps
- No official Atlus counts were found for P4G or P5R. Counts depend on how a source treats Picaro forms, treasure demons, DLC and party-only personas, so other sites may list different totals.
- The alias list was built by inspection and may miss a few romanization variants (e.g. "Seiten Taisei A" in P3R DLC was treated as distinct from Seiten Taisei).

## Q4. Wikis with structured data, terms of use, licensing of game data/images

### Takeaway
Megami Tensei Wiki text is CC BY-NC-SA 4.0 and Fandom text is CC BY-SA 3.0. Images on both remain Atlus' copyright (used by the wikis under claimed fair use). For a hobby or portfolio app, vendoring the public-domain aqiu384 JSON avoids wiki-license obligations. Hotlinking or bundling Atlus artwork carries copyright risk, and I found no fan-content policy from Atlus that permits it.

### Cited Findings
- Megami Tensei Wiki: text under "Attribution-NonCommercial-ShareAlike 4.0 International license (CC BY-NC-SA 4.0)". Official assets are "the copyrighted works of ATLUS Co, Ltd.", and the wiki claims fair use because its use is non-commercial, unmodified and does not affect sales. — [megatenwiki Copyrights](https://megatenwiki.com/wiki/Megami_Tensei_Wiki:Copyrights)
- Fandom: "all of the text on a wiki is licensed under the Creative Commons Attribution-Share Alike License 3.0". Images and video are not automatically CC-BY-SA. — [Fandom Help:Licensing](https://community.fandom.com/wiki/Help:Licensing)
- luyluish's P3R TSV hotlinks megatenwiki image URLs (e.g. `https://megatenwiki.com/images/b/b3/P3_Orpheus_Artwork.png`) and includes in-game description text. Its LICENSE notes "Persona and Megami Tensei are trademarks of Atlus Co., Ltd. All rights reserved to them." — [luyluish/persona-compendium](https://github.com/luyluish/persona-compendium)
- Atlus' known public guidelines in search results concern video and streaming (P5 streaming restrictions in 2017, SMT V streaming guidelines). I found no fan-site or fan-app data policy. — [Game Informer](https://gameinformer.com/b/features/archive/2017/04/05/opinion-atlus-strict-streaming-guidelines-for-persona-5-are-bad-for-consumers); [Siliconera SMT V guidelines](https://www.siliconera.com/atlus-releases-smt-v-video-and-streaming-guidelines/)

### Inferences
- Scraping megatenwiki text and redistributing it would impose NonCommercial + ShareAlike on that content. Fine for a non-commercial portfolio, but it complicates any later monetization. Fandom text would bring ShareAlike.
- Factual stats such as level, arcana and affinities are generally weaker copyright subjects than artwork and lore text. Using aqiu384's data plus your own UI, and either no official art or small attributed art without monetization, is the lowest-risk approach. This is not legal advice.
- Hotlinking wiki images may break or be blocked. Bundling official art is the riskiest part.

### Gaps
- Could not query wiki MediaWiki APIs directly (proxy blocked api.php), so no check on scraping rate limits or robots.txt was done. Fandom's general Terms of Use page failed to load.
- No Atlus/Sega fan-content policy found.

## Q5. Known data accuracy issues / differences between sources

### Takeaway
The two main P5R sources agree on all 232 names, levels, arcana and stats. They differ on 16 skill names, mostly naming conventions ("Absorb X" vs "Drain X"). Naming inconsistencies across sources (diacritics, romanization, "A"-suffixed DLC variants) are the main integration hazard. Wikis give inconsistent totals.

### Cited Findings
- Cross-check of P5R aqiu384 `roy-demon-data.json` vs chinhodado `PersonaDataRoyal.js`: 0 level mismatches, 0 arcana mismatches, 0 stat mismatches. 16 personas have differing skill sets, e.g. Abaddon "Drain Phys" (aqiu384) vs "Absorb Phys" (chinhodado), Attis "Drain Curse" vs "Absorb Curse", Chi You "Drain Psy" vs "Absorb Psy". The only name difference is "Arsene" vs "Arsène". — computed from [aqiu384](https://github.com/aqiu384/megaten-fusion-tool/tree/master/src/app/p5/data) and [chinhodado](https://github.com/chinhodado/persona5_calculator/tree/master/data)
- Naming conflicts across sources and games: P3R "Girimekhala" vs P4G/P5R "Girimehkala"; P3R "Naga Raja" vs "Raja Naga"; P4G "Niddhoggr" vs P3R "Nidhoggr"; "Yakshini" vs "Yaksini"; "Kusi Mitama" vs "Kushi Mitama"; P3R "Qitian Dasheng" vs "Seiten Taisei"; P3R DLC "Seiten Taisei A", "Loki A" (aqiu384) vs "Seiten Taisei" (luyluish TSV). — computed from [aqiu384](https://github.com/aqiu384/megaten-fusion-tool) and [luyluish](https://github.com/luyluish/persona-compendium)
- Squiddleton/Megaten states it may adjust MP and damage values "to the latest mainstream release", so it is not a per-version source. — [README](https://github.com/Squiddleton/Megaten)
- chinhodado README: the official P5 guide lists Judgement × Justice/Strength/Chariot/Death fusions that do not work in game. Rare-fusion results assume base level. — [README](https://github.com/chinhodado/persona5_calculator)
- Ashyaa fork README: rare-persona fusion uses base level, and "some recipes may vary depending on DLC ownership and Coop completion." — [Ashyaa](https://github.com/Ashyaa/persona4-fusion-calculator)
- Fandom P5R quick-answer total (192) conflicts with its own list and with code datasets (232). — [Fandom](https://megamitensei.fandom.com/wiki/List_of_Persona_5_Royal_Personas)
- aqiu384 P3R vs Episode Aigis data show different learn levels (191 of 194 entries differ) and Orpheus base level 1 vs 25. An app must pick the correct version per mode. — [aqiu384 p3r data](https://github.com/aqiu384/megaten-fusion-tool/tree/master/src/app/p3r/data)

### Inferences
- Build a canonical-ID layer (slug + per-game display name) and normalize diacritics so ownership checklists can map across games and sources.
- aqiu384's data is derived from game-file dumps in megaten-database, so it is likely the most accurate. Spot-check against in-game values or the megatenwiki before release.

### Gaps
- No independent P3R or P4G cross-source validation was done beyond the counts, because no second full-featured P3R dataset was found. P4G was only checked by count against arantius (205 vs 205).
- No issue tracker review of aqiu384 for reported data bugs (GitHub API blocked).
