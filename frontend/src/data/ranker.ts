import type { PlayerState } from '../types/playerState'
import type { Game, Persona } from './games'
import type { Recommendation } from './recommend'

interface Leaf {
  leaf_value: number
}
interface Split {
  split_feature: number
  threshold: number
  default_left: boolean
  missing_type: string
  left_child: TreeNode
  right_child: TreeNode
}
type TreeNode = Leaf | Split

/** LightGBM trees written by ml/train_ranker.py. */
export interface RankerModel {
  features: string[]
  trees: TreeNode[]
}

/** The trained model, or null for Episode Aigis, which has no training data. */
export const loadRanker = async (game: Game): Promise<RankerModel | null> =>
  game === 'p3r-aigis' ? null : (await import(`./models/${game}.json`)).default

/** Days since April 1. The game year runs April to March. Mirrors days_since_april_1 in ml/baselines.py. */
const daysSinceApril1 = ({ month, day }: PlayerState['date']) =>
  (Date.UTC(month < 4 ? 2017 : 2016, month - 1, day) - Date.UTC(2016, 3, 1)) / 86_400_000

const scoreTree = (tree: TreeNode, features: number[]): number => {
  let node = tree
  while (!('leaf_value' in node)) {
    const raw = features[node.split_feature]
    // LightGBM reads a missing value as 0 unless training saw missing values in that feature
    const value = Number.isNaN(raw) && node.missing_type !== 'NaN' ? 0 : raw
    const left = Number.isNaN(value) ? node.default_left : value <= node.threshold
    node = left ? node.left_child : node.right_child
  }
  return node.leaf_value
}

/** Best model score first, cheaper first on ties. Mirrors rank_lightgbm in ml/train_ranker.py. */
export const rankByModel = (
  options: Recommendation[],
  state: PlayerState,
  compendium: Persona[],
  model: RankerModel,
): Recommendation[] => {
  const registered = compendium.filter((p) => state.compendium.has(p.id))
  const score = ({ persona }: Recommendation) => {
    const values: { [feature: string]: number } = {
      level_gap: state.level - persona.level,
      persona_level: persona.level,
      link_rank: state.linkRanks?.[persona.arcana] ?? NaN,
      arcana_registered: registered.filter((p) => p.arcana === persona.arcana).length,
      is_special: persona.fusion === 'special' ? 1 : 0,
      days_since_apr1: daysSinceApril1(state.date),
      compendium_share: state.compendium.size / compendium.length,
    }
    const features = model.features.map((name) => values[name])
    return model.trees.reduce((total, tree) => total + scoreTree(tree, features), 0)
  }
  return options
    .map((option) => ({ option, score: score(option) }))
    .sort((a, b) => b.score - a.score || a.option.cost - b.option.cost)
    .map(({ option }) => option)
}
