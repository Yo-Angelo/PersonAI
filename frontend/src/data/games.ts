// Lazy per-game data loading; each game's JSON becomes its own chunk.
export const GAMES = ['p3r', 'p3r-aigis', 'p5r'] as const
export type Game = (typeof GAMES)[number]

export interface Persona {
  id: string
  name: string
  arcana: string
  level: number
  fusion: string
  unlock: { category: string; condition: string } | null
  dlc: boolean
}

export const loadCompendium = (game: Game): Promise<Persona[]> =>
  import(`../../../data/games/${game}/compendium.json`).then((m) => m.default)
