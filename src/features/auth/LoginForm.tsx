import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useModal } from '../../navigation/ModalCoordinator';
import { useSessionManager } from '../../shared/auth/AuthProvider';
import {
  AppText,
  Button,
  FormError,
  TextField,
  useToast,
} from '../../shared/ui';
import { authApi } from './authApi';
import { GoogleSignInButton } from './GoogleSignInButton';
import { EMAIL_PATTERN, useDirtyGuard, useSubmit } from './formHooks';

// U03 - Dang nhap
export function LoginForm({
  onAuthenticated,
  initialEmail = '',
}: {
  onAuthenticated: () => void;
  initialEmail?: string;
}) {
  const session = useSessionManager();
  const api = useMemo(() => authApi(session), [session]);
  const { open, close, setDirty } = useModal();
  const toast = useToast();
  const [email, setEmail] = useState(initialEmail);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [password, setPassword] = useState('');
  const [local, setLocal] = useState<Record<string, string>>({});
  const submit = useSubmit();
  const busy = submit.pending || googleBusy;
  useDirtyGuard(email !== initialEmail || password !== '' || busy);

  const goTo = (route: Parameters<typeof open>[0]) => {
    if (busy) return;
    setDirty(false);
    open(route);
  };

  const onSubmit = async () => {
    if (busy) return;
    const errors: Record<string, string> = {};
    if (!EMAIL_PATTERN.test(email.trim())) {
      errors.email = 'Email không hợp lệ.';
    }
    if (!password) {
      errors.password = 'Vui lòng nhập mật khẩu.';
    }
    setLocal(errors);
    if (Object.keys(errors).length > 0) {
      return;
    }
    const done = await submit.run(async () => {
      await session.startSession(
        await api.login({ email: email.trim(), password }),
      );
      return true;
    });
    if (done) {
      setDirty(false);
      close();
      onAuthenticated();
      toast('Chào mừng bạn trở lại!');
    }
  };

  const unverified = submit.error?.code === 'EMAIL_NOT_VERIFIED';
  return (
    <View style={styles.form}>
      <AppText muted>
        Đăng nhập để lưu nơi học yêu thích và quản lý đóng góp.
      </AppText>
      <TextField
        label="Email"
        value={email}
        onChangeText={value => {
          setEmail(value);
          setLocal({});
          submit.clear();
        }}
        editable={!busy}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType="emailAddress"
        returnKeyType="next"
        error={local.email ?? submit.fields.email}
      />
      <TextField
        label="Mật khẩu"
        value={password}
        onChangeText={value => {
          setPassword(value);
          setLocal({});
          submit.clear();
        }}
        editable={!busy}
        secureTextEntry
        autoCapitalize="none"
        autoComplete="current-password"
        textContentType="password"
        returnKeyType="done"
        onSubmitEditing={onSubmit}
        error={local.password ?? submit.fields.password}
      />
      <FormError>{submit.message}</FormError>
      <Button
        title="Đăng nhập"
        onPress={onSubmit}
        loading={submit.pending}
        disabled={googleBusy}
      />
      {unverified && (
        <Button
          title="Xác minh email"
          variant="secondary"
          disabled={busy}
          onPress={() =>
            goTo({ name: 'auth', mode: 'verify', email: email.trim() })
          }
        />
      )}
      <Button
        variant="ghost"
        title="Quên mật khẩu?"
        disabled={busy}
        onPress={() =>
          goTo({ name: 'auth', mode: 'forgot', email: email.trim() })
        }
      />
      <GoogleSignInButton
        onAuthenticated={onAuthenticated}
        disabled={submit.pending}
        onBusyChange={setGoogleBusy}
      />
      <Button
        variant="ghost"
        title="Chưa có tài khoản? Đăng ký"
        disabled={busy}
        onPress={() =>
          goTo({ name: 'auth', mode: 'register', email: email.trim() })
        }
      />
    </View>
  );
}
const styles = StyleSheet.create({
  form: { gap: 16 },
});
