# Fusion & Progression Mechanics a Recommender Must Model: P3R (incl. Episode Aigis), P4G, P5R

Method note: Besides web sources, I cloned and read the source and data of the two main open-source calculators: aqiu384/megaten-fusion-tool (Angular; src/app/p3r, p4, p5, compendium/) and chinhodado/persona5_calculator. Findings marked "[code]" come from reading those repos directly. Many wiki pages for P3R are stubs, so P3R has the most gaps.

Primary repo links:
- aqiu384 tool: https://github.com/aqiu384/megaten-fusion-tool (P3R config: src/app/p3r/compendium.module.ts; P4G: src/app/p4/compendium.module.ts; P5R: src/app/p5/compendium.module.ts; algorithms: src/app/compendium/fusions/*.ts, src/app/compendium/models/recipe-generator.ts)
- chinhodado P5 calculator: https://github.com/chinhodado/persona5_calculator (src/FusionCalculator.ts, README.md)

---

## 1. Normal fusion rules per game (arcana chart, level formula, same-arcana, triangle/multi, special, treasure/element, accidents, network fusion, fusion alarm, forecast)

### Takeaway
All three games share the core 2-persona rule. The arcana chart gives the result arcana. The result is the first persona in that arcana whose base level is >= avg(base levels) + 1 (in practice, avg + 0.5 rounded up). Same-arcana fusion instead goes DOWN to the highest persona at or below that level, skipping the ingredients. The big differences are elsewhere:
- **P4G** keeps 3-way "Triangle" fusion plus 4–6 persona Cross/Pentagon/Hexagon fusions, Fusion Forecast, and random accidents.
- **P3R** has only Dyad (2-persona) and Special (3+ fixed-recipe) fusion. Triangle fusion is gone.
- **P5R** has no 3-way fusion. It adds Treasure Demons (rank-shift fusions), Group Guillotine special recipes, Fusion Alarm, Network Fusion, Itemize/Gallows/Lockdown, and Traits.

### Cited Findings

