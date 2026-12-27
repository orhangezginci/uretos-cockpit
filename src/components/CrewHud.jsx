import React from 'react'
import { CREW_FILTERS } from '../services/crewFilter'

const LEVELS = [1, 2, 3, 4]

/** Detailansicht eines Crew-Mitglieds, nur zum Lesen. Bearbeitet wird im Crew-Modul. */
export default function CrewHud({ member, roleName, machineNames, onClose }) {
  const zone = CREW_FILTERS.find((f) => f.key === (member.zone || 'available'))
  const skills = member.skills || []
  return (
    <aside className="crew-hud" aria-label={`Details zu ${member.name}`}>
      <div className="mc-head">
        <strong className="mc-name" title={member.name}>{member.name}</strong>
        <button className="mc-close" onClick={onClose} aria-label="Details schließen">×</button>
      </div>
      <div className="crew-hud-role">{roleName}</div>

      <div className="mc-rows">
        <div className="mc-row">
          <span>Status</span>
          <span className="crew-hud-zone">
            <span className="crew-chip-dot" style={{ background: zone?.color }} />{zone?.label ?? member.zone}
          </span>
        </div>
        <div className="mc-row">
          <span>Freigabe</span>
          <span className="crew-hud-level">
            {LEVELS.map((l) => <i key={l} className={l <= member.clearance_level ? 'on' : ''} />)}
            Level {member.clearance_level}
          </span>
        </div>
        {member.focus && <div className="mc-row"><span>Schwerpunkt</span><span>{member.focus}</span></div>}
        {member.zone === 'training' && <div className="mc-row"><span>Fortschritt</span><span>{member.progress ?? 0} %</span></div>}
        <div className="mc-row"><span>ID</span><span>{member.member_id}</span></div>
      </div>

      <div className="crew-hud-title">Skills</div>
      {skills.length > 0
        ? <div className="crew-hud-tags">{skills.map((s) => <span key={s}>{s}</span>)}</div>
        : <div className="crew-hud-empty">Keine hinterlegt</div>}

      <div className="crew-hud-title">Maschinen ({machineNames.length})</div>
      {machineNames.length > 0
        ? <ul className="crew-hud-machines">{machineNames.map(({ id, name }) => <li key={id}>{name}</li>)}</ul>
        : <div className="crew-hud-empty">Noch nicht zugewiesen</div>}
      <div className="mc-hint">
        Statue auf eine Maschine ziehen: zuweisen{machineNames.length > 0 && ' · Geist wegziehen: lösen'}
      </div>
    </aside>
  )
}
