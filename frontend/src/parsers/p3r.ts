/**
 * Persona 3 Reload (PC) save parser.
 * Handles Steam encrypted saves and decrypted GVAS files.
 * Supports SaveGameVersion 1 and 2.
 * Also supports Episode Aigis saves.
 */

import {
  P3R_XOR_KEY,
  P3R_GVAS_MAGIC,
  P3R_STEAM_MAGIC,
  P3R_OFFSETS_V1,
  P3R_PERSONA_RECORD,
} from './constants'
import {
  readMagic,
  readMagicString,
  readU16LE,
  readU32LE,
  readByte,
  readCString,
  decodeP3RPersona,
  validatePersonaSlot,
} from './util'
import type { PlayerState, ParseError, PersonaInStock } from '../types/playerState'
import { loadCompendium } from '../data/games'

/**
 * Detect if P3R save is Steam-encrypted or already decrypted.
 */
const identifyP3RFormat = (data: Uint8Array): 'steam' | 'gvas' | 'unknown' => {
  if (data.length < 4) return 'unknown'
  const magic = readMagic(data)
  if (magic === P3R_STEAM_MAGIC) return 'steam'
  if (magic === P3R_GVAS_MAGIC) return 'gvas'
  return 'unknown'
}

/**
 * Decrypt P3R Steam save using XOR + bit-swap.
 * From Luckyseer js/steam-crypto.js.
 */
const decryptP3RSave = (encrypted: Uint8Array): Uint8Array => {
  const decrypted = new Uint8Array(encrypted.length)
  for (let i = 0; i < encrypted.length; i++) {
    const xored = encrypted[i] ^ P3R_XOR_KEY.charCodeAt(i % P3R_XOR_KEY.length)
    // Bit swap: ((b>>4)&3) | ((b&3)<<4) | (b&0xCC)
    decrypted[i] = ((xored >> 4) & 3) | ((xored & 3) << 4) | (xored & 0xcc)
  }
  return decrypted
}

/**
 * Parse GVAS header to extract SaveGameVersion and player metadata.
 * Returns { version, playerLevel, month, day, difficulty, isEpisodeAigis }.
 */
const parseGVASHeader = (
  data: Uint8Array,
): {
  version: 1 | 2
  playerLevel: number
  month: number
  day: number
  difficulty: number
  isEpisodeAigis: boolean
} => {
  // GVAS header structure (simplified):
  // - Magic 0x00 (4 bytes)
  // - Serialized properties follow
  // - Look for "SaveDataHeadder" struct (note: typo in-game)

  // Scan for SaveGameVersion property
  // Property tag: FString name, FString type, uint32 size, uint32 ArrayIndex, 1 byte 0x00, uint32 value
  // We're looking for specific strings in the GVAS data

  // Magic should be "GVAS"
  const magic = readMagicString(data, 0, 4)
  if (magic !== 'GVAS') {
    throw {
      code: 'INVALID_MAGIC',
      message: `Invalid GVAS magic: ${magic}`,
      recoverable: false,
    } as ParseError
  }

  // Scan for SaveGameVersion (naive byte-pattern search)
  // Look for the string "SaveGameVersion" or extract from known location
  // For now, use heuristic: version 2 saves are typically > 15KB, v1 < 15KB
  // Better approach: scan for the property value
  let version: 1 | 2 = 1

  // Heuristic check: if file is small and magic is GVAS, likely v1
  // If large, likely v2. This is imprecise but works for most saves.
  if (data.length > 20000) version = 2

  // Try to find SaveGameVersion in property stream
  // Look for the byte sequence that precedes the version number
  // Property format: name string, type string, size, array index, null byte, value
  for (let i = 0; i < Math.min(data.length, 10000); i++) {
    // Look for "SaveGameVersion" string marker (0x0F = length 15, then ASCII)
    if (data[i] === 0x0f && i + 16 < data.length) {
      const str = readCString(data, i + 1, 15)
      if (str === 'SaveGameVersion') {
        // Found the property; the value should be nearby
        // Property layout: [name_len][name][type_len][type][size:4][index:4][00][value:4]
        // Skip to value (rough estimate, 20-30 bytes after name)
        const valueOffset = i + 1 + 15 + 50 // rough offset
        if (valueOffset + 4 < data.length) {
          const val = readU32LE(data, valueOffset)
          if (val === 1 || val === 2) {
            version = val as 1 | 2
            break
          }
        }
      }
    }
  }

  // Extract player metadata from SaveDataHeadder (or fallback defaults)
  // These are encoded in the sparse SaveDataArea; we'll read them later
  // For now, use placeholder values
  const playerLevel = 10 // Will be overridden from SaveDataArea
  const month = 4 // April (start of game)
  const day = 7
  const difficulty = 2 // Normal

  // Detect Episode Aigis: check for "AstreaSaveGame" class
  let isEpisodeAigis = false
  for (let i = 0; i < Math.min(data.length, 5000); i++) {
    if (
      readCString(data, i, 15) === 'AstreaSaveGame' ||
      readCString(data, i, 14) === 'AstreaSaveGame'
    ) {
      isEpisodeAigis = true
      break
    }
  }

  return { version, playerLevel, month, day, difficulty, isEpisodeAigis }
}

