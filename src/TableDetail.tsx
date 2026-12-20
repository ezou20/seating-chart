import { useState } from 'react'
import { useDroppable } from '@dnd-kit/core'
import Seat from './Seat'
import { FURNITURE_BY_ID } from './furniture'
import { SEAT_R, seatKey, seatPos } from './geometry'
import { hasAllergy } from './importGuests'
import type { Guest, Table } from './types'

interface Props {
  table: Table
  seatMap: Record<string, Guest>
  onUnseat: (guestId: string) => void
  activeGuestId: string | null
  onActiveGuest: (id: string | null) => void
  onClose: () => void
}

/** Zoomed-in view of one table. Its seats take part in drag-and-drop like the floor plan's. */
export default function TableDetail({ table, seatMap, onUnseat, activeGuestId, onActiveGuest, onClose }: Props) {
  // Dropping on the panel background does nothing, and keeps the plan underneath from catching the drop.
  const { setNodeRef } = useDroppable({ id: 'panel' })
  const [collapsed, setCollapsed] = useState(false)
  const f = FURNITURE_BY_ID[table.type]

  const seats = Array.from({ length: table.seats }, (_, i) => {
    const k = seatKey(table.id, i)
    return { i, k, ...seatPos(table, i), guest: seatMap[k] }
  })
  const filled = seats.filter((s) => s.guest).length

  // Fit the view to the table plus its seats and their number badges.
  const R = Math.max(f.w, f.h) / 2
  let x0 = -R, x1 = R, y0 = -R, y1 = R
  for (const s of seats) {
    x0 = Math.min(x0, s.x - SEAT_R - 10); x1 = Math.max(x1, s.x + SEAT_R + 10)
    y0 = Math.min(y0, s.y - SEAT_R - 10); y1 = Math.max(y1, s.y + SEAT_R + 10)
  }
  const m = 4

  return (
    <div className="table-detail" ref={setNodeRef}>
      <div className="td-head">
        <b>{table.name}</b>
        <span>{filled}/{table.seats} seated</span>
        <button onClick={() => setCollapsed((c) => !c)} aria-label={collapsed ? 'Expand' : 'Collapse'}>{collapsed ? '▾' : '▴'}</button>
        <button onClick={onClose} aria-label="Close">✕</button>
      </div>
      {!collapsed && (
        <>
          <svg className="td-svg" viewBox={`${x0 - m} ${y0 - m} ${x1 - x0 + 2 * m} ${y1 - y0 + 2 * m}`}>
            <g transform={`rotate(${table.rotation})`}>
              {f.shape === 'round' ? (
                <circle className="td-table" r={f.w / 2} />
              ) : (
                <rect className="td-table" x={-f.w / 2} y={-f.h / 2} width={f.w} height={f.h} rx={4} />
              )}
            </g>
            {seats.map((s) => {
              const len = Math.hypot(s.x, s.y) || 1
              const bx = s.x + (s.x / len) * (SEAT_R + 6)
              const by = s.y + (s.y / len) * (SEAT_R + 6)
              return (
                <g key={s.k}>
                  <Seat k={s.k} x={s.x} y={s.y} guest={s.guest} onUnseat={onUnseat} idPrefix="z" active={!!s.guest && s.guest.id === activeGuestId} onSelectGuest={onActiveGuest} />
                  <text className="td-num" x={bx} y={by} dy="0.35em">{s.i + 1}</text>
                </g>
              )
            })}
          </svg>
          <ol className="td-list">
            {seats.map((s) => (
              <li key={s.k} className={s.guest ? '' : 'empty-seat'}>
                {s.guest ? (
                  <>
                    {s.guest.firstName} {s.guest.lastName}
                    {hasAllergy(s.guest) && <span className="allergy" title={s.guest.allergies}> ⚠</span>}
                  </>
                ) : (
                  'empty'
                )}
              </li>
            ))}
          </ol>
          <p className="td-hint">Drag guests between seats — dropping on a taken seat shifts people along. Click a guest, then use the arrow keys to move them. Double-click to unseat.</p>
        </>
      )}
    </div>
  )
}
