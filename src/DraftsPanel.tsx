import { useState } from 'react'
import type { Draft } from './drafts'

interface Props {
  drafts: Draft[]
  onSave: (name: string) => void
  onRestore: (d: Draft) => void
  onDelete: (d: Draft) => void
  onClose: () => void
}

const when = (t: number) =>
  new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

export default function DraftsPanel({ drafts, onSave, onRestore, onDelete, onClose }: Props) {
  const [name, setName] = useState('')
  const [showAuto, setShowAuto] = useState(true)
  const shown = drafts.filter((d) => showAuto || !d.auto)
  const submit = () => {
    onSave(name.trim())
    setName('')
  }
  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal drafts" role="dialog" aria-label="Drafts">
        <div className="modal-head">
          <h2>Drafts</h2>
          <button onClick={onClose} aria-label="Close">✕</button>
        </div>
        <form className="draft-new" onSubmit={(e) => { e.preventDefault(); submit() }}>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name this draft (optional)" autoFocus />
          <button type="submit">Save draft</button>
        </form>
        <label className="draft-filter">
          <input type="checkbox" checked={showAuto} onChange={(e) => setShowAuto(e.target.checked)} /> Show automatic drafts
        </label>
        <ul className="draft-list">
          {shown.length === 0 && <li className="hint">No drafts yet. Save one before trying something big — the app also saves one automatically every few minutes and before risky actions.</li>}
          {shown.map((d) => (
            <li key={d.id}>
              <div className="draft-info">
                <b>{d.name}</b>
                {d.auto && <span className="badge">auto</span>}
                <div className="hint">
                  {when(d.at)} · {Object.keys(d.plan.assignments).length} seated · {d.plan.tables.length} tables
                </div>
              </div>
              <button onClick={() => onRestore(d)}>Restore</button>
              <button className="danger" onClick={() => onDelete(d)}>Delete</button>
            </li>
          ))}
        </ul>
        <div className="hint">Restoring first saves your current plan as a new draft, so you can always undo it.</div>
      </div>
    </div>
  )
}
