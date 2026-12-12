/**
 * P3R Parser Fix: Proper SaveDataArea extraction
 * Run with: node test-p3r-fix.mjs
 */

import fs from 'fs'

const P3R_XOR_KEY = 'ae5zeitaix1joowooNgie3fahP5Ohph'
const P3R_GVAS_MAGIC = 0x53415647
const P3R_STEAM_MAGIC = 0x0b650015

function readMagic(buffer, offset = 0) {
  return buffer.readUInt32LE(offset)
}

function readU16LE(buffer, offset) {
  return buffer.readUInt16LE(offset)
}

function readU32LE(buffer, offset) {
  return buffer.readUInt32LE(offset)
}

function readCString(buffer, offset, maxLen = 256) {
  let end = offset
  while (end < offset + maxLen && end < buffer.length && buffer[end] !== 0) {
    end++
  }
  return buffer.slice(offset, end).toString('utf8')
}

function decryptP3R(encrypted) {
  const decrypted = Buffer.alloc(encrypted.length)
  for (let i = 0; i < encrypted.length; i++) {
    const xored = encrypted[i] ^ P3R_XOR_KEY.charCodeAt(i % P3R_XOR_KEY.length)
    decrypted[i] = ((xored >> 4) & 3) | ((xored & 3) << 4) | (xored & 0xcc)
  }
  return decrypted
}

/**
 * Find SaveDataArea marker and extract sparse array entries.
 */
function extractSaveDataArea(gvasData) {
  const saveData = new Map()

  // Find SaveDataArea marker - it's a property name in the GVAS stream
  let startOffset = -1
  for (let i = 0; i < Math.min(gvasData.length, 1000000); i++) {
    if (readCString(gvasData, i, 12) === 'SaveDataArea') {
      startOffset = i
      console.log(`Found SaveDataArea marker at 0x${i.toString(16)}`)
      break
    }
  }

  if (startOffset < 0) {
    throw new Error('SaveDataArea marker not found')
  }

  // After finding "SaveDataArea", we need to scan for property entries
  // GVAS properties follow a pattern. Each entry has:
  // [name as length-prefixed string][type as length-prefixed string][size:4][arrayIndex:4][00][value:4+]
  //
  // For SaveDataArea entries, the name is usually a number like "0", "1", "7261", etc.

  console.log(`Scanning for property entries after SaveDataArea marker...\n`)

  let scanOffset = startOffset + 12 // After "SaveDataArea"
  let entryCount = 0
  const maxEntries = 500

  // Look for numeric property entries
  while (scanOffset < gvasData.length - 20 && entryCount < maxEntries) {
    // Try to read a property name length (should be small, like 1-10 for index numbers)
    const nameLen = readU16LE(gvasData, scanOffset)

    if (nameLen < 1 || nameLen > 100) {
      scanOffset += 1
      continue
    }

    const nameStart = scanOffset + 2
    const nameEnd = nameStart + nameLen
    if (nameEnd > gvasData.length) break

    // Try to read the name
    const name = readCString(gvasData, nameStart, nameLen)

    // Check if this is a numeric index (like "7261", "0", "100", etc.)
    if (/^\d+$/.test(name)) {
      const index = parseInt(name, 10)

      // After the name, there's a type string
      let offset = nameEnd
      if (offset + 2 > gvasData.length) break

      const typeLen = readU16LE(gvasData, offset)
      if (typeLen < 1 || typeLen > 100) {
        scanOffset += 1
        continue
      }

      offset += 2 + typeLen // Skip type length and type string

      // Now we should have: [size:4][arrayIndex:4][00][value:4+]
      if (offset + 13 > gvasData.length) break

      try {
        const size = readU32LE(gvasData, offset)
        const arrayIndex = readU32LE(gvasData, offset + 4)
        const nullByte = gvasData[offset + 8]
        const value = readU32LE(gvasData, offset + 9)

        // Sanity checks
        if (size === 4 && nullByte === 0) {
          saveData.set(index, value)
          if (entryCount < 10 || entryCount % 50 === 0) {
            console.log(`Entry ${entryCount}: index=${index}, value=0x${value.toString(16)}`)
          }
          entryCount++
        }
      } catch (e) {
        // Skip malformed entries
      }
    }

    scanOffset += 1
  }

  console.log(`\nExtracted ${entryCount} SaveDataArea entries\n`)

  if (entryCount < 50) {
    throw new Error(`SaveDataArea has suspiciously few entries: ${entryCount}`)
  }

  return saveData
}

async function testP3RFix() {
  console.log('P3R Parser Fix Test')
  console.log('==================\n')

  const buffer = fs.readFileSync('Save Files/P3 reload saves/p3rsaves_nodlc/P3RSaves NoDLC/SaveData002.sav')
  console.log(`File size: ${(buffer.length / 1024).toFixed(1)} KB\n`)

  // Decrypt
  const gvasData = decryptP3R(buffer)

  if (readMagic(gvasData, 0) !== P3R_GVAS_MAGIC) {
    throw new Error('Invalid GVAS magic')
  }

  console.log('✅ Decryption successful\n')

  // Extract SaveDataArea
  try {
    const saveData = extractSaveDataArea(gvasData)
    console.log(`✅ PARSER FIX SUCCESSFUL!`)
    console.log(`\nSaveDataArea entries:`)
    console.log(`  Total: ${saveData.size}`)

    // Extract some known offsets
    const P3R_OFFSETS = {
      playerLevel: 13074,
      money: 7257,
      month: 7259,
      day: 7260,
    }

    const level = saveData.get(P3R_OFFSETS.playerLevel) || 0
    const money = saveData.get(P3R_OFFSETS.money) || 0
    const month = saveData.get(P3R_OFFSETS.month) || 0
    const day = saveData.get(P3R_OFFSETS.day) || 0

    console.log(`\nPlayer State:`)
    console.log(`  Level: ${level}`)
    console.log(`  Money: ¥${money}`)
    console.log(`  Date: ${month}/${day}`)
  } catch (err) {
    console.error(`❌ Parse Error: ${err.message}`)
  }
}

testP3RFix().catch(console.error)
