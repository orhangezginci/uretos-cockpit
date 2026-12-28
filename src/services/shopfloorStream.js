export function subscribeShopfloorStream(tenantId, onMachinesUpdated, onStatusChange, { onCrewEvent, onConnected, intervalMs = 5000 } = {}) {
  const API_BASE = "http://localhost:8888/api/v1"

  let eventSource = null
  let timer = null
  let retryTimer = null

  async function fetchOverview() {
    try {
      if (onStatusChange) onStatusChange('lade...')
      const res = await fetch(`${API_BASE}/shopfloor?tenant_id=${encodeURIComponent(tenantId)}`)

      if (!res.ok) {
        if (onStatusChange) onStatusChange(`HTTP ${res.status}`)
        return
      }

      const overview = await res.json()

      // Maschinen aus allen Boxen flach einsammeln und box_id zuordnen
      const allMachines = []
      if (overview && overview.boxes) {
        overview.boxes.forEach(box => {
          if (box.machines && Array.isArray(box.machines)) {
            box.machines.forEach(m => {
              allMachines.push({
                ...m,
                box_id: box.hardware_id
              })
            })
          }
        })
      }

      if (onMachinesUpdated) {
        onMachinesUpdated(allMachines)
      }

      if (onStatusChange) {
        const onlineBoxes = overview.boxes.filter(b => b.online).length
        onStatusChange(`connected · ${overview.boxes.length} Boxen (${onlineBoxes} online) · ${allMachines.length} Maschinen`)
      }
    } catch (err) {
      console.error('[Polling Error]', err)
      if (onStatusChange) onStatusChange('BFF nicht erreichbar')
    }
  }

  // SSE-Stream für Echtzeit-Updates (wie shopfloor-stream-poc)
  function connectSSE(tenant) {
    if (eventSource) {
      eventSource.close()
      eventSource = null
    }

    const es = new EventSource(`${API_BASE}/shopfloor/stream?tenant_id=${encodeURIComponent(tenant)}`)
    eventSource = es

    es.addEventListener('connected', () => {
      if (onStatusChange) onStatusChange('SSE verbunden')
      if (onConnected) onConnected() // auch nach jedem Wiederverbinden: dazwischen gingen Events verloren
    })

    es.addEventListener('message', (event) => {
      try {
        const payload = JSON.parse(event.data)
        const data = payload.data || {}
        if (data.tenant_id && data.tenant_id !== tenant) return

        if (payload.type === 'crew_event') {
          if (onCrewEvent) onCrewEvent(data)
        } else if (payload.type === 'telemetry_update' && onMachinesUpdated) {
          // Telemetrie-Update für einzelne Maschine: flach in die Maschinenliste einbauen
          const m = {
            machine_id: data.machine_id,
            online: true, // nicht erst mit der nächsten Übersicht
            last_seen_at: data.timestamp,
            telemetry: data.telemetry,
            ...data.telemetry,
          }
          if (onMachinesUpdated) onMachinesUpdated([m])
        } else if (payload.type === 'status_update') {
          if (onStatusChange) {
            onStatusChange(`Status [${data.machine_id}] -> ${String(data.status).toUpperCase()}`)
          }
          // Status-Update als einzelne Maschine mit geänderten Feldern
          if (onMachinesUpdated) {
            onMachinesUpdated([{
              machine_id: data.machine_id,
              status: data.status,
              error_code: data.error_code || null,
              status_at: data.timestamp || new Date().toISOString(),
            }])
          }
        }
      } catch (err) {
        console.error('[SSE Parse Error]', err)
      }
    })

    es.onerror = () => {
      if (onStatusChange) onStatusChange('SSE unterbrochen, Polling läuft weiter…')
      // Verbindungsabbrüche wiederholt der Browser selbst, nach einem HTTP-Fehler gibt er auf
      if (es.readyState === EventSource.CLOSED) {
        clearTimeout(retryTimer)
        retryTimer = setTimeout(() => connectSSE(tenant), 3000)
      }
    }
  }

  // History abfragen (TimescaleDB via BFF)
  async function fetchTelemetryHistory(machineId, limit = 100) {
    try {
      const res = await fetch(
        `${API_BASE}/shopfloor/machines/${encodeURIComponent(machineId)}/telemetry?tenant_id=${encodeURIComponent(tenantId)}&limit=${limit}`
      )
      if (!res.ok) return { history: [], item_state_distribution: {}, op_mode_distribution: {} }
      return await res.json()
    } catch (err) {
      console.error('[History Error]', err)
      return { history: [], item_state_distribution: {}, op_mode_distribution: {} }
    }
  }

  async function fetchStatusHistory(machineId, limit = 100) {
    try {
      const res = await fetch(
        `${API_BASE}/shopfloor/machines/${encodeURIComponent(machineId)}/status?tenant_id=${encodeURIComponent(tenantId)}&limit=${limit}`
      )
      if (!res.ok) return { history: [] }
      return await res.json()
    } catch (err) {
      console.error('[Status History Error]', err)
      return { history: [] }
    }
  }

  // Initialer Aufruf
  fetchOverview()

  // Status als lückenlose Zeiträume bis jetzt; null = nicht geladen
  async function fetchStatusPeriods(machineId, hours) {
    try {
      const res = await fetch(
        `${API_BASE}/shopfloor/machines/${encodeURIComponent(machineId)}/status?tenant_id=${encodeURIComponent(tenantId)}&limit=1&hours=${hours}`
      )
      return res.ok ? (await res.json()).periods ?? null : null
    } catch (err) {
      console.error('[Status Periods Error]', err)
      return null
    }
  }

  // Polling Intervall starten (für Übersicht/Boxenliste)
  timer = setInterval(fetchOverview, intervalMs)

  // SSE verbinden
  connectSSE(tenantId)

  // Cleanup beim Unmount
  return {
    fetchTelemetryHistory,
    fetchStatusHistory,
    fetchStatusPeriods,
    close: () => {
      clearInterval(timer)
      clearTimeout(retryTimer)
      if (eventSource) {
        eventSource.close()
        eventSource = null
      }
      if (onStatusChange) onStatusChange('disconnected')
    },
  }
}
