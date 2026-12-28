import { MeshBuilder, StandardMaterial, DynamicTexture, Mesh, Color3 } from '@babylonjs/core'
import { sinceLabel } from '../services/machineInfo'

// Aus, solange kein Service die Befehle annimmt (/api/v1/machines/<id>/command gibt es noch nicht).
// Vor dem Einschalten: focusMode.js liest die Klickposition aus pick.uv, das Feld gibt es in Babylon nicht.
export const COMMANDS_ENABLED = false

const W = 768
const H = COMMANDS_ENABLED ? 640 : 480 // mit oder ohne Aktionsblock
const SIZE_W = 4.2
const SIZE_H = SIZE_W * (H / W)

const STATUS_COLORS = { ok: '#3fb950', setup: '#6f95ff', idle: '#aeb8c2', warning: '#e3b341', error: '#f85149', unknown: '#58a6ff', offline: '#7d8791' }
const STATUS_LABELS = { ok: 'OK', setup: 'RÜSTEN', idle: 'STEHT', warning: 'WARNUNG', error: 'STÖRUNG', unknown: 'KEIN STATUS', offline: 'OFFLINE' }
const FONT = 'monospace'

const clamp01 = (x) => Math.min(1, Math.max(0, x))
const easeOut = (p) => 1 - Math.pow(1 - p, 3)

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

function fitText(ctx, text, maxW) {
  let t = String(text)
  if (ctx.measureText(t).width <= maxW) return t
  while (t.length > 1 && ctx.measureText(`${t}…`).width > maxW) t = t.slice(0, -1)
  return `${t}…`
}

function wrap(ctx, text, maxW, maxLines) {
  const words = String(text).split(/\s+/)
  const lines = []
  let line = ''
  for (const w of words) {
    const test = line ? `${line} ${w}` : w
    if (ctx.measureText(test).width > maxW && line) { lines.push(line); line = w } else line = test
  }
  if (line) lines.push(line)
  if (lines.length > maxLines) { lines.length = maxLines; lines[maxLines - 1] = fitText(ctx, `${lines[maxLines - 1]}…`, maxW) }
  return lines
}

