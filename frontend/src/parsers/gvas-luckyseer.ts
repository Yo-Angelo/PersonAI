/**
 * Minimal GVAS property reader, ported from Luckyseer/p3r-save-editor.
 * Copyright (c) 2026 P3R Save Lab contributors (MIT license)
 * https://github.com/Luckyseer/p3r-save-editor (js/gvas-save.js)
 */

const fstring = (s: string) => String.fromCharCode(s.length + 1, 0, 0, 0) + s + '\0'

/**
 * Read every 4-byte property with this name and type as [arrayIndex] → uint32 value.
 * Tag: FString name, FString type, u32 size, u32 arrayIndex, one 0x00 byte, value.
 * Zero-valued elements are not serialized, so a missing index means 0.
 */
export function readUint32Property(
  data: Uint8Array,
  name: string,
  type: 'UInt32Property' | 'IntProperty',
): Map<number, number> {
  const values = new Map<number, number>()
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  // latin1 maps one byte to one character, so string positions are byte offsets
  const text = new TextDecoder('latin1').decode(data)
  const prefix = fstring(name) + fstring(type) + '\x04\0\0\0'

  for (let at = text.indexOf(prefix); at >= 0; at = text.indexOf(prefix, at + 1)) {
    const indexOffset = at + prefix.length
    if (indexOffset + 9 > data.length) break
    const arrayIndex = view.getUint32(indexOffset, true)
    if (data[indexOffset + 4] === 0 && !values.has(arrayIndex)) {
      values.set(arrayIndex, view.getUint32(indexOffset + 5, true))
    }
  }

  return values
}
