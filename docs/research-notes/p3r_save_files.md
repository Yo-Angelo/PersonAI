# Persona 3 Reload (PC) Save File Format & Client-Side Parsing Feasibility

Research date: 2026-10-19. Method: web search plus cloning and reading the source of the main open-source P3R save tools (repos listed below were cloned and their code read directly; "confirmed" below means "confirmed in source code", not tested against a real save file by me; I had no sample save).

Repos inspected (clone date 2026-10-19):
- Luckyseer/p3r-save-editor ("P3R Save Lab"): browser-based JS editor, MIT, last commit 2026-10-11 — https://github.com/Luckyseer/p3r-save-editor (hosted at https://luckyseer.github.io/p3r-save-editor/)
- HonestDh/p3r-save-editor: Python/Tkinter, MIT, last commit 2026-09-20 — https://github.com/HonestDh/p3r-save-editor
- illusionyy (illusion0001)/P3R-Save-EnDecryptor: C, MIT, last commit 2024-02-29 — https://github.com/illusionyy/P3R-Save-EnDecryptor
- camohiddendj/P3RCrypt (dev-camo): Go CLI, MIT, single commit 2024-02-09 — https://github.com/camohiddendj/P3RCrypt
- RealDarkCraft/persona-3-reload-save-editor: Python CLI, no LICENSE file, last commit 2024-10-18, self-declared outdated — https://github.com/RealDarkCraft/persona-3-reload-save-editor
- Hertzeil/p3rse: Python CLI fork of RealDarkCraft, last commit 2025-07-06 — https://github.com/Hertzeil/p3rse
- rirurin/p3rpc.nativetypes: C# native struct definitions for P3R modding, LGPL-3.0, last commit 2026-06-21 — https://github.com/rirurin/p3rpc.nativetypes

## Where are P3R PC saves stored, what format, and how are they encrypted? Do Steam and Game Pass differ?

