import React, { useMemo, useRef, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { useModal } from '../../navigation/ModalCoordinator';
import { useSessionManager } from '../../shared/auth/AuthProvider';
import { Button, FormError, TextField } from '../../shared/ui';
import { authApi } from './authApi';
import { GoogleSignInButton } from './GoogleSignInButton';
import {
  EMAIL_PATTERN,
  useAuthSubmit,
  useCountdown,
  useDirtyGuard,
} from './formHooks';

export const PASSWORD_HINT =
  'Tối thiểu 10 ký tự, gồm chữ hoa, chữ thường và chữ số.';
export const passwordIssue = (value: string) =>
  value.length >= 10 &&
  /[A-Z]/.test(value) &&
  /[a-z]/.test(value) &&
  /[0-9]/.test(value)
    ? undefined
    : PASSWORD_HINT;

// U01 - Dang ky
export function RegisterForm({
  onAuthenticated,
  initialEmail = '',
}: {
  onAuthenticated: () => void;
  initialEmail?: string;
}) {
  const session = useSessionManager();
  const api = useMemo(() => authApi(session), [session]);
  const { open, setDirty, state } = useModal();
  const emailInput = useRef<React.ComponentRef<typeof TextInput>>(null);
  const phoneInput = useRef<React.ComponentRef<typeof TextInput>>(null);
  const passwordInput = useRef<React.ComponentRef<typeof TextInput>>(null);
  const confirmInput = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [form, setForm] = useState({
    displayName: '',
    email: initialEmail,
    phone: '',
    password: '',
    confirmPassword: '',
  });
  const [local, setLocal] = useState<Record<string, string>>({});
  const submit = useAuthSubmit();
  const cooldown = useCountdown();
  const busy = state.busy;
  const set = (key: keyof typeof form) => (value: string) => {
    setForm(prev => ({ ...prev, [key]: value }));
    setLocal(prev => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
    submit.clear();
  };
  useDirtyGuard(
    Object.entries(form).some(
      ([key, value]) => value !== (key === 'email' ? initialEmail : ''),
    ),
  );

  const onSubmit = async () => {
    if (busy || cooldown.left > 0) return;
    const errors: Record<string, string> = {};
    if (form.displayName.trim().length < 2) {
      errors.displayName = 'Tên hiển thị cần tối thiểu 2 ký tự.';
    }
    if (!EMAIL_PATTERN.test(form.email.trim())) {
      errors.email = 'Email không hợp lệ.';
    }
    if (
      form.phone.trim() &&
      !/^\+?[1-9][0-9]{7,14}$/.test(form.phone.replace(/[\s\-().]/g, ''))
    ) {
      errors.phone = 'Số điện thoại không hợp lệ.';
    }
    const pwd = passwordIssue(form.password);
    if (pwd) {
      errors.password = pwd;
    }
    if (form.confirmPassword !== form.password) {
      errors.confirmPassword = 'Mật khẩu xác nhận không khớp.';
    }
    setLocal(errors);
    if (Object.keys(errors).length > 0) {
      return;
    }
    const result = await submit.run(
      () =>
        api.register({
          displayName: form.displayName.trim(),
          email: form.email.trim(),
          phone: form.phone.trim() || undefined,
          password: form.password,
          confirmPassword: form.confirmPassword,
        }),
      error => {
        if (error.code === 'OTP_COOLDOWN' && error.retryAfterSeconds) {
          cooldown.start(error.retryAfterSeconds);
        }
      },
    );
    if (result) {
      // Server time vs device clock can differ; never show an absurd countdown.
      const resendIn = result.resendAvailableAt
        ? Math.min(
            60,
            Math.max(
              0,
              (Date.parse(result.resendAvailableAt) - Date.now()) / 1000,
            ),
          )
        : 60;
      setDirty(false);
      open({ name: 'auth', mode: 'verify', email: result.email, resendIn });
    }
  };

  const error = (key: keyof typeof form) => local[key] ?? submit.fields[key];
  return (
    <View style={styles.form}>
      <TextField
        label="Tên hiển thị"
        value={form.displayName}
        editable={!busy}
        onChangeText={set('displayName')}
        autoComplete="name"
        textContentType="name"
        maxLength={100}
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => emailInput.current?.focus()}
        error={error('displayName')}
      />
      <TextField
        ref={emailInput}
        label="Email"
        value={form.email}
        editable={!busy}
        onChangeText={set('email')}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType="emailAddress"
        maxLength={254}
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => phoneInput.current?.focus()}
        error={error('email')}
      />
      <TextField
        ref={phoneInput}
        label="Số điện thoại (không bắt buộc)"
        value={form.phone}
        editable={!busy}
        onChangeText={set('phone')}
        keyboardType="phone-pad"
        autoComplete="tel"
        textContentType="telephoneNumber"
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => passwordInput.current?.focus()}
        error={error('phone')}
      />
      <TextField
        ref={passwordInput}
        label="Mật khẩu"
        value={form.password}
        editable={!busy}
        onChangeText={set('password')}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="new-password"
        textContentType="newPassword"
        hint={PASSWORD_HINT}
        maxLength={72}
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => confirmInput.current?.focus()}
        error={error('password')}
      />
      <TextField
        ref={confirmInput}
        label="Nhập lại mật khẩu"
        value={form.confirmPassword}
        editable={!busy}
        onChangeText={set('confirmPassword')}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="new-password"
        textContentType="newPassword"
        onSubmitEditing={onSubmit}
        maxLength={72}
        returnKeyType="done"
        error={error('confirmPassword')}
      />
      <FormError>{submit.message}</FormError>
      <Button
        title={
          cooldown.left > 0 ? `Thử lại sau ${cooldown.left}s` : 'Tạo tài khoản'
        }
        onPress={onSubmit}
        loading={submit.pending}
        disabled={busy || cooldown.left > 0}
      />
      <GoogleSignInButton onAuthenticated={onAuthenticated} />
      <Button
        variant="ghost"
        title="Đã có tài khoản? Đăng nhập"
        disabled={busy}
        onPress={() => {
          setDirty(false);
          open({ name: 'auth', mode: 'login', email: form.email.trim() });
        }}
      />
    </View>
  );
}
const styles = StyleSheet.create({
  form: { gap: 12 },
});
