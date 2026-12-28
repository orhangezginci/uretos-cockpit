import { useEffect, useRef, useState } from 'react'
import { ACTIVITY_META, activityOf } from '../services/machineInfo'

const HOURS = 24
const REFRESH_MS = 60000
const HIT_PX = 5 // so nah am Mauszeiger zählt eine kurze Abweichung als getroffen
const LABELS = { ...Object.fromEntries(Object.entries(ACTIVITY_META).map(([k, m]) => [k, m.label])), no_data: 'Keine Daten' }

const NORMAL = ['ok', 'setup', 'idle'] // gehört zum Betrieb, keine Abweichung

/** Zeiträume der BFF → was die Halle zeigen würde; gleiche Nachbarn werden eins (z. B. Störung, während die Maschine anhält). */
function toActivities(periods) {
  const result = []
  for (const p of periods) {
    const next = { from: Date.parse(p.from), to: Date.parse(p.to), activity: activityOf(p), error_code: p.error_code }
    const last = result.at(-1)
    if (last && last.activity === next.activity && last.error_code === next.error_code) last.to = next.to
    else result.push(next)
  }
  return result
}

const clock = (ms) => new Date(ms).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })
const dayClock = (ms) =>
  new Date(ms).toDateString() === new Date().toDateString()
    ? clock(ms)
    : `${new Date(ms).toLocaleDateString('de-DE', { weekday: 'short' })} ${clock(ms)}`

function duration(ms) {
  const min = Math.round(ms / 60000)
  if (min < 1) return 'unter 1 min'
  if (min < 60) return `${min} min`
  return `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}`
}

function describe(p, end) {
  const until = p.to === end ? 'jetzt' : dayClock(p.to)
  return [LABELS[p.activity] ?? p.activity, p.error_code, `${dayClock(p.from)} – ${until}`, duration(p.to - p.from)].filter(Boolean).join(' · ')
}

// Summe je Art außer „ok“, z. B. „Störung 12 min · Rüsten 40 min“
function summarize(periods) {
  const sums = ['error', 'warning', 'setup', 'idle', 'no_data'].map((activity) => [
    activity, periods.filter((p) => p.activity === activity).reduce((sum, p) => sum + p.to - p.from, 0),
  ])
  return sums.filter(([, ms]) => ms > 0).map(([s, ms]) => `${LABELS[s]} ${duration(ms)}`).join(' · ') || 'Keine Abweichungen'
}

/** Status der letzten 24 h mit Rüsten und Stillstand, zeitgetreu. `load(machineId, hours)` liefert Zeiträume oder null, wenn das Laden scheitert. */
export default function StatusTimeline({ machineId, load }) {
  const [periods, setPeriods] = useState(undefined) // undefined = lädt noch, null = nicht geladen
  const [hovered, setHovered] = useState(null)
  const loadRef = useRef(load)
  loadRef.current = load

  useEffect(() => {
    let cancelled = false
    const refresh = async () => {
      const data = await loadRef.current(machineId, HOURS)
      if (cancelled) return
      setHovered(null)
      setPeriods(data?.length ? toActivities(data) : null)
    }
    setPeriods(undefined)
    refresh()
    const timer = setInterval(refresh, REFRESH_MS)
    return () => { cancelled = true; clearInterval(timer) }
  }, [machineId])

  const start = periods?.[0].from
  const end = periods?.at(-1).to
  const percent = (ms) => ((ms - start) / (end - start)) * 100

  const handleMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const at = start + ((e.clientX - rect.left) / rect.width) * (end - start)
    const tolerance = (HIT_PX / rect.width) * (end - start)
    const distance = (p) => Math.max(p.from - at, at - p.to, 0)
    const near = periods.filter((p) => !NORMAL.includes(p.activity) && distance(p) <= tolerance).sort((a, b) => distance(a) - distance(b))
    setHovered(near[0] ?? periods.find((p) => distance(p) === 0) ?? null)
  }

  let info = 'lädt…'
  if (periods === null) info = 'Historie nicht geladen'
  else if (periods) info = hovered ? describe(hovered, end) : summarize(periods)

  return (
    <div className="status-timeline">
      <div className="status-timeline-head">
        <span className="hud-chart-label">Status · letzte {HOURS} h</span>
        <span className={periods === null ? 'failed' : ''} role={periods === null ? 'alert' : undefined}>{info}</span>
      </div>
      <div
        className="status-timeline-bar"
        role="img"
        aria-label={`Status der letzten ${HOURS} Stunden: ${periods ? summarize(periods) : info}`}
        onPointerMove={periods ? handleMove : undefined}
        onPointerLeave={() => setHovered(null)}
      >
        {periods?.map((p) => (
          <i
            key={p.from}
            className={`${p.activity} ${p === hovered ? 'hovered' : ''}`}
            style={{ left: `min(${percent(p.from)}%, calc(100% - 4px))`, width: `${percent(p.to) - percent(p.from)}%` }}
          />
        ))}
      </div>
      <div className="status-timeline-axis">
        {periods && [0, 1, 2, 3].map((i) => <span key={i}>{clock(start + (i / 4) * (end - start))}</span>)}
        {periods && <span>jetzt</span>}
      </div>
    </div>
  )
}
