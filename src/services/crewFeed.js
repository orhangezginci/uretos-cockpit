const API_BASE = 'http://localhost:8888/api/v1'
const RETRY_MS = 5000

/** Rollennamen aus der Werteliste: { role_id: Name } */
export async function loadRoleNames() {
  const res = await fetch(`${API_BASE}/shopfloor/lov?lov_type=crew_role&lang=de`)
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const { items } = await res.json()
  return Object.fromEntries(items.map(({ id, value }) => [id, value]))
}

function applyMemberEvent(members, event, member) {
  if (event === 'deleted') return members.filter((m) => m.member_id !== member.member_id)
  return members.some((m) => m.member_id === member.member_id)
    ? members.map((m) => (m.member_id === member.member_id ? { ...m, ...member } : m))
    : [...members, { machine_ids: [], ...member }]
}

/** Eine Live-Änderung auf { members, requirements } anwenden; Unbekanntes lässt den Stand unverändert. */
export function applyCrewEvent(crew, { event, member, member_id: memberId, machine_id: machineId, min_clearance_level: level }) {
  if (member && ['created', 'updated', 'deleted'].includes(event)) {
    return { ...crew, members: applyMemberEvent(crew.members, event, member) }
  }
  if (event === 'assigned' || event === 'unassigned') {
    const members = crew.members.map((m) => {
      if (m.member_id !== memberId) return m
      const others = (m.machine_ids || []).filter((id) => id !== machineId)
      return { ...m, machine_ids: event === 'assigned' ? [...others, machineId] : others }
    })
    return { ...crew, members }
  }
  if (event === 'requirement_set') {
    const others = crew.requirements.filter((r) => r.machine_id !== machineId)
    return { ...crew, requirements: [...others, { machine_id: machineId, min_clearance_level: level }] }
  }
  return crew
}

/**
 * Hält die Crew eines Mandanten aktuell: load() liest die ganze Liste (auch nach jedem
 * Wiederverbinden), handleEvent() übernimmt crew_event-Daten aus dem Shopfloor-Stream.
 */
export function createCrewFeed(tenantId, onCrew, onError) {
  let crew = { members: [], requirements: [], loaded: false }
  let latestLoad = 0
  let eventsWhileLoading = null // die gerade geladene Liste kann älter sein als diese
  let retryTimer = null
  let closed = false

  const publish = (next) => {
    const members = [...next.members].sort((a, b) => a.name.localeCompare(b.name) || a.member_id.localeCompare(b.member_id))
    crew = { ...next, members }
    onCrew(crew)
  }

  async function load() {
    clearTimeout(retryTimer)
    const thisLoad = ++latestLoad
    eventsWhileLoading = []
    try {
      const res = await fetch(`${API_BASE}/crew?tenant_id=${encodeURIComponent(tenantId)}`)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const data = await res.json()
      if (closed || thisLoad !== latestLoad) return
      publish(eventsWhileLoading.reduce(applyCrewEvent, { members: data.members || [], requirements: data.requirements || [], loaded: true }))
      eventsWhileLoading = null
      onError(null)
    } catch (err) {
      if (closed || thisLoad !== latestLoad) return
      console.error('[Crew Error]', err)
      eventsWhileLoading = null
      onError(err.message)
      retryTimer = setTimeout(load, RETRY_MS)
    }
  }

  return {
    load,
    handleEvent(data) {
      if (closed) return
      eventsWhileLoading?.push(data)
      const next = applyCrewEvent(crew, data)
      if (next !== crew) publish(next)
    },
    close() {
      closed = true
      clearTimeout(retryTimer)
    },
  }
}
