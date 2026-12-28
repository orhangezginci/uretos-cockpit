import React from 'react'
import { activityOf, normalizeMachine } from '../services/machineInfo'

// Reihenfolge der Anzeige; Texte für [eine, mehrere] Maschinen
const GROUPS = [
  ['error', 'Störung', 'Störungen'],
  ['warning', 'Warnung', 'Warnungen'],
  ['offline', 'offline', 'offline'],
  ['unknown', 'ohne Status', 'ohne Status'],
  ['ok', 'produziert', 'produzieren'],
  ['setup', 'wird gerüstet', 'werden gerüstet'],
  ['idle', 'steht', 'stehen'],
]

/** Wie viele Maschinen gerade was tun, in den Farben der Halle. Jede Maschine zählt genau einmal. */
export default function HallSummary({ machines }) {
  const count = {}
  machines.forEach((m) => {
    const activity = activityOf(normalizeMachine(m))
    count[activity] = (count[activity] || 0) + 1
  })
  return (
    <span className="hall-summary">
      {GROUPS.filter(([key]) => count[key]).map(([key, one, many]) => (
        <span key={key} className={key}><b>{count[key]}</b> {count[key] === 1 ? one : many}</span>
      ))}
    </span>
  )
}
