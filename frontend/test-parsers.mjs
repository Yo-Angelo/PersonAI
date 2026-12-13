// Checks the P3R and P5R parsers against real saves. Run: npm test
// The saves are gitignored, so this fails with ENOENT without a local "Save Files" folder.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createServer } from 'vite'

const root = new URL('../Save Files/P3 reload saves/', import.meta.url)
const server = await createServer({
  server: { middlewareMode: true, ws: false },
  appType: 'custom',
  logLevel: 'error',
})

try {
  const { parseP3RSave } = await server.ssrLoadModule('/src/parsers/p3r.ts')
  const { validatePlayerState } = await server.ssrLoadModule('/src/types/playerState.ts')
  const parse = (path) => parseP3RSave(new File([fs.readFileSync(new URL(path, root))], 'x.sav'))

  // Main game, unshifted indices
  const main = await parse('p3rsaves_nodlc/P3RSaves NoDLC/SaveData002.sav')
  assert.equal(validatePlayerState(main), null)
  assert.equal(main.game, 'p3r')
  assert.equal(main.level, 99)
  assert.deepEqual([main.date.month, main.date.day], [11, 2])
  assert.equal(main.compendium.size, 142)
  assert.equal(main.ownedPersonas.length, 12)
  assert.ok(main.ownedPersonas.every((p) => p.skills.length > 0))
  assert.equal(main.linkRanks.Fool, 6)
  assert.equal(main.linkRanks.Chariot, 5)
  assert.equal(main.linkRanks.Judgement, 0)
  assert.equal(main.dlcOwned, false)
  assert.equal(main.money, 5103358)

  // Episode Aigis, indices shifted by 4
  const aigis = await parse('episode_aigis_saves/Episode Aigis Saves/SaveData1002.sav')
  assert.equal(validatePlayerState(aigis), null)
  assert.equal(aigis.game, 'p3r-aigis')
  assert.equal(aigis.level, 80)
  assert.deepEqual([aigis.date.month, aigis.date.day], [3, 31])
  assert.equal(aigis.compendium.size, 194)
  assert.equal(aigis.ownedPersonas.length, 11) // 12 slots minus Aigis's own persona
  assert.equal(aigis.linkRanks, undefined)
  assert.equal(aigis.dlcOwned, true)

  // A settings file is GVAS too, but not a game save
  const settings = await parse('persona_3_reload_saves/76561198334618988/SaveData.sav')
  assert.equal(settings.code, 'CORRUPT_DATA')

  // Every real slot must parse
  let slots = 0
  for (const f of fs.readdirSync(root, { recursive: true })) {
    if (!/SaveData\d+[^\\/]*\.sav$/.test(f)) continue
    const state = await parse(f.replaceAll('\\', '/').split('/').map(encodeURIComponent).join('/'))
    assert.equal(state.code, undefined, `${f}: ${state.message}`)
    assert.equal(validatePlayerState(state), null, f)
    slots++
  }
  console.log(`P3R parser OK (${slots} saves)`)

  const { parseP5RSave } = await server.ssrLoadModule('/src/parsers/p5r.ts')
  const p5rRoot = new URL('../Save Files/P5R Saves/', import.meta.url)
  const parseP5R = (path) =>
    parseP5RSave(new File([fs.readFileSync(new URL(encodeURI(path), p5rRoot))], 'DATA.DAT'))

  // Mid-game
  const p5r = await parseP5R('DATA.DAT')
  assert.equal(validatePlayerState(p5r), null)
  assert.equal(p5r.level, 35)
  assert.deepEqual(p5r.date, { year: 2016, month: 9, day: 1 })
  assert.equal(p5r.compendium.size, 38)
  assert.equal(p5r.ownedPersonas.length, 10)
  assert.ok(p5r.ownedPersonas.every((p) => p.skills.length > 0))
  assert.equal(p5r.linkRanks.Chariot, 10)
  assert.equal(p5r.linkRanks.Empress, 0) // not met yet, so no record
  assert.equal(p5r.dlcOwned, true) // carries Raoul

  // Romanced confidants are stored under different IDs
  const romance = await parseP5R('buff_joker_save_files/DATA13/DATA.DAT')
  assert.ok(Object.values(romance.linkRanks).every((rank) => rank === 10))

  // Containers that are not PC save slots
  assert.equal((await parseP5R('p5r/p5r/DATA.DAT')).code, 'UNSUPPORTED_VERSION') // from PS4
  assert.equal((await parseP5R('p5r/p5r/SYSTEM.DAT')).code, 'CORRUPT_DATA')

  // A flipped byte is reported as damage
  const damaged = fs.readFileSync(new URL('DATA.DAT', p5rRoot))
  damaged[5000] ^= 1
  assert.equal((await parseP5RSave(new File([damaged], 'DATA.DAT'))).code, 'CORRUPT_DATA')

  // Every other container, including Game Pass files with GUID names, must parse
  let p5rSlots = 0
  for (const f of fs.readdirSync(p5rRoot, { recursive: true })) {
    const url = new URL(encodeURI(f.replaceAll('\\', '/')), p5rRoot)
    if (!fs.statSync(url).isFile()) continue
    const bytes = fs.readFileSync(url)
    // Settings files are about 1 KB
    if (bytes.toString('latin1', 0, 4) !== 'DATA' || bytes.length < 2000) continue
    const state = await parseP5RSave(new File([bytes], 'DATA.DAT'))
    if (state.code === 'UNSUPPORTED_VERSION') continue
    assert.equal(state.code, undefined, `${f}: ${state.message}`)
    assert.equal(validatePlayerState(state), null, f)
    p5rSlots++
  }
  console.log(`P5R parser OK (${p5rSlots} saves)`)
} finally {
  await server.close()
}
