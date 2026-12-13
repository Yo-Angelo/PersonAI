// Checks that the app's LightGBM scoring gives Python's top 5 on every test pair. Run: npm test
// python ml/train_ranker.py writes the models and test-ranker-expected.json together.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createServer } from 'vite'

const read = (path) => fs.readFileSync(new URL(path, import.meta.url), 'utf8')
const server = await createServer({
  server: { middlewareMode: true, ws: false },
  appType: 'custom',
  logLevel: 'error',
})

try {
  const { loadRanker, rankByModel } = await server.ssrLoadModule('/src/data/ranker.ts')
  const { loadCompendium } = await server.ssrLoadModule('/src/data/games.ts')
  const labels = read('../ml/training_labels.jsonl').trim().split('\n').map((l) => JSON.parse(l))
  const tests = labels.filter((l) => l.split === 'test')
  const expected = JSON.parse(read('test-ranker-expected.json'))
  assert.equal(expected.length, tests.length)

  for (const { game, slot_pair, top5 } of expected) {
    const { playerState } = tests.find(
      (t) => t.playerState.game === game && t.slot_pair.join() === slot_pair.join(),
    )
    const compendium = await loadCompendium(game)
    const state = { ...playerState, compendium: new Set(playerState.compendium) }
    // Already cheapest first; the index keeps that order on tied scores
    const options = playerState.fusable.map((id, cost) => ({
      persona: compendium.find((p) => p.id === id),
      cost,
    }))
    const ranked = rankByModel(options, state, compendium, await loadRanker(game))
    assert.deepEqual(ranked.slice(0, 5).map((r) => r.persona.id), top5, `${game} ${slot_pair}`)
  }
  assert.equal(await loadRanker('p3r-aigis'), null)

  // Explanations: one tree that prefers a high link rank, then a level close to the player's
  const leaf = (leaf_value) => ({ leaf_value })
  const split = (split_feature, threshold, internal_value, left_child, right_child) => ({
    split_feature, threshold, internal_value, left_child, right_child,
    default_left: true, missing_type: 'None',
  })
  const model = {
    features: ['level_gap', 'link_rank'],
    trees: [split(1, 5, 0, leaf(-3), split(0, 2, 3, leaf(5), leaf(1)))],
  }
  const option = (id, arcana, level) => ({ persona: { id, arcana, level, fusion: 'normal' }, cost: 0 })
  const state = { level: 10, date: { month: 4, day: 1 }, compendium: new Set(), linkRanks: { Sun: 9, Moon: 1 } }
  const why = (options) => rankByModel(options, state, [{}], model).map((p) => `${p.persona.id}: ${p.why}`)
  assert.deepEqual(why([option('far', 'Sun', 1), option('low', 'Moon', 9), option('near', 'Sun', 9)]), [
    'near: Ranked higher mainly for its level (1 below yours), then your Sun rank (9).',
    'far: Ranked higher mainly for your Sun rank (9).',
    'low: Nothing made it stand out from your other options.',
  ])
  assert.deepEqual(why([option('only', 'Sun', 10)]), [
    'only: Nothing made it stand out from your other options.',
  ])
  console.log(`Ranker matches Python (${expected.length} test pairs)`)
} finally {
  await server.close()
}
