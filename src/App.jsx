import { ArrowUpRight, ShieldCheck, Zap } from "lucide-react";
import "./styles/header.css";
import "./styles/transfer.css";

function Header() {
  return (
    <header className="header">
      <a className="brand" href="/">
        <span className="brand-mark">D</span>
        <span>SharelyVSS</span>
      </a>

      <div className="header-right">
        <span className="connection-label">
          <span className="status-dot" />
          Private sharing
        </span>
        <a className="github-link" href="https://github.com/Grainlet">
          GitHub <ArrowUpRight size={15} />
        </a>
      </div>
    </header>
  );
}

function App() {
  return (
    <main className="app-shell">
      <Header />

      <section className="hero">
        <div className="eyebrow">
          <span className="eyebrow-line" />
          FILE SHARING, REIMAGINED
        </div>

        <h1>
          Your files.
          <br />
          <span>Directly delivered.</span>
        </h1>

        <p className="hero-description">
          Send files from one device to another.
          No uploads, no accounts, just a direct connection.
        </p>

        <div className="transfer-panel">
          <div className="panel-heading">
            <div>
              <span className="panel-kicker">GET STARTED</span>
              <h2>What would you like to do?</h2>
            </div>
            <span className="panel-number">01 / 02</span>
          </div>

          <div className="action-grid">
            <button className="action-card">
              <span className="action-icon">↑</span>
              <span className="action-title">Send files</span>
              <span className="action-description">
                Share files from this device
              </span>
              <ArrowUpRight className="action-arrow" size={18} />
            </button>

            <button className="action-card">
              <span className="action-icon">↓</span>
              <span className="action-title">Receive files</span>
              <span className="action-description">
                Connect and receive files
              </span>
              <ArrowUpRight className="action-arrow" size={18} />
            </button>
          </div>

          <div className="panel-footer">
            <span><ShieldCheck size={15} /> End-to-end encrypted</span>
            <span><Zap size={15} /> Peer-to-peer transfer</span>
          </div>
        </div>

        <footer className="page-footer">
          <span>DROPZONE © 2026</span>
          <span>YOUR FILES STAY YOURS.</span>
        </footer>
      </section>
    </main>
  );
}

export default App;
