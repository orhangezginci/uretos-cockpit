import { MeshBuilder, Color3, StandardMaterial, DynamicTexture, TransformNode } from '@babylonjs/core'
import { createFloorLight } from './floorLight'

// Optional überschreibbar über `materials`: whiteBody, darkBase, trim, metal, glassPanel
// status: Aktivität aus activityOf(), 'ok' | 'setup' | 'idle' | 'warning' | 'error' | 'unknown' | 'offline' → Farbe/Verhalten des Signalturms
const STATUS_LED = {
  ok: new Color3(0.18, 0.85, 0.38),
  warning: new Color3(0.92, 0.68, 0.14),
  error: new Color3(0.95, 0.28, 0.26),
  setup: new Color3(0.2, 0.42, 1.0),
  idle: new Color3(0.5, 0.53, 0.58), // steht ohne Störung
  unknown: new Color3(0.2, 0.5, 0.9), // noch kein Status empfangen
  offline: new Color3(0.42, 0.45, 0.48), // keine Live-Daten
}

const SCREEN_W = 256
const SCREEN_H = 192

const cache = new WeakMap()
function std(scene, name, diffuse, { spec = 0, power = 32, emissive, alpha } = {}) {
  const m = new StandardMaterial(name, scene)
  m.diffuseColor = new Color3(...diffuse)
  m.specularColor = new Color3(spec, spec, spec)
  m.specularPower = power
  if (emissive) m.emissiveColor = new Color3(...emissive)
  if (alpha !== undefined) m.alpha = alpha
  return m
}

function getMats(scene) {
  if (cache.has(scene)) return cache.get(scene)


  const mats = {
    white: std(scene, 'cnc-white', [0.88, 0.9, 0.93], { spec: 0.6, power: 64 }),
    base: std(scene, 'cnc-base', [0.05, 0.09, 0.11], { spec: 0.25, power: 48 }),
    trim: std(scene, 'cnc-trim', [0.07, 0.08, 0.1], { spec: 0.3, power: 64 }),
    metal: std(scene, 'cnc-metal', [0.48, 0.5, 0.54], { spec: 0.8, power: 72 }),
    dark: std(scene, 'cnc-dark', [0.12, 0.14, 0.18], { spec: 0.3, power: 48 }),
    interior: std(scene, 'cnc-interior', [0.72, 0.74, 0.78], { emissive: [0.2, 0.22, 0.25] }),
    glass: std(scene, 'cnc-glass', [0.1, 0.16, 0.2], { spec: 0.9, power: 200, alpha: 0.16 }),
    light: std(scene, 'cnc-light', [0, 0, 0], { emissive: [0.75, 0.82, 0.9] }),
    tool: std(scene, 'cnc-tool', [0.12, 0.13, 0.15], { spec: 0.55, power: 96 }),
  }
  cache.set(scene, mats)
  return mats
}

