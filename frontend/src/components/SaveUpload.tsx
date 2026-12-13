/**
 * SaveUpload component: file drop zone and upload UI.
 * Handles both drag-drop and file input.
 */

import React, { useEffect, useRef, useState } from 'react'
import { useSaveParser, getErrorMessage, isRecoverableError } from '../hooks/useSaveParser'
import type { PlayerState } from '../types/playerState'
import styles from './SaveUpload.module.css'

export interface SaveUploadProps {
  /** Called with null when the save is cleared or fails to parse. */
  onPlayerStateChange?: (state: PlayerState | null) => void
  onError?: (message: string) => void
}

export const SaveUpload: React.FC<SaveUploadProps> = ({
  onPlayerStateChange,
  onError,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [dragActive, setDragActive] = useState(false)
  const { playerState, error, loading, fileName, handleSaveFile, reset } =
    useSaveParser()

  useEffect(() => {
    onPlayerStateChange?.(playerState)
  }, [playerState, onPlayerStateChange])

  useEffect(() => {
    if (error) onError?.(getErrorMessage(error))
  }, [error, onError])

  // Handle file selection
  const handleFileSelect = async (file: File) => {
    await handleSaveFile(file)
  }

  // Drag and drop handlers
  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true)
    } else if (e.type === 'dragleave') {
      setDragActive(false)
    }
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setDragActive(false)

    const files = e.dataTransfer.files
    if (files && files.length > 0) {
      handleFileSelect(files[0])
    }
  }

  // File input change
  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.currentTarget.files
    if (files && files.length > 0) {
      handleFileSelect(files[0])
    }
  }

  // If successfully parsed, show player state display
  if (playerState && !error) {
    return (
      <div className={styles.container}>
        <PlayerStateDisplay state={playerState} fileName={fileName} onReset={reset} />
      </div>
    )
  }

  // If error (recoverable or not), show error UI
  if (error) {
    const recoverable = isRecoverableError(error)
    const errorMsg = getErrorMessage(error)

    return (
      <div className={styles.container}>
        <div className={styles.errorBox}>
          <h3>⚠️ Save File Error</h3>
          <p>{errorMsg}</p>
          {fileName && <p className={styles.fileName}>File: {fileName}</p>}
          <button className={styles.button} onClick={reset}>
            Try Another File
          </button>
          {recoverable && (
            <div className={styles.fallback}>
              <p>You can still use the manual compendium checklist below.</p>
            </div>
          )}
        </div>
      </div>
    )
  }

  // Loading state
  if (loading) {
    return (
      <div className={styles.container}>
        <div className={styles.loadingBox}>
          <div className={styles.spinner} />
          <p>Parsing save file...</p>
        </div>
      </div>
    )
  }

  // Initial upload UI
  return (
    <div className={styles.container}>
      <div
        className={`${styles.dropZone} ${dragActive ? styles.active : ''}`}
        onDragEnter={handleDrag}
        onDragLeave={handleDrag}
        onDragOver={handleDrag}
        onDrop={handleDrop}
      >
        <div className={styles.dropContent}>
          <div className={styles.icon}>📁</div>
          <h2>Drop Your Save File Here</h2>
          <p>or</p>
          <button
            className={styles.button}
            onClick={() => fileInputRef.current?.click()}
          >
            Browse Files
          </button>
          <p className={styles.hint}>
            P3R: SaveData*.sav | P5R: DATA.DAT
          </p>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          onChange={handleFileInputChange}
          style={{ display: 'none' }}
        />
      </div>
    </div>
  )
}

/**
 * PlayerStateDisplay component: shows parsed save data.
 */
interface PlayerStateDisplayProps {
  state: PlayerState
  fileName: string | null
  onReset: () => void
}

const PlayerStateDisplay: React.FC<PlayerStateDisplayProps> = ({
  state,
  fileName,
  onReset,
}) => {
  const gameLabel: { [key: string]: string } = {
    p3r: 'Persona 3 Reload',
    'p3r-aigis': 'Persona 3 Reload - Episode Aigis',
    p5r: 'Persona 5 Royal',
  }

  return (
    <div className={styles.displayBox}>
      <div className={styles.header}>
        <h2>✓ Save Loaded</h2>
        <button className={styles.buttonSmall} onClick={onReset}>
          Load Different Save
        </button>
      </div>

      <div className={styles.infoGrid}>
        <div className={styles.infoItem}>
          <label>Game:</label>
          <span>{gameLabel[state.game] || state.game}</span>
        </div>

        <div className={styles.infoItem}>
          <label>Level:</label>
          <span>{state.level}</span>
        </div>

        <div className={styles.infoItem}>
          <label>Date:</label>
          <span>
            {state.date.month}/{state.date.day}
          </span>
        </div>

        {state.money !== undefined && (
          <div className={styles.infoItem}>
            <label>Money:</label>
            <span>¥{state.money.toLocaleString()}</span>
          </div>
        )}

        <div className={styles.infoItem}>
          <label>Compendium:</label>
          <span>{state.compendium.size} registered</span>
        </div>

        <div className={styles.infoItem}>
          <label>Stock:</label>
          <span>{state.ownedPersonas.length} / 12</span>
        </div>
      </div>

      {state.linkRanks && Object.keys(state.linkRanks).length > 0 && (
        <div className={styles.section}>
          <h3>Social Links / Confidants</h3>
          <div className={styles.linkGrid}>
            {Object.entries(state.linkRanks).map(([name, rank]) => (
              <div key={name} className={styles.linkItem}>
                <span className={styles.linkName}>{name}</span>
                <div className={styles.rankBar}>
                  <div
                    className={styles.rankFill}
                    style={{ width: `${(rank / 10) * 100}%` }}
                  />
                </div>
                <span className={styles.rankNumber}>{rank}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {fileName && (
        <div className={styles.footer}>
          <small>File: {fileName}</small>
        </div>
      )}
    </div>
  )
}
