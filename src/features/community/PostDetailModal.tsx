import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type HostInstance,
  type ScrollViewInstance,
  type TextInputInstance,
} from 'react-native';
import { Heart, ImagePlus, MoreHorizontal, SendHorizontal, X } from 'lucide-react-native';
import { useAuthGate } from '../../shared/auth/AuthGate';
import { useSession, useSessionManager } from '../../shared/auth/AuthProvider';
import { resolveApiUrl } from '../../shared/config';
import { queryKeys, useApiQuery, usePagedQuery, useQueryClient } from '../../shared/query';
import { colors } from '../../shared/theme/tokens';
import { AppText, Button, EmptyState, useConfirm, useToast } from '../../shared/ui';
import { createFileUploader } from '../../shared/upload/fileUploader';
import { POST_IMAGE_RULES } from '../../shared/upload/types';
import { useUpload } from '../../shared/upload/useUpload';
import { useModal } from '../../navigation/ModalCoordinator';
import { PostOptionsSheet, useInteractions } from './CommunityScreen';
import { MediaViewer, PostMediaGallery, type Media } from './PostMedia';
import { ActionSheet, AuthorLine, errorMessage, formatDateTime, styles as shared } from './shared';
import { POST_STATUS_LABEL, tv3Keys, type Comment, type FileAccess, type Post } from './types';

type ReplyTarget = { rootId: string; name: string };
type Focus = { commentId: string; parentId?: string };

/**
 * U30 — Chi tiết bài viết (route 'post-comments'). The post and its comments scroll; the comment
 * box stays at the bottom. Comments are a flat list; replies sit right under the comment they
 * answer. A notification can open it on one comment (focus), which is scrolled to and outlined.
 */
export function PostDetailModal({
  postId, focusCommentId, focusParentId,
}: { postId: string; focusCommentId?: string; focusParentId?: string }) {
  const { open, close } = useModal();
  const { requireAuth } = useAuthGate();
  const session = useSession();
  const signedIn = session.status === 'authenticated';
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [replyTo, setReplyTo] = useState<ReplyTarget>();
  const scroll = useRef<ScrollViewInstance>(null);
  const content = useRef<HostInstance>(null);
  const post = useApiQuery<Post>(queryKeys.posts.detail(postId), `/posts/${postId}`, { authenticated: signedIn });
  const focus = useMemo<Focus | undefined>(
    () => (focusCommentId ? { commentId: focusCommentId, parentId: focusParentId } : undefined),
    [focusCommentId, focusParentId],
  );

  if (post.isPending) return <EmptyState title="Đang tải bài viết" description="Vui lòng đợi trong giây lát." />;
  if (post.error || !post.data) {
    return (
      <EmptyState
        title="Bài viết không khả dụng"
        description={post.error?.status === 404 ? 'Bài viết đã bị xóa hoặc ẩn.' : post.error?.message ?? 'Đã xảy ra lỗi.'}
        action={{ label: 'Thử lại', onPress: () => post.refetch() }}
      />
    );
  }
  const data = post.data;
  const mine = signedIn && session.user?.id === data.author?.id;
  const published = data.status === 'PUBLISHED';

  // Scrolls so the given row sits a little below the top of the visible area.
  const scrollTo = (row: HostInstance) => {
    if (!content.current) return;
    row.measureLayout(content.current, (_x: number, y: number) => scroll.current?.scrollTo({ y: Math.max(0, y - 16), animated: true }), () => {});
  };

  return (
    <View style={styles.screen}>
      <ScrollView
        ref={scroll}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.scrollContent}
      >
        <View ref={content} collapsable={false} style={shared.stack}>
          <View style={styles.postHead}>
            <View style={styles.grow}>
              <AuthorLine author={data.author} date={data.createdAt} extra={data.category} withTime />
            </View>
            <PostDetailMenu
              post={data}
              mine={mine}
              visible={optionsOpen}
              onClose={() => setOptionsOpen(false)}
              onOpen={() => setOptionsOpen(true)}
              onEdit={() => open({ name: 'post-editor', postId: data.id })}
              onReport={() => requireAuth({
                reason: 'Đăng nhập để gửi báo cáo nội dung.',
                action: () => open({ name: 'report-content', targetType: 'POST', targetId: data.id }),
              })}
              onDeleted={close}
            />
          </View>
          {!published && <AppText style={shared.notice}>{POST_STATUS_LABEL[data.status]}</AppText>}
          {!!data.title && <AppText variant="title">{data.title}</AppText>}
          {!!data.content && <AppText>{data.content}</AppText>}
          {data.tags.length > 0 && <AppText variant="caption" muted>#{data.tags.join(' #')}</AppText>}
          <PostMediaGallery imageFileIds={data.imageFileIds} videoFileIds={data.videoFileIds} authenticated={signedIn} />
          {data.documentIds.length > 0 && (
            <View style={shared.actions}>
              {data.documentIds.map((documentId, index) => (
                <Button key={documentId} title={`Tài liệu đính kèm ${index + 1}`} variant="ghost" onPress={() => open({ name: 'document-detail', documentId })} />
              ))}
            </View>
          )}
          {published && <PostHeart post={data} />}
          {published && (
            <CommentList
              postId={postId}
              focus={focus}
              onReply={setReplyTo}
              onScrollTo={scrollTo}
            />
          )}
        </View>
      </ScrollView>
      {published && (
        <CommentComposer postId={postId} replyTo={replyTo} onCancelReply={() => setReplyTo(undefined)} />
      )}
    </View>
  );
}

