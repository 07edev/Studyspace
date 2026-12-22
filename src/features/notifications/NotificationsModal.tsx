import { useState } from 'react';
import { View } from 'react-native';
import { useSessionManager } from '../../shared/auth/AuthProvider';
import { useApiQuery, usePagedQuery, useQueryClient } from '../../shared/query';
import { AppText, Button, Card, useToast } from '../../shared/ui';
import { useModal } from '../../navigation/ModalCoordinator';
import type { ModalRoute } from '../../navigation/types';
import { ChipRow, ModalList, errorMessage, styles } from '../community/shared';
import { tv3Keys, type NotificationItem } from '../community/types';

/** Where tapping a notification goes; targets owned by other members fall back to staying here. */
const routeFor = (item: NotificationItem): ModalRoute | undefined => {
  if (!item.targetId) return undefined;
  switch (item.targetType) {
    case 'POST':
      return { name: 'post-comments', postId: item.targetId };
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

// U45 — Thông báo: unreadOnly filter, unread badge, mark one / mark all, navigate to the target.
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
  const openTarget = async (item: NotificationItem) => {
    const route = routeFor(item);
    if (!item.readAt) await mark(item, true);
    if (route) open(route);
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
        </View>
      )}
      renderItem={item => (
        <Card style={!item.readAt ? styles.unread : undefined}>
          <AppText variant="heading">{item.title}</AppText>
          <AppText>{item.body}</AppText>
          <AppText variant="caption" muted>{new Date(item.createdAt).toLocaleString('vi-VN')}</AppText>
          <View style={styles.actions}>
            {routeFor(item) && <Button title="Xem" variant="secondary" onPress={() => openTarget(item)} />}
            <Button title={item.readAt ? 'Đánh dấu chưa đọc' : 'Đánh dấu đã đọc'} variant="ghost" onPress={() => mark(item, !item.readAt)} />
          </View>
        </Card>
      )}
      emptyTitle={unreadOnly ? 'Không có thông báo chưa đọc' : 'Chưa có thông báo'}
      emptyDescription="Các cập nhật về bài viết, tài liệu và báo cáo sẽ xuất hiện ở đây."
    />
  );
}
