/**
 * Persona 3 Reload (PC) save parser.
 * Handles Steam encrypted saves and decrypted GVAS files.
 * Supports both index layouts (some saves shift every index by +4).
 * Also supports Episode Aigis saves.
 */

import {
  P3R_XOR_KEY,
  P3R_GVAS_MAGIC,
  P3R_STEAM_MAGIC,
  P3R_OFFSETS_V1,
  P3R_PERSONA_RECORD,
} from './constants'
import { readMagic, decodeP3RPersona, sumStats } from './util'
import { readUint32Property } from './gvas-luckyseer'
// Numeric save ID → slug, from Luckyseer/p3r-save-editor data/*.json (MIT, see gvas-luckyseer.ts)
import saveIds from './p3r-ids.json'
import { LINK_NAMES } from '../types/playerState'
import type { PlayerState, ParseError, PersonaInStock } from '../types/playerState'
import { loadCompendium } from '../data/games'

const PERSONA_IDS: { [id: number]: string | undefined } = saveIds.personas
const SKILL_IDS: { [id: number]: string | undefined } = saveIds.skills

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

const corrupt = (message: string): ParseError => ({
  code: 'CORRUPT_DATA',
  message,
  recoverable: true,
})

/**
 * Read level and date from the SaveDataHeadder struct (sic). These are found by
 * name rather than by index, so the layout shift does not affect them.
 */
const readHeader = (data: Uint8Array) => {
  const level = readUint32Property(data, 'PlayerLevel', 'UInt32Property').get(0)
  const month = readUint32Property(data, 'Month', 'IntProperty').get(0)
  const day = readUint32Property(data, 'Day', 'IntProperty').get(0)
  if (!level || !month || !day) {
    throw corrupt('Save header has no player level or date')
  }
  return { level, month, day }
}

/**
 * List the numeric IDs registered in the compendium. The persona ID is the slot
 * number, so a record only counts if its ID equals its slot and flag bit 0 is set.
 */
const registeredIds = (saveData: Map<number, number>, shift: number): number[] => {
  const ids: number[] = []
  for (let slot = 1; slot < P3R_OFFSETS_V1.compendiumCount; slot++) {
    const word =
      saveData.get(
        P3R_OFFSETS_V1.compendiumBase + shift + slot * P3R_PERSONA_RECORD.wordSize,
      ) ?? 0
    if (word >>> 16 === slot && word & 1) ids.push(slot)
  }
  return ids
}

/**
 * Some saves shift every gameplay index by +4. The file's version field reads 2
 * for both layouts, so pick the one whose compendium records line up.
 */
const detectShift = (saveData: Map<number, number>): 0 | 4 => {
  const unshifted = registeredIds(saveData, 0).length
  const shifted = registeredIds(saveData, 4).length
  if (unshifted === shifted) {
    throw corrupt('Could not find the compendium in this save')
  }
  return shifted > unshifted ? 4 : 0
}

const readPersona = (saveData: Map<number, number>, start: number) =>
  decodeP3RPersona(
    Uint32Array.from(
      { length: P3R_PERSONA_RECORD.wordSize },
      (_, w) => saveData.get(start + w) ?? 0,
    ),
  )

/**
 * Extract the 12-slot persona stock (the protagonist's, or Aigis's in Episode Aigis).
 */
const extractPersonaStock = (
  saveData: Map<number, number>,
  base: number,
): PersonaInStock[] => {
  const stock: PersonaInStock[] = []

  for (let slot = 0; slot < 12; slot++) {
    const decoded = readPersona(saveData, base + slot * P3R_PERSONA_RECORD.wordSize)

    // Aigis's own persona (ID 12) is not fusable, so it has no entry and is skipped
    const id = PERSONA_IDS[decoded.id]
    if (!id) continue

    stock.push({
      id,
      level: decoded.level,
      skills: (decoded.skills as number[]).flatMap((s) => SKILL_IDS[s] ?? []),
    })
  }

  return stock
}

/**
 * Extract social link ranks. LINK_NAMES.p3r is in save order.
 */
const extractSocialLinks = (
  saveData: Map<number, number>,
  shift: number,
): { [name: string]: number } =>
  Object.fromEntries(
    LINK_NAMES.p3r.map((name, i) => [
      name,
      (saveData.get(
        P3R_OFFSETS_V1.socialLinksBase + shift + i * P3R_OFFSETS_V1.socialLinksStep,
      ) ?? 0) & 0xff,
    ]),
  )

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

    const header = readHeader(gvasData)
    const saveData = readUint32Property(gvasData, 'SaveDataArea', 'UInt32Property')
    const shift = detectShift(saveData)

    const isEpisodeAigis = new TextDecoder('latin1')
      .decode(gvasData)
      .includes('/Script/xrd777.AstreaSaveGame')
    const game = isEpisodeAigis ? 'p3r-aigis' : 'p3r'

    const registered: NonNullable<PlayerState['registered']> = {}
    for (const id of registeredIds(saveData, shift)) {
      const slug = PERSONA_IDS[id]
      if (!slug) continue
      const start = P3R_OFFSETS_V1.compendiumBase + shift + id * P3R_PERSONA_RECORD.wordSize
      const { level, stats } = readPersona(saveData, start)
      registered[slug] = { level, statTotal: sumStats(stats) }
    }
    const compendium = new Set(Object.keys(registered))
    const stockBase = isEpisodeAigis
      ? P3R_OFFSETS_V1.aigisStockBase
      : P3R_OFFSETS_V1.personaStockBase
    const stock = extractPersonaStock(saveData, stockBase + shift)
    const dlcIds = (await loadCompendium(game)).filter((p) => p.dlc).map((p) => p.id)

    const playerState: PlayerState = {
      game,
      level: header.level,
      date: {
        year: 2026,
        month: header.month,
        day: header.day,
      },
      ownedPersonas: stock,
      compendium,
      registered,
      // Episode Aigis has no social links
      linkRanks: isEpisodeAigis ? undefined : extractSocialLinks(saveData, shift),
      money: saveData.get(P3R_OFFSETS_V1.money + shift) ?? 0,
      dlcOwned: dlcIds.some((id) => compendium.has(id) || stock.some((p) => p.id === id)),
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
