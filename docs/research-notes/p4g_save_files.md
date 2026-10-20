# Persona 4 Golden (PC) Save File Format and Client-Side Parsing Feasibility

Research date: 2026-10-19. Sources: the actual source code of two public repos (cloned and read), plus wiki, forum, and gist pages. Repos read:
- `fendevel/P4G-Save-Tool`, originally Fennec-kun/P4G-Save-Tool. C#/WPF, MIT license, (c) 2016 Jack P. Fenech. Source file: `P4G Save Tool/P4G Save Tool/MainWindow.xaml.cs`, 5,436 lines. Last commit 2022-11-09 (merge of PR #12, "Fix for MC Total Xp save file location"). Before that, the last substantive work was v1.6 in Oct 2016. https://github.com/fendevel/P4G-Save-Tool
- `zarroboogs/p4g-saveconv`. Python, Vita<->PC converter. Files: `README.md`, `convert_vita2pc.py`, `convert_pc2vita.py`, `remotecache.py`. Last commit 2020-07-31. The fetched page showed no license, and I did not confirm one in the clone. Mirrors exist at codeberg.org/malacimbra/p4g-saveconv and zff.dev/malacimbra/p4g-saveconv. https://github.com/zarroboogs/p4g-saveconv

Overall verdict: **Feasible, and fairly easy for a read-only parser.** PC `data00XX.bin` saves are not encrypted or compressed. They carry only a trivial additive checksum plus MD5s in a sidecar `.binslot` file, and a reader can ignore both. The PC layout is byte-identical to the Vita layout up to offset 0x15120. Every gameplay field mapped by the 2016 Vita save editor sits below that offset, including the compendium, persona stock, social stats, social links, inventory/skill cards, yen, date and level. The main risks: the offsets come from a 2016 Vita-era community tool and haven't been re-verified on PC saves made after the January 2023 64-bit update; there is no maintained modern P4G PC parser; Game Pass saves sit inside GUID-named WGS containers; and you need the ID-to-name tables, which the MIT-licensed editor already bundles.

## Where are P4G PC saves stored, what files, size, encryption/compression/checksum? Same as Vita? Documented?