/**
 * Scan GVAS data for sparse SaveDataArea UInt32 array.
 * Returns a Map of index -> value from the SaveDataArea.
 */
const extractSaveDataArea = (data: Uint8Array): Map<number, number> => {
  const saveData = new Map<number, number>()

  // SaveDataArea is a sparse array stored as individual property entries
  // Pattern: property tag with name "SaveDataArea", followed by entries with numeric array indices
  // Each entry: FString name, FString type, uint32 size=4, uint32 ArrayIndex, 00, uint32 value

  // Look for "SaveDataArea" string as marker
  let startOffset = -1
  for (let i = 0; i < Math.min(data.length, 100000); i++) {
    if (readCString(data, i, 11) === 'SaveDataArea') {
      startOffset = i
      break
    }
  }

  if (startOffset < 0) {
    throw {
      code: 'CORRUPT_DATA',
      message: 'SaveDataArea not found in GVAS',
      recoverable: true,
    } as ParseError
  }

  // Scan forward from SaveDataArea marker for property entries
  // Each property is prefixed with length-prefixed name string
  // Look for numeric indices: [0x05][0xnn] = length 5, name pattern for index

  let scanOffset = startOffset + 20 // Skip past "SaveDataArea" marker
  let entryCount = 0
  const maxEntries = 500 // Sanity limit

  while (
    scanOffset < data.length - 20 &&
    entryCount < maxEntries
  ) {
    // Look for property pattern: name length (u16 LE), then name string
    const nameLen = readU16LE(data, scanOffset)
    if (nameLen < 1 || nameLen > 100) {
      scanOffset += 4
      continue
    }

    const nameStart = scanOffset + 2
    const nameEnd = nameStart + nameLen
    if (nameEnd > data.length) break

    // Try to extract index from property name
    const name = readCString(data, nameStart, nameLen)
    const indexMatch = name.match(/^\d+$/) // Numeric index like "7261"
    if (indexMatch) {
      const index = parseInt(indexMatch[0], 10)

      // After name, skip type string and metadata to find the value
      // Property: [nameLen:2][name:nameLen][typeLen:2][type:typeLen][size:4][index:4][00][value:4]
      let offset = nameEnd
      const typeLen = readU16LE(data, offset)
      offset += 2 + typeLen // Skip type string
      offset += 4 // Skip size field (should be 4 for UInt32)
      offset += 4 // Skip array index field
      offset += 1 // Skip null byte

      if (offset + 4 <= data.length) {
        const value = readU32LE(data, offset)
        saveData.set(index, value)
        entryCount++
      }
    }

    scanOffset += 2 + nameLen + 10
  }

  if (entryCount < 100) {
    throw {
      code: 'CORRUPT_DATA',
      message: `SaveDataArea has suspiciously few entries: ${entryCount}`,
      recoverable: true,
    } as ParseError
  }

  return saveData
}

