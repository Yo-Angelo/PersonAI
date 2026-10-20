// Lazy per-game data loading; each game's JSON becomes its own chunk.
export const GAMES = ['p3r', 'p3r-aigis', 'p4g', 'p5r'] as const
export type Game = (typeof GAMES)[number]

export const loadCompendium = (game: Game) =>
  import(`../../../data/games/${game}/compendium.json`).then((m) => m.default)
