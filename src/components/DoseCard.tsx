import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { formatTime12h } from '../services/scheduler';
import { Colors, Spacing, Typography } from '../theme/accessibility';
import { DoseEvent, Medication } from '../types/models';
import { AccessibleButton } from './AccessibleButton';

interface Props {
  dose: DoseEvent;
  medication?: Medication;
  snoozeMinutes: number;
  onTaken: (doseId: string) => void;
  onSnooze: (doseId: string) => void;
  onSkip: (doseId: string) => void;
}

export const DoseCard: React.FC<Props> = ({
  dose,
  medication,
  snoozeMinutes,
  onTaken,
  onSnooze,
  onSkip,
}) => {
  const isActionable = dose.status === 'pending' || dose.status === 'snoozed';
  const isLowStock =
    medication !== undefined && medication.totalPills <= medication.lowStockThreshold;

  const statusConfig: Record<
    DoseEvent['status'],
    { label: string; bg: string; fg: string; icon: keyof typeof Ionicons.glyphMap }
  > = {
    pending: { label: 'DUE', bg: Colors.primaryLight, fg: Colors.primary, icon: 'alarm' },
    snoozed: { label: 'SNOOZED', bg: Colors.snoozeLight, fg: Colors.snooze, icon: 'time' },
    taken: { label: 'TAKEN', bg: Colors.takenLight, fg: Colors.taken, icon: 'checkmark-circle' },
    skipped: { label: 'SKIPPED', bg: Colors.skippedLight, fg: Colors.skipped, icon: 'remove-circle' },
    missed: { label: 'MISSED', bg: Colors.dangerLight, fg: Colors.danger, icon: 'alert-circle' },
  };

  const badge = statusConfig[dose.status];
  const timeText = dose.snoozedUntil
    ? `Snoozed until ${formatTime12h(dose.snoozedUntil)} (was ${formatTime12h(dose.scheduledAt)})`
    : `Scheduled for ${formatTime12h(dose.scheduledAt)}`;

  return (
    <View
      style={[
        styles.card,
        dose.status === 'missed' && styles.cardMissed,
        dose.status === 'taken' && styles.cardTaken,
      ]}
    >
      <View style={styles.headerRow}>
        <View style={styles.titleBlock}>
          <Text style={styles.medName} allowFontScaling>
            {dose.medicationName}
          </Text>
          <Text style={styles.dosage} allowFontScaling>
            {dose.dosage}
            {dose.patientLabel ? ` • For ${dose.patientLabel}` : ''}
          </Text>
        </View>
        <View style={[styles.badge, { backgroundColor: badge.bg }]}>
          <Ionicons name={badge.icon} size={18} color={badge.fg} />
          <Text style={[styles.badgeText, { color: badge.fg }]} allowFontScaling>
            {badge.label}
          </Text>
        </View>
      </View>

      <Text style={styles.timeText} allowFontScaling>
        {timeText}
      </Text>

      {medication?.instructions ? (
        <Text style={styles.instructions} allowFontScaling>
          Note: {medication.instructions}
        </Text>
      ) : null}

      {medication ? (
        <View style={[styles.stockRow, isLowStock && styles.stockRowLow]}>
          <Ionicons
            name={isLowStock ? 'warning' : 'medkit'}
            size={18}
            color={isLowStock ? Colors.danger : Colors.textSecondary}
          />
          <Text style={[styles.stockText, isLowStock && styles.stockTextLow]} allowFontScaling>
            {medication.totalPills} pills remaining
            {isLowStock ? ' — Low Stock! Refill soon' : ''}
          </Text>
        </View>
      ) : null}

      {isActionable ? (
        <View style={styles.actionsWrap}>
          <AccessibleButton
            label="TAKEN"
            icon="checkmark-circle"
            variant="taken"
            onPress={() => onTaken(dose.id)}
            accessibilityHint={`Mark ${dose.medicationName} as taken and subtract from pill count`}
          />
          <View style={styles.secondaryRow}>
            <AccessibleButton
              label={`Snooze ${snoozeMinutes}m`}
              icon="time"
              variant="snooze"
              compact
              style={styles.halfBtn}
              onPress={() => onSnooze(dose.id)}
              accessibilityHint={`Snooze ${dose.medicationName} reminder for ${snoozeMinutes} minutes`}
            />
            <AccessibleButton
              label="SKIPPED"
              icon="close-circle"
              variant="skipped"
              compact
              style={styles.halfBtn}
              onPress={() => onSkip(dose.id)}
              accessibilityHint={`Mark ${dose.medicationName} as skipped without subtracting pills`}
            />
          </View>
        </View>
      ) : dose.actedAt ? (
        <Text style={styles.actedText} allowFontScaling>
          Logged at {formatTime12h(dose.actedAt)}
        </Text>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.surface,
    borderRadius: Spacing.borderRadius,
    borderWidth: 2,
    borderColor: Colors.borderStrong,
    padding: Spacing.md,
    marginBottom: Spacing.md,
  },
  cardMissed: {
    borderColor: Colors.danger,
  },
  cardTaken: {
    borderColor: Colors.takenBorder,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: Spacing.sm,
  },
  titleBlock: {
    flex: 1,
  },
  medName: {
    fontSize: Typography.cardTitle,
    fontWeight: '800',
    color: Colors.textPrimary,
  },
  dosage: {
    fontSize: Typography.bodyLarge,
    fontWeight: '600',
    color: Colors.textSecondary,
    marginTop: 2,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  badgeText: {
    fontSize: 14,
    fontWeight: '800',
  },
  timeText: {
    fontSize: Typography.body,
    fontWeight: '600',
    color: Colors.primary,
    marginTop: Spacing.sm,
  },
  instructions: {
    fontSize: Typography.body,
    color: Colors.textSecondary,
    marginTop: 6,
  },
  stockRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: Spacing.sm,
    padding: 8,
    borderRadius: 8,
    backgroundColor: Colors.surfaceSubtle,
  },
  stockRowLow: {
    backgroundColor: Colors.dangerLight,
  },
  stockText: {
    fontSize: Typography.caption,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
  stockTextLow: {
    color: Colors.danger,
    fontWeight: '800',
  },
  actionsWrap: {
    marginTop: Spacing.md,
    gap: Spacing.sm,
  },
  secondaryRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  halfBtn: {
    flex: 1,
  },
  actedText: {
    marginTop: Spacing.sm,
    fontSize: Typography.caption,
    color: Colors.textMuted,
    fontWeight: '600',
  },
});
