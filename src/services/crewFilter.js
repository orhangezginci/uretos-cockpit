/** Schnellfilter wie im Crew-Cockpit. `color` entspricht dem Zonenring der Statue. */
export const CREW_FILTERS = [
  { key: 'all', label: 'Alle', test: () => true },
  { key: 'available', label: 'Verfügbar', color: '#2F80ED', test: (m) => (m.zone || 'available') === 'available' },
  { key: 'station', label: 'An Station', color: '#22C55E', test: (m) => m.zone === 'station' },
  { key: 'training', label: 'Training', color: '#E59A2B', test: (m) => m.zone === 'training' },
  { key: 'lvl3', label: 'Ab Level 3', test: (m) => m.clearance_level >= 3 },
]

/** Mitglieder, die zum Schnellfilter passen und den Suchtext in Name, Rolle oder Skills enthalten. */
export function filterCrew(members, filterKey, search, roleNames) {
  const { test } = CREW_FILTERS.find((f) => f.key === filterKey) || CREW_FILTERS[0]
  const query = search.trim().toLowerCase()
  return members.filter((m) => test(m)
    && [m.name, roleNames[m.role_id], ...(m.skills || [])].join('\n').toLowerCase().includes(query))
}
