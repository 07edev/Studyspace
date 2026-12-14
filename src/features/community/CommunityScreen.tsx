import { useState } from 'react';
import { Image, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuthGate } from '../../shared/auth/AuthGate';
import { useSession, useSessionManager } from '../../shared/auth/AuthProvider';
import { queryKeys, useApiQuery, usePagedQuery, useQueryClient } from '../../shared/query';
import { AppText, Button, Card, PagedList, TextField, useConfirm, useToast } from '../../shared/ui';
import { useModal } from '../../navigation/ModalCoordinator';
import { AuthorLine, ChipRow, SubjectChips, errorMessage, styles, useStickyPaged } from './shared';
import { tv3Keys, type FileAccess, type Post } from './types';

type Sort = 'NEWEST' | 'POPULAR';

// USR-18 — Cộng đồng: public feed, cached; every mutation goes through the auth gate (U19).
export function CommunityScreen() {
  const { open } = useModal();
  const { requireAuth } = useAuthGate();
  const session = useSession();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [sort, setSort] = useState<Sort | ''>('');
  const filters = {
    ...(q.trim() ? { q: q.trim() } : {}),
    ...(category.trim() ? { category: category.trim() } : {}),
    ...(subjectId ? { subjectId } : {}),
    ...(sort ? { sort } : {}),
  };
  const posts = useStickyPaged(usePagedQuery<Post>(tv3Keys.feed(filters), '/posts', filters, { authenticated: false }));
  const unread = useApiQuery<{ count: number }>(tv3Keys.unreadCount, '/notifications/unread-count', {
    enabled: session.status === 'authenticated',
  });
  const activeFilters = Object.keys(filters).length;

  const header = (
    <View style={styles.header}>
      <View style={styles.heading}>
        <AppText variant="caption" style={styles.kicker}>STUDYSPACE / CỘNG ĐỒNG</AppText>
        <AppText variant="title">Góc chia sẻ học tập</AppText>
        <AppText muted>Chia sẻ điều hữu ích và cùng nhau học tốt hơn.</AppText>
      </View>
      <View style={styles.actions}>
        <Button
          title="Viết bài"
          onPress={() => requireAuth({
            reason: 'Đăng nhập để chia sẻ bài viết với cộng đồng.',
            action: () => open({ name: 'post-editor' }),
          })}
        />
        <Button
          variant="secondary"
          title="Bài của tôi"
          onPress={() => requireAuth({
            reason: 'Đăng nhập để xem bài viết và bản nháp của bạn.',
            action: () => open({ name: 'feature', feature: 'my-posts' }),
          })}
        />
        <Button
          variant="secondary"
          title={unread.data?.count ? `Thông báo · ${unread.data.count}` : 'Thông báo'}
          onPress={() => requireAuth({
            reason: 'Đăng nhập để xem thông báo của bạn.',
            action: () => open({ name: 'feature', feature: 'notifications' }),
          })}
        />
        <Button
          variant="ghost"
          title="Báo cáo của tôi"
          onPress={() => requireAuth({
            reason: 'Đăng nhập để theo dõi các báo cáo bạn đã gửi.',
            action: () => open({ name: 'feature', feature: 'my-reports' }),
          })}
        />
      </View>
      <Button
        variant="ghost"
        title={filtersOpen ? 'Ẩn bộ lọc' : `Lọc bài viết${activeFilters ? ` (${activeFilters})` : ''}`}
        onPress={() => setFiltersOpen(value => !value)}
      />
      {filtersOpen && (
        // U28 — Lọc bài viết: category, subjectId, sort (+ q); the feed refetches on change.
        <View style={styles.panel}>
          <TextField label="Tìm kiếm" value={q} onChangeText={setQ} maxLength={100} placeholder="Tiêu đề, nội dung, thẻ" />
          <TextField label="Chủ đề" value={category} onChangeText={setCategory} maxLength={80} />
          <SubjectChips value={subjectId} onChange={setSubjectId} />
          <ChipRow<Sort>
            label="Sắp xếp"
            value={sort}
            options={[{ value: '', label: 'Mới nhất' }, { value: 'POPULAR', label: 'Nhiều lượt thích' }]}
            onChange={setSort}
          />
          {activeFilters > 0 && (
            <Button
              title="Xóa bộ lọc"
              variant="ghost"
              onPress={() => { setQ(''); setCategory(''); setSubjectId(''); setSort(''); }}
            />
          )}
        </View>
      )}
      {posts.failed && (
        <View style={styles.actions}>
          <AppText style={styles.notice}>{posts.error?.message ?? 'Chưa tải được bài viết.'}</AppText>
          <Button title="Thử lại" variant="secondary" onPress={posts.retry} />
        </View>
      )}
    </View>
  );

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <PagedList
        query={posts}
        header={header}
        keyExtractor={post => post.id}
        renderItem={post => <PostCard post={post} />}
        emptyTitle={activeFilters ? 'Không có bài viết phù hợp' : 'Chưa có bài viết'}
        emptyDescription={activeFilters ? 'Thử bỏ bớt bộ lọc.' : 'Hãy là người đầu tiên chia sẻ điều hữu ích.'}
      />
    </SafeAreaView>
  );
}

