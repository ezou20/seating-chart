import { FURNITURE_BY_ID } from './furniture'
import { SEAT_R, VIEW_H, VIEW_W, seatKey, seatPos, tableExtent } from './geometry'
import { hasAllergy } from './importGuests'
import type { Guest, Plan } from './types'

interface Props {
  plan: Plan
  seatMap: Record<string, Guest>
  /** Accepted guests still without a seat. */
  unseated: Guest[]
}

const initials = (g: Guest) => `${g.firstName[0] ?? ''}${g.lastName[0] ?? ''}`.toUpperCase()
const fullName = (g: Guest) => `${g.firstName} ${g.lastName}`
const mealName = (g: Guest) => g.meal.split(' (')[0]

/** Crop the plan to the furniture (plus margin) so names are legible on one page. */
function cropBox(plan: Plan) {
  if (!plan.tables.length) return { x: 0, y: 0, w: VIEW_W, h: VIEW_H }
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const t of plan.tables) {
    const r = tableExtent(t) + SEAT_R + 20
    x0 = Math.min(x0, t.x - r); x1 = Math.max(x1, t.x + r)
    y0 = Math.min(y0, t.y - r); y1 = Math.max(y1, t.y + r)
  }
  const pad = 60
  x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad)
  x1 = Math.min(VIEW_W, x1 + pad); y1 = Math.min(VIEW_H, y1 + pad)
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
}

/** Print-only layout (hidden on screen): floor plan page, then a guest list per table. */
export default function PrintView({ plan, seatMap, unseated }: Props) {
  const box = cropBox(plan)
  const listed = plan.tables
    .filter((t) => t.seats > 0)
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))

  return (
    <div className="print-only">
      <section className="print-plan">
        <h1>Seating chart</h1>
        <svg viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`} width="100%">
          <image href={`${import.meta.env.BASE_URL}floorplan.png`} width={VIEW_W} height={VIEW_H} preserveAspectRatio="none" />
          {plan.tables.map((t) => {
            const f = FURNITURE_BY_ID[t.type]
            return (
              <g key={t.id}>
                <g transform={`translate(${t.x} ${t.y}) rotate(${t.rotation})`}>
                  {f.shape === 'round' ? (
                    <circle r={f.w / 2} fill={f.seats ? '#fff' : '#fdf3dc'} stroke="#8d7b68" strokeWidth={2} />
                  ) : (
                    <rect x={-f.w / 2} y={-f.h / 2} width={f.w} height={f.h} rx={4} fill="#fff" stroke="#8d7b68" strokeWidth={2} />
                  )}
                </g>
                <text x={t.x} y={t.y} textAnchor="middle" dy="0.35em" fontSize={Math.min(14, (Math.min(f.w, 90) * 0.9) / (t.name.length * 0.55))}>
                  {t.name}
                </text>
                {Array.from({ length: t.seats }, (_, i) => {
                  const p = seatPos(t, i)
                  const g = seatMap[seatKey(t.id, i)]
                  return (
                    <g key={i} transform={`translate(${t.x + p.x} ${t.y + p.y})`}>
                      <circle r={SEAT_R} fill={g ? '#bfe3c4' : '#fff'} stroke={g ? '#4caf50' : '#aaa'} strokeWidth={1.5} />
                      {g && <text textAnchor="middle" dy="0.35em" fontSize={9} fontWeight={600}>{initials(g)}</text>}
                    </g>
                  )
                })}
              </g>
            )
          })}
        </svg>
      </section>

      <section className="print-tables">
        {listed.map((t) => {
          const filled = Array.from({ length: t.seats }, (_, i) => seatMap[seatKey(t.id, i)]).filter(Boolean).length
          return (
            <div key={t.id} className="print-table">
              <h3>
                {t.name} <span>{filled}/{t.seats} seated</span>
              </h3>
              <ol>
                {Array.from({ length: t.seats }, (_, i) => {
                  const g = seatMap[seatKey(t.id, i)]
                  return g ? (
                    <li key={i}>
                      {fullName(g)}
                      {(g.meal || hasAllergy(g)) && (
                        <small>
                          {' '}— {[g.meal && mealName(g), hasAllergy(g) && `allergy: ${g.allergies}`].filter(Boolean).join('; ')}
                        </small>
                      )}
                    </li>
                  ) : (
                    <li key={i} className="empty-seat">(empty)</li>
                  )
                })}
              </ol>
            </div>
          )
        })}
      </section>

      {unseated.length > 0 && (
        <section className="print-unseated">
          <h3>Accepted guests without a seat ({unseated.length})</h3>
          <p>{unseated.map(fullName).join(' · ')}</p>
        </section>
      )}
    </div>
  )
}
