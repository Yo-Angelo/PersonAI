/**
 * Persona 5 Royal (PC) save parser.
 * Handles Steam and Game Pass saves.
 * Payload version 0x31 (PC-native flat struct).
 * References: Luckyseer/p3r-save-editor p5r/ (MIT), change-of-heart (j0nnyDiGITAL) and fiber-saveutil.
 */

import {
  P5R_AES_KEY_B64,
  P5R_OFFSETS,
} from './constants'
import {
  readMagicString,
  readU16LE,
  readU32LE,
  crc32,
  alignTo,
  decodeP5RPersona,
  decodeP5RHeader,
  sumStats,
} from './util'
// Numeric save ID → slug, from Luckyseer/p3r-save-editor p5r/data/*.json (MIT, see gvas-luckyseer.ts)
import saveIds from './p5r-ids.json'
import { LINK_NAMES } from '../types/playerState'
import type { PlayerState, ParseError, PersonaInStock } from '../types/playerState'
import { loadCompendium } from '../data/games'

const PERSONA_IDS: { [id: number]: string } = saveIds.personas
const SKILL_IDS: { [id: number]: string | undefined } = saveIds.skills

const P5R_HEADER_SIZE = 0x190

// IDs 1-21 follow LINK_NAMES.p5r. A romanced confidant's record switches to its
// own ID (23-31, 37), found by comparing consecutive real saves.
const CONFIDANT_IDS: { [id: number]: string | undefined } = {
  ...Object.fromEntries(LINK_NAMES.p5r.slice(0, 21).map((name, i) => [i + 1, name])),
  23: 'Priestess',
  24: 'Empress',
  25: 'Lovers',
  26: 'Hermit',
  27: 'Fortune',
  28: 'Death',
  29: 'Temperance',
  30: 'Devil',
  31: 'Star',
  33: 'Faith',
  35: 'Councillor',
  36: 'Faith',
  37: 'Faith',
}

/**
 * Decode P5R AES key from base64.
 */
const getP5RAESKey = (): Uint8Array => {
  const binaryString = atob(P5R_AES_KEY_B64)
  const bytes = new Uint8Array(binaryString.length)
  for (let i = 0; i < binaryString.length; i++) {
    bytes[i] = binaryString.charCodeAt(i)
  }
  return bytes
}

/**
 * Decrypt P5R DATA container using AES-256-CBC.
 * Returns the AES-encrypted payload (starting at 0x20, excluding header).
 */
const decryptP5RContainer = async (data: Uint8Array): Promise<Uint8Array> => {
  // Validate magic and structure
  const magic = readMagicString(data, 0, 4)
  if (magic !== 'DATA') {
    throw {
      code: 'INVALID_MAGIC',
      message: `Invalid DATA container magic: ${magic}`,
      recoverable: false,
    } as ParseError
  }

  // Read header fields
  const outerCRC = readU32LE(data, 0x04)
  const flags = readU32LE(data, 0x0c)
  const isEncrypted = (flags & 0x80000000) !== 0

  if (!isEncrypted) {
    // Already decrypted (Game Pass or manually decrypted)
    return data.slice(0x20)
  }

  const iv = data.slice(0x10, 0x20)
  const ciphertext = data.slice(0x20)

  // Validate outer CRC
  const computedCRC = crc32(data.slice(0x08), 0xffffffff)
  if (outerCRC !== computedCRC) {
    throw {
      code: 'CORRUPT_DATA',
      message: `Outer CRC mismatch: expected ${outerCRC.toString(16)}, got ${computedCRC.toString(16)}`,
      recoverable: true,
    } as ParseError
  }

  // Decrypt using Web Crypto API (browser)
  const cryptoAPI = crypto || globalThis.crypto
  if (!cryptoAPI || !cryptoAPI.subtle) {
    throw {
      code: 'UNKNOWN',
      message: 'Web Crypto API not available',
      recoverable: false,
    } as ParseError
  }

  const key = await cryptoAPI.subtle.importKey(
    'raw',
    getP5RAESKey(),
    { name: 'AES-CBC' },
    false,
    ['encrypt', 'decrypt'],
  )

  // Web Crypto insists on PKCS#7 padding but the save has none, so append an
  // encrypted padding block: E(padding XOR last ciphertext block).
  const paddingBlock = await cryptoAPI.subtle.encrypt(
    { name: 'AES-CBC', iv: ciphertext.slice(-16) },
    key,
    new Uint8Array(16).fill(16),
  )
  const padded = new Uint8Array(ciphertext.length + 16)
  padded.set(ciphertext)
  padded.set(new Uint8Array(paddingBlock, 0, 16), ciphertext.length)

  const decrypted = await cryptoAPI.subtle.decrypt({ name: 'AES-CBC', iv }, key, padded)

  return new Uint8Array(decrypted)
}

