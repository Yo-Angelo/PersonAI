import { useEffect, useState } from 'react'
import { loadCompendium, type Persona } from '../data/games'
import { recommend } from '../data/recommend'
import type { PlayerState } from '../types/playerState'

export const Recommendations = ({ state }: { state: PlayerState }) => {
  const [picks, setPicks] = useState<Persona[] | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let current = true
    setPicks(null)
    setFailed(false)
    loadCompendium(state.game)
      .then((compendium) => current && setPicks(recommend(state, compendium)))
      .catch(() => current && setFailed(true))
    return () => {
      current = false
    }
  }, [state])

  if (failed) return <p role="alert">Could not load the persona data. Reload the page to try again.</p>
  if (!picks) return <p>Loading recommendations...</p>
  if (picks.length === 0) return <p>You have already registered every persona available at your level.</p>

  return (
    <>
      <p>
        The highest-level personas you haven't registered yet that your level allows. This doesn't
        check whether you have the ingredients or have met the listed requirements.
      </p>
      <ol className="recommendations">
        {picks.map((p) => (
          <li key={p.id}>
            <strong>{p.name}</strong> Lv {p.level} · {p.arcana}
            {p.fusion === 'special' && ' · Special fusion'}
            {p.unlock && <small>Requires: {p.unlock.condition}</small>}
          </li>
        ))}
      </ol>
    </>
  )
}
