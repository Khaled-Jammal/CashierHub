import { Component, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import './supabaseClient'

class AppErrorBoundary extends Component {
  state = { error: null }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error, info) {
    console.error('CashierHub render error:', error, info.componentStack)
  }

  render() {
    if (this.state.error) {
      return (
        <main className="desktop-required" role="alert">
          <div className="brand-mark">C<span>H</span></div>
          <h1>CashierHub could not display this screen</h1>
          <p>{this.state.error.message || 'An unexpected display error occurred.'}</p>
          <button className="secondary-button" onClick={() => window.location.reload()}>Reload CashierHub</button>
        </main>
      )
    }
    return this.props.children
  }
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <AppErrorBoundary><App /></AppErrorBoundary>
  </StrictMode>,
)
