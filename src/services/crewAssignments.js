const API_BASE = 'http://localhost:8888/api/v1'
const TRAINING_BLOCKED_FROM_LEVEL = 3

/**
 * Warum darf das Mitglied nicht an diese Maschine? null = erlaubt.
 * Gleiche Regeln wie im crew-command-service, damit der Grund schon beim Ziehen zu sehen ist.
 * Verbindlich entscheidet der Service.
 */
export function assignmentBlock(member, machineId, { members, requirements }, roleNames) {
  if (member.machine_ids?.includes(machineId)) return `${member.name} ist hier schon zugewiesen`

  const minLevel = requirements.find((r) => r.machine_id === machineId)?.min_clearance_level ?? 1
  if (member.clearance_level < minLevel) return `Level ${minLevel} nötig, ${member.name} hat Level ${member.clearance_level}`
  if (member.zone === 'training' && minLevel >= TRAINING_BLOCKED_FROM_LEVEL) {
    return `${member.name} ist in Ausbildung, Maschine ab Level ${TRAINING_BLOCKED_FROM_LEVEL}`
  }

  const holder = members.find((m) => m.role_id === member.role_id && m.machine_ids?.includes(machineId))
  if (holder) return `Rolle ${roleNames[member.role_id] ?? member.role_id} ist hier schon besetzt (${holder.name})`
  return null
}

/**
 * Warum geht dieses Level an der Maschine nicht? null = erlaubt.
 * Wer schon zugewiesen ist, muss es erfüllen (gleiche Regel wie im crew-command-service).
 */
export function requirementBlock(machineId, level, { members }) {
  const names = members
    .filter((m) => m.machine_ids?.includes(machineId))
    .filter((m) => m.clearance_level < level || (m.zone === 'training' && level >= TRAINING_BLOCKED_FROM_LEVEL))
    .map((m) => m.name)
  return names.length > 0 ? `Level ${level} geht nicht, zuerst lösen: ${names.join(', ')}` : null
}

const ERROR_TEXT = {
  member_not_found: 'Dieses Crew-Mitglied gibt es nicht mehr',
  machine_not_found: 'Diese Maschine gibt es nicht mehr',
  clearance_too_low: 'Das Level reicht für diese Maschine nicht aus',
  training_not_allowed: 'In Ausbildung ist diese Maschine nicht erlaubt',
  role_taken: 'Diese Rolle ist an der Maschine schon besetzt',
  requirement_conflict: 'Zugewiesene Personen erfüllen dieses Level nicht',
}

async function send(method, tenantId, path, data) {
  const url = `${API_BASE}/crew/${path}`
  let res
  try {
    res = method === 'DELETE'
      ? await fetch(`${url}?tenant_id=${encodeURIComponent(tenantId)}`, { method })
      : await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tenant_id: tenantId, ...data }) })
  } catch {
    throw new Error('Crew-Dienst nicht erreichbar')
  }
  if (res.ok) return
  const { error_code: code } = await res.json().catch(() => ({}))
  if (method === 'DELETE' && code === 'assignment_not_found') return // schon gelöst
  throw new Error(ERROR_TEXT[code] || `Crew-Dienst meldet HTTP ${res.status}`)
}

const assignmentPath = (memberId, machineId) => `${encodeURIComponent(memberId)}/machines/${encodeURIComponent(machineId)}`

export const assignMember = (tenantId, memberId, machineId) => send('PUT', tenantId, assignmentPath(memberId, machineId))
export const unassignMember = (tenantId, memberId, machineId) => send('DELETE', tenantId, assignmentPath(memberId, machineId))
export const setRequiredLevel = (tenantId, machineId, level) =>
  send('PUT', tenantId, `machines/${encodeURIComponent(machineId)}/requirement`, { min_clearance_level: level })
