import { useEffect } from 'react';
import { AppState } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { useSession, useSessionManager } from '../auth/AuthProvider';
import { API_BASE_URL } from '../config';
import type { RealtimeTopic } from '../contracts/realtime';
import { createRealtimeClient, type RealtimeSocket } from './realtimeClient';

// Which cached data (first part of the query key) each topic makes out of date.
const QUERY_ROOTS: Record<RealtimeTopic, string[]> = {
  places: ['places', 'favorites'],
  reviews: ['reviews', 'places'],
  posts: ['posts'],
  comments: ['posts'],
  documents: ['documents'],
  suggestions: ['suggestions'],
  favorites: ['favorites', 'places'],
  reports: ['reports'],
  notifications: ['notifications', 'reports'],
  users: [],
  admins: [],
};

export const openRealtimeSocket = (): RealtimeSocket =>
  new WebSocket(`${API_BASE_URL.replace(/^http/, 'ws')}/realtime`);

/** Keeps what is on screen in step with changes made by the Web Admin and other users. */
export function RealtimeSync({ createSocket }: { createSocket: () => RealtimeSocket }) {
  const manager = useSessionManager();
  const queryClient = useQueryClient();
  const { status, user } = useSession();
  const userId = user?.id;

  // One connection per identity: signing in or out reconnects with the right token.
  useEffect(() => {
    if (status === 'restoring') {
      return;
    }
    const client = createRealtimeClient({
      createSocket,
      getToken: async renew => (userId ? manager.getAccessToken(renew) : undefined),
      onChange: topics => {
        if (topics === 'all') {
          queryClient.invalidateQueries();
        } else {
          const roots = new Set(topics.flatMap(topic => QUERY_ROOTS[topic] ?? []));
          roots.forEach(root => queryClient.invalidateQueries({ queryKey: [root] }));
        }
        // Also how a suspended account finds out at once: this request is refused and ends the session.
        if (userId && (topics === 'all' || topics.includes('users'))) {
          manager.refreshUser().catch(() => undefined);
        }
      },
    });
    client.start();
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') {
        client.wake();
      }
    });
    return () => {
      sub.remove();
      client.stop();
    };
  }, [createSocket, manager, queryClient, status, userId]);
  return null;
}
