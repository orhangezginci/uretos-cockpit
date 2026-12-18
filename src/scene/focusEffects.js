import { MeshBuilder, StandardMaterial, DynamicTexture, Vector3, Color3 } from '@babylonjs/core'

/** Sichtbarkeit eines Meshes samt aller Kinder setzen (zum Ausblenden anderer Maschinen/Adern). */
export function setGroupVisibility(node, v) {
  if (!node) return
  if ('visibility' in node) node.visibility = v
  node.getChildMeshes().forEach((c) => { c.visibility = v })
}

/** Emissive-Farbe eines Materials relativ zum Ursprungswert verstärken. */
export function setEmissiveBoost(mat, factor) {
  if (!mat?.emissiveColor) return
  mat.metadata = mat.metadata || {}
  if (!mat.metadata.baseEmissive) mat.metadata.baseEmissive = mat.emissiveColor.clone()
  mat.emissiveColor = mat.metadata.baseEmissive.scale(factor)
}

/** Cyan-Rand und LED-Streifen der Connector-Box heller leuchten lassen. */
export function setBoxGlow(boxMesh, factor) {
  boxMesh?.getChildMeshes().forEach((c) => {
    if (/^box-(trim|led)-/.test(c.name)) setEmissiveBoost(c.material, factor)
  })
}

/** Leuchtende Datenpakete, die entlang der Ader von der Maschine zur Box laufen. */
export function createDataPulses(scene, path) {
  const pts = path.slice().reverse().map((p) => new Vector3(p.x, 0.1, p.z)) // Maschine → Box
  const cum = [0]
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Vector3.Distance(pts[i - 1], pts[i]))
  const total = cum[cum.length - 1]

  const mat = new StandardMaterial('pulse-mat', scene)
  mat.diffuseColor = Color3.Black()
  mat.emissiveColor = new Color3(0.55, 1, 1)
  mat.disableLighting = true

  const spheres = Array.from({ length: 4 }, (_, i) => {
    const s = MeshBuilder.CreateSphere(`pulse-${i}`, { diameter: 0.24 - i * 0.045, segments: 8 }, scene)
    s.material = mat
    s.isPickable = false
    s.setEnabled(false)
    return s
  })

  const pointAt = (d) => {
    let i = 1
    while (i < cum.length - 1 && cum[i] < d) i++
    const seg = cum[i] - cum[i - 1] || 1
    return Vector3.Lerp(pts[i - 1], pts[i], (d - cum[i - 1]) / seg)
  }

  return {
    update(t, e) {
      if (total < 0.1) return
      const head = (t * 4.5) % (total + 3)
      spheres.forEach((s, i) => {
        const d = head - i * 0.5
        if (d < 0 || d > total || e < 0.01) { s.setEnabled(false); return }
        s.setEnabled(true)
        s.position.copyFrom(pointAt(d))
        s.visibility = e
      })
    },
    dispose() {
      spheres.forEach((s) => s.dispose())
      mat.dispose()
    },
  }
}

/** Expandierender Ring auf dem Boden (Sonar-Effekt) um die fokussierte Maschine. */
export function createRing(scene) {
  const size = 256
  const tex = new DynamicTexture('ring-tex', { width: size, height: size }, scene, true)
  const ctx = tex.getContext()
  ctx.clearRect(0, 0, size, size)
  const g = ctx.createRadialGradient(size / 2, size / 2, size * 0.36, size / 2, size / 2, size * 0.5)
  g.addColorStop(0, 'rgba(60,220,255,0)')
  g.addColorStop(0.7, 'rgba(60,220,255,0.9)')
  g.addColorStop(1, 'rgba(60,220,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  tex.hasAlpha = true
  tex.update()

  const mat = new StandardMaterial('ring-mat', scene)
  mat.diffuseTexture = tex
  mat.emissiveTexture = tex
  mat.opacityTexture = tex
  mat.disableLighting = true
  mat.backFaceCulling = false

  const mesh = MeshBuilder.CreateGround('focus-ring', { width: 1, height: 1 }, scene)
  mesh.material = mat
  mesh.position.y = 0.03
  mesh.isPickable = false
  mesh.setEnabled(false)

  return {
    update(t, e, pos) {
      if (e < 0.01) { mesh.setEnabled(false); return }
      const k = (t % 2.6) / 2.6
      const s = 2 + k * 11
      mesh.setEnabled(true)
      mesh.position.x = pos.x
      mesh.position.z = pos.z
      mesh.scaling.set(s, 1, s)
      mesh.visibility = e * (1 - k) * 0.85
    },
    dispose() { mesh.dispose(false, true) },
  }
}
