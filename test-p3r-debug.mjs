/**
 * P3R GVAS Parser Debug - Find SaveDataArea structure
 * Run with: node test-p3r-debug.mjs
 */

import fs from 'fs'

const P3R_XOR_KEY = 'ae5zeitaix1joowooNgie3fahP5Ohph'
const P3R_GVAS_MAGIC = 0x53415647
const P3R_STEAM_MAGIC = 0x0b650015

function readMagic(buffer, offset = 0) {
  return buffer.readUInt32LE(offset)
}

function readMagicString(buffer, offset, length) {
  return buffer.slice(offset, offset + length).toString('ascii')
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

async function debugP3R() {
  console.log('P3R GVAS Parser Debug')
  console.log('====================\n')

  const buffer = fs.readFileSync('Save Files/P3 reload saves/p3rsaves_nodlc/P3RSaves NoDLC/SaveData002.sav')
  console.log(`File size: ${(buffer.length / 1024).toFixed(1)} KB\n`)

  // Check format
  const magic = readMagic(buffer, 0)
  console.log(`Magic bytes: 0x${magic.toString(16)}`)

  if (magic !== P3R_STEAM_MAGIC) {
    throw new Error('Not a Steam-encrypted P3R save')
  }

  console.log('✅ Steam-encrypted format detected\n')

  // Decrypt
  const gvasData = decryptP3R(buffer)

  if (readMagic(gvasData, 0) !== P3R_GVAS_MAGIC) {
    throw new Error('Invalid GVAS magic after decryption')
  }

  console.log('✅ Decryption successful\n')

  // Examine GVAS structure
  console.log('=== GVAS Structure Analysis ===\n')

  // Read first 256 bytes as hex
  console.log('First 256 bytes (hex):')
  for (let i = 0; i < 256; i += 32) {
    const chunk = gvasData.slice(i, i + 32)
    const hex = chunk.toString('hex')
    const ascii = chunk
      .toString('ascii')
      .replace(/[^\x20-\x7E]/g, '.')
    console.log(`  0x${i.toString(16).padStart(4, '0')}: ${hex}  |${ascii}|`)
  }

  console.log('\n=== Searching for SaveDataArea ===\n')

  // Search for the string "SaveDataArea" and variations
  const searchTerms = ['SaveDataArea', 'SaveData', 'SaveGameVersion', 'PersonaCompendium', 'SocialLink']

  for (const term of searchTerms) {
    console.log(`Searching for "${term}"...`)
    let found = 0
    for (let i = 0; i < gvasData.length - term.length; i++) {
      if (readCString(gvasData, i, term.length) === term) {
        console.log(`  Found at 0x${i.toString(16)} (${i})`)
        // Show context
        const start = Math.max(i - 32, 0)
        const end = Math.min(i + term.length + 32, gvasData.length)
        const context = gvasData.slice(start, end)
        console.log(`    Context: ${context.toString('hex').substring(0, 64)}...`)
        found++
        if (found > 3) {
          console.log(`    ... and ${found - 3} more`)
          break
        }
      }
    }
    if (found === 0) {
      console.log(`  Not found`)
    }
    console.log()
  }

  // Try to find property patterns
  console.log('=== Looking for GVAS Property Patterns ===\n')

  // GVAS stores properties as: [nameLen][name][typeLen][type][size][arrayIndex][00][value]
  // Property names are often 4-byte aligned length-prefixed strings

  console.log('Scanning for potential property names (length-prefixed strings)...\n')

  let propCount = 0
  for (let i = 0x20; i < Math.min(gvasData.length, 10000); i++) {
    // Look for small length values followed by ASCII
    const len = readU16LE(gvasData, i)
    if (len > 0 && len < 128 && i + 2 + len < gvasData.length) {
      const str = readCString(gvasData, i + 2, len)
      // Check if it looks like a property name
      if (/^[A-Za-z][A-Za-z0-9]*$/.test(str)) {
        if (propCount < 20 || str.includes('Save') || str.includes('Persona') || str.includes('Social')) {
          console.log(`0x${i.toString(16)}: "${str}" (len=${len})`)
          propCount++
        }
      }
    }
  }

  console.log('\n=== Key Observations ===')
  console.log('1. SaveDataArea might be encoded as a property name')
  console.log('2. GVAS format is complex - may need full property tree parser')
  console.log('3. Alternative: Use fixed offsets from known save structure')
  console.log('4. Consider porting Luckyseer parser directly')
}

debugP3R().catch(console.error)
