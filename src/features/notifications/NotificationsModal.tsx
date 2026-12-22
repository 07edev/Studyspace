import { useMemo, useRef, useState, type ReactNode } from 'react';
import { Animated, PanResponder, Pressable, StyleSheet, View } from 'react-native';
import { useSessionManager } from '../../shared/auth/AuthProvider';
import { useApiQuery, usePagedQuery, useQueryClient } from '../../shared/query';
import { AppText, Button, useToast } from '../../shared/ui';
import { colors, radii } from '../../shared/theme/tokens';
import { useModal } from '../../navigation/ModalCoordinator';
import type { ModalRoute } from '../../navigation/types';
import { ChipRow, ModalList, errorMessage, formatDateTime, styles } from '../community/shared';
import { tv3Keys, type NotificationItem } from '../community/types';

/** Where tapping a notification goes; targets owned by other members fall back to staying here. */
export const routeFor = (item: NotificationItem): ModalRoute | undefined => {
  if (!item.targetId) return undefined;
  switch (item.targetType) {
    case 'POST':
      return { name: 'post-comments', postId: item.targetId };
    case 'COMMENT':
      // Opens the post on that comment, which is outlined for a moment.
      return item.postId
        ? { name: 'post-comments', postId: item.postId, focusCommentId: item.targetId, focusParentId: item.parentId }
        : undefined;
    case 'DOCUMENT':
      return { name: 'document-detail', documentId: item.targetId };
    case 'REPORT':
      return { name: 'feature', feature: 'my-reports' };
    case 'SUGGESTION':
      return { name: 'feature', feature: 'suggestions' };
    default:
      return undefined;
  }
};

// U45 — Thông báo: unreadOnly filter, unread badge, mark one / mark all, tap to open the target,
// swipe left to delete.
export function NotificationsModal() {
  const { open } = useModal();
  const queryClient = useQueryClient();
  const manager = useSessionManager();
  const toast = useToast();
  const [unreadOnly, setUnreadOnly] = useState<'true' | ''>('');
  const filters = unreadOnly ? { unreadOnly: true } : {};
  const notifications = usePagedQuery<NotificationItem>(tv3Keys.notifications(filters), '/notifications', filters);
  const unread = useApiQuery<{ count: number }>(tv3Keys.unreadCount, '/notifications/unread-count');
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['notifications'] });

  const markAll = async () => {
    try {
      await manager.request('/notifications/read-all', { method: 'POST' });
      await refresh();
    } catch (error) {
      toast(errorMessage(error));
    }
  };
  const mark = async (item: NotificationItem, read: boolean) => {
    try {
      await manager.request(`/notifications/${item.id}`, { method: 'PATCH', body: { read } });
      await refresh();
    } catch (error) {
      toast(errorMessage(error));
    }
  };
  const openTarget = (item: NotificationItem) => {
    const route = routeFor(item);
    if (!item.readAt) mark(item, true);
    if (route) open(route);
  };
  const remove = async (item: NotificationItem) => {
    try {
      await manager.request(`/notifications/${item.id}`, { method: 'DELETE' });
      toast('Đã xóa thông báo.');
      await refresh();
      return true;
    } catch (error) {
      toast(errorMessage(error));
      return false;
    }
  };

  return (
    <ModalList
      query={notifications}
      header={(
        <View style={styles.stack}>
          <View style={styles.rowBetween}>
            <AppText variant="label">{unread.data ? `${unread.data.count} chưa đọc` : ' '}</AppText>
            <Button title="Đánh dấu tất cả đã đọc" variant="secondary" disabled={!unread.data?.count} onPress={() => markAll()} />
          </View>
          <ChipRow<'true'>
            label="Hiển thị"
            value={unreadOnly}
            options={[{ value: '', label: 'Tất cả' }, { value: 'true', label: 'Chưa đọc' }]}
            onChange={setUnreadOnly}
          />
          {notifications.items.length > 0 && (
            <AppText variant="caption" muted>Chạm để xem · vuốt sang trái để xóa</AppText>
          )}
        </View>
      )}
      renderItem={item => (
        <SwipeToDelete onDelete={() => remove(item)}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={item.title}
            accessibilityActions={[{ name: 'delete', label: 'Xóa thông báo' }]}
            onAccessibilityAction={event => {
              if (event.nativeEvent.actionName === 'delete') remove(item);
            }}
            testID={`notification-${item.id}`}
            onPress={() => openTarget(item)}
            style={({ pressed }) => [local.card, !item.readAt && local.unread, pressed && local.pressed]}
          >
            <View style={local.titleRow}>
              {!item.readAt && <View style={local.dot} />}
              <AppText variant="label" style={local.title} numberOfLines={2}>{item.title}</AppText>
            </View>
            {!!item.body && <AppText variant="body" style={local.body} numberOfLines={3}>{item.body}</AppText>}
            <View style={local.footer}>
              <AppText variant="caption" muted numberOfLines={1} style={local.time}>{formatDateTime(item.createdAt)}</AppText>
              <Pressable accessibilityRole="button" hitSlop={8} onPress={() => mark(item, !item.readAt)}>
                <AppText variant="caption" style={local.markLink} numberOfLines={1}>
                  {item.readAt ? 'Đánh dấu chưa đọc' : 'Đánh dấu đã đọc'}
                </AppText>
              </Pressable>
            </View>
          </Pressable>
        </SwipeToDelete>
      )}
      emptyTitle={unreadOnly ? 'Không có thông báo chưa đọc' : 'Chưa có thông báo'}
      emptyDescription="Các cập nhật về bài viết, tài liệu và báo cáo sẽ xuất hiện ở đây."
    />
  );
}

