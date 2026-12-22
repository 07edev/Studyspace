// TV3 admin contracts (G1 data dictionary: Post, Comment, Document, Report, EligibleAssignee,
// FileAccess). Kept next to the TV3 pages so TV1's shared contracts do not need TV3 edits.

export type PublicAuthor = { id: string; displayName: string; avatarUrl?: string };

export type PostStatus = 'DRAFT' | 'PUBLISHED' | 'HIDDEN' | 'DELETED';
export type CommentStatus = 'PUBLISHED' | 'HIDDEN' | 'DELETED';
export type DocumentStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'HIDDEN' | 'DELETED';
export type DocumentFormat = 'PDF' | 'DOCX' | 'PPTX' | 'XLSX' | 'TXT';
export type ReportStatus = 'OPEN' | 'ASSIGNED' | 'RESOLVED' | 'REJECTED';
export type ReportTargetType = 'PLACE' | 'REVIEW' | 'POST' | 'COMMENT' | 'DOCUMENT' | 'USER';
export type ReportReason = 'SPAM' | 'HARASSMENT' | 'INACCURATE_INFO' | 'INAPPROPRIATE' | 'COPYRIGHT' | 'OTHER';
export type ReportResolution = 'HIDE_CONTENT' | 'REMOVE_CONTENT' | 'WARN_USER' | 'SUSPEND_USER' | 'NO_ACTION';

export type AdminPost = {
  id: string;
  author: PublicAuthor;
  title?: string;
  content?: string;
  category?: string;
  subjectIds: string[];
  tags: string[];
  imageFileIds: string[];
  documentIds: string[];
  status: PostStatus;
  likesCount: number;
  commentsCount: number;
  version: number;
  createdAt: string;
  updatedAt?: string;
};

export type AdminComment = {
  id: string;
  postId: string;
  parentId?: string;
  author: PublicAuthor;
  content: string;
  /** Picture attached to the comment (POST_IMAGE file), if any. */
  imageFileId?: string;
  status: CommentStatus;
  replyCount: number;
  version: number;
  createdAt: string;
  updatedAt?: string;
};

export type AdminCommentDetail = AdminComment & {
  post?: { id: string; title?: string; status: PostStatus };
  parent?: AdminComment;
};

export type AdminDocument = {
  id: string;
  title: string;
  description?: string;
  subjectId?: string;
  majorId?: string;
  category: string;
  fileId: string;
  fileName?: string;
  format: DocumentFormat;
  sizeBytes: number;
  visibility: 'PUBLIC' | 'PRIVATE';
  status: DocumentStatus;
  shareRightsConfirmed?: boolean;
  author: PublicAuthor;
  viewsCount?: number;
  downloadsCount?: number;
  reviewedAt?: string;
  reviewedBy?: string;
  rejectionReason?: string;
  version: number;
  createdAt: string;
  updatedAt?: string;
};

export type AdminReport = {
  id: string;
  targetType: ReportTargetType;
  targetId: string;
  reason: ReportReason;
  description?: string;
  evidenceFileIds: string[];
  reporter: PublicAuthor;
  status: ReportStatus;
  assignedTo?: string;
  assignmentNote?: string;
  resolution?: ReportResolution;
  decisionReason?: string;
  resolvedAt?: string;
  createdAt: string;
  updatedAt?: string;
  version: number;
};

export type AdminReportDetail = AdminReport & {
  targetOwnerId?: string;
  targetVersion?: number;
  target: {
    available: boolean;
    ownerId?: string;
    version?: number;
    summary?: Record<string, unknown>;
  };
  availableResolutions: ReportResolution[];
};

export type ReportResolutionResult = {
  report: AdminReport;
  affectedResourceId?: string;
  notificationQueued: boolean;
};

export type EligibleAssignee = { id: string; displayName: string; status: 'ACTIVE' | 'DISABLED' };

export type FileAccess = { url: string; expiresAt: string; previewSupported: boolean };

/** Query keys share their first segment with TV1's queryKeys so `queryKeys.posts.all` still invalidates. */
export const contentKeys = {
  post: (id: string) => ['posts', 'detail', id] as const,
  comment: (id: string) => ['comments', 'detail', id] as const,
  thread: (postId: string) => ['comments', 'thread', postId] as const,
  fileAccess: (fileId: string) => ['files', 'access', fileId] as const,
  document: (id: string) => ['documents', 'detail', id] as const,
  report: (id: string) => ['reports', 'detail', id] as const,
  assignees: ['reports', 'eligible-assignees'] as const,
};
