// Einzige Stelle für die Adresse von uretOS. Den Kunden bestimmt die Anmeldung, siehe services/session.js.
// Im Betrieb kommt sie aus /config.js, bei "npm run dev" aus .env.development.
const runtime = window.URETOS_CONFIG ?? {}

export const API_BASE = (runtime.apiUrl || import.meta.env.VITE_API_URL || '').replace(/\/+$/, '')
