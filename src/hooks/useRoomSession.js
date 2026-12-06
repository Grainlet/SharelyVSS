import { useEffect, useRef, useSyncExternalStore } from 'react';
import { RoomSession } from '../lib/session.js';

export function useRoomSession() {
  const ref = useRef(null);
  if (!ref.current) ref.current = new RoomSession();
  const session = ref.current;
  const state = useSyncExternalStore(session.subscribe, session.getSnapshot);

  useEffect(() => {
    const handler = (e) => {
      if (session.hasActiveTransfers()) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [session]);

  useEffect(() => () => session.leave(), [session]);

  return { state, session };
}
