import type { PlayerState } from '../types/playerState'
import type { Persona } from './games'

/** Personas the player could fuse next. Mirrors candidate_pool in ml/data.py. */
export const candidatePool = (state: PlayerState, compendium: Persona[]): Persona[] => {
  const ignoreLevelCap = state.game === 'p5r' && (state.linkRanks?.Strength ?? 0) >= 10
  return compendium.filter(
    (p) =>
      !state.compendium.has(p.id) &&
      !p.dlc &&
      p.fusion !== 'treasure' &&
      (ignoreLevelCap || p.level <= state.level),
  )
}

/** Highest base level first. Mirrors rank_highest_level in ml/baselines.py. */
// shortcut: ignores ingredients and unlocks, filter with the rule engine once it exists
export const recommend = (state: PlayerState, compendium: Persona[], count = 5): Persona[] =>
  candidatePool(state, compendium)
    .sort((a, b) => b.level - a.level)
    .slice(0, count)