const GAP = 8;
const DELETE_AT = 0.75;

/**
 * Swipe left to delete: the card follows the finger and a separate red "Xóa" block grows from the
 * right edge. Letting go past 75 % of the card's width deletes it (the card slides away and the
 * list closes up); otherwise it springs back.
 */
export function SwipeToDelete({ onDelete, children }: { onDelete: () => Promise<boolean>; children: ReactNode }) {
  const translate = useRef(new Animated.Value(0)).current;
  const collapse = useRef(new Animated.Value(1)).current;
  const size = useRef({ width: 0, height: 0 });
  const [height, setHeight] = useState<number>();
  const [gone, setGone] = useState(false);
  // Read through a ref so a re-render during the gesture never swaps the handlers mid-swipe.
  const deleteRef = useRef(onDelete);
  deleteRef.current = onDelete;

  const responder = useMemo(() => {
    const springBack = () => Animated.spring(translate, { toValue: 0, useNativeDriver: false, bounciness: 6 }).start();
    return PanResponder.create({
      // Take the gesture only when it is clearly sideways and leftwards, so taps and scrolling still work.
      onMoveShouldSetPanResponderCapture: (_event, gesture) =>
        gesture.dx < -8 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.5,
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_event, gesture) => translate.setValue(Math.min(0, gesture.dx)),
      onPanResponderRelease: (_event, gesture) => {
        const width = size.current.width;
        if (width > 0 && -gesture.dx >= width * DELETE_AT) {
          setHeight(size.current.height);
          Animated.timing(translate, { toValue: -width - GAP, duration: 160, useNativeDriver: false }).start(async () => {
            Animated.timing(collapse, { toValue: 0, duration: 200, useNativeDriver: false }).start();
            const ok = await deleteRef.current();
            if (ok) {
              setGone(true);
            } else {
              collapse.setValue(1);
              setHeight(undefined);
              springBack();
            }
          });
        } else {
          springBack();
        }
      },
      onPanResponderTerminate: springBack,
    });
  }, [translate, collapse]);

  if (gone) return null;
  // The red block fills the space the card has left, minus a small gap between them.
  const blockWidth = translate.interpolate({
    inputRange: [-10000, -GAP, 0],
    outputRange: [10000 - GAP, 0, 0],
    extrapolate: 'clamp',
  });
  const animatedHeight = height === undefined
    ? undefined
    : collapse.interpolate({ inputRange: [0, 1], outputRange: [0, height] });

  return (
    <Animated.View
      style={[local.swipe, animatedHeight !== undefined && { height: animatedHeight, opacity: collapse }]}
      onLayout={event => {
        if (height === undefined) size.current = event.nativeEvent.layout;
      }}
      {...responder.panHandlers}
    >
      <Animated.View pointerEvents="none" style={[local.deleteBlock, { width: blockWidth }]}>
        <AppText style={local.deleteText} numberOfLines={1}>Xóa</AppText>
      </Animated.View>
      <Animated.View style={{ transform: [{ translateX: translate }] }}>
        {children}
      </Animated.View>
    </Animated.View>
  );
}

const local = StyleSheet.create({
  swipe: { overflow: 'hidden' },
  card: {
    paddingVertical: 12,
    paddingHorizontal: 14,
    gap: 4,
    borderRadius: radii.sm + 4,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  unread: { borderColor: colors.primary },
  pressed: { opacity: 0.8 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.primary },
  title: { flex: 1 },
  body: { color: colors.ink },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingTop: 2 },
  time: { flexShrink: 1 },
  markLink: { color: colors.primary, fontWeight: '700' },
  deleteBlock: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: 0,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderRadius: radii.sm + 4,
    backgroundColor: colors.error,
  },
  deleteText: { color: colors.surface, fontWeight: '700', fontSize: 16, minWidth: 40, textAlign: 'center' },
});
