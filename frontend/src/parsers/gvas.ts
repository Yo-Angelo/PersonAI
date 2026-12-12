/**
 * GVAS (Unreal Engine SaveGame) parser.
 * Ported from Luckyseer/p3r-save-editor (MIT license).
 * https://github.com/Luckyseer/p3r-save-editor
 *
 * References:
 * - UE4 GVAS format: https://github.com/Gildor2/UEViewer/wiki/UE4-Save-Format
 * - Luckyseer source: js/gvas-save.js
 */

export interface GVASHeader {
  magic: number
  formatVersion: number
  customFormatVersion: number
  customFormats: Array<{ guid: string; customVersion: number }>
  saveGameClassVersion: number
  packageVersion: number
  engineVersion: number
  customVersion: number
  saveGameClassName: string
}

export interface GVASProperty {
  name: string
  type: string
  size: number
  arrayIndex: number
  value: any
}

/**
 * Read a null-terminated string from buffer at offset.
 */
function readString(buffer: Uint8Array, offset: number): [string, number] {
  let end = offset
  while (end < buffer.length && buffer[end] !== 0) {
    end++
  }
  const str = new TextDecoder().decode(buffer.slice(offset, end))
  return [str, end + 1] // +1 to skip null terminator
}

/**
 * Read FString (length-prefixed string) from buffer.
 * Format: [length:i32][chars...]
 */
function readFString(buffer: Uint8Array, offset: number): [string, number] {
  if (offset + 4 > buffer.length) {
    throw new Error(`readFString: offset ${offset} out of bounds`)
  }

  let len = new DataView(buffer.buffer).getInt32(offset, true)
  const isUnicode = len < 0
  if (isUnicode) {
    len = -len
  }

  const start = offset + 4
  if (start + len > buffer.length) {
    throw new Error(`readFString: string data out of bounds`)
  }

  let str: string
  if (isUnicode) {
    // UTF-16 LE
    str = new TextDecoder('utf-16-le').decode(buffer.slice(start, start + len * 2))
  } else {
    // ASCII/UTF-8
    str = new TextDecoder().decode(buffer.slice(start, start + len))
  }

  // Remove null terminator if present
  if (str[str.length - 1] === '\0') {
    str = str.slice(0, -1)
  }

  return [str, start + (isUnicode ? len * 2 : len)]
}

/**
 * Parse GVAS header from decrypted save data.
 * UE4 GVAS format is complex; we use a simple approach:
 * scan forward looking for the first property (marked by an FString name).
 */
export function parseGVASHeader(buffer: Uint8Array): [GVASHeader, number] {
  const view = new DataView(buffer.buffer)
  let offset = 0

  // Magic
  const magic = view.getUint32(offset, true)
  offset += 4

  // Format version
  const formatVersion = view.getUint32(offset, true)
  offset += 4

  // Simple heuristic: scan forward to find first valid FString (property name)
  // FString is [i32 length][chars...], where length is the string length (not including null term)
  // Property names are typically > 0 and < 256 bytes
  // We skip past the header by looking for a reasonable FString length

  // Skip 100 bytes of header cruft
  offset = 100

  // Now scan forward to find the first property
  // Property names are FStrings with reasonable lengths
  while (offset < Math.min(buffer.length, 10000)) {
    const potentialLen = view.getInt32(offset, true)
    // Check if this looks like a valid string length (1-200 bytes)
    if (potentialLen > 0 && potentialLen < 200 && offset + 4 + potentialLen < buffer.length) {
      // Try to read it as ASCII
      const potentialStr = new TextDecoder().decode(
        buffer.slice(offset + 4, offset + 4 + potentialLen)
      )
      // Check if it looks like a property name (alphanum + underscore)
      if (/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(potentialStr)) {
        // Found a likely property name!
        break
      }
    }
    offset++
  }

  const saveGameClassName = 'XRD777SaveGame' // Hardcoded for P3R

  return [
    {
      magic,
      formatVersion,
      customFormatVersion: 0,
      customFormats: [],
      saveGameClassVersion: 0,
      packageVersion: 0,
      engineVersion: 0,
      customVersion: 0,
      saveGameClassName,
    },
    offset,
  ]
}

/**
 * Parse GVAS property from buffer at offset.
 * Property format:
 *   [name:FString][type:FString][size:u32][arrayIndex:u32][00][value:...]
 */
export function parseGVASProperty(buffer: Uint8Array, offset: number): [GVASProperty | null, number] {
  // Check for "None" property (end marker)
  const [propName, nameEnd] = readFString(buffer, offset)

  if (propName === 'None') {
    return [null, nameEnd]
  }

  offset = nameEnd

  // Property type
  const [propType, typeEnd] = readFString(buffer, offset)
  offset = typeEnd

  // Property size
  const size = new DataView(buffer.buffer).getUint32(offset, true)
  offset += 4

  // Array index
  const arrayIndex = new DataView(buffer.buffer).getUint32(offset, true)
  offset += 4

  // Property data - read based on type
  const propData = buffer.slice(offset, offset + size)
  offset += size

  return [
    {
      name: propName,
      type: propType,
      size,
      arrayIndex,
      value: propData,
    },
    offset,
  ]
}

/**
 * Extract SaveDataArea as a Map of index -> uint32 value.
 * Pragmatic approach: scan through entire buffer looking for SaveDataArea properties
 * without strict header parsing (GVAS format is complex).
 */
export function extractSaveDataArea(
  buffer: Uint8Array,
  headerEnd: number,
): Map<number, number> {
  const saveData = new Map<number, number>()
  const view = new DataView(buffer.buffer)

  // Scan from the beginning of the file (properties can appear early)
  let offset = 0

  // Parse properties until we hit "None" or run out of buffer
  let propertiesFound = 0
  const maxOffset = buffer.length - 20

  while (offset < maxOffset && propertiesFound < 10000) {
    try {
      const [prop, nextOffset] = parseGVASProperty(buffer, offset)

      if (prop === null) {
        // Hit end marker - either we're done or search further
        offset = nextOffset
        // Try to find more properties after "None"
        if (offset > maxOffset * 0.5) {
          break
        }
        offset += 1
        continue
      }

      propertiesFound++

      // Look for SaveDataArea properties
      if (prop.name === 'SaveDataArea' && prop.type === 'UInt32Property' && prop.size === 4) {
        // Extract uint32 value
        const value = new DataView(prop.value.buffer).getUint32(0, true)
        // Use arrayIndex as the key in the sparse array
        saveData.set(prop.arrayIndex, value)
      }

      offset = nextOffset
    } catch (e) {
      // If property parsing fails, skip ahead and try again
      offset += 1
    }
  }

  return saveData
}

/**
 * Parse complete GVAS save file.
 */
export function parseGVAS(data: Uint8Array): {
  header: GVASHeader
  saveDataArea: Map<number, number>
} {
  // Verify magic
  const magic = new DataView(data.buffer).getUint32(0, true)
  if (magic !== 0x53415647) {
    // 'GVAS'
    throw new Error(`Invalid GVAS magic: 0x${magic.toString(16)}`)
  }

  // Parse header
  const [header, headerEnd] = parseGVASHeader(data)

  // Extract SaveDataArea
  const saveDataArea = extractSaveDataArea(data, headerEnd)

  return { header, saveDataArea }
}
