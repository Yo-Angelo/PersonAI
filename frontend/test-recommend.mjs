// Checks the fusion rules on small made-up games, then on every labelled save. Run: npm test
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createServer } from 'vite'

const server = await createServer({
  server: { middlewareMode: true, ws: false },
  appType: 'custom',
  logLevel: 'error',
})

try {
  const { fusable, rankByLevel } = await server.ssrLoadModule('/src/data/recommend.ts')
  const { loadFusionData } = await server.ssrLoadModule('/src/data/games.ts')

  // Two ingredients, Fool 10 + Magician 12 → Priestess at 12 or above
  const persona = (id, arcana, level, extra) => ({
    id, name: id, arcana, level, stats: { st: 10 }, fusion: 'normal', unlock: null, dlc: false, ...extra,
  })
  const run = (target, changes = {}, recipes = {}) => {
    const data = {
      compendium: [persona('a', 'Fool', 10), persona('b', 'Magician', 12), target],
      chart: { Fool: { Magician: 'Priestess' }, Magician: { Fool: 'Priestess' } },
      recipes,
    }
    const state = {
      game: 'p5r', level: 20, date: { year: 2016, month: 6, day: 1 }, money: 1e6,
      ownedPersonas: [{ id: 'a' }, { id: 'b' }], compendium: new Set(), linkRanks: {}, ...changes,
    }
    return fusable(state, data).find((r) => r.persona.id === target.id)?.cost
  }
  const target = persona('t', 'Priestess', 12)
  assert.equal(run(target), 0) // both carried
  assert.equal(run(target, { compendium: new Set(['t']) }), undefined)
  assert.equal(run(persona('t', 'Priestess', 11)), undefined) // below the average
  assert.equal(run(persona('t', 'Empress', 12)), undefined) // wrong arcana
  assert.equal(run({ ...target, dlc: true }), undefined)
  assert.equal(run({ ...target, fusion: 'treasure' }), undefined)

  // Ingredients: missing, summoned, too expensive, above the player's level
  const summonB = { ownedPersonas: [{ id: 'a' }], compendium: new Set(['b']) }
  assert.equal(run(target, { ownedPersonas: [{ id: 'a' }] }), undefined)
  assert.equal(run(target, summonB), 2100) // base stats
  const registered = { b: { level: 15, statTotal: 20 } }
  assert.equal(run(target, { ...summonB, registered }), 2400)
  assert.equal(run(target, { ...summonB, registered, money: 2400 }), 2400)
  assert.equal(run(target, { ...summonB, registered, money: 2399 }), undefined)
  assert.equal(run(target, { ...summonB, registered: { b: { level: 21, statTotal: 20 } } }), undefined)

  // Above the player's level: P5R with Strength 10 only, for a fee
  const high = persona('t', 'Priestess', 30)
  const strength = { linkRanks: { Strength: 10 } }
  assert.equal(run(high, { linkRanks: { Strength: 9 } }), undefined)
  assert.equal(run(high, strength), 40000)
  assert.equal(run(high, { ...strength, money: 39999 }), undefined)
  assert.equal(run(high, { ...strength, game: 'p3r' }), undefined)

  // Unlocks
  const locked = (condition) => ({ ...target, unlock: { category: '', condition } })
  assert.equal(run(locked('Moon Rank 10'), { linkRanks: { Moon: 9 } }), undefined)
  assert.equal(run(locked('Moon Rank 10'), { linkRanks: { Moon: 10 } }), 0)
  assert.equal(run(locked('Moon Rank 10'), { linkRanks: undefined }), undefined)
  assert.equal(run(locked('Max all Social Links'), { linkRanks: { Moon: 10, Sun: 9 } }), undefined)
  assert.equal(run(locked('Max all Social Links'), { linkRanks: { Moon: 10, Sun: 10 } }), 0)
  assert.equal(run(locked('Junpei Max Link')), undefined) // not in the save
  assert.equal(run(locked('Unlocked Third Semester')), undefined)
  assert.equal(run(locked('Unlocked Third Semester'), { date: { year: 2017, month: 1, day: 20 } }), 0)

  // Special fusions come from their recipe only
  const special = { ...target, fusion: 'special' }
  assert.equal(run(special), undefined)
  assert.equal(run(special, {}, { t: ['a', 'b'] }), 0)
  assert.equal(run(special, {}, { t: ['a', 'missing'] }), undefined)

  // Every pick on real data must be new, unlocked, affordable and made from owned personas
  const lines = fs.readFileSync(new URL('../ml/training_labels.jsonl', import.meta.url), 'utf8')
  for (const line of lines.trim().split('\n')) {
    const { playerState } = JSON.parse(line)
    const state = { ...playerState, compendium: new Set(playerState.compendium) }
    const stock = new Set(state.ownedPersonas.map((p) => p.id))
    const picks = rankByLevel(fusable(state, await loadFusionData(state.game))).slice(0, 5)
    assert.ok(picks.length > 0)
    for (const { persona: p, ingredients, cost } of picks) {
      assert.ok(!state.compendium.has(p.id) && !p.dlc && p.fusion !== 'treasure', p.id)
      assert.ok(cost <= state.money, p.id)
      assert.ok(p.level <= state.level || state.linkRanks.Strength >= 10, p.id)
      const link = p.unlock?.condition.match(/^(\w+) Rank 10$/)?.[1]
      assert.ok(!link || state.linkRanks[link] >= 10, p.id)
      for (const i of ingredients) {
        assert.ok(stock.has(i.persona.id) || state.compendium.has(i.persona.id), i.persona.id)
      }
    }
  }
  console.log('Recommender OK')
} finally {
  await server.close()
}
