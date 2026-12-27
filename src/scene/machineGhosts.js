import { Vector3 } from '@babylonjs/core'
import { buildStatue } from './buildStatue'

const SCALE = 0.75
const PER_ROW = 4
const FIRST = { x: -0.4, z: 2.1 }   // vor der Maschine, links vom Bedienpult
const STEP = 1.3
const LABEL_HEIGHT = 2.95           // Namensschild über dem Boden
const LABEL_GAP = 1.05              // Abstand der Namen einer Maschine, senkrecht im Bild
const FLOAT = { height: 0.2, sway: 0.09, speed: 1.3 } // schweben sanft über dem Boden
const MOVE_RATE = 5
const FADE_RATE = 6
const DIMMED = 0.12

const keyOf = (memberId, machineId) => `${memberId}|${machineId}`

/**
 * Geisterstatuen: zeigen an jeder Maschine, wer ihr zugewiesen ist. Die Person selbst bleibt im
 * Crew-Kreis. `getMachineMesh(id)` liefert das Mesh oder undefined, solange die Maschine noch fehlt.
 */
export function createMachineGhosts(scene, options, getMachineMesh) {
  const ghosts = new Map() // key → { statue, memberId, machineId, slot, placed, level }
  let hidden = true
  let visibility = 0
  let matching = null
  let selected = null // member_id mit offenen Details
  let time = 0
  let lifted = null // key der Statue, die gerade gezogen wird

  const place = (machineId, slot) => {
    const mesh = getMachineMesh(machineId)
    if (!mesh) return null
    return {
      x: mesh.position.x + FIRST.x - (slot % PER_ROW) * STEP,
      z: mesh.position.z + FIRST.z + Math.floor(slot / PER_ROW) * STEP,
    }
  }
  const build = (member) => {
    const statue = buildStatue(scene, member, { ...options, ghost: true })
    statue.root.scaling.setAll(SCALE)
    statue.setLabelHeight(LABEL_HEIGHT / SCALE)
    return statue
  }

  // Namen einer Maschine so anheben, dass sie sich aus der aktuellen Blickrichtung nicht überdecken
  const stackLabels = () => {
    const up = scene.activeCamera.getDirection(Vector3.Up())
    const upY = Math.max(0.4, up.y)
    const last = {} // machineId → Höhe des zuletzt gesetzten Schilds im Bild
    ghosts.forEach(({ statue, machineId, level }) => {
      if (level === 0) return
      const { x, z } = statue.root.position
      const ground = x * up.x + z * up.z
      const inView = Math.max(ground + LABEL_HEIGHT * upY, (last[machineId] ?? -Infinity) + LABEL_GAP)
      last[machineId] = inView
      statue.setLabelHeight((inView - ground) / upY / SCALE)
    })
  }

  return {
    setMembers(members) {
      const wanted = new Map()
      members.forEach((member) => member.machine_ids?.forEach((machineId) => {
        wanted.set(keyOf(member.member_id, machineId), { member, machineId })
      }))
      ghosts.forEach(({ statue }, key) => {
        if (wanted.has(key)) return
        statue.dispose()
        ghosts.delete(key)
      })
      wanted.forEach(({ member, machineId }, key) => {
        const entry = ghosts.get(key)
        if (entry) { entry.statue.update(member); return }
        const statue = build(member)
        statue.root.metadata.assignedTo = machineId
        statue.setSelected(member.member_id === selected)
        statue.setVisibility(0)
        ghosts.set(key, { statue, memberId: member.member_id, machineId, slot: 0, placed: false, level: 0 })
      })
      // Neue stellen sich hinten an, nach dem Lösen rücken die übrigen auf
      const count = {}
      ghosts.forEach((entry) => {
        entry.slot = count[entry.machineId] ?? 0
        count[entry.machineId] = entry.slot + 1
      })
    },

    setHidden(value) { hidden = value },
    setMatching(ids) { matching = ids },
    setSelected(id) {
      selected = id
      ghosts.forEach(({ statue, memberId }) => statue.setSelected(memberId === id))
    },

    /** Diese Zuweisung ausblenden, solange ihre Statue gezogen wird (ohne Angabe: wieder zeigen). */
    lift(memberId, machineId) { lifted = memberId ? keyOf(memberId, machineId) : null },

    /** Bewegliche Statue zum Ziehen; sie rastet am nächsten freien Platz der Maschine ein. */
    createPreview(member) {
      const statue = build(member)
      statue.setVisibility(0)
      return {
        moveTo(point) {
          statue.setVisibility(point ? 1 : 0)
          if (point) statue.root.position.set(point.x, FLOAT.height, point.z)
        },
        snapTo(machineId) {
          const own = ghosts.get(keyOf(member.member_id, machineId))
          const slot = own ? own.slot : [...ghosts.values()].filter((g) => g.machineId === machineId).length
          this.moveTo(place(machineId, slot))
        },
        dispose: statue.dispose,
      }
    },

    tick(dt) {
      time += dt
      visibility += ((hidden ? 0 : 1) - visibility) * (1 - Math.exp(-FADE_RATE * dt))
      if (hidden && visibility < 0.01) visibility = 0
      if (!hidden && visibility > 0.99) visibility = 1
      const step = 1 - Math.exp(-MOVE_RATE * dt)
      ghosts.forEach((entry, key) => {
        const target = place(entry.machineId, entry.slot)
        const dim = !matching || matching.has(entry.memberId) ? 1 : DIMMED
        const level = !target || key === lifted ? 0 : visibility * dim
        if (level !== entry.level) {
          entry.level = level
          entry.statue.setVisibility(level)
        }
        if (!target) return
        const p = entry.statue.root.position
        const rate = entry.placed ? step : 1
        entry.placed = true
        p.x += (target.x - p.x) * rate
        p.z += (target.z - p.z) * rate
        p.y = FLOAT.height + Math.sin(time * FLOAT.speed + entry.slot * 1.7) * FLOAT.sway
      })
      if (visibility > 0) stackLabels()
    },

    dispose() {
      ghosts.forEach(({ statue }) => statue.dispose())
      ghosts.clear()
    },
  }
}
