import { useRoomSession } from './hooks/useRoomSession.js';
import Landing from './components/Landing.jsx';
import RoomView from './components/RoomView.jsx';

const LANDING_PHASES = new Set(['idle', 'creating', 'joining']);

export default function App() {
  const { state, session } = useRoomSession();
  return LANDING_PHASES.has(state.phase) ? (
    <Landing state={state} session={session} />
  ) : (
    <RoomView state={state} session={session} />
  );
}
