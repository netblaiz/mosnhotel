import { View, Text, Image, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { colors, fonts } from '../theme';
import { formatCountdown, useCountdown } from '../useCountdown';

interface QrPanelProps {
  qrImage: string;
  expiresAt: string;
  onRefresh: () => void;
  refreshing: boolean;
}

export function QrPanel({ qrImage, expiresAt, onRefresh, refreshing }: QrPanelProps) {
  const secondsLeft = useCountdown(expiresAt);
  const expired = secondsLeft <= 0;

  return (
    <View style={styles.container}>
      <View style={styles.imageWrap}>
        <Image source={{ uri: qrImage }} style={[styles.image, expired && styles.imageExpired]} />
        {expired && (
          <View style={styles.expiredOverlay}>
            <Text style={styles.expiredText}>Code expired</Text>
          </View>
        )}
      </View>

      <View style={styles.countdownRow}>
        {expired ? (
          <Text style={styles.countdownText}>This code has expired</Text>
        ) : (
          <>
            <View style={styles.dot} />
            <Text style={styles.countdownText}>Valid for {formatCountdown(secondsLeft)}</Text>
          </>
        )}
      </View>

      {(expired || secondsLeft < 60) && (
        <TouchableOpacity onPress={onRefresh} disabled={refreshing} style={styles.refreshButton} activeOpacity={0.8}>
          {refreshing ? (
            <ActivityIndicator color={colors.parchment} size="small" />
          ) : (
            <Text style={styles.refreshButtonText}>Get a new code</Text>
          )}
        </TouchableOpacity>
      )}

      <Text style={styles.hint}>Show this screen to staff. Each code works once, so don&apos;t share a screenshot.</Text>
    </View>
  );
}

const IMAGE_SIZE = 200;

const styles = StyleSheet.create({
  container: { alignItems: 'center' },
  imageWrap: {
    backgroundColor: '#FFFFFF',
    padding: 12,
    borderRadius: 14,
  },
  image: { width: IMAGE_SIZE, height: IMAGE_SIZE },
  imageExpired: { opacity: 0.2 },
  expiredOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  expiredText: {
    backgroundColor: 'rgba(20,24,28,0.9)',
    color: colors.parchment,
    fontFamily: fonts.bodyMedium,
    fontSize: 12,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
  },
  countdownRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 16,
    gap: 6,
  },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.forest },
  countdownText: { fontFamily: fonts.mono, fontSize: 13, color: colors.inkFaded60 },
  refreshButton: {
    marginTop: 16,
    backgroundColor: colors.ink,
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderRadius: 999,
    minWidth: 150,
    alignItems: 'center',
  },
  refreshButtonText: { fontFamily: fonts.bodyMedium, fontSize: 14, color: colors.parchment },
  hint: {
    marginTop: 16,
    maxWidth: 220,
    textAlign: 'center',
    fontFamily: fonts.body,
    fontSize: 11,
    lineHeight: 16,
    color: colors.inkFaded40,
  },
});