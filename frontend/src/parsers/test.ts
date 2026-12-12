/**
 * Test script for P3R and P5R parsers.
 * Run with: npx ts-node src/parsers/test.ts
 * Or compile and run with Node.js
 */

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

// Mock Web Crypto API for Node.js
import crypto from 'crypto'
if (!globalThis.crypto) {
  globalThis.crypto = crypto as any
}

import { parseP3RSave } from './p3r'
import { parseP5RSave } from './p5r'
import { isParseError, validatePlayerState } from '../types/playerState'
import { estimateGameStage } from './validation'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

/**
 * Convert a file path to a File object for testing.
 */
const readFileAsFile = (filePath: string): File => {
  const buffer = fs.readFileSync(filePath)
  const fileName = path.basename(filePath)
  return new File([buffer], fileName, { type: 'application/octet-stream' })
}

/**
 * Test a P3R save file.
 */
const testP3RSave = async (filePath: string) => {
  console.log('\n=== Testing P3R Save ===')
  console.log(`File: ${path.basename(filePath)}`)

  try {
    const file = readFileAsFile(filePath)
    const result = await parseP3RSave(file)

    if (isParseError(result)) {
      console.error('❌ Parse Error:')
      console.error(`   Code: ${result.code}`)
      console.error(`   Message: ${result.message}`)
      console.error(`   Recoverable: ${result.recoverable}`)
      return false
    }

    // Validate
    const validationError = validatePlayerState(result)
    if (validationError) {
      console.error('❌ Validation Error:', validationError)
      return false
    }

    // Display results
    console.log('✅ Parse Success!')
    console.log(`   Game: ${result.game}`)
    console.log(`   Level: ${result.level}`)
    console.log(`   Date: ${result.date.month}/${result.date.day}`)
    console.log(`   Compendium: ${result.compendium.size} registered`)
    console.log(`   Stock: ${result.ownedPersonas.length} / 12`)
    console.log(`   Social Links: ${Object.keys(result.linkRanks || {}).length}`)
    console.log(`   Game Stage: ${estimateGameStage(result)}`)

    if (result.ownedPersonas.length > 0) {
      console.log(`   First Persona: ${result.ownedPersonas[0].id} Lv${result.ownedPersonas[0].level}`)
    }

    return true
  } catch (err) {
    console.error('❌ Unexpected Error:', err instanceof Error ? err.message : String(err))
    return false
  }
}

/**
 * Test a P5R save file.
 */
const testP5RSave = async (filePath: string) => {
  console.log('\n=== Testing P5R Save ===')
  console.log(`File: ${path.basename(filePath)}`)

  try {
    const file = readFileAsFile(filePath)
    const result = await parseP5RSave(file)

    if (isParseError(result)) {
      console.error('❌ Parse Error:')
      console.error(`   Code: ${result.code}`)
      console.error(`   Message: ${result.message}`)
      console.error(`   Recoverable: ${result.recoverable}`)
      return false
    }

    // Validate
    const validationError = validatePlayerState(result)
    if (validationError) {
      console.error('❌ Validation Error:', validationError)
      return false
    }

    // Display results
    console.log('✅ Parse Success!')
    console.log(`   Game: ${result.game}`)
    console.log(`   Level: ${result.level}`)
    console.log(`   Date: ${result.date.month}/${result.date.day}`)
    console.log(`   Money: ¥${result.money?.toLocaleString()}`)
    console.log(`   Compendium: ${result.compendium.size} registered`)
    console.log(`   Stock: ${result.ownedPersonas.length} / 12`)
    console.log(`   Confidants: ${Object.keys(result.linkRanks || {}).length}`)
    console.log(`   Game Stage: ${estimateGameStage(result)}`)

    if (result.ownedPersonas.length > 0) {
      console.log(`   First Persona: ${result.ownedPersonas[0].id} Lv${result.ownedPersonas[0].level}`)
    }

    return true
  } catch (err) {
    console.error('❌ Unexpected Error:', err instanceof Error ? err.message : String(err))
    return false
  }
}

/**
 * Main test runner.
 */
const main = async () => {
  console.log('PersonAI Save Parser Test Suite')
  console.log('================================\n')

  const saveFilesRoot = path.join(__dirname, '../../..', 'Save Files')

  // Test P3R
  const p3rPath = path.join(
    saveFilesRoot,
    'P3 reload saves/persona_3_reload_steam_save_file_collection_7a833/SaveData002.sav'
  )

  if (fs.existsSync(p3rPath)) {
    await testP3RSave(p3rPath)
  } else {
    console.log(`⚠️  P3R test file not found: ${p3rPath}`)
  }

  // Test P5R
  const p5rPath = path.join(
    saveFilesRoot,
    'P5R Saves/p5r_save_file_collection/100_save_d989a/DATA.DAT'
  )

  // If the first path doesn't exist, try the alternate
  let p5rTestPath = p5rPath
  if (!fs.existsSync(p5rTestPath)) {
    p5rTestPath = path.join(
      saveFilesRoot,
      'P5R Saves/p5r_save_file_collection/data01/DATA.DAT'
    )
  }

  if (fs.existsSync(p5rTestPath)) {
    await testP5RSave(p5rTestPath)
  } else {
    console.log(`⚠️  P5R test file not found`)
  }

  console.log('\n================================')
  console.log('Test suite complete!')
}

// Run tests
main().catch(console.error)
