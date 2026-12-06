import { useEffect, useState } from 'react';
import { Button, Footer, Header, Notice } from './Layout.jsx';
import { displayCode, normalizeCode } from '../lib/format.js';

function invitedCode() {
  const raw = new URLSearchParams(location.search).get('room');
  return raw ? normalizeCode(raw) : '';
}


function extractCode(value) {
  const fromLink = String(value).match(/[?&]room=([A-Za-z0-9-]+)/);
  return normalizeCode(fromLink ? fromLink[1] : value);
}

export default function Landing({ state, session }) {
  const [code, setCode] = useState(() => invitedCode());
  const [invited] = useState(() => Boolean(invitedCode()));
  const { phase, error } = state;
  const creating = phase === 'creating';
  const joining = phase === 'joining';
  const busy = creating || joining;

 
  useEffect(() => {
    if (phase !== 'idle' && location.search.includes('room=')) {
      history.replaceState(null, '', location.pathname);
    }
  }, [phase]);

  const joinError = Boolean(error?.field);

  function onJoin(e) {
    e.preventDefault();
    if (!busy) session.join(code);
  }

  return (
    <div className="app">
      <Header />
      <main className="main">
        <div className="container landing">
          <div>
            <h1 className="landing__title">
              <span>Connect.</span>
              <span>Share.</span>
              <span>Done.</span>
            </h1>
            <p className="landing__lede">
              Send files straight from your browser to someone else’s. Nothing is uploaded to a server along the way.
            </p>
            <ol className="steps">
              <li>
                <span>
                  <strong>Create a room</strong> and get a code.
                </span>
              </li>
              <li>
                <span>
                  <strong>Send the code</strong> or link to the other person.
                </span>
              </li>
              <li>
                <span>
                  <strong>Drop in files.</strong> They arrive directly.
                </span>
              </li>
            </ol>
          </div>

          <div>
            <div className={`sheet ${invited ? 'sheet--invited' : ''}`}>
              <div className="sheet__row">
                <h2 className="label">New room</h2>
                <p className="hint">Get a code and a link to share with one other person.</p>
                <Button variant="primary" block loading={creating} disabled={busy} onClick={() => session.create()}>
                  {creating ? 'Creating room' : 'Create room'}
                </Button>
              </div>

              <form className="sheet__row sheet__row--join" onSubmit={onJoin} noValidate>
                <label className="label" htmlFor="room-code">
                  {invited ? 'You’ve been invited' : 'Have a code?'}
                </label>
                {invited ? <p className="hint">Join the room to start receiving files.</p> : null}
                <div className="join-form">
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
                    inputMode="text"
                    enterKeyHint="go"
                    disabled={busy}
                    aria-invalid={joinError ? 'true' : undefined}
                    aria-describedby={joinError ? 'join-error' : undefined}
                  />
                  <Button variant={invited ? 'primary' : 'secondary'} type="submit" loading={joining} disabled={busy || !code}>
                    {joining ? 'Joining' : 'Join room'}
                  </Button>
                </div>
              </form>
            </div>

            {error ? (
              <div id="join-error">
                <Notice tone="error" title={error.title} message={error.message} />
              </div>
            ) : null}
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
