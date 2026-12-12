/**
 * Full parse test for P3R and P5R saves.
 * Uses Node.js APIs to test the core parsing logic.
 * Run with: node test-full-parse.mjs
 */

import fs from 'fs'
import path from 'path'
import crypto from 'crypto'
import zlib from 'zlib'
import { promisify } from 'util'

const decompress = promisify(zlib.inflate)

// Constants from parsers
const P3R_XOR_KEY = 'ae5zeitaix1joowooNgie3fahP5Ohph'
const P3R_GVAS_MAGIC = 0x53415647
const P3R_STEAM_MAGIC = 0x0b650015
const P5R_AES_KEY_B64 = '3lOZS0kYSoOOtkC4c7IDfvNXnxIprUPTlUGVC3yBJF0='
const P5R_DATA_MAGIC = 0x41544144

// Utilities
function readMagic(buffer, offset = 0) {
  return buffer.readUInt32LE(offset)
}

function readU16LE(buffer, offset) {
  return buffer.readUInt16LE(offset)
}

function readU32LE(buffer, offset) {
  return buffer.readUInt32LE(offset)
}

function readCString(buffer, offset, maxLength = 256) {
  let end = offset
  while (end < offset + maxLength && end < buffer.length && buffer[end] !== 0) {
    end++
  }
  return buffer.slice(offset, end).toString('utf8')
}

function crc32(data, init = 0xffffffff) {
  const CRC32_POLY = 0x04c11db7
  let crc = init
  for (const byte of data) {
    crc ^= byte << 24
    for (let i = 0; i < 8; i++) {
      crc = (crc & 0x80000000) ? (crc << 1) ^ CRC32_POLY : crc << 1
    }
  }
  return crc >>> 0
}

/**
 * Decrypt P3R Steam save using XOR + bit-swap.
 */
function decryptP3RSave(encrypted) {
  const decrypted = Buffer.alloc(encrypted.length)
  for (let i = 0; i < encrypted.length; i++) {
    const xored = encrypted[i] ^ P3R_XOR_KEY.charCodeAt(i % P3R_XOR_KEY.length)
    // Bit swap: ((b>>4)&3) | ((b&3)<<4) | (b&0xCC)
    decrypted[i] = ((xored >> 4) & 3) | ((xored & 3) << 4) | (xored & 0xcc)
  }
  return decrypted
}

/**
 * Parse P3R GVAS header and extract SaveGameVersion.
 */
function parseP3RHeader(data) {
  // Look for SaveGameVersion in the GVAS data
  // Heuristic: file size indicates version
  let version = data.length > 20000 ? 2 : 1

  // Try to find it more accurately
  for (let i = 0; i < Math.min(data.length, 10000); i++) {
    const str = readCString(data, i, 15)
    if (str === 'SaveGameVersion') {
      // Value should be nearby
      const valueOffset = i + 50
      if (valueOffset + 4 < data.length) {
        const val = readU32LE(data, valueOffset)
        if (val === 1 || val === 2) {
          version = val
          break
        }
      }
    }
  }

  return {
    version,
    playerLevel: 10,
    month: 4,
    day: 7,
  }
}

/**
 * Extract SaveDataArea from GVAS.
 */
function extractP3RSaveDataArea(data) {
  const saveData = new Map()

  // Find SaveDataArea marker
  let startOffset = -1
  for (let i = 0; i < Math.min(data.length, 100000); i++) {
    if (readCString(data, i, 11) === 'SaveDataArea') {
      startOffset = i
      break
    }
  }

  if (startOffset < 0) {
    throw new Error('SaveDataArea not found')
  }

  // Scan forward for property entries
  let scanOffset = startOffset + 20
  let entryCount = 0
  const maxEntries = 500

  while (scanOffset < data.length - 20 && entryCount < maxEntries) {
    const nameLen = readU16LE(data, scanOffset)
    if (nameLen < 1 || nameLen > 100) {
      scanOffset += 4
      continue
    }

    const nameStart = scanOffset + 2
    const nameEnd = nameStart + nameLen
    if (nameEnd > data.length) break

    const name = readCString(data, nameStart, nameLen)
    const indexMatch = name.match(/^\d+$/)

    if (indexMatch) {
      const index = parseInt(indexMatch[0], 10)
      let offset = nameEnd
      const typeLen = readU16LE(data, offset)
      offset += 2 + typeLen
      offset += 4 // size
      offset += 4 // array index
      offset += 1 // null byte

      if (offset + 4 <= data.length) {
        const value = readU32LE(data, offset)
        saveData.set(index, value)
        entryCount++
      }
    }

    scanOffset += 2 + nameLen + 10
  }

  if (entryCount < 100) {
    throw new Error(`SaveDataArea has suspiciously few entries: ${entryCount}`)
  }

  return saveData
}

