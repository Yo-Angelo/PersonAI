import type { PlayerState } from '../types/playerState'
import type { Game, Persona } from './games'
import type { Recommendation } from './recommend'

interface Leaf {
  leaf_value: number
}
interface Split {
  /** Average score of the training rows that reached this split. */
  internal_value: number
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

/** Walks one tree to its score, adding each split's effect on the way to the feature it tested. */
const scoreTree = (tree: TreeNode, features: number[], effects: number[]): number => {
  let node = tree
  while (!('leaf_value' in node)) {
    const raw = features[node.split_feature]
    // LightGBM reads a missing value as 0 unless training saw missing values in that feature
    const value = Number.isNaN(raw) && node.missing_type !== 'NaN' ? 0 : raw
    const left = Number.isNaN(value) ? node.default_left : value <= node.threshold
    const next: TreeNode = left ? node.left_child : node.right_child
    const average = 'leaf_value' in next ? next.leaf_value : next.internal_value
    effects[node.split_feature] += average - node.internal_value
    node = next
  }
  return node.leaf_value
}

const describeLevel = (gap: number) =>
  gap === 0 ? 'same as yours' : `${Math.abs(gap)} ${gap > 0 ? 'below' : 'above'} yours`

/** What the model can give as a reason. Date and compendium share are the same for every option. */
const REASONS: {
  features: string[]
  text: (persona: Persona, values: { [feature: string]: number }) => string
}[] = [
  {
    features: ['level_gap', 'persona_level'],
    text: (_, v) => `its level (${describeLevel(v.level_gap)})`,
  },
  {
    features: ['link_rank'],
    text: (p, v) =>
      Number.isNaN(v.link_rank) ? `no ${p.arcana} link` : `your ${p.arcana} rank (${v.link_rank})`,
  },
  {
    features: ['arcana_registered'],
    text: (p, v) => `how many ${p.arcana} personas you've registered (${v.arcana_registered})`,
  },
  {
    features: ['is_special'],
    text: (_, v) => (v.is_special ? 'being a special fusion' : 'not being a special fusion'),
  },
]

export interface ModelPick extends Recommendation {
  /** What raised its score most compared with the player's other options. */
  why: string
}

/** Best model score first, cheaper first on ties. Mirrors rank_lightgbm in ml/train_ranker.py. */
export const rankByModel = (
  options: Recommendation[],
  state: PlayerState,
  compendium: Persona[],
  model: RankerModel,
): ModelPick[] => {
  const registered = compendium.filter((p) => state.compendium.has(p.id))
  const scored = options.map((option) => {
    const { persona } = option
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
    const effects = features.map(() => 0)
    const score = model.trees.reduce((total, tree) => total + scoreTree(tree, features, effects), 0)
    const reasonEffects = REASONS.map((reason) =>
      reason.features.reduce((total, name) => total + (effects[model.features.indexOf(name)] ?? 0), 0),
    )
    return { option, values, score, reasonEffects }
  })
  const averages = REASONS.map(
    (_, i) => scored.reduce((total, s) => total + s.reasonEffects[i], 0) / scored.length,
  )

  /** At most two reasons, each at least 15% of everything that moved the score. */
  const explain = ({ option, values, reasonEffects }: (typeof scored)[number]) => {
    const relative = reasonEffects.map((effect, i) => effect - averages[i])
    const total = relative.reduce((sum, effect) => sum + Math.abs(effect), 0)
    const reasons = REASONS.map((reason, i) => ({ reason, effect: relative[i] }))
      .filter(({ effect }) => effect > 0 && effect >= 0.15 * total)
      .sort((a, b) => b.effect - a.effect)
      .slice(0, 2)
      .map(({ reason }) => reason.text(option.persona, values))
    if (reasons.length === 0) return 'Nothing made it stand out from your other options.'
    return `Ranked higher mainly for ${reasons.join(', then ')}.`
  }

  return scored
    .sort((a, b) => b.score - a.score || a.option.cost - b.option.cost)
    .map((s) => ({ ...s.option, why: explain(s) }))
}
