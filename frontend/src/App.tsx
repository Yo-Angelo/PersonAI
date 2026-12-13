import { useState } from 'react'
import { Recommendations } from './components/Recommendations'
import { SaveUpload } from './components/SaveUpload'
import type { PlayerState } from './types/playerState'
import './App.css'

function App() {
  const [playerState, setPlayerState] = useState<PlayerState | null>(null)

  return (
    <>
      <header className="app-header">
        <h1>PersonAI Fusion Recommender</h1>
        <p>Persona 3 Reload & Persona 5 Royal</p>
      </header>

      <main className="app-main">
        <section className="section">
          <h2>Load Your Save File</h2>
          <p>
            Upload your Persona 3 Reload or Persona 5 Royal save file to get personalized
            fusion recommendations.
          </p>
          <SaveUpload onPlayerStateChange={setPlayerState} />
        </section>

        {playerState && (
          <section className="section">
            <h2>Fusion Recommendations</h2>
            <Recommendations state={playerState} />
          </section>
        )}

        <section className="section">
          <h2>Manual Compendium Checklist</h2>
          <p>No save file? Enter your persona data manually.</p>
          {/* TODO: Add manual checklist component */}
          <div className="placeholder">
            Manual entry coming soon...
          </div>
        </section>
      </main>

      <footer className="app-footer">
        <p>
          PersonAI © 2026 | Persona 3 Reload & Persona 5 Royal are trademarks of SEGA/Atlus
        </p>
        <p className="disclaimer">
          Not affiliated with SEGA or Atlus. Save files are processed locally in your browser
          and never uploaded.
        </p>
      </footer>
    </>
  )
}

export default App
