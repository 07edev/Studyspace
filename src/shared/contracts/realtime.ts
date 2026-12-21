// WS /api/v1/realtime. The server only says WHICH kind of data changed, never the data itself: clients
// reload it through the normal API, so every permission check stays in one place.
// Keep in step with backend/src/modules/realtime/realtime.topics.ts.
export type RealtimeTopic =
  | 'places'
  | 'reviews'
  | 'posts'
  | 'comments'
  | 'documents'
  | 'suggestions'
  | 'favorites'
  | 'reports'
  | 'notifications'
  | 'users'
  | 'admins';

export type RealtimeServerMessage =
  | { type: 'changed'; topics: RealtimeTopic[] }
  | { type: 'ready'; authenticated: boolean }
  | { type: 'auth_failed' }
  | { type: 'ping' };

export type RealtimeClientMessage = { type: 'auth'; token: string };