function PostHeart({ post }: { post: Post }) {
  const interact = useInteractions(post);
  return (
    <View style={styles.postMetrics}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={post.isLiked ? 'Bỏ thích' : 'Thích'}
        style={shared.metricButton}
        disabled={interact.busy === 'likes'}
        onPress={() => interact.toggle('likes')}
      >
        <Heart
          size={22}
          color={post.isLiked ? colors.error : colors.ink}
          fill={post.isLiked ? colors.error : 'none'}
          strokeWidth={post.isLiked ? 0 : 2}
        />
        <AppText variant="caption">{post.likesCount}</AppText>
      </Pressable>
      <AppText variant="caption" muted>{post.commentsCount} bình luận</AppText>
    </View>
  );
}

function PostDetailMenu({
  post, mine, visible, onClose, onOpen, onEdit, onReport, onDeleted,
}: {
  post: Post;
  mine: boolean;
  visible: boolean;
  onClose: () => void;
  onOpen: () => void;
  onEdit: () => void;
  onReport: () => void;
  onDeleted: () => void;
}) {
  const interact = useInteractions(post);
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel="Tùy chọn bài viết" hitSlop={8} style={styles.dots} onPress={onOpen}>
        <MoreHorizontal size={22} color={colors.muted} />
      </Pressable>
      <PostOptionsSheet
        visible={visible}
        post={post}
        mine={mine}
        onClose={onClose}
        onEdit={onEdit}
        onDelete={() => interact.remove(onDeleted)}
        onReport={onReport}
      />
    </>
  );
}

// ------------------------------------------------------------------ comments

function CommentList({
  postId, focus, onReply, onScrollTo,
}: {
  postId: string;
  focus?: Focus;
  onReply: (target: ReplyTarget) => void;
  onScrollTo: (row: HostInstance) => void;
}) {
  const session = useSession();
  const authenticated = session.status === 'authenticated';
  const comments = usePagedQuery<Comment>(
    tv3Keys.comments(postId, undefined, authenticated),
    `/posts/${postId}/comments`,
    {},
    { authenticated },
  );
  // A notification may point at a comment further down: keep loading pages until its thread shows.
  const rootId = focus ? (focus.parentId ?? focus.commentId) : undefined;
  const found = !rootId || comments.items.some(item => item.id === rootId);
  useEffect(() => {
    if (!found && comments.status === 'success' && comments.hasNext && !comments.isFetchingNext) comments.fetchNext();
  }, [found, comments]);

  return (
    <View style={styles.comments}>
      <AppText variant="heading">Bình luận</AppText>
      {comments.status === 'loading' && <ActivityIndicator color={colors.primary} />}
      {comments.status === 'error' && (
        <Pressable accessibilityRole="button" onPress={comments.retry}>
          <AppText muted>Chưa tải được bình luận. Chạm để thử lại.</AppText>
        </Pressable>
      )}
      {comments.status === 'success' && comments.items.length === 0 && (
        <AppText muted>Chưa có bình luận. Hãy bắt đầu cuộc trò chuyện.</AppText>
      )}
      {comments.items.map(comment => (
        <CommentThread
          key={comment.id}
          postId={postId}
          comment={comment}
          focus={focus}
          onReply={onReply}
          onScrollTo={onScrollTo}
        />
      ))}
      {comments.hasNext && (
        <Pressable accessibilityRole="button" onPress={comments.fetchNext} disabled={comments.isFetchingNext}>
          <AppText style={styles.moreLink}>{comments.isFetchingNext ? 'Đang tải…' : 'Xem thêm bình luận'}</AppText>
        </Pressable>
      )}
    </View>
  );
}

