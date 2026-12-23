import React, { forwardRef, useId, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';
import { Eye, EyeOff } from 'lucide-react-native';
import { colors, radii } from '../theme/tokens';
import { AppText } from './AppText';

type Props = TextInputProps & { label: string; error?: string; hint?: string };
export const TextField = forwardRef<
  React.ComponentRef<typeof TextInput>,
  Props
>(function TextFieldInput(
  { label, error, hint, style, secureTextEntry, ...props },
  ref,
) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const input = (
    <TextInput
      ref={ref}
      accessibilityLabel={label}
      accessibilityLabelledBy={id}
      placeholderTextColor={colors.muted}
      selectionColor={colors.primary}
      {...props}
      secureTextEntry={secureTextEntry && !visible}
      style={[
        styles.input,
        error && styles.invalid,
        secureTextEntry && styles.password,
        style,
      ]}
    />
  );
  return (
    <View style={styles.group}>
      <AppText nativeID={id} variant="label">
        {label}
      </AppText>
      {secureTextEntry ? (
        <View>
          {input}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${
              visible ? 'Ẩn' : 'Hiện'
            } ${label.toLowerCase()}`}
            disabled={props.editable === false}
            onPress={() => setVisible(value => !value)}
            style={styles.eye}
          >
            {visible ? (
              <EyeOff size={22} color={colors.muted} />
            ) : (
              <Eye size={22} color={colors.muted} />
            )}
          </Pressable>
        </View>
      ) : (
        input
      )}
      {error ? (
        <AppText
          accessibilityLiveRegion="polite"
          variant="caption"
          style={styles.error}
        >
          {error}
        </AppText>
      ) : hint ? (
        <AppText variant="caption" muted>
          {hint}
        </AppText>
      ) : null}
    </View>
  );
});
const styles = StyleSheet.create({
  group: { gap: 8 },
  input: {
    minHeight: 52,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    color: colors.ink,
  },
  invalid: { borderColor: colors.error },
  password: { paddingRight: 52 },
  eye: {
    position: 'absolute',
    right: 2,
    top: 0,
    bottom: 0,
    width: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  error: { color: colors.error },
});
