import { TransformNode, MeshBuilder, StandardMaterial, Color3 } from '@babylonjs/core'
import { buildStatue } from './buildStatue'
import { HALL } from './buildEnvironment'

// Von der Hallenmitte etwas zur Kamera gerückt, damit die Statusleiste keine Namen verdeckt
const CENTER = { x: (HALL.minX + HALL.maxX) / 2 - 3.5, z: (HALL.minZ + HALL.maxZ) / 2 + 3.5 }
const HOVER_HEIGHT = 7.2     // die Lichtkegel enden knapp über den Maschinen
const MIN_RADIUS = 10
const RADIUS_PER_PERSON = 0.6
const MOVE_RATE = 5          // Annäherung pro Sekunde, unabhängig von der Bildrate
const FADE_RATE = 6
const DIMMED = 0.12           // Sichtbarkeit von Statuen, die nicht zum Filter passen
const RAIL_ALPHA = 0.14
const RAIL_ALPHA_LIT = 0.95

/**
 * Crew-Kreis: schwebt über Halle und Maschinen, eine Statue pro Mitglied.
 * Dreht sich unabhängig von der Halle: turn() dreht nur den Kreis, orbitWith() gleicht
 * die Drehung der Kamera aus, sodass sich für den Betrachter nur die Halle dreht.
 */
export function createCrewArea(scene, options) {
  const ring = new TransformNode('crew-ring', scene)
  ring.position.set(CENTER.x, 0, CENTER.z)
  const statues = new Map() // member_id → { statue, x, z, phase, dim }, Positionen relativ zum Kreis
  let hidden = true
  let visibility = 0
  let matching = null // Set der member_ids, die zum Filter passen; null = alle
  let selected = null // member_id mit offenen Details
  let spotlight = null // member_id, deren Zuweisung gerade gezogen wird: alle anderen treten zurück

  // Schiene, die alle Statuen verbindet: der Griff zum Drehen. Die Greiffläche ist breiter als sichtbar.
  const railMat = new StandardMaterial('crew-rail-mat', scene)
  railMat.diffuseColor = Color3.Black()
  railMat.emissiveColor = new Color3(0.05, 0.8, 1)
  railMat.alpha = RAIL_ALPHA
  let rail = null
  let grip = null
  let railRadius = 0

  const buildRail = (radius) => {
    if (radius === railRadius) return
    railRadius = radius
    rail?.dispose()
    grip?.dispose()
    const band = (name, thickness) => {
      const mesh = MeshBuilder.CreateTorus(name, { diameter: radius * 2, thickness, tessellation: 96 }, scene)
      mesh.scaling.y = 0.12
      mesh.position.y = HOVER_HEIGHT + 0.1
      mesh.parent = ring
      return mesh
    }
    rail = band('crew-rail', 0.4)
    rail.material = railMat
    grip = band('crew-rail-grip', 2.6)
    grip.visibility = 0
    showRail()
  }
  const showRail = () => {
    if (!rail) return
    rail.visibility = visibility
    ;[rail, grip].forEach((mesh) => mesh.setEnabled(visibility > 0.01))
  }

  const turn = (angle) => { ring.rotation.y -= angle } // Winkel wie camera.alpha (x → z)

  return {
    setMembers(members) {
      const ids = new Set(members.map((m) => m.member_id))
      statues.forEach(({ statue }, id) => {
        if (ids.has(id)) return
        statue.dispose()
        statues.delete(id)
      })

      const radius = Math.max(MIN_RADIUS, members.length * RADIUS_PER_PERSON)
      buildRail(radius)
      members.forEach((m, i) => {
        const angle = (i / members.length) * Math.PI * 2
        const place = { x: Math.cos(angle) * radius, z: Math.sin(angle) * radius, phase: i * 0.6 }
        const entry = statues.get(m.member_id)
        if (entry) {
          entry.statue.update(m)
          Object.assign(entry, place)
          return
        }
        const statue = buildStatue(scene, m, options)
        statue.root.parent = ring
        statue.setVisibility(visibility)
        statue.root.position.set(place.x, HOVER_HEIGHT, place.z) // neu: direkt an seinen Platz
        statue.setSelected(m.member_id === selected)
        statues.set(m.member_id, { statue, dim: 1, ...place })
      })
    },

    setHidden(value) { hidden = value },
    /** Alle Statuen außer diesen abblenden (null = alle zeigen). */
    setMatching(ids) { matching = ids },
    setSelected(id) {
      selected = id
      statues.forEach(({ statue }, memberId) => statue.setSelected(memberId === id))
    },
    setSpotlight(id) { spotlight = id },
    isShown: () => !hidden,
    setLit(lit) { railMat.alpha = lit ? RAIL_ALPHA_LIT : RAIL_ALPHA },

    turn,

    orbitWith(angle, pivot) {
      const dx = ring.position.x - pivot.x
      const dz = ring.position.z - pivot.z
      ring.position.x = pivot.x + dx * Math.cos(angle) - dz * Math.sin(angle)
      ring.position.z = pivot.z + dx * Math.sin(angle) + dz * Math.cos(angle)
      turn(angle)
    },

    /** Richtung eines Punkts vom Mittelpunkt des Kreises aus. */
    angleOf: (point) => Math.atan2(point.z - ring.position.z, point.x - ring.position.x),

    isCrew: (mesh) => !!mesh && mesh.isDescendantOf(ring),
    isRail: (mesh) => !!mesh && (mesh === rail || mesh === grip),

    tick(dt, t) {
      const target = hidden ? 0 : 1
      if (visibility !== target) {
        visibility += (target - visibility) * (1 - Math.exp(-FADE_RATE * dt))
        if (Math.abs(target - visibility) < 0.01) visibility = target
        statues.forEach(({ statue, dim }) => statue.setVisibility(visibility * dim))
        showRail()
      }
      statues.forEach((entry, id) => {
        const lit = spotlight ? id === spotlight : !matching || matching.has(id)
        const dimTarget = lit ? 1 : DIMMED
        if (entry.dim === dimTarget) return
        entry.dim += (dimTarget - entry.dim) * (1 - Math.exp(-FADE_RATE * dt))
        if (Math.abs(dimTarget - entry.dim) < 0.01) entry.dim = dimTarget
        entry.statue.setVisibility(visibility * entry.dim)
      })
      const step = 1 - Math.exp(-MOVE_RATE * dt)
      statues.forEach(({ statue, x, z, phase }) => {
        const p = statue.root.position
        p.x += (x - p.x) * step
        p.z += (z - p.z) * step
        p.y = HOVER_HEIGHT + Math.sin(t * 1.4 + phase) * 0.18
      })
    },

    dispose() {
      statues.forEach(({ statue }) => statue.dispose())
      statues.clear()
      ring.dispose()
      railMat.dispose()
    },
  }
}