/** Schwebendes Holo-Display (Billboard) mit interaktivem Leitstand-Steuerungsblock. */
export function createHologram(scene, glowLayer) {
  const tex = new DynamicTexture('holo-tex', { width: W, height: H }, scene, true)
  const ctx = tex.getContext()

  const mat = new StandardMaterial('holo-mat', scene)
  mat.emissiveTexture = tex // nicht auch als diffuseTexture: beide werden multipliziert, Grautöne wären kaum lesbar
  mat.opacityTexture = tex
  mat.disableLighting = true
  mat.backFaceCulling = false
  mat.specularColor = Color3.Black()

  const mesh = MeshBuilder.CreatePlane('holo', { width: SIZE_W, height: SIZE_H }, scene)
  mesh.material = mat
  mesh.billboardMode = Mesh.BILLBOARDMODE_ALL
  mesh.isPickable = true // Pickable für Interaktions-Klicks auf den Holo-Buttons
  mesh.renderingGroupId = 1
  mesh.setEnabled(false)
  glowLayer?.addExcludedMesh(mesh)

  let activeHoverAction = null

  /** info: normalizeMachine()-Objekt + activity (activityOf) + Telemetrie & Button-States */
  function draw(info) {
    if (!info) return
    const color = STATUS_COLORS[info.activity] || STATUS_COLORS.unknown
    ctx.clearRect(0, 0, W, H)

    // Glasfläche + Scanlines
    roundRect(ctx, 6, 6, W - 12, H - 12, 18)
    ctx.fillStyle = 'rgba(3,22,32,0.98)'
    ctx.fill()
    ctx.fillStyle = 'rgba(0,0,0,0.14)'
    for (let y = 8; y < H - 8; y += 4) ctx.fillRect(8, y, W - 16, 1)

    // Rahmen + Eck-Winkel
    ctx.strokeStyle = 'rgba(12,233,255,0.55)'
    ctx.lineWidth = 3
    roundRect(ctx, 6, 6, W - 12, H - 12, 18)
    ctx.stroke()
    ctx.strokeStyle = 'rgba(12,233,255,1)'
    ctx.lineWidth = 8
    const a = 46, m = 10
    ctx.beginPath()
    ;[[m, m, 1, 1], [W - m, m, -1, 1], [m, H - m, 1, -1], [W - m, H - m, -1, -1]].forEach(([x, y, dx, dy]) => {
      ctx.moveTo(x + dx * a, y); ctx.lineTo(x, y); ctx.lineTo(x, y + dy * a)
    })
    ctx.stroke()

    // Kopfzeile: Name + Status-Chip
    ctx.fillStyle = 'rgba(12,233,255,0.12)'
    ctx.fillRect(24, 24, W - 48, 70)
    ctx.textBaseline = 'middle'
    ctx.font = `bold 38px ${FONT}`
    ctx.fillStyle = '#e6f7ff'
    ctx.fillText(fitText(ctx, info.name || '—', W - 48 - 240), 44, 59)

    const label = STATUS_LABELS[info.activity] || STATUS_LABELS.unknown
    ctx.fillStyle = color
    roundRect(ctx, W - 44 - 200, 38, 200, 42, 8)
    ctx.fill()
    ctx.fillStyle = '#031219'
    ctx.font = `bold 24px ${FONT}`
    ctx.textAlign = 'center'
    ctx.fillText(label, W - 44 - 100, 59)
    ctx.textAlign = 'left'

    // Fehlercode (falls vorhanden)
    let y = 110
    if (info.error_code) {
      ctx.font = `24px ${FONT}`
      const lines = wrap(ctx, info.error_code, W - 48 - 40, 2)
      const bh = 18 + lines.length * 28
      ctx.fillStyle = 'rgba(248,81,73,0.16)'
      ctx.fillRect(24, y, W - 48, bh)
      ctx.fillStyle = '#f85149'
      ctx.fillRect(24, y, 6, bh)
      ctx.fillStyle = '#ff9a94'
      lines.forEach((l, i) => ctx.fillText(l, 46, y + 22 + i * 28))
      y += bh + 14
    }

    // Detailzeilen (Stammdaten)
    const rows = [
      ['Typ', info.machine_type],
      ['Hersteller / Modell', [info.manufacturer, info.model].filter(Boolean).join(' · ') || null],
      ['Seriennr.', info.serial_number],
      ['Box', info.box],
      ...(info.offline
        ? [['Zuletzt gesehen', info.last_seen ?? 'unbekannt'], ['Letzter Status', info.last_status]]
        : [[sinceLabel(info.activity), info.since]]),
    ]
    ctx.font = `20px ${FONT}`
    rows.forEach(([k, v], i) => {
      const ry = y + 8 + i * 32
      ctx.fillStyle = '#8fb3c6'
      ctx.textAlign = 'left'
      ctx.fillText(k, 44, ry)
      ctx.fillStyle = '#e6f7ff'
      ctx.textAlign = 'right'
      ctx.fillText(fitText(ctx, v ?? '—', 410), W - 44, ry)
      ctx.fillStyle = 'rgba(12,233,255,0.12)'
      ctx.fillRect(44, ry + 14, W - 88, 1)
    })
    ctx.textAlign = 'left'

    // --- LIVE-TELEMETRIE BLOCK ---
    const ty = 345
    ctx.fillStyle = 'rgba(12,233,255,0.06)'
    roundRect(ctx, 44, ty, W - 88, 75, 8)
    ctx.strokeStyle = 'rgba(12,233,255,0.25)'
    ctx.lineWidth = 1.5
    ctx.stroke()

    const values = [
      ['TEMPERATUR', typeof info.temperature === 'number' ? `${info.temperature.toFixed(1)} °C` : null],
      ['TEILE', info.parts_produced?.toLocaleString('de-DE')],
      ['SPINDEL', { true: 'dreht', false: 'steht' }[info.spindle_rotating]],
    ]
    values.forEach(([k, v], i) => {
      const x = 64 + i * 225
      ctx.fillStyle = '#8fb3c6'; ctx.font = `19px ${FONT}`
      ctx.fillText(k, x, ty + 22)
      ctx.fillStyle = info.offline ? '#8fb3c6' : '#0ce9ff'; ctx.font = `bold 26px ${FONT}`
      ctx.fillText((!info.offline && v) || '—', x, ty + 54)
    })

    // --- OPERATIVE AKTIONS-BUTTONS ---
    const btnY = 440, btnW = 210, btnH = 54
    const buttons = [
      { id: 'ack_error', label: 'FEHLER QUIT.', x: 44, color: '#f85149' },
      { id: 'request_maint', label: 'WARTUNG RUFEN', x: 279, color: '#e3b341' },
      { id: 'toggle_job', label: 'JOB START/PAUSE', x: 514, color: '#3fb950' },
    ]

    if (COMMANDS_ENABLED) buttons.forEach((b) => {
      const isHovered = !info.offline && activeHoverAction === b.id
      ctx.fillStyle = info.offline ? '#26343d' : isHovered ? '#ffffff' : b.color
      roundRect(ctx, b.x, btnY, btnW, btnH, 8)
      ctx.fill()

      if (isHovered) {
        ctx.strokeStyle = b.color
        ctx.lineWidth = 4
        ctx.stroke()
      }

      ctx.fillStyle = info.offline ? '#7d8791' : '#031219'
      ctx.font = `bold 18px ${FONT}`
      ctx.textAlign = 'center'
      ctx.fillText(b.label, b.x + btnW / 2, btnY + btnH / 2 + 1)
    })
    ctx.textAlign = 'left'

    // Footer
    ctx.fillStyle = '#3b6a7d'
    ctx.font = `14px ${FONT}`
    ctx.fillText('uretOS · Operations Control (Single-Monitor Leitstand)', 44, H - 20)

    tex.update()
  }

  function update(p, from, to, t) {
    if (p <= 0.001) { mesh.setEnabled(false); return }
    mesh.setEnabled(true)
    const wp = easeOut(clamp01(p / 0.45))
    const hp = easeOut(clamp01((p - 0.4) / 0.6))
    const mv = easeOut(clamp01(p))
    mesh.position.set(from.x + (to.x - from.x) * mv, from.y + (to.y - from.y) * mv, from.z + (to.z - from.z) * mv)
    mesh.scaling.set(0.08 + 0.92 * wp, 0.02 + 0.98 * hp, 1)
    mat.alpha = 0.98 + 0.02 * Math.sin(t * 23)
  }

  function setHoverAction(actionId) {
    if (activeHoverAction !== actionId) {
      activeHoverAction = actionId
    }
  }

  return {
    mesh,
    draw,
    update,
    setHoverAction,
    hide: () => mesh.setEnabled(false),
    dispose: () => mesh.dispose(false, true),
  }
}