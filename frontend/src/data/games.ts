// Lazy per-game data loading; each game's JSON becomes its own chunk.
export const GAMES = ['p3r', 'p3r-aigis', 'p5r'] as const
export type Game = (typeof GAMES)[number]

export interface Persona {
  id: string
  name: string
  arcana: string
  level: number
  stats: { [stat: string]: number }
  fusion: string
  unlock: { category: string; condition: string } | null
  dlc: boolean
}

export const loadCompendium = (game: Game): Promise<Persona[]> =>
  import(`../../../data/games/${game}/compendium.json`).then((m) => m.default)

export interface FusionData {
  compendium: Persona[]
  /** Arcana × arcana → result arcana; null if the pair can't be fused. */
  chart: { [arcana: string]: { [arcana: string]: string | null } }
  /** Special fusions: result name → ingredient names. */
  recipes: { [name: string]: string[] }
}

export const loadFusionData = async (game: Game): Promise<FusionData> => {
  const [compendium, chart, recipes] = await Promise.all([
    loadCompendium(game),
    import(`../../../data/games/${game}/fusion-chart.json`),
    import(`../../../data/games/${game}/special-recipes.json`),
  ])
  return { compendium, chart: chart.default.chart, recipes: recipes.default }
}
