/**
 * React hook for parsing save files.
 * Handles file detection, parser selection, error handling, and validation.
 */

import { useState, useCallback } from 'react'
import { parseP3RSave } from '../parsers/p3r'
import { parseP5RSave } from '../parsers/p5r'
import { validatePlayerState, isParseError } from '../types/playerState'
import type { PlayerState, ParseError } from '../types/playerState'

export interface UseSaveParserState {
  playerState: PlayerState | null
  error: ParseError | null
  loading: boolean
  fileName: string | null
}

export interface UseSaveParserActions {
  handleSaveFile: (file: File) => Promise<void>
  reset: () => void
}

export type UseSaveParser = UseSaveParserState & UseSaveParserActions

/**
 * Detect which parser to use based on file name and magic bytes.
 */
const detectFileType = (fileName: string): 'p3r' | 'p5r' | 'unknown' => {
  const lowerName = fileName.toLowerCase()

  // P3R: SaveDataNNN.sav
  if (lowerName.match(/^savedata\d{3}\.sav$/i)) {
    return 'p3r'
  }

  // P5R: DATA.DAT or DATAnn/DATA.DAT
  if (lowerName === 'data.dat' || lowerName.match(/^data\d{2}\.dat$/i)) {
    return 'p5r'
  }

  // Fallback: .sav = P3R, .dat = P5R
  if (lowerName.endsWith('.sav')) {
    return 'p3r'
  }
  if (lowerName.endsWith('.dat')) {
    return 'p5r'
  }

  return 'unknown'
}

/**
 * React hook for save file parsing.
 */
export const useSaveParser = (): UseSaveParser => {
  const [playerState, setPlayerState] = useState<PlayerState | null>(null)
  const [error, setError] = useState<ParseError | null>(null)
  const [loading, setLoading] = useState(false)
  const [fileName, setFileName] = useState<string | null>(null)

  const reset = useCallback(() => {
    setPlayerState(null)
    setError(null)
    setLoading(false)
    setFileName(null)
  }, [])

  const handleSaveFile = useCallback(async (file: File) => {
    setLoading(true)
    setError(null)
    setPlayerState(null)
    setFileName(file.name)

    try {
      // Detect file type
      const fileType = detectFileType(file.name)

      let result: PlayerState | ParseError

      if (fileType === 'p3r') {
        result = await parseP3RSave(file)
      } else if (fileType === 'p5r') {
        result = await parseP5RSave(file)
      } else {
        // Unknown file type; try both parsers
        // Try P3R first
        result = await parseP3RSave(file)

        // If P3R fails, try P5R
        if (isParseError(result)) {
          const p5rResult = await parseP5RSave(file)
          if (!isParseError(p5rResult)) {
            result = p5rResult
          }
        }
      }

      // Handle parse error
      if (isParseError(result)) {
        setError(result)
        setPlayerState(null)
        return
      }

      // Validate player state
      const validationError = validatePlayerState(result)
      if (validationError) {
        setError({
          code: 'CORRUPT_DATA',
          message: `Invalid player state: ${validationError}`,
          recoverable: true,
        })
        setPlayerState(null)
        return
      }

      // Success
      setPlayerState(result)
      setError(null)
    } catch (err) {
      // Unexpected error (not a ParseError)
      const message = err instanceof Error ? err.message : String(err)
      setError({
        code: 'UNKNOWN',
        message: `Unexpected error: ${message}`,
        recoverable: true,
      })
      setPlayerState(null)
    } finally {
      setLoading(false)
    }
  }, [])

  return {
    playerState,
    error,
    loading,
    fileName,
    handleSaveFile,
    reset,
  }
}

/**
 * Hook to get a human-readable error message.
 */
export const getErrorMessage = (error: ParseError | null): string => {
  if (!error) return ''

  const messages: { [key in ParseError['code']]: string } = {
    INVALID_MAGIC: 'This file is not a recognized save file format.',
    UNSUPPORTED_VERSION:
      'This save format is not supported. ' +
      (error.message.includes('PS4')
        ? 'Please load the save in-game on PC to convert it.'
        : 'Please try a different save file.'),
    CORRUPT_DATA:
      'The save file appears to be corrupted or damaged. ' +
      'You can still use the manual compendium entry below.',
    UNKNOWN:
      'An unexpected error occurred while parsing the save. ' +
      'You can still use the manual compendium entry below.',
  }

  return messages[error.code] || error.message
}

/**
 * Hook to check if error is recoverable (allow fallback to manual entry).
 */
export const isRecoverableError = (error: ParseError | null): boolean => {
  return error?.recoverable ?? false
}
