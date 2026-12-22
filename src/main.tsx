import React from 'react'
import ReactDOM from 'react-dom/client'
import { ThemeProvider } from './themes/ThemeProvider'
import App from './App.tsx'
import './index.css'
import { registerServiceWorker } from './pushNotifications'

registerServiceWorker();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ThemeProvider>
      <App />
    </ThemeProvider>
  </React.StrictMode>,
)