### Takeaway
On Steam, saves are `data0001.bin`…`data0016.bin` plus `system.bin`, each with a `.binslot` metadata sidecar, in `<Steam>\userdata\<user-id>\1113000\remote\`. Each `.bin` is 0x34D3D bytes (216,381 bytes, about 211 KiB), unencrypted and uncompressed, with a one-byte additive checksum near the end of the file. Game Pass stores the same files, under random GUID names, inside `%LOCALAPPDATA%\Packages\SEGAofAmericaInc.D0cb6b3aet_s751p9cej88mt\SystemAppData\wgs\...`. The format is documented publicly, though informally, through the p4g-saveconv README and source.

### Cited Findings
- **Steam path:** `<Steam-folder>\userdata\<user-id>\1113000\remote\`. Under Proton/Linux the path is `<Steam-folder>/steamapps/compatdata/1113000/pfx/`. Steam Cloud and Xbox Cloud sync are both native. — [PCGamingWiki: Persona 4 Golden](https://www.pcgamingwiki.com/wiki/Persona_4_Golden)
- **remotecache.vdf:** The game enumerates saves through the Steam Storage API, so each save needs a valid entry in `...\1113000\remotecache.vdf` (one level above `remote\`). This only matters for *writing or importing* saves, not reading them. — [p4g-saveconv README, FAQ #3](https://github.com/zarroboogs/p4g-saveconv)
- **Config:** Config settings moved out of `system.bin` into `%LOCALAPPDATA%/Sega/P4G/P4G.ini` on PC. — [p4g-saveconv README, "Save Format Changes"](https://github.com/zarroboogs/p4g-saveconv)
- **Files and slots:** `data00XX.bin` (slots 1–16), `system.bin` (slot 0), and `.binslot` files that replace the Vita's `sce_sys/sdslot.dat`. The converter loops `for i in range(1,17)`, so there are 16 data slots. — [convert_vita2pc.py](https://github.com/zarroboogs/p4g-saveconv)
- **Sizes:** PC `.bin` files are unpadded at `0x34D3D` bytes. Vita `.bin` files are padded to `0x38000` "with garbage data from PS Vita memory". — [p4g-saveconv README](https://github.com/zarroboogs/p4g-saveconv)
- **Differences from Vita (confirmed in code):** Everything is the same as Vita up to `0x15120`. The converter does `pc_bin.write(vita_bin.read(0x15120 - vita_bin.tell()))` with the comment "same as vita upto rescue requests". The Rescue Requests segment grows from 0x2908 bytes (Vita) to 0x3FAC bytes (PC). A new 0x30-byte PC segment holds the hero name in SJIS, with segment header `0x13, 0x28`. Retry-save segment headers `0x10000001/2/3` follow. — [convert_vita2pc.py `conv_bin()`](https://github.com/zarroboogs/p4g-saveconv); [README](https://github.com/zarroboogs/p4g-saveconv)
- **Checksum (confirmed in code):** Bytes from offset `0x38` onward are summed mod 256. A 13-byte trailer `struct.pack("<2IBI", 0x2000, 1, check, 0xffffffff)` is written at `0x34D30` on PC. On Vita it goes at `0x3165C`. No encryption step exists anywhere in either converter. — [convert_vita2pc.py](https://github.com/zarroboogs/p4g-saveconv), [convert_pc2vita.py](https://github.com/zarroboogs/p4g-saveconv)
- **`.binslot` structure:** `char Magic[8] = "SAVE0001"`; `SlotFile_MD5[16]` = md5(bytes 0x28..EOF + the ASCII string "P4GOLDEN"); `SaveFile_MD5[16]` = md5 of the matching `.bin`; `SlotData[0x34C]` = the same data as the Vita `sdslot.dat` at `0x400 + slot*0x400`. The README says the metadata matches the Vita version apart from a new `LANG%d` parameter. — [p4g-saveconv README](https://github.com/zarroboogs/p4g-saveconv)
- **Vita source saves:** To get Vita saves for conversion, users had to export them *decrypted* with VitaShell ("Open decrypted") on a HENkaku-hacked Vita. The title IDs are PCSE00120 (USA) and PCSB00245 (EUR). — [p4g-saveconv README](https://github.com/zarroboogs/p4g-saveconv)
- **Game Pass path:** `C:\Users\<user>\AppData\Local\Packages\SEGAofAmericaInc.D0cb6b3aet_s751p9cej88mt\SystemAppData\wgs\0009000004E27970_0000000000000000000000006F27D9ED`. The suffix varies per user. Files carry random names: the save is about 213 KB, the binslot about 1 KB, and the binslot starts with `SAVE0001`. The guide moves Steam `data0001.bin` and `data0001.binslot` into Game Pass by renaming them over the GUID-named files, which implies the two stores use the same format. The gist was last active 2023-01-28. — [dually8 gist: Transfer P3P/P4G save between Game Pass and Steam](https://gist.github.com/dually8/1b14f0e554c9dffad82dca41e5867864)
- **WGS container format:** `containers.index` holds a container count, the package name, and per-container entries with a GUID folder and container number. Each `<GUID>\container.<N>` lists files with 128-byte UTF-16 names followed by two file GUIDs, and the actual file is `<GUID folder>\<FILE GUID hex upper>`. Persona 5 Royal is listed as working with the generic handler. P4G isn't listed. P3 Reload is listed as incompatible. MIT license, last commit 2025-10-09. — [Z1ni/XGP-save-extractor `main.py`, README, games.json](https://github.com/Z1ni/XGP-save-extractor)
- **January 2023 update:** On 2023-01-19 the PC version gained Quick Save, a Social Link Album and new languages, and moved to 64-bit only. The article says "existing 32-bit save files still work". — [Siliconera](https://www.siliconera.com/persona-4-golden-pc-update-adds-social-link-album-quick-save/)

### Inferences
- The gist's "about 213 KB" Game Pass save size matches 0x34D3D (216,381 bytes), which supports the claim that Game Pass and Steam use the same `.bin` format. Given the "LANG" metadata, the Game Pass file is probably byte-compatible with Steam's.
- A read-only web parser doesn't need to check or recompute the checksum or MD5s. If the app ever *writes* saves, it has to recompute the checksum trailer, both binslot MD5s (including the "P4GOLDEN" salt), and, on Steam, remotecache.vdf. The gbatemp reports of the editor failing on PC are consistent with this.
- Detecting the platform from file size is easy: 0x34D3D means PC and 0x38000 means Vita. Because the layout is shared below 0x15120, one parser can read both PC and decrypted Vita saves.

### Gaps
- I found no source confirming whether the 2023 64-bit update or Quick Save changed the `.bin` layout or size, or added new files such as a quick-save slot. The saveconv repo predates the update (last commit 2020-07). This needs testing against a current save.
- The exact Game Pass file-name mapping (which GUID file is `data0001.bin`) has to come from parsing `containers.index` and `container.N`. I found no P4G-specific confirmation that its containers follow the generic layout XGP-save-extractor handles, though P5R from the same publisher does.
- I could not reach the Amicitia wiki "Data0xx.bin" page (miraheze fetch failed), so I relied on the source code instead.

## What save editors or parsers exist? What fields are mapped? Licenses? Last updated?

### Takeaway
The only real field-level P4G save parser is **P4G Save Tool** (Fennec-kun/fendevel, C#, MIT, 2016; last merge 2022-11). It maps names, yen, party, inventory (including skill cards), protagonist persona stock, social stats, MC level/EXP, date/time, social links and the full **compendium**, all at fixed offsets below 0x15120, which are valid on PC. The other tools are a format converter (p4g-saveconv), a generic Game Pass extractor, and community how-tos. I found no maintained PC-specific P4G editor, no JS/WASM parser, and no Nexus Mods save editor.

### Cited Findings
- **P4G Save Tool:** Posted on the Amicitia forum on 2016-08-09 by Fennec-Kun, with credit to TGE, ShrineFox and Pan-Chan. It edits party levels, persona levels/stats/EXP/skills "of owned or compendium-unlocked Personas", the protagonist's yen, social stats and name, party, items, equipment, day/time and Social Links. Versions run up to v1.6, which added fish and more social links. The author encouraged forks. — [Amicitia forum thread t807](https://www.tapatalk.com/groups/amicitia/persona-4-golden-save-editor-t807.html)
- **Repo status:** MIT license, 57 stars, 26 forks, 18 issues. — [GitHub fendevel/P4G-Save-Tool](https://github.com/fendevel/P4G-Save-Tool). Git log from my clone: initial commit 2016-09-03, v1.6 on 2016-10-15, autocomplete PR 2016-10-17, "Fix for MC Total Xp save file location" by Peter Appleby on 2019-05-14, merged 2022-11-09.
- **Editor on PC (June 2020):** Users reported it "doesn't seem to work for the PC saves", that saves "disappear" from the slot after editing, and that the binslot MD5 has to be fixed by hand in HxD. That is a *write* problem, consistent with the checksum and binslot hashes. — [gbatemp release thread, June 2020 posts](https://gbatemp.net/threads/release-persona-4-golden-save-editor.437464/post-9118778)
- **Known data quirk:** A Chinese/Korean/English Vita save (PCSH00021) showed odd stats and money and an empty compendium, which suggests a different layout in that regional build. — [Amicitia thread](https://www.tapatalk.com/groups/amicitia/persona-4-golden-save-editor-t807.html)
- **Offsets confirmed from `MainWindow.xaml.cs` `OpenFile()`** (decimal as in the source, hex added; all little-endian; `BinaryReader`). Source: [MainWindow.xaml.cs](https://github.com/fendevel/P4G-Save-Tool):
  - `16` (0x10): surname, then `34` (0x22): first name. "JString" game encoding. The saveconv tool also reads 0x24 bytes of the name at 0x10.
  - `88` (0x58): **yen**, `uint32`.
  - `92` (0x5C): 3 active party member IDs, 1 byte each with stride 2.
  - `100` (0x64): surname and first name in a second encoding ("PString"). saveconv calls this SJIS.
  - `136` (0x88): **inventory**, `byte[2559]`, indexed by item ID. Each byte is a count.
    - **Skill cards** are item IDs `1537`–`1788` (`GetFromDatabase(Database.allItems, 1537, 252)`), so a skill card's count is `inventory[id]` read from offset 136.
    - Other ranges in the same table: weapons from 1 and 217, armor 257, accessories 513, consumables 769, bugs 909, fish 1004, books 1136/1145/1259, materials 1281, vegetables 2089.
  - `2700` (0xA8C): **protagonist persona stock**, 12 slots, each a `Persona` record plus 15 bytes padding (48-byte stride).
  - `3290` (0xCDA): **MC level**, `byte`.
  - `3336` (0xD08): **social stats**, 5 × `uint16` *points*, in the order Courage, Knowledge, Diligence, Understanding, Expression. The tool converts points to rank levels with `PointsToStatusLevel()`, whose thresholds are in the source.
  - `3348` (0xD14): **MC total EXP**, `uint32`. PR #12 corrected this offset.
  - `3360` (0xD20): MC equipment, 4 × `uint16`. `3492` (0xDA4): equipment plus a single persona for each of the 7 other party members, at a 91-byte gap stride.
  - `6484` (0x1954): **current day**, read as a `byte`, plus a skipped byte, then **day phase** (time of day) as a `byte`. `6492` (0x195C): next day and next phase, same layout.
  - `6512` (0x1970): **social links**, 23 entries of 16 bytes: `id`(1), pad(1), `level/rank`(1), pad(1), `progress`(1), pad(7), `flag`(1), pad(3). `id == 0` means empty. The tool has a `socialLinkIDs` table mapping ID to name and arcana.
  - `9688` (0x25D8): **compendium**, 249 entries at a 48-byte stride. Entry `i` is persona ID `i+1`: the write path uses `9688 + 48*(persona.id-1)`. Entries with `id == 0` or the name "Blank" are skipped.
- **`Persona` record layout (`Utils.ReadPersona`), shared by stock, party and compendium:** `bool exists`(1), `byte unknown0`(1), `uint16 id`(2), `byte level`(1), pad(3), `uint32 totalxp`(4), `uint16 skills[8]`(16), `byte St, Ma, En(de), Ag, Lu`(5) — 33 bytes of data, padded to 48. — [MainWindow.xaml.cs lines ~90–115](https://github.com/fendevel/P4G-Save-Tool)
- **Name tables:** The tool embeds the persona name table (`Database.personae`), the item/skill-card table (`Database.allItems`), and the skill and social-link tables, all MIT-licensed. — [MainWindow.xaml.cs](https://github.com/fendevel/P4G-Save-Tool)
- **Other tools:** p4g-saveconv only converts formats (no field parsing). XGP-save-extractor is a generic Game Pass unpacker (MIT, maintained to 2025-10). The ShrineFox P4G PC mod loader page is about mods, not saves. — [p4g-saveconv](https://github.com/zarroboogs/p4g-saveconv); [XGP-save-extractor](https://github.com/Z1ni/XGP-save-extractor); [ShrineFox news](https://shrinefox.com/news/p4g-pc-mod-loader-released/)

### Inferences
- Every one of these offsets is below 0x15120, and saveconv copies that region verbatim between Vita and PC. So the Save Tool offsets should apply directly to PC `.bin` files. This is strong but indirect evidence. I found no source confirming that someone read a PC save with these offsets after 2020.
- The "day" field is read as a single byte followed by a skipped byte. It is probably a little-endian `uint16` day counter (P4G runs about a year, so more than 255 days), and the tool only handles the low byte. A new parser should read `uint16` at 6484. This is speculative and needs testing. Converting a day count to a calendar date needs a start-date mapping, since the game begins in April 2011.
- The `exists` byte at the start of each compendium record is the natural "registered" flag. The record also stores the registered persona's level, EXP, 8 skills and 5 stats, which is what a fusion recommender needs ("recall at what stats/skills").
- The compendium has 249 slots but fewer real fusable personas, because ID 0 is blank and some IDs are enemy, DLC or unused entries. The app should filter against its own fusion dataset by ID.
- The Save Tool hardcodes 12 protagonist stock slots. The in-game stock size grows with level, so empty slots (with `exists == 0` or `id == 0`) must be skipped.
- The "unknown0" byte and the 7-byte social-link padding may hold extra flags, such as the social-link "reversed/broken" state or whether a persona's skills are newly learned. These are unmapped.

### Gaps
- No public JS/TS or WASM P4G save parser exists. I also found no Cheat Engine table or Nexus Mods save editor with documented save offsets. The searches I ran (GitHub, Nexus-related, Reddit) turned up nothing.
- I could not list the fendevel issues (GitHub blocked the fetch) to check whether any document PC-specific breakage beyond the write and checksum issue.
- The Save Tool's skill ID table and persona ID table come from 2016 English Vita data. I have not confirmed that PC IDs are unchanged, though they very likely are because the shared region is copied verbatim.
- Fields not in the Save Tool: Velvet Room request (quest) completion, total playtime, difficulty (saveconv touches a difficulty byte at `0x1304`, bits 0x03 = custom difficulty), NG+ flag, and the "max social link" flags beyond rank.

## Is the compendium stored in the save? Where, and is it documented?

### Takeaway
Yes, and it's confirmed in source code. The compendium sits in each `data00XX.bin` at offset 9688 (0x25D8): 249 records of 48 bytes, indexed by persona ID − 1. Each record has an exists/registered flag, persona ID, level, EXP, 8 skill IDs and 5 stats. The only "documentation" is the P4G Save Tool source; there is no formal spec.

### Cited Findings
- `r.BaseStream.Position = 9688; for (int i = 0; i < 249; i++) { r.BaseStream.Position = 9688 + (48 * i); Persona persona = r.ReadPersona(); AddCompendiumItem(persona); }` — [MainWindow.xaml.cs `OpenFile()`](https://github.com/fendevel/P4G-Save-Tool)
- The write path indexes by ID with `w.BaseStream.Position = 9688 + (48*(persona.id-1))`. Adding a compendium entry builds `new Persona(true, 0, id, 1, 0, ...)`, so the first byte `exists = true` marks it registered. — [MainWindow.xaml.cs ~lines 1231–1239, 1786](https://github.com/fendevel/P4G-Save-Tool)
- The forum description confirms you can edit the "skill list of owned or compendium-unlocked Personas". — [Amicitia thread](https://www.tapatalk.com/groups/amicitia/persona-4-golden-save-editor-t807.html)
- A commented-out alternative offset `//r.BaseStream.Position = 109620;` (0x1AC34) also appears in the source. — [MainWindow.xaml.cs](https://github.com/fendevel/P4G-Save-Tool)