### Takeaway
Steam saves are `SaveDataNNN.sav` in `%APPDATA%\SEGA\P3R\Steam\<SteamID64>\`. They are standard Unreal Engine 4.27 GVAS files obfuscated with a trivial, fully known scheme: a repeating 31-byte XOR key `ae5zeitaix1joowooNgie3fahP5Ohph` plus a fixed bit swap. There is no compression and no checksum. Microsoft Store/Game Pass saves are reportedly the same GVAS data unencrypted, but they sit inside the Xbox "wgs" container store with opaque file names, which makes them much harder for users to find.

### Cited Findings
- **Steam path (confirmed in two places):** Steam Cloud root is WinAppDataRoaming, path `SEGA/P3R/Steam/{64BitSteamID}`, file pattern `SaveData*.sav`, quota 550 MiB, max 55 files. SteamDB says this path is inferred from the config — [SteamDB UFS](https://steamdb.info/app/2161700/ufs/). The Luckyseer README gives `%APPDATA%\SEGA\P3R\Steam\<Steam account number>\SaveDataNNN.sav` and says "each numbered file corresponds to a game save slot" — [Luckyseer README](https://github.com/Luckyseer/p3r-save-editor)
- **Steam Deck / Linux (Proton):** `<Steam-folder>/steamapps/compatdata/2161700/pfx/` — [P3RCrypt README](https://github.com/camohiddendj/P3RCrypt)
- **Game Pass / Microsoft Store path:** `%LOCALAPPDATA%\Packages\SEGAofAmericaInc.L0cb6b3aea_s751p9cej88mt\SystemAppData\wgs\<user-id>\` — [P3RCrypt README](https://github.com/camohiddendj/P3RCrypt); the same path is quoted in [Steam forum thread](https://steamcommunity.com/discussions/forum/1/4202490036012213983)
- **Steam vs Microsoft Store:** "Save files for Persona 3 Reload are unencrypted on the Microsoft Store version of the game, but encrypted on the Steam version." The decrypt command is described as producing a file "allowing it to be used on Xbox/Game Pass" — [P3RCrypt cmd/root.go & decrypt.go](https://github.com/camohiddendj/P3RCrypt)
- **Conflicting report:** a Steam forum user said Game Pass files "look encrypted". Another user (zoogies) said the tool seemed to work only Steam→Game Pass. Still, a user (Kazama) reported that encrypting a wgs file with `p3r-save encrypt` and renaming it `SaveData00X.sav` loaded fine on Steam (achievements and playtime did not carry over). Thread locked 2025-10-05 — [Steam forum thread](https://steamcommunity.com/discussions/forum/1/4202490036012213983). The successful transfer supports "Game Pass = plain GVAS". The "looks encrypted" comment may just mean the opaque container file names.
- **GPSaveConverter** (GPL-3.0) helps locate and rename Game Pass wgs files. P3RCrypt recommends it for "figuring out the proper names" — [P3RCrypt README](https://github.com/camohiddendj/P3RCrypt); [GPSaveConverter](https://github.com/Fr33dan/GPSaveConverter). Its README does not list P3R specifically.
- **Encryption algorithm (confirmed in source, three independent implementations agree):** key = ASCII `"ae5zeitaix1joowooNgie3fahP5Ohph"` (31 bytes), indexed by absolute file offset `i % 31`.
  - Decrypt: `b = data ^ key; out = ((b>>4)&3) | ((b&3)<<4) | (b&0xCC)`, which swaps bit pair 0–1 with bit pair 4–5.
  - Encrypt: permute first, then XOR.
  - The C source comments give the game binary addresses the routine was lifted from (0x14106A7D0 / 0x14106A7F0).
  - Sources: [illusionyy main.c](https://github.com/illusionyy/P3R-Save-EnDecryptor/blob/main/main.c), [P3RCrypt cmd/decrypt.go](https://github.com/camohiddendj/P3RCrypt), [Luckyseer js/steam-crypto.js + js/constants.js](https://github.com/Luckyseer/p3r-save-editor)
- **Magic bytes:** an encrypted Steam save starts with `15 00 65 0B` (uint32 LE 0x0B650015). A decrypted save starts with `GVAS` (0x53415647). Tools auto-detect on this — [illusionyy main.c](https://github.com/illusionyy/P3R-Save-EnDecryptor/blob/main/main.c); [Luckyseer js/constants.js](https://github.com/Luckyseer/p3r-save-editor)
- **No compression, no checksum (confirmed indirectly):** every tool maps the whole file byte for byte, so output size equals input size. No tool computes or patches any hash or CRC, and edited saves reportedly load in game — [illusionyy main.c](https://github.com/illusionyy/P3R-Save-EnDecryptor/blob/main/main.c); [Luckyseer js/steam-crypto.js](https://github.com/Luckyseer/p3r-save-editor)
- **GVAS header:** UE 4.27.2, branch `++UE4+Release-4.27`, package version 522, SaveGame class `/Script/xrd777.XRD777SaveGame`. The test fixture uses save_game_version 2 — [HonestDh tests/test_codec.py & README](https://github.com/HonestDh/p3r-save-editor)
- **Two save layouts:** some saves shift all gameplay indices by +4. **Correction (2026-12-11, tested on 86 real saves):** `SaveGameVersion` does not tell them apart. It reads 2 in every save; our Episode Aigis saves are shifted and our main-game saves are not. Detect the shift from the compendium records (ID equals slot) instead. The tools tie it to the version: Luckyseer handles this with `VERSION_INDEX_OFFSET = {1:0, 2:4}`. RealDarkCraft warns "recent saves seem to have +4 for each id". Hertzeil auto-handles the offset based on Steam build 17964130 — [Luckyseer js/constants.js](https://github.com/Luckyseer/p3r-save-editor); [RealDarkCraft README](https://github.com/RealDarkCraft/persona-3-reload-save-editor); [Hertzeil README](https://github.com/Hertzeil/p3rse)

### Inferences
- Decrypting is roughly 10 lines of JS and takes milliseconds in a browser.
- The key is already public in several MIT-licensed repos, so shipping it raises no extra secrecy issue. Whether redistributing it is legally fine is an ATLUS/SEGA ToS question, not a technical one.
- The obfuscation is position-dependent, so the whole file must be decrypted from offset 0. You cannot decrypt a slice on its own.
- Game Pass users would need to find the right file under `wgs\<id>\<container-guid>\`. Those files have GUID-like names, not `SaveDataNNN.sav`. This is general knowledge about the Xbox wgs format, not confirmed for P3R. The UX answer is "auto-detect by magic bytes": accept any file, then check for `GVAS` or `15 00 65 0B`.

### Gaps
- Exact Game Pass file names and the `containers.index` layout for P3R were not documented in any source found.
- Typical save file size is not stated in any source. Steam's 550 MiB / 55-file quota is only a ceiling, not a typical size.
- Whether other save-like files exist (e.g., a system/settings save) is not documented. Only `SaveData*.sav` is in the Steam Cloud pattern.
- PCGamingWiki could not be fetched (fetch error).

## What existing save editors/parsers exist, what do they map, and under what licenses?

### Takeaway
A mature, MIT-licensed, fully client-side JavaScript parser already exists: Luckyseer's "P3R Save Lab", updated 2026-10-11. It reads compendium registrations, the 12-slot persona stock (ID, level, EXP, stats, 8 skills), inventory including skill cards, social stats, social link ranks, yen, date/time, and protagonist level. It supports Episode Aigis saves. It is the best reference implementation by far, and its data tables can be reused under MIT with attribution.

### Cited Findings
- **Luckyseer "P3R Save Lab"** — browser app ("The selected file stays in the browser"; "static site with no account, analytics, upload service, or runtime network dependency").
  - Supports Steam `SaveDataNNN.sav` (read/write), "supported decrypted P3R save" (read/write), and Episode Aigis saves.
  - Editable/readable: inventory (9 categories), protagonist name, yen, play time, difficulty, combat formation, party HP/SP/level/EXP/skills, the 12 carried persona slots (level, EXP, stats, skills), Velvet Room Compendium registrations, social stat points, Social Link ranks.
  - MIT ("Copyright (c) 2026 P3R Save Lab contributors"), last commit 2026-10-11 ("Initialize unlocked Personas with level-appropriate experience").
  - Credits: illusionyy (encryption), Hertzeil/p3rse (offsets), rirurin/p3rpc.nativetypes (native layout), aqiu384/megaten-database (persona/item data), aqiu384/megaten-fusion-tool (party skills).
  - Sources: [README](https://github.com/Luckyseer/p3r-save-editor), [index.html credits line](https://github.com/Luckyseer/p3r-save-editor/blob/main/index.html)
  - Code layout: `js/steam-crypto.js`, `js/gvas-save.js`, `js/compendium.js`, `js/persona-stock.js`, `js/persona-entry.js`, `js/persona-skills.js`, `js/inventory.js`, `js/core-values.js`, `js/constants.js`. Data: `data/personas.json` (194 entries), `data/personas-episode-aigis.json` (194), `data/skills.json` (333), `data/items.json` (4,352), `data/items-episode-aigis.json`.
- **HonestDh/p3r-save-editor** — Python 3.10+ stdlib-only Tkinter GUI.
  - Has a full GVAS tree reader/writer (`p3r_gvas.py`) and an obfuscation codec (`p3r_codec.py`, unit-tested).
  - Field tables: `p3r_fields.py`. Persona/compendium/inventory views: `p3r_data.py`.
  - Exports decoded GVAS and JSON dumps.
  - Maps money, social stats, 22 social links, difficulty, party level/HP/SP/EXP for 10 members, formation, 9 item categories, 12-slot persona stock (5 stats, 8 skills), compendium (194 personas), and raw `SaveDataArea` access.
  - MIT, last commit 2026-09-20. Credits Luckyseer, illusionyy, and afkaf/Python-GVAS-JSON-Converter. Steam/PC only.
  - Source: [HonestDh README](https://github.com/HonestDh/p3r-save-editor)
- **illusionyy/P3R-Save-EnDecryptor** — C (MSVC/Windows), encrypt/decrypt only, MIT, "Build 15" release referenced by users, last commit 2024-02-29 — [repo](https://github.com/illusionyy/P3R-Save-EnDecryptor), [Release Build 15](https://github.com/illusionyy/P3R-Save-EnDecryptor/releases/tag/build-15)
- **camohiddendj/P3RCrypt** — Go/Cobra encrypt/decrypt CLI, MIT, aimed at Steam↔Microsoft Store transfer, one commit (2024-02-09) — [repo](https://github.com/camohiddendj/P3RCrypt)
- **RealDarkCraft/persona-3-reload-save-editor** — Python CLI built on afkaf's GVAS→JSON converter.
  - Edits money, names, MC/Yukari/Junpei stats, playtime, social rank, and position.
  - README banner: "SAVES ID FOR THE GAME SEEM TO HAVE CHANGED SO DONT USE THIS TOOL". No license file.
  - Source: [repo](https://github.com/RealDarkCraft/persona-3-reload-save-editor)
- **Hertzeil/p3rse** — fork of the above with a handler for the +4 offset. Field indices are in `P3REditor/p3rpaddings.py`, e.g. money 7257, playtime 12832, academics 5352, charm 5354, courage 5356, social links 5300–5342. Last commit 2025-07-06 — [repo](https://github.com/Hertzeil/p3rse)
- **rirurin/p3rpc.nativetypes** — C# struct layouts of the game's `UGlobalWork` in memory, including the SaveDataArea block IDs:
  - 10050_1 ActiveCharacters, 10051_1 ItemBag, 10052_1 Money, 10053_1 Personas[464], 10030_1 Calendar, 10061_4 CharacterName.
  - `FDatUnitPersonaEntry` (0x30 bytes): Flags, Id, Level, Experience, Skills[8] at 0xC, Str/Mag/End/Agi/Luk at 0x1C–0x20.
  - LGPL-3.0, last commit 2026-06-21.
  - Source: [Xrd777.cs](https://github.com/rirurin/p3rpc.nativetypes/blob/master/p3rpc.nativetypes.Interfaces/Xrd777.cs)
- I found no P3R save editor or parser on Nexus Mods. The top Nexus result for "save editor" was an unrelated content mod (Femc Reloaded Project) — [Nexus mod 60](https://www.nexusmods.com/persona3reload/mods/60). I found no evidence that `uesave-rs` is used or tested for P3R (search turned up nothing).

### Inferences
- For a web app, the fastest path is to port or reuse Luckyseer's read-only modules: `steam-crypto.js`, `gvas-save.js`, `compendium.js`, `persona-stock.js`, `persona-entry.js`, `persona-skills.js`, `inventory.js`, `core-values.js`, `constants.js`, plus `data/*.json`. They are ES modules with no dependencies.
- MIT allows reuse with the copyright notice retained.
- rirurin's LGPL types are a reference only. Reading struct offsets from them does not pull LGPL obligations into a JS app, but copying code verbatim would need care.
- Cheat Engine tables were not researched in depth. They would be memory-based (live process), not save-based, so they are irrelevant for a drop-a-file website.

### Gaps
- I did not test any tool on a real save, so I can't independently confirm correctness. Luckyseer comments say bases were "verified against three real Steam SaveGameVersion 2 files".
- I did not verify whether Luckyseer has explicitly tested Game Pass/decrypted saves beyond accepting GVAS-magic input.

## Which player data is stored, and where (compendium, persona stock, skills, skill cards, social data, date, money, Theurgy)?

### Takeaway
Nearly everything a fusion recommender needs lives in one sparse `SaveDataArea` UInt32 array inside the GVAS file, at known indices.
- Compendium: 464 × 12-word persona records.
- Persona stock: 12 × 12-word records.
- Skill cards: byte counters in the ItemBag.
- Social stats and social links: fixed words.
- Money: a fixed word.
- Date, time, player level, difficulty: readable from a named GVAS header struct.

Theurgy gauge is not mapped by any tool found.

### Cited Findings
- **Container structure (confirmed in Luckyseer `gvas-save.js`):**
  - Gameplay data is a UE static array named `SaveDataArea` of type `UInt32Property`. Each non-zero element is serialized as its own property tag: FString name, FString type, uint32 size=4, uint32 ArrayIndex, 1 byte 0x00, uint32 value.
  - Zero-valued elements are absent, which makes the array "sparse". Luckyseer reads it by byte-pattern scanning for the tag prefix and requires at least 100 records, strictly sorted indexes, and no duplicates.
  - A `SaveDataHeadder` [sic] StructProperty precedes it and holds `SaveSlotName`, `FirstName`/`LastName` (Int8Property per character), `Month`, `Day`, `Week` (enum), `TimeZone` (enum), `PlayerLevel` (UInt32), `Difficulty` (UInt16), and `PlayTime` (UInt32, 30 ticks per second).
  - Source: [Luckyseer js/gvas-save.js](https://github.com/Luckyseer/p3r-save-editor/blob/main/js/gvas-save.js). Corroborated by HonestDh: "`SaveDataArea` is a sparse `UInt32Property` array with numeric indices… All gameplay values are stored in this single array" — [HonestDh README](https://github.com/HonestDh/p3r-save-editor)
- **Compendium (confirmed):**
  - Block 10053_1 is "an array of 464 FDatUnitPersonaEntry records. Each record is 0x30 bytes (12 words), and the Persona ID is its array slot".
  - `COMPENDIUM_BASE = 7261` (+4 in shifted saves; see the correction above).
  - An entry is registered iff `entry.id === personaId && (flags & 0x0001)`. The registered entry also stores the registered level, EXP, stats, and skills. This is what the in-game summon menu uses.
  - Source: [Luckyseer js/constants.js & js/compendium.js](https://github.com/Luckyseer/p3r-save-editor). The struct matches rirurin's `Personas[464]; // 10053_1` — [Xrd777.cs](https://github.com/rirurin/p3rpc.nativetypes/blob/master/p3rpc.nativetypes.Interfaces/Xrd777.cs)
- **Persona record layout (confirmed, 12 uint32 words):**
  - w0 = (id<<16) | flags
  - w1 low16 = level
  - w2 = cumulative EXP
  - w3–w6 = 8 uint16 skill IDs (low half first)
  - w7 = Str | Mag<<8 | End<<16 | Agi<<24
  - w8 low byte = Luck
  - Source: [Luckyseer js/persona-entry.js, js/persona-skills.js](https://github.com/Luckyseer/p3r-save-editor). The C# struct also shows extra stat arrays at 0x21 and 0x26 (`GetParamTotal` sums three bytes per stat, capped at 99). These are likely incense/bonus stat increments. Luckyseer reads base stats only — [Xrd777.cs FDatUnitPersonaEntry](https://github.com/rirurin/p3rpc.nativetypes/blob/master/p3rpc.nativetypes.Interfaces/Xrd777.cs)
- **Protagonist persona stock (confirmed):** `PERSONA_STOCK_BASE = 13086`, 12 slots × 12 words. In Episode Aigis, Aigis's stock base is 18718 — [Luckyseer js/constants.js, js/persona-stock.js](https://github.com/Luckyseer/p3r-save-editor)
- **Protagonist level/HP/SP/EXP:** indices 13074 / 13070 / 13071 / 13075. Other party members are at 13246 + n×176 — [Luckyseer js/constants.js](https://github.com/Luckyseer/p3r-save-editor); same values in [Hertzeil p3rpaddings.py](https://github.com/Hertzeil/p3rse). The header also exposes `PlayerLevel` directly — [Luckyseer js/gvas-save.js](https://github.com/Luckyseer/p3r-save-editor/blob/main/js/gvas-save.js)
- **Social stats:** raw points at Academics 5352, Charm 5354, Courage 5356. Rank thresholds come from `HeroParameterDataAsset`:
  - Academics: 0/20/55/100/155/230 → Slacker…Genius
  - Charm: 0/15/30/45/70/100 → Plain…Charismatic
  - Courage: 0/15/30/45/60/80 → Timid…Badass
  - Source: [Luckyseer js/constants.js](https://github.com/Luckyseer/p3r-save-editor)
- **Social Links:** 22 links at indices 5300–5342 (step 2), Fool (SEES) through Aeon (Aigis). Rank = `word & 0xFF` — [Luckyseer js/constants.js, js/core-values.js](https://github.com/Luckyseer/p3r-save-editor). Hertzeil's table matches — [p3rpaddings.py](https://github.com/Hertzeil/p3rse)
- **Money:** index 7257. Play time: index 12832 — [Luckyseer js/constants.js](https://github.com/Luckyseer/p3r-save-editor)
- **Inventory / skill cards (confirmed):**
  - ItemBag base index is 5368, or 5372 in shifted saves. Quantities are 1 byte per item, and the max editable quantity is 99.
  - Item ID = (category << 12) | localId. Category 7 = Skill Cards, at byte offset 0x1700, size 1024. Example: Agi skill card is item 28673 (0x7001).
  - `items.json` contains 285 non-unused skill-card items.
  - Source: [Luckyseer js/inventory.js, js/constants.js, data/items.json](https://github.com/Luckyseer/p3r-save-editor)
- **In-game date:** the header has Month/Day/Week/TimeZone — [Luckyseer js/gvas-save.js](https://github.com/Luckyseer/p3r-save-editor/blob/main/js/gvas-save.js). The gameplay struct `Calendar` (block 10030_1) has `DaysSinceApril1`, `TimeOfDay`, `NextTimeskipDay`, `NextTimeskipTime` — [Xrd777.cs](https://github.com/rirurin/p3rpc.nativetypes/blob/master/p3rpc.nativetypes.Interfaces/Xrd777.cs)
- **Difficulty:** in the header (UInt16) and as a one-hot flag in word 384, mask 0x3E000. Values: Peaceful/Easy/Normal/Hard/Merciless — [Luckyseer js/constants.js](https://github.com/Luckyseer/p3r-save-editor)
- **Theurgy:** no tool maps the Theurgy gauge. The only mentions are UI pointers (`pUITheurgia`) in rirurin's types and a Luckyseer UI note that locking compendium entries "may affect … Theurgy availability" — [Xrd777.cs](https://github.com/rirurin/p3rpc.nativetypes/blob/master/p3rpc.nativetypes.Interfaces/Xrd777.cs); [Luckyseer index.html](https://github.com/Luckyseer/p3r-save-editor/blob/main/index.html)
- **ID → name tables:**
  - `personas.json`: 194 entries with id, name, arcana, base level, base stats, base skills, and a `dlc` flag. IDs range 35–320.
  - 21 DLC personas are flagged: the P5R/P4G crossovers, e.g. Arsene, Izanagi, Magatsu-Izanagi, Kaguya, Satanael, Vanadis.
  - `skills.json`: 333 skills, ids 10–897. Mutation-only skills (864 Almighty Amp, 866 Magic Mastery) and navigator skills (245–250) are listed separately in constants.js.
  - Persona and item data are derived from aqiu384/megaten-database.
  - Source: [Luckyseer data/ & js/constants.js](https://github.com/Luckyseer/p3r-save-editor)

### Inferences
- **For (a) compendium:** iterate the 194 known persona IDs, read 12 words at `7261 + shift + id*12`, and check the id match and flag bit 0. The registered level, stats, and skills are useful for summon cost and inherited skill display.
- **For (b):** level, social stats, social links, money, date, stock (with skills), and skill-card counts are all directly readable.
- A recommender could also infer Theurgy-relevant facts (e.g., which personas are held) but not the gauge value.
- The `megaten-fusion-tool` repo (aqiu384) is the natural companion for fusion recipes, because the save editor's IDs/names were sourced from its sibling database. That helps keep names consistent.
- Treat social link rank semantics with care: `& 0xFF` gives rank, but the upper bits may hold other state (e.g., reversed/romance flags). That's speculative.

### Gaps
- Theurgy gauge offset is unknown/undocumented.
- Persona "flags" bits beyond 0x0001 (e.g., new/DLC markers) are undocumented.
- Calendar block 10030_1's SaveDataArea index is not given as a numeric index in any tool. The header's Month/Day is the practical source.
- Social link "reversed/broken" state and romance flags are not mapped.
- Max SP/HP and the party members' personas beyond the protagonist's stock are partially mapped (Luckyseer maps party persona skills).

## Can it be parsed entirely in the browser? What are the pitfalls (game updates, DLC, Episode Aigis)?

### Takeaway
Yes. This is proven by an existing working static site (Luckyseer P3R Save Lab) that does decrypt + parse + edit entirely client-side in vanilla JS with `Uint8Array`/`DataView`. No WASM is needed.

The main pitfalls:
- the two save layouts (+4 index shift, not indicated by the version field)
- Episode Aigis using a different SaveGame class and its own persona base levels and stock location
- DLC personas
- hard-coded index offsets that could shift again with future patches

### Cited Findings
- Luckyseer is a static GitHub Pages site. "The selected file stays in the browser and the original file is never changed." It has no runtime network dependency — [Luckyseer README](https://github.com/Luckyseer/p3r-save-editor)
- **Version handling:** only `SaveGameVersion` 1 and 2 are accepted (`SUPPORTED_VERSIONS = new Set([1, 2])`). Others throw "Unsupported save version" — [Luckyseer js/constants.js, js/gvas-save.js](https://github.com/Luckyseer/p3r-save-editor). A historic game update shifted all IDs by +4 and broke the RealDarkCraft tool — [RealDarkCraft README](https://github.com/RealDarkCraft/persona-3-reload-save-editor)
- **Episode Aigis (confirmed):**
  - Same GVAS/SaveDataArea container but a different class, `/Script/xrd777.AstreaSaveGame`. Playable Aigis (id 12) and Metis (id 11) have separate unit records, and Aigis's persona stock is at 18718.
  - Episode Aigis uses its own persona/item tables. Only Orpheus differs in base level in the shipped data (1 vs 25).
  - Luckyseer's Episode Aigis support covers inventory, yen, play time, difficulty, Aigis's carried personas, Compendium, and party HP/SP/level/EXP. Social editing is "not available for Episode Aigis".
  - Sources: [Luckyseer js/constants.js & README](https://github.com/Luckyseer/p3r-save-editor)
- **DLC personas:** 21 personas carry `dlc: true`. The UI warns "DLC entries should only be used when that content is owned" — [Luckyseer data/personas.json, index.html](https://github.com/Luckyseer/p3r-save-editor/blob/main/index.html)
- **Fragility signals:** Luckyseer's ItemBag comment says the serialized bag "begins 12 bytes earlier than the current in-memory UGlobalWork declaration", "verified against three real Steam SaveGameVersion 2 files". The offsets are empirical, not derived from a spec — [Luckyseer js/constants.js](https://github.com/Luckyseer/p3r-save-editor)

### Inferences
- A read-only recommender is low-risk: no re-encryption, no write-back, no corruption risk.
- Recommended robustness checks:
  - magic detection
  - GVAS header class check (main vs Astrea)
  - version check
  - sanity checks, e.g. persona IDs in the stock must exist in the table and the compendium must contain every stocked persona
- Fall back to manual checklist entry if any check fails.
- Episode Aigis saves don't contain social-link data that matters to fusion (no Social Links in Episode Aigis). The app should switch to the Episode Aigis persona table and hide social features.
- Using byte-pattern scanning (Luckyseer) rather than a full GVAS tree parser makes the app tolerant of unrelated header changes. It still depends on fixed SaveDataArea indices.
- For future-proofing, track Luckyseer/HonestDh updates. Both were active in Sept–Oct 2026.

### Gaps
- No public information on whether game patches since 2024 have changed indices again beyond the +4 shift.
- No data on whether the Game Pass build writes SaveGameVersion 2 identically to Steam. It's likely, given that cross-transfers work, but unconfirmed.

## Console saves — accessible to normal users?

### Takeaway
Not realistically. PS4/PS5 saves need jailbroken-console or paid save-tool workflows to export and decrypt. Xbox console saves sync via the cloud to the PC Game Pass wgs store, since P3R is Xbox Play Anywhere. Xbox users with a Windows PC could therefore get a file via the PC app, but that's an advanced flow.

### Cited Findings
- RealDarkCraft: "For PS4/PS5 (and maybe for xbox/microsoft-store ?) save you need to decrypt the save yourself" and links a YouTube PS4 method. Untested — [RealDarkCraft README](https://github.com/RealDarkCraft/persona-3-reload-save-editor); repeated in [Hertzeil README](https://github.com/Hertzeil/p3rse)
- A Steam forum user states P3R is part of "Xbox Play Anywhere" — [Steam forum thread](https://steamcommunity.com/discussions/forum/1/4202490036012213983)
- Luckyseer explicitly supports only Steam and "supported decrypted" saves — [Luckyseer README](https://github.com/Luckyseer/p3r-save-editor)

### Inferences
- The web app should treat console players as manual-checklist users.
- Xbox console players could in theory install the PC Game Pass version and pull the synced save from wgs. This is speculative and depends on Play Anywhere cloud sync.

### Gaps
- No P3R-specific confirmation of PS4/PS5 save-tool (e.g., Save Wizard/Apollo) support was found.
- Nintendo Switch 2 / other ports were not researched.