// Front = +z · Bedienpult rechts (+x) · Späneförderer links (-x) · Signalturm hinten rechts
export function buildCNCMachine(scene, machineId, materials = {}, status = 'ok') {
  const m = getMats(scene)
  const white = materials.whiteBody ?? m.white
  const baseMat = materials.darkBase ?? m.base
  const trim = materials.trim ?? m.trim
  const steel = materials.metal ?? m.metal
  const glassMat = materials.glassPanel ?? m.glass

  const root = MeshBuilder.CreateBox(`machine-root-${machineId}`, { size: 0.001 }, scene)
  root.isVisible = false
  root.isPickable = false

  const w = 2.3, h = 3.0, d = 2.3

  const add = (name, bw, bh, bd, x, y, z, mat, parent = root) => {
    const b = MeshBuilder.CreateBox(`${machineId}-${name}`, { width: bw, height: bh, depth: bd }, scene)
    b.position.set(x, y, z)
    b.material = mat
    b.isPickable = false
    b.parent = parent
    return b
  }

  const baseH = h * 0.22
  const bodyH = h * 0.68
  const roofT = 0.08
  const t = 0.1
  const topY = baseH + bodyH
  const midY = baseH + bodyH / 2
  const fz = d / 2 - t / 2

  // Sockel, Wände, Dach
  add('base', w, baseH, d, 0, baseH / 2, 0, baseMat)
  add('wall-l', t, bodyH, d, -w / 2 + t / 2, midY, 0, white)
  add('wall-r', t, bodyH, d, w / 2 - t / 2, midY, 0, white)
  add('wall-b', w - 2 * t, bodyH, t, 0, midY, -d / 2 + t / 2, white)
  add('inner-back', w - 2 * t - 0.02, bodyH * 0.92, 0.01, 0, midY, -d / 2 + t + 0.01, m.interior)
  add('roof', w, roofT, d, 0, topY + roofT / 2, 0, white)

  // Front mit Fensteröffnung
  const pillarL = w * 0.14, pillarR = w * 0.24
  const winW = w - pillarL - pillarR
  const winCx = -w / 2 + pillarL + winW / 2
  const sillH = bodyH * 0.14, lintelH = bodyH * 0.16
  const winH = bodyH - sillH - lintelH
  const winBot = baseH + sillH
  const winTop = winBot + winH
  const winMidY = winBot + winH / 2

  add('pil-l', pillarL, bodyH, t, -w / 2 + pillarL / 2, midY, fz, white)
  add('pil-r', pillarR, bodyH, t, w / 2 - pillarR / 2, midY, fz, white)
  add('sill', winW, sillH, t, winCx, baseH + sillH / 2, fz, white)
  add('lintel', winW, lintelH, t, winCx, topY - lintelH / 2, fz, white)

  const ft = 0.07, fd = 0.04, fzF = d / 2 + fd / 2 - 0.01
  add('frame-t', winW + 2 * ft, ft, fd, winCx, winTop + ft / 2, fzF, trim)
  add('frame-b', winW + 2 * ft, ft, fd, winCx, winBot - ft / 2, fzF, trim)
  add('frame-l', ft, winH, fd, winCx - winW / 2 - ft / 2, winMidY, fzF, trim)
  add('frame-r', ft, winH, fd, winCx + winW / 2 + ft / 2, winMidY, fzF, trim)
  add('glass', winW, winH, 0.01, winCx, winMidY, d / 2 - 0.03, glassMat)

  // Innenraum
  const tableTop = winBot + 0.12
  add('table', winW * 0.82, 0.22, d * 0.5, winCx, tableTop - 0.11, -0.05, steel)
  add('work', winW * 0.28, 0.16, d * 0.2, winCx + 0.1, tableTop + 0.08, -0.02, steel)
  add('spindle-col', 0.34, winH * 0.9, 0.3, winCx, winBot + winH * 0.45, -d / 2 + t + 0.2, m.dark)
  add('spindle-head', 0.3, 0.3, 0.3, winCx, winTop - 0.35, -d * 0.2, m.dark)
  const tool = MeshBuilder.CreateCylinder(`${machineId}-tool`, { height: 0.34, diameter: 0.06, tessellation: 10 }, scene)
  tool.position.set(winCx, winTop - 0.67, -d * 0.2)
  tool.material = m.tool; tool.isPickable = false; tool.parent = root
  add('light', winW * 0.8, 0.03, 0.4, winCx, winTop - 0.03, 0.1, m.light)

  // Dach-Aufbau
  add('hood', w * 0.5, h * 0.12, d * 0.46, -w * 0.05, topY + roofT + h * 0.06, -d * 0.12, trim)
  add('hood-2', w * 0.28, h * 0.1, d * 0.3, -w * 0.05, topY + roofT + h * 0.17, -d * 0.12, baseMat)

  // Bedienpult
  const panelNode = new TransformNode(`${machineId}-panel-node`, scene)
  panelNode.parent = root
  panelNode.position.set(w / 2 - pillarR / 2, baseH + bodyH * 0.58, d / 2)
  panelNode.rotation.y = -0.45
  add('panel', 0.5, 0.82, 0.24, 0, 0, 0.12, trim, panelNode)
  // Eigenes Display pro Maschine (wird über drawMachineScreen mit Live-Daten gezeichnet)
  const screenTex = new DynamicTexture(`${machineId}-screen-tex`, { width: SCREEN_W, height: SCREEN_H }, scene, true)
  const screenMat = new StandardMaterial(`${machineId}-screen-mat`, scene)
  screenMat.diffuseTexture = screenTex
  screenMat.emissiveTexture = screenTex
  screenMat.disableLighting = true
  screenMat.specularColor = Color3.Black()
  add('screen', 0.38, 0.29, 0.01, 0, 0.16, 0.245, screenMat, panelNode)
  add('keys', 0.38, 0.12, 0.01, 0, -0.22, 0.245, baseMat, panelNode)

  // Späneförderer
  const x0 = -w / 2, cz = d * 0.12
  add('chip-feed', 0.5, 0.24, 0.5, x0 - 0.25, baseH * 0.55, cz, baseMat)
  const incline = add('chip-incline', 1.1, 0.2, 0.46, x0 - 0.95, baseH * 0.55 + 0.2, cz, baseMat)
  incline.rotation.z = -0.35
  add('chip-bin', 0.7, 0.45, 0.62, x0 - 1.55, 0.24, cz, trim)
  add('chips', 0.6, 0.02, 0.52, x0 - 1.55, 0.47, cz, steel)

  // Signalturm
  const tx = w * 0.36, tz = -d * 0.28, ty = topY + roofT, poleH = 0.6
  const tBase = MeshBuilder.CreateCylinder(`${machineId}-tower-base`, { height: 0.08, diameter: 0.12, tessellation: 12 }, scene)
  tBase.position.set(tx, ty + 0.04, tz); tBase.material = trim; tBase.isPickable = false; tBase.parent = root
  const pole = MeshBuilder.CreateCylinder(`${machineId}-tower-pole`, { height: poleH, diameter: 0.034, tessellation: 10 }, scene)
  pole.position.set(tx, ty + 0.08 + poleH / 2, tz); pole.material = steel; pole.isPickable = false; pole.parent = root
  const beacon = MeshBuilder.CreateCylinder(`${machineId}-beacon`, { height: 0.22, diameter: 0.13, tessellation: 16 }, scene)
  beacon.position.set(tx, ty + 0.08 + poleH + 0.11, tz)
  const color = STATUS_LED[status] || STATUS_LED.unknown
  const beaconMat = new StandardMaterial(`${machineId}-beacon-mat`, scene)
  beaconMat.diffuseColor = color.scale(0.5)
  beaconMat.emissiveColor = color.scale(1.15)
  beaconMat.specularColor = Color3.Black()
  beacon.material = beaconMat; beacon.isPickable = false; beacon.parent = root

  root.metadata = {
    status,
    beaconMat,
    beaconBase: color,
    floorLight: createFloorLight(scene, machineId, root),
    screen: { tex: screenTex, mat: screenMat, ctx: screenTex.getContext() },
  }
  drawMachineScreen(root, { status })

  return root
}

