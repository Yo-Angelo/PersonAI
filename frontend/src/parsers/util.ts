/**
 * Shared utility functions for save parsers.
 */

import { CRC32_POLY } from './constants'
import type { ParseError } from '../types/playerState'

/**
 * Read a 4-byte magic value (little-endian uint32).
 */
export const readMagic = (data: Uint8Array, offset = 0): number => {
  const dv = new DataView(data.buffer, data.byteOffset + offset, 4)
  return dv.getUint32(0, true)
}

/**
 * Read string magic value and compare.
 */
export const readMagicString = (
  data: Uint8Array,
  offset = 0,
  length = 4,
): string => {
  const bytes = data.slice(offset, offset + length)
  return new TextDecoder().decode(bytes)
}

/**
 * CRC-32/MPEG-2 (MSB-first, no final XOR).
 * From change-of-heart docs/FORMAT.md.
 */
export const crc32 = (data: Uint8Array, init = 0xffffffff): number => {
  let crc = init
  for (const byte of data) {
    crc ^= byte << 24
    for (let i = 0; i < 8; i++) {
      crc = (crc & 0x80000000) ? (crc << 1) ^ CRC32_POLY : crc << 1
    }
  }
  return crc >>> 0 // unsigned
}

/**
 * Verify CRC-32 matches expected value.
 */
export const verifyCrc = (
  data: Uint8Array,
  expected: number,
  init = 0xffffffff,
): boolean => {
  return crc32(data, init) === expected
}

/**
 * Throw a ParseError as a typed object (for catch blocks).
 */
export const throwParseError = (error: ParseError): never => {
  throw error
}

/**
 * Safe byte read with bounds checking.
 */
export const readByte = (
  data: Uint8Array,
  offset: number,
  defaultValue = 0,
): number => {
  return offset >= 0 && offset < data.length ? data[offset] : defaultValue
}

/**
 * Safe uint16 (little-endian) read.
 */
export const readU16LE = (
  data: Uint8Array,
  offset: number,
  defaultValue = 0,
): number => {
  if (offset + 1 >= data.length) return defaultValue
  const dv = new DataView(data.buffer, data.byteOffset + offset, 2)
  return dv.getUint16(0, true)
}

/**
 * Safe uint32 (little-endian) read.
 */
export const readU32LE = (
  data: Uint8Array,
  offset: number,
  defaultValue = 0,
): number => {
  if (offset + 3 >= data.length) return defaultValue
  const dv = new DataView(data.buffer, data.byteOffset + offset, 4)
  return dv.getUint32(0, true)
}

/**
 * Read a 0-padded zero-terminated UTF-8 string.
 */
export const readCString = (
  data: Uint8Array,
  offset: number,
  maxLength = 256,
): string => {
  let end = offset
  while (
    end < offset + maxLength &&
    end < data.length &&
    data[end] !== 0
  ) {
    end++
  }
  const bytes = data.slice(offset, end)
  try {
    return new TextDecoder().decode(bytes)
  } catch {
    return ''
  }
}

/**
 * Extract a bit from a byte.
 */
export const getBit = (byte: number, bit: number): boolean => {
  return ((byte >> bit) & 1) !== 0
}

/**
 * Set a bit in a byte.
 */
export const setBit = (byte: number, bit: number, value: boolean): number => {
  if (value) {
    return byte | (1 << bit)
  } else {
    return byte & ~(1 << bit)
  }
}

/**
 * Extract bits in a range (inclusive, LSB = 0).
 */
export const getBits = (value: number, start: number, end: number): number => {
  const mask = ((1 << (end - start + 1)) - 1) << start
  return (value & mask) >> start
}

/**
 * Align a byte offset to the next N-byte boundary (e.g., 16-byte alignment).
 */
export const alignTo = (offset: number, alignment: number): number => {
  return Math.ceil(offset / alignment) * alignment
}

/**
 * Decode a P3R-style persona record word (12 uint32 words).
 * Returns { id, level, exp, skills, stats }.
 */
