import {
  MeshBuilder, StandardMaterial, Color3, DynamicTexture, TransformNode, Vector4,
} from '@babylonjs/core'

// Muss zu GRID_CELL in machineData.js passen (Maschinen stehen in Kachelmitten).
export const GRID_CELL = 3.2
const K = GRID_CELL / 3 // Skalierung der festen Prop-Positionen

// Hallengrenzen liegen auf Kachelfugen (halbe Zelle versetzt).
// Halle größer/kleiner: die Zellenanzahl hier ändern.
export const HALL = {
  minX: -12.5 * GRID_CELL, maxX: 12.5 * GRID_CELL,
  minZ: -5.5 * GRID_CELL, maxZ: 7.5 * GRID_CELL,
}
const PPU = 32 // Textur-Pixel pro Welteinheit

const hallW = HALL.maxX - HALL.minX
const hallD = HALL.maxZ - HALL.minZ
const hallCx = (HALL.minX + HALL.maxX) / 2
const hallCz = (HALL.minZ + HALL.maxZ) / 2

const mat = (scene, name, diffuse, { spec = 0, power = 32, emissive } = {}) => {
  const m = new StandardMaterial(name, scene)
  m.diffuseColor = new Color3(...diffuse)
  m.specularColor = new Color3(spec, spec, spec)
  m.specularPower = power
  if (emissive) m.emissiveColor = new Color3(...emissive)
  return m
}

