import { tr } from '../lib/i18n'
import { Component, type ReactNode } from 'react'

export class Guard extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <main className="crash">
        <h1>{tr('The editor stopped working.')}</h1>
        <p>{tr('Your document was saved on this device a moment ago. Reload, then open it from Recent.')}</p>
        <button className="btn primary" onClick={() => location.reload()}>{tr('Reload')}</button>
      </main>
    )
  }
}