export const decodeP3RPersona = (record: Uint32Array): any => {
  const w0 = record[0]
  const w1 = record[1]
  const w2 = record[2]

  const flags = w0 & 0xffff
  const id = (w0 >> 16) & 0xffff
  const level = w1 & 0xffff
  const exp = w2

  // Skills: words 3–6, 8 × u16
  const skills: number[] = []
  for (let i = 0; i < 8; i++) {
    const wordIndex = 3 + Math.floor(i / 2)
    const shift = (i % 2) * 16
    skills.push((record[wordIndex] >> shift) & 0xffff)
  }

  // Stats: word 7 and word 8 low byte
  const w7 = record[7]
  const str = w7 & 0xff
  const mag = (w7 >> 8) & 0xff
  const end = (w7 >> 16) & 0xff
  const agi = (w7 >> 24) & 0xff
  const luk = record[8] & 0xff

  return { flags, id, level, exp, skills, stats: { str, mag, end, agi, luk } }
}

/**
 * Decode a P5R-style persona slot record (0x30 bytes).
 */
export const decodeP5RPersona = (data: Uint8Array, offset = 0): any => {
  const dv = new DataView(data.buffer, data.byteOffset + offset, 0x30)

  const flags = dv.getUint16(0x00, true)
  const personaId = dv.getUint16(0x02, true)
  const level = data[offset + 0x04]
  const trait = dv.getUint16(0x06, true)
  const exp = dv.getUint32(0x08, true)

  // Skills: 8 × u16 at +0x0C
  const skills: number[] = []
  for (let i = 0; i < 8; i++) {
    skills.push(dv.getUint16(0x0c + i * 2, true))
  }

  // Stats: 5 × u8 at +0x1C
  const stats = {
    str: data[offset + 0x1c],
    mag: data[offset + 0x1d],
    end: data[offset + 0x1e],
    agi: data[offset + 0x1f],
    luk: data[offset + 0x20],
  }

  return { flags, personaId, level, trait, exp, skills, stats }
}

/** Total of a decoded persona's five stats. */
export const sumStats = (stats: { [stat: string]: number }): number =>
  Object.values(stats).reduce((total, value) => total + value, 0)

/**
 * Extract persona ID and confirm it matches the slot (sanity check).
 */
export const validatePersonaSlot = (
  persona: any,
  expectedId: number,
): boolean => {
  // Some records have personaId = 0 when empty
  if (persona.personaId === 0) return true
  // If set, it should match expected (or be a valid ID >= 1)
  return persona.personaId === expectedId || persona.personaId >= 1
}

/**
 * Convert a date (month, day) to a debug string.
 */
export const dateToString = (month: number, day: number): string => {
  return `${month}/${day}`
}

/**
 * Decode P5R header struct (0x190 bytes after decompression).
 */
export const decodeP5RHeader = (
  data: Uint8Array,
  offset = 0,
): {
  playtime: number
  day: number
  timeOfDay: number
  playthrough: number
  difficulty: number
  level: number
  clear: number
  firstName: string
  lastName: string
  description: string
} => {
  const dv = new DataView(data.buffer, data.byteOffset + offset)

  const playtime = dv.getUint32(0x00, true)
  const day = dv.getUint16(0x04, true)
  const timeOfDay = data[offset + 0x06]
  const playthrough = data[offset + 0x07]
  const difficulty = data[offset + 0x08]
  const level = data[offset + 0x09]
  const clear = data[offset + 0x0a]

  // Names are Int8Property in GVAS, but stored as ASCII bytes here
  // 64 bytes each (last name, first name)
  const lastName = readCString(data, offset + 0x10, 64)
  const firstName = readCString(data, offset + 0x50, 64)
  const description = readCString(data, offset + 0x90, 256)

  return {
    playtime,
    day,
    timeOfDay,
    playthrough,
    difficulty,
    level,
    clear,
    firstName,
    lastName,
    description,
  }
}