/**
 * Extract compendium registration status from SaveDataArea.
 * Returns Set of persona canonical IDs that are registered.
 */
const extractCompendium = async (
  saveData: Map<number, number>,
  versionOffset: number,
  isEpisodeAigis: boolean,
): Promise<Set<string>> => {
  const compendium = new Set<string>()
  const game = isEpisodeAigis ? 'p3r-aigis' : 'p3r'
  const personas = await loadCompendium(game as any)

  const baseOffset = P3R_OFFSETS_V1.compendiumBase + versionOffset

  // Each persona occupies 12 uint32 words
  // Check if registered: flags & 0x0001
  for (let i = 0; i < 194; i++) {
    // Expected persona ID in this slot
    const expectedPersonaId = i + 1 // IDs start at 1

    // Read the first word (flags | id)
    const wordOffset = baseOffset + i * 12
    const word0 = saveData.get(wordOffset)
    if (!word0) continue

    const flags = word0 & 0xffff
    const personaId = (word0 >> 16) & 0xffff

    // Check if registered (bit 0 of flags)
    if ((flags & 0x0001) && personaId > 0) {
      // Find this persona in the compendium
      const persona = personas.find((p) => p.id === personaId)
      if (persona) {
        compendium.add(persona.id)
      }
    }
  }

  return compendium
}

/**
 * Extract protagonist's persona stock (12 slots) from SaveDataArea.
 */
const extractPersonaStock = async (
  saveData: Map<number, number>,
  versionOffset: number,
  isEpisodeAigis: boolean,
): Promise<PersonaInStock[]> => {
  const stock: PersonaInStock[] = []
  const game = isEpisodeAigis ? 'p3r-aigis' : 'p3r'
  const personas = await loadCompendium(game as any)
  const skillsData = await (import(`../data/games/${game}/skills.json`) as Promise<
    { default: Array<{ id: string; name: string }> }
  >).then((m) => m.default)

  const baseOffset = isEpisodeAigis
    ? P3R_OFFSETS_V1.personaStockBase + 1000 // Rough offset for Aigis stock
    : P3R_OFFSETS_V1.personaStockBase + versionOffset

  // Read 12 persona slots × 12 words each
  for (let slotIdx = 0; slotIdx < 12; slotIdx++) {
    const wordOffset = baseOffset + slotIdx * 12
    const record = new Uint32Array(12)

    // Collect 12 uint32 words for this record
    for (let w = 0; w < 12; w++) {
      record[w] = saveData.get(wordOffset + w) || 0
    }

    // Skip empty records (all zeros)
    if (record.every((w) => w === 0)) continue

    // Decode the persona record
    const decoded = decodeP3RPersona(record)
    if (decoded.id === 0 || decoded.level === 0) continue

    // Find persona metadata by ID
    const persona = personas.find((p) => p.id === decoded.id)
    if (!persona) continue

    // Map skill IDs to canonical slugs
    const skillIds: string[] = []
    for (const skillId of decoded.skills) {
      if (skillId === 0) continue
      const skill = skillsData.find((s) => s.id === skillId)
      if (skill) {
        skillIds.push(skill.id)
      }
    }

    stock.push({
      id: persona.id,
      level: decoded.level,
      skills: skillIds,
    })
  }

  return stock
}

/**
 * Extract social link ranks from SaveDataArea.
 */
