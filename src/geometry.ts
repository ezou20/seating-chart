import { FURNITURE_BY_ID } from './furniture'
import type { Table } from './types'

/**
 * Floor plan units are inches. The plan image was scraped from the venue PDF and
 * scaled from the drawn 60"/72" tables (~0.63 px per inch) — tweak if it looks off.
 */
const IMG_PX_PER_INCH = 0.63
export const IMG_W = 1150
export const IMG_H = 1640
export const VIEW_W = Math.round(IMG_W / IMG_PX_PER_INCH)
export const VIEW_H = Math.round(IMG_H / IMG_PX_PER_INCH)

export const SEAT_R = 11
/** Distance from table edge to chair centre. */
const CHAIR_OFFSET = 15

export const seatKey = (tableId: string, index: number) => `${tableId}:${index}`
export const seatIndexOf = (key: string) => Number(key.slice(key.lastIndexOf(':') + 1))

/** Seat centre relative to the table centre, with the table's rotation applied. */
export function seatPos(t: Pick<Table, 'type' | 'seats' | 'rotation'>, i: number) {
  const f = FURNITURE_BY_ID[t.type]
  let x: number, y: number
  if (f.shape === 'round') {
    const r = f.w / 2 + CHAIR_OFFSET
    // Sweetheart seats sit side by side facing the room (bottom); others ring the table.
    const a = f.frontSeats
      ? Math.PI / 2 + ((i - (t.seats - 1) / 2) * 48 * Math.PI) / 180
      : -Math.PI / 2 + (2 * Math.PI * i) / t.seats
    x = Math.cos(a) * r
    y = Math.sin(a) * r
  } else {
    const top = Math.ceil(t.seats / 2)
    const bottom = t.seats - top
    const off = f.h / 2 + CHAIR_OFFSET
    if (i < top) {
      x = -f.w / 2 + ((i + 0.5) * f.w) / top
      y = -off
    } else {
      x = -f.w / 2 + ((i - top + 0.5) * f.w) / bottom
      y = off
    }
  }
  const th = (t.rotation * Math.PI) / 180
  return { x: x * Math.cos(th) - y * Math.sin(th), y: x * Math.sin(th) + y * Math.cos(th) }
}

/** Conservative half-size used to keep a table on the canvas. */
export function tableExtent(t: Pick<Table, 'type'>) {
  const { w, h } = FURNITURE_BY_ID[t.type].footprint
  return Math.max(w, h) / 2
}
