import React, { type ReactNode } from 'react';
import { StyleSheet } from 'react-native';
import { colors } from '../theme/tokens';
import { AppText } from './AppText';

// The form-level error line (read out when it appears). Renders nothing when there is no message.
// For the error of one field use the `error` prop of TextField, SelectField or Checkbox.
export function FormError({ children }: { children?: ReactNode }) {
  if (!children) {
    return null;
  }
  return (
    <AppText accessibilityLiveRegion="polite" variant="caption" style={styles.error}>
      {children}
    </AppText>
  );
}

const styles = StyleSheet.create({ error: { color: colors.error } });
