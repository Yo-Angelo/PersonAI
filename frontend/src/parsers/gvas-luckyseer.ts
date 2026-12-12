/**
 * GVAS Parser - Ported from Luckyseer/p3r-save-editor (MIT license)
 * https://github.com/Luckyseer/p3r-save-editor
 *
 * This is a minimal port of their GVAS property parser for P3R (no Episode Aigis).
 * Core logic from: js/gvas-save.js
 */

export interface GVASProperty {
  name: string
  type: string
  size: number
  arrayIndex: number
  data: Uint8Array
}

/**
 * Read a null-terminated string from buffer.
 */
function readCString(buffer: Uint8Array, offset: number): [string, number] {
  let end = offset
  while (end < buffer.length && buffer[end] !== 0) {
    end++
  }
  const str = new TextDecoder().decode(buffer.slice(offset, end))
  return [str, end + 1]
}

/**
 * Read FString (length-prefixed string, Luckyseer style).
 * Format: [i32 length][chars...]
 * Length INCLUDES the null terminator for ASCII strings.
 * If length < 0, it's UTF-16; otherwise ASCII.
 */
function readFString(buffer: Uint8Array, offset: number): [string, number] {
  if (offset + 4 > buffer.length) {
    throw new Error('readFString: out of bounds')
  }

  const view = new DataView(buffer.buffer, buffer.byteOffset)
  let len = view.getInt32(offset, true)

  if (len === 0) {
    return ['', offset + 4]
  }

  const isUnicode = len < 0
  if (isUnicode) {
    len = -len
  }

  const dataStart = offset + 4
  const bytesToRead = isUnicode ? len * 2 : len
  if (dataStart + bytesToRead > buffer.length) {
    throw new Error('readFString: data out of bounds')
  }

  let str: string
  if (isUnicode) {
    // UTF-16 LE - length is in characters, need len*2 bytes
    const decoder = new TextDecoder('utf-16-le')
    str = decoder.decode(buffer.slice(dataStart, dataStart + len * 2))
  } else {
    // ASCII/UTF-8 - length includes null terminator
    str = new TextDecoder().decode(buffer.slice(dataStart, dataStart + len))
  }

  // Remove null terminator if present (for ASCII strings, it's counted in len)
  if (str.charCodeAt(str.length - 1) === 0) {
    str = str.slice(0, -1)
  }

  // Next offset: skip length field (4) + all string bytes
  const nextOffset = offset + 4 + bytesToRead
  return [str, nextOffset]
}

/**
 * Parse a single GVAS property.
 * Format: [FString name][FString type][u32 size][u32 arrayIndex][property data]
 */
function readProperty(buffer: Uint8Array, offset: number): [GVASProperty | null, number] {
  try {
    const [name, nameEnd] = readFString(buffer, offset)

    // "None" marks end of properties
    if (name === 'None') {
      return [null, nameEnd]
    }

    offset = nameEnd

    const [type, typeEnd] = readFString(buffer, offset)
    offset = typeEnd

    // Property metadata
    const view = new DataView(buffer.buffer, buffer.byteOffset)
    const size = view.getUint32(offset, true)
    offset += 4

    const arrayIndex = view.getUint32(offset, true)
    offset += 4

    // Property data
    const propertyData = buffer.slice(offset, offset + size)
    offset += size

    return [
      {
        name,
        type,
        size,
        arrayIndex,
        data: propertyData,
      },
      offset,
    ]
  } catch (e) {
    throw new Error(`Failed to read property at offset: ${e instanceof Error ? e.message : String(e)}`)
  }
}

/**
 * Parse complete GVAS file and extract SaveDataArea.
 * Returns Map of [arrayIndex] → uint32 value for all SaveDataArea properties.
 *
 * Strategy: scan for SaveDataArea FString markers and manually parse each property.
 */
export function parseLuckyseerGVAS(buffer: Uint8Array): Map<number, number> {
  const saveData = new Map<number, number>()
  const view = new DataView(buffer.buffer, buffer.byteOffset)

  // Verify magic
  const magic = view.getUint32(0, true)
  if (magic !== 0x53415647) {
    // 'GVAS'
    throw new Error(`Invalid GVAS magic: 0x${magic.toString(16)}`)
  }

  // Scan for SaveDataArea FString markers
  const decoder = new TextDecoder()
  const maxScans = Math.min(buffer.length - 100, 500000)

  for (let i = 0; i < maxScans; i++) {
    const potentialLen = view.getInt32(i, true)
    if (potentialLen === 13) {
      try {
        const str = decoder.decode(buffer.slice(i + 4, i + 4 + 12))
        if (str === 'SaveDataArea') {
          // Found SaveDataArea name. Parse the property manually.
          const typeOffsetStart = i + 4 + 13

          // Read type FString length
          if (typeOffsetStart + 4 > buffer.length) continue
          const typeLen = view.getInt32(typeOffsetStart, true)

          // Type should be "UInt32Property" (15 bytes including null terminator)
          if (typeLen === 15) {
            try {
              const typeStr = decoder.decode(buffer.slice(typeOffsetStart + 4, typeOffsetStart + 4 + 14))  // Exclude null
              if (typeStr === 'UInt32Property') {
                // Read size and array index
                const metaOffset = typeOffsetStart + 4 + 15
                if (metaOffset + 8 > buffer.length) continue

                const size = view.getUint32(metaOffset, true)
                const arrayIndex = view.getUint32(metaOffset + 4, true)

                // Value should be 4 bytes
                if (size === 4) {
                  const valueOffset = metaOffset + 8
                  if (valueOffset + 4 <= buffer.length) {
                    const value = view.getUint32(valueOffset, true)
                    // Filter: only store array indices < 500000 to skip noise
                    if (arrayIndex < 500000) {
                      saveData.set(arrayIndex, value)
                    }
                  }
                }
              }
            } catch (e) {
              // Not a valid type, continue
            }
          }
        }
      } catch (e) {
        // Not valid UTF-8, continue
      }
    }
  }

  if (saveData.size < 464) {
    throw new Error(
      `SaveDataArea incomplete: ${saveData.size} entries found (need 464+ for compendium + stock)`,
    )
  }

  return saveData
}
