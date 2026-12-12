// Lazy per-game data loading; each game's JSON becomes its own chunk.
export const GAMES = ['p3r', 'p3r-aigis', 'p5r'] as const
export type Game = (typeof GAMES)[number]

export const loadCompendium = (
  game: Game,
): Promise<Array<{ id: string; name: string; dlc: boolean }>> =>
  import(`../../../data/games/${game}/compendium.json`).then((m) => m.default)
