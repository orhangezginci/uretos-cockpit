import { MeshBuilder, StandardMaterial, DynamicTexture, Color3 } from '@babylonjs/core'
import { GRID_CELL } from './buildEnvironment'

// Leuchtender Rahmen auf der Stellfläche einer Maschine: aus der Ferne sichtbar, wo es klemmt oder steht.
// Produziert eine Maschine (oder fehlen Daten), bleibt der Boden dunkel, damit nur Auffälliges leuchtet.
const LIGHTS = {
  error: { color: new Color3(1.0, 0.16, 0.14), alpha: (t) => 0.7 + 0.3 * Math.sin(t * 5) },
  warning: { color: new Color3(1.0, 0.66, 0.08), alpha: (t) => 0.7 + 0.15 * Math.sin(t * 2) },
  setup: { color: new Color3(0.2, 0.42, 1.0), alpha: () => 0.75 },
  idle: { color: new Color3(0.75, 0.8, 0.88), alpha: () => 0.3 },
}

const W = 512, H = 256
const textures = new WeakMap() // eine Textur je Szene, die Farbe kommt aus dem Material

function frameTexture(scene) {
  if (textures.has(scene)) return textures.get(scene)
  const tex = new DynamicTexture('floor-light-tex', { width: W, height: H }, scene, true)
  const ctx = tex.getContext()
  ctx.clearRect(0, 0, W, H)
  const path = (inset, r) => {
    const x1 = W - inset, y1 = H - inset
    ctx.beginPath()
    ctx.moveTo(inset + r, inset)
    ctx.arcTo(x1, inset, x1, y1, r)
    ctx.arcTo(x1, y1, inset, y1, r)
    ctx.arcTo(inset, y1, inset, inset, r)
    ctx.arcTo(inset, inset, x1, inset, r)
    ctx.closePath()
  }
  path(20, 26)
  // Weicher Schein: von breit und zart nach schmal und kräftig
  ;[[30, 0.1], [20, 0.18], [10, 1]].forEach(([width, a]) => {
    ctx.lineWidth = width
    ctx.strokeStyle = `rgba(255,255,255,${a})`
    ctx.stroke()
  })
  tex.hasAlpha = true
  tex.update()
  textures.set(scene, tex)
  return tex
}

/** Rahmen unter Maschine und Späneförderer (Zelle der Maschine und die links daneben). */
export function createFloorLight(scene, machineId, parent) {
  const mat = new StandardMaterial(`${machineId}-floor-light-mat`, scene)
  mat.opacityTexture = frameTexture(scene)
  mat.diffuseColor = Color3.Black()
  mat.specularColor = Color3.Black()
  mat.disableLighting = true

  const mesh = MeshBuilder.CreateGround(`${machineId}-floor-light`, { width: 2 * GRID_CELL - 0.1, height: GRID_CELL - 0.1 }, scene)
  mesh.material = mat
  mesh.parent = parent
  mesh.position.set(-GRID_CELL / 2, 0.012, 0)
  mesh.isPickable = false
  mesh.metadata = { decor: true } // nicht anklickbar, wirft keinen Schatten
  mesh.setEnabled(false)
  // Der GlowLayer beachtet mesh.visibility nicht: im Leitstand soll das Licht mit der Maschine abdunkeln
  scene.effectLayers?.forEach((layer) => layer.addExcludedMesh?.(mesh))

  let light = null
  return {
    set(status) {
      light = LIGHTS[status] || null
      mesh.setEnabled(!!light)
      if (light) mat.emissiveColor = light.color
    },
    tick(t) { if (light) mat.alpha = light.alpha(t) },
  }
}
