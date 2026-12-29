import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import { MISSING_CONFIG } from './config'

const root = ReactDOM.createRoot(document.getElementById('root'))
root.render(MISSING_CONFIG.length === 0 ? <App /> : (
  <p role="alert" style={{ margin: 0, padding: 32, minHeight: '100vh', boxSizing: 'border-box', background: '#0d1117', color: '#e6edf3', font: '18px system-ui, sans-serif' }}>
    Das Cockpit ist nicht eingerichtet. Es fehlt: {MISSING_CONFIG.join(' und ')}.
  </p>
))