/** A top-level comment and, right under it, its replies. */
function CommentThread({
  postId, comment, focus, onReply, onScrollTo,
}: {
  postId: string;
  comment: Comment;
  focus?: Focus;
  onReply: (target: ReplyTarget) => void;
  onScrollTo: (row: HostInstance) => void;
}) {
  const session = useSession();
  const authenticated = session.status === 'authenticated';
  const replies = usePagedQuery<Comment>(
    tv3Keys.comments(postId, comment.id, authenticated),
    `/posts/${postId}/comments`,
    { parentId: comment.id },
    { authenticated, enabled: comment.replyCount > 0 },
  );
  const replyTo = (target: Comment) => onReply({
    rootId: comment.id,
    name: target.author?.displayName ?? 'bình luận',
  });
  return (
    <View style={styles.thread}>
      <CommentRow
        postId={postId}
        comment={comment}
        focused={focus?.commentId === comment.id}
        onReply={() => replyTo(comment)}
        onScrollTo={onScrollTo}
      />
      {comment.replyCount > 0 && (
        <View style={styles.replies}>
          {replies.items.map(reply => (
            <CommentRow
              key={reply.id}
              postId={postId}
              comment={reply}
              focused={focus?.commentId === reply.id}
              onReply={() => replyTo(reply)}
              onScrollTo={onScrollTo}
            />
          ))}
          {replies.hasNext && (
            <Pressable accessibilityRole="button" onPress={replies.fetchNext} disabled={replies.isFetchingNext}>
              <AppText style={styles.moreLink}>Xem thêm phản hồi</AppText>
            </Pressable>
          )}
        </View>
      )}
    </View>
  );
}

