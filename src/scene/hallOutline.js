import { MeshBuilder, StandardMaterial, Color3 } from '@babylonjs/core'
import { HALL } from './buildEnvironment'

const THICKNESS = 0.22

/** Leuchtender Hallenrand: zeigt, dass Ziehen gerade die Halle dreht. */
export function createHallOutline(scene) {
  const material = new StandardMaterial('hall-outline-mat', scene)
  material.diffuseColor = Color3.Black()
  material.emissiveColor = new Color3(0.05, 0.8, 1)

  const width = HALL.maxX - HALL.minX
  const depth = HALL.maxZ - HALL.minZ
  const cx = (HALL.minX + HALL.maxX) / 2
  const cz = (HALL.minZ + HALL.maxZ) / 2
  const bars = [
    [width, THICKNESS, cx, HALL.minZ], [width, THICKNESS, cx, HALL.maxZ],
    [THICKNESS, depth, HALL.minX, cz], [THICKNESS, depth, HALL.maxX, cz],
  ].map(([w, d, x, z], i) => {
    const bar = MeshBuilder.CreateBox(`hall-outline-${i}`, { width: w, height: 0.1, depth: d }, scene)
    bar.position.set(x, 0.06, z)
    bar.material = material
    bar.isPickable = false
    bar.setEnabled(false)
    return bar
  })

  return { setLit: (lit) => bars.forEach((bar) => bar.setEnabled(lit)) }
}
