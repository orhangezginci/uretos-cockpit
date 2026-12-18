const KEY = 'uretos.shopfloor.layout.v1'

/** → { [machineId]: { col, row } } */
export function loadLayout() {
  try { return JSON.parse(localStorage.getItem(KEY)) || {} } catch { return {} }
}

export function saveMachinePosition(machineId, col, row) {
  const all = loadLayout()
  all[machineId] = { col, row }
  try { localStorage.setItem(KEY, JSON.stringify(all)) } catch { /* Speicher voll/gesperrt: ignorieren */ }
}

export function resetLayout() {
  try { localStorage.removeItem(KEY) } catch { /* ignorieren */ }
}