// U34 tùy chọn · U35 sửa · U36 xác nhận xóa — kept, reached from the "…" next to the name.
function CommentRow({
  postId, comment, focused, onReply, onScrollTo,
}: {
  postId: string;
  comment: Comment;
  focused: boolean;
  onReply: () => void;
  onScrollTo: (row: HostInstance) => void;
}) {
  const { open } = useModal();
  const { requireAuth } = useAuthGate();
  const manager = useSessionManager();
  const session = useSession();
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const toast = useToast();
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editText, setEditText] = useState(comment.content);
  const [viewer, setViewer] = useState<Media | null>(null);
  const row = useRef<HostInstance>(null);
  const outline = useRef(new Animated.Value(0)).current;
  const published = comment.status === 'PUBLISHED';
  const own = session.status === 'authenticated' && session.user?.id === comment.author?.id;

  // Opened from a notification: scroll here, outline for ~1.5 s, then fade the outline out.
  useEffect(() => {
    if (!focused) return;
    const timer = setTimeout(() => {
      if (row.current) onScrollTo(row.current);
      outline.setValue(1);
      Animated.sequence([
        Animated.delay(1500),
        Animated.timing(outline, { toValue: 0, duration: 900, useNativeDriver: false }),
      ]).start();
    }, 350);
    return () => clearTimeout(timer);
    // Run once when the row first appears as the focus.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focused]);

  useEffect(() => {
    if (!editing) setEditText(comment.content);
  }, [comment.content, editing]);

  const refresh = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: ['posts', postId, 'comments'] }),
    queryClient.invalidateQueries({ queryKey: queryKeys.posts.all }),
  ]);
  const toggleLike = () => requireAuth({
    reason: 'Đăng nhập để thích bình luận.',
    action: async () => {
      try {
        await manager.request(`/comments/${comment.id}/likes/me`, { method: comment.isLiked ? 'DELETE' : 'PUT' });
        await queryClient.invalidateQueries({ queryKey: ['posts', postId, 'comments'] });
      } catch (error) {
        toast(errorMessage(error));
      }
    },
  });
  const saveEdit = async () => {
    try {
      await manager.request(`/comments/${comment.id}`, { method: 'PATCH', body: { content: editText.trim() } });
      setEditing(false);
      await refresh();
    } catch (error) {
      toast(errorMessage(error));
    }
  };
  const remove = async () => {
    if (!await confirm({ title: 'Xóa bình luận?', message: 'Bình luận sẽ được thay bằng “đã xóa”.', confirmLabel: 'Xóa', destructive: true })) return;
    try {
      await manager.request(`/comments/${comment.id}`, { method: 'DELETE' });
      await refresh();
    } catch (error) {
      toast(errorMessage(error));
    }
  };

  const borderColor = outline.interpolate({ inputRange: [0, 1], outputRange: ['rgba(0,0,0,0)', colors.primary] });
  const backgroundColor = outline.interpolate({ inputRange: [0, 1], outputRange: ['rgba(0,0,0,0)', colors.primarySoft] });

  if (!published) {
    // Hidden or deleted: one quiet grey line, no frame and no actions.
    return (
      <Animated.View ref={row} collapsable={false} style={[styles.row, { borderColor, backgroundColor }]}>
        <AppText variant="caption" muted style={styles.gone}>
          {comment.status === 'HIDDEN' ? 'Bình luận đã bị ẩn.' : 'Bình luận đã bị xóa.'}
        </AppText>
      </Animated.View>
    );
  }

  const editable = editText.trim() !== comment.content && (!!editText.trim() || !!comment.imageFileId);
  return (
    <Animated.View
      ref={row}
      collapsable={false}
      testID={`comment-${comment.id}`}
      style={[styles.row, { borderColor, backgroundColor }]}
    >
      <View style={styles.rowHead}>
        <AppText variant="caption" style={styles.meta} numberOfLines={2}>
          <AppText variant="caption" style={styles.name}>{comment.author?.displayName ?? 'Người dùng StudySpace'}</AppText>
          <AppText variant="caption" muted>{`  ·  ${formatDateTime(comment.createdAt)}`}</AppText>
        </AppText>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Tùy chọn bình luận"
          hitSlop={8}
          style={styles.dots}
          onPress={() => setOptionsOpen(true)}
        >
          <MoreHorizontal size={20} color={colors.muted} />
        </Pressable>
      </View>

      {editing ? (
        <View style={styles.editBox}>
          <TextInput
            accessibilityLabel="Sửa bình luận"
            value={editText}
            onChangeText={setEditText}
            multiline
            maxLength={2000}
            autoFocus
            style={styles.editInput}
          />
          <View style={styles.editActions}>
            <Pressable accessibilityRole="button" onPress={() => setEditing(false)}>
              <AppText muted>Hủy</AppText>
            </Pressable>
            <Pressable accessibilityRole="button" disabled={!editable} onPress={() => saveEdit()}>
              <AppText style={[styles.link, !editable && styles.disabled]}>Lưu</AppText>
            </Pressable>
          </View>
        </View>
      ) : (
        !!comment.content && <AppText style={styles.body}>{comment.content}</AppText>
      )}
      {!!comment.imageFileId && (
        <CommentImage fileId={comment.imageFileId} onOpen={() => setViewer({ kind: 'image', fileId: comment.imageFileId! })} />
      )}

      <View style={styles.rowFoot}>
        <Pressable accessibilityRole="button" accessibilityLabel="Trả lời" hitSlop={6} onPress={onReply}>
          <AppText variant="caption" style={styles.replyLink}>Trả lời</AppText>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={comment.isLiked ? 'Bỏ thích bình luận' : 'Thích bình luận'}
          hitSlop={6}
          style={styles.heart}
          onPress={toggleLike}
        >
          <Heart
            size={17}
            color={comment.isLiked ? colors.error : colors.muted}
            fill={comment.isLiked ? colors.error : 'none'}
            strokeWidth={comment.isLiked ? 0 : 2}
          />
          {(comment.likesCount ?? 0) > 0 && <AppText variant="caption" muted>{comment.likesCount}</AppText>}
        </Pressable>
      </View>

      <ActionSheet
        visible={optionsOpen}
        title="Tùy chọn bình luận"
        onClose={() => setOptionsOpen(false)}
        items={own
          ? [
              { label: 'Chỉnh sửa', onPress: () => setEditing(true) },
              { label: 'Xóa bình luận', onPress: () => remove(), destructive: true },
            ]
          : [{
              label: 'Báo cáo',
              onPress: () => requireAuth({
                reason: 'Đăng nhập để gửi báo cáo nội dung.',
                action: () => open({ name: 'report-content', targetType: 'COMMENT', targetId: comment.id }),
              }),
            }]}
      />
      <MediaViewer media={viewer} authenticated={session.status === 'authenticated'} onClose={() => setViewer(null)} />
    </Animated.View>
  );
}

