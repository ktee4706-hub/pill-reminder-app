import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import {
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  ViewStyle,
} from 'react-native';
import { Colors, Spacing, Typography } from '../theme/accessibility';

type Variant = 'primary' | 'taken' | 'snooze' | 'skipped' | 'danger' | 'outline';

interface Props {
  label: string;
  onPress: () => void;
  variant?: Variant;
  icon?: keyof typeof Ionicons.glyphMap;
  accessibilityHint?: string;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  compact?: boolean;
}

const VARIANT_STYLES: Record<Variant, { bg: string; text: string; border: string }> = {
  primary: { bg: Colors.primary, text: Colors.textOnDark, border: Colors.primaryBorder },
  taken: { bg: Colors.taken, text: Colors.textOnDark, border: Colors.takenBorder },
  snooze: { bg: Colors.snooze, text: Colors.textOnDark, border: Colors.snoozeBorder },
  skipped: { bg: Colors.skippedLight, text: Colors.textPrimary, border: Colors.skippedBorder },
  danger: { bg: Colors.danger, text: Colors.textOnDark, border: Colors.dangerBorder },
  outline: { bg: Colors.surface, text: Colors.primary, border: Colors.primary },
};

export const AccessibleButton: React.FC<Props> = ({
  label,
  onPress,
  variant = 'primary',
  icon,
  accessibilityHint,
  disabled = false,
  style,
  compact = false,
}) => {
  const palette = VARIANT_STYLES[variant];

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        styles.button,
        compact ? styles.compact : styles.regular,
        {
          backgroundColor: palette.bg,
          borderColor: palette.border,
          opacity: disabled ? 0.5 : pressed ? 0.82 : 1,
        },
        style,
      ]}
    >
      {icon ? <Ionicons name={icon} size={compact ? 20 : 24} color={palette.text} /> : null}
      <Text
        style={[
          styles.label,
          compact && styles.labelCompact,
          { color: palette.text },
        ]}
        allowFontScaling
      >
        {label}
      </Text>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: Spacing.borderRadius,
    borderWidth: 2,
    paddingHorizontal: Spacing.md,
  },
  regular: {
    minHeight: Spacing.actionButtonHeight,
    paddingVertical: 12,
  },
  compact: {
    minHeight: Spacing.touchTargetMin,
    paddingVertical: 8,
  },
  label: {
    fontSize: Typography.bodyLarge,
    fontWeight: '700',
    textAlign: 'center',
  },
  labelCompact: {
    fontSize: Typography.body,
  },
});
