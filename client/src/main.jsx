import ErrorBoundary from '@components/ui/ErrorBoundary'
import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { Toaster } from 'react-hot-toast'
import App from './App'
import { AuthProvider } from './contexts/AuthContext'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ErrorBoundary>
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <AuthProvider>
          <App />
        </AuthProvider>
        <Toaster
          position="bottom-center"
          toastOptions={{
            duration: 4000,
            style: {
              background: 'rgb(var(--card))',
              color: 'rgb(var(--ink))',
              border: '1px solid rgb(var(--line))',
              borderRadius: '1rem',
              padding: '1rem',
              boxShadow: '0 12px 48px rgba(0, 0, 0, 0.4), 0 0 0 1px rgba(251, 146, 60, 0.2)',
            },
            success: {
              iconTheme: {
                primary: '#22C55E',
                secondary: 'rgb(var(--ink))',
              },
            },
            error: {
              iconTheme: {
                primary: '#EF4444',
                secondary: 'rgb(var(--ink))',
              },
            },
          }}
        />
      </BrowserRouter>
    </ErrorBoundary>
  </React.StrictMode>,
)
