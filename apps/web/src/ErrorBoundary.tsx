import { Component, type ReactNode } from "react";

/** Keeps one broken panel from blanking the whole page mid-demo. Resets when `resetKey` changes
 *  (e.g. the next server event), so a transient bad state recovers on its own. */
export class ErrorBoundary extends Component<{ children: ReactNode; resetKey: unknown }, { error: Error | null; key: unknown }> {
  state = { error: null as Error | null, key: this.props.resetKey };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  static getDerivedStateFromProps(props: { resetKey: unknown }, state: { error: Error | null; key: unknown }) {
    return props.resetKey !== state.key ? { error: null, key: props.resetKey } : null;
  }

  componentDidCatch(error: Error) {
    console.error(error);
  }

  render() {
    if (this.state.error) return <div className="panel crash">Something went wrong drawing this panel.</div>;
    return this.props.children;
  }
}
