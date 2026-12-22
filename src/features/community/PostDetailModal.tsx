import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Heart, MoreHorizontal } from 'lucide-react-native';
import { useAuthGate } from '../../shared/auth/AuthGate';
import { useSession, useSessionManager } from '../../shared/auth/AuthProvider';
import { queryKeys, useApiQuery, usePagedQuery, useQueryClient } from '../../shared/query';
import { AppText, Button, Card, EmptyState, TextField, useConfirm, useToast } from '../../shared/ui';
import { useModal } from '../../navigation/ModalCoordinator';
import { PostOptionsSheet, useInteractions } from './CommunityScreen';
import { PostMediaGallery } from './PostMedia';
import { ActionSheet, AuthorLine, ModalList, errorMessage, fieldError, styles } from './shared';
import { colors } from '../../shared/theme/tokens';
import { POST_STATUS_LABEL, tv3Keys, type Comment, type Post } from './types';

// U30 — Chi tiết bài viết: post + like/save + comment thread (U34–U36). Opened as 'post-comments'.
export function PostDetailModal({ postId }: { postId: string }) {
  const { open, close } = useModal();
  const { requireAuth } = useAuthGate();
  const session = useSession();
  const signedIn = session.status === 'authenticated';
  const [optionsOpen, setOptionsOpen] = useState(false);
  const post = useApiQuery<Post>(queryKeys.posts.detail(postId), `/posts/${postId}`, { authenticated: signedIn });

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
  return (
    <View style={styles.stack}>
      <AuthorLine author={data.author} date={data.createdAt} extra={data.category} />
      {data.status !== 'PUBLISHED' && <AppText style={styles.notice}>{POST_STATUS_LABEL[data.status]}</AppText>}
      <View style={styles.rowBetween}>
        {!!data.title && <AppText variant="title" style={styles.grow}>{data.title}</AppText>}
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
      <AppText>{data.content}</AppText>
      {data.tags.length > 0 && <AppText variant="caption" muted>#{data.tags.join(' #')}</AppText>}
      <PostMediaGallery
        imageFileIds={data.imageFileIds}
        videoFileIds={data.videoFileIds}
        authenticated={signedIn}
      />
      {data.documentIds.length > 0 && (
        <View style={styles.actions}>
          {data.documentIds.map((documentId, index) => (
            <Button key={documentId} title={`Tài liệu đính kèm ${index + 1}`} variant="ghost" onPress={() => open({ name: 'document-detail', documentId })} />
          ))}
        </View>
      )}
      <PostDetailHeart post={data} />
      {data.status === 'PUBLISHED' && <CommentsSection postId={postId} />}
    </View>
  );
}

function PostDetailHeart({ post }: { post: Post }) {
  const interact = useInteractions(post);
  return (
    <View style={styles.actions}>
      {post.status === 'PUBLISHED' && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={post.isLiked ? 'Bỏ thích' : 'Thích'}
          style={styles.metricButton}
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
      )}
    </View>
  );
}

