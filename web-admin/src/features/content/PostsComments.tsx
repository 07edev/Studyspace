import { useState } from 'react';
import { Link } from 'react-router-dom';
import { PermissionGate } from '../../auth/guards';
import { formatDateTime } from '../../lib/format';
import { queryKeys, useApiQuery, usePagedQuery } from '../../lib/query';
import {
  Button, Card, DataTable, ErrorState, LoadingState, Modal, PageHeader, SelectField, TextField, useSubmit,
  type Column,
} from '../../ui';
import {
  AuthorLabel, ContentModerationDialog, StatusBadge, compact, openFileAccess, statusOptions, useDebounced,
} from './common';
import { contentKeys, type AdminComment, type AdminCommentDetail, type AdminPost } from './types';

// ---------------------------------------------------------------- ADM-16 Quản lý bài viết

export function PostsAdminPage() {
  const [q, setQ] = useState('');
  const [authorId, setAuthorId] = useState('');
  const [status, setStatus] = useState('');
  const [category, setCategory] = useState('');
  const [viewing, setViewing] = useState<string>();
  const [moderating, setModerating] = useState<{ post: AdminPost; action: 'HIDE' | 'RESTORE' }>();
  const filters = compact({ q: useDebounced(q), authorId: useDebounced(authorId), status, category: useDebounced(category) });
  const list = usePagedQuery<AdminPost>(queryKeys.posts.list(filters), '/admin/posts', filters);

  const columns: Column<AdminPost>[] = [
    {
      key: 'post',
      header: 'Bài viết',
      render: post => (
        <div>
          <strong>{post.title || '(Bản nháp chưa có tiêu đề)'}</strong>
          <div className="muted">{post.category ?? '—'} · {post.likesCount} thích · {post.commentsCount} bình luận</div>
        </div>
      ),
    },
    { key: 'author', header: 'Tác giả', render: post => <AuthorLabel author={post.author} /> },
    { key: 'status', header: 'Trạng thái', render: post => <StatusBadge status={post.status} /> },
    { key: 'created', header: 'Ngày tạo', render: post => formatDateTime(post.createdAt) },
    {
      key: 'actions',
      header: '',
      render: post => (
        <div className="row-actions">
          <Button variant="secondary" small onClick={() => setViewing(post.id)} aria-label={`Xem ${post.title ?? post.id}`}>Xem</Button>
          <PermissionGate access={{ module: 'POSTS', action: 'MODERATE' }}>
            {post.status === 'PUBLISHED' && <Button variant="danger" small onClick={() => setModerating({ post, action: 'HIDE' })}>Ẩn</Button>}
            {post.status === 'HIDDEN' && <Button small onClick={() => setModerating({ post, action: 'RESTORE' })}>Khôi phục</Button>}
          </PermissionGate>
        </div>
      ),
    },
  ];

  return (
    <div className="page">
      <PageHeader title="Quản lý bài viết" description="Tìm bài viết theo nội dung, tác giả, trạng thái; ẩn hoặc khôi phục khi vi phạm." />
      <Card>
        <div className="toolbar" role="search">
          <TextField label="Tìm kiếm" value={q} onChange={event => setQ(event.target.value)} placeholder="Tiêu đề, nội dung, thẻ" maxLength={100} />
          <TextField label="Mã tác giả" value={authorId} onChange={event => setAuthorId(event.target.value.trim())} maxLength={24} />
          <TextField label="Chủ đề" value={category} onChange={event => setCategory(event.target.value)} maxLength={80} />
          <SelectField label="Trạng thái" value={status} onChange={event => setStatus(event.target.value)} options={statusOptions(['DRAFT', 'PUBLISHED', 'HIDDEN', 'DELETED'])} placeholder="Tất cả" />
        </div>
      </Card>
      <DataTable query={list} columns={columns} rowKey={post => post.id} page={list.page} onPageChange={list.setPage} caption="Danh sách bài viết" emptyTitle="Không có bài viết phù hợp" />
      {viewing && (
        <PostDetailModal
          postId={viewing}
          onClose={() => setViewing(undefined)}
          onModerate={(post, action) => { setViewing(undefined); setModerating({ post, action }); }}
        />
      )}
      {moderating && (
        <ContentModerationDialog
          kind="posts"
          id={moderating.post.id}
          version={moderating.post.version}
          action={moderating.action}
          onClose={() => setModerating(undefined)}
        />
      )}
    </div>
  );
}