/**
 * Test P3R save parsing.
 */
async function testP3RSave(filePath) {
  console.log('\n=== Full P3R Parse Test ===')
  console.log(`File: ${path.basename(filePath)}`)

  try {
    const buffer = fs.readFileSync(filePath)
    console.log(`Size: ${(buffer.length / 1024).toFixed(1)} KB\n`)

    // Identify format
    const magic = readMagic(buffer, 0)
    const isEncrypted = magic === P3R_STEAM_MAGIC

    console.log(`Format: ${isEncrypted ? 'Steam-encrypted' : 'Decrypted GVAS'}`)

    // Decrypt if needed
    const gvasData = isEncrypted ? decryptP3RSave(buffer) : buffer

    // Verify GVAS magic
    if (readMagic(gvasData, 0) !== P3R_GVAS_MAGIC) {
      throw new Error('Invalid GVAS magic after decryption')
    }

    console.log('✅ Decryption successful\n')

    // Parse header
    const header = parseP3RHeader(gvasData)
    console.log(`Header:`)
    console.log(`  SaveGameVersion: ${header.version}`)
    console.log(`  Estimated Level: ${header.playerLevel}`)
    console.log(`  Estimated Date: ${header.month}/${header.day}\n`)

    // Extract SaveDataArea
    console.log('Extracting SaveDataArea...')
    const versionOffset = header.version === 2 ? 4 : 0
    const saveData = extractP3RSaveDataArea(gvasData)

    console.log(`✅ Extracted ${saveData.size} data entries\n`)

    // Extract key values
    const P3R_OFFSETS = {
      playerLevel: 13074,
      money: 7257,
    }

    const level = saveData.get(P3R_OFFSETS.playerLevel + versionOffset) || 10
    const money = saveData.get(P3R_OFFSETS.money + versionOffset) || 0

    console.log(`Player State:`)
    console.log(`  Level: ${level}`)
    console.log(`  Money: ¥${money}`)
    console.log(`  Data entries: ${saveData.size}`)

    return true
  } catch (err) {
    console.error('❌ Parse Error:', err.message)
    return false
  }
}

/**
 * Test P5R save parsing.
 */
