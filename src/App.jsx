import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  Engine,
  Scene,
  ArcRotateCamera,
  Vector3,
  Color3,
  Color4,
  Plane,
  Matrix,
  Animation,
  PointerEventTypes,
  HemisphericLight,
  DirectionalLight,
  ShadowGenerator,
  DefaultRenderingPipeline,
  GlowLayer,
} from '@babylonjs/core'
import { Chart, registerables } from 'chart.js'
Chart.register(...registerables)
import { subscribeShopfloorStream } from './services/shopfloorStream'
import { createCrewFeed, loadRoleNames } from './services/crewFeed'
import { assignmentBlock, assignMember, unassignMember } from './services/crewAssignments'
import { CREW_FILTERS, filterCrew } from './services/crewFilter'
import { loadLayout, saveMachinePosition, resetLayout } from './services/layoutStorage'
import { buildEnvironment, GRID_CELL } from './scene/buildEnvironment'
import { loadMachineVisual } from './scene/machineShapes'
import { buildConnectorBox } from './scene/buildConnectorBox'
import { setMachineStatus, drawMachineScreen, setScreenHover, tickMachine } from './scene/buildMachine'
import { normalizeMachine, STATUS_META, ITEM_STATE_META, OP_MODE_META, formatSince } from './services/machineInfo'
import { createFocusController } from './scene/focusMode'
import { drawFloorVein } from './scene/buildVeins'
import { createTileHighlight } from './scene/tileHighlight'
import { createCrewArea } from './scene/crewArea'
import { createMachineGhosts } from './scene/machineGhosts'
import { statueInfoOf } from './scene/buildStatue'
import { createHallOutline } from './scene/hallOutline'
import {
  FOOTPRINT, cellToWorld, worldToCell, cellsOf, isAreaFree,
} from './scene/layoutGrid'
import CrewHud from './components/CrewHud'
import MachineLevelRow from './components/MachineLevelRow'
import { placeNewItems } from './scene/defaultLayout'
import './App.css'

const TENANT_ID = 'schwarzwald-metallwaren'
const FLOOR_Y = 0.02      // Maschinen stehen auf dem Boden
const LIFT = 0.35         // so weit wird eine Maschine beim Ziehen angehoben
const DRAG_START_PX = 6   // erst ab hier wird aus einem Klick auf eine Statue ein Ziehen

// Maschinen-ID aus einem (Kind-)Mesh ermitteln (rootMesh.metadata.machineId)
function machineIdOf(node) {
  while (node) {
    if (node.metadata?.machineId) return node.metadata.machineId
    node = node.parent
  }
  return null
}

// Live-Daten (Status, Fehlercode, Name …) auf Signalturm und Pult-Display anwenden
function applyMachineInfo(mesh, raw) {
  const info = normalizeMachine(raw)
  setMachineStatus(mesh, info.status)
  drawMachineScreen(mesh, {
    name: info.name,
    status: info.status,
    error_code: info.error_code,
    manufacturer: info.manufacturer,
    model: info.model,
    machinery_item_state: info.machinery_item_state,
    machinery_operation_mode: info.machinery_operation_mode,
    temperature: info.temperature,
    parts_produced: info.parts_produced,
    offline: info.offline,
    last_seen: info.last_seen,
  })
}

// Boden-Ader neu zeichnen (nach Spawn und nach jedem Verschieben)
function redrawVein(scene, items, id) {
  const item = items.machines[id]
  if (!item) return
  items.veins[id]?.dispose()
  const w = cellToWorld(item.col, item.row)
  items.veins[id] = drawFloorVein(
    scene, id,
    new Vector3(item.box.x, 0, item.box.z),
    new Vector3(w.x, 0, w.z),
    item.localIdx
  )
}

