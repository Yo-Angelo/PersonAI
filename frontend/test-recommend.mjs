// Checks the recommender against the "Highest level" scores from ml/train_ranker.py. Run: npm test
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createServer } from 'vite'

const server = await createServer({
  server: { middlewareMode: true, ws: false },
  appType: 'custom',
  logLevel: 'error',
})

try {
  const { recommend } = await server.ssrLoadModule('/src/data/recommend.ts')
  const { loadCompendium } = await server.ssrLoadModule('/src/data/games.ts')

  const hits = { p3r: 0, p5r: 0 }
  const lines = fs.readFileSync(new URL('../ml/training_labels.jsonl', import.meta.url), 'utf8')
  for (const line of lines.trim().split('\n')) {
    const { split, playerState, recommendedPersonas } = JSON.parse(line)
    const state = { ...playerState, compendium: new Set(playerState.compendium) }
    const picks = recommend(state, await loadCompendium(state.game))
    assert.equal(picks.length, 5)
    if (process.argv.includes('--print')) console.log(picks.map((p) => p.id).join(' '))
    if (split === 'test' && picks.some((p) => recommendedPersonas.includes(p.id))) hits[state.game]++
  }
  assert.deepEqual(hits, { p3r: 0, p5r: 5 }) // 0 of 2 and 5 of 10 test pairs

  const persona = (id, level, extra) => ({ id, level, dlc: false, fusion: 'normal', ...extra })
  const personas = [
    persona('low', 5),
    persona('owned', 9),
    persona('dlc', 9, { dlc: true }),
    persona('treasure', 9, { fusion: 'treasure' }),
    persona('too-high', 50),
  ]
  const ids = (state) =>
    recommend({ level: 10, compendium: new Set(['owned']), ...state }, personas).map((p) => p.id)
  assert.deepEqual(ids({ game: 'p5r', linkRanks: { Strength: 9 } }), ['low'])
  assert.deepEqual(ids({ game: 'p5r', linkRanks: { Strength: 10 } }), ['too-high', 'low'])
  assert.deepEqual(ids({ game: 'p3r', linkRanks: { Strength: 10 } }), ['low'])
  assert.deepEqual(ids({ game: 'p3r-aigis' }), ['low']) // no social links
  console.log('Recommender OK')
} finally {
  await server.close()
}
