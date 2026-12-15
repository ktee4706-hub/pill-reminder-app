import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Colors, Spacing, Typography } from '../theme/accessibility';
import { DoseEvent } from '../types/models';
import { AccessibleButton } from './AccessibleButton';

export interface ActiveAlarmPayload {
  isTest: boolean;
  title: string;
  subtitle: string;
  dose?: DoseEvent;
}

interface Props {
  alarm: ActiveAlarmPayload | null;
  snoozeMinutes: number;
  onStop: () => void;
  onSnooze: () => void;
  onTaken?: () => void;
}

export const ActiveAlarmModal: React.FC<Props> = ({
  alarm,
  snoozeMinutes,
  onStop,
  onSnooze,
  onTaken,
}) => {
  if (!alarm) return null;

  return (
    <Modal visible animationType="fade" transparent onRequestClose={onStop}>
      <View style={styles.backdrop}>
        <View style={styles.card} accessible accessibilityRole="alert">
          <Pressable
            onPress={onStop}
            accessibilityRole="button"
            accessibilityLabel="Close alarm"
            style={styles.closeBtn}
          >
            <Ionicons name="close" size={28} color={Colors.textPrimary} />
          </Pressable>

          <View style={styles.iconCircle}>
            <Ionicons name="alarm" size={54} color={Colors.textOnDark} />
          </View>

          <Text style={styles.ringingTag} allowFontScaling>
            {alarm.isTest ? 'TEST ALARM RINGING' : 'MEDICATION ALARM'}
          </Text>
          <Text style={styles.title} allowFontScaling>
            {alarm.title}
          </Text>
          <Text style={styles.subtitle} allowFontScaling>
            {alarm.subtitle}
          </Text>

          <View style={styles.actions}>
            {!alarm.isTest && onTaken ? (
              <AccessibleButton
                label="TAKEN (Stop Alarm)"
                icon="checkmark-circle"
                variant="taken"
                onPress={onTaken}
              />
            ) : null}

            <AccessibleButton
              label={`Snooze ${snoozeMinutes} min`}
              icon="time"
              variant="snooze"
              onPress={onSnooze}
            />

            <AccessibleButton
              label="Stop Alarm"
              icon="volume-mute"
              variant="danger"
              onPress={onStop}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.md,
  },
  card: {
    width: '100%',
    maxWidth: 440,
    backgroundColor: Colors.surface,
    borderRadius: 20,
    borderWidth: 3,
    borderColor: Colors.danger,
    padding: Spacing.lg,
    alignItems: 'center',
    position: 'relative',
  },
  closeBtn: {
    position: 'absolute',
    top: 10,
    right: 10,
    minWidth: Spacing.touchTargetMin,
    minHeight: Spacing.touchTargetMin,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  iconCircle: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: Colors.danger,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  ringingTag: {
    fontSize: 14,
    fontWeight: '900',
    color: Colors.danger,
    letterSpacing: 1.2,
    marginBottom: 6,
  },
  title: {
    fontSize: Typography.pageTitle,
    fontWeight: '900',
    color: Colors.textPrimary,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: Typography.bodyLarge,
    fontWeight: '600',
    color: Colors.textSecondary,
    textAlign: 'center',
    marginTop: 6,
    marginBottom: Spacing.lg,
    lineHeight: 26,
  },
  actions: {
    width: '100%',
    gap: Spacing.sm,
  },
});