// A35 — Xem bài viết (post + attachments)
function PostDetailModal({
  postId, onClose, onModerate,
}: { postId: string; onClose: () => void; onModerate: (post: AdminPost, action: 'HIDE' | 'RESTORE') => void }) {
  const query = useApiQuery<AdminPost>(contentKeys.post(postId), `/admin/posts/${postId}`);
  const files = useSubmit();
  const post = query.data;
  return (
    <Modal title="Chi tiết bài viết" size="L" onClose={onClose}>
      {query.isPending && <LoadingState />}
      {query.error && <ErrorState error={query.error} onRetry={() => void query.refetch()} />}
      {post && (
        <>
          <dl className="facts">
            <dt>Tiêu đề</dt><dd>{post.title || '—'}</dd>
            <dt>Tác giả</dt><dd><AuthorLabel author={post.author} /></dd>
            <dt>Trạng thái</dt><dd><StatusBadge status={post.status} /> <span className="muted">phiên bản {post.version}</span></dd>
            <dt>Chủ đề</dt><dd>{post.category ?? '—'}{post.tags.length ? ` · #${post.tags.join(' #')}` : ''}</dd>
            <dt>Tương tác</dt><dd>{post.likesCount} thích · {post.commentsCount} bình luận</dd>
            <dt>Ngày tạo</dt><dd>{formatDateTime(post.createdAt)}</dd>
          </dl>
          <pre className="json-box">{post.content || '—'}</pre>
          {(post.imageFileIds.length > 0 || post.documentIds.length > 0) && (
            <section>
              <h3>Tệp đính kèm</h3>
              <div className="toolbar">
                {post.imageFileIds.map((fileId, index) => (
                  <Button key={fileId} variant="secondary" small loading={files.pending} onClick={() => void files.run(() => openFileAccess(`/files/${fileId}/access`))}>
                    Ảnh {index + 1}
                  </Button>
                ))}
                {post.documentIds.map((documentId, index) => (
                  <Link key={documentId} className="btn btn-secondary btn-sm" to={`/documents/${documentId}`}>Tài liệu {index + 1}</Link>
                ))}
              </div>
              {files.message && <div className="form-error" role="alert">{files.message}</div>}
            </section>
          )}
          <div className="modal-actions">
            <PermissionGate access={{ module: 'POSTS', action: 'MODERATE' }}>
              {post.status === 'PUBLISHED' && <Button variant="danger" onClick={() => onModerate(post, 'HIDE')}>Ẩn bài viết</Button>}
              {post.status === 'HIDDEN' && <Button onClick={() => onModerate(post, 'RESTORE')}>Khôi phục</Button>}
            </PermissionGate>
            <Button variant="secondary" onClick={onClose}>Đóng</Button>
          </div>
        </>
      )}
    </Modal>
  );
}

// ---------------------------------------------------------------- ADM-17 Quản lý bình luận