**Arcana charts (per-game data required)**
- Each game ships its own arcana chart as data. aqiu384 stores `fusion-chart.json` per game as {races, table}. P3R has 22 arcana in its chart. P4G uses a separate `golden-fusion-chart.json` (23 arcana, adding Aeon and Jester). P5R uses `roy-fusion-chart.json` (24 arcana, adding Faith and Councillor), separate from vanilla P5's chart. [code] — [aqiu384 repo](https://github.com/aqiu384/megaten-fusion-tool)
- P4G's comp-config arcana list: Fool through Judgement, then Aeon, Jester, World. P5R's list: the 22 major arcana plus Faith, Councillor, World. P5R also has "X P" race variants for party (Picaro/party) personas. P3R's list includes Aeon. [code] — [aqiu384 repo](https://github.com/aqiu384/megaten-fusion-tool)
- Some cells of each chart are invalid: some arcana combinations cannot be fused ("Some Arcana combinations cannot be fused"). — [Megami Tensei Wiki: Fusion](https://megatenwiki.com/wiki/Fusion)
- P5: the official guide claims Judgement can fuse with Justice/Strength/Chariot/Death, but chinhodado notes "this is actually not the case in game". Official charts can be wrong. — [chinhodado README](https://github.com/chinhodado/persona5_calculator)

**Result-level formula (normal, different arcana)**
- P3 rule: the result is "the first one whose base level is greater than the average of the base levels of the material Personas." — [Megami Tensei Wiki: Fusion](https://megatenwiki.com/wiki/Fusion)
- chinhodado's P5 implementation: `level = 1 + floor((p1.level + p2.level)/2)`. It walks the result arcana's personas in ascending order, picks the first with `persona.level >= level`, and skips special and rare personas. [code] — [chinhodado FusionCalculator.ts](https://github.com/chinhodado/persona5_calculator)
- aqiu384 uses `lvlModifier = 0.5` for normal Persona fusion. Its reverse lookup picks the first result-arcana level L with `(lvlA + lvlB)/2 + 0.5 <= L`, which is the same as chinhodado's rule for integer levels. If the computed result equals an ingredient, it bumps to the next persona up. [code] — [aqiu384 per-fusion-chart.ts / smt-nonelem-fusions.ts](https://github.com/aqiu384/megaten-fusion-tool)
- A P5R Steam guide states the formula as avg base level + 0.5 or + 1, rounded up to the next persona of that arcana. It says fusion uses BASE (default) levels, not current levels. — [Steam guide: How Fusion Works (P5R)](https://steamcommunity.com/sharedfiles/filedetails/?id=2880182811); [TheGamer P5R fusion chart](https://www.thegamer.com/persona-5-royal-p5r-fusion-chart-cheapest-recipes-compendium/)
- P5R edge case: if the result exceeds the arcana's highest level, you get the highest-level persona. If that persona is a Confidant ultimate whose Confidant isn't maxed, you get the next one down instead. The guide's author says not every detail is verified. — [Steam guide (P5R)](https://steamcommunity.com/sharedfiles/filedetails/?id=2880182811)

**Same-arcana fusion**
- P3: when both materials share an arcana, the result is "the first Persona whose base level falls below the average". — [Megami Tensei Wiki: Fusion](https://megatenwiki.com/wiki/Fusion)
- chinhodado P5 code: it walks the arcana in descending order and picks the first persona with `level <= 1 + floor(avg)`, skipping special personas, rare personas, and either ingredient. [code] — [chinhodado FusionCalculator.ts](https://github.com/chinhodado/persona5_calculator)
- aqiu384 uses one same-race function for all Persona games: `lvl1 + lvl2 + 2 >= 2*resultLvl`, excluding the ingredients' own levels. [code] — [aqiu384 per-nonelem-fusions.ts](https://github.com/aqiu384/megaten-fusion-tool)
- P5R: if the down-ranked result would be a parent, the game takes the next one down. If there is none, the fusion is unavailable. — [Steam guide (P5R)](https://steamcommunity.com/sharedfiles/filedetails/?id=2880182811)

**Triangle / 3-way and multi-persona fusion**
- P3 (original/FES/P3P) Triangle: the arcana comes from fusing the two lowest-level personas, then fusing that result with the highest-level persona. The level rule is the same as normal fusion. — [Megami Tensei Wiki: Fusion](https://megatenwiki.com/wiki/Fusion)
- aqiu384 config flags:
  - `hasTripleFusion: true` for P3 (vanilla/FES/P3P) and P4/P4G.
  - `hasTripleFusion: false` for P3R and P5/P5R.
  - The triple-fusion level modifier is 4.25, versus 0.5 for normal fusion.
  [code] — [aqiu384 p3r/p4/p5 compendium.module.ts; pq2/models/per-fusion-chart.ts](https://github.com/aqiu384/megaten-fusion-tool)
- P3R fusion types are "Dyad fusion (combining two Personas) and Special Fusion (combining 3 or more Personas)". — [Gematsu (official P3R details)](https://www.gematsu.com/2023/12/persona-3-reload-details-aigis-koromaru-ken-shinjiro-velvet-room-facilities-and-network-functionality); [Samurai Gamers P3R:EA fusion guide](https://samurai-gamers.com/persona-3-reload/p3re-persona-fusion-guide/)
- P4G: Normal (2) and Triangle (3) are available early. Cross (4), Pentagon (5), and Hexagon (6) unlock later. Igor adds 4–6 persona fusion on July 10. — [PC Gamer P4G fusion guide](https://pcgamer.com/persona-4-golden-fusion-guide-forecast); [Megami Tensei Wiki: Fusion](https://megatenwiki.com/wiki/Fusion)
- P5/P5R: "There is no longer 3-way fusion." — [chinhodado README](https://github.com/chinhodado/persona5_calculator)
- aqiu384's recipe generator detects "tri-exclusive races", meaning arcana with no 2-persona fissions (e.g., some P4G arcana only reachable by triangle fusion). For those it routes through triple-fission recipes. [code] — [aqiu384 recipe-generator.ts](https://github.com/aqiu384/megaten-fusion-tool)

**Special fusions (fixed recipes)**
Each game ships a list of fixed recipes as data (`special-recipes.json`). Examples from aqiu384's data [code] — [aqiu384 repo](https://github.com/aqiu384/megaten-fusion-tool):

| Game | Example recipes |
|---|---|
| P3R | Messiah = Orpheus + Thanatos. Orpheus Telos = Thanatos, Asura, Chi You, Metatron, Helel, Messiah. Satanael (P3R DLC) = Orpheus, Michael, Thanatos, Satan, Helel, Lucifer. Arsene (DLC) = Tam Lin, Jack-o'-Lantern, Neko Shogun. Also Black Frost, Alice, Kohryu, Norn, Mada, Mara, Susano-o, Masakado, Beelzebub, Asura, Metatron, Lucifer. 22 entries in total. |
| P4G | Izanagi-no-Okami takes 12 ingredients (Izanagi, Sandman, Nata Taishi, Girimehkala, Norn, Okuninushi, Orthrus, Kartikeya, Mithra, Tzitzimitl, Cu Chulainn, Legion). Also Yatsufusa, Futsunushi, Mahakala, Beelzebub, Black Frost, and others. |
| P5R | Satanael = Arsene, Anzu, Ishtar, Satan, Lucifer, Michael. Izanagi-no-Okami and Izanagi-no-Okami Picaro each have their own 6-persona recipe. |

- In P5R, treasure demons appear in special-recipes with empty arrays, meaning they are not fusable. [code] — [aqiu384 repo](https://github.com/aqiu384/megaten-fusion-tool)
- P3 (original): special recipes needing more than four personas are unavailable until September 18. FES has no Special Fusions, and P3P has dual recipes for Orpheus by protagonist gender. P3R timing rules are not documented on the wiki. — [Megami Tensei Wiki: Fusion](https://megatenwiki.com/wiki/Fusion)
- P5R Group Guillotine:
  - Fuses 3+ personas by preset recipes, and those results can only be made this way. It cannot cause an accident. — [ludo.guide P5R Velvet Room](https://www.ludo.guide/guide/persona-5-royal/velvet-room)
  - Recipes with 4+ ingredients need Strength Rank 8 (per ludo.guide). Conflict: the Megami Tensei Wiki says group fusion unlocks at Strength Rank 5, and rpgsite says Rank 1 unlocks Group Guillotine and Rank 5 gives a "Guillotine Booster: an increase to the range of group fusions you can do." The rpgsite/ludo pattern (Rank 1 unlock, later ranks expand) seems most consistent. — [rpgsite Strength Confidant](https://www.rpgsite.net/feature/5486-persona-5-fusing-solutions-for-the-twins-confidant-cooperation-twin-wardens-caroline-justine-strength); [Megami Tensei Wiki: Fusion](https://megatenwiki.com/wiki/Fusion); [ludo.guide](https://www.ludo.guide/guide/persona-5-royal/velvet-room)
- P5R Advanced/Group fusion can be done "even without the required components in stock". The game auto-buys registered ingredients from the compendium. — [Samurai Gamers P5R fusion guide](https://samurai-gamers.com/persona-5/persona-fusion-guide/)

**Treasure demons / rare personas (P5R only)**
- The rare personas are Regent, Queen's Necklace, Stone of Scone, Koh-i-Noor, Orlov, Emperor's Amulet, Hope Diamond, Crystal Skull, plus Orichalcum in Royal. — [chinhodado README](https://github.com/chinhodado/persona5_calculator); [aqiu384 roy-fusion-prereqs.json](https://github.com/aqiu384/megaten-fusion-tool)
- Fusion rules for rare personas — [chinhodado README](https://github.com/chinhodado/persona5_calculator):
  - Rare + normal X gives a persona in X's arcana one or two ranks above or below X. The direction and step size depend on the rare persona and X's arcana.
  - The step is relative to X's CURRENT level. chinhodado assumes base level.
  - Rare + rare uses the normal formula.
  - Rare personas can never be a fusion result. Any result that lands on a rare persona is skipped.
- chinhodado code: `modifier = rareCombos[mainArcana][rareIndex]`, then index into the arcana list by that modifier, skipping special and rare entries in the same direction. [code] — [chinhodado FusionCalculator.ts](https://github.com/chinhodado/persona5_calculator)
- aqiu384 encodes this as `roy-element-chart.json`: a 24-arcana by 9-treasure table of signed rank shifts (e.g., Fool row: 2, 1, 1, -1, -1, -1, -1, 1, 1). [code] — [aqiu384 repo](https://github.com/aqiu384/megaten-fusion-tool)
- Example: Arsene + Queen's Necklace gives Obariyon at Arsene levels 1–7 and High Pixie at levels 8–15. Treasure demons offer 5 trait options instead of 3. — [Steam guide (P5R)](https://steamcommunity.com/sharedfiles/filedetails/?id=2880182811)
- Unlock/recruit locations per treasure demon (e.g., Regent: "Recruit from Museum or Path of Chemdah"; Orichalcum: "Recruit from Laboratory") are encoded as prereqs. [code] — [aqiu384 roy-fusion-prereqs.json](https://github.com/aqiu384/megaten-fusion-tool)

**Element/jewel personas (P3R/P4G)**
- aqiu384 sets an empty `elementTable` for both P3R and P4G, so neither game has element- or treasure-style rank-shift personas in that model. [code] — [aqiu384 p3r/p4 compendium.module.ts](https://github.com/aqiu384/megaten-fusion-tool)

**Fusion accidents**
- P4 (base; assumed to apply to Golden, unconfirmed):
  - 1/64 chance on 2-persona fusion and 1/32 on 3-persona fusion.
  - Indicated by "?" icons over the attendants.
  - Normal accident: a persona of any arcana except Fool, 10 levels below the protagonist.
  - Wild-card accident: a Fool persona 3 levels above the protagonist.
  - Source: [Megami Tensei Wiki: Fusion Accident](https://megatenwiki.com/wiki/Fusion_Accident)
- P4G: "accidents can occur when fusing 2-3 Personas." — [Megami Tensei Wiki: Fusion](https://megatenwiki.com/wiki/Fusion)
- P5R accidents are normally very rare but rise sharply during a Fusion Alarm after the first action. Buying personas from the compendium during an alarm also raises the chance. — [Megami Tensei Wiki: Fusion Accident](https://megatenwiki.com/wiki/Fusion_Accident)
- P5R alarm-accident outcomes — [Megami Tensei Wiki: Fusion Accident](https://megatenwiki.com/wiki/Fusion_Accident):
  - A Guillotine accident gives a randomized skillset from 11 configurations (one strengthened persona) or 14 (two strengthened).
  - A Gallows accident gives no EXP but 5/10/15 stat points.
  - An Electric Chair accident usually gives incense, with a rare skill card or accessory. Some cards (e.g., Psy Boost, Curse Boost) are obtainable only this way.
- aqiu384's recipe generator excludes personas flagged `fusion: 'accident'` as ingredients, so accident-only personas need special handling. [code] — [aqiu384 recipe-generator.ts](https://github.com/aqiu384/megaten-fusion-tool)

**Fusion Alarm (P5R)**
- Trigger: alarms unlock after securing Kaneshiro's treasure route (earliest June 21). After that they trigger randomly following repeated Metaverse victories, with odds rising per win. Fortune Rank 8 "Celestial Reading" triggers one instantly. — [Megami Tensei Wiki: Fusion Alarm](https://megatenwiki.com/wiki/Fusion_Alarm)
- Effect on a 2-persona fusion — [Megami Tensei Wiki: Fusion Alarm](https://megatenwiki.com/wiki/Fusion_Alarm):
  - +15 random stat points.
  - It "inherits the maximum possible skills".
  - 1–3 skills mutate, usually to the next skill in the same family.
  - The result has a yellow name, and using it again during the alarm guarantees an accident.
- Lockdown and incense cannot cause accidents. — [Megami Tensei Wiki: Fusion Alarm](https://megatenwiki.com/wiki/Fusion_Alarm)
- During an alarm, itemization yields a stronger version of the item, and incense stat gains double in Lockdown. — [ludo.guide](https://www.ludo.guide/guide/persona-5-royal/velvet-room)

**Network Fusion (P5R)**
- Unlocked late game and needs an internet connection. Once per day, a standard fusion can use one persona drawn at random from other players' personas. — [Megami Tensei Wiki: Fusion](https://megatenwiki.com/wiki/Fusion)
- P3R's "Network Functions" only show what other players did on a day. They are not a fusion feature. — [Gematsu](https://www.gematsu.com/2023/12/persona-3-reload-details-aigis-koromaru-ken-shinjiro-velvet-room-facilities-and-network-functionality)
- P4G network features (Voice, SOS) are not fusion-related either. — [Megami Tensei Wiki: Persona 4 Golden](https://megatenwiki.com/wiki/Persona_4_Golden)

**Fusion Forecast (P4G)**
Date-based bonuses — [Megami Tensei Wiki: Fusion Forecast](https://megatenwiki.com/wiki/Fusion_Forecast):
- Effect types: +2 random stats, guaranteed skill change, Social Link EXP multiplier (1.1x at rank 1 up to 1.5x at rank 10), or learning a set or random-attribute skill.
- Some dates require a specific persona or arcana, e.g., Apr 21 "Fuse Archangel: stat increase and learn Agi"; Jan 11 "Use an Aeon Persona: learn Enduring Soul"; Jan 14 "Use Fool and Judgement Personas: learn Salvation".

### Inferences
- The core engine can be shared, but needs per-game flags: `hasTripleFusion` (P4G only among the three), multi-fusion arity (P4G 4–6), `hasTreasureRankShift` (P5R), the special-recipe list, and per-game arcana charts. P3R and P5R have the same fusion "shape" (Dyad + Special), but P5R adds treasure demons.
- Because P5R treasure fusion depends on the ingredient's CURRENT level, P5R recipes are not purely a function of persona identity. The recommender either needs current levels of owned personas or must flag those results as level-dependent.
- Accidents, the Fusion Alarm, and Network Fusion are random and should not appear in deterministic recipe trees. At most they can be "opportunity" tips. Fusion Forecast (P4G) is deterministic by in-game date, so with the user's date it could drive "fuse X today" recommendations.

### Gaps
- P3R normal fusion, same-arcana, and special-fusion unlock timing (e.g., whether a Sept 18-style gate exists) are not documented on the wikis I could reach. aqiu384 treats P3R like the other games (same 0.5 modifier), but I found no written P3R confirmation.
- I found no source on fusion accidents in P3R (Velvet Room page mentions only the visual).
- Exact P4G triangle level formula: the code uses a 4.25 modifier, but I found no prose source confirming the in-game rule for Golden.
- Exact unlock date or trigger for P5R Network Fusion is not found ("late game" only).

---

## 2. Restrictions (level cap, social link/confidant ranks, story/quest unlocks, DLC, NG+)

### Takeaway
All three games:
- block fusing a result above the protagonist's level (P5R lets you bypass this with Strength Rank 10 "Special Treatment" for a fee);
- gate each arcana's ultimate persona behind a max (rank 10) Social Link/Confidant;
- have a few story, request, or NG+ gated personas and DLC personas that cannot be fused unless owned.

These gates are well captured as data in aqiu384's per-game `demon-unlocks.json`.

### Cited Findings

**Level cap**
- P4G: "You can't create Personas higher in level than the MC." Example: at level 15 you can't fuse a level-17 persona. — [PC Gamer P4G guide](https://pcgamer.com/persona-4-golden-fusion-guide-forecast)
- P5R: a fused persona's "level cannot exceed the Protagonist's current level." — [Samurai Gamers P5R](https://samurai-gamers.com/persona-5/persona-fusion-guide/)
- P5R Strength Rank 10: "Unlocks Special Treatment, allowing you to pay cash to break the rules and fuse Persona above your level." — [rpgsite](https://www.rpgsite.net/feature/5486-persona-5-fusing-solutions-for-the-twins-confidant-cooperation-twin-wardens-caroline-justine-strength)

**Max-rank Social Link / Confidant gates**
- P3R (aqiu384 demon-unlocks "Maxed Social Link") — [aqiu384 p3r/data/demon-unlocks.json](https://github.com/aqiu384/megaten-fusion-tool) [code]:
  - Susano-o: Fool 10. Futsunushi: Magician 10. Scathach: Priestess 10. Alilat: Empress 10. Odin: Emperor 10. Kohryu: Hierophant 10. Cybele: Lovers 10. Thor: Chariot 10. Melchizedek: Justice 10. Arahabaki: Hermit 10. Lakshmi: Fortune 10. Atavaka: Strength 10. Attis: Hanged 10. Thanatos: Death 10. Yurlungur: Temperance 10. Beelzebub: Devil 10. Chi You: Tower 10. Helel: Star 10. Sandalphon: Moon 10. Asura: Sun 10. Messiah: Judgement 10. Metatron: Aeon 10.
  - Orpheus Telos: "Max all Social Links".
  - P3R also has "Maxed Teammate Link" (Linked Episodes) gates: Surt (Junpei), Horus (Akihiko), Byakko (Koromaru), Michael (Ken), Hell Biker (Shinjiro), Saturnus (Ryoji).
- P4G ("Maxed Social Link") — [aqiu384 p4/data/golden-demon-unlocks.json](https://github.com/aqiu384/megaten-fusion-tool) [code]:
  - Loki: Fool. Mada: Magician. Scathach: Priestess. Isis: Empress. Odin: Emperor. Kohryu: Hierophant. Ishtar: Lovers. Futsunushi: Chariot. Sraosha: Justice. Ongyo-Ki: Hermit. Norn: Fortune. Zaou-Gongen: Strength. Attis: Hanged. Mahakala: Death. Vishnu: Temperance. Beelzebub: Devil. Shiva: Tower. Helel: Star. Sandalphon: Moon. Asura: Sun. Lucifer: Judgement. Kaguya: Aeon. Magatsu-Izanagi: Jester.
  - Izanagi-no-Okami: "Clear True Ending".
  - The Megami Tensei Wiki confirms that maxing Social Links yields key items enabling certain fusions, and that Izanagi-no-Okami becomes fusable in NG+. — [Megami Tensei Wiki: Fusion](https://megatenwiki.com/wiki/Fusion)
- P5R ("Maxed Confidant") — [aqiu384 p5/data/roy-demon-unlocks.json](https://github.com/aqiu384/megaten-fusion-tool) [code]:
  - Vishnu: Fool. Futsunushi: Magician. Cybele: Priestess. Mother Harlot: Empress. Odin: Emperor. Kohryu: Hierophant. Ishtar: Lovers. Chi You: Chariot. Metatron: Justice. Ongyo-Ki: Hermit. Lakshmi: Fortune. Zaou-Gongen: Strength. Attis: Hanged. Alice: Death. Ardha: Temperance. Beelzebub: Devil. Mada: Tower. Lucifer: Star. Sandalphon: Moon. Asura: Sun. Satan: Judgement. Maria: Faith. Vohu Manah: Councillor.
- P5R Story Progression gates — [aqiu384 roy-demon-unlocks.json](https://github.com/aqiu384/megaten-fusion-tool) [code]:
  - Black Frost: clear request "One Who Bullies Bullies". Bugs: clear "The Lovesick Cyberstalking Girl".
  - Chimera, Macabre, Loa, Byakhee, Hastur, Alilat, Fafnir: Third Semester unlocked.
  - Satanael: "Cleared Good Ending, New Game+".
  - Supporting: "Loa, Fafnir, and Hastur are available only in the Third Semester" — [TheGamer](https://www.thegamer.com/persona-5-royal-p5r-fusion-chart-cheapest-recipes-compendium/). "One group fusion result is New Game+ only" — [Megami Tensei Wiki: Fusion](https://megatenwiki.com/wiki/Fusion).
- P3R Story/Request gates — [aqiu384 p3r/data/demon-unlocks.json](https://github.com/aqiu384/megaten-fusion-tool) [code]:
  - Tartarus floors: Mothman ("Yabbashah I 82"), Decarabia ("Tziah I 143"), Lilith ("Harabah I 193"), Houou ("Harabah II 225").
  - Elizabeth's requests: King Frost (#24), Nebiros (#49), Hua Po (#77), Thoth (#78), Lucifer (#81), Masakado (#87).
- P3R Elizabeth requests were revamped: no need to accept them, no limit on concurrent requests, fewer deadlines. — [Megami Tensei Wiki (fandom): Persona 3 Reload](https://megamitensei.fandom.com/wiki/Persona_3_Reload)
- P5R Strength Confidant rank requests require specific personas with specific skills, e.g., Rank 1: Jack Frost with Mabufu; Rank 10: Seth with High Counter. — [rpgsite](https://www.rpgsite.net/feature/5486-persona-5-fusing-solutions-for-the-twins-confidant-cooperation-twin-wardens-caroline-justine-strength)

**DLC personas**
- P3R DLC sets — [aqiu384 p3r demon-unlocks.json](https://github.com/aqiu384/megaten-fusion-tool) [code]:
  - "Persona 5 Set 1": Arsene, Captain Kidd, Zorro, Carmen, Goemon, Johanna, Milady, Robin Hood, Cendrillon.
  - "Persona 5 Set 2": Satanael, Seiten Taisei, Mercurius, Hecate, Kamu Susano-o, Anat, Astarte, Loki, Vanadis.
  - "Persona 4 Set": Izanagi, Magatsu-Izanagi, Kaguya.
  - These are defaulted locked in the tool.
  - Episode Aigis (`aeg-demon-unlocks.json`) lists only these DLC gates and none of the social-link gates.
- P5R DLC — [aqiu384 roy-demon-unlocks.json](https://github.com/aqiu384/megaten-fusion-tool) [code]:
  - Orpheus F, Izanagi, Orpheus, Raoul, Athena, Ariadne, Asterius, Thanatos, Magatsu-Izanagi, Kaguya, Tsukiyomi, Messiah, Izanagi-no-Okami.
  - Most come as base plus "Picaro" sets.
- DLC personas cannot be created through fusion. — [TheGamer](https://www.thegamer.com/persona-5-royal-p5r-fusion-chart-cheapest-recipes-compendium/)
- chinhodado "assumes that you own no DLC persona by default" and skips unowned DLC results in fusion; this is configurable in settings. — [chinhodado README](https://github.com/chinhodado/persona5_calculator)
- P4G: aqiu384's P4G unlock data has no DLC category (Story and Maxed Social Link only). [code] — [aqiu384 repo](https://github.com/aqiu384/megaten-fusion-tool)

**Episode Aigis**
- "the Persona Compendium carries over from your base game save file." — [Prima Games EA Elizabeth requests](https://primagames.com/gaming/how-to-complete-all-episode-aigis-elizabeth-requests-in-persona-3-reload)
- Episode Aigis has Elizabeth's requests (59 total). Requests #18, 25, 56, and 57 involve special fusions (e.g., Pale Rider, Kohryu). — [Prima Games](https://primagames.com/gaming/how-to-complete-all-episode-aigis-elizabeth-requests-in-persona-3-reload)
- aqiu384 treats Episode Aigis as a separate game config (`p3e`) with its own demon data (`aeg-demon-data.json`, e.g., different heart-item levels and extra innate skills such as Ananta gaining Growth 2), skill data, and unlocks. [code] — [aqiu384 p3r/compendium.module.ts](https://github.com/aqiu384/megaten-fusion-tool)

### Inferences
- Required player inputs per game:
  - protagonist level (hard cap; P5R needs a flag for Special Treatment);
  - per-arcana SL/Confidant rank (rank 10 = ultimate unlocked);
  - P3R teammate Linked Episodes completed;
  - request/story flags (P3R Elizabeth request numbers, Tartarus floor, P5R third semester, NG+);
  - DLC ownership toggles.
- Episode Aigis should be modeled as a fourth "game mode" with different persona data and no Social Link gates. Whether ultimate personas are fusable in EA without links (the unlock file suggests no SL gating) is uncertain.
- aqiu384's `demon-unlocks.json` schema ({category, unlocked default, conditions: {persona: requirement text}}) is a ready-made model for an app's "locked by" filter. Its requirement strings are human text, not machine-checkable predicates, so the app would need to map them to structured conditions.

### Gaps
- Episode Aigis: no confirmed source on whether ultimate personas (normally SL-gated) are fusable, or what level cap applies (Aigis's level).
- P3R: no confirmed in-game date gate for special fusions.
- P4G: exact names of SL max-rank key items not found. Also unknown whether Margaret's requests unlock any fusions (none listed in aqiu384 data).
- Whether P3R Elizabeth requests or Episode Aigis requests block anything beyond the six listed personas.

---

## 3. Skill inheritance rules per game (slots, types, chosen vs random, SL bonuses, skill cards, P5R itemization/electric chair, P5R Traits)

### Takeaway
- **All three games:** players CHOOSE inherited skills, and personas cap at 8 skills.
- **Number of inheritable skills:** scales with the total number of skills across the ingredients. Documented for P4G and P5R; P3R's table is unconfirmed.
- **Inheritance type:** each persona has a hidden type that bans certain elements (e.g., Ice can't inherit Fire). Unique/signature skills never pass on.
- **Skill cards:** bypass inheritance type and are the main way to inject skills.
  - P3R: from Shuffle Time "Sword" cards, duplicated at Naganaki Shrine's Inari.
  - P4G: from Shuffle Time, Chagall Cafe, and Tanaka, copied by Margaret/Marie for money.
  - P5R: from Itemization (Electric Chair), copied by Yusuke.
- **P5R only:** adds Traits (choose 1 of 3, or 5 with treasure demons), plus Gallows (sacrifice gives EXP plus one random skill) and Lockdown (learns a resistance).

### Cited Findings

**Chosen vs random**
- P3R: players "can now select which inherited skills they keep". — [Megami Tensei Wiki (fandom): Persona 3 Reload](https://megamitensei.fandom.com/wiki/Persona_3_Reload)
- P4G: "When fusing Personas, the player can now select which skills to inherit." — [Megami Tensei Wiki: Persona 4 Golden](https://megatenwiki.com/wiki/Persona_4_Golden)
- P5R: "The player is able to choose which skills are inherited." — [Megami Tensei Wiki: Fusion](https://megatenwiki.com/wiki/Fusion)
- aqiu384: `hasManualInheritance: true` for P3R, P4G, and P5R. It is false for vanilla P3/P4, which used random weighted inheritance. [code] — [aqiu384 compendium.module.ts files](https://github.com/aqiu384/megaten-fusion-tool)
- P3P (older) used weighted random inheritance by type, e.g., the Slash type weights Slash 119, Strike 15, Pierce 15, Almighty 3, Recovery 3, Support 3, Special 15. — [Megami Tensei Wiki: Skill Inheritance](https://megatenwiki.com/wiki/Skill_Inheritance)

**Count of inheritable skills**
- P4G table (by number of distinct skills across all ingredients): 0–5 → 1; 6–8 → 2; 9–11 → 3; 12–23 → 4; 24+ → 5. — [Megami Tensei Wiki: Skill Inheritance](https://megatenwiki.com/wiki/Skill_Inheritance)
- P5R table (by total parent skills): 3–5 → 1; 6–8 → 2; 9–11 → 3; 12–23 → 4; 24–31 → 5; 32+ → 6. "Normal Fusion caps at 4 inherited skills". Duplicates and non-inheritable skills still count toward the total. — [Steam guide (P5R)](https://steamcommunity.com/sharedfiles/filedetails/?id=2880182811)
- A GameFAQs answer gives a similar P5R chart with slightly different boundaries (9–12 → 3, 13–23 → 4, 42–99 → 8). Treat the exact boundaries as uncertain. — [GameFAQs P5R Q&A](https://gamefaqs.gamespot.com/ps4/260936-persona-5-royal/answers/621537-how-many-skills-can-you-inherit-from-treasure-demons)
- Inferred from the tables: in 2-persona fusion with at most 8 skills each (max 16 total), the practical P5R max is 4. Fusion Alarm "inherits the maximum possible skills". — [Megami Tensei Wiki: Fusion Alarm](https://megatenwiki.com/wiki/Fusion_Alarm)
- Max skill slots: aqiu384 sets `maxSkillSlots: 8` for P3R and P4G and overrides to 10 for P5R. The 10 appears to be the recipe-generator picker size (it is divided into two halves of 5 in the component), not the in-game skill cap, which is 8 plus a trait slot. [code] — [aqiu384 p5/compendium.module.ts; recipe-generator.component.ts](https://github.com/aqiu384/megaten-fusion-tool)
- P5R: personas have a 9th slot reserved for the trait. — [ludo.guide](https://www.ludo.guide/guide/persona-5-royal/velvet-room)

**Inheritance types (element restrictions)**
- P5R inheritance types as 12-bit masks over [phy, gun, fir, ice, ele, win, psy, nuk, ble, cur, ail, rec] — [aqiu384 p5/data/comp-config.json](https://github.com/aqiu384/megaten-fusion-tool) [code]:
  - phys: phy, gun, ail, rec only.
  - fire: no ice. ice: no fire. elec: no wind. wind: no elec. psy: no nuke. nuke: no psy.
  - bless: no phy, gun, curse, ailment. curse: no phy, gun, bless, recovery. ailment: no bless, recovery. healing: no phy, gun, curse.
  - support and almighty: everything. none: nothing.
  - Support, passive, and almighty skill categories are not in the mask, so they are always inheritable.
- Corroboration: support skills (but not healing), almighty, and passive skills are inheritable regardless of type, signature skills can't be passed on, and Gun counts as Physical. — [Steam guide (P5R)](https://steamcommunity.com/sharedfiles/filedetails/?id=2880182811)
- Example: "an Ice-inheritance Persona cannot inherit Fire magic." — [Megami Tensei Wiki: Fusion](https://megatenwiki.com/wiki/Fusion)
- P4G types — [Megami Tensei Wiki: Skill Inheritance](https://megatenwiki.com/wiki/Skill_Inheritance):
  - Phys can't inherit Fire, Ice, Elec, Wind, or Ailment.
  - Ice no Fire. Elec no Wind. Wind no Elec.
  - Light no Dark or Ailment. Dark no Light or Recovery.
  - Almighty and Support can inherit everything.
- aqiu384 also keeps P4's old random weight table (`inheritance-types.json` ratios) for vanilla P4. [code] — [aqiu384 repo](https://github.com/aqiu384/megaten-fusion-tool)
- P3R has about 31 inheritance types over [slash, strike, pierce, fire, ice, elec, wind, light, dark, ailment, recovery, support]. Examples: strikeA (no slash), iceA (no fire), darkA (no light, no recovery), iceD/iceL variants, strikeB/slashB (restrict most magic), lidarkA (no phys of any kind), ailment, recovery, almighty (all). This reflects P3R's three physical sub-types. [code] — [aqiu384 p3r/data/comp-config.json](https://github.com/aqiu384/megaten-fusion-tool)
- Unique skills never pass on, e.g., Alice's Die for Me! — [Megami Tensei Wiki (fandom): Fusion](https://megamitensei.fandom.com/wiki/Fusion). Another example: Lucifer's Morningstar in P5R — [GameFAQs](https://gamefaqs.gamespot.com/ps4/260936-persona-5-royal/answers/621537-how-many-skills-can-you-inherit-from-treasure-demons)

**Social Link / Confidant fusion EXP bonus**
- P4G: each SL rank adds levels to a fused persona of that arcana, from rank 1 = "1 level + 10% of next level's EXP" to rank 10 = "5 levels + 10% of next level's EXP". Fusion Forecast can multiply this by 1.1–1.5x. — [Megami Tensei Wiki: Confidant/Social Link](https://megatenwiki.com/wiki/Confidant)
- P4G: "the boost won't be affected by the MC's level". — [PC Gamer](https://pcgamer.com/persona-4-golden-fusion-guide-forecast)
- P5R: a higher Confidant rank gives more bonus EXP for same-arcana fusions. No numbers found. — [Samurai Gamers P5R](https://samurai-gamers.com/persona-5/persona-fusion-guide/); [Megami Tensei Wiki: Confidant](https://megatenwiki.com/wiki/Confidant)
- P3R: Social Links "grant you bonus experience points when creating new Personas via Fusion". No numbers found. — [Windows Central P3R tips](https://windowscentral.com/gaming/7-tips-and-tricks-for-persona-3-reload-i-wish-i-knew-before-playing)

**Skill cards**
- P3R — [Megami Tensei Wiki: Skill Card](https://megatenwiki.com/wiki/Skill_Card); [Megami Tensei Wiki (fandom): P3R](https://megamitensei.fandom.com/wiki/Persona_3_Reload); [Windows Central](https://windowscentral.com/gaming/7-tips-and-tricks-for-persona-3-reload-i-wish-i-knew-before-playing):
  - The Shuffle Time Sword Minor Arcana gives a random skill card instead of a weapon.
  - Cards are duplicated at the Inari shrine (Naganaki Shrine).
  - Cards are also found in Tartarus chests opened with Twilight Fragments.
- aqiu384's P3R skill data tags about 229 skills with a "Sword N" source (e.g., Agi "Sword 2", Agilao "Sword 6"). This suggests the card pool is tied to Sword-card tiers or floors. [code] — [aqiu384 p3r/data/skill-data.json](https://github.com/aqiu384/megaten-fusion-tool)
- P3R (P3P-era claim, disputed): Samurai Gamers' card page says cards come from leveling personas, antiques, Tanaka, Mitsuru exam rewards, and Elizabeth requests. Reader comments say this describes P3P, not P3R. Treat as unreliable for P3R. — [Samurai Gamers P3R skill cards](https://samurai-gamers.com/persona-3-reload/p3re-skill-cards-list-and-guide/)
- Episode Aigis example: request #21, "Sarasvati with Agilao", is done by fusing Shiisaa + Mokoi, then applying an Agilao card found in Malebolge chests. — [Prima Games](https://primagames.com/gaming/how-to-complete-all-episode-aigis-elizabeth-requests-in-persona-3-reload)
- P4G — [Megami Tensei Wiki: Skill Card](https://megatenwiki.com/wiki/Skill_Card):
  - Shuffle Time Sword cards give a random skill card, ranked by dungeon. Some cards are Shuffle-exclusive (Sonic Punch, Single Shot, Null Poison).
  - Chagall Cafe has exclusives (Debilitate, Heat Riser, Insta-Heal).
  - Tanaka sells Growth 2 (Jul 11, 2011) and Auto-Mataru (Jan 10, 2012).
  - Give a card to Marie or Margaret to buy copies.
  - aqiu384's P4G skill data stores a card source per skill (e.g., Hama → "Principality"). [code] — [aqiu384 repo](https://github.com/aqiu384/megaten-fusion-tool)
- P5R — [Megami Tensei Wiki: Skill Card](https://megatenwiki.com/wiki/Skill_Card); [Steam guide (P5R)](https://steamcommunity.com/sharedfiles/filedetails/?id=2880182811):
  - Found in the world, obtained from Shadows by negotiation, or made by itemizing the right persona (Royal requires a Blank Card).
  - Yusuke duplicates cards.
  - A Fusion Alarm upgrades itemized results.
  - Skill cards ignore inheritance type.
- P5R itemization data: every Royal persona has an `item` (Electric Chair result, e.g., Alilat → Mabufudyne) and an `itemr` (Fusion Alarm variant, e.g., Alilat → Diamond Dust). [code] — [aqiu384 p5/data/roy-demon-data.json](https://github.com/aqiu384/megaten-fusion-tool)
- P5R Electric Chair has no daily limit in Royal. It unlocks after securing the Museum treasure route. — [ludo.guide](https://www.ludo.guide/guide/persona-5-royal/velvet-room); [Megami Tensei Wiki: P5R](https://megatenwiki.com/wiki/Persona_5_Royal)

**P5R Gallows, Lockdown, Traits**
- Gallows (Strengthening): sacrificing one persona gives EXP and randomly passes on one of its skills. — [Megami Tensei Wiki: Fusion](https://megatenwiki.com/wiki/Fusion)
- Lockdown (Strength Rank 3): the persona learns a resistance passive for one of its weaknesses. The tier depends on level: Lv 1–25 Dodge, 26–33 Evade, 34–52 Resist, 53–62 Null, 63–74 Repel, 75–99 Drain. — [ludo.guide](https://www.ludo.guide/guide/persona-5-royal/velvet-room); [rpgsite](https://www.rpgsite.net/feature/5486-persona-5-fusing-solutions-for-the-twins-confidant-cooperation-twin-wardens-caroline-justine-strength)
- Strength Rank 8 adds Isolation, which improves Lockdown. — [rpgsite](https://www.rpgsite.net/feature/5486-persona-5-fusing-solutions-for-the-twins-confidant-cooperation-twin-wardens-caroline-justine-strength)
- Traits — [Samurai Gamers P5R](https://samurai-gamers.com/persona-5/persona-fusion-guide/); [Steam guide](https://steamcommunity.com/sharedfiles/filedetails/?id=2880182811); [Megami Tensei Wiki: Skill Inheritance](https://megatenwiki.com/wiki/Skill_Inheritance):
  - Choose the result's trait from either ingredient's trait or the result's default.
  - Shared traits add a bonus option. Treasure demons add 3 traits, for 5 options in total.
  - DLC persona traits can't be inherited. "Ultimate Vessel" is treasure-demon exclusive.
  - All 232 Royal persona entries in aqiu384 data carry a `trait` field. [code]

**P3R-specific: Persona Conception (hearts) and Theurgy**
- In P3R, some fused personas carry an item obtained when the persona reaches a certain level ("Persona Conception"). — [Gematsu](https://www.gematsu.com/2023/12/persona-3-reload-details-aigis-koromaru-ken-shinjiro-velvet-room-facilities-and-network-functionality)
- aqiu384 encodes this as `heart` plus `heartlvl` on 75 P3R personas, e.g., Ananta → "Soul Sea Drop" at Lv 78 (Lv 76 in Episode Aigis). [code] — [aqiu384 p3r data](https://github.com/aqiu384/megaten-fusion-tool)
- Theurgy is a gauge-based special-attack system tied to characters, not to fusion. The protagonist's Fusion Spells are now Theurgy. — [Megami Tensei Wiki (fandom): P3R](https://megamitensei.fandom.com/wiki/Persona_3_Reload)
- Episode Aigis: Aigis's new Theurgy "Dreamfest" unlocks by registering Succubus and Incubus in the compendium. This makes compendium registration a progression goal. — [Prima Games](https://primagames.com/gaming/how-to-complete-all-episode-aigis-elizabeth-requests-in-persona-3-reload)
- Owning a duplicate Persona card from Shuffle Time gives bonus EXP to all personas of that arcana. — [Megami Tensei Wiki (fandom): P3R](https://megamitensei.fandom.com/wiki/Persona_3_Reload)

### Inferences
- The recommender needs per-persona data: inheritance type and unique/non-inheritable skill flags. Per-skill data needs element/category and skill-card source (P3R Sword tier, P4G shop/Shuffle, P5R itemize source persona). P5R additionally needs traits and itemize results (normal and alarm).
- Skill planning works like a constraint problem. The skill budget per fusion is set by the ingredients' total skill count (P4G/P5R table, max about 4 per normal fusion). Inheritance-type masks restrict which skills can flow into which persona. Skill cards are an escape hatch that ignores types, so "owned skill cards" is a high-value input.
- P5R's Electric Chair turns personas into skill cards, so "fuse X, itemize for card Y" is a valid recommendation path unique to P5R.

### Gaps
- P3R inheritance COUNT table: no source found. It may match P4G/P5R, but this is unconfirmed.
- P3R/P3R:EA SL fusion bonus EXP values: no source.
- P5R Confidant EXP values by rank: no source.
- Whether P3R skill cards ignore inheritance type (true in P4G/P5R): not confirmed for P3R.
- P3R Inari duplication cost or time: not found (P3P took 5 days per the Skill Card page; P3R unknown).

---

## 4. Compendium mechanics (registration, re-summon cost, discounts)

### Takeaway
In all three games you register a persona (free) to snapshot its current level, stats, and skills, then re-summon it for money. Cost scales with the persona's power. Neither open-source calculator has the exact formula: both approximate it, and chinhodado explicitly says its cost "is estimated and is not accurate".

### Cited Findings
- P4G: registering is free. Margaret's compendium re-summons at the recorded level for a fee. — [PC Gamer](https://pcgamer.com/persona-4-golden-fusion-guide-forecast)
- P3R: you can register a persona's current trained level, and "Once a Persona has been registered, you can summon it again for a monetary fee." — [Gematsu](https://www.gematsu.com/2023/12/persona-3-reload-details-aigis-koromaru-ken-shinjiro-velvet-room-facilities-and-network-functionality)
- P3R: registering "will save a Persona's current level and all the abilities they have learned." — [Windows Central](https://windowscentral.com/gaming/7-tips-and-tricks-for-persona-3-reload-i-wish-i-knew-before-playing)
- The general fee is relative to the demon's power "based on its level and saved statistics". No formula is given. — [Megami Tensei Wiki: Persona Compendium](https://megatenwiki.com/wiki/Persona_Compendium)
- aqiu384 cost approximation: `computePrice = 2000 + (sum of base stats)^2` for P3R, P4G, and P5R. Vanilla P3 uses `2000 + 3*(sum)^2`. The recipe generator sorts candidate recipes by this price and picks the cheapest. [code] — [aqiu384 compendium.module.ts; recipe-generator.ts](https://github.com/aqiu384/megaten-fusion-tool)
- Check of that approximation against prices players reported for P5R: Pixie ¥2,196 (formula on base stats gives ¥2,169), Silky ¥2,676 (¥2,625), and ¥255,010 for personas with maxed stats (¥247,025). It runs 1-3% low. Compendium discounts are not modelled. — [GameFAQs, compendium discounts](https://gamefaqs.gamespot.com/boards/260936-persona-5-royal/78710445) and search excerpts, 2026-12-12
- P5R Special Treatment fee (fusing above your level): no formula found. Players report up to ¥40k for 5-10 levels over, about ¥150k for 20 and ¥350k for 30. The app uses `400 * (levels over)^2`, which fits those three. Read from search excerpts only; the forum thread is on the vanilla P5 board, so check it in game. — [GameFAQs](https://gamefaqs.gamespot.com/boards/835628-persona-5/78116120); [IRN Post](https://irnpost.com/persona-5-royal-strength-confidant-guide/)
- Most P5R guides in that search put Special Treatment at Strength rank 5 and a discount on it (VIP Treatment) at rank 10. rpgsite says rank 10. The app waits for rank 10. Check in game.
- chinhodado: "Note: the cost is estimated and is not accurate." — [chinhodado README](https://github.com/chinhodado/persona5_calculator)
- P5R Group Guillotine auto-purchases registered ingredients you lack. — [Samurai Gamers P5R](https://samurai-gamers.com/persona-5/persona-fusion-guide/)
- In P5R, buying from the compendium during a Fusion Alarm raises the accident chance. — [Megami Tensei Wiki: Fusion Accident](https://megatenwiki.com/wiki/Fusion_Accident)
- Episode Aigis inherits the base-game compendium from the save. — [Prima Games](https://primagames.com/gaming/how-to-complete-all-episode-aigis-elizabeth-requests-in-persona-3-reload)
- Compendium sizes in aqiu384 data (entries, including some non-fusable): P3R 194, P4G 205 golden-specific entries, P5R 232. TheGamer cites "197" personas for the P5R compendium. [code] — [aqiu384 repo](https://github.com/aqiu384/megaten-fusion-tool); [TheGamer](https://www.thegamer.com/persona-5-royal-p5r-fusion-chart-cheapest-recipes-compendium/)

### Inferences
- "Registered in compendium" (plus its saved skill set) is effectively "owned" for recipe purposes, at a cost. The recommender should treat compendium entries as purchasable ingredients and party personas as free ingredients. Money is then a meaningful constraint input.
- Any displayed costs should be labeled as estimates unless the exact per-game formula is reverse-engineered, e.g., from save-file or game-data research covered by a separate workstream.

### Gaps
- Exact summon-cost formulas per game, and any discounts (e.g., P5R Lavenza/Strength-related or late-game discounts), were not found in reliable sources.
- The P5R compendium count conflicts: 197 (TheGamer) vs 232 entries in aqiu384 data, which likely includes party/Picaro/DLC/treasure entries.

---

## 5. Player inputs and how existing calculators handle them; algorithmic considerations (fusion trees, recipe finders)

### Takeaway
Existing tools are mostly stateless: they give forward and reverse recipes for one fusion step. Ownership is handled only through DLC and unlock toggles stored in settings. aqiu384's Recipe Generator is the closest thing to a "fusion path" engine: given a target persona and desired skills (with source personas), it greedily builds two ingredient chains, picking the cheapest pairs by estimated price and respecting inheritance masks. Neither tool searches from the user's actual inventory, uses protagonist level, or uses SL ranks beyond unlock toggles. That gap is the opportunity for a real tree/graph search.

### Cited Findings
- aqiu384 features (README): Fusion Table, Normal/Triple Forward and Reverse calculators, Recipe Generator (covers "Persona"), Fixed Skill Inheritance, Skill Table, DLC Demon/Persona Settings. — [aqiu384 GitHub](https://github.com/aqiu384/megaten-fusion-tool)
- aqiu384 data files per game [code] — [aqiu384 repo](https://github.com/aqiu384/megaten-fusion-tool):
  - P3R: `demon-data.json` (persona: lvl, race, inherits type, resists, skills with learn levels, stats, heart, heartlvl), `skill-data.json`, `fusion-chart.json`, `special-recipes.json`, `demon-unlocks.json`, `party-data.json`, `enemy-data.json`, plus Episode Aigis variants (`aeg-*`).
  - P4G: `golden-*` overrides plus `inheritance-types.json`.
  - P5R: `roy-*`, including `roy-element-chart.json` (treasure shifts), `roy-fusion-prereqs.json`, and `roy-accessories.json`.
- aqiu384 unlock settings model: `demon-unlocks.json` groups personas into categories ("Story Progression", "Maxed Social Link/Confidant", "Maxed Teammate Link", "Downloadable Content"). Each has a default `unlocked` flag and per-persona condition text. The user toggles these, and settings persist under a `settingsKey` such as 'p3r-fusion-tool-settings'. [code] — [aqiu384 repo](https://github.com/aqiu384/megaten-fusion-tool)
- aqiu384 Recipe Generator algorithm (recipe-generator.ts) [code] — [aqiu384 recipe-generator.ts](https://github.com/aqiu384/megaten-fusion-tool):
  - (a) For the target, get its special recipe, or else enumerate all 2-persona fissions (or triple fissions for tri-exclusive arcana).
  - (b) Sort them by summed estimated price and pick the cheapest pair whose combined inheritance masks cover all desired skills' elements, excluding accident-only and tri-exclusive ingredients.
  - (c) Split desired skills between a left and right chain by inheritance compatibility (`divideInheritSkills`), with passive and support skills balanced to either side.
  - (d) For each chain, `createFusionFull` and `createFusionPath` do a bounded search connecting a skill-source persona to the needed ingredient. They try one direct fusion step first, then a two-step meet-in-the-middle (forward fusions of A against fissions of E), then detours via same-arcana or element personas. Each intermediate is checked to keep the needed inheritance bits.
  - The output is linear chains rather than an exhaustive tree.
- chinhodado (P5/P5R) — [chinhodado FusionCalculator.ts](https://github.com/chinhodado/persona5_calculator):
  - `getRecipes(persona)` enumerates all arcana pairs that produce the target arcana and brute-forces every persona pair in those arcanas through `fuseNormal`. It adds rare-persona recipes and filters to those whose result equals the target.
  - `getAllResultingRecipesFrom(persona)` gives forward results.
  - Special personas return their fixed recipe. Results are one level deep.
  - The DLC-owned list is configurable, and it assumes rare personas are at base level.
- Recipe enumeration scale: the arcana charts have 253 cells for P3R (triangular, 22 arcana), 529 for P4G (full square, 23 arcana), and 300 for P5R (24 arcana). The marked invalid cells are 23 (P3R), 9 (P4G), and 51 (P5R). The P3R and P5R counts include the diagonal/blank padding, so the true number of invalid pairs is uncertain. With about 200 personas, single-step reverse lookups are cheap: enumerate pairs over valid arcana pairs, about O(n^2) worst case. [code, my count] — [aqiu384 repo](https://github.com/aqiu384/megaten-fusion-tool)

### Inferences
- Highest-value player inputs, roughly in order of how much they prune or enable recommendations:
  1. Game (+ Episode Aigis mode).
  2. Protagonist level, a hard cap on results and ingredients. For P5R, also a Special Treatment flag.
  3. Owned personas, with current levels and current skills. Current level matters for P5R treasure fusion; skills matter for inheritance planning.
  4. Compendium registrations with saved skills, purchasable at a cost.
  5. Money budget.
  6. SL/Confidant ranks per arcana (unlocks ultimates and sizes EXP bonuses).
  7. Story progress/date: P4G Fusion Forecast and July 10 multi-fusion unlock; P5R third semester and alarm unlock; P3R Tartarus floor and Elizabeth requests.
  8. DLC owned.
  9. Owned skill cards, and P5R Strength rank (Group Guillotine, Lockdown, Special Treatment).
  10. NG+ status.
- Algorithm sketch suited to "trees from what I own":
  - Model the state as a multiset of available personas (owned ∪ compendium-purchasable).
  - Reverse-expand the target with bounded-depth search (IDDFS or best-first/A*), costing each node by estimated compendium price and fusion steps.
  - Memoize "cheapest way to obtain persona P" (a DP over the recipe graph, Dijkstra-style where cost(P) = min over recipes of the sum of ingredient costs, with owned = 0 and compendium = price). This avoids combinatorial explosion, since each persona has at most a few hundred 2-recipes.
  - Treat special recipes as fixed hyper-edges.
  - Apply level-cap and unlock filters as node constraints.
  - Skill requirements turn this into a constrained search: track the needed-skills bitset and inheritance mask, as aqiu384 does. Inherited-skill budgets cap how many skills can propagate per step (for P5R, about 4 per normal fusion unless an alarm is active).
- The known DP caveat applies: the same physical persona can't be consumed twice. Shared sub-ingredients in a tree should be duplicated (re-bought or re-fused) or checked against inventory counts. The P4G/P5R rule that you can hold only one copy of a persona at a time makes this matter.
- For a compendium checklist with "how to fuse" trees, a precomputed single-level reverse table plus an on-demand cheapest-tree DP per click should be fast enough client-side.

### Gaps
- I did not find documentation, in either repo or elsewhere, of an existing tool that searches from a user's owned inventory or a save file, or that builds full multi-level trees. Other community tools (e.g., web "fusion search from party" tools) were not examined.
- Hold limits per game (party/stock size, one copy per persona) were not verified from sources in this session. They matter for tree feasibility.
- Exact compendium cost formulas, needed for the "cheapest tree" cost function, remain unknown. aqiu384 uses an approximation.
