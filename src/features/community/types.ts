// TV3 app contracts (G1 data dictionary). Kept in the TV3 feature folder.

export type PublicAuthor = { id: string; displayName: string; avatarUrl?: string };

export type PostStatus = 'DRAFT' | 'PUBLISHED' | 'HIDDEN' | 'DELETED';

export type Post = {
  id: string;
  author: PublicAuthor;
  title?: string;
  content?: string;
  category?: string;
  subjectIds: string[];
  tags: string[];
  imageFileIds: string[];
  videoFileIds: string[];
  documentIds: string[];
  status: PostStatus;
  likesCount: number;
  commentsCount: number;
  isLiked?: boolean;
  isSaved?: boolean;
  version: number;
  createdAt: string;
  updatedAt?: string;
};

export type Comment = {
  id: string;
  postId: string;
  parentId?: string;
  author: PublicAuthor;
  content: string;
  imageFileId?: string;
  status: 'PUBLISHED' | 'HIDDEN' | 'DELETED';
  replyCount: number;
  likesCount: number;
  isLiked?: boolean;
  createdAt: string;
  updatedAt?: string;
};

export type DocumentStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'HIDDEN' | 'DELETED';
export type DocumentFormat = 'PDF' | 'DOCX' | 'PPTX' | 'XLSX' | 'TXT';

export type DocumentItem = {
  id: string;
  title: string;
  description?: string;
  subjectId?: string;
  majorId?: string;
  category: string;
  fileId?: string;
  fileName?: string;
  format: DocumentFormat;
  sizeBytes: number;
  visibility: 'PUBLIC' | 'PRIVATE';
  status: DocumentStatus;
  author: PublicAuthor;
  viewsCount?: number;
  downloadsCount?: number;
  reviewedAt?: string;
  rejectionReason?: string;
  createdAt: string;
};

export type FileAccess = { url: string; expiresAt: string; previewSupported: boolean };

export type ReportTargetType = 'PLACE' | 'REVIEW' | 'POST' | 'COMMENT' | 'DOCUMENT' | 'USER';
export type ReportReason = 'SPAM' | 'HARASSMENT' | 'INACCURATE_INFO' | 'INAPPROPRIATE' | 'COPYRIGHT' | 'OTHER';
export type ReportStatus = 'OPEN' | 'ASSIGNED' | 'RESOLVED' | 'REJECTED';

export type Report = {
  id: string;
  targetType: ReportTargetType;
  targetId: string;
  reason: ReportReason;
  description?: string;
  evidenceFileIds: string[];
  status: ReportStatus;
  resolution?: string;
  resolvedAt?: string;
  createdAt: string;
};

export type NotificationItem = {
  id: string;
  type: 'SUGGESTION_RESULT' | 'DOCUMENT_RESULT' | 'REPORT_RESULT' | 'POST_INTERACTION' | 'ADMIN_MESSAGE' | 'SYSTEM';
  title: string;
  body: string;
  targetType?: string;
  targetId?: string;
  /** COMMENT targets: the post holding it and, for a reply, the comment it answers. */
  postId?: string;
  parentId?: string;
  readAt?: string;
  createdAt: string;
};

export const POST_STATUS_LABEL: Record<PostStatus, string> = {
  DRAFT: 'Bản nháp',
  PUBLISHED: 'Đã đăng',
  HIDDEN: 'Bị ẩn bởi quản trị viên',
  DELETED: 'Đã xóa',
};

export const DOCUMENT_STATUS_LABEL: Record<DocumentStatus, string> = {
  PENDING: 'Đang chờ duyệt',
  APPROVED: 'Đã duyệt',
  REJECTED: 'Bị từ chối',
  HIDDEN: 'Bị ẩn',
  DELETED: 'Đã xóa',
};

export const REPORT_STATUS_LABEL: Record<ReportStatus, string> = {
  OPEN: 'Đã tiếp nhận',
  ASSIGNED: 'Đang xử lý',
  RESOLVED: 'Đã xử lý',
  REJECTED: 'Không vi phạm',
};

export const REPORT_REASONS: { value: ReportReason; label: string }[] = [
  { value: 'SPAM', label: 'Nội dung rác / quảng cáo' },
  { value: 'HARASSMENT', label: 'Quấy rối, xúc phạm' },
  { value: 'INACCURATE_INFO', label: 'Thông tin sai lệch' },
  { value: 'INAPPROPRIATE', label: 'Nội dung không phù hợp' },
  { value: 'COPYRIGHT', label: 'Vi phạm bản quyền' },
  { value: 'OTHER', label: 'Lý do khác' },
];

export const TARGET_LABEL: Record<ReportTargetType, string> = {
  PLACE: 'Địa điểm',
  REVIEW: 'Đánh giá',
  POST: 'Bài viết',
  COMMENT: 'Bình luận',
  DOCUMENT: 'Tài liệu',
  USER: 'Người dùng',
};

/** TV3 query keys. The first segment matches TV1's `queryKeys` so `queryKeys.posts.all` still works. */
export const tv3Keys = {
  feed: (filters: object, authenticated: boolean) => ['posts', 'list', authenticated, filters] as const,
  myPosts: (filters: object) => ['posts', 'mine', filters] as const,
  savedPosts: ['posts', 'saved'] as const,
  comments: (postId: string, parentId?: string, authenticated = false) =>
    ['posts', postId, 'comments', authenticated, parentId ?? 'root'] as const,
  documents: (filters: object) => ['documents', 'list', filters] as const,
  myDocuments: (filters: object) => ['documents', 'mine', filters] as const,
  myReports: ['reports', 'mine'] as const,
  notifications: (filters: object) => ['notifications', 'list', filters] as const,
  unreadCount: ['notifications', 'unread-count'] as const,
  fileAccess: (fileId: string) => ['files', 'access', fileId] as const,
  subjects: ['taxonomy', 'subjects'] as const,
};