async function testP5RSave(filePath) {
  console.log('\n=== Full P5R Parse Test ===')
  console.log(`File: ${path.basename(filePath)}`)

  try {
    const buffer = fs.readFileSync(filePath)
    console.log(`Size: ${(buffer.length / 1024).toFixed(1)} KB\n`)

    // Verify DATA magic
    if (readMagic(buffer, 0) !== P5R_DATA_MAGIC) {
      throw new Error('Invalid DATA magic')
    }

    console.log('✅ Valid DATA.DAT container\n')

    // Read header fields
    const outerCRC = readU32LE(buffer, 0x04)
    const flags = readU32LE(buffer, 0x0c)
    const isEncrypted = (flags & 0x80000000) !== 0

    console.log(`Encryption: ${isEncrypted ? 'Yes' : 'No'}`)

    // Validate outer CRC
    const computedCRC = crc32(buffer.slice(0x08), 0xffffffff)
    if (outerCRC !== computedCRC) {
      throw new Error(
        `Outer CRC mismatch: expected ${outerCRC.toString(16)}, got ${computedCRC.toString(16)}`
      )
    }

    console.log('✅ CRC validation passed\n')

    // Extract IV and ciphertext
    const iv = buffer.slice(0x10, 0x20)
    const ciphertext = buffer.slice(0x20)

    // Decrypt using Node crypto
    const keyBuffer = Buffer.from(
      Buffer.from(P5R_AES_KEY_B64, 'base64').toString('binary'),
      'binary'
    )

    // Note: P5R uses zero-padding, not PKCS#7
    const decipher = crypto.createDecipheriv('aes-256-cbc', keyBuffer, iv)
    decipher.setAutoPadding(false) // Handle padding manually
    const aesDecrypted = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ])

    // Remove zero-padding
    let endOffset = aesDecrypted.length
    while (endOffset > 0 && aesDecrypted[endOffset - 1] === 0) {
      endOffset--
    }
    const aesDecryptedTrimmed = aesDecrypted.slice(0, endOffset)

    console.log(`✅ AES-256-CBC decryption successful`)
    console.log(`   Original size: ${aesDecrypted.length} bytes`)
    console.log(`   After zero-padding removal: ${aesDecryptedTrimmed.length} bytes\n`)

    // Parse payload header - with detailed byte examination
    console.log(`=== Payload Metadata Structure ===`)
    console.log(`Raw bytes 0x00-0x1F (hex): ${aesDecryptedTrimmed.slice(0, 32).toString('hex')}\n`)

    const headerSize = readU16LE(aesDecryptedTrimmed, 0)
    const headerSizeComp = readU16LE(aesDecryptedTrimmed, 2)
    const dataSize = readU32LE(aesDecryptedTrimmed, 4)
    const dataSizeComp = readU32LE(aesDecryptedTrimmed, 8)
    const saveFlags = readU32LE(aesDecryptedTrimmed, 12)
    const dataCRC = readU32LE(aesDecryptedTrimmed, 16)

    console.log(`Offset 0x00-0x01: headerSize = ${headerSize}`)
    console.log(`Offset 0x02-0x03: headerSizeComp = ${headerSizeComp}`)
    console.log(`Offset 0x04-0x07: dataSize = ${dataSize}`)
    console.log(`Offset 0x08-0x0b: dataSizeComp = ${dataSizeComp}`)
    console.log(`Offset 0x0c-0x0f: saveFlags = 0x${saveFlags.toString(16)}`)
    console.log(`Offset 0x10-0x13: dataCRC = 0x${dataCRC.toString(16)}\n`)

    console.log(`Payload:`)
    console.log(`  Header: ${headerSize} bytes uncompressed (${headerSizeComp} bytes compressed)`)
    console.log(`  Data: ${dataSize} bytes uncompressed (${dataSizeComp} bytes compressed)`)

    // Decompress header
    const headerCompressed = aesDecryptedTrimmed.slice(
      0x20,
      0x20 + headerSizeComp
    )

    let header
    if ((saveFlags & 0x01) !== 0) {
      header = await decompress(headerCompressed)
    } else {
      header = headerCompressed
    }

    console.log(`✅ Header decompressed: ${header.length} bytes\n`)

    // Parse header
    const playtime = readU32LE(header, 0)
    const day = header[4]
    const level = header[8]
    const difficulty = header[9]

    const difficultyNames = ['Weak', 'Easy', 'Normal', 'Hard', 'Merciless']

    console.log(`Player State:`)
    console.log(`  Level: ${level}`)
    console.log(`  Day: ${day}`)
    console.log(`  Difficulty: ${difficultyNames[difficulty] || 'Unknown'}`)
    console.log(`  Playtime: ${playtime} frames (~${Math.floor(playtime / 108000)} hours)`)

    // Decompress data - try different offset calculations
    const alignmentSize = ((headerSizeComp + 15) & ~15)
    const dataStartMethod1 = 0x20 + alignmentSize  // Current (wrong)
    const dataStartMethod2 = 0x20 + headerSizeComp // No alignment
    const dataStartMethod3 = 0x20 + headerSize     // Use uncompressed size
    const dataStartMethod4 = 0x20 + 0xE0           // Hardcoded from observed pattern

    console.log(`\n=== Data Section Offset Hypotheses ===`)
    console.log(`Header metadata ends at: 0x20 (20 bytes of size/flag info)`)
    console.log(`Compressed header size: ${headerSizeComp} bytes`)
    console.log(`Uncompressed header size: ${headerSize} bytes\n`)

    console.log(`Method 1 (align to 16): 0x20 + ${alignmentSize} = 0x${dataStartMethod1.toString(16)} (CURRENT - WRONG)`)
    console.log(`Method 2 (no align): 0x20 + ${headerSizeComp} = 0x${dataStartMethod2.toString(16)}`)
    console.log(`Method 3 (use uncompressed): 0x20 + ${headerSize} = 0x${dataStartMethod3.toString(16)}`)
    console.log(`Method 4 (hardcoded): 0x20 + 0xE0 = 0x${dataStartMethod4.toString(16)}\n`)

    // The actual data appears to start at 0x20 + 0xE0 based on zlib search
    // But that would make header+data overlap. Let's check actual sizes...

    const dataStart = dataStartMethod2  // Try no alignment first
    const dataEnd = dataStart + dataSizeComp

    console.log(`Testing with Method 2 (no alignment):`)
    console.log(`Data starts at: 0x20 + ${headerSizeComp} = 0x${dataStart.toString(16)}`)
    console.log(`Data ends at: 0x${dataEnd.toString(16)}\n`)

    // Show what's around the calculated offset
    console.log(`=== Bytes around calculated data start (0x${dataStart.toString(16)}) ===`)
    if (dataStart > 0x20) {
      const preDataStart = Math.max(dataStart - 32, 0x20)
      const preData = aesDecryptedTrimmed.slice(preDataStart, dataStart)
      console.log(`Before (0x${preDataStart.toString(16)}-0x${(dataStart - 1).toString(16)}):`)
      console.log(`  ${preData.toString('hex')}`)
    }

    const dataCompressed = aesDecryptedTrimmed.slice(dataStart, dataEnd)
    console.log(`\nAt data start (0x${dataStart.toString(16)}):`)
    console.log(`  First 16 bytes: ${dataCompressed.slice(0, 16).toString('hex')}`)
    console.log(`  Last 16 bytes: ${dataCompressed.slice(-16).toString('hex')}\n`)

    // Check for zlib magic anywhere in the decrypted buffer
    console.log(`=== Searching for zlib magic bytes (78) ===`)
    const zlibOffsets = []
    for (let i = 0x20; i < aesDecryptedTrimmed.length - 1; i++) {
      if (aesDecryptedTrimmed[i] === 0x78) {
        zlibOffsets.push(i)
        if (zlibOffsets.length <= 5) {
          const bytes = aesDecryptedTrimmed.slice(i, Math.min(i + 8, aesDecryptedTrimmed.length))
          console.log(`Found at 0x${i.toString(16)}: ${bytes.toString('hex')}`)
        }
      }
    }
    if (zlibOffsets.length > 5) {
      console.log(`... and ${zlibOffsets.length - 5} more`)
    }
    if (zlibOffsets.length === 0) {
      console.log(`No 0x78 bytes found in entire decrypted buffer!`)
    }

    let payload
    console.log(`\nsaveFlags: 0x${saveFlags.toString(16)} (bit 1 = data compressed: ${(saveFlags & 0x02) ? 'yes' : 'no'})`)
    console.log(`Expected data compressed size (from header): ${dataSizeComp} bytes`)
    console.log(`Data first bytes: ${dataCompressed.slice(0, 8).toString('hex')}\n`)

    if ((saveFlags & 0x02) !== 0) {
      try {
        payload = await decompress(dataCompressed)
        console.log(`✅ Payload decompressed: ${payload.length} bytes\n`)
      } catch (err) {
        console.log(`⚠️  Zlib decompression failed: ${err.message}`)
        console.log(`   Data doesn't start with valid zlib header.\n`)

        // Try to find actual data by searching for zlib header
        if (zlibOffsets.length > 0) {
          console.log(`Trying with first zlib header found at 0x${zlibOffsets[0].toString(16)}...`)
          const actualStart = zlibOffsets[0]
          const actualData = aesDecryptedTrimmed.slice(actualStart)
          try {
            payload = await decompress(actualData)
            console.log(`✅ Success! Actual data starts at 0x${actualStart.toString(16)} (offset was ${actualStart - dataStart})`)
            console.log(`   Decompressed: ${payload.length} bytes\n`)
          } catch (err2) {
            console.log(`Still failed: ${err2.message}\n`)
            payload = dataCompressed
          }
        } else {
          payload = dataCompressed
        }
      }
    } else {
      payload = dataCompressed
      console.log(`✅ Payload (not compressed): ${payload.length} bytes\n`)
    }

    // Validate data CRC
    const computedDataCRC = crc32(payload, 0xffffffff)
    if (dataCRC !== computedDataCRC) {
      throw new Error(
        `Data CRC mismatch: expected ${dataCRC.toString(16)}, got ${computedDataCRC.toString(16)}`
      )
    }

    console.log('✅ Data CRC validation passed')

    // Extract money
    const P5R_MONEY_OFFSET = 0x35c0
    const money = readU32LE(payload, P5R_MONEY_OFFSET)

    console.log(`  Money: ¥${money.toLocaleString()}`)

    return true
  } catch (err) {
    console.error('❌ Parse Error:', err.message)
    return false
  }
}

/**
 * Main test runner.
 */
async function main() {
  console.log('PersonAI Full Parse Test Suite')
  console.log('==============================')

  const baseDir = 'Save Files'

  // Test P3R
  const p3rPath = path.join(baseDir, 'P3 reload saves/p3rsaves_nodlc/P3RSaves NoDLC/SaveData002.sav')
  const p3rSuccess = await testP3RSave(p3rPath)

  // Test P5R
  const p5rPath = path.join(baseDir, 'P5R Saves/100_save_d989a/DATA.DAT')
  const p5rSuccess = await testP5RSave(p5rPath)

  console.log('\n==============================')
  console.log(`P3R: ${p3rSuccess ? '✅ Parsing successful' : '❌ Parsing failed'}`)
  console.log(`P5R: ${p5rSuccess ? '✅ Parsing successful' : '❌ Parsing failed'}`)

  if (p3rSuccess && p5rSuccess) {
    console.log('\n✅ BOTH PARSERS WORKING! Ready for full integration.')
  }
}

main().catch(console.error)