function PostDetailMenu({
  post,
  mine,
  visible,
  onClose,
  onOpen,
  onEdit,
  onReport,
  onDeleted,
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
      <Pressable accessibilityRole="button" accessibilityLabel="Tùy chọn bài viết" onPress={onOpen}>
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

function CommentsSection({ postId }: { postId: string }) {
  const { requireAuth } = useAuthGate();
  const manager = useSessionManager();
  const queryClient = useQueryClient();
  const toast = useToast();
  const session = useSession();
  const authenticated = session.status === 'authenticated';
  const [content, setContent] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const comments = usePagedQuery<Comment>(
    tv3Keys.comments(postId, undefined, authenticated),
    `/posts/${postId}/comments`,
    {},
    { authenticated },
  );

  const submit = () => {
    const text = content.trim();
    if (!text) return;
    requireAuth({
      reason: 'Đăng nhập để bình luận.',
      action: async () => {
        setBusy(true);
        setError(undefined);
        try {
          await manager.request(`/posts/${postId}/comments`, { method: 'POST', body: { content: text } });
          setContent('');
          await queryClient.invalidateQueries({ queryKey: ['posts', postId, 'comments'] });
          await queryClient.invalidateQueries({ queryKey: queryKeys.posts.all });
        } catch (caught) {
          setError(fieldError(caught, 'content'));
          if (!fieldError(caught, 'content')) toast(errorMessage(caught));
        } finally {
          setBusy(false);
        }
      },
    });
  };

  return (
    <ModalList
      query={comments}
      header={(
        <View style={styles.stack}>
          <AppText variant="heading">Bình luận</AppText>
          <TextField label="Viết bình luận" value={content} onChangeText={setContent} multiline maxLength={2000} error={error} style={styles.multiline} />
          <Button title="Gửi bình luận" loading={busy} onPress={submit} disabled={!content.trim()} />
        </View>
      )}
      renderItem={comment => <CommentThread postId={postId} comment={comment} />}
      emptyTitle="Chưa có bình luận"
      emptyDescription="Hãy bắt đầu cuộc trò chuyện."
    />
  );
}

// U34 tùy chọn bình luận · U35 sửa · U36 xác nhận xóa
function CommentThread({ postId, comment }: { postId: string; comment: Comment }) {
  const { open } = useModal();
  const { requireAuth } = useAuthGate();
  const manager = useSessionManager();
  const session = useSession();
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const toast = useToast();
  const [repliesOpen, setRepliesOpen] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [reply, setReply] = useState('');
  const [editing, setEditing] = useState(false);
  const [editText, setEditText] = useState(comment.content);
  const replies = usePagedQuery<Comment>(
    tv3Keys.comments(postId, comment.id, session.status === 'authenticated'),
    `/posts/${postId}/comments`,
    { parentId: comment.id },
    { authenticated: session.status === 'authenticated', enabled: repliesOpen },
  );
  useEffect(() => {
    if (!editing) setEditText(comment.content);
  }, [comment.content, editing]);
  const published = comment.status === 'PUBLISHED';
  const own = session.status === 'authenticated' && session.user?.id === comment.author?.id;
  const isReply = !!comment.parentId;

  const toggleLike = () => {
    requireAuth({
      reason: 'Đăng nhập để thích bình luận.',
      action: async () => {
        await manager.request(`/comments/${comment.id}/likes/me`, {
          method: comment.isLiked ? 'DELETE' : 'PUT',
        });
        await queryClient.invalidateQueries({ queryKey: ['posts', postId, 'comments'] });
      },
    });
  };

  const refresh = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: ['posts', postId, 'comments'] }),
    queryClient.invalidateQueries({ queryKey: queryKeys.posts.all }),
  ]);

  const submitReply = () => {
    const text = reply.trim();
    if (!text) return;
    requireAuth({
      reason: 'Đăng nhập để phản hồi bình luận.',
      action: async () => {
        try {
          await manager.request(`/posts/${postId}/comments`, { method: 'POST', body: { content: text, parentId: comment.id } });
          setReply('');
          setRepliesOpen(true);
          await refresh();
        } catch (error) {
          toast(errorMessage(error));
        }
      },
    });
  };
  const saveEdit = async () => {
    try {
      await manager.request(`/comments/${comment.id}`, { method: 'PATCH', body: { content: editText.trim() } });
      setEditing(false);
      setOptionsOpen(false);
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

  return (
    <Card>
      <View style={styles.rowBetween}>
        <AuthorLine author={comment.author} date={comment.createdAt} />
        <View style={styles.actions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={comment.isLiked ? 'Bỏ thích bình luận' : 'Thích bình luận'}
            style={styles.metricButton}
            onPress={toggleLike}
          >
            <Heart
              size={19}
              color={comment.isLiked ? colors.error : colors.ink}
              fill={comment.isLiked ? colors.error : 'none'}
              strokeWidth={comment.isLiked ? 0 : 2}
            />
            <AppText variant="caption">{comment.likesCount ?? 0}</AppText>
          </Pressable>
          {published && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Tùy chọn bình luận"
              onPress={() => setOptionsOpen(true)}
            >
              <MoreHorizontal size={20} color={colors.muted} />
            </Pressable>
          )}
        </View>
      </View>
      {editing ? (
        <>
          <TextField label="Sửa bình luận" value={editText} onChangeText={setEditText} multiline maxLength={2000} />
          <View style={styles.actions}>
            <Button title="Lưu" onPress={() => saveEdit()} disabled={!editText.trim() || editText.trim() === comment.content} />
            <Button title="Hủy" variant="ghost" onPress={() => setEditing(false)} />
          </View>
        </>
      ) : (
        <AppText muted={!published}>
          {published ? comment.content : comment.status === 'HIDDEN' ? 'Bình luận đã bị ẩn.' : 'Bình luận đã bị xóa.'}
        </AppText>
      )}
      <View style={styles.actions}>
        {!isReply && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={repliesOpen ? 'Ẩn câu trả lời' : 'Trả lời'}
            onPress={() => setRepliesOpen(value => !value)}
          >
            <AppText style={styles.replyLink}>
              {repliesOpen ? 'Ẩn câu trả lời' : 'Trả lời'} · {comment.replyCount}
            </AppText>
          </Pressable>
        )}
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
      {repliesOpen && !isReply && (
        <View style={styles.replyGroup}>
          {published && (
            <>
              <TextField label="Viết phản hồi" value={reply} onChangeText={setReply} multiline maxLength={2000} />
              <Button title="Gửi phản hồi" onPress={submitReply} disabled={!reply.trim()} />
            </>
          )}
          <ModalList
            query={replies}
            renderItem={item => <CommentThread postId={postId} comment={item} />}
            emptyTitle="Chưa có phản hồi"
            emptyDescription="Hãy là người phản hồi đầu tiên."
          />
        </View>
      )}
    </Card>
  );
}
