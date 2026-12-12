/**
 * Validation utilities for parsed player state.
 */

import type { PlayerState } from '../types/playerState'

/**
 * Check if a persona ID is valid for the game.
 */
export const isValidPersonaId = (id: string, game: 'p3r' | 'p5r'): boolean => {
  // IDs should be lowercase slugs like 'orpheus', 'arsene', etc.
  return /^[a-z0-9\-]+$/.test(id)
}

/**
 * Check if a skill ID is valid.
 */
export const isValidSkillId = (id: string): boolean => {
  return /^[a-z0-9\-]+$/.test(id)
}

/**
 * Sanity check: compendium should not be empty.
 */
export const hasCompendiumData = (state: PlayerState): boolean => {
  return state.compendium.size > 0 || state.ownedPersonas.length > 0
}

/**
 * Sanity check: at least one persona should be owned.
 */
export const hasOwnedPersonas = (state: PlayerState): boolean => {
  return state.ownedPersonas.length > 0
}

/**
 * Sanity check: level should be reasonable.
 */
export const hasReasonableLevel = (state: PlayerState): boolean => {
  return state.level >= 1 && state.level <= 99
}

/**
 * Sanity check: date should be in-game valid.
 */
export const hasValidDate = (state: PlayerState): boolean => {
  const { month, day } = state.date
  if (month < 1 || month > 12) return false
  if (day < 1 || day > 31) return false
  // Additional check: P3R starts in April (4)
  if (state.game === 'p3r' || state.game === 'p3r-aigis') {
    return month >= 4
  }
  return true
}

/**
 * Comprehensive validation with specific failure reasons.
 */
export const validatePlayerStateDetailed = (
  state: PlayerState,
): { valid: boolean; errors: string[] } => {
  const errors: string[] = []

  // Check game
  if (!['p3r', 'p3r-aigis', 'p5r'].includes(state.game)) {
    errors.push(`Invalid game: ${state.game}`)
  }

  // Check level
  if (!hasReasonableLevel(state)) {
    errors.push(`Level out of range: ${state.level} (expected 1-99)`)
  }

  // Check date
  if (!hasValidDate(state)) {
    errors.push(
      `Invalid date: ${state.date.month}/${state.date.day}`,
    )
  }

  // Check owned personas
  if (state.ownedPersonas.length > 12) {
    errors.push(`Too many personas in stock: ${state.ownedPersonas.length} (max 12)`)
  }

  for (const persona of state.ownedPersonas) {
    if (!isValidPersonaId(persona.id, state.game)) {
      errors.push(`Invalid persona ID: ${persona.id}`)
    }
    if (persona.level < 1 || persona.level > 99) {
      errors.push(`Persona ${persona.id} has invalid level: ${persona.level}`)
    }
    for (const skillId of persona.skills) {
      if (!isValidSkillId(skillId)) {
        errors.push(`Invalid skill ID in ${persona.id}: ${skillId}`)
      }
    }
  }

  // Check compendium
  for (const personaId of state.compendium) {
    if (!isValidPersonaId(personaId, state.game)) {
      errors.push(`Invalid persona ID in compendium: ${personaId}`)
    }
  }

  // Check social links/confidants
  if (state.linkRanks) {
    for (const [name, rank] of Object.entries(state.linkRanks)) {
      if (rank < 0 || rank > 10) {
        errors.push(`Invalid rank for ${name}: ${rank} (expected 0-10)`)
      }
    }
  }

  // Check money
  if (state.money !== undefined) {
    if (state.money < 0 || state.money > 9999999) {
      errors.push(`Money out of range: ${state.money} (expected 0-9,999,999)`)
    }
  }

  // Check NG+ cycle
  if (state.ngPlus !== undefined && state.ngPlus < 0) {
    errors.push(`Invalid NG+ cycle: ${state.ngPlus}`)
  }

  return {
    valid: errors.length === 0,
    errors,
  }
}

/**
 * Check if save is likely from early game (low level, few personas).
 */
export const isEarlyGame = (state: PlayerState): boolean => {
  return state.level <= 10 && state.ownedPersonas.length <= 3
}

/**
 * Check if save is likely from late game (high level, many personas).
 */
export const isLateGame = (state: PlayerState): boolean => {
  return state.level >= 70 && state.ownedPersonas.length >= 10
}

/**
 * Estimate game stage based on level and persona data.
 */
export const estimateGameStage = (
  state: PlayerState,
): 'early' | 'mid' | 'late' | 'completion' => {
  if (state.level <= 15) {
    return 'early'
  }
  if (state.level <= 50) {
    return 'mid'
  }
  if (state.level <= 85) {
    return 'late'
  }
  return 'completion'
}