export function CommentsAdminPage() {
  const [q, setQ] = useState('');
  const [postId, setPostId] = useState('');
  const [status, setStatus] = useState('');
  const [viewing, setViewing] = useState<string>();
  const [moderating, setModerating] = useState<{ comment: AdminComment; action: 'HIDE' | 'RESTORE' }>();
  const filters = compact({ q: useDebounced(q), postId: useDebounced(postId), status });
  const list = usePagedQuery<AdminComment>(queryKeys.comments.list(filters), '/admin/comments', filters);

  const columns: Column<AdminComment>[] = [
    {
      key: 'content',
      header: 'Bình luận',
      render: comment => (
        <div>
          <strong>{comment.content || (comment.imageFileId ? '(chỉ có ảnh)' : '(trống)')}</strong>
          <div className="muted">
            {comment.parentId ? 'Phản hồi' : 'Bình luận gốc'} · bài {comment.postId.slice(-8)}{comment.imageFileId ? ' · có ảnh' : ''}
          </div>
        </div>
      ),
    },
    { key: 'author', header: 'Tác giả', render: comment => <AuthorLabel author={comment.author} /> },
    { key: 'status', header: 'Trạng thái', render: comment => <StatusBadge status={comment.status} /> },
    { key: 'created', header: 'Ngày tạo', render: comment => formatDateTime(comment.createdAt) },
    {
      key: 'actions',
      header: '',
      render: comment => (
        <div className="row-actions">
          <Button variant="secondary" small onClick={() => setViewing(comment.id)}>Xem</Button>
          <PermissionGate access={{ module: 'COMMENTS', action: 'MODERATE' }}>
            {comment.status === 'PUBLISHED' && <Button variant="danger" small onClick={() => setModerating({ comment, action: 'HIDE' })}>Ẩn</Button>}
            {comment.status === 'HIDDEN' && <Button small onClick={() => setModerating({ comment, action: 'RESTORE' })}>Khôi phục</Button>}
          </PermissionGate>
        </div>
      ),
    },
  ];

  return (
    <div className="page">
      <PageHeader title="Quản lý bình luận" description="Tìm bình luận theo nội dung, bài viết, trạng thái; ẩn hoặc khôi phục." />
      <Card>
        <div className="toolbar" role="search">
          <TextField label="Tìm kiếm" value={q} onChange={event => setQ(event.target.value)} placeholder="Nội dung bình luận" maxLength={100} />
          <TextField label="Mã bài viết" value={postId} onChange={event => setPostId(event.target.value.trim())} maxLength={24} />
          <SelectField label="Trạng thái" value={status} onChange={event => setStatus(event.target.value)} options={statusOptions(['PUBLISHED', 'HIDDEN', 'DELETED'])} placeholder="Tất cả" />
        </div>
      </Card>
      <DataTable query={list} columns={columns} rowKey={comment => comment.id} page={list.page} onPageChange={list.setPage} caption="Danh sách bình luận" emptyTitle="Không có bình luận phù hợp" />
      {viewing && (
        <CommentDetailModal
          commentId={viewing}
          onClose={() => setViewing(undefined)}
          onModerate={(comment, action) => { setViewing(undefined); setModerating({ comment, action }); }}
        />
      )}
      {moderating && (
        <ContentModerationDialog
          kind="comments"
          id={moderating.comment.id}
          version={moderating.comment.version}
          action={moderating.action}
          onClose={() => setModerating(undefined)}
        />
      )}
    </div>
  );
}

