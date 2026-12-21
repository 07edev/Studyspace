// Keep in step with src/shared/contracts/realtime.ts (App and Web Admin).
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

/** Public content: everyone hears about it, guests included. Other topics reach admins + the people concerned. */
export const PUBLIC_TOPICS: ReadonlySet<RealtimeTopic> = new Set<RealtimeTopic>([
  'places',
  'reviews',
  'posts',
  'comments',
  'documents',
]);

// First match wins. `path` has neither the /api/v1 prefix nor the query string.
// A new mutation route only needs a line here; [] = changes nothing other people can see.
const RULES: [RegExp, RealtimeTopic[]][] = [
  [/\/duplicate-check$|^\/admin\/places\/images$|^\/places\/images$|\/download-access$/, []],
  [/^\/places\/[^/]+\/reviews$|^\/(admin\/)?reviews\//, ['reviews', 'places']],
  [/^\/admin\/(places|place-attributes|place-imports|place-candidates)(\/|$)/, ['places']],
  [/^\/admin\/place-suggestions\//, ['suggestions', 'places']], // approving creates/edits a place
  [/^\/place-suggestions$/, ['suggestions']],
  [/^\/users\/me\/favorites\//, ['favorites']],
  [/^\/users\/me\/devices/, []],
  [/^\/users\/me\//, ['users']],
  [/^\/posts\/[^/]+\/comments|^\/comments\/|^\/admin\/comments\//, ['comments', 'posts']],
  [/^\/(admin\/)?posts(\/|$)/, ['posts']],
  [/^\/(admin\/)?documents(\/|$)/, ['documents']],
  // A decision can also hide the reported content or suspend its author.
  [/^\/admin\/reports\/[^/]+\/decision$/, ['reports', 'posts', 'comments', 'documents', 'reviews', 'places', 'users']],
  [/^\/(admin\/)?reports(\/|$)/, ['reports']],
  [/^\/notifications\//, ['notifications']],
  [/^\/admin\/users\//, ['users']],
  [/^\/admin\/admins(\/|$)/, ['admins', 'users']],
  [/^\/auth\/(register|google|email\/verify|contact\/change-confirm|account\/deletion-requests)$/, ['users']],
];

export function topicsForMutation(path: string): RealtimeTopic[] {
  return RULES.find(([pattern]) => pattern.test(path))?.[1] ?? [];
}
