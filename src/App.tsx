import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  DndContext, DragOverlay, PointerSensor, pointerWithin, useSensor, useSensors,
  type CollisionDetection, type DragEndEvent, type DragStartEvent,
} from '@dnd-kit/core'
import GuestSidebar from './GuestSidebar'
import FloorPlan from './FloorPlan'
import Toolbar, { type SaveState } from './Toolbar'
import PrintView from './PrintView'
import DraftsPanel from './DraftsPanel'
import { loadDrafts, saveDrafts, planKey, type Draft } from './drafts'
import { parseGuestFile } from './importGuests'
import { compareGuests } from './grouping'
import { loadSaved, save, clearSaved } from './storage'
import { seatIndexOf, seatKey, seatPos, tableExtent, VIEW_H, VIEW_W } from './geometry'
import { FURNITURE, FURNITURE_BY_ID, type FurnitureId } from './furniture'
import type { Guest, Plan, Table } from './types'

const DEFAULT_FILE = 'guest-list.csv'
const EMPTY_PLAN: Plan = { tables: [], assignments: {} }

// Seats are small at low zoom, so a drop within a few px of one still counts.
const SNAP_PX = 16
const isSeat = (id: unknown) => String(id).startsWith('seat:')
const isPanelSeat = (id: unknown) => String(id).startsWith('zseat:')

const nearestSeat = (args: Parameters<CollisionDetection>[0], match: (id: unknown) => boolean) => {
  const p = args.pointerCoordinates
  if (!p) return undefined
  let best: (typeof args.droppableContainers)[number] | undefined
  let bestD = SNAP_PX
  for (const c of args.droppableContainers) {
    if (!match(c.id)) continue
    const r = args.droppableRects.get(c.id)
    if (!r) continue
    const d = Math.hypot(p.x - (r.left + r.width / 2), p.y - (r.top + r.height / 2))
    if (d < bestD) { bestD = d; best = c }
  }
  return best
}

const seatCollision: CollisionDetection = (args) => {
  const hits = pointerWithin(args)
  // The table-detail panel floats over the plan, so it wins whenever the pointer is on it.
  const panelSeat = hits.filter((h) => isPanelSeat(h.id))
  if (panelSeat.length) return panelSeat
  const panel = hits.filter((h) => h.id === 'panel')
  if (panel.length) {
    const near = nearestSeat(args, isPanelSeat)
    return near ? [{ id: near.id }] : panel
  }
  // Exact seat hit, else the nearest seat within a few px, else a whole table / the sidebar.
  const seatHits = hits.filter((h) => isSeat(h.id))
  if (seatHits.length) return seatHits
  const near = nearestSeat(args, isSeat)
  return near ? [{ id: near.id }] : hits
}

