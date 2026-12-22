import { useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Bell, Heart, ImagePlus, MessageCircle, MoreHorizontal } from 'lucide-react-native';
import { useAuthGate } from '../../shared/auth/AuthGate';
import { useSession, useSessionManager } from '../../shared/auth/AuthProvider';
import { queryKeys, useApiQuery, usePagedQuery, useQueryClient } from '../../shared/query';
import { AppText, Button, Card, PagedList, TextField, useConfirm, useToast } from '../../shared/ui';
import { colors } from '../../shared/theme/tokens';
import { useModal } from '../../navigation/ModalCoordinator';
import {
  ActionSheet,
  AuthorLine,
  ChipRow,
  FilterModal,
  SearchFilterBar,
  SubjectChips,
  errorMessage,
  styles,
  useStickyPaged,
} from './shared';
import { PostMediaGallery } from './PostMedia';
import { tv3Keys, type Post } from './types';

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
  const authenticated = session.status === 'authenticated';
  const posts = useStickyPaged(usePagedQuery<Post>(
    tv3Keys.feed(filters, authenticated),
    '/posts',
    filters,
    { authenticated },
  ));
  const unread = useApiQuery<{ count: number }>(tv3Keys.unreadCount, '/notifications/unread-count', {
    enabled: session.status === 'authenticated',
  });
  const activeFilters = Object.keys(filters).filter(key => key !== 'q').length;

  const header = (
    <View style={styles.header}>
      <View style={styles.rowBetween}>
        <View style={styles.heading}>
          <AppText variant="caption" style={styles.kicker}>STUDYSPACE / CỘNG ĐỒNG</AppText>
          <AppText variant="title">Góc chia sẻ học tập</AppText>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Thông báo"
          style={styles.iconButton}
          onPress={() => requireAuth({
            reason: 'Đăng nhập để xem thông báo của bạn.',
            action: () => open({ name: 'feature', feature: 'notifications' }),
          })}
        >
          <Bell size={21} color={colors.ink} />
          {!!unread.data?.count && <View style={styles.unreadDot} />}
        </Pressable>
      </View>
      <SearchFilterBar
        value={q}
        onChange={setQ}
        onFilter={() => setFiltersOpen(true)}
        placeholder="Tìm bài viết, nội dung, thẻ…"
        filterActive={activeFilters > 0}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Tạo bài viết"
        style={styles.composer}
        onPress={() => requireAuth({
          reason: 'Đăng nhập để chia sẻ bài viết với cộng đồng.',
          action: () => open({ name: 'post-editor' }),
        })}
      >
        <AppText muted>Bạn đang nghĩ gì?</AppText>
        <ImagePlus size={22} color={colors.primary} />
      </Pressable>
      <FilterModal visible={filtersOpen} title="Bộ lọc bài viết" onClose={() => setFiltersOpen(false)}>
          <TextField label="Chủ đề" value={category} onChangeText={setCategory} maxLength={80} />
          <SubjectChips value={subjectId} onChange={setSubjectId} />
          <ChipRow<Sort>
            label="Sắp xếp"
            value={sort}
            options={[{ value: '', label: 'Mới nhất' }, { value: 'POPULAR', label: 'Nhiều lượt thích' }]}
            onChange={setSort}
          />
          {activeFilters > 0 && (
            <Button title="Xóa bộ lọc" variant="ghost" onPress={() => { setCategory(''); setSubjectId(''); setSort(''); }} />
          )}
      </FilterModal>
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
      <AuthorLine author={post.author} date={post.createdAt} extra={post.category} />
      <View style={styles.rowBetween}>
        {!!post.title && <AppText variant="heading" style={styles.grow}>{post.title}</AppText>}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Tùy chọn bài viết"
          onPress={() => setOptionsOpen(true)}
        >
          <MoreHorizontal size={22} color={colors.muted} />
        </Pressable>
      </View>
      <AppText numberOfLines={6}>{post.content}</AppText>
      <PostMediaGallery imageFileIds={post.imageFileIds} videoFileIds={post.videoFileIds} />
      <View style={styles.rowBetween}>
        <View style={styles.actions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={post.isLiked ? 'Bỏ thích' : 'Thích'}
            style={styles.metricButton}
            disabled={interact.busy === 'likes'}
            onPress={() => interact.toggle('likes')}
          >
            <Heart
              size={21}
              color={post.isLiked ? colors.error : colors.ink}
              fill={post.isLiked ? colors.error : 'none'}
              strokeWidth={post.isLiked ? 0 : 2}
            />
            <AppText variant="caption">{post.likesCount}</AppText>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Bình luận"
            style={styles.metricButton}
            onPress={() => open({ name: 'post-comments', postId: post.id })}
          >
            <MessageCircle size={21} color={colors.ink} />
            <AppText variant="caption">{post.commentsCount}</AppText>
          </Pressable>
        </View>
      </View>
      <PostOptionsSheet
        visible={optionsOpen}
        post={post}
        mine={mine}
        onClose={() => setOptionsOpen(false)}
        onEdit={() => open({ name: 'post-editor', postId: post.id })}
        onDelete={() => interact.remove()}
        onReport={() => requireAuth({
          reason: 'Đăng nhập để gửi báo cáo nội dung.',
          action: () => open({ name: 'report-content', targetType: 'POST', targetId: post.id }),
        })}
      />
    </Card>
  );
}

export function PostOptionsSheet({
  visible,
  post,
  mine,
  onClose,
  onEdit,
  onDelete,
  onReport,
}: {
  visible: boolean;
  post: Post;
  mine: boolean;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onReport: () => void;
}) {
  const interact = useInteractions(post);
  const items = [
    ...(mine ? [{ label: 'Chỉnh sửa', onPress: onEdit }] : []),
    {
      label: post.isSaved ? 'Đã lưu' : 'Lưu bài viết',
      onPress: () => interact.toggle('saves'),
    },
    ...(mine
      ? [{ label: 'Xóa bài viết', onPress: onDelete, destructive: true }]
      : [{ label: 'Báo cáo', onPress: onReport }]),
  ];
  return (
    <ActionSheet visible={visible} title="Tùy chọn bài viết" items={items} onClose={onClose} />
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
        if (kind === 'saves') {
          Alert.alert(on ? 'Đã hủy lưu bài viết' : 'Đã lưu bài viết');
        }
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
  return <PostMediaGallery imageFileIds={[fileId]} videoFileIds={[]} />;
}
