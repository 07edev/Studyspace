import React from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { LogoSantaHat, useLogoSource } from '../theme/noel';
import { LogoTetEmblem } from '../theme/tet';
import { colors } from '../theme/tokens';
import { AppText } from './AppText';

export function Brand() {
  const logo = useLogoSource();
  return (
    <View style={styles.row}>
      <View>
        <Image
          source={logo}
          style={styles.mark}
          accessible={false}
        />
        <LogoSantaHat />
        <LogoTetEmblem />
      </View>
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
