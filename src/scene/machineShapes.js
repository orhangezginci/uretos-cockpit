import { buildCNCMachine } from './buildMachine'

// Aufruf aus App.jsx: loadMachineVisual(scene, machine_id, status) → { rootMesh }
// Aktuell sind alle Stream-Maschinen CNC. Für weitere Typen hier verzweigen.
export async function loadMachineVisual(scene, machineId, status = 'ok') {
  const rootMesh = buildCNCMachine(scene, machineId, {}, status)
  return { rootMesh }
}