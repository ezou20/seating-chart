import { useRef } from 'react'
import { useDraggable, useDroppable } from '@dnd-kit/core'
import type { Guest } from './types'
import { SEAT_R } from './geometry'

const initials = (g: Guest) => `${g.firstName[0] ?? ''}${g.lastName[0] ?? ''}`.toUpperCase()

interface Props {
  k: string
  x: number
  y: number
  guest?: Guest
  onUnseat: (id: string) => void
  onInspect?: (key: string, el: Element) => void
  onHover?: (guest: Guest | undefined, el: Element | null) => void
  /** Distinguishes the zoomed-in panel's copy of a seat from the one on the floor plan ("z"). */
  idPrefix?: string
  r?: number
  /** The guest currently selected for arrow-key movement. */
  active?: boolean
  onSelectGuest?: (guestId: string) => void
}

/** A draggable (when occupied) and droppable seat. */
export default function Seat({ k, x, y, guest, onUnseat, onInspect, onHover, idPrefix = '', r = SEAT_R, active, onSelectGuest }: Props) {
  const drop = useDroppable({ id: `${idPrefix}seat:${k}` })
  const drag = useDraggable({ id: `${idPrefix}seat-guest:${k}`, data: { guestId: guest?.id }, disabled: !guest })
  const down = useRef<{ x: number; y: number } | null>(null)
  return (
    <g
      ref={(el) => drag.setNodeRef(el as unknown as HTMLElement)}
      {...drag.listeners}
      {...drag.attributes}
      className="seat-g"
      transform={`translate(${x} ${y})`}
      onPointerDown={(e) => {
        down.current = { x: e.clientX, y: e.clientY }
        ;(drag.listeners?.onPointerDown as ((e: React.PointerEvent) => void) | undefined)?.(e)
      }}
      // A click that wasn't the end of a drag opens the details card.
      onClick={(e) => {
        const d = down.current
        if (!guest || !d || Math.hypot(e.clientX - d.x, e.clientY - d.y) >= 5) return
        onSelectGuest?.(guest.id)
        onInspect?.(k, e.currentTarget)
      }}
      onPointerEnter={(e) => onHover?.(guest, e.currentTarget)}
      onPointerLeave={() => onHover?.(undefined, null)}
      onDoubleClick={() => guest && onUnseat(guest.id)}
      style={{ touchAction: 'none', cursor: guest ? 'grab' : 'default', opacity: drag.isDragging ? 0.35 : 1, outline: 'none' }}
    >
      <circle
        ref={(el) => drop.setNodeRef(el as unknown as HTMLElement)}
        r={r}
        className={`seat${guest ? ' taken' : ''}${drop.isOver ? ' over' : ''}${active ? ' active' : ''}`}
      />
      {guest && <text className="seat-label" dy="0.35em">{initials(guest)}</text>}
    </g>
  )
}
