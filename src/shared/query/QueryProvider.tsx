import React, { useEffect, useMemo, useRef, type PropsWithChildren } from 'react';
import { AppState } from 'react-native';
import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiError } from '../api/client';
import { useSession, useSessionManager } from '../auth/AuthProvider';

// Do not retry answers the server already gave (4xx): retrying a 404/422/403 cannot fix it.
// Network failures and 5xx get up to two quiet retries.
export const shouldRetry = (failures: number, error: unknown) =>
  !(error instanceof ApiError && error.status >= 400 && error.status < 500) && failures < 2;

const isJest = Boolean(
  (globalThis as { process?: { env?: { JEST_WORKER_ID?: string } } }).process?.env?.JEST_WORKER_ID,
);

export const createQueryClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        // Avoid 5-minute gcTime timers keeping Jest open after component unmount.
        gcTime: isJest ? Infinity : 5 * 60_000,
        retry: shouldRetry,
        // "Window focus" on a phone = the app coming back to the foreground (wired to AppState below).
        refetchOnWindowFocus: true,
        refetchOnReconnect: true,
      },
    },
  });

/**
 * One cache for the whole app. It is wiped whenever the signed-in user changes or signs out, so a
 * second person on the same phone can never see the first person's cached data.
 */
export function QueryProvider({
  client,
  children,
}: PropsWithChildren<{ client?: QueryClient }>) {
  const session = useSessionManager();
  const queryClient = useMemo(() => client ?? createQueryClient(), [client]);
  useEffect(() => {
    let owner = session.getState().user?.id;
    return session.subscribe(() => {
      const next = session.getState().user?.id;
      const previous = owner;
      owner = next;
      // Wipe only when someone who WAS signed in leaves or is replaced. Going from "not known yet"
      // (app start, session restoring) to signed in must not touch queries that are already loading.
      // reset (not clear) so screens still on display reload instead of hanging on a deleted entry.
      if (previous !== undefined && next !== previous) {
        queryClient.resetQueries();
      }
    });
  }, [session, queryClient]);
  // What a guest loaded has no personal parts (e.g. which places are favourites), so load it again
  // after signing in. In an effect, not in the listener above: screens must first have re-rendered as
  // signed in, or they would repeat the guest request.
  const { status } = useSession();
  const previousStatus = useRef(status);
  useEffect(() => {
    if (previousStatus.current === 'guest' && status === 'authenticated') {
      queryClient.invalidateQueries();
    }
    previousStatus.current = status;
  }, [status, queryClient]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', state => focusManager.setFocused(state === 'active'));
    return () => {
      sub.remove();
      focusManager.setFocused(undefined);
    };
  }, []);
  useEffect(() => {
    return () => {
      if (!client) {
        queryClient.cancelQueries();
        queryClient.clear();
        // Child useQuery observer unmounts run after parent cleanup and schedule gcTime timers;
        // clearing again on the next microtask removes those timers immediately.
        Promise.resolve().then(() => queryClient.clear());
      }
    };
  }, [client, queryClient]);
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}
