import { FOOTPRINT, BOX_FOOTPRINT, cellToWorld, findFreeCell } from './layoutGrid'

const BOX_ROW = -3          // Connector-Boxen hinten
const BLOCK_COLS = 5        // Breite je Box: freie Gasse + zwei Maschinen mit Späneförderer
const COL_OFFSETS = [-1, -3] // zwei Maschinen nebeneinander; die Box steht am Kopf der Gasse
const ROW_STEP = 2          // weitere Reihen davor, dazwischen bleibt eine Reihe frei

// Standfläche samt freier Reihe davor und dahinter. Seitlich hält der Späneförderer Abstand.
const SPACED_FOOTPRINT = FOOTPRINT.flatMap(([c, r]) => [[c, r], [c, r - 1], [c, r + 1]])

const byId = (a, b) => a.localeCompare(b, 'en', { numeric: true })

/**
 * Zellen für alle Boxen und Maschinen, die noch keinen Platz haben, in `items` eintragen.
 * Hängt nur von den IDs und den gespeicherten Positionen ab, nicht von der Reihenfolge der
 * Live-Daten: nach dem Neuladen steht deshalb alles wieder am selben Platz.
 * → { boxIds, machineIds } der neu eingetragenen
 */
export function placeNewItems(items, machines, savedLayout) {
  const boxIds = [...new Set(machines.map((m) => m.box_id).filter(Boolean))].sort(byId)
  const newBoxIds = boxIds.filter((id) => !items.boxes[id])
  newBoxIds.forEach((id) => {
    // Von vorne gesehen von links (+x) nach rechts, alle Blöcke zusammen mittig in der Halle
    const col = Math.round(((boxIds.length - 1) / 2 - boxIds.indexOf(id)) * BLOCK_COLS + 1.5)
    const cell = findFreeCell(items, col, BOX_ROW, BOX_FOOTPRINT) || { col, row: BOX_ROW }
    items.boxes[id] = { mesh: null, ...cellToWorld(cell.col, cell.row), ...cell }
  })

  const sorted = [...machines].sort((a, b) => byId(a.machine_id, b.machine_id))
  const isNew = sorted.filter((m) => !items.machines[m.machine_id])
  const place = (m, cell) => {
    const box = items.boxes[m.box_id] || { ...cellToWorld(0, BOX_ROW), col: 0, row: BOX_ROW }
    const localIdx = sorted.filter((x) => x.box_id === m.box_id).indexOf(m)
    const { col, row } = cell || {
      col: box.col + COL_OFFSETS[localIdx % COL_OFFSETS.length],
      row: box.row + (1 + Math.floor(localIdx / COL_OFFSETS.length)) * ROW_STEP,
    }
    const free = (!cell && findFreeCell(items, col, row, SPACED_FOOTPRINT)) || findFreeCell(items, col, row, FOOTPRINT) || { col, row }
    items.machines[m.machine_id] = { mesh: null, ...free, box, localIdx }
  }
  // Selbst gewählte Plätze zuerst, die übrigen Maschinen weichen ihnen aus
  isNew.filter((m) => savedLayout[m.machine_id]).forEach((m) => place(m, savedLayout[m.machine_id]))
  isNew.filter((m) => !savedLayout[m.machine_id]).forEach((m) => place(m))

  return { boxIds: newBoxIds, machineIds: isNew.map((m) => m.machine_id) }
}
