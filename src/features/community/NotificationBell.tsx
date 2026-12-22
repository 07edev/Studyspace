import { Pressable, View } from 'react-native';
import { Bell } from 'lucide-react-native';
import { useAuthGate } from '../../shared/auth/AuthGate';
import { useSession } from '../../shared/auth/AuthProvider';
import { useApiQuery } from '../../shared/query';
import { colors } from '../../shared/theme/tokens';
import { useModal } from '../../navigation/ModalCoordinator';
import { styles } from './shared';
import { tv3Keys } from './types';

/** U44 entry: bell with a red dot while there are unread notifications (Cộng đồng, Tài liệu). */
export function NotificationBell() {
  const session = useSession();
  const { requireAuth } = useAuthGate();
  const { open } = useModal();
  const unread = useApiQuery<{ count: number }>(tv3Keys.unreadCount, '/notifications/unread-count', {
    enabled: session.status === 'authenticated',
  });
  return (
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
  );
}
