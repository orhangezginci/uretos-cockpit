import { MeshBuilder, Mesh, StandardMaterial, Color3, DynamicTexture, TransformNode, VertexBuffer } from '@babylonjs/core'
import { createGhostMaterial, createAuraMaterial } from './ghostMaterial'

// Statusring am Sockel, gleiche Farben wie im Crew-Cockpit
const ZONE_COLORS = { available: '#2F80ED', station: '#22C55E', training: '#E59A2B' }

const RING_BRIGHTNESS = 0.75
const GHOST_BODY_SCALE = 1.35 // größer als der Körper im Crew-Kreis, weil der Sockel fehlt
const GHOST_RING_OPACITY = 0.3
const GHOST_LABEL_OPACITY = 0.8
const GHOST_LABEL_SCALE = 1.5 // gleicht die kleinere Statue aus
const SPIKE = { width: 0.34, length: 2.2, alpha: 0.22 }

const cache = new WeakMap()

// Geometrie und Materialien gibt es einmal pro Szene, jede Statue klont sie
function getParts(scene) {
  if (cache.has(scene)) return cache.get(scene)

  const statueMat = new StandardMaterial('statue-mat', scene)
  statueMat.diffuseColor = new Color3(0.32, 0.44, 0.52)
  statueMat.specularColor = new Color3(0.45, 0.58, 0.68)
  const plinthMat = new StandardMaterial('statue-plinth-mat', scene)
  plinthMat.diffuseColor = new Color3(0.07, 0.11, 0.14)

  const cyl = (diameterTop, diameterBottom, height, tessellation, x, y) => {
    const m = MeshBuilder.CreateCylinder('statue-part', { diameterTop, diameterBottom, height, tessellation }, scene)
    m.position.set(x, y, 0)
    return m
  }
  const template = (name, meshes, material) => {
    const merged = Mesh.MergeMeshes(meshes, true)
    merged.name = name
    merged.material = material
    merged.isPickable = false
    merged.setEnabled(false)
    return merged
  }

  const pelvis = MeshBuilder.CreateBox('statue-part', { width: 0.38, height: 0.16, depth: 0.22 }, scene)
  pelvis.position.y = 1.06
  const torso = cyl(0.56, 0.36, 0.54, 14, 0, 1.38)
  torso.scaling.z = 0.58
  const head = MeshBuilder.CreateSphere('statue-part', { diameterX: 0.26, diameterY: 0.32, diameterZ: 0.28, segments: 14 }, scene)
  head.position.y = 1.94
  const ring = MeshBuilder.CreateTorus('statue-part', { diameter: 1.46, thickness: 0.06, tessellation: 36 }, scene)
  ring.position.y = 0.21

  // Schmaler, farbloser Lichtstrahl unter der Statue, läuft nach unten ins Durchsichtige aus
  const spike = MeshBuilder.CreateCylinder('statue-part', { diameterTop: SPIKE.width, diameterBottom: 0.02, height: SPIKE.length, tessellation: 12, cap: Mesh.NO_CAP }, scene)
  spike.position.y = -SPIKE.length / 2
  const spikeMat = new StandardMaterial('statue-spike-mat', scene)
  spikeMat.diffuseColor = Color3.Black()
  spikeMat.specularColor = Color3.Black()
  spikeMat.emissiveColor = new Color3(0.62, 0.78, 0.86)
  spikeMat.backFaceCulling = false

  const ringMats = Object.fromEntries(Object.entries(ZONE_COLORS).map(([zone, hex]) => {
    const m = new StandardMaterial(`statue-ring-${zone}`, scene)
    m.diffuseColor = Color3.Black()
    m.emissiveColor = Color3.FromHexString(hex).scale(RING_BRIGHTNESS)
    return [zone, m]
  }))

  const parts = {
    body: template('statue-body', [cyl(0.16, 0.12, 0.62, 12, -0.12, 0.72), cyl(0.16, 0.12, 0.62, 12, 0.12, 0.72), pelvis, torso, head], statueMat),
    plinth: template('statue-plinth', [cyl(1.48, 1.66, 0.2, 32, 0, 0.1), cyl(1.18, 1.32, 0.22, 32, 0, 0.31)], plinthMat),
    ring: template('statue-ring', [ring], ringMats.available),
    spike: template('statue-spike', [spike], spikeMat),
    ringMats,
    ghostMat: createGhostMaterial(scene),
    auraMat: createAuraMaterial(scene),
  }
  const heights = parts.spike.getVerticesData(VertexBuffer.PositionKind).filter((_, i) => i % 3 === 1)
  parts.spike.setVerticesData(VertexBuffer.ColorKind, heights.flatMap((y) => [1, 1, 1, SPIKE.alpha * (1 + y / SPIKE.length)]))
  parts.spike.hasVertexAlpha = true
  cache.set(scene, parts)
  return parts
}

