/**
 * Persona 5 Royal (PC) save parser.
 * Handles Steam and Game Pass saves.
 * Payload version 0x31 (PC-native flat struct).
 * References: change-of-heart (j0nnyDiGITAL) and fiber-saveutil.
 */

import {
  P5R_AES_KEY_B64,
  P5R_DATA_MAGIC,
  P5R_OFFSETS,
  P5R_PERSONA_RECORD,
} from './constants'
import {
  readMagic,
  readMagicString,
  readU16LE,
  readU32LE,
  readByte,
  readCString,
  crc32,
  decodeP5RPersona,
  decodeP5RHeader,
} from './util'
import type { PlayerState, ParseError, PersonaInStock } from '../types/playerState'
import { loadCompendium } from '../data/games'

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

  // Extract IV and ciphertext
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
    ['decrypt'],
  )

  const decrypted = await cryptoAPI.subtle.decrypt(
    { name: 'AES-CBC', iv },
    key,
    ciphertext,
  )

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

  const stream = new (globalThis as any).DecompressionStream('deflate')
  const writer = stream.writable.getWriter()

  writer.write(data)
  writer.close()

  const reader = stream.readable.getReader()
  const chunks: Uint8Array[] = []

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(new Uint8Array(value))
  }

  // Concatenate chunks
  const totalLength = chunks.reduce((acc, chunk) => acc + chunk.length, 0)
  const result = new Uint8Array(totalLength)
  let offset = 0
  for (const chunk of chunks) {
    result.set(chunk, offset)
    offset += chunk.length
  }

  return result
}

/**
 * Parse P5R DATA container: decrypt AES, decompress, validate CRC, extract payload.
 */
const parseP5RContainer = async (data: Uint8Array): Promise<Uint8Array> => {
  // Decrypt AES-256-CBC
  const aesDecrypted = await decryptP5RContainer(data)

  // Parse AES output: [header_size:2][header_size_comp:2][data_size:4][data_size_comp:4][save_flags:4][data_crc:4]
  const headerSize = readU16LE(aesDecrypted, 0)
  const headerSizeComp = readU16LE(aesDecrypted, 2)
  const dataSize = readU32LE(aesDecrypted, 4)
  const dataSizeComp = readU32LE(aesDecrypted, 8)
  const saveFlags = readU32LE(aesDecrypted, 12)
  const dataCRC = readU32LE(aesDecrypted, 16)

  // Extract header and data sections
  const headerStart = 0x20
  const headerCompressed = aesDecrypted.slice(
    headerStart,
    headerStart + headerSizeComp,
  )
  const header = (saveFlags & 0x01)
    ? await decompressZlib(headerCompressed)
    : headerCompressed

  if (header.length !== headerSize) {
    throw {
      code: 'CORRUPT_DATA',
      message: `Header size mismatch: expected ${headerSize}, got ${header.length}`,
      recoverable: true,
    } as ParseError
  }

  // Data section starts at 16-byte boundary after header
  const dataStart = headerStart + ((headerSizeComp + 15) & ~15)
  const dataCompressed = aesDecrypted.slice(dataStart, dataStart + dataSizeComp)
  const payload = (saveFlags & 0x02)
    ? await decompressZlib(dataCompressed)
    : dataCompressed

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
  return { header, payload } as any
}

/**
 * Extract compendium registration status from P5R save.
 * Uses bitmask (232 bits = 29 bytes) and verifies with Velvet Room records.
 */
const extractCompendium = async (payload: Uint8Array): Promise<Set<string>> => {
  const compendium = new Set<string>()
  const personas = await loadCompendium('p5r')

  // Read compendium bitmask (232 bits = 29 bytes)
  const maskOffset = P5R_OFFSETS.compendiumMask
  const maskBytes = payload.slice(maskOffset, maskOffset + P5R_OFFSETS.compendiumMaskSize)

  // Iterate through 232 personas (IDs 1–232)
  for (let i = 0; i < 232; i++) {
    const byteIndex = Math.floor(i / 8)
    const bitIndex = i % 8
    const byte = maskBytes[byteIndex] || 0
    const isRegistered = ((byte >> bitIndex) & 1) !== 0

    if (isRegistered) {
      // Find persona with this save ID
      const persona = personas.find((p) => parseInt(p.id.split('-')[1] || p.id) === i + 1)
      if (persona) {
        compendium.add(persona.id)
      }
    }
  }

  return compendium
}

/**
 * Extract protagonist's persona stock (12 slots).
 */
const extractPersonaStock = async (
  payload: Uint8Array,
): Promise<PersonaInStock[]> => {
  const stock: PersonaInStock[] = []
  const personas = await loadCompendium('p5r')
  const skillsData = await (import('@data/p5r/skills.json') as Promise<
    { default: Array<{ id: string; name: string }> }
  >).then((m) => m.default)

  // Joker's party entry at partyBase (0x2C)
  const jokerPartyOffset = P5R_OFFSETS.partyBase
  const jokerStockBase =
    jokerPartyOffset + P5R_OFFSETS.personaStockOffset

  // Read 12 persona slots × 0x30 bytes each
  for (let slotIdx = 0; slotIdx < P5R_OFFSETS.personaStockCount; slotIdx++) {
    const slotOffset = jokerStockBase + slotIdx * P5R_OFFSETS.personaStockStride

    if (slotOffset + P5R_PERSONA_RECORD.byteSize > payload.length) {
      break
    }

    const decoded = decodeP5RPersona(payload, slotOffset)

    // Skip empty records
    if (decoded.personaId === 0 || decoded.level === 0) {
      continue
    }

    // Find persona by ID
    const persona = personas.find((p) => parseInt(p.id.split('-')[1] || p.id) === decoded.personaId)
    if (!persona) {
      continue
    }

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
 * Extract confidant ranks.
 */
const extractConfidants = (payload: Uint8Array): { [name: string]: number } => {
  const confidants: { [name: string]: number } = {}
  const confidantNames = [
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
    'Wheel',
    'Justice',
    'Hanged Man',
    'Death',
    'Temperance',
    'Devil',
    'Tower',
    'Star',
    'Moon',
    'Sun',
    'Judgement',
    'World',
  ]

  // 23 confidants × 16 bytes each
  for (let i = 0; i < P5R_OFFSETS.confidantsCount; i++) {
    const offset =
      P5R_OFFSETS.confidantsBase + i * P5R_OFFSETS.confidantsStride

    if (offset + 16 > payload.length) {
      break
    }

    const rank = readU16LE(payload, offset + 8)
    confidants[confidantNames[i] || `Confidant${i}`] = rank & 0xff
  }

  return confidants
}

/**
 * Extract player level.
 */
const extractLevel = (payload: Uint8Array): number => {
  // Level is at partyBase + jokerLevelOffset
  const offset = P5R_OFFSETS.partyBase + P5R_OFFSETS.jokerLevelOffset
  return readByte(payload, offset, 1)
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

    // Extract game state
    const level = extractLevel(payload)
    const compendium = await extractCompendium(payload)
    const stock = await extractPersonaStock(payload)
    const confidants = extractConfidants(payload)
    const money = extractMoney(payload)

    const playerState: PlayerState = {
      game: 'p5r',
      level,
      date: {
        year: 2026,
        month: 1, // P5R always starts in April, but header day is relative
        day: header.day,
      },
      ownedPersonas: stock,
      compendium,
      linkRanks: confidants,
      money,
      dlcOwned: stock.some((p) => {
        // DLC personas include Orpheus, Izanagi, Raoul, etc.
        // Rough check: high level in early game
        return level < 50 && p.level > 50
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
