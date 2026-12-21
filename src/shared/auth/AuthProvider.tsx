import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
  type PropsWithChildren,
} from 'react';
import { AppState } from 'react-native';
import { createApiClient } from '../api/client';
import { API_BASE_URL } from '../config';
import { SessionManager, type SessionState } from './sessionManager';
import { keychainTokenStorage } from './tokenStorage';

const RESTORE_RETRY_MS = 5000;

const SessionContext = createContext<SessionManager | null>(null);

function createDefaultManager() {
  return new SessionManager(
    createApiClient({ baseUrl: API_BASE_URL }),
    keychainTokenStorage,
  );
}

/** Provides the session to the whole app and restores it from secure storage on launch. */
export function AuthProvider({
  manager,
  children,
}: PropsWithChildren<{ manager?: SessionManager }>) {
  const session = useMemo(() => manager ?? createDefaultManager(), [manager]);
  useEffect(() => {
    session.restore();
  }, [session]);

  // Opened while the server was unreachable: sign back in as soon as it answers, instead of leaving
  // the person as a guest (no favourites, no profile) until the next launch.
  const { restorePending } = useSyncExternalStore(session.subscribe, session.getState);
  useEffect(() => {
    if (!restorePending) {
      return;
    }
    const retry = () => {
      if (AppState.currentState !== 'background') {
        session.restore();
      }
    };
    const timer = setInterval(retry, RESTORE_RETRY_MS);
    return () => clearInterval(timer);
  }, [restorePending, session]);
  return (
    <SessionContext.Provider value={session}>{children}</SessionContext.Provider>
  );
}

export function useSessionManager(): SessionManager {
  const value = useContext(SessionContext);
  if (!value) {
    throw new Error('useSessionManager must be used inside AuthProvider');
  }
  return value;
}

/** Reactive session state: { status, user?, endedReason? }. */
export function useSession(): SessionState {
  const manager = useSessionManager();
  return useSyncExternalStore(manager.subscribe, manager.getState);
}
