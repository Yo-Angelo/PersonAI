// Writes ml/training_labels.jsonl from consecutive save pairs. Run: npm run labels
// Needs the gitignored "Save Files" folder. Rules: ML_PIPELINE_INSTRUCTIONS.md, "Label Generation".
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createServer } from 'vite'

const saves = new URL('../Save Files/', import.meta.url)
const FOLDERS = { p3r: 'P3 reload saves/', p5r: 'P5R Saves/' }

const [header, ...lines] = fs
  .readFileSync(new URL('metadata.csv', saves), 'utf8')
  .trim()
  .split(/\r?\n/)
  .map((line) => line.split(','))
const playthroughs = {}
for (const cells of lines) {
  const row = Object.fromEntries(header.map((name, i) => [name, cells[i]]))
  if (row.split !== 'train' && row.split !== 'test') continue
  // shortcut: splits on commas, use a CSV parser if a train/test row ever needs a quoted field
  assert.equal(cells.length, header.length, `Comma inside a field: ${row.save_id}`)
  ;(playthroughs[`${row.game} ${row.split} ${row.source_collection}`] ??= []).push(row)
}

const server = await createServer({
  server: { middlewareMode: true, ws: false },
  appType: 'custom',
  logLevel: 'error',
})

try {
  const { parseP3RSave } = await server.ssrLoadModule('/src/parsers/p3r.ts')
  const { parseP5RSave } = await server.ssrLoadModule('/src/parsers/p5r.ts')
  const { loadFusionData } = await server.ssrLoadModule('/src/data/games.ts')
  const { fusable } = await server.ssrLoadModule('/src/data/recommend.ts')

  const examples = []
  for (const [name, rows] of Object.entries(playthroughs)) {
    const { game, split, source_collection: source } = rows[0]
    const fusionData = await loadFusionData(game)
    const personas = new Map(fusionData.compendium.map((p) => [p.id, p]))
    const parse = game === 'p5r' ? parseP5RSave : parseP3RSave
    const states = []
    for (const row of rows.sort((a, b) => a.slot - b.slot)) {
      const bytes = fs.readFileSync(new URL(encodeURI(FOLDERS[game] + row.file), saves))
      const state = await parse(new File([bytes], 'save'))
      assert.equal(state.code, undefined, `${row.save_id}: ${state.message}`)
      states.push({ slot: Number(row.slot), state })
    }

    let pairs = 0
    let labels = 0
    for (let i = 1; i < states.length; i++) {
      const [before, after] = [states[i - 1], states[i]]
      const ignoresLevel = game === 'p5r' && after.state.linkRanks.Strength === 10
      const recommendedPersonas = [...after.state.compendium].filter((id) => {
        if (before.state.compendium.has(id)) return false
        const p = personas.get(id)
        assert.ok(p, `${name}: ${id} is not in compendium.json`)
        return !p.dlc && p.fusion !== 'treasure' && (ignoresLevel || p.level <= after.state.level)
      })
      if (recommendedPersonas.length === 0) continue
      const { registered: _, ...playerState } = before.state // only the app uses it
      examples.push({
        source,
        slot_pair: [before.slot, after.slot],
        split,
        playerState: {
          ...playerState,
          compendium: [...playerState.compendium],
          // What the app could recommend, cheapest first so ml/ breaks level ties like the app
          fusable: fusable(before.state, fusionData)
            .sort((a, b) => a.cost - b.cost)
            .map((r) => r.persona.id),
        },
        recommendedPersonas,
      })
      pairs++
      labels += recommendedPersonas.length
    }
    console.log(`${name}: ${pairs} pairs, ${labels} labels`)
  }
  fs.writeFileSync(
    new URL('../ml/training_labels.jsonl', import.meta.url),
    examples.map((e) => JSON.stringify(e) + '\n').join(''),
  )
} finally {
  await server.close()
}
