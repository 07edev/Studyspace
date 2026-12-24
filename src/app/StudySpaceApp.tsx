import React, { useEffect, useRef, useState } from 'react';
import { StatusBar } from 'react-native';
import { DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ExploreProvider } from '../features/places/ExploreContext';
import { WelcomeScreen } from '../features/welcome/WelcomeScreen';
import { AppTabs } from '../navigation/AppTabs';
import { ModalCoordinator, useModal } from '../navigation/ModalCoordinator';
import { ModalHost } from '../navigation/ModalHost';
import { AuthGateProvider } from '../shared/auth/AuthGate';
import { AuthProvider, useSession } from '../shared/auth/AuthProvider';
import type { SessionManager } from '../shared/auth/sessionManager';
import { QueryProvider } from '../shared/query';
import { openRealtimeSocket, RealtimeSync } from '../shared/realtime/RealtimeSync';
import type { RealtimeSocket } from '../shared/realtime/realtimeClient';
import { SantaFlyby, SeasonProvider, Snowfall } from '../shared/theme/noel';
import { BlossomFall, TetFlyby } from '../shared/theme/tet';
import { colors } from '../shared/theme/tokens';
import { ConfirmProvider, LoadingState, Screen, ToastProvider } from '../shared/ui';

const theme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    primary: colors.primary,
    background: colors.background,
    card: colors.surface,
    text: colors.ink,
    border: colors.border,
    notification: colors.primary,
  },
};

// `session` and `createSocket` are only injected by tests; the app builds the real ones. An injected
// session without a socket runs without realtime.
export default function StudySpaceApp({
  session,
  createSocket = session ? undefined : openRealtimeSocket,
}: {
  session?: SessionManager;
  createSocket?: () => RealtimeSocket;
}) {
  return (
    <SafeAreaProvider>
      <SeasonProvider>
        <StatusBar barStyle="dark-content" />
        <ToastProvider>
          <AuthProvider manager={session}>
            <QueryProvider>
              {createSocket && <RealtimeSync createSocket={createSocket} />}
              <ExploreProvider>
                <ConfirmProvider>
                  <ModalCoordinator>
                    <AuthGateProvider>
                      <Shell />
                      {/* Trong ModalCoordinator để mở thông điệp sự kiện bằng modal và chờ modal khác đóng. */}
                      <SantaFlyby />
                      <TetFlyby />
                    </AuthGateProvider>
                  </ModalCoordinator>
                </ConfirmProvider>
              </ExploreProvider>
            </QueryProvider>
          </AuthProvider>
        </ToastProvider>
        {/* Lớp hiệu ứng rơi trên cùng, không nhận chạm; tự ẩn ngoài mùa sự kiện. */}
        <Snowfall />
        <BlossomFall />
      </SeasonProvider>
    </SafeAreaProvider>
  );
}

function Shell() {
  const auth = useSession();
  const { open } = useModal();
  // Local "I pressed Explore" choice for guests. A real login is auth.status.
  const [entered, setEntered] = useState(false);

  // Explain once when a session ended on its own (expired, or the account was suspended).
  const explained = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (auth.endedReason && explained.current !== auth.endedReason) {
      explained.current = auth.endedReason;
      open({ name: 'session-ended', reason: auth.endedReason });
    } else if (!auth.endedReason) {
      explained.current = undefined;
    }
  }, [auth.endedReason, open]);

  // A deliberate sign-out (any path) goes back to Welcome. A session that ended on its own
  // (expired/suspended) keeps the user in the app as a guest, with the explanation above.
  const previous = useRef(auth.status);
  useEffect(() => {
    if (previous.current === 'authenticated' && auth.status === 'guest' && !auth.endedReason) {
      setEntered(false);
    }
    previous.current = auth.status;
  }, [auth.status, auth.endedReason]);

  if (auth.status === 'restoring') {
    return (
      <Screen>
        <LoadingState label="Đang mở StudySpace…" />
      </Screen>
    );
  }
  const inApp = entered || auth.status === 'authenticated';
  return (
    <NavigationContainer theme={theme}>
      {inApp ? (
        <AppTabs />
      ) : (
        <WelcomeScreen onContinue={() => setEntered(true)} />
      )}
      <ModalHost
        onWelcome={() => setEntered(false)}
        onContinue={() => setEntered(true)}
      />
    </NavigationContainer>
  );
}
