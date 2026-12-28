import { Vector3, PointerEventTypes } from '@babylonjs/core'
import { createHologram, COMMANDS_ENABLED } from './hologram'
import { createDataPulses, createRing, setGroupVisibility, setBoxGlow, setEmissiveBoost } from './focusEffects'

const FX_SECONDS = 1.0
const CAM_SECONDS = 1.2
const DIM = 0.78
const REFRESH_SECONDS = 5

const API_BASE = 'http://localhost:8888/api/v1'

const clamp01 = (x) => Math.min(1, Math.max(0, x))
const ease = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2)
const wrapPi = (a) => Math.atan2(Math.sin(a), Math.cos(a))

/** Senden von operativen Befehlen an den uretOS-BFF */
async function dispatchMachineCommand(machineId, command) {
  console.log(`[uretOS Leitstand] Sende Befehl '${command}' an Maschine ${machineId}`)
  try {
    const res = await fetch(`${API_BASE}/machines/${encodeURIComponent(machineId)}/command`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ command, timestamp: new Date().toISOString() }),
    })
    if (res.ok) {
      console.log(`[uretOS Leitstand] Befehl '${command}' erfolgreich verarbeitet.`)
    } else {
      console.warn(`[uretOS Leitstand] HTTP ${res.status} beim Senden des Befehls`)
    }
  } catch (err) {
    console.error('[uretOS Leitstand] Netzwerkehler beim Senden des Befehls:', err)
  }
}

/** UV-Koordinate des Klicks auf dem Holo-Mesh ermitteln und den passenden Befehl mappen */
function getActionFromUV(uv) {
  if (!uv) return null
  const u = uv.x // 0 (links) bis 1 (rechts)
  const v = uv.y // 0 (unten) bis 1 (oben)

  // Aktions-Buttons liegen im Bereich Y ≈ 440..494 von 640px (v ≈ 0.228 .. 0.312)
  if (v >= 0.20 && v <= 0.33) {
    if (u >= 0.05 && u <= 0.32) return 'ack_error'
    if (u >= 0.36 && u <= 0.64) return 'request_maint'
    if (u >= 0.67 && u <= 0.95) return 'toggle_job'
  }
  return null
}

