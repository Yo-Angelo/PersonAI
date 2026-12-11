/**
 * Shared player state model extracted from save files.
 * Both P3R and P5R parsers produce this structure.
 */

export type Game = 'p3r' | 'p3r-aigis' | 'p5r'

export interface PersonaInStock {
  /** Canonical persona ID (slug) */
  id: string
  /** Registered or current level */
  level: number
  /** Skill IDs at this persona's level */
  skills: string[]
}

export interface PlayerState {
  /** Which game: P3R, Episode Aigis, or P5R */
  game: Game
  /** Player/protagonist level */
  level: number
  /** In-game calendar date (year 2026 for P3R, varies for P5R) */
  date: {
    year: number
    month: number
    day: number
  }
  /**
   * Personas the player currently carries (12 slots max).
   * Each entry has the persona ID, level, and inherited/equipped skills.
   */
  ownedPersonas: PersonaInStock[]
  /**
   * Personas the player has registered/fused at least once.
   * Set of canonical persona IDs.
   */
  compendium: Set<string>
  /**
   * Social Link ranks (P3R) or Confidant ranks (P5R).
   * Map of link/confidant name to rank 0–10.
   * P3R has 22 links; P5R has 23 confidants.
   * Example: { "Fool": 10, "Magician": 5, ... }
   */
  linkRanks?: { [name: string]: number }
  /**
   * Skill card inventory.
   * Map of canonical skill ID to count.
   * P3R stores up to 99 of each; P5R similarly.
   */
  skillCards?: { [skillId: string]: number }
  /** Money/yen in wallet. P5R only. */
  money?: number
  /** Whether the save has DLC personas registered. */
  dlcOwned?: boolean
  /** New Game Plus cycle (0 = first playthrough, 1+ = NG+). */
  ngPlus?: number
}

/**
 * Error returned when save parsing fails.
 */
export interface ParseError {
  code:
    | 'INVALID_MAGIC'      // Not a recognized save file format
    | 'UNSUPPORTED_VERSION' // Save version not supported (e.g. PS4 P5R on PC)
    | 'CORRUPT_DATA'       // CRC mismatch, truncated, or malformed struct
    | 'UNKNOWN'            // Unknown file type or other error
  message: string
  /** If true, user can fall back to manual compendium entry */
  recoverable: boolean
}

/**
 * Result of parsing a save file.
 */
export type ParseResult = PlayerState | ParseError

/**
 * Type guard to check if result is a ParseError.
 */
export const isParseError = (result: ParseResult): result is ParseError => {
  return 'code' in result && 'message' in result
}

/**
 * Type guard to check if result is a valid PlayerState.
 */
export const isPlayerState = (result: ParseResult): result is PlayerState => {
  return 'game' in result && 'level' in result && !isParseError(result)
}

/**
 * Confidence/Confidant ranks and social link names by game.
 */
export const LINK_NAMES = {
  p3r: [
    'Fool', 'Magician', 'Priestess', 'Empress', 'Emperor', 'Hierophant',
    'Lovers', 'Chariot', 'Strength', 'Hermit', 'Fortune', 'Wheel of Fortune',
    'Justice', 'Hanged Man', 'Death', 'Temperance', 'Devil', 'Tower',
    'Star', 'Moon', 'Sun', 'Aeon',
  ],
  'p3r-aigis': [
    'Fool', 'Magician', 'Priestess', 'Empress', 'Emperor', 'Hierophant',
    'Lovers', 'Chariot', 'Strength', 'Hermit', 'Fortune', 'Wheel of Fortune',
    'Justice', 'Hanged Man', 'Death', 'Temperance', 'Devil', 'Tower',
    'Star', 'Moon', 'Sun', 'Aeon',
  ],
  p5r: [
    'Fool', 'Magician', 'Priestess', 'Empress', 'Emperor', 'Hierophant',
    'Lovers', 'Chariot', 'Strength', 'Hermit', 'Fortune', 'Wheel',
    'Justice', 'Hanged Man', 'Death', 'Temperance', 'Devil', 'Tower',
    'Star', 'Moon', 'Sun', 'Judgement', 'World', 'Councillor',
  ],
}

/**
 * Difficulty levels by game.
 */
export const DIFFICULTIES = {
  p3r: ['Peaceful', 'Easy', 'Normal', 'Hard', 'Merciless'],
  p5r: ['Weak', 'Easy', 'Normal', 'Hard', 'Merciless'],
}

/**
 * Validation: check that a PlayerState has reasonable values.
 * Returns an error message if invalid, null if valid.
 */
export const validatePlayerState = (state: PlayerState): string | null => {
  if (!['p3r', 'p3r-aigis', 'p5r'].includes(state.game)) {
    return `Invalid game: ${state.game}`
  }
  if (state.level < 1 || state.level > 99) {
    return `Level out of range: ${state.level}`
  }
  if (state.date.month < 1 || state.date.month > 12) {
    return `Invalid month: ${state.date.month}`
  }
  if (state.date.day < 1 || state.date.day > 31) {
    return `Invalid day: ${state.date.day}`
  }
  if (state.ownedPersonas.length > 12) {
    return `Too many personas in stock: ${state.ownedPersonas.length}`
  }
  if (state.ownedPersonas.some((p) => p.level < 1 || p.level > 99)) {
    return 'Some persona has invalid level'
  }
  const linkNames = LINK_NAMES[state.game] || []
  if (state.linkRanks) {
    for (const [name, rank] of Object.entries(state.linkRanks)) {
      if (!linkNames.includes(name)) {
        return `Unknown link/confidant: ${name}`
      }
      if (rank < 0 || rank > 10) {
        return `Link rank out of range: ${name} = ${rank}`
      }
    }
  }
  if (state.money !== undefined && (state.money < 0 || state.money > 9999999)) {
    return `Money out of range: ${state.money}`
  }
  if (state.ngPlus !== undefined && state.ngPlus < 0) {
    return `Invalid NG+ cycle: ${state.ngPlus}`
  }
  return null
}
