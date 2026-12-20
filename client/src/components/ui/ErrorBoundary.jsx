import { Component } from 'react'
export default class ErrorBoundary extends Component {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidUpdate(previousProps) {
    if (this.state.failed && previousProps.resetKey !== this.props.resetKey) this.setState({ failed: false })
  }
  render() {
    if (!this.state.failed) return this.props.children
    if (this.props.fallback) return this.props.fallback
    return (
      <section className="panel max-w-lg p-8 mx-auto my-16" role="alert">
        <h2 className="font-display text-heading-lg">This view couldn’t load.</h2>
        <p className="text-restro-text-secondary my-4">Please reload to try again.</p>
        <button className="btn-primary" onClick={() => location.reload()}>
          Reload page
        </button>
      </section>
    )
  }
}
