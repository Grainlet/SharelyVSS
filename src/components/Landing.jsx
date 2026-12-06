import { useEffect, useState } from 'react';
import { Github, Globe, HardDrive, KeyRound, Layers, Lock, Share2, UserX } from 'lucide-react';
import { Button, Notice } from './Layout.jsx';
import { displayCode, normalizeCode } from '../lib/format.js';
import '../styles/landing.css';


const GITHUB_URL = 'https://github.com/grainlet/sharelyvss';

const FEATURES = [
  { icon: Share2, title: 'Peer to peer', text: 'Files travel straight from one browser to the other. Nothing sits in between.' },
  { icon: Globe, title: 'Local to your browser', text: 'No app to install and nothing stored on a server. Close the tab and it’s gone.' },
  { icon: Lock, title: 'End to end encrypted', text: 'Every transfer is encrypted between the two browsers. Relays only ever see ciphertext.' },
  { icon: UserX, title: 'No account', text: 'No sign-up, no email, no profile. Create a room and share the code.' },
  { icon: Layers, title: 'Many files at once', text: 'Drop in a batch and watch each file’s progress in a simple queue.' },
  { icon: HardDrive, title: 'Large files', text: 'Files are sent in small chunks, so big transfers don’t choke your browser.' },
];

const COMPARISON = [
  ['Stored on a server', 'Never', 'Yes'],
  ['Account required', 'No', 'Usually'],
  ['Wait for an upload', 'No', 'Yes'],
  ['File size cap', 'None from us', 'Plan limits'],
  ['Both people online', 'Required', 'Not needed'],
];

function invitedCode() {
  const raw = new URLSearchParams(location.search).get('room');
  return raw ? normalizeCode(raw) : '';
}

// Accepts a bare code, a hyphenated code, or a pasted invite link.
function extractCode(value) {
  const fromLink = String(value).match(/[?&]room=([A-Za-z0-9-]+)/);
  return normalizeCode(fromLink ? fromLink[1] : value);
}

function Logo() {
  return (
    <span className="lp-logo">
      <svg width="22" height="22" viewBox="0 0 20 20" aria-hidden="true">
        <circle cx="5" cy="10" r="3" fill="currentColor" />
        <circle cx="15" cy="10" r="2.6" fill="none" stroke="currentColor" strokeWidth="1.6" />
        <path d="M8.4 10h3.9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
      SharelyVSS
    </span>
  );
}