// ---------- Boden: dunkle Platte, Kachelfugen, leuchtende Knotenpunkte, Cyan-Rand ----------
function buildFloor(scene) {
  const texW = Math.round(hallW * PPU)
  const texH = Math.round(hallD * PPU)
  const diffuse = new DynamicTexture('floor-diffuse', { width: texW, height: texH }, scene, true)
  const glow = new DynamicTexture('floor-glow', { width: texW, height: texH }, scene, true)
  const dc = diffuse.getContext()
  const gc = glow.getContext()
  // Canvas-Oben = +z (maxZ), Canvas-Links = minX
  const px = (x) => (x - HALL.minX) * PPU
  const py = (z) => (HALL.maxZ - z) * PPU

  dc.fillStyle = '#0b0f15'; dc.fillRect(0, 0, texW, texH)
  gc.fillStyle = '#000'; gc.fillRect(0, 0, texW, texH)

  // Kacheln mit leichter Helligkeitsstreuung (deterministisch)
  let seed = 7
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  for (let x = HALL.minX; x < HALL.maxX - 0.01; x += GRID_CELL) {
    for (let z = HALL.minZ; z < HALL.maxZ - 0.01; z += GRID_CELL) {
      const v = Math.floor(rnd() * 6)
      dc.fillStyle = `rgb(${11 + v},${15 + v},${21 + v})`
      dc.fillRect(px(x), py(z + GRID_CELL), GRID_CELL * PPU, GRID_CELL * PPU)
    }
  }

  // Fugen
  dc.strokeStyle = '#1a2530'; dc.lineWidth = 2
  gc.strokeStyle = 'rgba(30,140,180,0.12)'; gc.lineWidth = 1.5
  for (let x = HALL.minX; x <= HALL.maxX + 0.01; x += GRID_CELL) {
    for (const c of [dc, gc]) { c.beginPath(); c.moveTo(px(x), 0); c.lineTo(px(x), texH); c.stroke() }
  }
  for (let z = HALL.minZ; z <= HALL.maxZ + 0.01; z += GRID_CELL) {
    for (const c of [dc, gc]) { c.beginPath(); c.moveTo(0, py(z)); c.lineTo(texW, py(z)); c.stroke() }
  }

  // Leuchtende Knotenpunkte
  const dot = (x, z, r, a) => {
    const cx = px(x), cy = py(z)
    const g = gc.createRadialGradient(cx, cy, 0, cx, cy, r)
    g.addColorStop(0, `rgba(150,245,255,${a})`)
    g.addColorStop(0.4, `rgba(40,200,240,${a * 0.55})`)
    g.addColorStop(1, 'rgba(0,160,220,0)')
    gc.fillStyle = g
    gc.beginPath(); gc.arc(cx, cy, r, 0, Math.PI * 2); gc.fill()
  }
  for (let x = HALL.minX; x <= HALL.maxX + 0.01; x += GRID_CELL) {
    for (let z = HALL.minZ; z <= HALL.maxZ + 0.01; z += GRID_CELL) {
      const edge = x < HALL.minX + 0.01 || x > HALL.maxX - 0.01 || z < HALL.minZ + 0.01 || z > HALL.maxZ - 0.01
      dot(x, z, edge ? 8 : 5, edge ? 0.55 : 0.4)
    }
  }

  // Cyan-Rand
  gc.strokeStyle = 'rgba(40,150,185,0.55)'; gc.lineWidth = 3
  gc.strokeRect(3, 3, texW - 6, texH - 6)

  // Gelbe Bodenmarkierungen (Eck-Winkel) für Palettenplätze
  const bracket = (x0, z0, x1, z1, arm = 0.9) => {
    const L = px(x0), R = px(x1), T = py(z1), B = py(z0), a = arm * PPU
    dc.strokeStyle = '#c99510'; dc.lineWidth = 5
    gc.strokeStyle = 'rgba(80,55,0,0.35)'; gc.lineWidth = 5
    for (const c of [dc, gc]) {
      c.beginPath()
      c.moveTo(L, T + a); c.lineTo(L, T); c.lineTo(L + a, T)
      c.moveTo(R - a, T); c.lineTo(R, T); c.lineTo(R, T + a)
      c.moveTo(L, B - a); c.lineTo(L, B); c.lineTo(L + a, B)
      c.moveTo(R - a, B); c.lineTo(R, B); c.lineTo(R, B - a)
      c.stroke()
    }
  }
  bracket(-36 * K, 4 * K, -30.6 * K, 10.4 * K)
  bracket(30 * K, 12.4 * K, 36 * K, 17.2 * K)
  bracket(-36 * K, -12 * K, -31.5 * K, -6 * K)

  diffuse.update(); glow.update()
  diffuse.anisotropicFilteringLevel = 8
  glow.anisotropicFilteringLevel = 8

  const floorMat = new StandardMaterial('floor-mat', scene)
  floorMat.diffuseTexture = diffuse
  floorMat.emissiveTexture = glow
  floorMat.specularColor = new Color3(0.3, 0.36, 0.42)
  floorMat.specularPower = 80

  const top = MeshBuilder.CreateGround('floor-top', { width: hallW, height: hallD }, scene)
  top.position.set(hallCx, 0.002, hallCz)
  top.material = floorMat
  top.receiveShadows = true
  top.isPickable = false

  const slab = MeshBuilder.CreateBox('floor-slab', { width: hallW, height: 0.6, depth: hallD }, scene)
  slab.position.set(hallCx, -0.32, hallCz)
  slab.material = mat(scene, 'floor-slab-mat', [0.04, 0.05, 0.065], { spec: 0.2, power: 48 })
  slab.isPickable = false
}

