import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  Bookmark,
  Bell,
  FileText,
  Heart,
  Info,
  LogOut,
  Send,
  Settings,
  Flag,
  type LucideIcon,
} from 'lucide-react-native';
import { useModal } from '../../navigation/ModalCoordinator';
import type { FeatureId } from '../../navigation/types';
import { useAuthGate } from '../../shared/auth/AuthGate';
import { useSession, useSessionManager } from '../../shared/auth/AuthProvider';
import {
  AppText,
  Avatar,
  Button,
  Card,
  MenuGroup,
  MenuRow,
  Screen,
} from '../../shared/ui';
import { features } from '../pending/features';
import { resolveApiUrl } from '../../shared/config';

const links: { feature: FeatureId; Icon: LucideIcon }[] = [
  { feature: 'favorites', Icon: Heart },
  { feature: 'suggestions', Icon: Send },
  { feature: 'my-posts', Icon: FileText },
  { feature: 'saved-posts', Icon: Bookmark },
  { feature: 'my-documents', Icon: FileText },
];

export function ProfileScreen() {
  const { open } = useModal();
  const session = useSession();
  const manager = useSessionManager();
  const { requireAuth } = useAuthGate();
  const user = session.status === 'authenticated' ? session.user : undefined;
  const signedIn = !!user;
  // Show what the server has, not just what the login response carried. Failing quietly is
  // fine: the cached profile stays on screen.
  useEffect(() => {
    if (signedIn) {
      manager.refreshUser().catch(() => undefined);
    }
  }, [signedIn, manager]);
  return (
    <Screen
      contentStyle={styles.screen}
      onRefresh={
        signedIn
          ? () => manager.refreshUser().catch(() => undefined)
          : undefined
      }
    >
      <View style={styles.header}>
        <AppText variant="title">Cá nhân</AppText>
      </View>
      <Card style={styles.profile}>
        <View style={styles.identity}>
          <Avatar
            uri={
              user?.profile.avatarUrl
                ? resolveApiUrl(user.profile.avatarUrl)
                : undefined
            }
            name={user?.profile.displayName}
            size={64}
          />
          <View style={styles.identityText}>
            {user ? (
              <>
                <AppText variant="heading">
                  {user.profile.displayName ?? 'Bạn'}
                </AppText>
                <AppText muted style={styles.email}>
                  {user.email}
                </AppText>
                {user.profile.bio ? (
                  <AppText>{user.profile.bio}</AppText>
                ) : null}
              </>
            ) : (
              <>
                <AppText variant="heading">Chào bạn mới!</AppText>
                <AppText muted>
                  Đăng nhập để lưu góc học yêu thích và quản lý những đóng góp
                  của bạn.
                </AppText>
              </>
            )}
          </View>
        </View>
        <Button
          variant={user ? 'secondary' : 'primary'}
          title={user ? 'Chỉnh sửa hồ sơ' : 'Đăng nhập / Đăng ký'}
          onPress={() =>
            open(
              user ? { name: 'profile-edit' } : { name: 'auth', mode: 'login' },
            )
          }
        />
      </Card>
      <AppText variant="label" muted>
        GÓC HỌC CỦA TÔI
      </AppText>
      <MenuGroup>
        {links.map(({ feature, Icon }) => (
          <MenuRow
            key={feature}
            label={features[feature].title}
            Icon={Icon}
            onPress={() =>
              // Signed in: opens now. Guest: asks to sign in, then opens this same screen.
              // The owning team (TV2/TV3) replaces the pending screen with the real one.
              requireAuth({
                reason: `Đăng nhập để xem ${features[
                  feature
                ].title.toLocaleLowerCase('vi')}.`,
                action: () => open({ name: 'feature', feature }),
              })
            }
          />
        ))}
      </MenuGroup>
      <MenuGroup>
        <MenuRow
          label="Thông báo"
          Icon={Bell}
          onPress={() =>
            requireAuth({
              reason: 'Đăng nhập để xem thông báo dành cho bạn.',
              action: () => open({ name: 'feature', feature: 'notifications' }),
            })
          }
        />
        <MenuRow
          label="Báo cáo của tôi"
          Icon={Flag}
          onPress={() =>
            requireAuth({
              reason: 'Đăng nhập để xem báo cáo của bạn.',
              action: () => open({ name: 'feature', feature: 'my-reports' }),
            })
          }
        />
        <MenuRow
          label="Cài đặt"
          Icon={Settings}
          onPress={() => open({ name: 'settings' })}
        />
        <MenuRow
          label="Về StudySpace"
          Icon={Info}
          onPress={() => open({ name: 'about' })}
        />
      </MenuGroup>
      {signedIn && (
        <MenuGroup>
          <MenuRow
            label="Đăng xuất"
            Icon={LogOut}
            onPress={() => open({ name: 'logout-confirm' })}
          />
        </MenuGroup>
      )}
    </Screen>
  );
}
const styles = StyleSheet.create({
  screen: { gap: 16, padding: 20 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  profile: { gap: 16 },
  identity: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  identityText: { flex: 1, gap: 4 },
  email: { flexShrink: 1 },
});
