/**
 * Venue furniture inventory (see "04 FURNITURE INVENTORY GUIDE").
 * All dimensions are inches. `w`/`h` are the table top; `footprint` is the
 * venue's "floor length" including chairs/linen, drawn as a dashed clearance outline.
 */
export type FurnitureId = 'round72' | 'round60' | 'rect8' | 'rect6' | 'cake' | 'cocktail' | 'sweetheart'

export interface FurnitureType {
  id: FurnitureId
  label: string
  shape: 'round' | 'rect'
  w: number
  h: number
  /** Chairs it seats (0 = no seating, e.g. cake / standing cocktail). */
  seats: number
  available: number
  footprint: { w: number; h: number }
  /** Seat only the front half (sweetheart table faces the room). */
  frontSeats?: boolean
}

export const FURNITURE: FurnitureType[] = [
  { id: 'round72', label: 'Round 72"', shape: 'round', w: 72, h: 72, seats: 10, available: 30, footprint: { w: 132, h: 132 } },
  { id: 'round60', label: 'Round 60"', shape: 'round', w: 60, h: 60, seats: 8, available: 20, footprint: { w: 120, h: 120 } },
  { id: 'rect8', label: "Rectangle 8'", shape: 'rect', w: 96, h: 30, seats: 8, available: 12, footprint: { w: 156, h: 90 } },
  { id: 'rect6', label: "Rectangle 6'", shape: 'rect', w: 72, h: 30, seats: 6, available: 6, footprint: { w: 132, h: 90 } },
  { id: 'cake', label: 'Cake 48"', shape: 'round', w: 48, h: 48, seats: 0, available: 2, footprint: { w: 108, h: 108 } },
  { id: 'cocktail', label: 'Cocktail 36"', shape: 'round', w: 36, h: 36, seats: 0, available: 8, footprint: { w: 120, h: 120 } },
  { id: 'sweetheart', label: 'Sweetheart', shape: 'round', w: 30, h: 30, seats: 2, available: 1, footprint: { w: 90, h: 90 }, frontSeats: true },
]

export const FURNITURE_BY_ID = Object.fromEntries(FURNITURE.map((f) => [f.id, f])) as Record<FurnitureId, FurnitureType>
