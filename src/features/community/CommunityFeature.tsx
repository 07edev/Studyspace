import type { FeatureId } from '../../navigation/types';
import { EmptyState } from '../../shared/ui';
import { DocumentDetailModal, DocumentEditorModal, MyDocumentsModal } from '../documents/DocumentModals';
import { DocumentsScreen } from '../documents/DocumentsScreen';
import { NotificationsModal } from '../notifications/NotificationsModal';
import { MyReportsModal, ReportContentModal } from '../reports/ReportModals';
import { CommunityScreen } from './CommunityScreen';
import { MyPostsModal, SavedPostsModal } from './MyPostsModal';
import { PostDetailModal } from './PostDetailModal';
import { PostEditorModal } from './PostEditorModal';

// TV3 entry points used by AppTabs (tabs) and ModalHost (modal routes). The screens live in
// community/, documents/, reports/ and notifications/.
//   USR-18 CommunityScreen (U28, U29)     U30 PostDetailModal ('post-comments', U34–U36)
//   U31 PostEditorModal                   U32/U33 MyPostsModal / SavedPostsModal
//   USR-23 DocumentsScreen (U37)          U38/U39/U44 DocumentDetailModal
//   U40–U42 DocumentEditorModal           U43 MyDocumentsModal
//   U54/U55 ReportContentModal            U45 NotificationsModal
export {
  CommunityScreen,
  DocumentDetailModal,
  DocumentEditorModal,
  DocumentsScreen,
  PostEditorModal,
  ReportContentModal,
};
export { PostDetailModal as PostCommentsModal };

export function Tv3FeatureModal({ feature }: { feature: FeatureId }) {
  switch (feature) {
    case 'my-posts':
      return <MyPostsModal />;
    case 'saved-posts':
      return <SavedPostsModal />;
    case 'my-documents':
      return <MyDocumentsModal />;
    case 'my-reports':
      return <MyReportsModal />;
    case 'notifications':
      return <NotificationsModal />;
    default:
      return <EmptyState title="Tính năng đang được hoàn thiện" description="Nội dung này sẽ sớm có mặt trên StudySpace." />;
  }
}