export function PostCard({ post }: { post: Post }) {
  const { open } = useModal();
  const { requireAuth } = useAuthGate();
  const session = useSession();
  const [optionsOpen, setOptionsOpen] = useState(false);
  const interact = useInteractions(post);
  const mine = session.status === 'authenticated' && session.user?.id === post.author?.id;

  return (
    <Card>
      <View style={styles.rowBetween}>
        <AuthorLine author={post.author} date={post.createdAt} extra={post.category} />
        <Button title={optionsOpen ? 'Đóng' : '•••'} variant="ghost" onPress={() => setOptionsOpen(value => !value)} />
      </View>
      {!!post.title && <AppText variant="heading">{post.title}</AppText>}
      <AppText numberOfLines={6}>{post.content}</AppText>
      {post.imageFileIds?.[0] ? <PostImage fileId={post.imageFileIds[0]} /> : null}
      <View style={styles.actions}>
        <Button
          title={`${post.isLiked ? 'Đã thích' : 'Thích'} · ${post.likesCount}`}
          variant="secondary"
          loading={interact.busy === 'likes'}
          onPress={() => interact.toggle('likes')}
        />
        <Button
          title={`Bình luận · ${post.commentsCount}`}
          variant="secondary"
          onPress={() => open({ name: 'post-comments', postId: post.id })}
        />
      </View>
      {optionsOpen && (
        // U29 — Tùy chọn bài viết: save / report for everyone; edit / delete (U36) for the author.
        <View style={styles.actions}>
          <Button title={post.isSaved ? 'Bỏ lưu' : 'Lưu bài'} variant="ghost" loading={interact.busy === 'saves'} onPress={() => interact.toggle('saves')} />
          {mine ? (
            <>
              <Button title="Chỉnh sửa" variant="ghost" onPress={() => open({ name: 'post-editor', postId: post.id })} />
              <Button title="Xóa" variant="ghost" onPress={() => interact.remove()} />
            </>
          ) : (
            <Button
              title="Báo cáo"
              variant="ghost"
              onPress={() => requireAuth({
                reason: 'Đăng nhập để gửi báo cáo nội dung.',
                action: () => open({ name: 'report-content', targetType: 'POST', targetId: post.id }),
              })}
            />
          )}
        </View>
      )}
    </Card>
  );
}

/** Like / save / delete for one post, with auth gate and cache invalidation. */
export function useInteractions(post: Post) {
  const { requireAuth } = useAuthGate();
  const manager = useSessionManager();
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const toast = useToast();
  const [busy, setBusy] = useState<'likes' | 'saves' | 'delete'>();

  const toggle = (kind: 'likes' | 'saves') => requireAuth({
    reason: 'Đăng nhập để tương tác với bài viết.',
    action: async () => {
      setBusy(kind);
      const on = kind === 'likes' ? post.isLiked : post.isSaved;
      try {
        await manager.request(`/posts/${post.id}/${kind}/me`, { method: on ? 'DELETE' : 'PUT' });
        await queryClient.invalidateQueries({ queryKey: queryKeys.posts.all });
        if (kind === 'saves') toast(on ? 'Đã bỏ lưu bài viết.' : 'Đã lưu bài viết.');
      } catch (error) {
        toast(errorMessage(error));
      } finally {
        setBusy(undefined);
      }
    },
  });

  // U36 — confirm before deleting.
  const remove = async (onDone?: () => void) => {
    if (!await confirm({
      title: 'Xóa bài viết?',
      message: 'Bài viết và lượt tương tác sẽ không còn hiển thị. Không thể hoàn tác.',
      confirmLabel: 'Xóa',
      destructive: true,
    })) return;
    setBusy('delete');
    try {
      await manager.request(`/posts/${post.id}`, { method: 'DELETE' });
      await queryClient.invalidateQueries({ queryKey: queryKeys.posts.all });
      toast('Đã xóa bài viết.');
      onDone?.();
    } catch (error) {
      toast(errorMessage(error));
    } finally {
      setBusy(undefined);
    }
  };

  return { toggle, remove, busy };
}

export function PostImage({ fileId }: { fileId: string }) {
  // Access URLs are short-lived; refresh them well before they expire.
  const image = useApiQuery<FileAccess>(tv3Keys.fileAccess(fileId), `/files/${fileId}/access`, {
    authenticated: false,
    staleTime: 60_000,
  });
  if (!image.data?.url) return null;
  return (
    <Image source={{ uri: image.data.url }} style={styles.postImage} accessibilityLabel="Ảnh đính kèm bài viết" />
  );
}