export function createFocusController({ scene, camera, glowLayer, getItems, getInfo, onChange }) {
  const holo = createHologram(scene, glowLayer)
  let focus = null

  const getPose = () => ({
    alpha: camera.alpha, beta: camera.beta, radius: camera.radius,
    tx: camera.target.x, ty: camera.target.y, tz: camera.target.z,
  })

  const makeAnim = (from, to) => ({ from, to: { ...to, alpha: from.alpha + wrapPi(to.alpha - from.alpha) }, p: 0 })

  const applyPose = ({ from, to }, e) => {
    camera.alpha = from.alpha + (to.alpha - from.alpha) * e
    camera.beta = from.beta + (to.beta - from.beta) * e
    camera.radius = from.radius + (to.radius - from.radius) * e
    camera.target.x = from.tx + (to.tx - from.tx) * e
    camera.target.y = from.ty + (to.ty - from.ty) * e
    camera.target.z = from.tz + (to.tz - from.tz) * e
  }

  const restore = (f) => {
    const items = getItems()
    Object.entries(items.machines).forEach(([id, it]) => {
      if (id !== f.id && it.mesh) setGroupVisibility(it.mesh, 1)
      if (id !== f.id && items.veins[id]) setGroupVisibility(items.veins[id], 1)
    })
    setBoxGlow(f.item.box?.mesh, 1)
    setEmissiveBoost(items.veins[f.id]?.material, 1)
    f.pulses?.dispose()
    f.ring.dispose()
    holo.hide()
  }

  // Pointer-Observer für Klicks auf die Holo-Buttons im Fokus-Modus
  const pointerObserver = scene.onPointerObservable.add((info) => {
    if (!COMMANDS_ENABLED || !focus || focus.fxTarget !== 1) return

    if (info.type === PointerEventTypes.POINTERTAP) {
      const pick = scene.pick(scene.pointerX, scene.pointerY, (m) => m === holo.mesh)
      if (pick?.hit && pick.uv) {
        const action = getActionFromUV(pick.uv)
        if (action && !getInfo(focus.id)?.offline) {
          dispatchMachineCommand(focus.id, action)
          holo.draw(getInfo(focus.id))
        }
      }
    } else if (info.type === PointerEventTypes.POINTERMOVE) {
      const pick = scene.pick(scene.pointerX, scene.pointerY, (m) => m === holo.mesh)
      if (pick?.hit && pick.uv) {
        const action = getActionFromUV(pick.uv)
        holo.setHoverAction(action)
        holo.draw(getInfo(focus.id))
      } else {
        holo.setHoverAction(null)
      }
    }
  })

  return {
    isActive: () => !!focus && focus.fxTarget === 1,
    ownsCamera: () => !!focus, // auch noch während der Rückfahrt

    enter(id) {
      const item = getItems().machines[id]
      if (!item?.mesh) return
      if (focus) {
        if (focus.id === id && focus.fxTarget === 0) {
          focus.fxTarget = 1
          focus.cam = makeAnim(getPose(), focus.focusPose)
          onChange?.(id)
        }
        return
      }
      const screen = item.mesh.getChildMeshes().find((c) => c.name.endsWith('-screen'))
      const sp = (screen || item.mesh).getAbsolutePosition().clone()
      const holoPos = sp.add(new Vector3(0.5, 1.7, 1.3))

      const focusPose = {
        alpha: Math.PI / 2, beta: 1.3, radius: 9.5,
        tx: holoPos.x - 1.2, ty: holoPos.y - 0.4, tz: holoPos.z,
      }
      const saved = getPose()
      const vein = getItems().veins[id]
      focus = {
        id, item, screenPos: sp, holoPos, saved, focusPose,
        fx: 0, fxTarget: 1, cam: makeAnim(saved, focusPose), lastRefresh: 0,
        pulses: vein?.metadata?.path ? createDataPulses(scene, vein.metadata.path) : null,
        ring: createRing(scene),
      }
      holo.draw(getInfo(id))
      onChange?.(id)
    },

    exit() {
      if (!focus || focus.fxTarget === 0) return
      focus.fxTarget = 0
      focus.cam = makeAnim(getPose(), focus.saved)
      onChange?.(null)
    },

    refresh() { if (focus) holo.draw(getInfo(focus.id)) },

    tick(dt, t) {
      if (!focus) return
      const f = focus
      const items = getItems()

      if (f.cam && f.cam.p < 1) {
        f.cam.p = Math.min(1, f.cam.p + dt / CAM_SECONDS)
        applyPose(f.cam, ease(f.cam.p))
      }
      const step = (dt / FX_SECONDS) * Math.sign(f.fxTarget - f.fx)
      f.fx = f.fxTarget === 1 ? Math.min(1, f.fx + step) : Math.max(0, f.fx + step)
      const e = ease(clamp01(f.fx))

      if (f.lastE === undefined || Math.abs(e - f.lastE) > 0.002) {
        f.lastE = e
        Object.entries(items.machines).forEach(([id, it]) => {
          if (id === f.id || !it.mesh) return
          setGroupVisibility(it.mesh, 1 - DIM * e)
          if (items.veins[id]) setGroupVisibility(items.veins[id], 1 - 0.75 * e)
        })
        setBoxGlow(f.item.box?.mesh, 1 + 1.6 * e)
        setEmissiveBoost(items.veins[f.id]?.material, 1 + 2.5 * e)
      }

      holo.update(clamp01((f.fx - 0.35) / 0.65), f.screenPos, f.holoPos, t)
      f.pulses?.update(t, f.item.mesh.metadata.status === 'offline' ? 0 : e) // offline fließen keine Daten
      f.ring.update(t, e, f.item.mesh.position)

      if (t - f.lastRefresh > REFRESH_SECONDS) { holo.draw(getInfo(f.id)); f.lastRefresh = t }

      if (f.fxTarget === 0 && f.fx <= 0 && (!f.cam || f.cam.p >= 1)) { restore(f); focus = null }
    },

    dispose() {
      scene.onPointerObservable.remove(pointerObserver)
      if (focus) { restore(focus); focus = null }
      holo.dispose()
    },
  }
}