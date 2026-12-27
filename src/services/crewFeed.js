const API_BASE = 'http://localhost:8888/api/v1'
const RETRY_MS = 5000

/** Rollennamen aus der Werteliste: { role_id: Name } */
export async function loadRoleNames() {
  const res = await fetch(`${API_BASE}/shopfloor/lov?lov_type=crew_role&lang=de`)
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const { items } = await res.json()
  return Object.fromEntries(items.map(({ id, value }) => [id, value]))
}

/** Eine Live-Änderung auf die Mitgliederliste anwenden. */
export function applyCrewEvent(members, { event, member }) {
  if (!member) return members
  if (event === 'deleted') return members.filter((m) => m.member_id !== member.member_id)
  if (event !== 'created' && event !== 'updated') return members
  return members.some((m) => m.member_id === member.member_id)
    ? members.map((m) => (m.member_id === member.member_id ? { ...m, ...member } : m))
    : [...members, member]
}

/**
 * Hält die Crew eines Mandanten aktuell: load() liest die ganze Liste (auch nach jedem
 * Wiederverbinden), handleEvent() übernimmt crew_event-Daten aus dem Shopfloor-Stream.
 */
export function createCrewFeed(tenantId, onMembers, onError) {
  let members = []
  let latestLoad = 0
  let eventsWhileLoading = null // die gerade geladene Liste kann älter sein als diese
  let retryTimer = null
  let closed = false

  const publish = (next) => {
    members = [...next].sort((a, b) => a.name.localeCompare(b.name) || a.member_id.localeCompare(b.member_id))
    onMembers(members)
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
      publish(eventsWhileLoading.reduce(applyCrewEvent, data.members || []))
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
      const next = applyCrewEvent(members, data)
      if (next !== members) publish(next)
    },
    close() {
      closed = true
      clearTimeout(retryTimer)
    },
  }
}
