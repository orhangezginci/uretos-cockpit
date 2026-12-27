import { MeshBuilder, Mesh, Vector3, Color3, StandardMaterial } from '@babylonjs/core'
import { GRID_CELL } from './buildEnvironment'

const VEIN_Y = 0.04          // knapp über der Bodenplatte (Boden liegt bei y ≈ 0)
const CORNER_RADIUS = 0.6
const CHEV_SPACING = 1.7
const FAR_ROWS = 2.5          // ab diesem Abstand (in Zellen) steht eine andere Reihe dazwischen

function roundedPath(points, radius, segments = 6) {
  if (points.length < 3) return points
  const out = [points[0]]
  for (let i = 1; i < points.length - 1; i++) {
    const prev = points[i - 1], curr = points[i], next = points[i + 1]
    const dIn = curr.subtract(prev), lIn = dIn.length()
    const dOut = next.subtract(curr), lOut = dOut.length()
    if (lIn < 1e-4 || lOut < 1e-4) { out.push(curr); continue }
    dIn.normalize(); dOut.normalize()
    const r = Math.min(radius, lIn / 2, lOut / 2)
    const a = curr.subtract(dIn.scale(r)), b = curr.add(dOut.scale(r))
    out.push(a)
    for (let s = 1; s < segments; s++) {
      const t = s / segments
      out.push(a.scale((1 - t) * (1 - t)).add(curr.scale(2 * (1 - t) * t)).add(b.scale(t * t)))
    }
    out.push(b)
  }
  out.push(points[points.length - 1])
  return out
}

/**
 * Leuchtende Datenlinie von der Connector-Box zur Maschine (Cyan, runde Ecken, Chevrons >>).
 * branchIndex: Nummer der Maschine an dieser Box → versetzt den Abzweig, damit Linien nicht übereinanderliegen.
 */
export function drawFloorVein(scene, machineId, from, to, branchIndex = 0) {
  const dirZ = Math.sign(to.z - from.z) || 1
  const distZ = Math.abs(to.z - from.z)
  // Hintere Reihen: durch die Gasse vor der Box und erst direkt vor der Maschine abzweigen,
  // damit die Linie nicht unter den Maschinen davor verläuft
  const peelDist = distZ > FAR_ROWS * GRID_CELL
    ? distZ - GRID_CELL
    : Math.min(0.9 + branchIndex * 0.7, Math.max(1.1, distZ * 0.7))
  const peelZ = from.z + dirZ * peelDist

  let waypoints
  if (distZ < 1.6) {
    // Maschine steht (fast) neben der Box → gerade Linie
    const ex = to.x - from.x, ez = to.z - from.z
    const l = Math.hypot(ex, ez) || 1
    waypoints = [
      new Vector3(from.x, VEIN_Y, from.z),
      new Vector3(from.x + (ex / l) * 0.25, VEIN_Y, from.z + (ez / l) * 0.25),
      new Vector3(to.x, VEIN_Y, to.z),
    ]
  } else {
    waypoints = [
      new Vector3(from.x, VEIN_Y, from.z),
      new Vector3(from.x, VEIN_Y, from.z + dirZ * 0.25),
      new Vector3(from.x, VEIN_Y, peelZ),
      new Vector3(to.x, VEIN_Y, peelZ),
      new Vector3(to.x, VEIN_Y, to.z),
    ]
  }

  const path = roundedPath(waypoints, CORNER_RADIUS)
  const vena = MeshBuilder.CreateTube(`floor-vena-${machineId}`,
    { path, radius: 0.03, tessellation: 8, cap: 0 }, scene)
  vena.metadata = { path } // für die Datenpakete im Leitstand-Modus
  const venaMat = new StandardMaterial(`vena-mat-${machineId}`, scene)
  venaMat.diffuseColor = new Color3(0.02, 0.2, 0.3)
  venaMat.emissiveColor = new Color3(0.02, 0.2, 0.3)
  venaMat.specularColor = Color3.Black()
  vena.material = venaMat
  vena.isPickable = false

  let chevMat = scene.getMaterialByName('floor-chevron-mat')
  if (!chevMat) {
    chevMat = new StandardMaterial('floor-chevron-mat', scene)
    chevMat.diffuseColor = new Color3(0.1, 0.5, 0.6)
    chevMat.emissiveColor = new Color3(0.12, 0.38, 0.48)
    chevMat.specularColor = Color3.Black()
    chevMat.disableLighting = true
  }

  const parts = []
  for (let i = 1; i < waypoints.length - 1; i++) {
    const a = waypoints[i], b = waypoints[i + 1]
    const dx = b.x - a.x, dz = b.z - a.z
    const len = Math.hypot(dx, dz)
    if (len < 1e-3) continue
    const ux = dx / len, uz = dz / len
    const usableEnd = i === waypoints.length - 2 ? len - 1.9 : len - 0.7 // letzte 1.9 liegen unter der Maschine
    const rotY = Math.atan2(-uz, ux)
    for (let t = 0.7; t <= usableEnd; t += CHEV_SPACING) {
      const px = a.x + ux * t, pz = a.z + uz * t
      ;[1, -1].forEach((side) => {
        const arm = MeshBuilder.CreateBox('chev-arm', { width: 0.42, height: 0.012, depth: 0.09 }, scene)
        arm.position.set(px - ux * 0.14 - uz * 0.14 * side, 0.08, pz - uz * 0.14 + ux * 0.14 * side)
        arm.rotation.y = rotY + (side === 1 ? Math.PI / 4 : -Math.PI / 4)
        parts.push(arm)
      })
    }
  }
  if (parts.length) {
    const chev = Mesh.MergeMeshes(parts, true, true, undefined, false, true)
    if (chev) { chev.material = chevMat; chev.isPickable = false; chev.parent = vena }
  }
  return vena
}
