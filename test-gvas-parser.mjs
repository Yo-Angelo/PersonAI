/**
 * Test the new GVAS parser on real P3R save
 * Run with: node test-gvas-parser.mjs
 */

import fs from 'fs'

const P3R_XOR_KEY = 'ae5zeitaix1joowooNgie3fahP5Ohph'

function decryptP3R(encrypted) {
  const decrypted = Buffer.alloc(encrypted.length)
  for (let i = 0; i < encrypted.length; i++) {
    const xored = encrypted[i] ^ P3R_XOR_KEY.charCodeAt(i % P3R_XOR_KEY.length)
    decrypted[i] = ((xored >> 4) & 3) | ((xored & 3) << 4) | (xored & 0xcc)
  }
  return decrypted
}

function readString(buffer, offset) {
  let end = offset
  while (end < buffer.length && buffer[end] !== 0) {
    end++
  }
  const str = buffer.slice(offset, end).toString('utf8')
  return [str, end + 1]
}

function readFString(buffer, offset) {
  if (offset + 4 > buffer.length) {
    throw new Error(`readFString: offset ${offset} out of bounds`)
  }

  let len = buffer.readInt32LE(offset)
  const isUnicode = len < 0
  if (isUnicode) {
    len = -len
  }

  const start = offset + 4
  if (start + len > buffer.length) {
    throw new Error(`readFString: string data out of bounds`)
  }

  let str
  if (isUnicode) {
    str = buffer.toString('utf-16-le', start, start + len * 2)
  } else {
    str = buffer.toString('utf-8', start, start + len)
  }

  if (str[str.length - 1] === '\0') {
    str = str.slice(0, -1)
  }

  return [str, start + (isUnicode ? len * 2 : len)]
}

function parseGVASProperty(buffer, offset) {
  const [propName, nameEnd] = readFString(buffer, offset)

  if (propName === 'None') {
    return [null, nameEnd]
  }

  offset = nameEnd

  const [propType, typeEnd] = readFString(buffer, offset)
  offset = typeEnd

  const size = buffer.readUInt32LE(offset)
  offset += 4

  const arrayIndex = buffer.readUInt32LE(offset)
  offset += 4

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

function extractSaveDataArea(buffer, headerEnd) {
  const saveData = new Map()

  let offset = headerEnd
  let propCount = 0

  while (offset < buffer.length) {
    const [prop, nextOffset] = parseGVASProperty(buffer, offset)

    if (prop === null) {
      break
    }

    if (prop.name === 'SaveDataArea' && prop.type === 'UInt32Property' && prop.size === 4) {
      const value = prop.value.readUInt32LE(0)
      saveData.set(prop.arrayIndex, value)
      propCount++

      if (propCount <= 10 || propCount % 100 === 0) {
        console.log(
          `Property ${propCount}: SaveDataArea[${prop.arrayIndex}] = 0x${value.toString(16)}`
        )
      }
    }

    offset = nextOffset
  }

  return { saveData, propCount }
}

function parseGVASHeader(buffer) {
  let offset = 0

  const magic = buffer.readUInt32LE(offset)
  offset += 4

  const formatVersion = buffer.readUInt32LE(offset)
  offset += 4

  const customFormatCount = buffer.readUInt32LE(offset)
  offset += 4

  for (let i = 0; i < customFormatCount; i++) {
    offset += 16 + 4 // guid (16) + custom version (4)
  }

  offset += 4 // saveGameClassVersion
  offset += 4 // packageVersion
  offset += 4 // engineVersion
  offset += 4 // customVersion

  const [saveGameClassName, nextOffset] = readString(buffer, offset)
  offset = nextOffset

  return { magic, formatVersion, customFormatCount, saveGameClassName, headerEnd: offset }
}

async function test() {
  console.log('GVAS Parser Test')
  console.log('===============\n')

  const buffer = fs.readFileSync('Save Files/P3 reload saves/p3rsaves_nodlc/P3RSaves NoDLC/SaveData002.sav')
  console.log(`File size: ${(buffer.length / 1024).toFixed(1)} KB\n`)

  // Decrypt
  const gvasData = Buffer.from(decryptP3R(buffer))

  // Parse header
  console.log('Parsing GVAS header...')
  const { magic, formatVersion, saveGameClassName, headerEnd } = parseGVASHeader(gvasData)
  console.log(`  Magic: 0x${magic.toString(16)}`)
  console.log(`  Format version: ${formatVersion}`)
  console.log(`  Save game class: ${saveGameClassName}`)
  console.log(`  Header size: ${headerEnd} bytes\n`)

  // Extract SaveDataArea
  console.log('Extracting SaveDataArea properties...\n')
  const { saveData, propCount } = extractSaveDataArea(gvasData, headerEnd)

  console.log(`\n✅ SUCCESS!`)
  console.log(`Extracted ${propCount} SaveDataArea properties`)
  console.log(`Sparse array has ${saveData.size} unique indices\n`)

  // Extract some known offsets
  const level = saveData.get(13074) || 0
  const money = saveData.get(7257) || 0
  const month = saveData.get(7259) || 0
  const day = saveData.get(7260) || 0

  console.log('Player State:')
  console.log(`  Level: ${level}`)
  console.log(`  Money: ¥${money}`)
  console.log(`  Date: ${month}/${day}`)
}

test().catch(console.error)
