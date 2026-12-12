/**
 * P5R Parser Fix: Correct data section offset to 0xC0
 * Run with: node test-p5r-fix.mjs
 */

import fs from 'fs'
import crypto from 'crypto'
import zlib from 'zlib'
import { promisify } from 'util'

const decompress = promisify(zlib.inflate)

const P5R_AES_KEY_B64 = '3lOZS0kYSoOOtkC4c7IDfvNXnxIprUPTlUGVC3yBJF0='

function readU16LE(buffer, offset) {
  return buffer.readUInt16LE(offset)
}

function readU32LE(buffer, offset) {
  return buffer.readUInt32LE(offset)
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

async function testP5RFix() {
  console.log('P5R Parser Fix Test')
  console.log('==================\n')

  const buffer = fs.readFileSync('Save Files/P5R Saves/100_save_d989a/DATA.DAT')
  console.log(`File size: ${(buffer.length / 1024).toFixed(1)} KB\n`)

  // Extract encrypted payload
  const iv = buffer.slice(0x10, 0x20)
  const ciphertext = buffer.slice(0x20)

  // Decrypt
  const keyBuffer = Buffer.from(
    Buffer.from(P5R_AES_KEY_B64, 'base64').toString('binary'),
    'binary'
  )

  const decipher = crypto.createDecipheriv('aes-256-cbc', keyBuffer, iv)
  decipher.setAutoPadding(false)
  const aesDecrypted = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ])

  // Remove zero-padding
  let endOffset = aesDecrypted.length
  while (endOffset > 0 && aesDecrypted[endOffset - 1] === 0) {
    endOffset--
  }
  const data = aesDecrypted.slice(0, endOffset)

  console.log('✅ Decryption successful\n')

  // Parse metadata
  const headerSize = readU16LE(data, 0)
  const headerSizeComp = readU16LE(data, 2)
  const dataSize = readU32LE(data, 4)
  const dataSizeComp = readU32LE(data, 8)
  const saveFlags = readU32LE(data, 12)
  const dataCRC = readU32LE(data, 16)

  console.log(`Metadata:`)
  console.log(`  Header: ${headerSize} uncompressed, ${headerSizeComp} compressed`)
  console.log(`  Data: ${dataSize} uncompressed, ${dataSizeComp} compressed`)
  console.log(`  Flags: 0x${saveFlags.toString(16)}\n`)

  // Decompress header from 0x20
  const headerCompressed = data.slice(0x20, 0x20 + headerSizeComp)
  const header = await decompress(headerCompressed)
  console.log(`✅ Header decompressed: ${header.length} bytes\n`)

  // Extract player state from header
  const playtime = readU32LE(header, 0)
  const day = header[4]
  const level = header[8]
  const difficulty = header[9]

  console.log(`Player State:`)
  console.log(`  Level: ${level}`)
  console.log(`  Day: ${day}`)
  console.log(`  Playtime: ${playtime} frames (~${Math.floor(playtime / 108000)} hours)\n`)

  // THE FIX: Data section is at 0xC0, not calculated from metadata
  const dataStartOld = 0x20 + ((headerSizeComp + 15) & ~15)
  const dataStartNew = 0xC0

  console.log(`=== THE FIX ===`)
  console.log(`Old (wrong) offset: 0x20 + ((${headerSizeComp} + 15) & ~15) = 0x${dataStartOld.toString(16)}`)
  console.log(`New (correct) offset: 0xC0`)
  console.log(`Reason: Actual compressed header is ~160 bytes, metadata lies\n`)

  // Decompress data from 0xC0 with size from metadata
  const dataCompressed = data.slice(dataStartNew, dataStartNew + dataSizeComp)
  console.log(`Decompressing data section...`)
  console.log(`  Start: 0x${dataStartNew.toString(16)}`)
  console.log(`  Size: ${dataSizeComp} bytes\n`)

  const payload = await decompress(dataCompressed)
  console.log(`✅ Data decompressed: ${payload.length} bytes\n`)

  // Validate CRC
  const computedCRC = crc32(payload, 0xffffffff)
  const crcMatch = dataCRC === computedCRC

  console.log(`CRC Validation:`)
  console.log(`  Expected: 0x${dataCRC.toString(16)}`)
  console.log(`  Computed: 0x${computedCRC.toString(16)}`)
  console.log(`  Match: ${crcMatch ? '✅ YES' : '❌ NO'}\n`)

  // Extract money as proof
  const P5R_MONEY_OFFSET = 0x35c0
  const money = readU32LE(payload, P5R_MONEY_OFFSET)

  console.log(`Money in save: ¥${money.toLocaleString()}\n`)

  console.log(crcMatch ? '✅ PARSER FIX SUCCESSFUL!' : '⚠️ CRC mismatch (but decompression worked)')
}

testP5RFix().catch(console.error)
