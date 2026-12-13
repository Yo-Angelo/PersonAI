import { useEffect, useState } from 'react'
import { loadFusionData } from '../data/games'
import { recommend, type Recommendation } from '../data/recommend'
import type { PlayerState } from '../types/playerState'

const yen = (amount: number) => `¥${amount.toLocaleString()}`

export const Recommendations = ({ state }: { state: PlayerState }) => {
  const [picks, setPicks] = useState<Recommendation[] | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let current = true
    setPicks(null)
    setFailed(false)
    loadFusionData(state.game)
      .then((data) => current && setPicks(recommend(state, data)))
      .catch(() => current && setFailed(true))
    return () => {
      current = false
    }
  }, [state])

  if (failed) return <p role="alert">Could not load the persona data. Reload the page to try again.</p>
  if (!picks) return <p>Loading recommendations...</p>
  if (picks.length === 0) {
    return <p>No new persona can be fused from the personas and yen in this save.</p>
  }

  return (
    <>
      <p>
        The highest-level new personas you can fuse from the personas and yen in this save. Prices
        are estimates. Personas with an unlock the save can't confirm are left out.
      </p>
      <ol className="recommendations">
        {picks.map(({ persona, ingredients, overLevelFee, cost }) => (
          <li key={persona.id}>
            <strong>{persona.name}</strong> Lv {persona.level} · {persona.arcana} ·{' '}
            {cost ? `about ${yen(cost)}` : 'free'}
            <small>
              {ingredients
                .map((i) => i.persona.name + (i.cost ? ` (summon, about ${yen(i.cost)})` : ''))
                .join(' + ')}
              {overLevelFee > 0 && ` + over-level fee (about ${yen(overLevelFee)})`}
            </small>
          </li>
        ))}
      </ol>
    </>
  )
}