export default function App() {
  const [saved] = useState(loadSaved)
  const [guests, setGuests] = useState<Guest[]>(saved?.guests ?? [])
  const [plan, setPlan] = useState<Plan>(saved?.plan ?? EMPTY_PLAN)
  const [error, setError] = useState<string | null>(null)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [dragging, setDragging] = useState<Guest | null>(null)
  const [dragCount, setDragCount] = useState(1)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [notice, setNotice] = useState<string | null>(null)
  const [activeGuestId, setActiveGuestId] = useState<string | null>(null)

  // ---- drafts: named snapshots of the plan you can restore later ----
  const [drafts, setDrafts] = useState<Draft[]>(loadDrafts)
  const [draftsOpen, setDraftsOpen] = useState(false)
  const draftsRef = useRef(drafts)
  draftsRef.current = drafts

  const addDraft = useCallback((name: string, auto: boolean) => {
    const p = latest.current.plan
    const at = Date.now()
    const label = name || `${auto ? 'Auto' : 'Draft'} ${new Date(at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}`
    const r = saveDrafts([...draftsRef.current, { id: `d${at}-${Math.random().toString(36).slice(2, 6)}`, name: label, at, auto, plan: p }])
    draftsRef.current = r.drafts
    setDrafts(r.drafts)
    if (!r.ok) setNotice("⚠ Couldn't save the draft — browser storage is full")
    return r.ok
  }, [])

  // Every 5 minutes, snapshot the plan if it changed since the newest draft.
  useEffect(() => {
    const t = setInterval(() => {
      const p = latest.current.plan
      if (!p.tables.length && !Object.keys(p.assignments).length) return
      const newest = draftsRef.current[0]
      if (!newest || planKey(newest.plan) !== planKey(p)) addDraft('', true)
    }, 5 * 60 * 1000)
    return () => clearInterval(t)
  }, [addDraft])

  const restoreDraft = (d: Draft) => {
    if (!confirm(`Restore “${d.name}”? Your current plan will be saved as a draft first.`)) return
    addDraft('Before restoring “' + d.name + '”', true)
    const have = new Set(latest.current.guests.map((g) => g.id))
    const entries = Object.entries(d.plan.assignments)
    const kept = entries.filter(([id]) => have.has(id))
    setPlan({ tables: d.plan.tables, assignments: Object.fromEntries(kept) })
    setSelectedIds(new Set())
    setActiveGuestId(null)
    setDraftsOpen(false)
    setNotice(
      kept.length < entries.length
        ? `Restored “${d.name}” — ${entries.length - kept.length} guest(s) from it aren't on the current guest list, so they were left unseated.`
        : `Restored “${d.name}”`,
    )
  }

  const deleteDraft = (d: Draft) => {
    if (!confirm(`Delete “${d.name}”?`)) return
    const r = saveDrafts(draftsRef.current.filter((x) => x.id !== d.id))
    draftsRef.current = r.drafts
    setDrafts(r.drafts)
  }

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }))

  const load = useCallback(async (file: Blob, name: string) => {
    try {
      const parsed = await parseGuestFile(file, name)
      if (parsed.length === 0) throw new Error('No guests found — check the first/last name columns.')
      const ids = new Set(parsed.map((g) => g.id))
      setGuests(parsed)
      // Keep seating for guests that still exist after a re-import.
      setPlan((p) => ({
        ...p,
        assignments: Object.fromEntries(Object.entries(p.assignments).filter(([id]) => ids.has(id))),
      }))
      setError(null)
    } catch (e) {
      setError(`Couldn't read ${name}: ${e instanceof Error ? e.message : String(e)}`)
    }
  }, [])

  // First visit only: load the bundled list. After that, autosaved guests win.
  useEffect(() => {
    if (saved) return
    // The guest list is private, so it isn't deployed: a missing file just means "import one".
    fetch(`${import.meta.env.BASE_URL}${DEFAULT_FILE}`)
      .then((r) => (r.ok && !r.headers.get('content-type')?.includes('text/html') ? r.blob() : null))
      .then((b) => b && load(b, DEFAULT_FILE))
      .catch(() => {})
  }, [load, saved])

  // Autosave: write shortly after every change (debounced so dragging a table doesn't hammer
  // storage), and flush immediately if the tab is hidden or closed. Skip until guests exist so a
  // failed load can't overwrite a good save.
  const latest = useRef({ guests, plan })
  latest.current = { guests, plan }
  const dirty = useRef(false)
  const [saveState, setSaveState] = useState<SaveState>({ status: 'saved', at: saved ? Date.now() : undefined })

  const flush = useCallback(() => {
    if (!dirty.current || !latest.current.guests.length) return
    const ok = save(latest.current)
    dirty.current = !ok
    setSaveState(ok ? { status: 'saved', at: Date.now() } : { status: 'error' })
  }, [])

  useEffect(() => {
    if (!guests.length) return
    dirty.current = true
    setSaveState((s) => (s.status === 'saving' ? s : { status: 'saving' }))
    const t = setTimeout(flush, 400)
    return () => clearTimeout(t)
  }, [guests, plan, flush])

  useEffect(() => {
    const onHide = () => document.visibilityState === 'hidden' && flush()
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', flush)
    window.addEventListener('beforeunload', flush)
    // Ask the browser not to evict our data under storage pressure.
    navigator.storage?.persist?.()
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('pagehide', flush)
      window.removeEventListener('beforeunload', flush)
    }
  }, [flush])

  const guestById = useMemo(() => new Map(guests.map((g) => [g.id, g])), [guests])
  const seatMap = useMemo(() => {
    const m: Record<string, Guest> = {}
    for (const [gid, k] of Object.entries(plan.assignments)) {
      const g = guestById.get(gid)
      if (g) m[k] = g
    }
    return m
  }, [plan.assignments, guestById])

  const tableName = useMemo(() => new Map(plan.tables.map((t) => [t.id, t.name])), [plan.tables])
  const seatedAt = useMemo(() => {
    const m: Record<string, string> = {}
    for (const [gid, k] of Object.entries(plan.assignments)) {
      m[gid] = `${tableName.get(k.slice(0, k.lastIndexOf(':'))) ?? '?'}, seat ${seatIndexOf(k) + 1}`
    }
    return m
  }, [plan.assignments, tableName])

  // The toolbar edits a table only when exactly one is selected.
  const selected = selectedIds.size === 1 ? plan.tables.find((t) => selectedIds.has(t.id)) ?? null : null

  // ---- table actions ----
  const used = useMemo(() => {
    const u = Object.fromEntries(FURNITURE.map((f) => [f.id, 0])) as Record<FurnitureId, number>
    for (const t of plan.tables) u[t.type]++
    return u
  }, [plan.tables])

  const totalSeats = useMemo(() => plan.tables.reduce((n, t) => n + t.seats, 0), [plan.tables])
  const seatedCount = Object.keys(seatMap).length
  const accepted = useMemo(() => guests.filter((g) => g.rsvp === 'accepted'), [guests])
  const acceptedUnseated = accepted.filter((g) => !plan.assignments[g.id]).length

  const centerRef = useRef<(() => { x: number; y: number }) | null>(null)

  const addTable = (type: FurnitureId) => {
    const f = FURNITURE_BY_ID[type]
    if (used[type] >= f.available) return
    const name =
      f.seats > 0 && type !== 'sweetheart'
        ? `Table ${plan.tables.reduce((m, x) => Math.max(m, Number(/^Table (\d+)$/.exec(x.name)?.[1] ?? 0)), 0) + 1}`
        : used[type] ? `${f.label} ${used[type] + 1}` : f.label
    // Drop it in the middle of what's on screen, nudging along a diagonal so new tables don't stack.
    const c = centerRef.current?.() ?? { x: 1250, y: 700 }
    const r = tableExtent({ type })
    const at = { x: c.x, y: c.y }
    while (plan.tables.some((o) => Math.hypot(o.x - at.x, o.y - at.y) < 40)) { at.x += 50; at.y += 50 }
    at.x = Math.min(VIEW_W - r, Math.max(r, at.x))
    at.y = Math.min(VIEW_H - r, Math.max(r, at.y))
    const t: Table = {
      id: crypto.randomUUID().slice(0, 8),
      name,
      type,
      x: at.x,
      y: at.y,
      seats: f.seats,
      rotation: 0,
    }
    setPlan((p) => ({ ...p, tables: [...p.tables, t] }))
    setSelectedIds(new Set([t.id]))
  }

  const moveTables = useCallback((moves: { id: string; x: number; y: number }[]) => {
    const to = new Map(moves.map((m) => [m.id, m]))
    setPlan((p) => ({
      ...p,
      tables: p.tables.map((t) => {
        const m = to.get(t.id)
        return m ? { ...t, x: m.x, y: m.y } : t
      }),
    }))
  }, [])

  const changeTable = (id: string, patch: Partial<Table>) => {
    setPlan((p) => {
      const cur = p.tables.find((t) => t.id === id)
      if (!cur) return p
      const next = { ...patch }
      if (next.rotation !== undefined) next.rotation = ((next.rotation % 360) + 360) % 360
      let assignments = p.assignments
      if (next.seats !== undefined) {
        const cap = FURNITURE_BY_ID[cur.type].seats
        const seats = Math.min(cap, Math.max(1, next.seats))
        next.seats = seats
        // Guests in removed seats go back to the unseated list.
        assignments = Object.fromEntries(
          Object.entries(p.assignments).filter(([, k]) => !(k.startsWith(`${id}:`) && seatIndexOf(k) >= seats)),
        )
      }
      return { tables: p.tables.map((t) => (t.id === id ? { ...t, ...next } : t)), assignments }
    })
  }

  /** Swap a table's furniture type (e.g. round ↔ rectangle), keeping its name, spot and guests. */
  const switchType = (id: string, type: FurnitureId) => {
    const cur = plan.tables.find((t) => t.id === id)
    const to = FURNITURE_BY_ID[type]
    if (!cur || cur.type === type || to.seats === 0 || used[type] >= to.available) return
    // Keep the seat count where it fits; otherwise shrink to the new table's capacity.
    const seats = Math.min(cur.seats, to.seats)
    const dropped = Object.entries(plan.assignments)
      .filter(([, k]) => k.startsWith(`${id}:`) && seatIndexOf(k) >= seats)
      .map(([gid]) => guestById.get(gid))
      .filter((g): g is Guest => !!g)
    setPlan((p) => ({
      tables: p.tables.map((t) => (t.id === id ? { ...t, type, seats } : t)),
      assignments: Object.fromEntries(
        Object.entries(p.assignments).filter(([, k]) => !(k.startsWith(`${id}:`) && seatIndexOf(k) >= seats)),
      ),
    }))
    setNotice(
      `${cur.name}: ${FURNITURE_BY_ID[cur.type].label} → ${to.label} (${seats} seats)` +
        (dropped.length ? ` — unseated ${dropped.map((g) => `${g.firstName} ${g.lastName}`).join(', ')}` : ''),
    )
  }

  const deleteSelected = useCallback(() => {
    setPlan((p) => ({
      tables: p.tables.filter((t) => !selectedIds.has(t.id)),
      assignments: Object.fromEntries(
        Object.entries(p.assignments).filter(([, k]) => !selectedIds.has(k.slice(0, k.lastIndexOf(':')))),
      ),
    }))
    setSelectedIds(new Set())
  }, [selectedIds])

  const unseatAll = () => {
    if (Object.keys(plan.assignments).length && confirm('Remove every guest from their seat? (A draft is saved first, so you can undo this from Drafts.)')) {
      addDraft('Before unseating everyone', true)
      setPlan((p) => ({ ...p, assignments: {} }))
    }
  }

  // Stop tracking the selected guest once they leave their seat.
  useEffect(() => {
    if (activeGuestId && !plan.assignments[activeGuestId]) setActiveGuestId(null)
  }, [activeGuestId, plan.assignments])

  /** Move the selected guest to the nearest seat at their table in direction (dx, dy), swapping if taken. */
  const nudgeGuest = useCallback((gid: string, dx: number, dy: number) => {
    setPlan((p) => {
      const key = p.assignments[gid]
      if (!key) return p
      const tid = key.slice(0, key.lastIndexOf(':'))
      const idx = seatIndexOf(key)
      const table = p.tables.find((t) => t.id === tid)
      if (!table) return p
      const here = seatPos(table, idx)
      let best = -1
      let bestD = Infinity
      for (let i = 0; i < table.seats; i++) {
        if (i === idx) continue
        const q = seatPos(table, i)
        const vx = q.x - here.x, vy = q.y - here.y
        const d = Math.hypot(vx, vy)
        // Only seats within 60° of the pressed direction count; the closest of those wins.
        if (d > 0 && (vx * dx + vy * dy) / d >= 0.5 && d < bestD) { bestD = d; best = i }
      }
      if (best < 0) return p
      const target = seatKey(tid, best)
      const a = { ...p.assignments }
      const occupant = Object.keys(a).find((g) => a[g] === target)
      a[gid] = target
      if (occupant) a[occupant] = key
      return { ...p, assignments: a }
    })
  }, [])

  // Delete/Backspace removes the selected tables (unless typing in a field).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA') return
      if (e.key === 'Escape') { setPicked(new Set()); setSelectedIds(new Set()); setActiveGuestId(null) }
      const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
      if (dir && activeGuestId) {
        e.preventDefault() // don't scroll the plan while moving someone
        nudgeGuest(activeGuestId, dir[0], dir[1])
        return
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedIds.size) deleteSelected()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selectedIds, deleteSelected, activeGuestId, nudgeGuest])

  // ---- seating ----
  useEffect(() => {
    if (!notice) return
    const t = setTimeout(() => setNotice(null), 4500)
    return () => clearTimeout(t)
  }, [notice])

  /** Guests dragged together: the whole selection if the grabbed guest is part of it. */
  const moversFor = (activeId: string, gid: string) =>
    activeId.startsWith('guest:') && picked.has(gid) && picked.size > 1
      ? guests.filter((g) => picked.has(g.id)).sort(compareGuests).map((g) => g.id)
      : [gid]

  const onDragStart = (e: DragStartEvent) => {
    const gid: string | undefined = e.active.data.current?.guestId
    setDragging((gid && guestById.get(gid)) || null)
    setDragCount(gid ? moversFor(e.active.id.toString(), gid).length : 1)
  }

  /** Seat `movers` in the table's empty seats, in order, starting at `start` and wrapping. */
  const fillTable = (tableId: string, start: number, movers: string[]) => {
    const table = plan.tables.find((t) => t.id === tableId)
    if (!table) return
    const a = { ...plan.assignments }
    for (const id of movers) delete a[id] // free their old seats first
    const taken = new Set(Object.values(a))
    const placed: string[] = []
    for (let step = 0; step < table.seats && placed.length < movers.length; step++) {
      const k = seatKey(tableId, (start + step) % table.seats)
      if (!taken.has(k)) { a[movers[placed.length]] = k; placed.push(movers[placed.length]) }
    }
    // Anyone who didn't fit keeps their old seat if it's still free, so nobody is silently unseated.
    const left = movers.filter((id) => !placed.includes(id))
    for (const id of left) {
      const prev = plan.assignments[id]
      if (prev && !Object.values(a).includes(prev)) a[id] = prev
    }
    setPlan({ ...plan, assignments: a })
    setPicked(new Set(left)) // leftovers stay selected so you can drag them to the next table
    setNotice(
      left.length
        ? `${table.name} is full — seated ${placed.length}, ${left.length} still selected.`
        : movers.length > 1 ? `Seated ${placed.length} at ${table.name}.` : null,
    )
  }

  const onDragEnd = (e: DragEndEvent) => {
    setDragging(null)
    setDragCount(1)
    const gid: string | undefined = e.active.data.current?.guestId
    // The detail panel's seats ("zseat…") behave exactly like the plan's.
    const over = e.over?.id.toString().replace(/^zseat:/, 'seat:')
    if (!gid || over === 'panel') return
    const activeId = e.active.id.toString().replace(/^zseat-guest:/, 'seat-guest:')
    // A seated guest dropped anywhere except a seat/table goes back to the list.
    const fromSeat = activeId.startsWith('seat-guest:')
    if (!over && !fromSeat) return

    const movers = moversFor(activeId, gid)
    const toTable = over?.startsWith('table:')
    const toSeat = over?.startsWith('seat:')

    if (toTable || (toSeat && movers.length > 1)) {
      const key = toSeat ? over!.slice(5) : null
      const tid = key ? key.slice(0, key.lastIndexOf(':')) : over!.slice(6)
      fillTable(tid, key ? seatIndexOf(key) : 0, movers)
      return
    }

    setPlan((p) => {
      const a = { ...p.assignments }
      if (over === 'sidebar' || (fromSeat && !toSeat)) {
        delete a[gid]
      } else if (toSeat) {
        const key = over!.slice(5)
        const prev = a[gid]
        if (prev === key) return p
        delete a[gid] // vacate the mover's old seat first; it may be the gap the shift stops at
        if (Object.values(a).includes(key)) {
          const occ: Record<string, string> = {}
          for (const [g, k] of Object.entries(a)) occ[k] = g
          const tid = key.slice(0, key.lastIndexOf(':'))
          const i = seatIndexOf(key)
          const n = p.tables.find((t) => t.id === tid)?.seats ?? 0
          // Next empty seat after the drop point, wrapping around the table.
          let gap = -1
          for (let step = 1; step < n; step++) {
            const k = (i + step) % n
            if (!occ[seatKey(tid, k)]) { gap = k; break }
          }
          if (gap >= 0) {
            // Everyone from the drop seat up to the gap moves one seat along.
            for (let step = (gap - i + n) % n; step > 0; step--) {
              const from = (i + step - 1) % n
              a[occ[seatKey(tid, from)]] = seatKey(tid, (from + 1) % n)
            }
          } else {
            // Table is full: swap with the mover's old seat, or send the occupant back to the list.
            const displaced = occ[key]
            if (prev) a[displaced] = prev
            else delete a[displaced]
          }
        }
        a[gid] = key
      }
      return { ...p, assignments: a }
    })
  }

  const unseat = useCallback((gid: string) => {
    setPlan((p) => {
      const { [gid]: _, ...rest } = p.assignments
      return { ...p, assignments: rest }
    })
  }, [])

  // The browser's print dialog offers "Save as PDF"; PrintView is the only thing shown when printing.
  const exportPdf = () => {
    const title = document.title
    document.title = 'Seating chart'
    window.print()
    document.title = title
  }

  const resetAll = () => {
    if (!confirm('Delete all tables and seating, and reload the bundled guest list?')) return
    dirty.current = false // don't let the unload flush write the old data back
    clearSaved()
    location.reload()
  }

  return (
    <DndContext sensors={sensors} collisionDetection={seatCollision} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setDragging(null)}>
      <div className="app">
        <GuestSidebar
          guests={guests}
          seatedAt={seatedAt}
          onImport={(f) => load(f, f.name)}
          onReset={resetAll}
          error={error}
          selected={picked}
          onSelect={setPicked}
        />
        <main className="canvas">
          <Toolbar
            selected={selected}
            selectedCount={selectedIds.size}
            activeName={activeGuestId ? (() => { const g = guestById.get(activeGuestId); return g ? `${g.firstName} ${g.lastName}` : undefined })() : undefined}
            used={used}
            totalSeats={totalSeats}
            seatedCount={seatedCount}
            acceptedCount={accepted.length}
            acceptedUnseated={acceptedUnseated}
            onAdd={addTable}
            onChange={changeTable}
            onSwitchType={switchType}
            onDelete={deleteSelected}
            onClearSeating={unseatAll}
            onOpenDrafts={() => setDraftsOpen(true)}
            onExportPdf={exportPdf}
            saveState={saveState}
          />
          <FloorPlan
            tables={plan.tables}
            seatMap={seatMap}
            selectedIds={selectedIds}
            onSelect={setSelectedIds}
            onMove={moveTables}
            onUnseat={unseat}
            activeGuestId={activeGuestId}
            onActiveGuest={setActiveGuestId}
            centerRef={centerRef}
            onRename={(id) => {
              setSelectedIds(new Set([id]))
              // Wait a tick so the toolbar has rendered the name box for this table.
              setTimeout(() => {
                const el = document.getElementById('table-name-input') as HTMLInputElement | null
                el?.focus()
                el?.select()
              }, 0)
            }}
          />
        </main>
      </div>
      {draftsOpen && (
        <DraftsPanel
          drafts={drafts}
          onSave={(n) => addDraft(n, false) && setNotice('Draft saved')}
          onRestore={restoreDraft}
          onDelete={deleteDraft}
          onClose={() => setDraftsOpen(false)}
        />
      )}
      {notice && <div className="toast" role="status">{notice}</div>}
      <PrintView
        plan={plan}
        seatMap={seatMap}
        unseated={accepted.filter((g) => !plan.assignments[g.id])}
      />
      <DragOverlay dropAnimation={null}>
        {dragging && (
          <div className="drag-chip">
            {dragging.firstName} {dragging.lastName}
            {dragCount > 1 && <span className="drag-count">+{dragCount - 1}</span>}
          </div>
        )}
      </DragOverlay>
    </DndContext>
  )
}
