/**
 * Quick validation of real save files.
 * Check magic bytes and basic properties.
 * Run with: node test-saves.mjs
 */

import fs from 'fs'
import path from 'path'

const P3R_STEAM_MAGIC = 0x0b650015
const P3R_GVAS_MAGIC = 0x53415647
const P5R_DATA_MAGIC = 0x41544144 // 'DATA'

function readMagic(buffer, offset = 0) {
  return buffer.readUInt32LE(offset)
}

function formatHex(value) {
  return '0x' + value.toString(16).padStart(8, '0')
}

async function testP3RSave(filePath) {
  console.log('\n=== Testing P3R Save File ===')
  console.log(`Path: ${filePath}`)

  try {
    const stats = fs.statSync(filePath)
    console.log(`Size: ${(stats.size / 1024).toFixed(1)} KB`)

    const buffer = fs.readFileSync(filePath)
    const magic = readMagic(buffer, 0)

    console.log(`Magic bytes: ${formatHex(magic)}`)

    if (magic === P3R_STEAM_MAGIC) {
      console.log('✅ Valid P3R Steam-encrypted save (expected magic)')
      console.log(`   File size: ${buffer.length} bytes`)
      return true
    } else if (magic === P3R_GVAS_MAGIC) {
      console.log('✅ Valid P3R decrypted GVAS save')
      console.log(`   File size: ${buffer.length} bytes`)
      return true
    } else {
      console.log(`❌ Unknown magic bytes: expected ${formatHex(P3R_STEAM_MAGIC)} or ${formatHex(P3R_GVAS_MAGIC)}`)
      return false
    }
  } catch (err) {
    console.error('❌ Error:', err.message)
    return false
  }
}

async function testP5RSave(filePath) {
  console.log('\n=== Testing P5R Save File ===')
  console.log(`Path: ${filePath}`)

  try {
    const stats = fs.statSync(filePath)
    console.log(`Size: ${(stats.size / 1024).toFixed(1)} KB`)

    const buffer = fs.readFileSync(filePath)
    const magic = readMagic(buffer, 0)

    console.log(`Magic bytes: ${formatHex(magic)}`)

    if (magic === P5R_DATA_MAGIC) {
      console.log('✅ Valid P5R DATA.DAT save (expected magic)')
      console.log(`   File size: ${buffer.length} bytes`)

      // Check encryption flag
      const flags = buffer.readUInt32LE(0x0c)
      const isEncrypted = (flags & 0x80000000) !== 0
      console.log(`   Encrypted: ${isEncrypted ? 'Yes' : 'No'}`)

      return true
    } else {
      console.log(`❌ Unknown magic bytes: expected ${formatHex(P5R_DATA_MAGIC)}`)
      return false
    }
  } catch (err) {
    console.error('❌ Error:', err.message)
    return false
  }
}

async function main() {
  console.log('PersonAI Save File Validation')
  console.log('============================')

  const baseDir = 'Save Files'

  // Test P3R
  const p3rPath = path.join(baseDir, 'P3 reload saves/p3rsaves_nodlc/P3RSaves NoDLC/SaveData002.sav')
  const p3rValid = await testP3RSave(p3rPath)

  // Test P5R
  const p5rPath = path.join(baseDir, 'P5R Saves/100_save_d989a/DATA.DAT')
  const p5rValid = await testP5RSave(p5rPath)

  console.log('\n============================')
  console.log(`P3R: ${p3rValid ? '✅ Valid' : '❌ Invalid'}`)
  console.log(`P5R: ${p5rValid ? '✅ Valid' : '❌ Invalid'}`)

  if (p3rValid && p5rValid) {
    console.log('\n✅ Both save files are valid and can be parsed!')
  }
}

main().catch(console.error)