// ---------- Live-Darstellung (Status, Display, Hover) ----------

const SCREEN_THEME = {
  ok: { label: 'BETRIEBSBEREIT', color: '#3fb950' },
  setup: { label: 'RÜSTEN', color: '#6f95ff' },
  idle: { label: 'STEHT', color: '#aeb8c2' },
  warning: { label: 'WARNUNG', color: '#e3b341' },
  error: { label: 'STÖRUNG', color: '#f85149' },
  unknown: { label: 'KEIN STATUS', color: '#58a6ff' },
  offline: { label: 'OFFLINE', color: '#7d8791' },
}

function wrapText(ctx, text, maxWidth, maxLines) {
  const words = String(text).split(/\s+/)
  const lines = []
  let line = ''
  for (const w of words) {
    const test = line ? `${line} ${w}` : w
    if (ctx.measureText(test).width > maxWidth && line) { lines.push(line); line = w } else line = test
  }
  if (line) lines.push(line)
  if (lines.length > maxLines) { lines.length = maxLines; lines[maxLines - 1] += '…' }
  return lines
}

/** Farbe von Signalturm und Bodenlicht setzen (z. B. wenn ein status_changed-Event eintrifft). */
export function setMachineStatus(root, status) {
  const meta = root?.metadata
  if (!meta?.beaconMat) return
  const color = STATUS_LED[status] || STATUS_LED.unknown
  meta.status = status
  meta.beaconBase = color
  meta.beaconMat.diffuseColor = color.scale(0.5)
  meta.floorLight.set(status)
}

