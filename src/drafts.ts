import type { Plan } from './types'

/**
 * A draft is a snapshot of the floor plan (tables + seat assignments). Guests aren't stored:
 * they come from the imported list, so restoring just drops seats for anyone no longer on it.
 */
export interface Draft {
  id: string
  name: string
  at: number
  /** Made by the app (periodically, or before something destructive) rather than by the user. */
  auto: boolean
  plan: Plan
}

const KEY = 'seating-chart-drafts-v1'
const MAX_AUTO = 30

export function loadDrafts(): Draft[] {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(d) ? d.filter((x) => x?.plan?.tables && x.plan.assignments) : []
  } catch {
    return []
  }
}

/** Newest first. Trims old automatic drafts, and more of them if the browser's storage is full. */
export function saveDrafts(drafts: Draft[]): { drafts: Draft[]; ok: boolean } {
  let list = [...drafts].sort((a, b) => b.at - a.at)
  let autos = 0
  list = list.filter((d) => !d.auto || ++autos <= MAX_AUTO)
  for (;;) {
    try {
      localStorage.setItem(KEY, JSON.stringify(list))
      return { drafts: list, ok: true }
    } catch {
      const oldestAuto = [...list].reverse().find((d) => d.auto)
      if (!oldestAuto) return { drafts: list, ok: false }
      list = list.filter((d) => d !== oldestAuto)
    }
  }
}

export const planKey = (p: Plan) => JSON.stringify(p)
