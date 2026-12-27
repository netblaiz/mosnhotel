import { View, Text, StyleSheet } from 'react-native';
import { colors, fonts } from '../theme';

interface StatusBadgeProps {
  label: string;
  tone: 'brass' | 'forest' | 'rust';
}

const toneColors: Record<StatusBadgeProps['tone'], string> = {
  brass: colors.brass,
  forest: colors.forest,
  rust: colors.rust,
};

export function StatusBadge({ label, tone }: StatusBadgeProps) {
  const color = toneColors[tone];
  return (
    <View style={[styles.badge, { borderColor: color, backgroundColor: `${color}26` }]}>
      <Text style={[styles.label, { color }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: 'center',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  label: {
    fontFamily: fonts.bodyMedium,
    fontSize: 12,
  },
});