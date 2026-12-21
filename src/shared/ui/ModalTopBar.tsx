import React, { type PropsWithChildren } from 'react';
import { StyleSheet, View } from 'react-native';
import { colors } from '../theme/tokens';

// The fixed strip above the list of a full-height modal (search box, filters, main action).
// Its side padding matches PagedList, so both line up.
export function ModalTopBar({ children }: PropsWithChildren) {
  return <View style={styles.bar}>{children}</View>;
}

const styles = StyleSheet.create({
  bar: {
    paddingHorizontal: 24,
    paddingTop: 12,
    paddingBottom: 10,
    gap: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
});