export default function Landing({ state, session }) {
  const [code, setCode] = useState(() => invitedCode());
  const [tab, setTab] = useState(() => (invitedCode() ? 'join' : 'create'));
  const { phase, error } = state;
  const creating = phase === 'creating';
  const joining = phase === 'joining';
  const busy = creating || joining;
  const joinError = Boolean(error?.field);


  useEffect(() => {
    if (phase !== 'idle' && location.search.includes('room=')) {
      history.replaceState(null, '', location.pathname);
    }
  }, [phase]);

  useEffect(() => {
    if (joinError) setTab('join');
  }, [joinError]);

  function onJoin(e) {
    e.preventDefault();
    if (!busy) session.join(code);
  }

  return (
    <div className="lp">
      <header className="lp-nav" role="banner">
        <a className="lp-nav__brand" href="#top" aria-label="SharelyVSS home">
          <Logo />
        </a>
        <nav className="lp-nav__links" aria-label="Primary">
          <a href="#features">Features</a>
          <a href={GITHUB_URL} target="_blank" rel="noreferrer">
            Github
          </a>
          <a className="lp-nav__cta" href="#start">
            Try now
          </a>
        </nav>
      </header>

      <main id="top">
        <section className="lp-hero">
          <h1>File sharing without the cloud.</h1>
          <p>Create a room, send the code, and your files go straight from your browser to theirs.</p>

          <div className="lp-card" id="start">
            <div className="lp-tabs" role="tablist" aria-label="Start sharing">
              {[
                ['create', 'Create room'],
                ['join', 'Join room'],
              ].map(([id, label]) => (
                <button
                  key={id}
                  role="tab"
                  type="button"
                  id={`tab-${id}`}
                  aria-selected={tab === id}
                  aria-controls={`panel-${id}`}
                  className={`lp-tab ${tab === id ? 'is-active' : ''}`}
                  onClick={() => setTab(id)}
                  disabled={busy}
                >
                  {label}
                </button>
              ))}
            </div>

            {tab === 'create' ? (
              <div className="lp-panel" role="tabpanel" id="panel-create" aria-labelledby="tab-create">
                <p>Get a private code and link to share with one other person.</p>
                <Button variant="primary" block loading={creating} disabled={busy} onClick={() => session.create()}>
                  {creating ? 'Creating room' : 'Create room'}
                </Button>
              </div>
            ) : (
              <form className="lp-panel" role="tabpanel" id="panel-join" aria-labelledby="tab-join" onSubmit={onJoin} noValidate>
                <label htmlFor="room-code">Enter the code or paste the invite link.</label>
                <div className="lp-join">
                  <input
                    id="room-code"
                    className="field field--code"
                    value={displayCode(code)}
                    onChange={(e) => {
                      setCode(extractCode(e.target.value));
                      session.dismissError();
                    }}
                    placeholder="XXXXX-XXXXX"
                    autoComplete="off"
                    autoCapitalize="characters"
                    autoCorrect="off"
                    spellCheck={false}
                    enterKeyHint="go"
                    disabled={busy}
                    aria-invalid={joinError ? 'true' : undefined}
                    aria-describedby={joinError ? 'join-error' : undefined}
                  />
                  <Button variant="primary" type="submit" loading={joining} disabled={busy || !code}>
                    {joining ? 'Joining' : 'Join'}
                  </Button>
                </div>
              </form>
            )}

            {error ? (
              <div id="join-error" className="lp-card__error">
                <Notice tone="error" title={error.title} message={error.message} />
              </div>
            ) : null}
          </div>
        </section>

        <section className="lp-section" id="features">
          <div className="lp-section__head">
            <h2>Built for direct transfers</h2>
            <p>Everything you need to move files between two people, and nothing else.</p>
          </div>
          <ul className="lp-grid">
            {FEATURES.map(({ icon: Icon, title, text }) => (
              <li className="lp-feature" key={title}>
                <span className="lp-feature__icon">
                  <Icon size={20} strokeWidth={1.8} aria-hidden="true" />
                </span>
                <h3>{title}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="lp-section" id="compare">
          <div className="lp-section__head">
            <h2>Compared to cloud upload</h2>
            <p>Direct sharing has one trade-off: you both need to be online.</p>
          </div>
          <div className="lp-table-wrap">
            <table className="lp-table">
              <thead>
                <tr>
                  <th scope="col">
                    <span className="sr-only">Feature</span>
                  </th>
                  <th scope="col">SharelyVSS</th>
                  <th scope="col">Cloud upload</th>
                </tr>
              </thead>
              <tbody>
                {COMPARISON.map(([label, ours, theirs]) => (
                  <tr key={label}>
                    <th scope="row">{label}</th>
                    <td>{ours}</td>
                    <td>{theirs}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="lp-cta">
          <div className="lp-cta__box">
            <KeyRound size={22} strokeWidth={1.8} aria-hidden="true" />
            <h2>Ready when you are</h2>
            <a className="btn btn--primary" href="#start">
              Try now
            </a>
          </div>
        </section>
      </main>

      <footer className="lp-footer">
        <div className="lp-footer__inner">
          <div className="lp-footer__brand">
            <Logo />
            <p>Made by Gokul</p>
          </div>
          <nav className="lp-footer__links" aria-label="Footer">
            <a href="#features">Features</a>
            <a href="#compare">Compare</a>
            <a href={GITHUB_URL} target="_blank" rel="noreferrer" aria-label="SharelyVSS on GitHub" className="lp-footer__gh">
              <Github size={18} strokeWidth={1.8} aria-hidden="true" />
            </a>
          </nav>
        </div>
        <p className="lp-footer__legal">© {new Date().getFullYear()} SharelyVSS</p>
      </footer>
    </div>
  );
}