/**
 * Decompress zlib data using the native DecompressionStream API.
 */
const decompressZlib = async (data: Uint8Array): Promise<Uint8Array> => {
  if (!('DecompressionStream' in globalThis)) {
    throw {
      code: 'UNKNOWN',
      message: 'DecompressionStream not supported in this browser',
      recoverable: false,
    } as ParseError
  }

  try {
    const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate'))
    return new Uint8Array(await new Response(stream).arrayBuffer())
  } catch {
    throw {
      code: 'CORRUPT_DATA',
      message: 'Compressed save data is damaged',
      recoverable: true,
    } as ParseError
  }
}

/**
 * Parse P5R DATA container: decrypt AES, decompress, validate CRC, extract payload.
 */
const parseP5RContainer = async (
  data: Uint8Array,
): Promise<{ header: Uint8Array; payload: Uint8Array }> => {
  // Decrypt AES-256-CBC
  const aesDecrypted = await decryptP5RContainer(data)

  // Parse AES output: [header_size:2][header_size_comp:2][data_size:4][data_size_comp:4][save_flags:4][data_crc:4]
  const headerSize = readU16LE(aesDecrypted, 0)
  const headerSizeComp = readU16LE(aesDecrypted, 2)
  const dataSize = readU32LE(aesDecrypted, 4)
  const dataSizeComp = readU32LE(aesDecrypted, 8)
  const saveFlags = readU32LE(aesDecrypted, 12)
  const dataCRC = readU32LE(aesDecrypted, 16)

  // Header sizes count from the start of the file: 0x20 outer header + 0x20 sizes block
  const headerCompressed = (saveFlags & 0x01) !== 0
  const headerEnd = (headerCompressed ? headerSizeComp : headerSize) - 0x20
  const headerBytes = aesDecrypted.slice(0x20, headerEnd)
  const header = headerCompressed ? await decompressZlib(headerBytes) : headerBytes

  // SYSTEM.DAT uses the same container with a different header
  if (header.length !== P5R_HEADER_SIZE) {
    throw {
      code: 'CORRUPT_DATA',
      message: 'Not a game save slot (SYSTEM.DAT holds settings only)',
      recoverable: true,
    } as ParseError
  }

  // Data starts at the next 16-byte boundary
  const dataStart = alignTo(headerEnd, 16)
  const dataCompressed = (saveFlags & 0x02) !== 0
  const dataBytes = aesDecrypted.slice(
    dataStart,
    dataStart + (dataCompressed ? dataSizeComp : dataSize),
  )
  const payload = dataCompressed ? await decompressZlib(dataBytes) : dataBytes

  if (payload.length !== dataSize) {
    throw {
      code: 'CORRUPT_DATA',
      message: `Data size mismatch: expected ${dataSize}, got ${payload.length}`,
      recoverable: true,
    } as ParseError
  }

  // Validate data CRC
  const computedDataCRC = crc32(payload, 0xffffffff)
  if (dataCRC !== computedDataCRC) {
    throw {
      code: 'CORRUPT_DATA',
      message: `Data CRC mismatch: expected ${dataCRC.toString(16)}, got ${computedDataCRC.toString(16)}`,
      recoverable: true,
    } as ParseError
  }

  // Return header and payload together for further parsing
  return { header, payload }
}

/**
 * Extract registered personas. Record n holds persona ID n + 1, so a record only
 * counts if its ID matches its position and flag bit 0 is set.
 */
const extractCompendium = (payload: Uint8Array): NonNullable<PlayerState['registered']> => {
  const registered: NonNullable<PlayerState['registered']> = {}
  for (const [saveId, slug] of Object.entries(PERSONA_IDS)) {
    const id = Number(saveId)
    const offset = P5R_OFFSETS.velvetRoomBase + (id - 1) * P5R_OFFSETS.velvetRoomStride
    if (readU16LE(payload, offset + 2) === id && readU16LE(payload, offset) & 1) {
      const { level, stats } = decodeP5RPersona(payload, offset)
      registered[slug] = { level, statTotal: sumStats(stats) }
    }
  }
  return registered
}

