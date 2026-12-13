import { useEffect, useState } from 'react'
import { loadFusionData, type Persona } from '../data/games'
import { loadRanker, rankByModel, type ModelPick, type RankerModel } from '../data/ranker'
import { fusable, rankByLevel, type Recommendation } from '../data/recommend'
import type { PlayerState } from '../types/playerState'

interface Loaded {
  options: Recommendation[]
  compendium: Persona[]
  model: RankerModel | null
}

const yen = (amount: number) => `¥${amount.toLocaleString()}`

export const Recommendations = ({ state }: { state: PlayerState }) => {
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [failed, setFailed] = useState(false)
  const [useModel, setUseModel] = useState(false)

  useEffect(() => {
    let current = true
    setLoaded(null)
    setFailed(false)
    Promise.all([loadFusionData(state.game), loadRanker(state.game)])
      .then(([data, model]) => {
        if (!current) return
        setLoaded({ options: fusable(state, data), compendium: data.compendium, model })
      })
      .catch(() => current && setFailed(true))
    return () => {
      current = false
    }
  }, [state])

  if (failed) return <p role="alert">Could not load the persona data. Reload the page to try again.</p>
  if (!loaded) return <p>Loading recommendations...</p>
  const { options, compendium, model } = loaded
  if (options.length === 0) {
    return <p>No new persona can be fused from the personas and yen in this save.</p>
  }

  const ranked: (Recommendation & Partial<ModelPick>)[] =
    useModel && model ? rankByModel(options, state, compendium, model) : rankByLevel(options)

  return (
    <>
      <p>
        New personas you can fuse from the personas and yen in this save. Prices are estimates.
        Personas with an unlock the save can't confirm are left out.
      </p>
      {model && (
        <fieldset className="ranking">
          <legend>Rank by</legend>
          <label>
            <input type="radio" name="ranking" checked={!useModel} onChange={() => setUseModel(false)} />{' '}
            Highest level
          </label>
          <label>
            <input type="radio" name="ranking" checked={useModel} onChange={() => setUseModel(true)} />{' '}
            Trained model (experimental)
          </label>
        </fieldset>
      )}
      <ol className="recommendations">
        {ranked.slice(0, 5).map(({ persona, ingredients, overLevelFee, cost, why }) => (
          <li key={persona.id}>
            <strong>{persona.name}</strong> Lv {persona.level} · {persona.arcana} ·{' '}
            {cost ? `about ${yen(cost)}` : 'free'}
            <small>
              {ingredients
                .map((i) => i.persona.name + (i.cost ? ` (summon, about ${yen(i.cost)})` : ''))
                .join(' + ')}
              {overLevelFee > 0 && ` + over-level fee (about ${yen(overLevelFee)})`}
            </small>
            {why && <small>{why}</small>}
          </li>
        ))}
      </ol>
    </>
  )
}
