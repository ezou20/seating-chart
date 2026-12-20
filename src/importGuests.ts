import * as XLSX from 'xlsx'
import type { Guest, Rsvp } from './types'

type Row = Record<string, string>

const clean = (v: unknown) => String(v ?? '').trim()

function parseRsvp(v: string): Rsvp {
  const s = v.toLowerCase()
  if (s.startsWith('joyfully')) return 'accepted'
  if (s.startsWith('regretfully')) return 'declined'
  return 'pending'
}

function slug(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}

export function rowsToGuests(rows: Row[]): Guest[] {
  const seen = new Map<string, number>()
  return rows
    .map((raw) => {
      // Normalise headers: the export has stray whitespace and mixed case.
      const r: Row = {}
      for (const [k, v] of Object.entries(raw)) r[k.trim().toLowerCase().replace(/\s*\(optional\)$/, '')] = clean(v)

      const firstName = r['first name'] ?? ''
      const lastName = r['last name'] ?? ''
      if (!firstName && !lastName) return null

      // Stable id from name + email so saved seat assignments survive a re-import.
      const base = slug(`${firstName} ${lastName} ${r['email'] ?? ''}`) || 'guest'
      const n = (seen.get(base) ?? 0) + 1
      seen.set(base, n)

      return {
        id: n === 1 ? base : `${base}-${n}`,
        firstName,
        lastName,
        party: r['party'] ?? '',
        tags: (r['tags'] ?? '').split(/[,|]/).map((t) => t.trim()).filter(Boolean),
        rsvp: parseRsvp(r['rsvp'] ?? ''),
        meal: r['meal / wedding'] ?? '',
        allergies: r['food allergies'] ?? '',
        needsAccommodations: r['needs accommodations'] ?? '',
      } satisfies Guest
    })
    .filter((g): g is Guest => g !== null)
}

/** Parse an .xlsx/.xls/.csv file's first sheet into guests. */
export async function parseGuestFile(file: Blob, name: string): Promise<Guest[]> {
  const isCsv = /\.(csv|txt)$/i.test(name)
  // Read CSV as text so UTF-8 (emoji, accents) isn't mangled by codepage guessing.
  const wb = isCsv
    ? XLSX.read(await file.text(), { type: 'string' })
    : XLSX.read(await file.arrayBuffer(), { type: 'array' })
  const sheet = wb.Sheets[wb.SheetNames[0]]
  const rows = XLSX.utils.sheet_to_json<Row>(sheet, { defval: '', raw: false })
  return rowsToGuests(rows)
}

const NO_ALLERGY = /^(no|none|nope|n\/a|nothing)\.?$/i
/** True when the allergy field holds something other than "no"/"none"/blank. */
export const hasAllergy = (g: { allergies: string }) => !!g.allergies && !NO_ALLERGY.test(g.allergies)
