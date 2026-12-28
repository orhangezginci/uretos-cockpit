// Vereinheitlicht Maschinen-Daten aus dem Stream (Snapshot + status_changed-Events).
// Spiegelt normalize_machine() aus der bff-api: Stammdaten können flach oder in `metadata` liegen.

const asDict = (v) => {
  if (v && typeof v === 'object' && !Array.isArray(v)) return v
  if (typeof v === 'string') {
    try { const p = JSON.parse(v); return p && typeof p === 'object' && !Array.isArray(p) ? p : {} } catch { return {} }
  }
  return {}
}
const first = (...vals) => vals.find((v) => v !== undefined && v !== null && v !== '') ?? null

export const STATUS_META = {
  ok: { label: 'OK', cls: 'ok' },
  warning: { label: 'Warnung', cls: 'warning' },
  error: { label: 'Störung', cls: 'error' },
  unknown: { label: 'Kein Status', cls: 'unknown' },
  offline: { label: 'Offline', cls: 'offline' },
}

/** Was die Halle zeigt: der Status, bei gesunden Maschinen zusätzlich, ob sie gerade gerüstet werden oder stehen. */
export const ACTIVITY_META = {
  ...STATUS_META,
  setup: { label: 'Rüsten', cls: 'setup' },
  idle: { label: 'Steht', cls: 'idle' },
}

/** info = Ergebnis von normalizeMachine(). Ohne ItemState (noch keine Telemetrie) gilt nur der Status. */
export function activityOf(info) {
  if (info.status !== 'ok' || !['NotExecuting', 'OutOfService'].includes(info.machinery_item_state)) return info.status
  return info.machinery_operation_mode === 'Setup' ? 'setup' : 'idle'
}

/** status_at ist der letzte Wechsel des Gerätestatus, nicht der Beginn von Rüsten oder Stillstand. */
export const sinceLabel = (activity) => (activity === 'setup' || activity === 'idle' ? 'OK seit' : 'Status seit')

// ItemState (OPC 40001-1 MachineryItemState) → lesbare Labels
export const ITEM_STATE_META = {
  Executing: { label: 'Ausführung', cls: 'ok' },
  NotExecuting: { label: 'Nicht aktiv', cls: 'warning' },
  OutOfService: { label: 'Außer Betrieb', cls: 'error' },
  unknown: { label: 'Unbekannt', cls: 'unknown' },
}

// OpMode (OPC 40501-1 MachineryOperationMode) → lesbare Labels
export const OP_MODE_META = {
  Processing: { label: 'Bearbeitung', cls: 'ok' },
  Setup: { label: 'Rüstung', cls: 'warning' },
  None: { label: 'Kein Modus', cls: 'unknown' },
  unknown: { label: 'Unbekannt', cls: 'unknown' },
}

export function normalizeMachine(m = {}) {
  const meta = asDict(first(m.metadata, m.metadata_json, m.meta))
  const tel = asDict(first(m.telemetry, m.telemetry_json, m.meta && m.meta.telemetry))
  const id = first(m.machine_id, meta.machine_id)
  const reported = ['ok', 'warning', 'error'].includes(m.status) ? m.status : 'unknown'
  const reportedError = reported === 'ok' ? null : first(m.error_code, tel.error_code)
  // Nur false heißt offline; null = die BFF kann es gerade nicht beurteilen, dann gilt der letzte Status
  const offline = m.online === false
  const itemState = first(m.machinery_item_state, tel.machinery_item_state, 'unknown')
  const opMode = first(m.machinery_operation_mode, tel.machinery_operation_mode, 'unknown')
  return {
    machine_id: id,
    name: first(m.name, meta.name, id),
    manufacturer: first(m.manufacturer, meta.manufacturer),
    model: first(m.model, meta.model),
    serial_number: first(m.serial_number, meta.serial_number),
    machine_type: first(m.machine_type, meta.machine_type),
    endpoint_url: first(m.endpoint_url, meta.endpoint_url),
    box: first(m.box_id, m.hardware_id),
    status: offline ? 'offline' : reported,
    error_code: offline ? null : reportedError,
    offline,
    last_seen: offline ? formatSince(m.last_seen_at) : null, // null = seit dem Start der BFF nicht gesehen
    last_status: [STATUS_META[reported].label, reportedError].filter(Boolean).join(' · '),
    status_at: first(m.status_at, m.timestamp, m.at, tel.status_at),
    // OPC UA Zustandsmaschinen-Werte (aus Telemetrie)
    machinery_item_state: itemState,
    machinery_operation_mode: opMode,
    // Telemetrie-Werte
    temperature: first(tel.temperature, m.temperature),
    parts_produced: first(tel.parts_produced, m.parts_produced),
    spindle_rotating: first(tel.spindle_rotating, m.spindle_rotating),
    operation_hours: first(tel.operation_hours, m.operation_hours),
    power_on_hours: first(tel.power_on_hours, m.power_on_hours),
  }
}

export function formatSince(iso) {
  const t = Date.parse(iso)
  if (!iso || Number.isNaN(t)) return null
  const s = Math.max(0, Math.round((Date.now() - t) / 1000))
  if (s < 10) return 'gerade eben'
  if (s < 60) return `vor ${s} s`
  if (s < 3600) return `vor ${Math.round(s / 60)} min`
  if (s < 86400) return `vor ${Math.round(s / 3600)} h`
  return new Date(t).toLocaleString('de-DE')
}
