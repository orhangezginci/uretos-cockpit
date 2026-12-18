import { MeshBuilder, Color3, StandardMaterial } from '@babylonjs/core'

export function buildConnectorBox(scene, boxId, x, z) {
  const footprint = 2.2, height = 0.42
  const box = MeshBuilder.CreateBox(`connector-${boxId}`, { width: footprint, height, depth: footprint }, scene)
  box.position.set(x, height / 2, z)

  const mat = new StandardMaterial(`box-mat-${boxId}`, scene)
  mat.diffuseColor = new Color3(0.12, 0.14, 0.18)
  mat.specularColor = new Color3(0.3, 0.32, 0.36)
  mat.specularPower = 48
  box.material = mat

  // Dünner Cyan-Rand auf der Deckfläche (wie die Plattenkanten im Mockup)
  const trimSize = footprint - 0.18
  const trim = MeshBuilder.CreateBox(`box-trim-${boxId}`, { width: trimSize, height: 0.035, depth: trimSize }, scene)
  trim.position.y = height / 2 + 0.018
  const trimMat = new StandardMaterial(`box-trim-mat-${boxId}`, scene)
  trimMat.diffuseColor = new Color3(0.05, 0.14, 0.2)
  trimMat.emissiveColor = new Color3(0.015, 0.09, 0.14)
  trimMat.specularColor = Color3.Black()
  trim.material = trimMat
  trim.isPickable = false
  trim.parent = box

  // LED-Streifen auf der Box
  const led = MeshBuilder.CreateBox(`box-led-${boxId}`, { width: footprint * 0.6, height: 0.06, depth: 0.08 }, scene)
  led.position.set(0, height / 2 + 0.05, footprint / 2 - 0.12)
  const ledMat = new StandardMaterial(`box-led-mat-${boxId}`, scene)
  ledMat.diffuseColor = new Color3(0.09, 0.42, 0.19)
  ledMat.emissiveColor = new Color3(0.06, 0.3, 0.13)
  ledMat.specularColor = Color3.Black()
  led.material = ledMat
  led.isPickable = false
  led.parent = box

  return box
}