// A38 — Xem bình luận with its thread context (post, parent, replies).
function CommentDetailModal({
  commentId, onClose, onModerate,
}: { commentId: string; onClose: () => void; onModerate: (comment: AdminComment, action: 'HIDE' | 'RESTORE') => void }) {
  const query = useApiQuery<AdminCommentDetail>(contentKeys.comment(commentId), `/admin/comments/${commentId}`);
  const comment = query.data;
  const rootId = comment ? (comment.parentId ?? comment.id) : '';
  const replies = useApiQuery<{ items: AdminComment[] }>(
    [...contentKeys.thread(comment?.postId ?? ''), rootId],
    '/admin/comments',
    { query: { postId: comment?.postId, limit: 50 }, enabled: !!comment },
  );
  const thread = (replies.data?.items ?? []).filter(item => item.parentId === rootId);
  return (
    <Modal title="Chi tiết bình luận" size="L" onClose={onClose}>
      {query.isPending && <LoadingState />}
      {query.error && <ErrorState error={query.error} onRetry={() => void query.refetch()} />}
      {comment && (
        <>
          <dl className="facts">
            <dt>Bài viết</dt>
            <dd>{comment.post ? <>{comment.post.title ?? comment.post.id} <StatusBadge status={comment.post.status} /></> : '—'}</dd>
            <dt>Tác giả</dt><dd><AuthorLabel author={comment.author} /></dd>
            <dt>Trạng thái</dt><dd><StatusBadge status={comment.status} /></dd>
            <dt>Ngày tạo</dt><dd>{formatDateTime(comment.createdAt)}</dd>
          </dl>
          {comment.parent && (
            <section>
              <h3>Bình luận gốc</h3>
              <AuthorLabel author={comment.parent.author} /> <StatusBadge status={comment.parent.status} />
              <p>{comment.parent.content || (comment.parent.imageFileId ? '' : '—')}</p>
              {comment.parent.imageFileId && <CommentImage fileId={comment.parent.imageFileId} small />}
            </section>
          )}
          <section>
            <h3>{comment.parent ? 'Phản hồi đang xem' : 'Nội dung'}</h3>
            {(comment.content || !comment.imageFileId) && <pre className="json-box">{comment.content || '—'}</pre>}
            {comment.imageFileId && <CommentImage fileId={comment.imageFileId} />}
          </section>
          {thread.length > 0 && (
            <section>
              <h3>Các phản hồi trong luồng</h3>
              <ul className="plain-list">
                {thread.map(item => (
                  <li key={item.id}>
                    <AuthorLabel author={item.author} /> <StatusBadge status={item.status} />
                    <p>{item.content || (item.imageFileId ? '' : '—')}</p>
                    {item.imageFileId && <CommentImage fileId={item.imageFileId} small />}
                  </li>
                ))}
              </ul>
            </section>
          )}
          <div className="modal-actions">
            <PermissionGate access={{ module: 'COMMENTS', action: 'MODERATE' }}>
              {comment.status === 'PUBLISHED' && <Button variant="danger" onClick={() => onModerate(comment, 'HIDE')}>Ẩn bình luận</Button>}
              {comment.status === 'HIDDEN' && <Button onClick={() => onModerate(comment, 'RESTORE')}>Khôi phục</Button>}
            </PermissionGate>
            <Button variant="secondary" onClick={onClose}>Đóng</Button>
          </div>
        </>
      )}
    </Modal>
  );
}

/**
 * The picture of a comment (A38). Admins with COMMENTS.READ may open it even after the comment is
 * hidden. The signed URL is short-lived, so it is fetched when shown and never stored.
 */
function CommentImage({ fileId, small = false }: { fileId: string; small?: boolean }) {
  const access = useApiQuery<{ url: string }>(contentKeys.fileAccess(fileId), `/files/${fileId}/access`);
  if (access.isPending) return <div className="muted" style={imageStyles.note}>Đang tải ảnh…</div>;
  if (access.error || !access.data?.url) {
    return (
      <div className="muted" style={imageStyles.note}>
        Không tải được ảnh bình luận. <Button variant="secondary" small onClick={() => void access.refetch()}>Thử lại</Button>
      </div>
    );
  }
  return (
    <a href={access.data.url} target="_blank" rel="noopener noreferrer" title="Mở ảnh gốc" style={imageStyles.link}>
      <img src={access.data.url} alt="Ảnh trong bình luận" loading="lazy" style={small ? imageStyles.small : imageStyles.large} />
    </a>
  );
}

const imageBase = {
  display: 'block',
  marginTop: 8,
  borderRadius: 10,
  objectFit: 'cover',
  border: '1px solid var(--border, #e5e7eb)',
} as const;
const imageStyles = {
  note: { marginTop: 8 },
  link: { display: 'inline-block', cursor: 'zoom-in' },
  large: { ...imageBase, maxWidth: 260, maxHeight: 260 },
  small: { ...imageBase, maxWidth: 120, maxHeight: 120 },
} as const;
