import type { Guest, Plan } from './types'

const KEY = 'seating-chart-v2'
// v1 stored tables in a different coordinate system and shape; only its guest list is reusable.
const OLD_KEY = 'seating-chart-v1'

export interface Saved {
  guests: Guest[]
  plan: Plan
}

const EMPTY: Plan = { tables: [], assignments: {} }

export function loadSaved(): Saved | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const s = JSON.parse(raw) as Saved
      if (Array.isArray(s.guests) && Array.isArray(s.plan?.tables) && s.plan.assignments) return s
    }
    const old = localStorage.getItem(OLD_KEY)
    if (old) {
      const s = JSON.parse(old) as Saved
      if (Array.isArray(s.guests) && s.guests.length) return { guests: s.guests, plan: EMPTY }
    }
  } catch {
    /* fall through */
  }
  return null
}

/** Returns false if the browser refused the write (quota exceeded, storage blocked, …). */
export function save(s: Saved): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(s))
    return true
  } catch (e) {
    console.warn('Autosave failed', e)
    return false
  }
}

export function clearSaved() {
  localStorage.removeItem(KEY)
  localStorage.removeItem(OLD_KEY)
}
