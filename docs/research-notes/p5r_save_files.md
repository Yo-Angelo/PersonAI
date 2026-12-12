# P5R PC Save File Format and Feasibility of Client-Side Parsing

Research date: 2026-10-19. "VERIFIED-LOCALLY" means I ran my own independent Python script (AES-256-CBC + zlib + CRC) against the test fixture `tests/fixtures/canonical_save.dat` (26,336 bytes, a maxed NG+ Steam save) shipped in the change-of-heart repo, and the result matched the claim. Because that fixture is one maxed-out save, it confirms the container format and the offsets' *existence* but not behavior across all game states.

## 1. Where saves live, what files make up a slot, and encryption / compression / checksums

### Takeaway
On Steam, each slot is one `DATA.DAT` in `savedata\DATAnn\`, and there is a shared `SYSTEM\SYSTEM.DAT`. Each file is a "DATA"-magic container: AES-256-CBC with a hardcoded key that has been public since 2022, plus zlib compression and two CRC-32/MPEG-2 checksums. Decryption is easy and fully documented. Game Pass stores the same logical files inside Xbox "wgs" containers under GUID-named blobs, so the user has to find the right file, and nobody independently confirms that the inner bytes are identical to Steam's.

### Cited Findings
**Locations**
- Steam: `%APPDATA%\SEGA\P5R\Steam\<user-id>\savedata\`. Game Pass / Microsoft Store: `%LOCALAPPDATA%\Packages\SEGAofAmericaInc.F0cb6b3aer_s751p9cej88mt\SystemAppData\wgs\<user-id>\`. Linux/Steam Deck: under `steamapps/compatdata/1687950/pfx/`. Both Steam Cloud and Xbox Cloud sync natively. — [PCGamingWiki](https://www.pcgamingwiki.com/wiki/Persona_5_Royal)
- Full Proton path: `pfx/drive_c/users/steamuser/AppData/Roaming/SEGA/P5R/Steam/<user-id>/savedata/`. Slots are folders like `DATA04` containing `DATA.DAT`. — [Brunelle blog, 2026-08-09](https://blog.matthewbrunelle.com/converting-a-ps4-persona-5-royal-ng-save-to-steam-with-adversarial-interoperability/)
- PC layout: `DATA01/DATA.DAT` … `DATA16/DATA.DAT`, plus `SYSTEM/SYSTEM.DAT`. — [fiber-saveutil README](https://github.com/zarroboogs/fiber-saveutil)
- Game Pass: converted `data.dat` "must be renamed to the Game Pass save's filename" inside the `SystemAppData\wgs` folder. — [GBAtemp thread p2, alex61194, Oct 2022](https://gbatemp.net/threads/p5r-save-convert-ps4-switch-question.620534/page-2)
- The XGP-save-extractor (MIT, last commit 2025-10-09) lists Persona 5 Royal (package `SEGAofAmericaInc.F0cb6b3aer_s751p9cej88mt`) with handler `1cnf-folder`. In that handler each wgs container is one folder (for example `DATA01`) holding named files. The format is `containers.index`, then a `<GUID>/container.N` index, then GUID-named data blobs. (Confirmed by reading `games.json` and `main.py` lines 139–236, 286–294.) — [Z1ni/XGP-save-extractor](https://github.com/Z1ni/XGP-save-extractor)
- change-of-heart says Game Pass is "Fully supported via the BROWSE button. Select your `data.dat` / `DATA.BIN` file from `AppData/Local/Packages/.../SystemAppData/wgs/`." This is a claim in `docs/FAQ.md`. I found no Game Pass fixture or test. — [j0nnyDiGITAL/change-of-heart](https://github.com/j0nnyDiGITAL/change-of-heart)
- A Nexus save author says "Xbox and PSN versions use different decrypted values," so a Steam save may not work correctly elsewhere. The claim is vague and unexplained. — [Nexus Mods P5R mod 45](https://www.nexusmods.com/persona5royal/mods/45)

**Container format (confirmed in source; VERIFIED-LOCALLY)**
Source: [fiber-saveutil `save.py`](https://github.com/zarroboogs/fiber-saveutil) (commit 52b906b, last commit 2022-12-11), re-implemented in [change-of-heart `core/crypto.py` and `docs/FORMAT.md`](https://github.com/j0nnyDiGITAL/change-of-heart).

- `0x00` magic `"DATA"`; `0x04` u32 LE file CRC over bytes `0x08..EOF`; `0x08` u32 timestamp; `0x0C` u32 flags (bit 31 = AES-encrypted); `0x10` 16-byte IV.
- From `0x20` onward: AES-256-CBC. The key is base64 `3lOZS0kYSoOOtkC4c7IDfvNXnxIprUPTlUGVC3yBJF0=`, hardcoded publicly in fiber-saveutil since Oct 2022 and copied into change-of-heart.
- Decrypted `0x20`: `<HHIIII` = header_size, header_size_comp, data_size, data_size_comp, save_flags, data_crc. `save_flags` bit0 = header zlib-compressed, bit1 = data zlib-compressed. The header starts at `0x40`. The data starts at the 16-byte-aligned end of the header.
- CRC: CRC-32 with polynomial `0x04C11DB7`, init `0xFFFFFFFF`, MSB-first, no final XOR (CRC-32/MPEG-2). It is used both for the outer file CRC and for the inner CRC over the decompressed data.
- The game loads decrypted saves if the checksums are valid. Saves have to be "resigned" after editing. — [fiber-saveutil README](https://github.com/zarroboogs/fiber-saveutil)
- VERIFIED-LOCALLY on the fixture: outer CRC matched (`0x8b3378b6`); flags `0x80000000`; header `0x1D0` bytes (compressed to `0xCF`); data `0x30720` = 198,432 bytes decompressed (from `0x6607` compressed); `save_flags 0x02110603`; inner data CRC matched (`0x575d789e`); payload version u32 = `0x31`. The file on disk is about 26 KB.
- The final AES block in the fixture is **zero-padded, not PKCS#7** (the last plaintext block ends in `…000000`). fiber-saveutil pads with zeros on encrypt.

**Header (0x190 bytes, after decompression)**
- `<IHBBBBxBBBBB64s64s256s>`: playtime (frames at 30 fps), day, time-of-day, playthrough, difficulty, level, clear, fld_major, fld_minor, lang0, lang1, last name, first name, 256-byte description. — [fiber-saveutil `save.py`](https://github.com/zarroboogs/fiber-saveutil)
- The description is plain ASCII, for example "1/22(Sun) Afternoon,Leblanc / PLV:99 Akira / PLAY TIME:999h 59m / DIFFICULTY:Merciless". — [change-of-heart `core/editor.py` `get_quick_info`](https://github.com/j0nnyDiGITAL/change-of-heart); VERIFIED-LOCALLY. On the fixture the binary fields decoded to day=296, time=3, level=99, difficulty=4, playthrough=1.

**PS4 vs PC**
- Decrypted PS4 saves use payload version `0x2D000000`. That is a big-endian block stream: a sub-header, then `[u32 id][u32 size]` blocks such as `0x1001C` (player name) and `0x2000` (end). fiber-saveutil converts PS4 to PC by wrapping the PS4 payload in the PC container. It supports only US `CUSA17416` and EU `CUSA17419`, and conversion is one-way. — [fiber-saveutil](https://github.com/zarroboogs/fiber-saveutil)
- Native PC saves use payload `0x31`, which is "NOT a block stream" and is a flat struct. "PC ≠ PS4: KHSaveEditor offsets are PS4 garbage on PC." — [change-of-heart `core/parser.py` and `MEMORY.md` D005](https://github.com/j0nnyDiGITAL/change-of-heart)

### Inferences
- Size is trivial: about 26 KB on disk and about 194 KB decompressed per slot.
- A website gets a slot from the Steam path directly. Game Pass users have to find the right GUID-named blob, which is hard. The UI could offer a folder picker that reads `containers.index` (the format XGP-save-extractor documents) and maps container names like `DATA01` to blobs.
- Converted-from-PS4 saves on PC stay in `0x2D` format until the game re-saves them. A parser should detect `0x2D` and either refuse it or ask the user to save once in-game.

### Gaps
- No independent confirmation that Game Pass wgs blobs hold byte-identical `DATA`-magic encrypted containers. The evidence is the 2022 forum post (rename and drop in) and change-of-heart's untested claim. I had no Game Pass sample to test.
- The `SYSTEM.DAT` contents (global flags, Thieves Den, etc.) are undocumented apart from one Apollo PS4 patch (Thieves Den coins at `0x02DE`). — [apollo-patches CUSA17419.savepatch](https://github.com/bucanero/apollo-patches)
- Whether the save is bound to a Steam ID: no source states it. The Steam ID appears only as a folder name, and fiber-saveutil writes no ID into converted saves. That suggests the save isn't bound, but this is unconfirmed.

## 2. Existing save editors and parsers, fields mapped, licenses, recency

### Takeaway
Two code bases matter. fiber-saveutil (2022) is a small, well-understood container decrypt/convert tool. change-of-heart (MIT, active as of 2026-10-11) is the only open-source tool I found that maps P5R PC `0x31` gameplay fields: money, social stats, confidants, party and persona stock, compendium, and inventory. Its offsets are the best available reference, but they are recent and AI-assisted, and its own history shows several offset bugs being fixed.

### Cited Findings
- **zarroboogs/fiber-saveutil** (Python, `pycryptodome`; last commit 2022-12-11; I found no LICENSE file in the clone). Decrypts and encrypts PC saves and converts PS4 to PC. Maps only container, header and player-name fields. — [GitHub](https://github.com/zarroboogs/fiber-saveutil). There's also a fork at [ciferkey/fiber-saveutil](https://github.com/ciferkey/fiber-saveutil), per the [Brunelle blog](https://blog.matthewbrunelle.com/converting-a-ps4-persona-5-royal-ng-save-to-steam-with-adversarial-interoperability/).
- **j0nnyDiGITAL/change-of-heart** ("CHANGE OF HEART", MIT License © 2026 j0nny DiGITAL). The first commit is 2026-08-15 and the latest is 2026-10-11 (`22818e8`). Release v1.1.2 shipped 2026-10-05. Stack: Python backend on `127.0.0.1:3000`, an HTML/JS UI in PyWebView, about 188 unit tests. — [GitHub](https://github.com/j0nnyDiGITAL/change-of-heart)
  - Its README credits AI agents ("Hermes Agent", "Antigravity") with reverse-engineering the compendium. The changelog fixes offset bugs users reported on Reddit: consumable offsets "desynchronized over 91%" before v1.1.2, a +1 BLANK-row shift for skill cards, armor and treasure, Velvet Room records being overwritten, and a "+2 skill ID shift". — README / `docs/FAQ.md` / `MEMORY.md` in the same repo.
  - Mapped offsets, all into the decompressed `0x31` payload, little-endian (from `docs/FORMAT.md` and `core/editor.py`):
    - Money: u32 @ `0x35C0`. VERIFIED-LOCALLY: 9,999,999.
    - Social stats: 5× u16 **points** @ `0x139E0`, in the order Knowledge, Charm, Proficiency, Guts, Kindness. Ranks are derived from thresholds in `PC31_SOCIAL_THRESHOLDS`. VERIFIED-LOCALLY: read as (570, 437, 325, 285, 344).
    - Confidants @ `0x136A0`: 23 entries × 16 bytes, laid out as `[6 pad][u16 save_id @+6][u16 rank @+8][u16 points @+10][4 pad]`. Arcana IDs run 1–21; Faith = 33/36, Councillor = 35. Entry flags bit `0x02` = romance. VERIFIED-LOCALLY: all 23 present with rank 10.
    - Party @ `0x2C`: 10 members × stride `0x2B0`. Joker's level is u8 @ `+0x0C`; other members' level is @ `+0x3C`. Max HP/SP are said not to be stored.
    - Persona stock: 12 slots × stride `0x30` at member base + `0x38`; slot 0 = equipped. Record: `[u16 flags][u16 persona_id][u8 level][u8 ?][u16 trait][u32 EXP][8× u16 skill IDs @+0xC][5× u8 stats @+0x1C]`. VERIFIED-LOCALLY: 12 Joker personas at Lv 99 with 8 skills each and plausible stat bytes.
    - Day counter: u16 @ `0x3D70`. On the fixture it read 0, which looks inconsistent with a Jan 22 save. The header `day` field is the reliable one (see section 3).
    - Event flags: bitfield @ `0x2F200–0x30700`. Activity log: text @ `0x17050`. Player names: `0x13840–0x139AC`.
    - Inventory: by category, as `[category nibble][12-bit index]`. **Skill cards: count array @ `0x2E30 + idx − 1`** (u8 counts, mirrored at `+PC31_MIRROR_DELTA`). Name tables are in `data/Skill Cards.txt`, `data/Personas.txt` (465 lines; ID → JP/EN/CN names), `data/Skill ID.txt`, `data/Traits.txt`, and more. Some tables are keyed by memory address (`main+02271E55` style).
- **save-editor.com P5R converter**: online DECODE/ENCODE of `DATA.DAT` into raw data for hex editing. It gives example codes, Money @ `20003790` and play time @ `20017560`, in its own addressing. The page doesn't say whether processing is local or on a server; the upload flow suggests server-side. — [save-editor.com](https://www.save-editor.com/tools/pc_game_save_converter_title_Persona_5_Royal.html)
- **Cheat Engine table** by wepon1984 (v30, updated 10 Jan 2024; includes Steam and Game Pass versions). It edits live memory, not saves. — [gry-online mirror](https://www.gry-online.pl/download/persona-5-royal-cheat-table-v30-mod/ze14324) (original on fearlessrevolution.com, which I couldn't fetch)
- **Apollo PS4 patches**: the P5R EU entry has a single SYSTEM.DAT cheat (Thieves Den coins). — [bucanero/apollo-patches](https://github.com/bucanero/apollo-patches)
- **Amicitia wiki**: documents P5 flags (8,960 flags / 1,120 bytes at GAME.DAT `0x2D66–0x31C5`, for the PS3/PS4 base game) and P5R flag section counts. It has no P5R PC save-struct documentation. — [Amicitia Flags (P5)](https://amicitia.miraheze.org/wiki/Flags_(P5))
- I found no ShrineFox page documenting P5R save structs; ShrineFox content covers mod loading. — [ShrineFox P5R PC/Switch modding](https://shrinefox.com/news/modding-persona-5-royal-on-pc-switch/)
- Related, not P5R: [RealDarkCraft/persona-3-reload-save-editor](https://github.com/RealDarkCraft/persona-3-reload-save-editor) (P3R GVAS-based; warns that save IDs changed), and [GitHub topic persona-5](https://github.com/topics/persona-5) (no P5R save parsers listed).

### Inferences
- A web parser would port about 100 lines of container logic plus the change-of-heart getters. The MIT license allows this with attribution.
- Persona and skill ID → name tables can be taken from change-of-heart's `data/` (MIT) or from existing fusion-calculator datasets. IDs must be cross-checked: change-of-heart itself recently fixed a "+2 skill ID shift" for some passives.

### Gaps
- The GitHub repository search API was blocked in this session, and github.com/search is disallowed by robots.txt. There may be other small P5R save repos I didn't find; a Nexus page mentions a "P5R_Save_Editor" without a link.
- I didn't fetch the fearlessrevolution thread, so the cheat table's exact field list is unknown.

## 3. Is the compendium stored in the save? (registration flags and saved persona stats/skills)

### Takeaway
Yes. The save stores both a registration bitmask and a full 48-byte "Velvet Room record" per compendium persona (ID, level, 8 skills, 5 stats, trait), each with a mirror copy. A website can show exactly which entries are registered and the registered build of each.

### Cited Findings
- Registration bitmask: 232 bits (29 bytes), LSB-first, @ `0x09973`, mirror @ `0x21E83`. Bit *i* = persona save-ID *i+1*. Party personas and dead/reserved IDs (`0x001, 0x0D8, 0x0DA–0x0DE, 0x0E0`) are excluded. The mask "resets per NG+ cycle". Holding a persona in stock ≠ registering it. — [change-of-heart `docs/FORMAT.md`, `core/editor.py`](https://github.com/j0nnyDiGITAL/change-of-heart). VERIFIED-LOCALLY: 224 bits set, mirror byte-identical.
- Velvet Room record array @ `0x04270` (mirror `0x1C780`), stride `0x30`, slot *n* = persona ID *n+1*, up to ID 437 (this covers Royal and DLC IDs above 232). The in-game "Completed %" counts these records (about 232) rather than the mask: a save with a 171-bit mask and 225 records showed 96%. The repo's `get_compendium()` merges mask bits with records where `stored_pid == slot+1`. — same repo (`PC31_COMPENDIUM_ARRAY_BASE`, `MEMORY.md`)
- VERIFIED-LOCALLY: 232 non-empty records in the fixture, all with `pid == slot+1`, and the mirror region is byte-identical. The record for ID 87 decodes as flags `0x0801`, ID 87, Lv 99, skills (215, 852, 873, …), stats 99×5. That is the same layout as a stock slot and matches stock slot 0 exactly.
- Persona ID 211 (`0xD3`, Satanael-related) is "mask-only" and has no record. — same repo.

### Inferences
- A compendium checklist can be filled automatically: registered = mask bit OR valid record. The app can also show the registered level and skills, which helps the recommender ("you can re-summon X at Lv N with skills Y").
- "Ever registered" and "currently in stock" are separate data sources. Both are available.

### Gaps
- The mapping from save ID to persona name has to be checked against the game's NAME.TBL for every ID, especially IDs above 232 (DLC and Royal additions) and DLC personas like Orpheus, Izanagi and Raoul. That source exists only in change-of-heart's data files.
- I haven't checked how records behave on a fresh early-game save beyond change-of-heart's claimed 7-save ladder (0 → 33 → 217 → 224).

## 4. Can it be parsed entirely in-browser, and what are the pitfalls?

### Takeaway
Yes. Everything needed (AES-256-CBC, zlib inflate, CRC-32, little-endian struct reads on about 194 KB) runs client-side in JS/WASM, with no upload. The one real pitfall is that the save uses zero padding, so WebCrypto's AES-CBC (which strips and enforces PKCS#7) will probably reject it. Use a pure-JS AES library or a padding workaround. **Update (2026-12-11):** the workaround works: append one encrypted PKCS#7 block before decrypting (see `frontend/src/parsers/p5r.ts`).

### Cited Findings
- `DecompressionStream("deflate")` handles the zlib format (header and trailing checksum) and has been Baseline across browsers since May 2023; it's also available in Web Workers. — [MDN DecompressionStream](https://developer.mozilla.org/en-US/docs/Web/API/DecompressionStream/DecompressionStream)
- The ciphertext is zero-padded (VERIFIED-LOCALLY: last block ends in zeros, no PKCS#7). fiber-saveutil and change-of-heart pad with `\x00` on encrypt. — [fiber-saveutil `save.py`](https://github.com/zarroboogs/fiber-saveutil); [change-of-heart `core/crypto.py`](https://github.com/j0nnyDiGITAL/change-of-heart)
- All change-of-heart field reads are little-endian (`<H`, `<I`). Only the legacy PS4 `0x2D` sub-header and block headers are big-endian (`>`). — same sources.
- Version detection: payload u32 `0x31` = native PC; `0x2D000000` = PS4-format/converted. — [change-of-heart `core/parser.py`](https://github.com/j0nnyDiGITAL/change-of-heart)
- The header `day` field is days since April 1. On the fixture, day=296 decodes to "1/22", which matches the header text (Apr 1 + 296 days = Jan 22). The ASCII description also contains the date string, "PLV:" level, playtime and difficulty. — header struct from [fiber-saveutil](https://github.com/zarroboogs/fiber-saveutil); the arithmetic is mine.
- change-of-heart's history shows offset fragility: inventory offset shifts, category BLANK-row shifts, the skill-ID +2 shift, and a mistaken "0x20000 compendium" theory from PS4 docs. — [change-of-heart README/FAQ/MEMORY](https://github.com/j0nnyDiGITAL/change-of-heart)

### Inferences
- Implementation: read the file with `File.arrayBuffer()`; check the `"DATA"` magic and the outer CRC; decrypt with WebCrypto plus an appended padding block (AES-256-CBC); check the save flags; inflate with `DecompressionStream`; verify the inner CRC; then branch on version. My claim that WebCrypto enforces PKCS#7 and throws `OperationError` comes from my knowledge of the Web Crypto spec; I couldn't fetch the spec section.
- Read-only parsing never needs re-encryption or CRC writing, which avoids every save-corruption risk.
- Version and patch risk: offsets are verified only on Steam saves from 2024–2026 game builds. A future game patch could shift the layout. Show a "format unrecognized" fallback, sanity-check reads (IDs in range, levels ≤ 99, mirror equality), and use mirror equality as an integrity signal.
- Users must close the game first: if it is running, Steam Cloud can change the save while the user is copying it.

### Gaps
- No Game Pass sample was tested (see section 1).
- The `0x3D70` day counter reads 0 on the fixture, which contradicts change-of-heart's docs; rely on the header instead.
- DLC ownership itself (store entitlement) isn't in the save as far as I found. Only DLC personas the player has registered or holds show up (IDs in the records or stock). change-of-heart has an "Unlock DLC Only" compendium button but documents no entitlement field.
- I found no field for "max skill slots unlocked" or money mirror semantics beyond the repo's notes.

## 5. Console saves (PS4/PS5/Switch/Xbox): can normal users get at them?

### Takeaway
Not easily. Console saves are encrypted per console, and getting a decrypted file out needs paid tools, jailbroken hardware or homebrew. A PC-only feature is the realistic scope.

### Cited Findings
- PS4: decrypting needs Save Wizard (paid, about $50) or Garlic Saves (a free service that runs garlic-savemgr on a pool of jailbroken PS4s; you upload `DATA0` + `DATA0.bin`). — [Brunelle blog](https://blog.matthewbrunelle.com/converting-a-ps4-persona-5-royal-ng-save-to-steam-with-adversarial-interoperability/); [Apollo Save Tool](https://github.com/bucanero/apollo-ps4) (needs a jailbroken PS4), per [fiber-saveutil README](https://github.com/zarroboogs/fiber-saveutil)
- Switch: extraction needs a modded Switch (Atmosphere plus homebrew such as JKSV/Checkpoint). — [GBAtemp thread](https://gbatemp.net/threads/p5r-save-convert-ps4-switch-question.620534/page-2); [change-of-heart FAQ](https://github.com/j0nnyDiGITAL/change-of-heart)
- Decrypted PS4 saves are in the `0x2D` block format, with different layout and offsets from PC `0x31`. Asia/JP PS4 saves aren't supported by the converter. — [fiber-saveutil](https://github.com/zarroboogs/fiber-saveutil); [GBAtemp](https://gbatemp.net/threads/p5r-save-convert-ps4-switch-question.620534/page-2)

### Inferences
- I found no consumer path for Xbox console saves or PS5-native saves. Console users need manual checklist entry.
- Supporting decrypted PS4/Switch `0x2D` saves would need a separate offset map that nobody has publicly documented. Leave it out of scope.

### Gaps
- PS5 (PS4 version under backward compatibility) extraction specifics and Switch save format equivalence weren't researched in depth.

## 6. Legal and ToS concerns

### Takeaway
I found no source about SEGA/Atlus taking action against save editors. The community tools have been public and unchallenged since 2022 (fiber-saveutil) and 2026 (change-of-heart). A read-only, client-side reader that the user runs on their own save carries low risk. The main sensitivity is shipping the hardcoded AES key.

### Cited Findings
- change-of-heart's FAQ says P5R is single-player and offline, apart from the optional "Thieves Guild" stats feature, and that VAC is not enabled, so save editing won't cause bans. This is the project's claim, not an official statement. — [change-of-heart `docs/FAQ.md`](https://github.com/j0nnyDiGITAL/change-of-heart)
- Atlus has used DMCA tools before: in 2017 it filed a takedown against RPCS3's Patreon over Persona 5 emulation. That case was about emulation, not save files. — [GamingOnLinux coverage](https://www.gamingonlinux.com/2017/09/game-developer-atlus-issues-a-dmca-takedown-against-open-source-ps3-emulator/comment_id=104404)
- The AES key has been in a public GitHub repo (fiber-saveutil) since Oct 2022, and it's now in change-of-heart too (MIT). — [fiber-saveutil](https://github.com/zarroboogs/fiber-saveutil)

### Inferences
- The lowest-risk design: process everything locally with nothing uploaded, make it read-only (never write saves back), use no Atlus assets (art, BGM, extracted game tables) beyond facts like names and IDs, and add a clear "not affiliated with SEGA/Atlus" disclaimer. Under the US DMCA §1201, a key used only to read the user's own save for interoperability is arguably defensible, but this is not legal advice. The key could be fetched rather than embedded, though that doesn't change much legally.
- Persona and skill name tables taken from game files (change-of-heart `data/`) are factual lists. Copying large extracted game tables verbatim is a small extra risk compared with building a dataset from public wikis.

### Gaps
- I didn't find or review SEGA's EULA or ToS text for P5R PC, or any statement from SEGA or Atlus on save editing; the one search I ran found nothing relevant.