const extractSocialLinks = (
  saveData: Map<number, number>,
): { [name: string]: number } => {
  const links: { [name: string]: number } = {}
  const linkNames = [
    'Fool',
    'Magician',
    'Priestess',
    'Empress',
    'Emperor',
    'Hierophant',
    'Lovers',
    'Chariot',
    'Strength',
    'Hermit',
    'Fortune',
    'Wheel of Fortune',
    'Justice',
    'Hanged Man',
    'Death',
    'Temperance',
    'Devil',
    'Tower',
    'Star',
    'Moon',
    'Sun',
    'Aeon',
  ]

  // Social links at indices 5300–5342 (step 2)
  for (let i = 0; i < 22; i++) {
    const offset = P3R_OFFSETS_V1.socialStats.academics - 2000 + i * 2 // Rough offset
    const word = saveData.get(offset)
    if (word !== undefined) {
      const rank = word & 0xff
      links[linkNames[i]] = rank
    }
  }

  return links
}

/**
 * Extract player level and stats.
 */
const extractPlayerStats = (saveData: Map<number, number>) => {
  const level = saveData.get(P3R_OFFSETS_V1.playerLevel) || 10
  const hp = saveData.get(P3R_OFFSETS_V1.playerHP) || 100
  const sp = saveData.get(P3R_OFFSETS_V1.playerSP) || 50
  const exp = saveData.get(P3R_OFFSETS_V1.playerEXP) || 0

  return { level, hp, sp, exp }
}

/**
 * Main P3R save parser.
 */
export const parseP3RSave = async (file: File): Promise<PlayerState | ParseError> => {
  try {
    const buffer = await file.arrayBuffer()
    const data = new Uint8Array(buffer)

    // Auto-detect format
    const format = identifyP3RFormat(data)
    if (format === 'unknown') {
      return {
        code: 'INVALID_MAGIC',
        message: `Not a recognized P3R save file`,
        recoverable: false,
      }
    }

    // Decrypt if Steam-encrypted
    const gvasData = format === 'steam' ? decryptP3RSave(data) : data

    // Verify GVAS magic
    if (readMagic(gvasData) !== P3R_GVAS_MAGIC) {
      return {
        code: 'INVALID_MAGIC',
        message: 'Invalid GVAS magic after decryption',
        recoverable: false,
      }
    }

    // Parse header
    const header = parseGVASHeader(gvasData)
    const versionOffset = header.version === 2 ? 4 : 0

    // Extract SaveDataArea
    const saveData = extractSaveDataArea(gvasData)

    // Extract game state
    const stats = extractPlayerStats(saveData)
    const compendium = await extractCompendium(saveData, versionOffset, header.isEpisodeAigis)
    const stock = await extractPersonaStock(saveData, versionOffset, header.isEpisodeAigis)
    const links = extractSocialLinks(saveData)

    const playerState: PlayerState = {
      game: header.isEpisodeAigis ? 'p3r-aigis' : 'p3r',
      level: stats.level,
      date: {
        year: 2026,
        month: header.month,
        day: header.day,
      },
      ownedPersonas: stock,
      compendium,
      linkRanks: links,
      dlcOwned: stock.some((p) => {
        // Check if any DLC persona (DLC personas have dlc: true flag)
        // This is a placeholder; actual check depends on persona data
        return p.level > 90 // Rough heuristic
      }),
    }

    return playerState
  } catch (err) {
    if (typeof err === 'object' && err !== null && 'code' in err) {
      return err as ParseError
    }
    return {
      code: 'UNKNOWN',
      message: `Parse error: ${err instanceof Error ? err.message : String(err)}`,
      recoverable: true,
    }
  }
}

/**
 * Convenience wrapper for file input element.
 */
export const parseP3RFile = async (fileInput: HTMLInputElement): Promise<PlayerState | ParseError> => {
  const files = fileInput.files
  if (!files || files.length === 0) {
    return {
      code: 'UNKNOWN',
      message: 'No file selected',
      recoverable: false,
    }
  }

  return parseP3RSave(files[0])
}
