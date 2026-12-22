import { useState } from 'react';
import { Alert, View } from 'react-native';
import { useSessionManager } from '../../shared/auth/AuthProvider';
import { queryKeys, usePagedQuery, useQueryClient } from '../../shared/query';
import { AppText, Button, Card, useToast } from '../../shared/ui';
import { useModal } from '../../navigation/ModalCoordinator';
import { useInteractions } from './CommunityScreen';
import { AuthorLine, ChipRow, ModalList, errorMessage, styles } from './shared';
import { POST_STATUS_LABEL, tv3Keys, type Post, type PostStatus } from './types';

// U32 — Bài viết của tôi: status filter, resume drafts, edit/delete.
export function MyPostsModal() {
  const [status, setStatus] = useState<PostStatus | ''>('');
  const filters = status ? { status } : {};
  const posts = usePagedQuery<Post>(tv3Keys.myPosts(filters), '/users/me/posts', filters);
  // Posts hidden by an admin only show under their own "Bị ẩn" chip.
  const visiblePosts = status === 'HIDDEN' ? posts : {
    ...posts,
    items: posts.items.filter(post => post.status !== 'HIDDEN'),
  };
  return (
    <View style={styles.fullPage}>
      <ModalList
        query={visiblePosts}
        header={(
          <ChipRow<PostStatus>
            label="Trạng thái"
            value={status}
            options={[
              { value: '', label: 'Tất cả' },
              { value: 'PUBLISHED', label: 'Đã đăng' },
              { value: 'DRAFT', label: 'Bản nháp' },
              { value: 'HIDDEN', label: 'Bị ẩn' },
            ]}
            onChange={setStatus}
          />
        )}
        renderItem={post => <MyPostRow post={post} />}
        emptyTitle={status === 'DRAFT' ? 'Không có bản nháp' : status === 'HIDDEN' ? 'Không có bài viết bị ẩn' : 'Bạn chưa có bài viết'}
        emptyDescription={status === 'HIDDEN'
          ? 'Bài viết bị quản trị viên ẩn do vi phạm quy định sẽ hiển thị ở đây.'
          : 'Bài viết và bản nháp của bạn sẽ hiển thị ở đây.'}
      />
    </View>
  );
}

function MyPostRow({ post }: { post: Post }) {
  const { open } = useModal();
  const interact = useInteractions(post);
  return (
    <Card>
      <AuthorLine author={post.author} date={post.updatedAt ?? post.createdAt} extra={POST_STATUS_LABEL[post.status]} />
      <AppText variant="heading">{post.title || '(Chưa có tiêu đề)'}</AppText>
      {!!post.content && <AppText numberOfLines={3}>{post.content}</AppText>}
      {post.status === 'PUBLISHED' && <AppText variant="caption" muted>{post.likesCount} thích · {post.commentsCount} bình luận</AppText>}
      {post.status === 'HIDDEN' ? (
        // The server refuses to edit or delete a hidden post (409), so no buttons here.
        <AppText style={styles.notice}>
          Bài viết đã bị quản trị viên ẩn do vi phạm quy định cộng đồng. Xem mục Thông báo để biết lý do.
        </AppText>
      ) : (
        <View style={styles.actions}>
          {post.status === 'PUBLISHED' && <Button title="Xem" variant="secondary" onPress={() => open({ name: 'post-comments', postId: post.id })} />}
          <Button
            title={post.status === 'DRAFT' ? 'Viết tiếp' : 'Chỉnh sửa'}
            variant="secondary"
            onPress={() => open({ name: 'post-editor', postId: post.id })}
          />
          <Button title="Xóa" variant="ghost" loading={interact.busy === 'delete'} onPress={() => interact.remove()} />
        </View>
      )}
    </Card>
  );
}

// U33 — Bài viết đã lưu.
export function SavedPostsModal() {
  const { open } = useModal();
  const manager = useSessionManager();
  const queryClient = useQueryClient();
  const toast = useToast();
  const posts = usePagedQuery<Post>(tv3Keys.savedPosts, '/users/me/saved-posts');
  const unsave = async (post: Post) => {
    try {
      await manager.request(`/posts/${post.id}/saves/me`, { method: 'DELETE' });
      await queryClient.invalidateQueries({ queryKey: queryKeys.posts.all });
      Alert.alert('Đã hủy lưu bài viết');
    } catch (error) {
      toast(errorMessage(error));
    }
  };
  return (
    <View style={styles.fullPage}>
      <ModalList
        query={posts}
        renderItem={post => (
          <Card>
            <AuthorLine author={post.author} date={post.createdAt} extra={post.category} />
            <AppText variant="heading">{post.title}</AppText>
            <AppText numberOfLines={3}>{post.content}</AppText>
            <View style={styles.actions}>
              <Button title="Xem" variant="secondary" onPress={() => open({ name: 'post-comments', postId: post.id })} />
              <Button title="Bỏ lưu" variant="ghost" onPress={() => unsave(post)} />
            </View>
          </Card>
        )}
        emptyTitle="Chưa có bài viết đã lưu"
        emptyDescription="Nhấn “Lưu bài” trên bảng tin để đọc lại sau."
      />
    </View>
  );
}