// ---------- Zaun: gelbe Pfosten, Maschendraht, Querholme ----------
function buildFence(scene) {
  const inset = 0.4
  const x0 = HALL.minX + inset, x1 = HALL.maxX - inset
  const z0 = HALL.minZ + inset, z1 = HALL.maxZ - inset
  const postH = 1.5

  const postMat = mat(scene, 'fence-post-mat', [0.78, 0.58, 0.08], { emissive: [0.1, 0.07, 0] })
  const railMat = mat(scene, 'fence-rail-mat', [0.08, 0.09, 0.1], { spec: 0.2 })

  const source = MeshBuilder.CreateBox('fence-post', { width: 0.14, height: postH, depth: 0.14 }, scene)
  source.material = postMat
  source.isPickable = false
  let first = true
  const addPost = (x, z) => {
    const p = first ? source : source.createInstance(`fence-post-i-${x.toFixed(1)}-${z.toFixed(1)}`)
    first = false
    p.position.set(x, postH / 2, z)
    p.isPickable = false
  }
  const nx = Math.round((x1 - x0) / 3), nz = Math.round((z1 - z0) / 3)
  for (let i = 0; i <= nx; i++) { const x = x0 + ((x1 - x0) * i) / nx; addPost(x, z0); addPost(x, z1) }
  for (let j = 1; j < nz; j++) { const z = z0 + ((z1 - z0) * j) / nz; addPost(x0, z); addPost(x1, z) }

  // Maschendraht (transparente Rautentextur)
  const tex = new DynamicTexture('fence-mesh-tex', { width: 64, height: 64 }, scene, true)
  const c = tex.getContext()
  c.clearRect(0, 0, 64, 64)
  c.strokeStyle = 'rgba(120,135,150,0.5)'; c.lineWidth = 3
  c.beginPath(); c.moveTo(0, 0); c.lineTo(64, 64); c.moveTo(64, 0); c.lineTo(0, 64); c.stroke()
  tex.hasAlpha = true; tex.update()
  const meshMat = new StandardMaterial('fence-mesh-mat', scene)
  meshMat.diffuseTexture = tex
  meshMat.emissiveTexture = tex
  meshMat.opacityTexture = tex
  meshMat.disableLighting = true
  meshMat.backFaceCulling = false
  meshMat.specularColor = Color3.Black()

  const side = (len, cx, cz, rotY) => {
    const uv = new Vector4(0, 0, len / 0.35, (postH - 0.2) / 0.35)
    const plane = MeshBuilder.CreatePlane('fence-mesh', { width: len, height: postH - 0.2, frontUVs: uv, backUVs: uv }, scene)
    plane.position.set(cx, 0.1 + (postH - 0.2) / 2, cz)
    plane.rotation.y = rotY
    plane.material = meshMat
    plane.isPickable = false
    const rail = MeshBuilder.CreateBox('fence-rail', { width: len, height: 0.06, depth: 0.06 }, scene)
    rail.position.set(cx, postH, cz)
    rail.rotation.y = rotY
    rail.material = railMat
    rail.isPickable = false
  }
  side(x1 - x0, (x0 + x1) / 2, z0, 0)
  side(x1 - x0, (x0 + x1) / 2, z1, 0)
  side(z1 - z0, x0, (z0 + z1) / 2, Math.PI / 2)
  side(z1 - z0, x1, (z0 + z1) / 2, Math.PI / 2)
}

// ---------- Props (Positionen als Daten, damit der Layout-Modus sie als belegt kennt) ----------
const PALLET_POS = [[-34.5, 6], [-32.1, 6], [-34.5, 8.6], [-32.1, 8.6], [32.0, 14.2], [34.2, 14.2], [32.0, 16.4], [34.2, 16.4]]
  .map(([x, z]) => [x * K, z * K])
const SHELF_POS = [[-34.5 * K, -9 * K, Math.PI / 2], [34.5 * K, -9 * K, -Math.PI / 2]]
const CABINET_POS = [[35 * K, 2 * K, -Math.PI / 2], [12 * K, 20 * K, Math.PI]]
const CART_POS = [[6.5 * K, 19.5 * K]]

// Gitterzellen, die von Props belegt sind ("col,row")
export const PROP_CELLS = new Set(
  [...PALLET_POS, ...SHELF_POS, ...CABINET_POS, ...CART_POS]
    .map(([x, z]) => `${Math.round(x / GRID_CELL)},${Math.round(z / GRID_CELL)}`)
)

