import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { AccessibleButton } from '../components/AccessibleButton';
import { DoseCard } from '../components/DoseCard';
import { selectActionableAndTodayDoses } from '../services/doseEngine';
import { Colors, Spacing, Typography } from '../theme/accessibility';
import { DoseEvent, Medication, RefillAlert } from '../types/models';

interface Props {
  medications: Medication[];
  doses: DoseEvent[];
  refillAlerts: RefillAlert[];
  snoozeMinutes: number;
  onTaken: (doseId: string) => void;
  onSnooze: (doseId: string) => void;
  onSkip: (doseId: string) => void;
  onQuickRefill: (medicationId: string) => void;
  onNavigateAddMedication: () => void;
}

export const TodayScreen: React.FC<Props> = ({
  medications,
  doses,
  refillAlerts,
  snoozeMinutes,
  onTaken,
  onSnooze,
  onSkip,
  onQuickRefill,
  onNavigateAddMedication,
}) => {
  const medMap = new Map(medications.map((m) => [m.id, m]));
  const { dueNow, upcomingToday, completedToday } = selectActionableAndTodayDoses(doses);

  const todayLabel = new Date().toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.dateTitle} allowFontScaling>
        Today • {todayLabel}
      </Text>

      {refillAlerts.length > 0 ? (
        <View style={styles.refillBox} accessible accessibilityRole="alert">
          <View style={styles.refillHeader}>
            <Ionicons name="warning" size={26} color={Colors.danger} />
            <Text style={styles.refillTitle} allowFontScaling>
              Refill Needed Soon
            </Text>
          </View>
          {refillAlerts.map((alert) => (
            <View key={alert.medicationId} style={styles.refillRow}>
              <Text style={styles.refillText} allowFontScaling>
                {alert.medicationName}:{' '}
                {alert.isOutOfStock
                  ? 'OUT OF PILLS (0 left)'
                  : `${alert.remainingPills} pills left`}
              </Text>
              <AccessibleButton
                label="+30 Pills"
                icon="add-circle"
                variant="outline"
                compact
                onPress={() => onQuickRefill(alert.medicationId)}
                accessibilityHint={`Add 30 refill pills to ${alert.medicationName}`}
              />
            </View>
          ))}
        </View>
      ) : null}

      {medications.filter((m) => m.isActive).length === 0 ? (
        <View style={styles.emptyCard}>
          <Ionicons name="medical" size={48} color={Colors.primary} />
          <Text style={styles.emptyTitle} allowFontScaling>
            No Medications Added Yet
          </Text>
          <Text style={styles.emptySubtitle} allowFontScaling>
            Add your daily pills, vitamins, or family medications to get loud offline reminders.
          </Text>
          <AccessibleButton
            label="Add Your First Medication"
            icon="add-circle"
            variant="primary"
            onPress={onNavigateAddMedication}
            style={styles.emptyBtn}
          />
        </View>
      ) : null}

      {dueNow.length > 0 ? (
        <View style={styles.section}>
          <Text style={styles.sectionTitle} allowFontScaling>
            Due Now ({dueNow.length})
          </Text>
          {dueNow.map((dose) => (
            <DoseCard
              key={dose.id}
              dose={dose}
              medication={medMap.get(dose.medicationId)}
              snoozeMinutes={snoozeMinutes}
              onTaken={onTaken}
              onSnooze={onSnooze}
              onSkip={onSkip}
            />
          ))}
        </View>
      ) : medications.some((m) => m.isActive) ? (
        <View style={styles.allClearCard}>
          <Ionicons name="checkmark-done-circle" size={34} color={Colors.taken} />
          <Text style={styles.allClearText} allowFontScaling>
            All caught up right now!
          </Text>
        </View>
      ) : null}

      {upcomingToday.length > 0 ? (
        <View style={styles.section}>
          <Text style={styles.sectionTitle} allowFontScaling>
            Later Today ({upcomingToday.length})
          </Text>
          {upcomingToday.map((dose) => (
            <DoseCard
              key={dose.id}
              dose={dose}
              medication={medMap.get(dose.medicationId)}
              snoozeMinutes={snoozeMinutes}
              onTaken={onTaken}
              onSnooze={onSnooze}
              onSkip={onSkip}
            />
          ))}
        </View>
      ) : null}

      {completedToday.length > 0 ? (
        <View style={styles.section}>
          <Text style={styles.sectionTitle} allowFontScaling>
            Logged Today ({completedToday.length})
          </Text>
          {completedToday.map((dose) => (
            <DoseCard
              key={dose.id}
              dose={dose}
              medication={medMap.get(dose.medicationId)}
              snoozeMinutes={snoozeMinutes}
              onTaken={onTaken}
              onSnooze={onSnooze}
              onSkip={onSkip}
            />
          ))}
        </View>
      ) : null}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  content: {
    padding: Spacing.md,
    paddingBottom: 40,
  },
  dateTitle: {
    fontSize: Typography.pageTitle,
    fontWeight: '800',
    color: Colors.textPrimary,
    marginBottom: Spacing.md,
  },
  section: {
    marginTop: Spacing.sm,
  },
  sectionTitle: {
    fontSize: Typography.sectionTitle,
    fontWeight: '800',
    color: Colors.textPrimary,
    marginBottom: Spacing.sm,
  },
  refillBox: {
    backgroundColor: Colors.dangerLight,
    borderWidth: 2,
    borderColor: Colors.danger,
    borderRadius: Spacing.borderRadius,
    padding: Spacing.md,
    marginBottom: Spacing.md,
    gap: Spacing.sm,
  },
  refillHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  refillTitle: {
    fontSize: Typography.cardTitle,
    fontWeight: '800',
    color: Colors.danger,
  },
  refillRow: {
    gap: 8,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: '#FCA5A5',
  },
  refillText: {
    fontSize: Typography.bodyLarge,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  allClearCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: Colors.takenLight,
    borderWidth: 2,
    borderColor: Colors.takenBorder,
    borderRadius: Spacing.borderRadius,
    padding: Spacing.md,
    marginBottom: Spacing.md,
  },
  allClearText: {
    fontSize: Typography.bodyLarge,
    fontWeight: '700',
    color: Colors.taken,
    flex: 1,
  },
  emptyCard: {
    backgroundColor: Colors.surface,
    borderWidth: 2,
    borderColor: Colors.borderStrong,
    borderRadius: Spacing.borderRadius,
    padding: Spacing.lg,
    alignItems: 'center',
    gap: Spacing.sm,
    marginTop: Spacing.sm,
  },
  emptyTitle: {
    fontSize: Typography.sectionTitle,
    fontWeight: '800',
    color: Colors.textPrimary,
    textAlign: 'center',
  },
  emptySubtitle: {
    fontSize: Typography.bodyLarge,
    color: Colors.textSecondary,
    textAlign: 'center',
    lineHeight: 26,
  },
  emptyBtn: {
    width: '100%',
    marginTop: Spacing.sm,
  },
});
