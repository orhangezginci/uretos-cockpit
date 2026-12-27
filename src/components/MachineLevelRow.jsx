import React, { useEffect, useRef, useState } from 'react'
import { requirementBlock, setRequiredLevel } from '../services/crewAssignments'

const LEVELS = [1, 2, 3, 4]

/**
 * Zeile „Freigabe ab“ in der Maschinen-Karte. In der fixierten Karte direkt änderbar:
 * Klick auf den Wert zeigt die Stufen, Klick auf eine Stufe speichert.
 */
export default function MachineLevelRow({ tenantId, machineId, crewData, editable, onSaved }) {
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(null) // Stufe, die gerade gespeichert wird
  const [message, setMessage] = useState(null)
  const rowRef = useRef(null)
  const wasEditing = useRef(false)

  const level = crewData.requirements.find((r) => r.machine_id === machineId)?.min_clearance_level ?? 1

  // Tastatur: Fokus auf die aktuelle Stufe, danach zurück auf den Wert
  useEffect(() => {
    if (editing) rowRef.current?.querySelector('[aria-pressed="true"]')?.focus()
    else if (wasEditing.current) rowRef.current?.querySelector('button')?.focus()
    wasEditing.current = editing
  }, [editing])

  const close = () => { setEditing(false); setMessage(null) }

  const choose = async (next) => {
    if (saving) return
    if (next === level) { close(); return }
    const block = requirementBlock(machineId, next, crewData)
    if (block) { setMessage(block); return }
    setSaving(next)
    setMessage(null)
    let error = null
    try {
      await setRequiredLevel(tenantId, machineId, next)
    } catch (err) {
      error = err.message
    }
    await onSaved() // bestätigten Stand holen, auch nach einer Ablehnung
    setSaving(null)
    if (error) setMessage(error)
    else close()
  }

  const handleKeyDown = (e) => {
    if (e.key !== 'Escape' || !editing) return
    e.stopPropagation() // nur die Auswahl schließen, nicht die Karte
    if (!saving) close()
  }

  let value = '…'
  if (crewData.loaded) {
    if (!editable) value = `Level ${level}`
    else if (!editing) {
      value = (
        <button className="mc-level-value" title="Freigabe ändern" onClick={() => setEditing(true)}>
          Level {level} <span aria-hidden="true">✎</span>
        </button>
      )
    } else {
      value = (
        <span className="mc-levels" role="group" aria-label="Freigabe ab Level" aria-busy={!!saving}>
          {LEVELS.map((l) => {
            const block = requirementBlock(machineId, l, crewData)
            return (
              <button
                key={l}
                className={`${l === (saving ?? level) ? 'active' : ''} ${block ? 'blocked' : ''}`}
                aria-pressed={l === level}
                aria-disabled={!!block || !!saving}
                aria-label={`Level ${l}`}
                title={block ?? `Level ${l}`}
                onClick={() => choose(l)}
              >
                {l}
              </button>
            )
          })}
          <button className="mc-level-cancel" aria-label="Abbrechen" onClick={() => !saving && close()}>×</button>
        </span>
      )
    }
  }

  return (
    <div ref={rowRef} onKeyDown={handleKeyDown} onDoubleClick={(e) => editable && e.stopPropagation()}>
      <div className="mc-row mc-level-row"><span>Freigabe ab</span><span>{value}</span></div>
      {editable && message && <div className="mc-level-message" role="alert">{message}</div>}
    </div>
  )
}
