import React from 'react';
import { StyleSheet } from 'react-native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  BookOpen,
  Compass,
  House,
  UserRound,
  Users,
  type LucideIcon,
} from 'lucide-react-native';
import { ExploreScreen } from '../features/explore/ExploreScreen';
import { HomeScreen } from '../features/home/HomeScreen';
import { CommunityScreen, DocumentsScreen } from '../features/community/CommunityFeature';
import { ProfileScreen } from '../features/profile/ProfileScreen';
import { useQueryClient } from '../shared/query';
import { colors } from '../shared/theme/tokens';
import type { AppTabParamList } from './types';

const Tab = createBottomTabNavigator<AppTabParamList>();
/** Phần icon + chữ của thanh tab, chưa tính khoảng an toàn dưới đáy. */
const BAR_CONTENT_HEIGHT = 62;
const icon =
  (Icon: LucideIcon) =>
  ({
    color,
    size,
    focused,
  }: {
    color: string;
    size: number;
    focused: boolean;
  }) =>
    <Icon color={color} size={size} strokeWidth={focused ? 2.4 : 1.7} />;

// Register domain screens here; keep their business logic in features/<domain>.
const tabs = [
  {
    name: 'Home',
    title: 'Trang chủ',
    component: HomeScreen,
    tabBarIcon: icon(House),
  },
  {
    name: 'Explore',
    title: 'Khám phá',
    component: ExploreScreen,
    tabBarIcon: icon(Compass),
  },
  {
    name: 'Community',
    title: 'Cộng đồng',
    component: CommunityScreen,
    tabBarIcon: icon(Users),
  },
  {
    name: 'Documents',
    title: 'Tài liệu',
    component: DocumentsScreen,
    tabBarIcon: icon(BookOpen),
  },
  {
    name: 'Profile',
    title: 'Cá nhân',
    component: ProfileScreen,
    tabBarIcon: icon(UserRound),
  },
] as const;

export function AppTabs() {
  const queryClient = useQueryClient();
  // Chiều cao tính cả khoảng an toàn dưới đáy (thanh cử chỉ/nút của máy) để chữ dưới icon không bị cắt.
  const insets = useSafeAreaInsets();
  const barInsets = {
    height: BAR_CONTENT_HEIGHT + insets.bottom,
    paddingBottom: Math.max(insets.bottom, 8),
  };
  // Tabs stay mounted, so going back to one would otherwise keep showing what it loaded first.
  // Only data older than staleTime is fetched again.
  const refreshStale = () => {
    queryClient.refetchQueries({ type: 'active', stale: true }, { cancelRefetch: false });
  };
  return (
    <Tab.Navigator
      screenListeners={{ focus: refreshStale }}
      backBehavior="history"
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: [styles.bar, barInsets],
        tabBarLabelStyle: styles.label,
        tabBarItemStyle: styles.item,
        tabBarHideOnKeyboard: true,
        sceneStyle: styles.scene,
      }}
    >
      {tabs.map(({ name, title, component, tabBarIcon }) => (
        <Tab.Screen
          key={name}
          name={name}
          component={component}
          options={{ title, tabBarIcon, tabBarButtonTestID: `tab-${name}` }}
        />
      ))}
    </Tab.Navigator>
  );
}
const styles = StyleSheet.create({
  bar: {
    backgroundColor: colors.surface,
    borderTopColor: colors.border,
    paddingTop: 6,
  },
  label: { fontSize: 11, lineHeight: 14, fontWeight: '600', marginTop: 2 },
  item: { paddingVertical: 2 },
  scene: { backgroundColor: colors.background },
});
