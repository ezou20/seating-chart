import type { Guest } from './types'

// Event tags sit alongside a guest's group tag and shouldn't be used for grouping.
export const EVENT_TAGS = new Set(['Rehearsal Dinner'])
export const NO_TAG = 'No tag'
export const groupOf = (g: Guest) => g.tags.find((t) => !EVENT_TAGS.has(t)) ?? NO_TAG

/** Sidebar order: group A→Z ("No tag" last), then last name, first name. */
export function compareGuests(a: Guest, b: Guest) {
  const ga = groupOf(a), gb = groupOf(b)
  if (ga !== gb) return ga === NO_TAG ? 1 : gb === NO_TAG ? -1 : ga.localeCompare(gb)
  return a.lastName.localeCompare(b.lastName) || a.firstName.localeCompare(b.firstName)
}