/**
 * Extract protagonist's persona stock (12 slots).
 */
const extractPersonaStock = (payload: Uint8Array): PersonaInStock[] => {
  const stock: PersonaInStock[] = []
  const base = P5R_OFFSETS.partyBase + P5R_OFFSETS.personaStockOffset

  for (let slot = 0; slot < P5R_OFFSETS.personaStockCount; slot++) {
    const decoded = decodeP5RPersona(payload, base + slot * P5R_OFFSETS.personaStockStride)

    // ID 200, the only persona carried in the epilogue, is not in the compendium: skip it
    const id = PERSONA_IDS[decoded.personaId]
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
 * Extract confidant ranks. Records are in no fixed order and hold their own
 * confidant ID; confidants not met yet have no record and stay at rank 0.
 */
const extractConfidants = (payload: Uint8Array): { [name: string]: number } => {
  const confidants: { [name: string]: number } = Object.fromEntries(
    LINK_NAMES.p5r.map((name) => [name, 0]),
  )

  for (let i = 0; i < P5R_OFFSETS.confidantsCount; i++) {
    const offset = P5R_OFFSETS.confidantsBase + i * P5R_OFFSETS.confidantsStride
    const name = CONFIDANT_IDS[readU16LE(payload, offset + 6)]
    if (name) confidants[name] = readU16LE(payload, offset + 8)
  }

  return confidants
}

/**
 * Extract money.
 */
const extractMoney = (payload: Uint8Array): number => {
  return readU32LE(payload, P5R_OFFSETS.money, 0)
}

/**
 * Main P5R save parser.
 */
export const parseP5RSave = async (file: File): Promise<PlayerState | ParseError> => {
  try {
    const buffer = await file.arrayBuffer()
    const data = new Uint8Array(buffer)

    // Verify DATA magic
    if (readMagicString(data, 0, 4) !== 'DATA') {
      return {
        code: 'INVALID_MAGIC',
        message: 'Not a valid P5R DATA.DAT file',
        recoverable: false,
      }
    }

    // Parse container: decrypt, decompress, validate CRC
    const result = await parseP5RContainer(data)
    const { header: headerData, payload } = result

    // Parse header
    const header = decodeP5RHeader(headerData)

    // Reject PS4-converted saves (version 0x2D)
    const payloadVersion = readU32LE(payload, 0)
    if (payloadVersion === 0x2d000000 || payloadVersion === 0x2d) {
      return {
        code: 'UNSUPPORTED_VERSION',
        message:
          'PS4-converted save (0x2D format). Load this save in-game on PC to convert it.',
        recoverable: false,
      }
    }

    // Party records start with Joker, whose member ID is 1
    if (readU16LE(payload, P5R_OFFSETS.partyBase + 0x14) !== 1) {
      return {
        code: 'CORRUPT_DATA',
        message: 'Save data is not in the expected layout',
        recoverable: true,
      }
    }

    // Extract game state
    const registered = extractCompendium(payload)
    const compendium = new Set(Object.keys(registered))
    const stock = extractPersonaStock(payload)
    const dlcIds = (await loadCompendium('p5r')).filter((p) => p.dlc).map((p) => p.id)
    // Header day 0 is 1 April 2016
    const date = new Date(Date.UTC(2016, 3, 1 + header.day))

    const playerState: PlayerState = {
      game: 'p5r',
      // Epilogue saves hold a story-fixed level in the party record, so use the header's
      level: header.level,
      date: {
        year: date.getUTCFullYear(),
        month: date.getUTCMonth() + 1,
        day: date.getUTCDate(),
      },
      ownedPersonas: stock,
      compendium,
      registered,
      linkRanks: extractConfidants(payload),
      money: extractMoney(payload),
      dlcOwned: dlcIds.some((id) => compendium.has(id) || stock.some((p) => p.id === id)),
    }

    return playerState
  } catch (err) {
    // DOMException has a `code` too, so rule out real errors first
    if (!(err instanceof Error) && typeof err === 'object' && err !== null && 'code' in err) {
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
export const parseP5RFile = async (fileInput: HTMLInputElement): Promise<PlayerState | ParseError> => {
  const files = fileInput.files
  if (!files || files.length === 0) {
    return {
      code: 'UNKNOWN',
      message: 'No file selected',
      recoverable: false,
    }
  }

  return parseP5RSave(files[0])
}
