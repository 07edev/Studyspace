import type { ReactNode } from 'react';
import { useAuth } from '../auth/AuthProvider';
import { can, type Access } from '../auth/permissions';
import { DocumentsAdminPage, ReportsAdminPage } from '../features/content/ContentPages';
import { PlaceDetailModal } from '../features/places/PlaceDetailModal';
import { PlaceFormModal } from '../features/places/PlaceFormModal';
import { PlaceImportModal } from '../features/places/PlaceImportModal';
import { SuggestionDetailModal } from '../features/suggestions/SuggestionDetailModal';
import { SuggestionsPage } from '../features/suggestions/SuggestionsPage';
import { UserDetailModal } from '../features/users/UserDetailModal';
import { EmptyState, Modal } from '../ui';
import { useModals, type ModalKind } from './modalStack';

type Entry = { access: Access; render: (id: string, close: () => void) => ReactNode };

// Work queues opened from the dashboard: the module's own list, already filtered.
const QUEUES: Record<string, { title: string; access: Access; list: ReactNode }> = {
  suggestions: {
    title: 'Đề xuất chờ duyệt', access: { module: 'SUGGESTIONS', action: 'READ' },
    list: <SuggestionsPage embedded initialStatus="PENDING" />,
  },
  documents: {
    title: 'Tài liệu chờ duyệt', access: { module: 'DOCUMENTS', action: 'READ' },
    list: <DocumentsAdminPage embedded initialStatus="PENDING" />,
  },
  reports: {
    title: 'Báo cáo nội dung', access: { module: 'REPORTS', action: 'READ' },
    list: <ReportsAdminPage embedded />,
  },
};

// One entry per modal kind, with the permission it needs. Same rule as the page registry: hiding
// is only for a tidy screen, the server checks every request.
const MODALS: Record<Exclude<ModalKind, 'queue'>, Entry> = {
  user: { access: { module: 'USERS', action: 'READ' }, render: (id, close) => <UserDetailModal userId={id} onClose={close} /> },
  place: { access: { module: 'PLACES', action: 'READ' }, render: (id, close) => <PlaceDetailModal placeId={id} onClose={close} /> },
  'place-new': { access: { module: 'PLACES', action: 'CREATE' }, render: (_id, close) => <PlaceFormModal onClose={close} /> },
  'place-edit': { access: { module: 'PLACES', action: 'UPDATE' }, render: (id, close) => <PlaceFormModal placeId={id} onClose={close} /> },
  'place-import': { access: { module: 'PLACES', action: 'CREATE' }, render: (_id, close) => <PlaceImportModal onClose={close} /> },
  suggestion: { access: { module: 'SUGGESTIONS', action: 'READ' }, render: (id, close) => <SuggestionDetailModal suggestionId={id} onClose={close} /> },
};

function entryOf(kind: ModalKind, id: string): Entry | undefined {
  if (kind !== 'queue') return MODALS[kind];
  const queue = Object.hasOwn(QUEUES, id) ? QUEUES[id] : undefined;
  return queue && {
    access: queue.access,
    render: (_id, close) => <Modal title={queue.title} size="XL" onClose={close}>{queue.list}</Modal>,
  };
}

/** Renders the open modals, bottom to top. Mounted once, in AdminShell. */
export function ModalHost() {
  const { user } = useAuth();
  const { stack, close } = useModals();
  return stack.map(({ kind, id }, index) => {
    const entry = entryOf(kind, id);
    const key = `${index}:${kind}:${id}`;
    if (entry && can(user, entry.access)) return <Slot key={key}>{entry.render(id, close)}</Slot>;
    return (
      <Modal key={key} title="Không mở được" onClose={close}>
        {entry
          ? <EmptyState title="Bạn không có quyền truy cập mục này" description="Liên hệ Super Admin nếu bạn cần quyền này." />
          : <EmptyState title="Không tìm thấy mục này" />}
      </Modal>
    );
  });
}

const Slot = ({ children }: { children: ReactNode }) => <>{children}</>;
