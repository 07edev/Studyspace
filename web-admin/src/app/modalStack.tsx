import { useCallback, useMemo, useRef } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';

/**
 * Detail, create and edit screens open as modals on top of whatever page is showing. The open
 * modals live in the URL (`?open=place:ID&open=place-edit:ID`, last = on top), so refresh, Back
 * and shared links keep working. The list of what each kind renders is in `ModalHost.tsx`.
 */
export const MODAL_KINDS = ['user', 'place', 'place-new', 'place-edit', 'place-import', 'suggestion', 'queue'] as const;
export type ModalKind = (typeof MODAL_KINDS)[number];
export type ModalRef = { kind: ModalKind; id: string };

const PARAM = 'open';
const encode = ({ kind, id }: ModalRef) => (id ? `${kind}:${id}` : kind);

function parse(value: string): ModalRef | undefined {
  const at = value.indexOf(':');
  const kind = (at < 0 ? value : value.slice(0, at)) as ModalKind;
  return MODAL_KINDS.includes(kind) ? { kind, id: at < 0 ? '' : value.slice(at + 1) } : undefined;
}

const toSearch = (search: string, stack: ModalRef[]) => {
  const params = new URLSearchParams(search);
  params.delete(PARAM);
  stack.forEach(ref => params.append(PARAM, encode(ref)));
  return params.toString();
};

// `opened`: this history entry was created by `open`, so closing can simply go back.
type StackState = { opened?: boolean } & Record<string, unknown>;

export function useModals() {
  const location = useLocation();
  const navigate = useNavigate();
  const { pathname, search, key } = location;
  const state = location.state as StackState | null;
  const closedKey = useRef<string>(undefined);

  const stack = useMemo(
    () => new URLSearchParams(search).getAll(PARAM).map(parse).filter((ref): ref is ModalRef => !!ref),
    [search],
  );

  /** Opens a modal on top. `data` is kept in the history entry (e.g. the imported candidate). */
  const open = useCallback(
    (kind: ModalKind, id = '', data: Record<string, unknown> = {}) => {
      void navigate(
        { pathname, search: toSearch(search, [...stack, { kind, id }]) },
        { state: { ...state, ...data, opened: true } },
      );
    },
    [navigate, pathname, search, stack, state],
  );

  /** Closes the top modal. */
  const close = useCallback(() => {
    if (stack.length === 0 || closedKey.current === key) return; // going back is async: ignore a second click
    closedKey.current = key;
    if (state?.opened) void navigate(-1);
    else void navigate({ pathname, search: toSearch(search, stack.slice(0, -1)) }, { replace: true });
  }, [navigate, pathname, search, stack, state, key]);

  /** Swaps everything that is open for one modal (after creating something: show it). */
  const replaceAll = useCallback(
    (kind: ModalKind, id = '') => {
      void navigate({ pathname, search: toSearch(search, [{ kind, id }]) }, { replace: true });
    },
    [navigate, pathname, search],
  );

  return { stack, state, open, close, replaceAll };
}

/** Old detail addresses (`/places/:id`...) still work: they open the list with the modal on top. */
export function OpenModalRoute({ page, kind, param }: { page: string; kind: ModalKind; param?: string }) {
  const params = useParams();
  const id = param ? params[param] ?? '' : '';
  return <Navigate to={{ pathname: page, search: toSearch('', [{ kind, id }]) }} replace />;
}
