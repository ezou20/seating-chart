import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { useDndContext, useDroppable } from '@dnd-kit/core'
import Seat from './Seat'
import TableDetail from './TableDetail'
import type { Guest, Table } from './types'
import { FURNITURE_BY_ID, type FurnitureType } from './furniture'
import { hasAllergy } from './importGuests'
import { IMG_H, IMG_W, VIEW_H, VIEW_W, seatKey, seatPos, tableExtent } from './geometry'

interface Props {
  tables: Table[]
  seatMap: Record<string, Guest>
  selectedIds: Set<string>
  onSelect: (ids: Set<string>) => void
  onMove: (moves: { id: string; x: number; y: number }[]) => void
  onUnseat: (guestId: string) => void
  activeGuestId: string | null
  onActiveGuest: (id: string | null) => void
  /** FloorPlan fills this with a function returning the plan point at the middle of the visible canvas. */
  centerRef: React.MutableRefObject<(() => { x: number; y: number }) | null>
  /** Called when a table is double-clicked, to start renaming it. */
  onRename: (id: string) => void
}

const MIN_ZOOM = 0.2
const MAX_ZOOM = 3
const START_ZOOM = 0.55
// Ballroom centre (inches) — where the view starts.
const START_CENTER = { x: 1250, y: 700 }

/** The table's dashed floor-space outline, doubling as a drop zone that fills the table. */
function TableDrop({ id, f }: { id: string; f: FurnitureType }) {
  const drop = useDroppable({ id: `table:${id}` })
  const ref = (el: Element | null) => drop.setNodeRef(el as unknown as HTMLElement)
  const className = `footprint${drop.isOver ? ' over' : ''}`
  return f.shape === 'rect' ? (
    <rect ref={ref} className={className} x={-f.footprint.w / 2} y={-f.footprint.h / 2} width={f.footprint.w} height={f.footprint.h} rx={10} />
  ) : (
    <circle ref={ref} className={className} r={f.footprint.w / 2} />
  )
}

/** Keep a centred popup (half-width `half`) inside the canvas instead of spilling off an edge. */
const clampX = (x: number, width: number, half: number) => Math.min(width - half, Math.max(half, x))

interface Inspect { key: string; x: number; top: number; bottom: number }