/** A comment picture, shrunk to a thumbnail that keeps its shape; tap to see it full screen. */
function CommentImage({ fileId, onOpen }: { fileId: string; onOpen: () => void }) {
  const session = useSession();
  const access = useApiQuery<FileAccess>(tv3Keys.fileAccess(fileId), `/files/${fileId}/access`, {
    authenticated: session.status === 'authenticated',
    staleTime: 60_000,
  });
  const [ratio, setRatio] = useState(1);
  const uri = access.data?.url ? resolveApiUrl(access.data.url) : undefined;
  useEffect(() => {
    if (!uri) return;
    Image.getSize(uri, (width, height) => {
      if (width > 0 && height > 0) setRatio(Math.min(1.6, Math.max(0.6, width / height)));
    }, () => {});
  }, [uri]);
  const height = COMMENT_IMAGE_MAX;
  const width = Math.round(height * ratio);
  return (
    <Pressable accessibilityRole="imagebutton" accessibilityLabel="Ảnh trong bình luận" onPress={onOpen}>
      {uri
        ? <Image source={{ uri }} style={[styles.commentImage, { width, height }]} resizeMode="cover" />
        : <View style={[styles.commentImage, { width: height, height }]} />}
    </Pressable>
  );
}
const COMMENT_IMAGE_MAX = 168;

// ------------------------------------------------------------------ composer

