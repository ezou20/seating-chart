import type { FurnitureId } from './furniture'

export type Rsvp = 'accepted' | 'declined' | 'pending'

export interface Guest {
  id: string
  firstName: string
  lastName: string
  party: string
  tags: string[]
  rsvp: Rsvp
  meal: string
  allergies: string
  needsAccommodations: string
}

export interface Table {
  id: string
  name: string
  type: FurnitureId
  /** Centre, in floor-plan inches. */
  x: number
  y: number
  seats: number
  /** Degrees clockwise. */
  rotation: number
}

export interface Plan {
  tables: Table[]
  /** guestId -> seat key (`${tableId}:${seatIndex}`) */
  assignments: Record<string, string>
}
