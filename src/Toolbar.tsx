import type { Table } from './types'
import { FURNITURE, FURNITURE_BY_ID, type FurnitureId } from './furniture'

export type SaveState = { status: 'saved'; at?: number } | { status: 'saving' } | { status: 'error' }

interface Props {
  selected: Table | null
  selectedCount: number
  /** Name of the seated guest selected for arrow-key movement, if any. */
  activeName?: string
  used: Record<FurnitureId, number>
  totalSeats: number
  seatedCount: number
  acceptedCount: number
  acceptedUnseated: number
  onAdd: (type: FurnitureId) => void
  onChange: (id: string, patch: Partial<Table>) => void
  onSwitchType: (id: string, type: FurnitureId) => void
  /** Deletes every selected table. */
  onDelete: () => void
  onClearSeating: () => void
  onOpenDrafts: () => void
  onExportPdf: () => void
  saveState: SaveState
}

export default function Toolbar({ selected, selectedCount, activeName, used, totalSeats, seatedCount, acceptedCount, acceptedUnseated, onExportPdf, saveState, onAdd, onChange, onSwitchType, onDelete, onClearSeating, onOpenDrafts }: Props) {
  const cap = selected ? FURNITURE_BY_ID[selected.type].seats : 0
  return (
    <div className="toolbar-wrap">
      <div className="toolbar palette">
        {FURNITURE.map((f) => {
          const left = f.available - (used[f.id] ?? 0)
          return (
            <button
              key={f.id}
              disabled={left <= 0}
              onClick={() => onAdd(f.id)}
              title={`${f.seats ? `Seats ${f.seats}` : 'No seating'} · ${f.footprint.w}"×${f.footprint.h}" floor space`}
            >
              + {f.label} <span className="left">{left} left</span>
            </button>
          )
        })}
        <span className="grow" />
        <span className={`save-status ${saveState.status}`} role="status">
          {saveState.status === 'saving' && 'Saving…'}
          {saveState.status === 'saved' &&
            (saveState.at ? `✓ Saved ${new Date(saveState.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : '✓ Autosave on')}
          {saveState.status === 'error' && '⚠ Not saved — browser storage is full or blocked'}
        </span>
        <span className="seat-counter" title="Seats across all tables / guests seated">
          Total seats <b>{totalSeats}</b> · Seated <b>{seatedCount}</b>/{totalSeats}
        </span>
        <span
          className={`seat-counter${totalSeats < acceptedCount ? ' short' : ''}`}
          title="Guests who accepted the wedding invitation"
        >
          Accepted <b>{acceptedCount}</b> · Unseated <b>{acceptedUnseated}</b>
          {totalSeats < acceptedCount && <> · need <b>{acceptedCount - totalSeats}</b> more seats</>}
        </span>
        <button onClick={onExportPdf} title="Opens the print dialog — choose “Save as PDF”">Export PDF</button>
        <button onClick={onOpenDrafts} title="Save the plan as a draft, or go back to an earlier one">Drafts</button>
        <button onClick={onClearSeating}>Unseat everyone</button>
      </div>
      <div className="toolbar">
        {selected ? (
          <>
            <input
              id="table-name-input"
              className="name-input"
              onKeyDown={(e) => (e.key === 'Enter' || e.key === 'Escape') && e.currentTarget.blur()}
              value={selected.name}
              onChange={(e) => onChange(selected.id, { name: e.target.value })}
              aria-label="Table name"
            />
            {cap > 0 && selected.type !== 'sweetheart' && (
              <span className="seats-ctl shape-ctl">
                Shape
                {FURNITURE.filter((f) => f.seats > 0 && f.id !== 'sweetheart').map((f) => {
                  const left = f.available - (used[f.id] ?? 0)
                  const current = f.id === selected.type
                  return (
                    <button
                      key={f.id}
                      className={current ? 'active' : ''}
                      disabled={!current && left <= 0}
                      onClick={() => onSwitchType(selected.id, f.id)}
                      title={current ? 'Current type' : left > 0 ? `Switch to ${f.label} (seats up to ${f.seats}) — ${left} left` : `No ${f.label} left`}
                    >
                      {f.shape === 'round' ? '◯' : '▭'} {f.label}
                      <span className="left">{current ? '' : `${left} left`}</span>
                    </button>
                  )
                })}
              </span>
            )}
            {cap > 0 && (
              <span className="seats-ctl">
                Seats
                <button disabled={selected.seats <= 1} onClick={() => onChange(selected.id, { seats: selected.seats - 1 })}>−</button>
                <b>{selected.seats}</b>
                <button disabled={selected.seats >= cap} onClick={() => onChange(selected.id, { seats: selected.seats + 1 })}>+</button>
                <span className="left">max {cap}</span>
              </span>
            )}
            <span className="seats-ctl">
              Rotate
              <button onClick={() => onChange(selected.id, { rotation: selected.rotation - 15 })}>⟲ 15°</button>
              <button onClick={() => onChange(selected.id, { rotation: selected.rotation + 15 })}>⟳ 15°</button>
              <button onClick={() => onChange(selected.id, { rotation: selected.rotation + 90 })}>90°</button>
            </span>
            <button className="danger" onClick={onDelete}>Delete</button>
          </>
        ) : selectedCount > 1 ? (
          <>
            <b>{selectedCount} tables selected</b>
            <span className="hint">Drag any one to move them together. Shift-click to add or remove tables.</span>
            <button className="danger" onClick={onDelete}>Delete {selectedCount}</button>
          </>
        ) : activeName ? null : (
          <span className="hint">Add furniture above, then click it to rename, rotate or change seats (shift-click or drag a box to select several). Drag guests onto seats (dropping on a taken seat shifts people along); double-click a seat or drop a guest off the seats to unseat.</span>
        )}
        {activeName && (
          <span className="active-chip">
            Moving <b>{activeName}</b> — arrow keys move them to the nearest seat · Esc to stop
          </span>
        )}
      </div>
    </div>
  )
}