### Inferences
- The compendium is stored **per save slot** inside `data00XX.bin`, not in `system.bin`, since the tool reads it from the data file. So the user should drop the slot they're currently playing, usually the most recently modified `data00XX.bin`. The app could accept several files and use the newest one, or show a picker. That `system.bin` holds no compendium is an inference.
- The commented-out 109620 offset is unexplained. It may be an earlier wrong guess or a second copy, such as a backup or retry-save region. Treat it as unknown.

### Gaps
- There's no confirmation of how the game marks a compendium entry as "registered but never recorded" versus "recorded". The tool only uses `exists` and `id != 0`.
- There's no test against a real PC save in this research. The first implementation step should be to parse a known save and check it against the in-game compendium count (shown as a % complete in-game).

## Can it be parsed entirely in-browser (JS/WASM)? Pitfalls?

### Takeaway
Yes. A Steam `.bin` is a 211 KiB unencrypted little-endian binary that `File.arrayBuffer()` and `DataView` can read in microseconds with no upload, no WASM and no crypto. The difficulties are in UX (finding hidden folders, Game Pass GUID names) and in data (ID tables, untested PC offsets, the day encoding), not in computation.

### Cited Findings
- No encryption or compression: the converters copy raw bytes and only add a mod-256 sum and an MD5. — [convert_vita2pc.py](https://github.com/zarroboogs/p4g-saveconv)
- The PC file size is fixed at 0x34D3D, which works as a validity check. — [p4g-saveconv README](https://github.com/zarroboogs/p4g-saveconv)
- Game Pass files are GUID-named inside a hidden `AppData\Local\Packages\...\SystemAppData\wgs\<id>\` tree. — [dually8 gist](https://gist.github.com/dually8/1b14f0e554c9dffad82dca41e5867864); the container index format is in [XGP-save-extractor main.py](https://github.com/Z1ni/XGP-save-extractor)
- The Steam path is under `Program Files (x86)\Steam\userdata\<numeric id>\1113000\remote\`. — [PCGamingWiki](https://www.pcgamingwiki.com/wiki/Persona_4_Golden)
- Game Pass imports can be invalid while Xbox cloud sync is in progress. — [XGP-save-extractor README](https://github.com/Z1ni/XGP-save-extractor)

### Inferences (implementation guidance; not from sources)
- **Steam flow:** The user drags in `data00XX.bin`, or several. Validate `byteLength === 0x34D3D` (accept `0x38000` for Vita), then read the fields above with `DataView.getUint8/16/32(offset, true)`. Optionally verify the checksum to catch corrupt or wrong files. Show copy-pasteable paths, such as `%ProgramFiles(x86)%\Steam\userdata\`, because `userdata\<id>` is a numeric folder users won't recognize.
- **Game Pass flow:** Use `<input type="file" webkitdirectory>` (works in Chromium and Firefox) or the File System Access API (`showDirectoryPicker`, Chromium only) on the `wgs\<id>` folder. Parse `containers.index` and each `container.N` in JS (UTF-16 strings and GUIDs, about 60 lines ported from XGP-save-extractor, MIT). Then map `data0001.bin` to its GUID file. A simpler fallback: accept any dropped file of size 0x34D3D, since save files can be identified by size alone, and sniff `SAVE0001` to reject binslot files.
- **Privacy:** Everything stays client-side. Nothing beyond the protagonist's name is personal, and that name is in the file.
- **ID tables:** You need persona ID → name/arcana, skill ID → name, and item ID → skill card mappings. Port them from P4G Save Tool (MIT, attribution required) or extract them from game tables (Amicitia/ShrineFox tooling). Cross-check against your fusion dataset.
- **Text decoding:** Names use a custom game encoding at 0x10 and Shift-JIS at 0x64. `TextDecoder('shift_jis')` is supported in browsers. You could also skip names.
- **Pitfalls:** (1) Offsets are verified only on Vita and on PC saves up to 2020, so re-verify on a post-2023 64-bit save. (2) The day field is probably `uint16`. (3) Skip empty stock slots. (4) Regional builds (the Asian Vita PCSH00021) differ, and non-English PC language options (added 2023) may or may not change IDs. (5) NG+ or Clear Data saves may carry extra state. (6) Don't offer a write-back feature unless checksum, MD5 and remotecache handling are all implemented.

### Gaps
- There's no existing browser implementation to copy. I found no evidence of anyone shipping a web-based P4G save reader.
- It's unverified whether Game Pass P4G uses one container per file (the "1cnf-folder"-style handler that P5R uses) or something else.

## Console saves (Vita, PS4, Switch, Xbox): accessible to normal users?

### Takeaway
Effectively no for ordinary users. Only the PC versions (Steam, Game Pass) give users plain files. Vita saves require a hacked Vita (HENkaku + VitaShell) to export decrypted. PS4 and Switch saves are encrypted or sandboxed and need paid tools or custom firmware. Xbox console saves aren't user-accessible as files.

### Cited Findings
- Vita: decrypted export needs HENkaku plus VitaShell or vita-savemgr. Supported IDs are PCSE00120 and PCSB00245. — [p4g-saveconv README](https://github.com/zarroboogs/p4g-saveconv); [Amicitia thread](https://www.tapatalk.com/groups/amicitia/persona-4-golden-save-editor-t807.html)
- The Switch, PS4 and Xbox ports launched in January 2023, alongside the PC parity update. — [Siliconera](https://www.siliconera.com/persona-4-golden-pc-update-adds-social-link-album-quick-save/); [GodisaGeek](https://godisageek.com/2022/10/persona-4-golden-coming-to-switch-pc-and-xbox-in-january/)
- In the gbatemp thread, no tool was mentioned as working with P4G Switch or PS4 saves. — [gbatemp thread](https://gbatemp.net/threads/release-persona-4-golden-save-editor.437464/post-9118778)

### Inferences (general platform knowledge, not sourced in this research)
- PS4 saves can be USB-exported but stay encrypted. Decryption needs Save Wizard (paid) or a jailbroken console. Switch saves need custom firmware (for example, JKSV). Xbox console saves sync only through Xbox cloud. If P4G on Xbox shares cloud saves with Game Pass PC (Xbox Play Anywhere), a PC Game Pass install could pull them down, but this is **unverified for P4G**.
- If the console ports share the PC data layout (likely, since all were built from the 2023 PC codebase, though unconfirmed), saves extracted by advanced users would parse with the same code. That's a niche. The app should offer manual compendium checkboxes as the primary path for console players.

### Gaps
- There's no source confirming the PS4/Switch P4G save layout or Xbox Play Anywhere status for P4G.
