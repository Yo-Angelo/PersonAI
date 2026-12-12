/**
 * Test Luckyseer GVAS parser on real P3R save
 * Run with: node test-luckyseer-p3r.mjs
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

function readFString(buffer, offset) {
  if (offset + 4 > buffer.length) {
    throw new Error('readFString: out of bounds')
  }

  let len = buffer.readInt32LE(offset)
  if (len === 0) {
    return ['', offset + 4]
  }

  const isUnicode = len < 0
  if (isUnicode) {
    len = -len
  }

  const dataStart = offset + 4
  if (dataStart + len > buffer.length) {
    throw new Error('readFString: data out of bounds')
  }

  let str
  if (isUnicode) {
    str = buffer.toString('utf-16-le', dataStart, dataStart + len * 2)
  } else {
    str = buffer.toString('utf-8', dataStart, dataStart + len)
  }

  if (str.charCodeAt(str.length - 1) === 0) {
    str = str.slice(0, -1)
  }

  return [str, dataStart + (isUnicode ? len * 2 : len)]
}

function readProperty(buffer, offset) {
  try {
    const [name, nameEnd] = readFString(buffer, offset)

    if (name === 'None') {
      return [null, nameEnd]
    }

    offset = nameEnd

    const [type, typeEnd] = readFString(buffer, offset)
    offset = typeEnd

    const size = buffer.readUInt32LE(offset)
    offset += 4

    const arrayIndex = buffer.readUInt32LE(offset)
    offset += 4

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
    throw new Error(`Failed to read property: ${e.message}`)
  }
}

function parseLuckyseerGVAS(buffer) {
  const saveData = new Map()

  const magic = buffer.readUInt32LE(0)
  if (magic !== 0x53415647) {
    throw new Error(`Invalid GVAS magic: 0x${magic.toString(16)}`)
  }

  // Find SaveDataArea marker
  let startOffset = -1
  for (let i = 0; i < Math.min(buffer.length - 100, 500000); i++) {
    const potentialLen = buffer.readInt32LE(i)
    if (potentialLen === 12) {
      try {
        const str = buffer.toString('utf8', i + 4, i + 4 + 12)
        if (str === 'SaveDataArea') {
          startOffset = i
          console.log(`Found SaveDataArea FString at offset 0x${i.toString(16)}\n`)
          break
        }
      } catch (e) {
        // ignore
      }
    }
  }

  if (startOffset < 0) {
    throw new Error('SaveDataArea marker not found')
  }

  // Parse properties from before the marker
  let offset = Math.max(0, startOffset - 100)
  let propertyCount = 0
  let saveDataAreaCount = 0

  while (offset < buffer.length && propertyCount < 100000) {
    try {
      const [prop, nextOffset] = readProperty(buffer, offset)

      if (prop === null) {
        break
      }

      propertyCount++

      if (prop.name === 'SaveDataArea' && prop.type === 'UInt32Property' && prop.size === 4) {
        const value = prop.data.readUInt32LE(0)
        saveData.set(prop.arrayIndex, value)
        saveDataAreaCount++

        if (saveDataAreaCount <= 10 || saveDataAreaCount % 50 === 0) {
          console.log(
            `SaveDataArea[${prop.arrayIndex}] = 0x${value.toString(16)} (${value})`
          )
        }
      }

      offset = nextOffset
    } catch (e) {
      if (offset < startOffset) {
        offset = startOffset
      } else {
        offset += 1
      }
    }
  }

  return saveData
}

async function test() {
  console.log('Luckyseer GVAS Parser Test')
  console.log('=========================\n')

  const buffer = fs.readFileSync('Save Files/P3 reload saves/p3rsaves_nodlc/P3RSaves NoDLC/SaveData002.sav')
  console.log(`File size: ${(buffer.length / 1024).toFixed(1)} KB\n`)

  // Decrypt
  const gvasData = Buffer.from(decryptP3R(buffer))
  console.log('✅ Decrypted\n')

  // Parse GVAS
  try {
    console.log('Parsing GVAS properties...\n')
    const saveData = parseLuckyseerGVAS(gvasData)

    console.log(`\n✅ SUCCESS!`)
    console.log(`Total SaveDataArea entries: ${saveData.size}`)

    if (saveData.size < 100) {
      console.log(`⚠️  Warning: suspiciously few entries`)
    }

    // Extract player state from known offsets
    const level = saveData.get(13074) || 0
    const money = saveData.get(7257) || 0
    const month = saveData.get(7259) || 0
    const day = saveData.get(7260) || 0

    console.log(`\nPlayer State:`)
    console.log(`  Level: ${level}`)
    console.log(`  Money: ¥${money}`)
    console.log(`  Date: ${month}/${day}`)

    if (level > 0 && money >= 0) {
      console.log(`\n✅ DATA EXTRACTED SUCCESSFULLY!`)
    }
  } catch (err) {
    console.error(`❌ Parse Error: ${err.message}`)
  }
}

test()
