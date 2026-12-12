/**
 * Shared constants for P3R and P5R save parsers.
 * Offsets, keys, and magic bytes from Luckyseer and change-of-heart.
 */

/** P3R Steam save encryption key (31 bytes, ASCII) */
export const P3R_XOR_KEY = 'ae5zeitaix1joowooNgie3fahP5Ohph'

/** P3R GVAS magic bytes (little-endian) */
export const P3R_GVAS_MAGIC = 0x53415647 // 'GVAS'

/** P3R encrypted Steam save magic bytes (little-endian) */
export const P3R_STEAM_MAGIC = 0x0b650015

/** P5R AES key (base64), decoded to 32 bytes */
export const P5R_AES_KEY_B64 = '3lOZS0kYSoOOtkC4c7IDfvNXnxIprUPTlUGVC3yBJF0='

/** P5R DATA container magic */
export const P5R_DATA_MAGIC = 0x41544144 // 'DATA'

/** CRC-32/MPEG-2 polynomial (MSB-first, no final XOR) */
export const CRC32_POLY = 0x04c11db7

/**
 * P3R SaveDataArea offsets (index values, not byte offsets).
 * Some saves shift all of these by +4; p3r.ts detects that from the data.
 */
export const P3R_OFFSETS_V1 = {
  // Compendium: 464 persona entries × 12 uint32 words
  compendiumBase: 7261,
  compendiumCount: 464,

  // Protagonist persona stock: 12 personas × 12 uint32 words
  personaStockBase: 13086,
  // Episode Aigis: Aigis's stock, same record layout
  aigisStockBase: 18718,

  // Protagonist stats
  playerLevel: 13074,
  playerHP: 13070,
  playerSP: 13071,
  playerEXP: 13075,

  // Money
  money: 7257,

  // Social stats (raw points, not ranks)
  socialStats: {
    academics: 5352,
    charm: 5354,
    courage: 5356,
  },

  // Social Links: 22 links at indices 5300–5342 (step 2)
  // Each link rank is in the low byte of the word
  socialLinksBase: 5300,
  socialLinksCount: 22,
  socialLinksStep: 2,

  // Party members: other 9 members at 13246 + n×176 (n=0..8)
  partyBase: 13246,
  partyStride: 176,
  partyCount: 9,

  // Inventory/item bag: skill cards category 7
  itemBagBase: 5368,
  skillCardsCategory: 7,
  skillCardsLocalIdBase: 1,
  skillCardsSize: 1024,
}

/**
 * P3R persona record bit layout (12 uint32 words).
 * From Luckyseer js/persona-entry.js and js/persona-skills.js.
 */
export const P3R_PERSONA_RECORD = {
  wordSize: 12,
  flags: { word: 0, shift: 0, mask: 0xffff },
  id: { word: 0, shift: 16, mask: 0xffff },
  level: { word: 1, shift: 0, mask: 0xffff },
  exp: { word: 2, shift: 0, mask: 0xffffffff },
  // words 3-6 contain 8 uint16 skill IDs (words 3–4 = skills 0–3, words 5–6 = skills 4–7)
  skillsStart: 3,
  skillsCount: 8,
  // word 7 = stats: Str | Mag<<8 | End<<16 | Agi<<24
  statsWord: 7,
  // word 8 low byte = Luck
  luckWord: 8,
}

/**
 * P5R payload (0x31 flat struct) offsets (byte offsets).
 * From change-of-heart docs/FORMAT.md and core/editor.py.
 */
export const P5R_OFFSETS = {
  // Header (read separately before decompression)
  // playtime (u32), day (u8), time-of-day (u8), difficulty (u8), level (u8), etc.

  // Money (u32)
  money: 0x35c0,

  // Social stats: 5× u16 points (Knowledge, Charm, Proficiency, Guts, Kindness)
  socialStats: {
    knowledge: 0x139e0,
    charm: 0x139e2,
    proficiency: 0x139e4,
    guts: 0x139e6,
    kindness: 0x139e8,
  },

  // Confidants: 23 entries × 16 bytes at 0x136A0
  // Format: [6 pad][u16 save_id @+6][u16 rank @+8][u16 points @+10][4 pad]
  confidantsBase: 0x136a0,
  confidantsCount: 23,
  confidantsStride: 16,

  // Party members: 10 members × stride 0x2B0, starting at 0x2C
  partyBase: 0x2c,
  partyStride: 0x2b0,
  partyCount: 10,

  // Joker level within party entry: +0x0C
  jokerLevelOffset: 0x0c,
  // Other members' level within party entry: +0x3C
  otherLevelOffset: 0x3c,

  // Persona stock: 12 slots × stride 0x30, at member base + 0x38
  personaStockOffset: 0x38,
  personaStockStride: 0x30,
  personaStockCount: 12,

  // Compendium registration bitmask: 232 bits (29 bytes) at 0x09973
  compendiumMask: 0x09973,
  compendiumMaskSize: 29,
  compendiumMaskMirror: 0x21e83,

  // Velvet Room records: 232+ × 0x30 at 0x04270
  velvetRoomBase: 0x04270,
  velvetRoomStride: 0x30,
  velvetRoomRecordCount: 232, // covers base game; DLC may have more
  velvetRoomMirror: 0x1c780,

  // Day counter (unreliable; use header day instead)
  dayCounter: 0x3d70,

  // Event flags bitfield: 0x2F200–0x30700 (4096 bits)
  eventFlagsBase: 0x2f200,
  eventFlagsSize: 0x1500,

  // Activity log: text at 0x17050
  activityLogBase: 0x17050,

  // Player names: 0x13840–0x139AC
  nameBase: 0x13840,
  nameSize: 0x16c,
}

/**
 * P5R persona stock record bit layout (0x30 bytes).
 * From change-of-heart core/parser.py.
 */
export const P5R_PERSONA_RECORD = {
  byteSize: 0x30,
  flags: { offset: 0x00, type: 'u16' },
  personaId: { offset: 0x02, type: 'u16' },
  level: { offset: 0x04, type: 'u8' },
  unknown: { offset: 0x05, type: 'u8' },
  trait: { offset: 0x06, type: 'u16' },
  exp: { offset: 0x08, type: 'u32' },
  skills: { offset: 0x0c, type: 'u16', count: 8 },
  stats: { offset: 0x1c, type: 'u8', count: 5 }, // Str, Mag, End, Agi, Luk
}

/**
 * Map persona ID to canonical slug for cross-game consistency.
 * Loaded from data/canonical/personas.json at runtime.
 * This is a placeholder; the actual map is built from game data.
 */
export interface PersonaIdMap {
  [personaId: number]: string | undefined
}

/**
 * Map skill ID to canonical slug.
 * Loaded from game-specific skills.json at runtime.
 */
export interface SkillIdMap {
  [skillId: number]: string | undefined
}

/**
 * Error factory helpers.
 */
export const parseErrors = {
  invalidMagic: (got: number): Error => ({
    code: 'INVALID_MAGIC',
    message: `Invalid magic bytes: ${got.toString(16)}`,
    recoverable: false,
  } as any),

  unsupportedVersion: (version: number): Error => ({
    code: 'UNSUPPORTED_VERSION',
    message: `Unsupported save version: ${version}`,
    recoverable: false,
  } as any),

  corruptData: (detail: string): Error => ({
    code: 'CORRUPT_DATA',
    message: `Save file appears corrupted: ${detail}`,
    recoverable: true,
  } as any),

  unknown: (detail: string): Error => ({
    code: 'UNKNOWN',
    message: `Unknown error: ${detail}`,
    recoverable: true,
  } as any),
}
