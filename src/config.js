// Einzige Stelle für die Adresse von uretOS und den Kunden dieses Cockpits.
// Im Betrieb kommen sie aus /config.js, bei "npm run dev" aus .env.development.
const runtime = window.URETOS_CONFIG ?? {}
const env = import.meta.env

export const API_BASE = (runtime.apiUrl || env.VITE_API_URL || '').replace(/\/+$/, '')
export const TENANT_ID = runtime.tenantId || env.VITE_TENANT_ID || ''

/** Was fehlt, in Worten; leer, wenn das Cockpit starten kann. */
export const MISSING_CONFIG = [!API_BASE && 'Adresse von uretOS', !TENANT_ID && 'Kunde'].filter(Boolean)
