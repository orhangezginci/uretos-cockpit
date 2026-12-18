import { MeshBuilder, StandardMaterial, DynamicTexture } from '@babylonjs/core'
import { cellToWorld } from './layoutGrid'

function makeTileMaterial(scene, name, [r, g, b]) {
  const size = 128
  const tex = new DynamicTexture(`${name}-tex`, { width: size, height: size }, scene, true)
  const ctx = tex.getContext()
  ctx.clearRect(0, 0, size, size)
  ctx.fillStyle = `rgba(${r},${g},${b},0.16)`
  ctx.fillRect(0, 0, size, size)
  ctx.strokeStyle = `rgba(${r},${g},${b},0.75)`
  ctx.lineWidth = 4
  ctx.strokeRect(4, 4, size - 8, size - 8)
  ctx.lineWidth = 9 // kräftigere Ecken
  const a = 26
  ctx.beginPath()
  ;[[4, 4, 1, 1], [size - 4, 4, -1, 1], [4, size - 4, 1, -1], [size - 4, size - 4, -1, -1]].forEach(([x, y, dx, dy]) => {
    ctx.moveTo(x + dx * a, y); ctx.lineTo(x, y); ctx.lineTo(x, y + dy * a)
  })
  ctx.stroke()
  tex.hasAlpha = true
  tex.update()

  const mat = new StandardMaterial(name, scene)
  mat.diffuseTexture = tex
  mat.emissiveTexture = tex
  mat.opacityTexture = tex
  mat.disableLighting = true
  mat.backFaceCulling = false
  return mat
}

/**
 * Bodenkachel-Highlight. show(cells, ok): cells = [[col,row], …] (erste = Hauptzelle).
 * ok=true → Cyan (Zelle frei), ok=false → Rot (belegt / außerhalb).
 */
export function createTileHighlight(scene, cellSize, count = 2) {
  const okMat = makeTileMaterial(scene, 'tile-ok', [40, 200, 240])
  const badMat = makeTileMaterial(scene, 'tile-bad', [240, 70, 70])

  const meshes = Array.from({ length: count }, (_, i) => {
    const m = MeshBuilder.CreateGround(`tile-highlight-${i}`, { width: cellSize - 0.15, height: cellSize - 0.15 }, scene)
    m.position.y = 0.025
    m.isPickable = false
    m.setEnabled(false)
    return m
  })

  return {
    meshes,
    show(cells, ok) {
      meshes.forEach((m, i) => {
        const cell = cells[i]
        if (!cell) { m.setEnabled(false); return }
        const w = cellToWorld(cell[0], cell[1])
        m.position.x = w.x
        m.position.z = w.z
        m.material = ok ? okMat : badMat
        m.visibility = i === 0 ? 1 : 0.55 // Nebenzelle (Späneförderer) dezenter
        m.setEnabled(true)
      })
    },
    hide() { meshes.forEach((m) => m.setEnabled(false)) },
  }
}