export default function FloorPlan({ tables, seatMap, selectedIds, onSelect, onMove, onUnseat, activeGuestId, onActiveGuest, centerRef, onRename }: Props) {
  const svgRef = useRef<SVGSVGElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  // A table drag moves every selected table by the same offset.
  const dragRef = useRef<{ p0: { x: number; y: number }; origins: { id: string; x: number; y: number; r: number }[] } | null>(null)
  const marqueeRef = useRef<{ cx: number; cy: number; x0: number; y0: number; additive: boolean; moved: boolean } | null>(null)
  const [marquee, setMarquee] = useState<{ x: number; y: number; w: number; h: number } | null>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const [zoom, setZoom] = useState(START_ZOOM)
  const [inspect, setInspect] = useState<Inspect | null>(null)
  const dragging = useDndContext().active !== null

  // Selecting a single table opens its zoomed-in panel; closing it hides it until another table is picked.
  const [dismissed, setDismissed] = useState<string | null>(null)
  const single = selectedIds.size === 1 ? tables.find((t) => selectedIds.has(t.id)) : undefined
  const detail = single && single.seats > 0 && single.id !== dismissed ? single : null
  useEffect(() => {
    if (dismissed && dismissed !== single?.id) setDismissed(null)
  }, [dismissed, single?.id])

  const openInspect = (key: string, el: Element) => {
    const w = wrapRef.current!.getBoundingClientRect()
    const r = el.getBoundingClientRect()
    setInspect({ key, x: clampX(r.left + r.width / 2 - w.left, w.width, 150), top: r.top - w.top, bottom: r.bottom - w.top })
  }

  // Hovering a seat shows the guest's full name straight away (the browser's own tooltip is slow).
  const [hover, setHover] = useState<{ name: string; x: number; top: number } | null>(null)
  const onHoverSeat = (guest: Guest | undefined, el: Element | null) => {
    if (!guest || !el || dragging) return setHover(null)
    const w = wrapRef.current!.getBoundingClientRect()
    const r = el.getBoundingClientRect()
    setHover({ name: `${guest.firstName} ${guest.lastName}`, x: clampX(r.left + r.width / 2 - w.left, w.width, 90), top: r.top - w.top })
  }

  // The card is positioned in screen space, so close it whenever the plan moves under it.
  useEffect(() => { setInspect(null); setHover(null) }, [zoom])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setInspect(null)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // Start centred on the ballroom rather than the top-left corner of the plan.
  useLayoutEffect(() => {
    const el = scrollRef.current!
    el.scrollLeft = START_CENTER.x * START_ZOOM - el.clientWidth / 2
    el.scrollTop = START_CENTER.y * START_ZOOM - el.clientHeight / 2
  }, [])

  const zoomRef = useRef(START_ZOOM)

  centerRef.current = () => {
    const el = scrollRef.current!
    const z = zoomRef.current
    return {
      x: Math.min(VIEW_W, Math.max(0, (el.scrollLeft + el.clientWidth / 2) / z)),
      y: Math.min(VIEW_H, Math.max(0, (el.scrollTop + el.clientHeight / 2) / z)),
    }
  }

  /** Zoom to `next`, keeping the plan point under (clientX, clientY) fixed on screen. */
  const zoomAt = useCallback((next: number, clientX?: number, clientY?: number) => {
    const el = scrollRef.current!
    const rect = el.getBoundingClientRect()
    const px = clientX === undefined ? el.clientWidth / 2 : clientX - rect.left
    const py = clientY === undefined ? el.clientHeight / 2 : clientY - rect.top
    const z = zoomRef.current
    const nz = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, next))
    if (nz === z) return
    const cx = (el.scrollLeft + px) / z
    const cy = (el.scrollTop + py) / z
    zoomRef.current = nz
    flushSync(() => setZoom(nz)) // resize the svg before fixing up the scroll offsets
    el.scrollLeft = cx * nz - px
    el.scrollTop = cy * nz - py
  }, [])

  // Pinch zoom. Trackpad pinch arrives as ctrl+wheel (Chrome/Firefox) or gesture events (Safari);
  // touchscreens send two-finger touches. Listeners are non-passive so we can stop page zoom.
  useEffect(() => {
    const el = scrollRef.current!
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return // plain two-finger scroll still pans
      e.preventDefault()
      zoomAt(zoomRef.current * Math.exp(-e.deltaY * 0.01), e.clientX, e.clientY)
    }

    let gestureBase = 1
    type GestureEvent = Event & { scale: number; clientX: number; clientY: number }
    const onGestureStart = (e: Event) => { e.preventDefault(); gestureBase = zoomRef.current }
    const onGestureChange = (e: Event) => {
      e.preventDefault()
      const g = e as GestureEvent
      zoomAt(gestureBase * g.scale, g.clientX, g.clientY)
    }

    let pinch: { dist: number; base: number } | null = null
    const dist = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY)
    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) pinch = { dist: dist(e.touches), base: zoomRef.current }
    }
    const onTouchMove = (e: TouchEvent) => {
      if (!pinch || e.touches.length !== 2) return
      e.preventDefault()
      const t = e.touches
      zoomAt((pinch.base * dist(t)) / pinch.dist, (t[0].clientX + t[1].clientX) / 2, (t[0].clientY + t[1].clientY) / 2)
    }
    const onTouchEnd = () => { pinch = null }

    el.addEventListener('wheel', onWheel, { passive: false })
    el.addEventListener('gesturestart', onGestureStart)
    el.addEventListener('gesturechange', onGestureChange)
    el.addEventListener('touchstart', onTouchStart, { passive: true })
    el.addEventListener('touchmove', onTouchMove, { passive: false })
    el.addEventListener('touchend', onTouchEnd)
    el.addEventListener('touchcancel', onTouchEnd)
    return () => {
      el.removeEventListener('wheel', onWheel)
      el.removeEventListener('gesturestart', onGestureStart)
      el.removeEventListener('gesturechange', onGestureChange)
      el.removeEventListener('touchstart', onTouchStart)
      el.removeEventListener('touchmove', onTouchMove)
      el.removeEventListener('touchend', onTouchEnd)
      el.removeEventListener('touchcancel', onTouchEnd)
    }
  }, [zoomAt])

  const fit = () => {
    const el = scrollRef.current!
    const z = Math.min(el.clientWidth / VIEW_W, el.clientHeight / VIEW_H)
    zoomRef.current = z
    setZoom(z)
    el.scrollLeft = 0
    el.scrollTop = 0
  }

  const toSvg = (e: React.PointerEvent) => {
    const svg = svgRef.current!
    const pt = svg.createSVGPoint()
    pt.x = e.clientX
    pt.y = e.clientY
    return pt.matrixTransform(svg.getScreenCTM()!.inverse())
  }

  const startMove = (e: React.PointerEvent, t: Table) => {
    e.stopPropagation()
    setInspect(null)
    onActiveGuest(null)
    if (e.shiftKey) {
      // Shift-click adds/removes a table from the selection without starting a drag.
      const next = new Set(selectedIds)
      if (next.has(t.id)) next.delete(t.id)
      else next.add(t.id)
      onSelect(next)
      return
    }
    // Grabbing a table inside the selection drags the whole selection; otherwise just this one.
    let ids = selectedIds
    if (!ids.has(t.id)) {
      ids = new Set([t.id])
      onSelect(ids)
    }
    dragRef.current = {
      p0: toSvg(e),
      origins: tables.filter((x) => ids.has(x.id)).map((x) => ({ id: x.id, x: x.x, y: x.y, r: tableExtent(x) })),
    }
    ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
  }

  const move = (e: React.PointerEvent) => {
    const d = dragRef.current
    if (!d) return
    const p = toSvg(e)
    let dx = p.x - d.p0.x
    let dy = p.y - d.p0.y
    // Clamp the shared offset so no table in the group leaves the canvas.
    for (const o of d.origins) {
      dx = Math.min(VIEW_W - o.r - o.x, Math.max(o.r - o.x, dx))
      dy = Math.min(VIEW_H - o.r - o.y, Math.max(o.r - o.y, dy))
    }
    onMove(d.origins.map((o) => ({ id: o.id, x: o.x + dx, y: o.y + dy })))
  }

  const endMove = () => { dragRef.current = null }

  // Dragging on empty floor draws a selection box (shift adds to the current selection).
  const startMarquee = (e: React.PointerEvent) => {
    setInspect(null)
    if ((e.target as Element).closest('.seat-g')) return
    onActiveGuest(null)
    const p = toSvg(e)
    marqueeRef.current = { cx: e.clientX, cy: e.clientY, x0: p.x, y0: p.y, additive: e.shiftKey, moved: false }
    ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
  }

  const moveMarquee = (e: React.PointerEvent) => {
    const m = marqueeRef.current
    if (!m) return
    if (!m.moved && Math.hypot(e.clientX - m.cx, e.clientY - m.cy) < 5) return
    m.moved = true
    const p = toSvg(e)
    setMarquee({ x: Math.min(m.x0, p.x), y: Math.min(m.y0, p.y), w: Math.abs(p.x - m.x0), h: Math.abs(p.y - m.y0) })
  }

  const endMarquee = (e: React.PointerEvent) => {
    const m = marqueeRef.current
    if (!m) return
    marqueeRef.current = null
    setMarquee(null)
    if (!m.moved) {
      if (!m.additive) onSelect(new Set()) // plain click on the floor deselects
      return
    }
    const p = toSvg(e)
    const x0 = Math.min(m.x0, p.x), x1 = Math.max(m.x0, p.x)
    const y0 = Math.min(m.y0, p.y), y1 = Math.max(m.y0, p.y)
    const next = new Set(m.additive ? selectedIds : [])
    for (const t of tables) {
      const f = FURNITURE_BY_ID[t.type]
      const r = Math.max(f.w, f.h) / 2 // table top, not the full chair footprint
      if (t.x + r >= x0 && t.x - r <= x1 && t.y + r >= y0 && t.y - r <= y1) next.add(t.id)
    }
    onSelect(next)
  }

  return (
    <div className="floor-wrap" ref={wrapRef}>
      <div className="floor-scroll" ref={scrollRef} onScroll={() => { setInspect(null); setHover(null) }}>
        <svg
          ref={svgRef}
          className="floor"
          width={VIEW_W * zoom}
          height={VIEW_H * zoom}
          viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
          onPointerDown={startMarquee}
          onPointerMove={moveMarquee}
          onPointerUp={endMarquee}
          onPointerCancel={endMarquee}
        >
          <rect width={VIEW_W} height={VIEW_H} fill="#fff" />
          <image href={`${import.meta.env.BASE_URL}floorplan.png`} width={VIEW_W} height={VIEW_H} preserveAspectRatio="none" data-px={`${IMG_W}x${IMG_H}`} pointerEvents="none" />
          {tables.map((t) => {
            const f = FURNITURE_BY_ID[t.type]
            const selected = selectedIds.has(t.id)
            const shapeProps = f.shape === 'round' ? null : { x: -f.w / 2, y: -f.h / 2, width: f.w, height: f.h, rx: 4 }
            return (
              <g key={t.id} transform={`translate(${t.x} ${t.y})`}>
                <g transform={`rotate(${t.rotation})`}>
                  {/* Venue "floor length" clearance, incl. chairs/linen. */}
                  <TableDrop id={t.id} f={f} />
                  <g
                    className={`table-body${f.seats === 0 ? ' no-seats' : ''}${selected ? ' selected' : ''}`}
                    onPointerDown={(e) => startMove(e, t)}
                    onPointerMove={move}
                    onPointerUp={endMove}
                    onPointerCancel={endMove}
                    onDoubleClick={() => onRename(t.id)}
                  >
                    <title>{`${t.name}${t.seats ? ` — ${Object.keys(seatMap).filter((k) => k.startsWith(`${t.id}:`)).length}/${t.seats} seated` : ''} (double-click to rename)`}</title>
                    {shapeProps ? <rect {...shapeProps} /> : <circle r={f.w / 2} />}
                    <text
                      className="table-name"
                      dy="0.35em"
                      transform={`rotate(${-t.rotation})`}
                      // Shrink long names so they stay inside small tables.
                      style={{ fontSize: Math.max(7, Math.min(12, (Math.min(f.w, 90) * 0.9) / (t.name.length * 0.55))) }}
                    >
                      {t.name}
                    </text>
                  </g>
                </g>
                {Array.from({ length: t.seats }, (_, i) => {
                  const k = seatKey(t.id, i)
                  const { x, y } = seatPos(t, i)
                  return <Seat key={k} k={k} x={x} y={y} guest={seatMap[k]} onUnseat={onUnseat} onInspect={openInspect} onHover={onHoverSeat} active={seatMap[k]?.id === activeGuestId} onSelectGuest={onActiveGuest} />
                })}
              </g>
            )
          })}
        {marquee && <rect className="marquee" {...marquee} />}
        </svg>
      </div>
      {hover && !inspect && !dragging && (
        <div className="seat-hover" style={{ left: hover.x, top: hover.top }}>{hover.name}</div>
      )}
      {inspect && seatMap[inspect.key] && (() => {
        const g = seatMap[inspect.key]
        const tid = inspect.key.slice(0, inspect.key.lastIndexOf(':'))
        const table = tables.find((t) => t.id === tid)
        const below = inspect.top < 150 // not enough room above: flip under the seat
        return (
          <div
            className={`seat-popover${below ? ' below' : ''}`}
            style={{ left: inspect.x, top: below ? inspect.bottom : inspect.top }}
          >
            <div className="pop-name">{g.firstName} {g.lastName}</div>
            {table && <div className="pop-meta">{table.name} · seat {Number(inspect.key.slice(inspect.key.lastIndexOf(':') + 1)) + 1}</div>}
            {g.tags.length > 0 && <div className="pop-meta">{g.tags.join(' · ')}</div>}
            {g.meal && <div className="pop-row">🍽 {g.meal.split(' (')[0]}</div>}
            {hasAllergy(g) && <div className="pop-row allergy-row">⚠ {g.allergies}</div>}
            <div className="pop-actions">
              <button onClick={() => { onUnseat(g.id); setInspect(null) }}>Unseat</button>
              <button onClick={() => setInspect(null)}>Close</button>
            </div>
          </div>
        )
      })()}
      {detail && (
        <TableDetail table={detail} seatMap={seatMap} onUnseat={onUnseat} activeGuestId={activeGuestId} onActiveGuest={onActiveGuest} onClose={() => setDismissed(detail.id)} />
      )}
      <div className="zoom-ctl">
        <button onClick={() => zoomAt(zoom * 1.25)} aria-label="Zoom in">+</button>
        <button onClick={() => zoomAt(zoom / 1.25)} aria-label="Zoom out">−</button>
        <button onClick={fit} aria-label="Fit whole plan">Fit</button>
      </div>
    </div>
  )
}
