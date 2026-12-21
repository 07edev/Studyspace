import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import type { RealtimeTopic } from '@contracts/realtime';
import { createRealtimeClient, type RealtimeSocket } from '@realtime/realtimeClient';
import { useAuth } from '../auth/AuthProvider';
import { api } from '../lib/api';

// Which cached data (first part of the query key) each topic makes out of date.
const QUERY_ROOTS: Record<RealtimeTopic, string[]> = {
  places: ['places', 'placeAttributes'],
  reviews: ['reviews', 'places'],
  posts: ['posts'],
  comments: ['comments'],
  documents: ['documents'],
  suggestions: ['suggestions'],
  favorites: [],
  reports: ['reports'],
  notifications: [],
  users: ['users'],
  admins: ['admins', 'users'],
};

const openSocket = (): RealtimeSocket => {
  const url = new URL(`${import.meta.env.VITE_API_BASE_URL ?? '/api/v1'}/realtime`, window.location.href);
  url.protocol = url.protocol.replace('http', 'ws');
  return new WebSocket(url);
};

/** Keeps open pages in step with what users and other admins do. */
export function RealtimeSync({ createSocket = openSocket }: { createSocket?: () => RealtimeSocket }) {
  const queryClient = useQueryClient();
  const { user, reloadUser } = useAuth();
  const userId = user?.id;
  const reload = useRef(reloadUser);
  reload.current = reloadUser;

  useEffect(() => {
    if (!userId) return;
    const client = createRealtimeClient({
      createSocket,
      getToken: renew => api.getAccessToken(renew),
      onChange: topics => {
        if (topics === 'all') {
          void queryClient.invalidateQueries();
        } else {
          // Nearly every change moves a number on the dashboard or adds a line to the audit log.
          const roots = new Set(['stats', 'audit', ...topics.flatMap(topic => QUERY_ROOTS[topic] ?? [])]);
          roots.forEach(root => void queryClient.invalidateQueries({ queryKey: [root] }));
        }
        // My own permissions may be what changed: keep the menu current.
        if (topics === 'all' || topics.includes('admins')) {
          void reload.current().catch(() => undefined);
        }
      },
    });
    client.start();
    const wake = () => {
      if (document.visibilityState === 'visible') client.wake();
    };
    document.addEventListener('visibilitychange', wake);
    return () => {
      document.removeEventListener('visibilitychange', wake);
      client.stop();
    };
  }, [createSocket, queryClient, userId]);
  return null;
}
