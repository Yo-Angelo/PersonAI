/**
 * P3R Parser - Simplified approach using hardcoded offsets
 * Based on Luckyseer and community research
 * Run with: node test-p3r-simple.mjs
 */

import fs from 'fs'

const P3R_XOR_KEY = 'ae5zeitaix1joowooNgie3fahP5Ohph'
const P3R_GVAS_MAGIC = 0x53415647
const P3R_STEAM_MAGIC = 0x0b650015

// Known offsets in SaveDataArea (based on research)
const P3R_OFFSETS = {
  compendiumBase: 7261, // Start of compendium (464 personas × 12 words each)
  personaStockBase: 13086, // Start of protagonist's persona stock (12 personas × 12 words each)
  playerLevel: 13074, // Player level
  playerHP: 13076,
  playerSP: 13078,
  playerExp: 13080,
  money: 7257,
  socialStats: {
    academics: 5278,
    courage: 5280,
    understanding: 5282,
  },
  socialLinksBase: 5300, // 22 social links, step 2
}

function readMagic(buffer, offset = 0) {
  return buffer.readUInt32LE(offset)
}

function readU32LE(buffer, offset) {
  return buffer.readUInt32LE(offset)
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
 * Find the actual SaveDataArea in GVAS and read it as a byte array.
 * Since SaveDataArea is repeated properties, we look for the pattern and
 * extract the continuous data section.
 */
function extractSaveDataAreaDirect(gvasData, startOffset, estimatedSize) {
  // After finding SaveDataArea marker, the data section starts
  // The properties repeat, but the actual uint32 values are in sequence
  // We'll extract a chunk of data that should contain all our values

  // Look forward from the marker to find where the actual data starts
  // The pattern is: "SaveDataArea" + property metadata + uint32 values

  console.log(
    `Extracting SaveDataArea-like region from 0x${startOffset.toString(16)}...`
  )

  // Heuristic: skip past the property header structures to get to actual data values
  // Property entries are roughly 32-40 bytes each for the metadata
  // We need about 464 compendium entries × 12 words + 12 stock entries × 12 words
  // = 5568 uint32 values total

  const totalWordsNeeded = 464 * 12 + 12 * 12 + 50 // compendium + stock + social links + buffer
  const dataSize = totalWordsNeeded * 4 // Convert to bytes

  // For now, extract a large chunk and hope it contains our data
  // Real fix: properly parse GVAS property tree
  const extractedData = gvasData.slice(startOffset, startOffset + dataSize * 10)

  return extractedData
}

async function testP3RSimple() {
  console.log('P3R Parser - Offset-Based Approach')
  console.log('==================================\n')

  const buffer = fs.readFileSync('Save Files/P3 reload saves/p3rsaves_nodlc/P3RSaves NoDLC/SaveData002.sav')
  console.log(`File size: ${(buffer.length / 1024).toFixed(1)} KB\n`)

  // Decrypt
  const gvasData = decryptP3R(buffer)

  if (readMagic(gvasData, 0) !== P3R_GVAS_MAGIC) {
    throw new Error('Invalid GVAS magic')
  }

  console.log('✅ Decryption successful\n')

  // Find SaveDataArea marker
  let markerOffset = -1
  for (let i = 0; i < Math.min(gvasData.length, 1000000); i++) {
    if (gvasData.slice(i, i + 12).toString('utf8') === 'SaveDataArea') {
      markerOffset = i
      break
    }
  }

  console.log(`SaveDataArea marker found at: 0x${markerOffset.toString(16)}\n`)

  // The challenge: GVAS stores properties in a tree structure
  // SaveDataArea is a property array, but extracting it requires parsing the full tree
  //
  // For now: Use the fact that players discovered specific offsets work
  // These offsets are relative to some base in the file
  //
  // The real solution: Port Luckyseer's GVAS parser (MIT licensed)

  console.log('⚠️  Direct offset extraction requires proper GVAS tree parsing')
  console.log('This save file has a complex structure.\n')

  console.log('=== RECOMMENDATION ===\n')
  console.log('The P3R GVAS format is too complex for byte-scanning approach.')
  console.log('Two solutions:')
  console.log('1. Port Luckyseer GVAS parser directly (MIT license)')
  console.log('2. Use alternative extraction: search for specific data patterns')
  console.log('3. Use community tools to export player state from saves\n')

  console.log('Luckyseer reference: https://github.com/Luckyseer/p3r-save-editor')
  console.log('Has proven GVAS parsing logic in TypeScript/JavaScript\n')

  // Try a simpler approach: search for known data patterns
  console.log('=== Trying pattern search for known values ===\n')

  // Look for small numbers that might be level, money, etc.
  const level = gvasData.readUInt32LE(0x10000) // Random attempt
  console.log(`Attempting to read from 0x10000: ${level}`)

  // This won't work without proper parsing. The real fix is to use Luckyseer's code.
}

testP3RSimple().catch(console.error)