// Name auf das Schild zeichnen, lange Namen werden verkleinert
function drawName(texture, name, selected) {
  const ctx = texture.getContext()
  const { width, height } = texture.getSize()
  ctx.clearRect(0, 0, width, height)
  let size = 66
  do {
    ctx.font = `600 ${size}px sans-serif`
    size -= 2
  } while (ctx.measureText(name).width > width - 40 && size > 40)
  const boxWidth = Math.min(width, ctx.measureText(name).width + 40)
  ctx.fillStyle = 'rgba(8, 13, 17, 0.82)'
  ctx.fillRect((width - boxWidth) / 2, 12, boxWidth, height - 24)
  ctx.fillStyle = selected ? '#0ce9ff' : '#c4d2da'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(name, width / 2, height / 2, width - 40)
  texture.update()
}

/** Mitglied, zu dessen Statue das Mesh gehört: { memberId, assignedTo? } oder null. */
export function statueInfoOf(node) {
  while (node) {
    if (node.metadata?.memberId) return node.metadata
    node = node.parent
  }
  return null
}

/**
 * Statue eines Crew-Mitglieds mit Namensschild; `glowLayer` lässt Schild und Lichtkegel aus.
 * `ghost`: durchscheinender Umriss ohne Sockel, Lichtkegel und Schatten (steht für eine Zuweisung).
 */
export function buildStatue(scene, member, { shadowGenerator, glowLayer, ghost = false } = {}) {
  const id = member.member_id
  const parts = getParts(scene)
  const root = new TransformNode(`statue-${id}`, scene)
  root.metadata = { memberId: id }

  const add = (template, name) => {
    const mesh = template.clone(`statue-${id}-${name}`, root)
    mesh.setEnabled(true)
    return mesh
  }
  const body = add(parts.body, 'body')
  const plinth = add(parts.plinth, 'plinth')
  const ring = add(parts.ring, 'ring')
  const spike = ghost ? null : add(parts.spike, 'spike')
  let aura = null
  if (ghost) {
    body.material = parts.ghostMat
    body.scaling.setAll(GHOST_BODY_SCALE)
    aura = MeshBuilder.CreatePlane(`statue-${id}-aura`, { width: 2.6, height: 3.8 }, scene)
    aura.material = parts.auraMat
    aura.position.y = 1.8
    aura.parent = root
    aura.billboardMode = TransformNode.BILLBOARDMODE_ALL
    aura.isPickable = false
    aura.alphaIndex = 0 // hinter Körper und Schild zeichnen
    plinth.visibility = 0 // nur noch Greiffläche
  }
  ;[body, plinth, ring].forEach((mesh) => { mesh.isPickable = true }) // zum Greifen, Lichtkegel nicht
  if (!ghost) [body, plinth].forEach((mesh) => shadowGenerator?.addShadowCaster(mesh))

  const label = MeshBuilder.CreatePlane(`statue-${id}-label`, { width: 4.4, height: 0.91 }, scene)
  label.position.y = 2.75
  label.parent = root
  if (ghost) label.scaling.setAll(GHOST_LABEL_SCALE)
  label.billboardMode = TransformNode.BILLBOARDMODE_ALL
  const texture = new DynamicTexture(`statue-${id}-label-tex`, { width: 512, height: 106 }, scene, true)
  texture.hasAlpha = true
  const labelMat = new StandardMaterial(`statue-${id}-label-mat`, scene)
  labelMat.emissiveTexture = texture
  labelMat.opacityTexture = texture
  labelMat.disableLighting = true
  labelMat.backFaceCulling = false
  label.material = labelMat
  const unlit = ghost ? [label, body, plinth, aura] : [label, spike]
  unlit.forEach((mesh) => glowLayer?.addExcludedMesh(mesh))

  // Der GlowLayer beachtet mesh.visibility nicht: abgeblendete Ringe sollen nicht weiterleuchten
  let ringGlows = true
  const setRingGlow = (on) => {
    if (!glowLayer || on === ringGlows) return
    ringGlows = on
    if (on) glowLayer.removeExcludedMesh(ring)
    else glowLayer.addExcludedMesh(ring)
  }

  let shownName = null
  let selected = false
  const update = (m) => {
    ring.material = parts.ringMats[m.zone] || parts.ringMats.available
    if (m.name !== shownName) {
      shownName = m.name
      drawName(texture, m.name, selected)
    }
  }
  update(member)

  return {
    root,
    update,
    /** Name hervorheben, solange die Details dieser Person offen sind. */
    setSelected(value) {
      if (value === selected) return
      selected = value
      drawName(texture, shownName, selected)
    },
    setLabelHeight(y) { label.position.y = y },
    setVisibility(v) {
      root.setEnabled(v > 0.01)
      setRingGlow(!ghost && v > 0.5)
      body.visibility = v
      if (ghost) {
        aura.visibility = v
        ring.visibility = v * GHOST_RING_OPACITY
        label.visibility = v * GHOST_LABEL_OPACITY
        return
      }
      ;[plinth, ring, spike, label].forEach((mesh) => { mesh.visibility = v })
    },
    dispose() {
      if (!ghost) [body, plinth].forEach((mesh) => shadowGenerator?.removeShadowCaster(mesh))
      unlit.forEach((mesh) => glowLayer?.removeExcludedMesh(mesh))
      setRingGlow(true)
      labelMat.dispose()
      texture.dispose()
      root.dispose() // Materialien und Geometrie der Vorlage bleiben erhalten
    },
  }
}