/** Bottom comment box: one picture, text, and a send button. Replies show a "Đang trả lời" line. */
function CommentComposer({
  postId, replyTo, onCancelReply,
}: { postId: string; replyTo?: ReplyTarget; onCancelReply: () => void }) {
  const { requireAuth } = useAuthGate();
  const manager = useSessionManager();
  const queryClient = useQueryClient();
  const toast = useToast();
  const uploader = useMemo(() => createFileUploader(manager, 'POST_IMAGE'), [manager]);
  const upload = useUpload(uploader, POST_IMAGE_RULES);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const input = useRef<TextInputInstance>(null);

  useEffect(() => {
    if (replyTo) input.current?.focus();
  }, [replyTo]);
  useEffect(() => {
    const state = upload.state;
    if (state.phase === 'failed' || state.phase === 'selection-failed') toast(state.message);
  }, [upload.state, toast]);

  const state = upload.state;
  const uploading = state.phase === 'uploading';
  const imageFileId = state.phase === 'ready' ? state.fileId : undefined;
  const canSend = !busy && !uploading && (!!text.trim() || !!imageFileId);

  const send = () => {
    if (!canSend) return;
    requireAuth({
      reason: 'Đăng nhập để bình luận.',
      action: async () => {
        setBusy(true);
        try {
          await manager.request(`/posts/${postId}/comments`, {
            method: 'POST',
            body: {
              ...(text.trim() ? { content: text.trim() } : {}),
              ...(imageFileId ? { imageFileId } : {}),
              ...(replyTo ? { parentId: replyTo.rootId } : {}),
            },
          });
          setText('');
          upload.clear();
          onCancelReply();
          await Promise.all([
            queryClient.invalidateQueries({ queryKey: ['posts', postId, 'comments'] }),
            queryClient.invalidateQueries({ queryKey: queryKeys.posts.all }),
          ]);
        } catch (error) {
          toast(errorMessage(error));
        } finally {
          setBusy(false);
        }
      },
    });
  };

  const pickImage = () => requireAuth({ reason: 'Đăng nhập để bình luận.', action: () => upload.choose() });
  const preview = state.phase === 'uploading' || state.phase === 'ready' ? state.file : undefined;

  return (
    <View style={styles.composer}>
      {!!replyTo && (
        <View style={styles.replyBar}>
          <AppText variant="caption" muted numberOfLines={1} style={styles.grow}>
            Đang trả lời <AppText variant="caption" style={styles.name}>{replyTo.name}</AppText>
          </AppText>
          <Pressable accessibilityRole="button" accessibilityLabel="Hủy trả lời" hitSlop={8} onPress={onCancelReply}>
            <X size={16} color={colors.muted} />
          </Pressable>
        </View>
      )}
      {!!preview && (
        <View style={styles.previewRow}>
          <View>
            <Image source={{ uri: preview.uri }} style={styles.preview} />
            {uploading && (
              <View style={styles.previewBusy}>
                <ActivityIndicator color={colors.surface} />
              </View>
            )}
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Bỏ ảnh" hitSlop={8} style={styles.previewRemove} onPress={upload.clear}>
            <X size={14} color={colors.surface} />
          </Pressable>
        </View>
      )}
      <View style={styles.inputRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Thêm ảnh"
          hitSlop={6}
          style={styles.iconButton}
          disabled={uploading || busy}
          onPress={pickImage}
        >
          <ImagePlus size={22} color={colors.primary} />
        </Pressable>
        <TextInput
          ref={input}
          accessibilityLabel="Viết bình luận"
          value={text}
          onChangeText={setText}
          placeholder={replyTo ? 'Viết phản hồi…' : 'Viết bình luận…'}
          placeholderTextColor={colors.muted}
          multiline
          maxLength={2000}
          style={styles.input}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Gửi bình luận"
          accessibilityState={{ disabled: !canSend }}
          hitSlop={6}
          style={styles.iconButton}
          disabled={!canSend}
          onPress={send}
        >
          {busy
            ? <ActivityIndicator color={colors.primary} />
            : <SendHorizontal size={22} color={canSend ? colors.primary : colors.border} />}
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scrollContent: { padding: 20, paddingBottom: 24 },
  grow: { flex: 1 },
  postHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  postMetrics: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  dots: { width: 32, height: 28, alignItems: 'center', justifyContent: 'center' },
  comments: { gap: 4, paddingTop: 4, borderTopWidth: 1, borderTopColor: colors.border },
  thread: { gap: 2 },
  replies: { marginLeft: 28, gap: 2 },
  row: { borderWidth: 1.5, borderRadius: 12, paddingHorizontal: 8, paddingVertical: 8, gap: 4 },
  rowHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  meta: { flex: 1 },
  name: { fontWeight: '700', color: colors.ink },
  body: { fontSize: 15, lineHeight: 22 },
  gone: { fontStyle: 'italic', opacity: 0.7 },
  rowFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingTop: 2 },
  replyLink: { color: colors.muted, fontWeight: '700' },
  heart: { flexDirection: 'row', alignItems: 'center', gap: 4, minWidth: 36, justifyContent: 'flex-end' },
  moreLink: { color: colors.primary, fontWeight: '600', paddingVertical: 8, paddingLeft: 8 },
  commentImage: { borderRadius: 14, backgroundColor: colors.primarySoft, marginTop: 2 },
  editBox: { gap: 6 },
  editInput: {
    minHeight: 40,
    maxHeight: 120,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    color: colors.ink,
    fontSize: 15,
  },
  editActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 20 },
  link: { color: colors.primary, fontWeight: '700' },
  disabled: { opacity: 0.4 },
  composer: {
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 10,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.background,
  },
  replyBar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 6 },
  previewRow: { flexDirection: 'row', alignItems: 'flex-start', paddingLeft: 44 },
  preview: { width: 64, height: 64, borderRadius: 10, backgroundColor: colors.primarySoft },
  previewBusy: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    backgroundColor: 'rgba(0,0,0,0.35)',
  },
  previewRemove: {
    marginLeft: -10,
    marginTop: -6,
    width: 22,
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 11,
    backgroundColor: colors.ink,
  },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 6 },
  iconButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  input: {
    flex: 1,
    minHeight: 40,
    maxHeight: 110,
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 10,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    color: colors.ink,
    fontSize: 15,
  },
});
