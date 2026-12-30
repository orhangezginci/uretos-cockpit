import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import SessionGate from './components/SessionGate.jsx'
import { API_BASE } from './config'

if (window.location.hostname === '127.0.0.1') {
  // Die Anmeldung gilt pro Rechnername, siehe Shell
  window.location.hostname = 'localhost'
} else {
  ReactDOM.createRoot(document.getElementById('root')).render(API_BASE ? (
    <SessionGate>{(tenantId) => <App tenantId={tenantId} />}</SessionGate>
  ) : (
    <p role="alert" style={{ margin: 0, padding: 32, minHeight: '100vh', boxSizing: 'border-box', background: '#0d1117', color: '#e6edf3', font: '18px system-ui, sans-serif' }}>
      Das Cockpit ist nicht eingerichtet. Es fehlt: Adresse von uretOS.
    </p>
  ))
}
