import { Button, Footer, Header, Notice, StatusIndicator } from './Layout.jsx';
import WaitingPanel from './WaitingPanel.jsx';
import SendPanel from './SendPanel.jsx';
import TransferList from './TransferList.jsx';
import { displayCode } from '../lib/format.js';

export default function RoomView({ state, session }) {
  const { phase, roomId, expiresAt, notice, route, staged, stageNote, transfers } = state;
  const live = phase === 'connected' || phase === 'reconnecting';
  const ended = phase === 'disconnected' || phase === 'failed';

  function leave() {
    if (session.hasActiveTransfers() && !window.confirm('Transfers are still running. Leave the room anyway?')) return;
    session.leave();
  }

  return (
    <div className="app">
      <Header>
        <Button variant="secondary" size="sm" onClick={leave}>
          {phase === 'waiting' ? 'Cancel room' : ended ? 'Back to start' : 'Leave room'}
        </Button>
      </Header>

      <main className="main">
        <div className="container room">
          {phase === 'waiting' ? <WaitingPanel roomId={roomId} expiresAt={expiresAt} notice={notice} /> : null}

          {phase === 'connecting' ? (
            <section className="connecting" aria-live="polite">
              <StatusIndicator phase="connecting" />
              <p className="code">{displayCode(roomId)}</p>
              <h1 className="section__title">Setting up a direct connection</h1>
              <p className="hint">This usually takes a few seconds.</p>
            </section>
          ) : null}

          {live || ended ? (
            <>
              {live ? (
                <div className="strip">
                  <div className="strip__left">
                    <StatusIndicator phase={phase} />
                    {phase === 'connected' && route ? (
                      <span className="strip__route">
                        {route === 'relay' ? 'Relayed through a TURN server' : 'Direct connection'}
                      </span>
                    ) : null}
                  </div>
                  <span className="strip__code">{displayCode(roomId)}</span>
                </div>
              ) : null}

              <div className={`workspace ${ended ? 'workspace--ended' : ''}`}>
                {notice ? (
                  <Notice tone={notice.tone} title={notice.title} message={notice.message}>
                    {ended ? (
                      <Button size="sm" variant="primary" onClick={() => session.leave()}>
                        Start over
                      </Button>
                    ) : null}
                  </Notice>
                ) : null}

                {live ? (
                  <SendPanel
                    enabled={phase === 'connected'}
                    staged={staged}
                    stageNote={stageNote}
                    onStage={(files, opts) => session.stageFiles(files, opts)}
                    onUnstage={(id) => session.unstage(id)}
                    onSend={() => session.sendStaged()}
                  />
                ) : null}

                {live || transfers.length ? (
                  <TransferList
                    transfers={transfers}
                    onCancel={(id) => session.cancelTransfer(id)}
                    onRemove={(id) => session.removeTransfer(id)}
                    onClearFinished={() => session.clearFinished()}
                  />
                ) : null}
              </div>
            </>
          ) : null}
        </div>
      </main>
      <Footer />
    </div>
  );
}
