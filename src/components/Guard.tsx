import { Component, type ReactNode } from 'react'

export class Guard extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <main className="crash">
        <h1>The editor stopped working.</h1>
        <p>Your document was saved on this device a moment ago. Reload, then choose “Carry on”.</p>
        <button className="btn primary" onClick={() => location.reload()}>Reload</button>
      </main>
    )
  }
}
