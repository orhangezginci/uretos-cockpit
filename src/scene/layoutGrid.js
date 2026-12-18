import { GRID_CELL, HALL, PROP_CELLS } from './buildEnvironment'

// Belegte Zellen relativ zur Maschinen-Zelle: Maschine + Späneförderer (links, -x)
export const FOOTPRINT = [[0, 0], [-1, 0]]
export const BOX_FOOTPRINT = [[0, 0]]

// Zellmitten liegen bei col * GRID_CELL; die Halle reicht von Fuge zu Fuge
export const MIN_COL = Math.round(HALL.minX / GRID_CELL + 0.5)
export const MAX_COL = Math.round(HALL.maxX / GRID_CELL - 0.5)
export const MIN_ROW = Math.round(HALL.minZ / GRID_CELL + 0.5)
export const MAX_ROW = Math.round(HALL.maxZ / GRID_CELL - 0.5)

export const cellToWorld = (col, row) => ({ x: col * GRID_CELL, z: row * GRID_CELL })
export const worldToCell = (x, z) => ({ col: Math.round(x / GRID_CELL), row: Math.round(z / GRID_CELL) })
export const cellsOf = (col, row, fp) => fp.map(([dc, dr]) => [col + dc, row + dr])
const key = (c, r) => `${c},${r}`
const inHall = (c, r) => c >= MIN_COL && c <= MAX_COL && r >= MIN_ROW && r <= MAX_ROW

/** items = { boxes: {id:{col,row}}, machines: {id:{col,row}} } */
export function isAreaFree(items, col, row, fp, excludeId) {
  const mine = cellsOf(col, row, fp)
  if (mine.some(([c, r]) => !inHall(c, r) || PROP_CELLS.has(key(c, r)))) return false

  const taken = new Set()
  Object.values(items.boxes).forEach((b) => cellsOf(b.col, b.row, BOX_FOOTPRINT).forEach(([c, r]) => taken.add(key(c, r))))
  Object.entries(items.machines).forEach(([id, m]) => {
    if (id === excludeId || m.col === undefined) return
    cellsOf(m.col, m.row, FOOTPRINT).forEach(([c, r]) => taken.add(key(c, r)))
  })
  return !mine.some(([c, r]) => taken.has(key(c, r)))
}

/** Nächste freie Zelle, spiralförmig um (col,row). */
export function findFreeCell(items, col, row, fp, excludeId) {
  for (let radius = 0; radius <= 30; radius++) {
    for (let dr = -radius; dr <= radius; dr++) {
      for (let dc = -radius; dc <= radius; dc++) {
        if (Math.max(Math.abs(dc), Math.abs(dr)) !== radius) continue
        if (isAreaFree(items, col + dc, row + dr, fp, excludeId)) return { col: col + dc, row: row + dr }
      }
    }
  }
  return null
}
