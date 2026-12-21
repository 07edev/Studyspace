import React from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { colors } from '../theme/tokens';
import { AppText } from './AppText';

export function Brand() {
  return (
    <View style={styles.row}>
      <Image
        source={require('../../assets/logo-mark.png')}
        style={styles.mark}
        accessible={false}
      />
      <AppText variant="heading">
        StudySpace
        <AppText variant="heading" style={styles.dot}>
          .
        </AppText>
      </AppText>
    </View>
  );
}
const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  mark: { width: 44, height: 44 },
  dot: { color: colors.primary },
});
