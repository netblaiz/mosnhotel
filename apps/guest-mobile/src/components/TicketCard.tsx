import { ReactNode } from 'react';
import { View, StyleSheet } from 'react-native';
import { colors } from '../theme';

interface TicketCardProps {
  top: ReactNode;
  bottom: ReactNode;
}

const NOTCH_SIZE = 22;

export function TicketCard({ top, bottom }: TicketCardProps) {
  return (
    <View style={styles.wrapper}>
      <View style={styles.topHalf}>{top}</View>

      <View style={styles.perforationRow}>
        <View style={[styles.notch, styles.notchLeft]} />
        <View style={styles.dashedLine} />
        <View style={[styles.notch, styles.notchRight]} />
      </View>

      <View style={styles.bottomHalf}>{bottom}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    width: '100%',
    maxWidth: 380,
    alignSelf: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.4,
    shadowRadius: 30,
    shadowOffset: { width: 0, height: 20 },
  },
  topHalf: {
    backgroundColor: colors.parchment,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 26,
    paddingTop: 32,
    paddingBottom: 20,
  },
  bottomHalf: {
    backgroundColor: colors.parchment,
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
    paddingHorizontal: 26,
    paddingTop: 4,
    paddingBottom: 24,
  },
  perforationRow: {
    height: NOTCH_SIZE,
    backgroundColor: colors.parchment,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  notch: {
    position: 'absolute',
    width: NOTCH_SIZE,
    height: NOTCH_SIZE,
    borderRadius: NOTCH_SIZE / 2,
    backgroundColor: colors.ink,
    top: '50%',
    marginTop: -NOTCH_SIZE / 2,
  },
  notchLeft: {
    left: -NOTCH_SIZE / 2,
  },
  notchRight: {
    right: -NOTCH_SIZE / 2,
  },
  dashedLine: {
    flex: 1,
    marginHorizontal: NOTCH_SIZE,
    borderTopWidth: 2,
    borderStyle: 'dashed',
    borderColor: colors.inkFaded25,
  },
});