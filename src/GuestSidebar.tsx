import { useMemo, useRef, useState } from 'react'
import { useDraggable, useDroppable } from '@dnd-kit/core'
import { hasAllergy } from './importGuests'
import { EVENT_TAGS, NO_TAG, groupOf } from './grouping'
import type { Guest, Rsvp } from './types'

type Filter = 'all' | Rsvp

interface Props {
  guests: Guest[]
  seatedAt: Record<string, string>
  onImport: (file: File) => void
  onReset: () => void
  error: string | null
  selected: Set<string>
  onSelect: (next: Set<string>) => void
}

const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'accepted', label: 'Accepted' },
  { key: 'pending', label: 'Pending' },
  { key: 'declined', label: 'Declined' },
]

function GuestItem({ g, seat, selected, onToggle }: {
  g: Guest
  seat?: string
  selected: boolean
  onToggle: (e: React.MouseEvent) => void
}) {
  const { setNodeRef, listeners, attributes, isDragging } = useDraggable({
    id: `guest:${g.id}`,
    data: { guestId: g.id },
  })
  const down = useRef<{ x: number; y: number } | null>(null)
  return (
    <li
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      onPointerDown={(e) => {
        down.current = { x: e.clientX, y: e.clientY }
        ;(listeners?.onPointerDown as ((e: React.PointerEvent) => void) | undefined)?.(e)
      }}
      // A click (not the end of a drag) toggles selection; shift-click selects a range.
      onClick={(e) => {
        const d = down.current
        if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 5) onToggle(e)
      }}
      className={`guest rsvp-${g.rsvp}${seat ? ' seated' : ''}${selected ? ' selected' : ''}`}
      style={{ opacity: isDragging ? 0.4 : 1 }}
    >
      <div className="name">
        {g.firstName} {g.lastName}
        {hasAllergy(g) && (
          <span className="allergy" title={g.allergies}>⚠</span>
        )}
      </div>
      <div className="meta">{seat ? `📍 ${seat}` : g.tags.filter((t) => EVENT_TAGS.has(t)).join(' · ') || '\u00a0'}</div>
    </li>
  )
}

export default function GuestSidebar({ guests, seatedAt, onImport, onReset, error, selected, onSelect }: Props) {
  const { setNodeRef, isOver } = useDroppable({ id: 'sidebar' })
  const [hideSeated, setHideSeated] = useState(true)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('accepted')

  const counts = useMemo(() => {
    const c = { all: guests.length, accepted: 0, pending: 0, declined: 0 }
    for (const g of guests) c[g.rsvp]++
    return c
  }, [guests])

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return guests
      .filter((g) => filter === 'all' || g.rsvp === filter)
      .filter((g) => !hideSeated || !seatedAt[g.id])
      .filter(
        (g) =>
          !q ||
          `${g.firstName} ${g.lastName} ${g.tags.join(' ')}`.toLowerCase().includes(q),
      )
      .sort((a, b) => a.lastName.localeCompare(b.lastName) || a.firstName.localeCompare(b.firstName))
  }, [guests, query, filter, hideSeated, seatedAt])

  const groups = useMemo(() => {
    const m = new Map<string, Guest[]>()
    for (const g of visible) {
      const k = groupOf(g)
      m.set(k, [...(m.get(k) ?? []), g]) // `visible` is already sorted, so each group stays by last name
    }
    return [...m.entries()].sort(([a], [b]) =>
      a === NO_TAG ? 1 : b === NO_TAG ? -1 : a.localeCompare(b),
    )
  }, [visible])

  const anchor = useRef<string | null>(null)
  const flat = useMemo(() => groups.flatMap(([, m]) => m), [groups])

  const toggle = (g: Guest, e: React.MouseEvent) => {
    const next = new Set(selected)
    if (e.shiftKey && anchor.current) {
      const a = flat.findIndex((x) => x.id === anchor.current)
      const b = flat.findIndex((x) => x.id === g.id)
      if (a >= 0 && b >= 0) {
        for (const x of flat.slice(Math.min(a, b), Math.max(a, b) + 1)) next.add(x.id)
        onSelect(next)
        return
      }
    }
    if (next.has(g.id)) next.delete(g.id)
    else next.add(g.id)
    anchor.current = g.id
    onSelect(next)
  }

  const toggleGroup = (members: Guest[]) => {
    const next = new Set(selected)
    const all = members.every((m) => next.has(m.id))
    for (const m of members) all ? next.delete(m.id) : next.add(m.id)
    onSelect(next)
  }

  return (
    <aside ref={setNodeRef} className={`sidebar${isOver ? ' over' : ''}`}>
      <header>
        <h1>Guests</h1>
        <button className="import-btn" onClick={onReset} title="Clear saved data and start over">Reset</button>
        <label className="import-btn">
          Import…
          <input
            type="file"
            accept=".xlsx,.xls,.csv"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) onImport(f)
              e.target.value = ''
            }}
          />
        </label>
      </header>

      {error && <p className="error">{error}</p>}

      <input
        className="search"
        type="search"
        placeholder="Search name or tag…"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />

      <div className="filters">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            className={filter === f.key ? 'active' : ''}
            onClick={() => setFilter(f.key)}
          >
            {f.label} <span>{counts[f.key]}</span>
          </button>
        ))}
      </div>

      <label className="showing">
        <input type="checkbox" checked={hideSeated} onChange={(e) => setHideSeated(e.target.checked)} /> Hide seated
        {' · '}{Object.keys(seatedAt).length} seated · showing {visible.length}
      </label>

      {selected.size > 0 ? (
        <div className="selection-bar">
          <b>{selected.size}</b> selected — drag any one onto a table
          <button onClick={() => onSelect(new Set())}>Clear</button>
        </div>
      ) : (
        <p className="select-hint">Click guests (or shift-click a range) to select several.</p>
      )}

      <ul className="guest-list">
        {groups.map(([tag, members]) => (
          <li key={tag} className="group">
            <div className="group-header">
              <span className="group-title">{tag} <span>{members.length}</span></span>
              <button onClick={() => toggleGroup(members)}>
                {members.every((m) => selected.has(m.id)) ? 'Deselect' : 'Select all'}
              </button>
            </div>
            <ul>
              {members.map((g) => (
                <GuestItem key={g.id} g={g} seat={seatedAt[g.id]} selected={selected.has(g.id)} onToggle={(e) => toggle(g, e)} />
              ))}
            </ul>
          </li>
        ))}
        {visible.length === 0 && <li className="empty">No guests match.</li>}
      </ul>
    </aside>
  )
}
