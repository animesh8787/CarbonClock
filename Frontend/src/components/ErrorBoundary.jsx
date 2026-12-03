import { Component } from "react";
import { isChunkError, reloadOnceForNewVersion } from "../utils/lazyRetry";
import Icon, { IconTile } from "./Icon";

/**
 * Catches any render-time error in the app tree.
 *
 * Without this, one unexpected error anywhere renders a blank white page with
 * no explanation - the worst possible failure during a live presentation.
 * With it, the user sees a branded recovery screen and can continue, and the
 * real error is still logged to the console for debugging.
 */
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, message: error?.message || "Unexpected error" };
  }

  componentDidCatch(error, info) {
    console.error("[ErrorBoundary]", error, info?.componentStack);
    // An old page asking for code that a new deploy replaced: reload once.
    if (isChunkError(error)) reloadOnceForNewVersion();
  }

  // Moving to another screen clears the error, so one broken view never
  // traps the user.
  componentDidUpdate(prev) {
    if (this.state.hasError && prev.resetKey !== this.props.resetKey) this.handleReset();
  }

  handleReset = () => {
    this.setState({ hasError: false, message: "" });
  };

  render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <div className="cc-root">
        <div className="orb orb-1" />
        <div className="orb orb-2" />
        <div className="page">
          <div className="empty-state" style={{ marginTop: "18vh" }}>
            <IconTile name="leaf" size={26} className="empty-state-icon" />
            <h3>Something went wrong on this page</h3>
            <p>
              The rest of CarbonClock is still running. You can retry this view, or head
              back to your dashboard.
            </p>
            <div className="empty-actions">
              <button className="btn btn--primary" onClick={() => (isChunkError(this.state.message) ? window.location.reload() : this.handleReset())}>
                Try again
              </button>
              <a className="btn btn--ghost" href="/dashboard">Go to dashboard</a>
              <a className="btn btn--ghost" href="/home">Back to site</a>
            </div>
            {this.state.message && (
              <p className="field-hint" style={{ marginTop: 18 }}>
                Details: {this.state.message}
              </p>
            )}
          </div>
        </div>
      </div>
    );
  }
}
