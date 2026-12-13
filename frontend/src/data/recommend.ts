import type { PlayerState } from '../types/playerState'
import type { FusionData, Persona } from './games'

export interface Ingredient {
  persona: Persona
  /** Estimated yen to summon it from the compendium; 0 if carried. */
  cost: number
}

export interface Recommendation {
  persona: Persona
  ingredients: Ingredient[]
  /** Estimated yen P5R charges to fuse above the player's level. */
  overLevelFee: number
  /** Estimated yen in total. */
  cost: number
}

// Community formula (aqiu384). Runs 1-3% below the few in-game prices we found.
const summonCost = (statTotal: number) => 2000 + statTotal ** 2

// shortcut: fitted to three prices reported by players (¥40k, ¥150k, ¥350k for 10, 20, 30
// levels over), replace when the real formula is known
const overLevelFee = (levelsOver: number) => 400 * Math.max(0, levelsOver) ** 2

/** Personas the player can fuse with: carried ones are free, registered ones cost yen. */
const availableIngredients = (state: PlayerState, compendium: Persona[]): Ingredient[] => {
  const carried = new Set(state.ownedPersonas.map((p) => p.id))
  return compendium.flatMap((persona) => {
    // shortcut: treasure demons shift ranks by current level, add them once those rules are verified
    if (persona.fusion === 'treasure') return []
    if (carried.has(persona.id)) return { persona, cost: 0 }
    if (!state.compendium.has(persona.id)) return []
    const registered = state.registered?.[persona.id]
    // Personas above the player's level can't be summoned
    if ((registered?.level ?? persona.level) > state.level) return []
    const baseStats = Object.values(persona.stats).reduce((total, value) => total + value, 0)
    return { persona, cost: summonCost(registered?.statTotal ?? baseStats) }
  })
}

/** Whether the save proves the persona is unlocked. Anything it can't prove counts as locked. */
const isUnlocked = ({ unlock }: Persona, state: PlayerState): boolean => {
  if (!unlock) return true
  const ranks = state.linkRanks ?? {}
  if (unlock.condition === 'Max all Social Links') {
    return Object.keys(ranks).length > 0 && Object.values(ranks).every((rank) => rank >= 10)
  }
  const link = unlock.condition.match(/^(\w+) Rank 10$/)?.[1]
  if (link) return ranks[link] >= 10
  // The third semester is January to March
  return unlock.condition === 'Unlocked Third Semester' && state.date.month <= 3
}

/** P5R group fusions need Strength ranks. Sources disagree on the rank for 4+, so use the highest. */
const canGroupFuse = (size: number, state: PlayerState): boolean => {
  if (state.game !== 'p5r' || size === 2) return true
  return (state.linkRanks?.Strength ?? 0) >= (size === 3 ? 1 : 8)
}

/** Result of fusing two personas, given each arcana's normal results sorted by level. */
const fusePair = (
  a: Persona,
  b: Persona,
  chart: FusionData['chart'],
  results: Map<string, Persona[]>,
): Persona | undefined => {
  const others = (arcana: string) =>
    (results.get(arcana) ?? []).filter((p) => p.id !== a.id && p.id !== b.id)
  // Same arcana goes down, different arcana goes up
  if (a.arcana === b.arcana) {
    return others(a.arcana)
      .filter((p) => 2 * p.level <= a.level + b.level + 2)
      .pop()
  }
  const arcana = chart[a.arcana]?.[b.arcana]
  return arcana ? others(arcana).find((p) => 2 * p.level >= a.level + b.level + 1) : undefined
}

/** Every new persona the player can fuse right now and pay for, by its cheapest recipe. */
export const fusable = (state: PlayerState, data: FusionData): Recommendation[] => {
  const { compendium, chart, recipes } = data
  const ingredients = availableIngredients(state, compendium)
  const byName = new Map(ingredients.map((i) => [i.persona.name, i]))
  const owned = (p: Persona) => byName.has(p.name) || state.compendium.has(p.id)

  const results = new Map<string, Persona[]>()
  for (const p of [...compendium].sort((a, b) => a.level - b.level)) {
    // DLC personas only appear in fusions for players who have them
    if (p.fusion !== 'normal' || (p.dlc && !owned(p))) continue
    results.set(p.arcana, [...(results.get(p.arcana) ?? []), p])
  }

  const ignoreLevelCap = state.game === 'p5r' && (state.linkRanks?.Strength ?? 0) >= 10
  const cheapest = new Map<string, Recommendation>()
  const consider = (persona: Persona, parts: Ingredient[]) => {
    if (state.compendium.has(persona.id) || persona.dlc || !isUnlocked(persona, state)) return
    if (persona.level > state.level && !ignoreLevelCap) return
    const fee = overLevelFee(persona.level - state.level)
    const cost = parts.reduce((total, part) => total + part.cost, fee)
    if (cost > (state.money ?? Infinity)) return
    if (cost >= (cheapest.get(persona.id)?.cost ?? Infinity)) return
    cheapest.set(persona.id, { persona, ingredients: parts, overLevelFee: fee, cost })
  }

  const specialPairs = new Set<string>()
  for (const persona of compendium) {
    const names = recipes[persona.name]
    if (!names?.length) continue
    if (names.length === 2) specialPairs.add([...names].sort().join('+'))
    const parts = names.flatMap((name) => byName.get(name) ?? [])
    if (parts.length === names.length && canGroupFuse(names.length, state)) consider(persona, parts)
  }

  ingredients.forEach((a, i) => {
    for (const b of ingredients.slice(i + 1)) {
      if (specialPairs.has([a.persona.name, b.persona.name].sort().join('+'))) continue
      const result = fusePair(a.persona, b.persona, chart, results)
      if (result) consider(result, [a, b])
    }
  })
  return [...cheapest.values()]
}

/** Highest base level first, cheaper first on ties. Ranks like rank_highest_level in ml/baselines.py. */
export const recommend = (state: PlayerState, data: FusionData, count = 5): Recommendation[] =>
  fusable(state, data)
    .sort((a, b) => b.persona.level - a.persona.level || a.cost - b.cost)
    .slice(0, count)