// ---------- Props ----------
function buildProps(scene, shadowGenerator) {
  const wood = mat(scene, 'prop-wood', [0.1, 0.085, 0.07])
  const parts = mat(scene, 'prop-parts', [0.26, 0.28, 0.31], { spec: 0.35, power: 40 })
  const partsTop = mat(scene, 'prop-parts-top', [0.15, 0.16, 0.18], { spec: 0.2 })
  const frame = mat(scene, 'prop-frame', [0.14, 0.15, 0.17], { spec: 0.25 })
  const cabinetMat = mat(scene, 'prop-cabinet', [0.5, 0.53, 0.57], { spec: 0.4, power: 48 })
  const seam = mat(scene, 'prop-seam', [0.05, 0.05, 0.06])

  const mk = (name, w, h, d, x, y, z, m, parent, cast = false) => {
    const b = MeshBuilder.CreateBox(name, { width: w, height: h, depth: d }, scene)
    b.position.set(x, y, z)
    b.material = m
    b.isPickable = false
    b.parent = parent
    if (cast) shadowGenerator.addShadowCaster(b)
    return b
  }
  const group = (name, x, z, rotY = 0) => {
    const g = new TransformNode(name, scene)
    g.position.set(x, 0.02, z)
    g.rotation.y = rotY
    return g
  }

  const pallet = (i, x, z) => {
    const g = group(`pallet-${i}`, x, z)
    mk(`pallet-${i}-base`, 1.2, 0.14, 1.2, 0, 0.07, 0, wood, g)
    ;[-0.29, 0.29].forEach((ox, a) => [-0.29, 0.29].forEach((oz, b) => {
      mk(`pallet-${i}-s${a}${b}`, 0.48, 0.46, 0.48, ox, 0.37, oz, parts, g, true)
      mk(`pallet-${i}-t${a}${b}`, 0.4, 0.03, 0.4, ox, 0.615, oz, partsTop, g)
    }))
  }

  const shelf = (i, x, z, rotY) => {
    const g = group(`shelf-${i}`, x, z, rotY)
    ;[-0.9, 0.9].forEach((ox) => [-0.35, 0.35].forEach((oz) => mk(`shelf-${i}-p`, 0.06, 1.7, 0.06, ox, 0.85, oz, frame, g)))
    ;[0.15, 0.65, 1.15].forEach((y, l) => {
      mk(`shelf-${i}-b${l}`, 1.84, 0.05, 0.76, 0, y, 0, frame, g)
      ;[-0.55, 0, 0.55].forEach((ox, k) => {
        const bh = 0.24 + ((k + l) % 3) * 0.06
        mk(`shelf-${i}-c${l}${k}`, 0.42, bh, 0.4, ox, y + 0.025 + bh / 2, 0, parts, g, true)
      })
    })
  }

  const cabinet = (i, x, z, rotY) => {
    const g = group(`cabinet-${i}`, x, z, rotY)
    mk(`cabinet-${i}-body`, 1.1, 2.1, 0.7, 0, 1.05, 0, cabinetMat, g, true)
    mk(`cabinet-${i}-seam`, 0.02, 2.0, 0.02, 0, 1.05, 0.36, seam, g)
    mk(`cabinet-${i}-vent`, 0.9, 0.06, 0.02, 0, 1.9, 0.355, seam, g)
  }

  const cart = (i, x, z) => {
    const g = group(`cart-${i}`, x, z)
    ;[-0.62, 0.62].forEach((ox) => [-0.36, 0.36].forEach((oz) => mk(`cart-${i}-l`, 0.05, 0.9, 0.05, ox, 0.45, oz, frame, g)))
    ;[0.3, 0.88].forEach((y, l) => mk(`cart-${i}-b${l}`, 1.3, 0.04, 0.8, 0, y, 0, frame, g))
    ;[-0.4, 0, 0.4].forEach((ox, k) => mk(`cart-${i}-p${k}`, 0.3, 0.16 + k * 0.04, 0.34, ox, 0.9 + 0.08 + k * 0.02, 0, parts, g, true))
  }

  PALLET_POS.forEach(([x, z], i) => pallet(i, x, z))
  SHELF_POS.forEach(([x, z, r], i) => shelf(i, x, z, r))
  CABINET_POS.forEach(([x, z, r], i) => cabinet(i, x, z, r))
  CART_POS.forEach(([x, z], i) => cart(i, x, z))
}

export function buildEnvironment(scene, shadowGenerator) {
  // Unsichtbare Pick-Ebene (Pan/Drag/Zoom nutzen den Namen 'ground').
  const ground = MeshBuilder.CreateGround('ground', { width: 240, height: 200 }, scene)
  ground.visibility = 0.01

  buildFloor(scene)
  buildFence(scene)
  buildProps(scene, shadowGenerator)

  return ground
}