/** Bedienpult-Display neu zeichnen. info: { name, status, error_code, manufacturer, model, machinery_item_state, machinery_operation_mode, temperature, parts_produced, offline, last_seen } */
export function drawMachineScreen(root, info = {}) {
  const sc = root?.metadata?.screen
  if (!sc) return
  const { ctx, tex } = sc
  const theme = SCREEN_THEME[info.status] || SCREEN_THEME.unknown

  ctx.fillStyle = '#031219'; ctx.fillRect(0, 0, SCREEN_W, SCREEN_H)
  ctx.fillStyle = theme.color; ctx.fillRect(0, 0, SCREEN_W, 30)
  ctx.textBaseline = 'middle'

  ctx.fillStyle = '#031219'; ctx.font = 'bold 18px monospace'
  let name = String(info.name || '—')
  if (name.length > 19) name = `${name.slice(0, 18)}…`
  ctx.fillText(name, 8, 16)

  ctx.fillStyle = theme.color; ctx.font = 'bold 26px monospace'
  ctx.fillText(theme.label, 10, 60)

  ctx.fillStyle = '#c9d6de'; ctx.font = '17px monospace'
  if (info.error_code && info.status !== 'ok') {
    wrapText(ctx, info.error_code, SCREEN_W - 20, 3).forEach((l, i) => ctx.fillText(l, 10, 96 + i * 22))
  }

  if (info.offline) { // alte Werte sähen hier wie aktuelle aus
    ctx.fillText('Zuletzt gesehen:', 10, 100)
    ctx.fillText(info.last_seen ?? 'unbekannt', 10, 124)
    tex.update()
    return
  }

  // OPC UA Zustandsmaschinen-Werte (ItemState, OpMode)
  ctx.fillStyle = '#5d7686'; ctx.font = '14px monospace'
  let y = 140
  if (info.machinery_item_state) {
    ctx.fillText(`ItemState: ${info.machinery_item_state}`, 10, y)
    y += 20
  }
  if (info.machinery_operation_mode) {
    ctx.fillText(`OpMode: ${info.machinery_operation_mode}`, 10, y)
    y += 20
  }

  // Telemetrie-Kurzwerte
  const subParts = []
  if (info.temperature !== undefined && info.temperature !== null) subParts.push(`T:${Number(info.temperature).toFixed(1)}°C`)
  if (info.parts_produced !== undefined && info.parts_produced !== null) subParts.push(`Teile:${info.parts_produced}`)
  if (subParts.length) {
    ctx.fillStyle = '#5d7686'; ctx.font = '14px monospace'
    ctx.fillText(subParts.join('  '), 10, SCREEN_H - 14)
  } else {
    const sub = [info.manufacturer, info.model].filter(Boolean).join(' ')
    if (sub) ctx.fillText(sub.length > 24 ? `${sub.slice(0, 23)}…` : sub, 10, SCREEN_H - 14)
  }
  tex.update()
}

/** Display heller machen (Hover über dem Bedienpult). */
export function setScreenHover(root, on) {
  const sc = root?.metadata?.screen
  if (sc) sc.tex.level = on ? 1.7 : 1
}

/** Pro Frame aufrufen: Signalturm blinkt bei Störung, pulsiert bei Warnung. */
export function tickMachine(root, t) {
  const meta = root?.metadata
  if (!meta?.beaconMat || !meta.beaconBase) return
  let f = 1
  if (meta.status === 'error') f = (t * 2.5) % 2 < 1 ? 1 : 0.12
  else if (meta.status === 'warning') f = 0.6 + 0.4 * Math.sin(t * 3)
  else if (meta.status === 'unknown') f = 0.45
  else if (meta.status === 'offline') f = 0.6 // ruhiges Grau
  meta.beaconMat.emissiveColor = meta.beaconBase.scale(1.15 * f)
  meta.floorLight.tick(t)
}
