/**
 * Final P3R Parser Test - Full end-to-end test
 * Tests the complete parser chain: decrypt → GVAS parse → extract data
 * Run with: node test-p3r-final.mjs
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
  if (offset + 4 > buffer.length) throw new Error('readFString: OOB')
  let len = buffer.readInt32LE(offset)
  if (len === 0) return ['', offset + 4]
  const isUnicode = len < 0
  if (isUnicode) len = -len
  const start = offset + 4
  if (start + len > buffer.length) throw new Error('readFString: OOB')
  let str = isUnicode
    ? buffer.toString('utf-16-le', start, start + len * 2)
    : buffer.toString('utf-8', start, start + len)
  if (str.charCodeAt(str.length - 1) === 0) str = str.slice(0, -1)
  return [str, start + (isUnicode ? len * 2 : len)]
}

function readProperty(buffer, offset) {
  try {
    const [name, nameEnd] = readFString(buffer, offset)
    if (name === 'None') return [null, nameEnd]
    offset = nameEnd
    const [type, typeEnd] = readFString(buffer, offset)
    offset = typeEnd
    const size = buffer.readUInt32LE(offset)
    offset += 4
    const arrayIndex = buffer.readUInt32LE(offset)
    offset += 4
    const data = buffer.slice(offset, offset + size)
    return [{ name, type, size, arrayIndex, data }, offset + size]
  } catch (e) {
    throw new Error(`Failed to read property: ${e.message}`)
  }
}

function parseP3RGVAS(buffer) {
  // Verify magic
  const magic = buffer.readUInt32LE(0)
  if (magic !== 0x53415647) throw new Error(`Invalid GVAS magic: 0x${magic.toString(16)}`)

  // Scan for SaveDataArea markers and extract properties directly
  const saveData = new Map()
  const maxScans = Math.min(buffer.length - 100, 500000)

  for (let i = 0; i < maxScans; i++) {
    const potentialLen = buffer.readInt32LE(i)
    if (potentialLen === 13) {
      try {
        const str = buffer.toString('utf8', i + 4, i + 4 + 12)
        if (str === 'SaveDataArea') {
          // Found SaveDataArea name. Parse the property.
          const typeOffsetStart = i + 4 + 13

          if (typeOffsetStart + 4 > buffer.length) continue
          const typeLen = buffer.readInt32LE(typeOffsetStart)

          // Type should be "UInt32Property" (15 bytes including null terminator)
          if (typeLen === 15) {
            try {
              const typeStr = buffer.toString('utf8', typeOffsetStart + 4, typeOffsetStart + 4 + 14)  // Exclude null
              if (typeStr === 'UInt32Property') {
                // Read size and array index
                const metaOffset = typeOffsetStart + 4 + 15
                if (metaOffset + 8 > buffer.length) continue

                const size = buffer.readUInt32LE(metaOffset)
                const arrayIndex = buffer.readUInt32LE(metaOffset + 4)

                // Value should be 4 bytes
                if (size === 4) {
                  const valueOffset = metaOffset + 8
                  if (valueOffset + 4 <= buffer.length) {
                    const value = buffer.readUInt32LE(valueOffset)
                    // Filter: only store array indices < 500000
                    if (arrayIndex < 500000) {
                      saveData.set(arrayIndex, value)
                    }
                  }
                }
              }
            } catch (e) {}
          }
        }
      } catch (e) {}
    }
  }

  if (saveData.size < 50) {
    throw new Error(`SaveDataArea incomplete: ${saveData.size} entries (need 464+ compendium)`)
  }

  return saveData
}

async function test() {
  console.log('═══════════════════════════════════════')
  console.log('   P3R Parser - Final End-to-End Test')
  console.log('═══════════════════════════════════════\n')

  try {
    // Load file
    const buffer = fs.readFileSync('Save Files/P3 reload saves/p3rsaves_nodlc/P3RSaves NoDLC/SaveData002.sav')
    console.log(`📁 File: SaveData002.sav`)
    console.log(`📊 Size: ${(buffer.length / 1024).toFixed(1)} KB\n`)

    // Decrypt
    console.log('🔐 Decrypting (Steam XOR + bit-swap)...')
    const gvasData = Buffer.from(decryptP3R(buffer))
    console.log('✅ Decryption successful\n')

    // Parse GVAS
    console.log('📄 Parsing GVAS file...')
    const saveData = parseP3RGVAS(gvasData)
    console.log(`✅ Found ${saveData.size} SaveDataArea entries\n`)

    // Extract player state from known offsets
    const P3R_OFFSETS = {
      playerLevel: 13074,
      money: 7257,
      month: 7259,
      day: 7260,
      playerHP: 13076,
      playerSP: 13078,
    }

    console.log('📋 Extracting Player State:')
    const level = saveData.get(P3R_OFFSETS.playerLevel) || 0
    const money = saveData.get(P3R_OFFSETS.money) || 0
    const month = saveData.get(P3R_OFFSETS.month) || 0
    const day = saveData.get(P3R_OFFSETS.day) || 0
    const hp = saveData.get(P3R_OFFSETS.playerHP) || 0
    const sp = saveData.get(P3R_OFFSETS.playerSP) || 0

    console.log(`  Level: ${level}`)
    console.log(`  Money: ¥${money.toLocaleString()}`)
    console.log(`  Date: ${month}/${day}`)
    console.log(`  HP/SP: ${hp}/${sp}\n`)

    // Validation
    console.log('🔍 Validation:')
    const checks = [
      [level >= 1 && level <= 99, `Level in range (${level})`],
      [money >= 0, `Money non-negative (${money})`],
      [month >= 1 && month <= 12, `Month valid (${month})`],
      [day >= 1 && day <= 31, `Day valid (${day})`],
      [saveData.size >= 464, `Enough entries for compendium (${saveData.size} ≥ 464)`],
    ]

    let allPassed = true
    for (const [passed, label] of checks) {
      console.log(`  ${passed ? '✅' : '❌'} ${label}`)
      if (!passed) allPassed = false
    }

    console.log()
    if (allPassed && level > 0) {
      console.log('═══════════════════════════════════════')
      console.log('  ✅ P3R PARSER TEST PASSED!')
      console.log('═══════════════════════════════════════')
      return true
    } else {
      console.log('⚠️  Some checks failed or no data extracted')
      return false
    }
  } catch (err) {
    console.error(`❌ ERROR: ${err.message}`)
    console.error(err.stack)
    return false
  }
}

test().then((success) => {
  process.exit(success ? 0 : 1)
})