export default function App() {
    const canvasRef = useRef(null)
  const streamRef = useRef(null)
  const [streamStatus, setStreamStatus] = useState('disconnected')
  const [streamReady, setStreamReady] = useState(false)
  const [machines, setMachines] = useState([])
  const [crewData, setCrewData] = useState({ members: [], requirements: [], loaded: false })
  const crew = crewData.members
  const [crewError, setCrewError] = useState(null)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [historyMachine, setHistoryMachine] = useState(null)
  const [historyData, setHistoryData] = useState(null)
  const [hudOpen, setHudOpen] = useState(true)
  const [hudData, setHudData] = useState(null)
  const [hudStatusHistory, setHudStatusHistory] = useState([])
  const [historyStatusHistory, setHistoryStatusHistory] = useState([])
  const [layoutMode, setLayoutMode] = useState(false)
  const [showCrew, setShowCrew] = useState(false)
  const [crewFilter, setCrewFilter] = useState('all')
  const [crewSearch, setCrewSearch] = useState('')
  const [roleNames, setRoleNames] = useState(null)
  const [savedToast, setSavedToast] = useState(false)
  const [crewDetailId, setCrewDetailId] = useState(null) // Mitglied, dessen Details offen sind
  const [assignError, setAssignError] = useState(null) // Grund, warum eine Zuweisung nicht ging
  const [focusId, setFocusId] = useState(null) // Leitstand-Modus (Kamerafahrt zum Bedienpult)
  const [hover, setHover] = useState(null) // { id, pinned } — Info-Karte am Bedienpult

  const sceneRef = useRef(null)
  const shadowRef = useRef(null)
  const highlightRef = useRef(null)
  const cancelDragRef = useRef(null)
  const layoutModeRef = useRef(false)
  const hoverRef = useRef(null)
  const focusRef = useRef(null)
  const crewAreaRef = useRef(null)
  const ghostsRef = useRef(null)
  const cancelAssignRef = useRef(null)
  const crewDataRef = useRef(null)
  crewDataRef.current = crewData
  const crewFeedRef = useRef(null)
  const roleNamesRef = useRef(null)
  roleNamesRef.current = roleNames || {}
  const turnTagRef = useRef(null) // Hinweis am Mauszeiger, was sich beim Ziehen dreht
  const cardRef = useRef(null)
  const lastHighlightRef = useRef(null)
  const machinesRef = useRef([])
  machinesRef.current = machines
  // machines[id] = { mesh, col, row, box, localIdx } · boxes[id] = { mesh, x, z, col, row }
  const renderedItemsRef = useRef({ machines: {}, boxes: {}, veins: {} })

  // Layout-Modus-Flag für die Szene; beim Ausschalten Drag abbrechen und Highlight ausblenden
  useEffect(() => {
    layoutModeRef.current = layoutMode
    cancelAssignRef.current?.()
    if (layoutMode) { setCrewDetailId(null); hoverRef.current = null; setHover(null); focusRef.current?.exit() }
    if (!layoutMode) {
      cancelDragRef.current?.()
      highlightRef.current?.hide()
      if (canvasRef.current) canvasRef.current.style.cursor = ''
    }
  }, [layoutMode])

  // Holo-Display im Leitstand mit neuen Live-Daten aktualisieren
  useEffect(() => { focusRef.current?.refresh() }, [machines])

  // Crew-Kreis über der Halle: nur auf Knopfdruck und nie zwischen Kamera und Leitstand
  useEffect(() => {
    crewAreaRef.current?.setMembers(crew)
    ghostsRef.current?.setMembers(crew)
  }, [crew])
  useEffect(() => {
    const hidden = !showCrew || !!focusId
    if (hidden) { cancelAssignRef.current?.(); setCrewDetailId(null) }
    crewAreaRef.current?.setHidden(hidden)
    ghostsRef.current?.setHidden(hidden)
  }, [showCrew, focusId])

  useEffect(() => {
    crewAreaRef.current?.setSelected(crewDetailId)
    ghostsRef.current?.setSelected(crewDetailId)
  }, [crewDetailId])

  useEffect(() => {
    if (!assignError) return
    const timer = setTimeout(() => setAssignError(null), 6000)
    return () => clearTimeout(timer)
  }, [assignError])

  // Rollennamen für die Suche, erst wenn die Crew gebraucht wird
  useEffect(() => {
    if (!showCrew || roleNames) return
    loadRoleNames().then(setRoleNames).catch((err) => console.error('[Crew Roles Error]', err))
  }, [showCrew, roleNames])

  // Filter und Suche blenden die übrigen Statuen ab. Im Layout-Modus ist die Filterleiste
  // nicht zu sehen, deshalb wirkt der Filter dort auch nicht.
  const matchingCrew = useMemo(
    () => filterCrew(crew, crewFilter, crewSearch, roleNames || {}),
    [crew, crewFilter, crewSearch, roleNames]
  )
  const crewFiltered = crewFilter !== 'all' || crewSearch.trim() !== ''
  useEffect(() => {
    const ids = crewFiltered && !layoutMode ? new Set(matchingCrew.map((m) => m.member_id)) : null
    crewAreaRef.current?.setMatching(ids)
    ghostsRef.current?.setMatching(ids)
  }, [matchingCrew, crewFiltered, layoutMode])

  // Pult-Display heller, solange die Karte zu dieser Maschine offen ist
  useEffect(() => {
    const items = renderedItemsRef.current.machines
    const prev = lastHighlightRef.current
    if (prev && prev !== hover?.id && items[prev]?.mesh) setScreenHover(items[prev].mesh, false)
    if (hover?.id && items[hover.id]?.mesh) setScreenHover(items[hover.id].mesh, true)
    lastHighlightRef.current = hover?.id ?? null
  }, [hover])

  useEffect(() => {
    const canvas = canvasRef.current
    const engine = new Engine(canvas, true)
    const scene = new Scene(engine)
    scene.doNotHandleCursors = true // sonst setzt Babylon den Mauszeiger bei jeder Bewegung zurück
    sceneRef.current = scene

    scene.clearColor = new Color3(0.015, 0.017, 0.022)

    // Blick von vorne links auf die Maschinenfronten (+z), wie im Mockup
    const camera = new ArcRotateCamera('camera', (3 * Math.PI) / 4, Math.PI / 3.8, 48, new Vector3(0, 0, 2), scene)
    camera.attachControl(canvas, true)
    camera.lowerRadiusLimit = 8
    camera.upperRadiusLimit = 90
    camera.upperBetaLimit = Math.PI / 2 - 0.08
    camera.wheelDeltaPercentage = 0.01
    camera.panningSensibility = 60
    camera.minZ = 0.5
    camera.maxZ = 400

    const hemiLight = new HemisphericLight('hemi', new Vector3(0, 1, 0), scene)
    hemiLight.intensity = 0.5
    hemiLight.diffuse = new Color3(0.6, 0.7, 0.85)
    hemiLight.groundColor = new Color3(0.08, 0.1, 0.14)

    const dirLight = new DirectionalLight('dir', new Vector3(0.45, -1, -0.55), scene)
    dirLight.position = new Vector3(-20, 45, 25)
    dirLight.diffuse = new Color3(0.95, 0.97, 1.0)
    dirLight.intensity = 1.5

    const shadowGenerator = new ShadowGenerator(2048, dirLight)
    shadowGenerator.useBlurExponentialShadowMap = true
    shadowGenerator.blurKernel = 16
    shadowRef.current = shadowGenerator

    const glowLayer = new GlowLayer('glow', scene, { renderingGroupId: 0 }) // unter dem Leitstand-Display, nicht darüber
    glowLayer.intensity = 0.55

    const pipeline = new DefaultRenderingPipeline('pipeline', true, scene, [camera])
    pipeline.bloomEnabled = true
    pipeline.bloomThreshold = 0.7
    pipeline.bloomWeight = 0.3
    pipeline.imageProcessing.contrast = 1.2
    pipeline.imageProcessing.exposure = 1.05
    pipeline.imageProcessing.vignetteEnabled = true
    pipeline.imageProcessing.vignetteWeight = 0.8
    pipeline.imageProcessing.vignetteColor = new Color4(0, 0, 0, 1)
    pipeline.fxaaEnabled = true

    buildEnvironment(scene, shadowGenerator)

    const crewArea = createCrewArea(scene, { shadowGenerator, glowLayer })
    crewAreaRef.current = crewArea
    const ghosts = createMachineGhosts(scene, { glowLayer }, (id) => renderedItemsRef.current.machines[id]?.mesh)
    ghostsRef.current = ghosts
    const hallOutline = createHallOutline(scene)

    // ---------------- Layout-Modus: Drag & Drop mit Snapping ----------------
    const highlight = createTileHighlight(scene, GRID_CELL, FOOTPRINT.length)
    highlight.meshes.forEach((m) => glowLayer.addExcludedMesh(m))
    highlightRef.current = highlight

    const groundPlane = Plane.FromPositionAndNormal(Vector3.Zero(), Vector3.Up())
    const pointerOnPlane = (plane) => {
      const ray = scene.createPickingRay(scene.pointerX, scene.pointerY, Matrix.Identity(), camera)
      const dist = ray.intersectsPlane(plane)
      return dist == null ? null : ray.origin.add(ray.direction.scale(dist))
    }
    const groundPoint = () => pointerOnPlane(groundPlane)
    const pickMachineId = () => {
      const pick = scene.pick(scene.pointerX, scene.pointerY, (m) => m.isPickable && machineIdOf(m) !== null)
      return pick?.hit ? machineIdOf(pick.pickedMesh) : null
    }

    let drag = null // { id, startCol, startRow, offX, offZ, col, row, ok }

    const endDrag = (commit) => {
      if (!drag) return
      const d = drag
      drag = null
      highlight.hide()
      canvas.style.cursor = ''

      const items = renderedItemsRef.current
      const item = items.machines[d.id]
      if (!item?.mesh) return

      const target = commit && d.ok ? { col: d.col, row: d.row } : { col: d.startCol, row: d.startRow }
      const moved = target.col !== d.startCol || target.row !== d.startRow
      item.col = target.col
      item.row = target.row

      // Einrasten (kurze Animation von der angehobenen Position zur Zellmitte)
      const w = cellToWorld(target.col, target.row)
      Animation.CreateAndStartAnimation(
        'snap', item.mesh, 'position', 60, 8,
        item.mesh.position.clone(), new Vector3(w.x, FLOOR_Y, w.z),
        Animation.ANIMATIONLOOPMODE_CONSTANT
      )
      redrawVein(scene, items, d.id)

      if (moved) {
        saveMachinePosition(d.id, target.col, target.row)
        setSavedToast(true)
        setTimeout(() => setSavedToast(false), 1500)
      }
    }
    cancelDragRef.current = () => endDrag(false)

    // Pre-Observable: läuft VOR der Kamera-Steuerung. Mit skipOnPointerObservable
    // bekommt die Kamera Klick/Drag auf einer Maschine nicht mit (kein Mitdrehen).
    // --- Inspect-Modus (Layout-Modus aus): Hover über eine Maschine zeigt die Detail-Karte, Klick fixiert sie ---
    const focusCtl = createFocusController({
      scene, camera, glowLayer,
      getItems: () => renderedItemsRef.current,
      getInfo: (id) => {
        const raw = machinesRef.current.find((m) => m.machine_id === id)
        if (!raw) return null
        const info = normalizeMachine(raw)
        return { ...info, since: formatSince(info.status_at) }
      },
      onChange: (id) => setFocusId(id),
    })
    focusRef.current = focusCtl

    // Maschine (und getroffenes Teil) unter dem Cursor; ein Körper davor verdeckt dahinterliegende
    const pickFront = () => {
      const nearest = (test) => {
        // Mit eigenem Filter prüft Babylon auch ausgeblendete Meshes, darum isEnabled
        const pick = scene.pick(scene.pointerX, scene.pointerY, (m) => m.isPickable && m.isEnabled() && test(m))
        return pick?.hit ? pick : null
      }
      // Die Schiene ist nur ein Griff: sie verdeckt weder Statuen noch Maschinen
      return nearest((m) => statueInfoOf(m) !== null || machineIdOf(m) !== null) || nearest(crewArea.isRail)
    }
    const pickMachine = () => {
      const mesh = pickFront()?.pickedMesh
      const id = mesh && machineIdOf(mesh)
      return id ? { id, part: mesh.name } : null
    }
    const setHoverTarget = (id) => {
      const cur = hoverRef.current
      if (focusCtl.isActive() || cur?.pinned || (cur?.id ?? null) === id) return
      hoverRef.current = id ? { id, pinned: false } : null
      setHover(hoverRef.current)
    }

    scene.onPointerObservable.add((info) => {
      if (info.type === PointerEventTypes.POINTERDOUBLETAP) {
        if (focusCtl.isActive()) { focusCtl.exit(); return }
        const hit = pickMachine()
        if (hit) {
          // Doppelklick auf irgendein Teil der Maschine = Klick aufs Bedienpult → Leitstand betreten
          hoverRef.current = null
          setHover(null)
          focusCtl.enter(hit.id)
        } else if (hoverRef.current?.pinned) {
          hoverRef.current = null
          setHover(null)
        }
        return
      }
      if (info.type !== PointerEventTypes.POINTERTAP || layoutModeRef.current) return // TAP = Klick ohne Drag
      if (focusCtl.isActive()) { focusCtl.exit(); return } // Klick irgendwo → Leitstand verlassen
      const mesh = pickFront()?.pickedMesh
      if (statueInfoOf(mesh)) return // Klick auf eine Statue: siehe endAssign
      if (!mesh) setCrewDetailId(null)
      const hit = pickMachine()
      if (hit && /-(panel|screen|keys)$/.test(hit.part)) {
        // Klick aufs Bedienpult → Leitstand betreten
        hoverRef.current = null
        setHover(null)
        focusCtl.enter(hit.id)
      } else if (hit) {
        hoverRef.current = { id: hit.id, pinned: true }
        setHover(hoverRef.current)
      } else if (hoverRef.current?.pinned) {
        hoverRef.current = null
        setHover(null)
      }
    })

    // Ziehen an der Schiene dreht nur den Crew-Kreis, Ziehen daneben (Kamera) nur die Halle.
    // Was sich drehen würde, leuchtet schon vor dem Klick und steht am Mauszeiger.
    let crewDrag = null // { plane, angle }
    let hallDrag = false
    const showTag = (text, event, blocked = false) => {
      const tag = turnTagRef.current
      if (!tag) return
      tag.style.opacity = text ? '1' : '0'
      if (!text) return
      tag.textContent = text
      tag.classList.toggle('blocked', blocked)
      const x = Math.max(8, Math.min(event.clientX + 16, window.innerWidth - tag.offsetWidth - 8))
      tag.style.transform = `translate(${x}px, ${event.clientY + 18}px)`
    }
    const showTurnTarget = (target, event) => {
      crewArea.setLit(target === 'crew')
      hallOutline.setLit(target === 'hall')
      showTag(target && (target === 'crew' ? '↻ Crew drehen' : '↻ Halle drehen'), event)
    }

    // Statue auf eine Maschine ziehen weist zu. Eine Geisterstatue wegziehen löst die Zuweisung,
    // auf einer anderen Maschine abgelegt zieht sie dorthin um.
    let assignDrag = null // { member, from, startX, startY, preview, target, block }
    const memberById = (id) => crewDataRef.current.members.find((m) => m.member_id === id)
    const machineName = (id) => {
      const raw = machinesRef.current.find((m) => m.machine_id === id)
      return (raw && normalizeMachine(raw).name) || id
    }
    // Maschine unter dem Mauszeiger, sonst die, auf oder direkt vor deren Stellfläche der Punkt liegt
    const machineAt = (foot) => {
      const picked = pickMachineId()
      if (picked || !foot) return picked
      const { col, row } = worldToCell(foot.x, foot.z)
      const standsAt = (r) => Object.entries(renderedItemsRef.current.machines)
        .find(([, it]) => cellsOf(it.col, it.row, FOOTPRINT).some((c) => c[0] === col && c[1] === r))?.[0]
      return standsAt(row) || standsAt(row - 1) || null
    }

    const startAssign = (info, { memberId, assignedTo }) => {
      const member = memberById(memberId)
      if (!member) return
      assignDrag = { member, from: assignedTo || null, startX: info.event.clientX, startY: info.event.clientY, preview: null, target: null, block: null }
      camera.inertialAlphaOffset = 0
      camera.inertialBetaOffset = 0
    }
    const moveAssign = (event) => {
      const d = assignDrag
      if (!d.preview) {
        if (Math.hypot(event.clientX - d.startX, event.clientY - d.startY) < DRAG_START_PX) return
        d.preview = ghosts.createPreview(d.member)
        crewArea.setSpotlight(d.member.member_id)
        if (d.from) ghosts.lift(d.member.member_id, d.from)
        setHoverTarget(null)
        showTurnTarget(null)
        setAssignError(null)
        canvas.style.cursor = 'grabbing'
      }
      const foot = groundPoint()
      d.target = machineAt(foot)
      const items = renderedItemsRef.current
      const item = d.target && items.machines[d.target]
      d.block = !d.target || d.target === d.from ? null
        : assignmentBlock(d.member, d.target, crewDataRef.current, roleNamesRef.current)

      if (item) highlight.show(cellsOf(item.col, item.row, FOOTPRINT), !d.block)
      else highlight.hide()
      if (item && !d.block) d.preview.snapTo(d.target)
      else d.preview.moveTo(foot)

      const { name } = d.member
      if (d.block) showTag(`✕ ${d.block}`, event, true)
      else if (d.target && d.target === d.from) showTag(`${name} bleibt an ${machineName(d.from)}`, event)
      else if (d.target) showTag(`${name} → ${machineName(d.target)}`, event)
      else showTag(d.from ? `Loslassen: ${name} von ${machineName(d.from)} lösen` : `${name} auf eine Maschine ziehen`, event)
    }
    const endAssign = async (commit) => {
      const d = assignDrag
      if (!d) return
      assignDrag = null
      canvas.style.cursor = ''
      showTurnTarget(null)
      if (!d.preview) { // nur ein Klick: Details zeigen
        if (commit) setCrewDetailId(d.member.member_id)
        return
      }
      highlight.hide()
      crewArea.setSpotlight(null)

      const id = d.member.member_id
      const assign = d.target && d.target !== d.from
      const unassign = d.from && d.target !== d.from
      try {
        if (!commit || (!assign && !unassign)) return
        if (d.block) throw new Error(d.block)
        if (!d.target) d.preview.moveTo(null)
        // Beim Umziehen zuerst zuweisen: klappt das nicht, bleibt alles, wie es war
        if (assign) await assignMember(TENANT_ID, id, d.target)
        if (unassign) await unassignMember(TENANT_ID, id, d.from)
      } catch (err) {
        if (sceneRef.current === scene) setAssignError(err.message)
      } finally {
        // Den bestätigten Stand holen, falls das Live-Event ausbleibt
        if (commit && !d.block && (assign || unassign)) await crewFeed.load()
        if (sceneRef.current === scene) {
          d.preview.dispose()
          if (!assignDrag) ghosts.lift(null)
        }
      }
    }
    cancelAssignRef.current = () => endAssign(false)
    const endTurn = () => {
      crewDrag = null
      hallDrag = false
      canvas.style.cursor = ''
      showTurnTarget(null)
    }
    canvas.addEventListener('pointerleave', () => {
      setHoverTarget(null)
      if (!crewDrag && !hallDrag) showTurnTarget(null)
    })
    const handleCrewPointer = (info) => {
      if (assignDrag) {
        info.skipOnPointerObservable = true
        if (info.type === PointerEventTypes.POINTERMOVE) moveAssign(info.event)
        if (info.type === PointerEventTypes.POINTERUP) endAssign(true)
        return
      }
      if (info.type === PointerEventTypes.POINTERDOWN && info.event.button === 0 && !focusCtl.ownsCamera()) {
        const pick = pickFront()
        const statue = statueInfoOf(pick?.pickedMesh)
        if (statue) {
          startAssign(info, statue)
          info.skipOnPointerObservable = true
          return
        }
        if (!crewArea.isCrew(pick?.pickedMesh)) {
          hallDrag = true
          return
        }
        crewDrag = {
          plane: Plane.FromPositionAndNormal(pick.pickedPoint, Vector3.Up()),
          angle: crewArea.angleOf(pick.pickedPoint),
        }
        showTurnTarget('crew', info.event)
        camera.inertialAlphaOffset = 0 // ein Nachlaufen der Halle beenden
        camera.inertialBetaOffset = 0
        canvas.style.cursor = 'grabbing'
        info.skipOnPointerObservable = true
      } else if (info.type === PointerEventTypes.POINTERMOVE && crewDrag) {
        info.skipOnPointerObservable = true
        showTurnTarget('crew', info.event)
        const point = pointerOnPlane(crewDrag.plane)
        if (!point) return
        const angle = crewArea.angleOf(point)
        crewArea.turn(angle - crewDrag.angle)
        crewDrag.angle = angle
      } else if (info.type === PointerEventTypes.POINTERUP && (crewDrag || hallDrag)) {
        endTurn()
      }
    }

    scene.onPrePointerObservable.add((info) => {
      if (!layoutModeRef.current) {
        handleCrewPointer(info)
        if (info.type === PointerEventTypes.POINTERMOVE && !crewDrag && !assignDrag) {
          const showTurn = crewArea.isShown() && !focusCtl.ownsCamera()
          if (hallDrag) {
            if (showTurn) showTurnTarget('hall', info.event)
            canvas.style.cursor = 'grabbing'
            return
          }
          const mesh = pickFront()?.pickedMesh
          const id = mesh ? machineIdOf(mesh) : null
          setHoverTarget(id)
          canvas.style.cursor = id ? 'pointer' : showTurn ? 'grab' : ''
          const statue = showTurn ? statueInfoOf(mesh) : null
          const member = statue && memberById(statue.memberId)
          showTurnTarget(id || member || !showTurn ? null : crewArea.isRail(mesh) ? 'crew' : 'hall', info.event)
          if (member) {
            showTag(statue.assignedTo ? `✋ ${member.name}: wegziehen zum Lösen · Klick: Details` : `✋ ${member.name}: auf Maschine ziehen · Klick: Details`, info.event)
          }
        }
        return
      }
      const items = renderedItemsRef.current

      if (info.type === PointerEventTypes.POINTERDOWN) {
        if (info.event.button !== 0) return
        const id = pickMachineId()
        const item = id && items.machines[id]
        if (!item?.mesh) return
        const gp = groundPoint()
        if (!gp) return

        scene.stopAnimation(item.mesh)
        drag = {
          id, startCol: item.col, startRow: item.row,
          offX: item.mesh.position.x - gp.x, offZ: item.mesh.position.z - gp.z,
          col: item.col, row: item.row, ok: true,
        }
        item.mesh.position.y = FLOOR_Y + LIFT
        highlight.show(cellsOf(item.col, item.row, FOOTPRINT), true)
        canvas.style.cursor = 'grabbing'
        info.skipOnPointerObservable = true
        return
      }

      if (info.type === PointerEventTypes.POINTERMOVE) {
        if (!drag) {
          // Hover: Kachel zeigen, auf der die Maschine gerade steht bzw. beim Loslassen einrastet
          const id = pickMachineId()
          const item = id && items.machines[id]
          if (item) {
            highlight.show(cellsOf(item.col, item.row, FOOTPRINT), true)
            canvas.style.cursor = 'grab'
          } else {
            highlight.hide()
            canvas.style.cursor = ''
          }
          return
        }

        info.skipOnPointerObservable = true
        const item = items.machines[drag.id]
        const gp = groundPoint()
        if (!item?.mesh || !gp) return
        const x = gp.x + drag.offX
        const z = gp.z + drag.offZ
        item.mesh.position.set(x, FLOOR_Y + LIFT, z)

        // Ziel-Zelle live berechnen: Cyan = frei, Rot = belegt/außerhalb
        const { col, row } = worldToCell(x, z)
        const ok = isAreaFree(items, col, row, FOOTPRINT, drag.id)
        drag.col = col
        drag.row = row
        drag.ok = ok
        highlight.show(cellsOf(col, row, FOOTPRINT), ok)
        return
      }

      if (info.type === PointerEventTypes.POINTERUP && drag) {
        info.skipOnPointerObservable = true
        endDrag(true)
      }
    })

    const handleKeyDown = (e) => {
      if (e.key !== 'Escape') return
      if (assignDrag) { endAssign(false); return }
      endDrag(false)
      focusCtl.exit()
      setCrewDetailId(null)
      if (hoverRef.current) { hoverRef.current = null; setHover(null) }
    }
    const handlePointerUp = () => { // Loslassen außerhalb des Canvas
      if (drag) endDrag(true)
      if (crewDrag || hallDrag) endTurn()
      if (assignDrag) endAssign(false)
    }
    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('pointerup', handlePointerUp)

    let lastAlpha = camera.alpha
    scene.onBeforeRenderObservable.add(() => {
      const t = performance.now() / 1000
      const inFocus = focusCtl.ownsCamera() // die Kamerafahrt zählt nicht als Drehung der Halle
      focusCtl.tick(engine.getDeltaTime() / 1000, t)
      if (!inFocus && camera.alpha !== lastAlpha) crewArea.orbitWith(camera.alpha - lastAlpha, camera.target)
      lastAlpha = camera.alpha
      crewArea.tick(engine.getDeltaTime() / 1000, t)
      ghosts.tick(engine.getDeltaTime() / 1000)
      const items = renderedItemsRef.current
      Object.values(items.machines).forEach((it) => it.mesh && tickMachine(it.mesh, t))

      const h = hoverRef.current
      const el = cardRef.current
      if (!h || !el) return
      const anchor = items.machines[h.id]?.anchor
      if (!anchor) return
      const pos = anchor.getAbsolutePosition().add(new Vector3(0, 0.7, 0))
      const rw = engine.getRenderWidth(), rh = engine.getRenderHeight()
      const p = Vector3.Project(pos, Matrix.Identity(), scene.getTransformMatrix(), camera.viewport.toGlobal(rw, rh))
      const x = (p.x * canvas.clientWidth) / rw
      const y = (p.y * canvas.clientHeight) / rh
      el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`
      el.style.opacity = p.z > 0 && p.z < 1 ? '1' : '0'
    })

    engine.runRenderLoop(() => scene.render())
    const handleResize = () => engine.resize()
    window.addEventListener('resize', handleResize)

    const crewFeed = createCrewFeed(TENANT_ID, setCrewData, setCrewError)
    crewFeedRef.current = crewFeed
    crewFeed.load()

    const stream = subscribeShopfloorStream(
      TENANT_ID,
      (incomingMachines) => {
        setMachines((prev) => {
          const byId = Object.fromEntries(prev.map((m) => [m.machine_id, m]))
          incomingMachines.forEach((m) => {
            if (m.machine_id) byId[m.machine_id] = { ...byId[m.machine_id], ...m }
          })
          return Object.values(byId)
        })
      },
      (status) => setStreamStatus(status),
      { onCrewEvent: crewFeed.handleEvent, onConnected: crewFeed.load }
    )
    streamRef.current = stream
    setStreamReady(true)

    return () => {
      stream.close()
      crewFeed.close()
      window.removeEventListener('resize', handleResize)
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('pointerup', handlePointerUp)
      focusCtl.dispose()
      crewArea.dispose()
      ghosts.dispose()
      engine.dispose()
      focusRef.current = null
      crewAreaRef.current = null
      ghostsRef.current = null
      cancelAssignRef.current = null
      sceneRef.current = null
      shadowRef.current = null
      highlightRef.current = null
      cancelDragRef.current = null
      renderedItemsRef.current = { machines: {}, boxes: {}, veins: {} }
    }
  }, [])

  // Boxen und Maschinen auf Gitterzellen platzieren (gespeicherte Positionen haben Vorrang)
  useEffect(() => {
    const scene = sceneRef.current
    if (!scene || machines.length === 0) return
    const items = renderedItemsRef.current

    // Live-Update: Status, Display, Signalturm
    machines.forEach((m) => {
      const mesh = items.machines[m.machine_id]?.mesh
      if (mesh) applyMachineInfo(mesh, m)
    })

    // Die Box steht nur in der Übersicht. Telemetrie kann vorher eintreffen, dann noch nicht platzieren.
    const known = machines.filter((m) => m.box_id !== undefined)
    // Reserviert die Zellen sofort und verhindert Doppel-Spawn während des Ladens
    const { boxIds, machineIds } = placeNewItems(items, known, loadLayout())
    boxIds.forEach((id) => {
      const box = items.boxes[id]
      box.mesh = buildConnectorBox(scene, id, box.x, box.z)
    })
    machineIds.forEach((id) => {
      const item = items.machines[id]
      const m = known.find((x) => x.machine_id === id)

      loadMachineVisual(scene, id, normalizeMachine(m).status).then(({ rootMesh }) => {
        if (sceneRef.current !== scene) { rootMesh.dispose(); return }
        rootMesh.metadata = { ...rootMesh.metadata, machineId: id }
        rootMesh.getChildMeshes().forEach((c) => {
          c.isPickable = true // für Hover/Drag im Layout-Modus
          shadowRef.current?.addShadowCaster(c)
        })
        const w = cellToWorld(item.col, item.row)
        rootMesh.position.set(w.x, FLOOR_Y, w.z)
        item.mesh = rootMesh
        item.anchor = rootMesh.getChildMeshes().find((c) => c.name.endsWith('-beacon'))
        applyMachineInfo(rootMesh, machinesRef.current.find((x) => x.machine_id === id) || m)
        redrawVein(scene, items, id)
      })
    })
  }, [machines])

  // History-Daten laden + Chart.js rendern wenn History-Panel geöffnet wird
  const chartRefs = useRef({ temp: null, parts: null, itemstate: null, opmode: null })
  const hudChartRefs = useRef({ temp: null, parts: null, itemstate: null, opmode: null })
  useEffect(() => {
    if (!historyOpen || !historyMachine || !streamRef.current) return
    let cancelled = false
    ;(async () => {
      const data = await streamRef.current.fetchTelemetryHistory(historyMachine.machine_id, 100)
      if (!cancelled) setHistoryData(data)
      const sData = await streamRef.current.fetchStatusHistory(historyMachine.machine_id, 100)
      if (!cancelled) {
        setHistoryStatusHistory(sData.history ? [...sData.history].sort((a, b) => new Date(a.time) - new Date(b.time)) : [])
      }
    })()
    return () => { cancelled = true }

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [historyOpen, historyMachine])

  // HUD-Daten laden wenn Fokus-Modus aktiv und HUD eingeblendet
  const hudDataFetchRef = useRef({ cancelled: false })
  useEffect(() => {
    if (!focusId || !hudOpen || !streamReady) { setHudData(null); return }
    const m = machinesRef.current.find((x) => x.machine_id === focusId)
    if (!m) { setHudData(null); return }
    hudDataFetchRef.current.cancelled = false
    ;(async () => {
      const data = await streamRef.current.fetchTelemetryHistory(m.machine_id, 60)
      if (!hudDataFetchRef.current.cancelled) setHudData(data)
    })()
    return () => { hudDataFetchRef.current.cancelled = true }

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusId, hudOpen, streamReady])

  useEffect(() => {
    if (!historyData || !historyMachine) return
    const ctxTemp = document.getElementById('history-temp-chart')
    const ctxParts = document.getElementById('history-parts-chart')
    const ctxItemState = document.getElementById('history-itemstate-chart')
    const ctxOpMode = document.getElementById('history-opmode-chart')
    if (!ctxTemp || !ctxParts || !ctxItemState || !ctxOpMode) return

    // Alte Charts zerstören
    Object.values(chartRefs.current).forEach((c) => c?.destroy())
    chartRefs.current.temp = null
    chartRefs.current.parts = null
    chartRefs.current.itemstate = null
    chartRefs.current.opmode = null

    const points = historyData.history.slice().reverse()
    const labels = points.map((p) => p.time)
    const temps = points.map((p) => p.temperature)
    const parts = points.map((p) => p.parts_produced)

    chartRefs.current.temp = new Chart(ctxTemp.getContext('2d'), {
      type: 'line',
      data: { labels, datasets: [{ label: 'Temperatur (°C)', data: temps, borderColor: '#00e5ff', backgroundColor: '#00e5ff22', borderWidth: 2, pointRadius: 0, fill: true, tension: 0.4 }] },
      options: { responsive: true, maintainAspectRatio: false, animation: { duration: 0 }, scales: { x: { ticks: { color: '#6b8a94', font: { size: 9 }, maxTicksLimit: 6 }, grid: { color: '#1a2634' } }, y: { ticks: { color: '#6b8a94', font: { size: 9 } }, grid: { color: '#1a2634' }, title: { display: true, text: 'Temperatur (°C)', color: '#a1aab8', font: { size: 10 } } } }, plugins: { legend: { labels: { color: '#e6f9ff', font: { size: 11 } } } } },
    })
    chartRefs.current.parts = new Chart(ctxParts.getContext('2d'), {
      type: 'line',
      data: { labels, datasets: [{ label: 'Teile produziert', data: parts, borderColor: '#b7e08a', backgroundColor: '#b7e08a22', borderWidth: 2, pointRadius: 0, fill: true, tension: 0.4 }] },
      options: { responsive: true, maintainAspectRatio: false, animation: { duration: 0 }, scales: { x: { ticks: { color: '#6b8a94', font: { size: 9 }, maxTicksLimit: 6 }, grid: { color: '#1a2634' } }, y: { ticks: { color: '#6b8a94', font: { size: 9 } }, grid: { color: '#1a2634' }, title: { display: true, text: 'Teile', color: '#a1aab8', font: { size: 10 } } } }, plugins: { legend: { labels: { color: '#e6f9ff', font: { size: 11 } } } } },
    })

    // ItemState Donut (Backend-Verteilung mit Fallback aus Historie)
    let isDist = historyData.item_state_distribution || {}
    if (Object.keys(isDist).length === 0 && historyData.history) {
      isDist = {}
      historyData.history.forEach((e) => {
        if (e.machinery_item_state !== null && e.machinery_item_state !== undefined) {
          isDist[e.machinery_item_state] = (isDist[e.machinery_item_state] || 0) + 1
        }
      })
    }
    if (Object.keys(isDist).length === 0) { isDist = { '-': 1 } }
    try {
      chartRefs.current.itemstate = new Chart(ctxItemState.getContext('2d'), {
        type: 'doughnut',
        data: {
          labels: Object.keys(isDist).map((l) => l === '-' ? '–' : l.charAt(0).toUpperCase() + l.slice(1)),
          datasets: [{ data: Object.values(isDist), backgroundColor: Object.keys(isDist).map((l) => l === '-' ? '#556' : ITEM_STATE_META[l]?.cls === 'ok' ? '#00e5ff' : ITEM_STATE_META[l]?.cls === 'warning' ? '#d29922' : '#f85149'), borderWidth: 0 }] },
        options: { responsive: true, maintainAspectRatio: false, animation: { duration: 0 }, cutout: '70%', plugins: { legend: { position: 'bottom', labels: { color: '#6b8a94', font: { size: 9 }, padding: 12 } } } },
      })
    } catch (err) {
      console.error('ItemState-Chart-Fehler:', err)
    }

    // OpMode Donut (Backend-Verteilung mit Fallback aus Historie)
    let omDist = historyData.op_mode_distribution || {}
    if (Object.keys(omDist).length === 0 && historyData.history) {
      omDist = {}
      historyData.history.forEach((e) => {
        if (e.machinery_operation_mode !== null && e.machinery_operation_mode !== undefined) {
          omDist[e.machinery_operation_mode] = (omDist[e.machinery_operation_mode] || 0) + 1
        }
      })
    }
    if (Object.keys(omDist).length === 0) { omDist = { '-': 1 } }
    try {
      chartRefs.current.opmode = new Chart(ctxOpMode.getContext('2d'), {
        type: 'doughnut',
        data: {
          labels: Object.keys(omDist).map((l) => l === '-' ? '–' : l.charAt(0).toUpperCase() + l.slice(1)),
          datasets: [{ data: Object.values(omDist), backgroundColor: Object.keys(omDist).map((l) => l === '-' ? '#556' : OP_MODE_META[l]?.cls === 'ok' ? '#00e5ff' : OP_MODE_META[l]?.cls === 'warning' ? '#d29922' : '#556'), borderWidth: 0 }] },
        options: { responsive: true, maintainAspectRatio: false, animation: { duration: 0 }, cutout: '70%', plugins: { legend: { position: 'bottom', labels: { color: '#6b8a94', font: { size: 9 }, padding: 12 } } } },
      })
    } catch (err) {
      console.error('OpMode-Chart-Fehler:', err)
    }

    return () => {
      Object.values(chartRefs.current).forEach((c) => c?.destroy())
      chartRefs.current.temp = null
      chartRefs.current.parts = null
      chartRefs.current.itemstate = null
      chartRefs.current.opmode = null
    }
  }, [historyData, historyMachine])

  // HUD-Charts rendern (kompakt, unten am Bildschirmrand)
  useEffect(() => {
    if (!hudOpen || !hudData || !focusId) return
    const ctxItemState = document.getElementById('hud-itemstate-chart')
    const ctxOpMode = document.getElementById('hud-opmode-chart')
    if (!ctxItemState || !ctxOpMode) return

    Object.values(hudChartRefs.current).forEach((c) => c?.destroy())
    hudChartRefs.current.itemstate = null
    hudChartRefs.current.opmode = null

    const isDist = hudData.item_state_distribution || {}
    if (Object.keys(isDist).length === 0 && hudData.history) {
      const computed = {}
      hudData.history.forEach((e) => {
        if (e.machinery_item_state !== null && e.machinery_item_state !== undefined) {
          computed[e.machinery_item_state] = (computed[e.machinery_item_state] || 0) + 1
        }
      })
      if (Object.keys(computed).length > 0) Object.assign(isDist, computed)
    }
    if (Object.keys(isDist).length === 0) { isDist = { '-': 1 } }
    try {
      hudChartRefs.current.itemstate = new Chart(ctxItemState.getContext('2d'), {
        type: 'doughnut',
        data: {
          labels: Object.keys(isDist).map((l) => l.charAt(0).toUpperCase() + l.slice(1)),
          datasets: [{ data: Object.values(isDist), backgroundColor: Object.keys(isDist).map((l) => l === '-' ? '#556' : ITEM_STATE_META[l]?.cls === 'ok' ? '#00e5ff' : ITEM_STATE_META[l]?.cls === 'warning' ? '#d29922' : '#f85149'), borderWidth: 0 }] },
        options: { responsive: true, maintainAspectRatio: false, animation: { duration: 0 }, cutout: '80%', plugins: { legend: { display: false }, tooltip: { enabled: false } } },
      })
    } catch (err) {
      console.error('HUD-ItemState-Chart-Fehler:', err)
    }

    const omDist = hudData.op_mode_distribution || {}
    if (Object.keys(omDist).length === 0 && hudData.history) {
      const computed = {}
      hudData.history.forEach((e) => {
        if (e.machinery_operation_mode !== null && e.machinery_operation_mode !== undefined) {
          computed[e.machinery_operation_mode] = (computed[e.machinery_operation_mode] || 0) + 1
        }
      })
      if (Object.keys(computed).length > 0) Object.assign(omDist, computed)
    }
    if (Object.keys(omDist).length === 0) { omDist = { '-': 1 } }
    try {
      hudChartRefs.current.opmode = new Chart(ctxOpMode.getContext('2d'), {
        type: 'doughnut',
        data: {
          labels: Object.keys(omDist).map((l) => l.charAt(0).toUpperCase() + l.slice(1)),
          datasets: [{ data: Object.values(omDist), backgroundColor: Object.keys(omDist).map((l) => l === '-' ? '#556' : OP_MODE_META[l]?.cls === 'ok' ? '#00e5ff' : OP_MODE_META[l]?.cls === 'warning' ? '#d29922' : '#556'), borderWidth: 0 }] },
        options: { responsive: true, maintainAspectRatio: false, animation: { duration: 0 }, cutout: '80%', plugins: { legend: { display: false }, tooltip: { enabled: false } } },
      })
    } catch (err) {
      console.error('HUD-OpMode-Chart-Fehler:', err)
    }

    return () => {
      Object.values(hudChartRefs.current).forEach((c) => c?.destroy())
      hudChartRefs.current.itemstate = null
      hudChartRefs.current.opmode = null
    }
  }, [hudOpen, hudData, focusId])

  // Status-Historie laden für Status-Bar
  useEffect(() => {
    if (!hudOpen || !focusId) return
    let cancelled = false
    ;(async () => {
      try {
        if (!streamRef.current) {
          console.warn('[Status History] Stream nicht bereit, Warte…')
          return
        }
        const m = machinesRef.current.find((x) => x.machine_id === focusId)
        if (!m) {
          console.warn('[Status History] Maschine nicht gefunden:', focusId)
          return
        }
        const data = await streamRef.current.fetchStatusHistory(m.machine_id, 60)
        if (!cancelled) {
          const history = data.history || []
          setHudStatusHistory([...history].sort((a, b) => new Date(a.time) - new Date(b.time)))
        }
      } catch (e) {
        console.error('[Status History] Fehler:', e)
        if (!cancelled) setHudStatusHistory([])
      }
    })()
    return () => { cancelled = true }

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusId, hudOpen, streamReady])

  const crewDetail = crew.find((m) => m.member_id === crewDetailId)
  const machineNameOf = (id) => {
    const raw = machines.find((m) => m.machine_id === id)
    return (raw && normalizeMachine(raw).name) || id
  }

  const handleReset = () => {
    resetLayout()
    window.location.reload()
  }

  return (
    <div className="app-container">
      <canvas ref={canvasRef} className="render-canvas" />

      <div className="toolbar-top">
        <button
          onClick={() => setLayoutMode((v) => !v)}
          className={`layout-btn ${layoutMode ? 'active' : ''}`}
        >
          {layoutMode ? '✓ Layout-Modus aktiv' : '✏️ Layout bearbeiten'}
        </button>
        <button
          onClick={() => setShowCrew((v) => !v)}
          className={`layout-btn ${showCrew ? 'active' : ''}`}
          aria-pressed={showCrew}
        >
          {showCrew ? '✓ Crew sichtbar' : '👥 Crew anzeigen'}
        </button>
        {layoutMode && (
          <>
            <span className="layout-hint">Maschine ziehen zum Verschieben · Esc = abbrechen</span>
            <button onClick={handleReset} className="layout-btn">↺ Zurücksetzen</button>
          </>
        )}
      </div>

      {hover && (() => {
        const raw = machines.find((m) => m.machine_id === hover.id)
        if (!raw) return null
        const info = normalizeMachine(raw)
        const meta = STATUS_META[info.status]
        const closeCard = () => { hoverRef.current = null; setHover(null) }
        const rows = [
          ['Typ', info.machine_type],
          ['Hersteller', info.manufacturer],
          ['Modell', info.model],
          ['Seriennr.', info.serial_number],
          ['Box', info.box],
          // Offline sind das die letzten bekannten Werte: abgeblendet
          ['Zustand (ItemState)', info.machinery_item_state ?? '—', info.offline],
          ['Betriebsart (OpMode)', info.machinery_operation_mode ?? '—', info.offline],
          ['Temperatur', info.temperature !== null ? `${info.temperature.toFixed(1)} °C` : '—', info.offline],
          ['Teile', info.parts_produced !== null ? info.parts_produced.toLocaleString('de-DE') : '—', info.offline],
          info.offline ? ['Letzter Status', info.last_status, true] : ['Status seit', formatSince(info.status_at)],
          ['Endpoint', info.endpoint_url],
        ]
        return (
          <div ref={cardRef} className={`machine-card ${hover.pinned ? 'pinned' : ''}`} onDoubleClick={() => { if (focusRef.current) { focusRef.current.enter(info.machine_id); setHover(null); } setFocusId(info.machine_id); }}>
            <div className="mc-head">
              <span className={`mc-chip ${meta.cls}`}>{meta.label}</span>
              <strong className="mc-name">{info.name}</strong>
              {hover.pinned && (
                <button className="mc-close" onClick={closeCard}>×</button>
              )}
            </div>
            {info.error_code && <div className="mc-error">{info.error_code}</div>}
            {info.offline && <div className="mc-offline">Keine Live-Daten · zuletzt gesehen {info.last_seen ?? 'unbekannt'}</div>}
            <div className="mc-rows">
              {rows.map(([k, v, stale]) => (
                <div className={`mc-row ${stale ? 'stale' : ''}`} key={k}><span>{k}</span><span>{v ?? '—'}</span></div>
              ))}
              <MachineLevelRow
                key={`${info.machine_id}-${hover.pinned}`}
                tenantId={TENANT_ID}
                machineId={info.machine_id}
                crewData={crewData}
                editable={hover.pinned}
                onSaved={() => crewFeedRef.current?.load()}
              />
            </div>
            {!hover.pinned && <div className="mc-hint">Pult klicken: Leitstand · Maschine klicken: fixieren</div>}
          </div>
        )
      })()}

      {focusId && (
        <div className="focus-hint">
          Leitstand · {hudOpen ? 'HUD ein' : 'HUD aus'} · Klick oder Esc zum Verlassen
          <button className="hud-toggle" onClick={() => setHudOpen((v) => !v)}>{hudOpen ? '✕' : '⊞'}</button>
        </div>
      )}

      {showCrew && !layoutMode && !focusId && (
        <div className="crew-filter">
          {crewFiltered && <span className="crew-filter-count" role="status">{matchingCrew.length} von {crew.length}</span>}
          {CREW_FILTERS.map(({ key, label, color }) => (
            <button
              key={key}
              className={`crew-chip ${crewFilter === key ? 'active' : ''}`}
              aria-pressed={crewFilter === key}
              onClick={() => setCrewFilter(key)}
            >
              {color && <span className="crew-chip-dot" style={{ background: color }} />}
              {label}
            </button>
          ))}
          <input
            type="search"
            className="crew-search"
            placeholder="Name, Rolle, Skill …"
            aria-label="Crew durchsuchen"
            value={crewSearch}
            onChange={(e) => setCrewSearch(e.target.value)}
          />
        </div>
      )}

      {crewDetail && (
        <CrewHud
          member={crewDetail}
          roleName={roleNames?.[crewDetail.role_id] ?? '…'}
          machineNames={(crewDetail.machine_ids || []).map((id) => ({ id, name: machineNameOf(id) }))}
          onClose={() => setCrewDetailId(null)}
        />
      )}

      <div ref={turnTagRef} className="turn-tag" />

      {assignError && <div className="assign-error" role="alert">{assignError}</div>}

      {savedToast && <div className="toast-saved">✓ Position gespeichert</div>}

      <div className="stream-badge">
        <span className={`dot ${streamStatus === 'connected' ? 'ok' : ''}`} />
        Status: {streamStatus} | Live-Maschinen: {machines.filter((m) => m.online !== false).length} | Crew: {crew.length}
        {crewError && <span role="alert" style={{ color: '#f85149' }}>· Crew nicht geladen ({crewError})</span>}
      </div>

      {/* History Panel (wie shopfloor-stream-poc) */}
      {historyOpen && historyMachine && (
        <div className="history-modal" onClick={(e) => { if (e.target === e.currentTarget) setHistoryOpen(false) }}>
          <div className="history-panel">
            <div className="history-header">
              <span className="history-title">Telemetrie-Historie — {historyMachine.name}</span>
              <button className="history-close" onClick={() => setHistoryOpen(false)}>&times;</button>
            </div>
            <div className="history-content">
              <div className="history-stats" id="history-stats">
                {historyData && (
                  <>
                    <div className="history-stat">
                      <div className="history-stat-label">Letzte Temp.</div>
                      <div className="history-stat-value">{historyData.history[0]?.temperature !== undefined ? historyData.history[0].temperature.toFixed(1) + ' °C' : '—'}</div>
                    </div>
                    <div className="history-stat">
                      <div className="history-stat-label">Messungen</div>
                      <div className="history-stat-value">{historyData.history.length}</div>
                    </div>
                    <div className="history-stat">
                      <div className="history-stat-label">ItemState</div>
                      <div className="history-stat-value">{historyMachine.machinery_item_state ?? '—'}</div>
                    </div>
                    <div className="history-stat">
                      <div className="history-stat-label">OpMode</div>
                      <div className="history-stat-value">{historyMachine.machinery_operation_mode ?? '—'}</div>
                    </div>
                  </>
                )}
              </div>
              {historyData && (
                <>
                  {/* Status-Historie Bar (wie shopfloor-stream-poc) */}
                  <div className="history-status-container">
                    <div className="history-status-title" id="history-status-title">Status-Historie</div>
                    <div id="history-status-chart" className="status-bar-container">
                      {historyStatusHistory.length === 0 ? (
                        <div style={{ color: '#6b8a94', fontSize: '11px', padding: '4px' }}>Keine Status-Daten</div>
                      ) : (
                        historyStatusHistory.map((entry, i) => {
                          const st = entry.status || 'unknown'
                          return (
                            <button
                              key={i}
                              type="button"
                              className={`status-segment status-${st}`}
                              title={`${st.charAt(0).toUpperCase() + st.slice(1)} ${entry.time ? new Date(entry.time).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) : ''}${entry.error_code ? `, Code: ${entry.error_code}` : ''}`}
                            />
                          )
                        })
                      )}
                    </div>
                  </div>
                  <div className="history-chart-container">
                    <canvas id="history-temp-chart"></canvas>
                  </div>
                  <div className="history-chart-container small">
                    <canvas id="history-parts-chart"></canvas>
                  </div>
                  <div className="history-chart-container small">
                    <canvas id="history-itemstate-chart"></canvas>
                  </div>
                  <div className="history-chart-container small">
                    <canvas id="history-opmode-chart"></canvas>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* HUD-Overlay (Fokus-Modus, kompakt unten) */}
      {focusId && hudOpen && hudData && (
        <div className="hud-overlay">
          <div className="hud-title">{machines.find((m) => m.machine_id === focusId)?.name ?? focusId}</div>
          <div className="hud-charts">
            {/* Status-Historie als kompakte horizontale Bar */}
            <div className="hud-status-bar">
              <div className="hud-chart-label">Status-Historie</div>
              <div className="hud-status-segments">
                {hudStatusHistory.map((entry, i) => {
                  const st = entry.status || 'unknown'
                  const cls = ['ok','warning','error'].includes(st) ? st : 'unknown'
                  return (
                    <div
                      key={i}
                      className={`hud-status-segment hud-status-${cls}`}
                      title={`${st.charAt(0).toUpperCase() + st.slice(1)} ${entry.time ? new Date(entry.time).toLocaleTimeString('de-DE', {hour:'2-digit', minute:'2-digit'}) : ''}`}
                    />
                  )
                })}
              </div>
            </div>
            <div className="hud-chart">
              <canvas id="hud-itemstate-chart"></canvas>
              <div className="hud-chart-label">ItemState</div>
            </div>
            <div className="hud-chart">
              <canvas id="hud-opmode-chart"></canvas>
              <div className="hud-chart-label">OpMode</div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
