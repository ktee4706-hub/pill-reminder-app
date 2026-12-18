import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { AccessibleButton } from '../components/AccessibleButton';
import { useDialog } from '../context/DialogContext';
import { formatScheduleSummary, parseTimeOfDay } from '../services/scheduler';
import { Colors, Spacing, Typography } from '../theme/accessibility';
import { Medication, ScheduleRule, ScheduleType } from '../types/models';
import { generateUuidV4 } from '../utils/uuid';

interface Props {
  medications: Medication[];
  onSaveMedication: (med: Medication) => Promise<void>;
  onDeleteMedication: (medId: string) => Promise<void>;
  onQuickRefill: (medId: string, amount?: number) => Promise<void>;
  openAddOnMount?: boolean;
  onHandledOpenAdd?: () => void;
}

const WEEKDAYS = [
  { label: 'Sun', value: 0 },
  { label: 'Mon', value: 1 },
  { label: 'Tue', value: 2 },
  { label: 'Wed', value: 3 },
  { label: 'Thu', value: 4 },
  { label: 'Fri', value: 5 },
  { label: 'Sat', value: 6 },
];

const PRESET_TIMES = [
  { label: '8:00 AM', value: '08:00' },
  { label: '12:00 PM', value: '12:00' },
  { label: '6:00 PM', value: '18:00' },
  { label: '9:00 PM', value: '21:00' },
];

const INTERVAL_PRESETS = [4, 6, 8, 12, 24];

export const MedicationsScreen: React.FC<Props> = ({
  medications,
  onSaveMedication,
  onDeleteMedication,
  onQuickRefill,
  openAddOnMount,
  onHandledOpenAdd,
}) => {
  const { showConfirm } = useDialog();
  const [modalVisible, setModalVisible] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState('');
  const [dosage, setDosage] = useState('');
  const [patientLabel, setPatientLabel] = useState('');
  const [instructions, setInstructions] = useState('');

  const [scheduleType, setScheduleType] = useState<ScheduleType>('daily');
  const [timesOfDay, setTimesOfDay] = useState<string[]>(['08:00']);
  const [customTimeInput, setCustomTimeInput] = useState('');
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>([1, 3, 5]);
  const [intervalHours, setIntervalHours] = useState<number>(8);

  const [totalPills, setTotalPills] = useState('30');
  const [pillsPerDose, setPillsPerDose] = useState('1');
  const [lowStockThreshold, setLowStockThreshold] = useState('7');
  const [doseWindowMinutes, setDoseWindowMinutes] = useState('60');

  React.useEffect(() => {
    if (openAddOnMount) {
      openNewModal();
      onHandledOpenAdd?.();
    }
  }, [openAddOnMount]);

  const openNewModal = () => {
    setEditingId(null);
    setFormError(null);
    setName('');
    setDosage('');
    setPatientLabel('');
    setInstructions('');
    setScheduleType('daily');
    setTimesOfDay(['08:00']);
    setCustomTimeInput('');
    setDaysOfWeek([1, 3, 5]);
    setIntervalHours(8);
    setTotalPills('30');
    setPillsPerDose('1');
    setLowStockThreshold('7');
    setDoseWindowMinutes('60');
    setModalVisible(true);
  };

  const openEditModal = (med: Medication) => {
    setEditingId(med.id);
    setFormError(null);
    setName(med.name);
    setDosage(med.dosage);
    setPatientLabel(med.patientLabel ?? '');
    setInstructions(med.instructions ?? '');
    setScheduleType(med.schedule.type);
    setTimesOfDay(med.schedule.timesOfDay.length > 0 ? med.schedule.timesOfDay : ['08:00']);
    setCustomTimeInput('');
    setDaysOfWeek(med.schedule.daysOfWeek ?? [1, 3, 5]);
    setIntervalHours(med.schedule.intervalHours ?? 8);
    setTotalPills(String(med.totalPills));
    setPillsPerDose(String(med.pillsPerDose));
    setLowStockThreshold(String(med.lowStockThreshold));
    setDoseWindowMinutes(String(med.doseWindowMinutes));
    setModalVisible(true);
  };

  const toggleTimePreset = (value: string) => {
    setTimesOfDay((prev) => {
      if (prev.includes(value)) {
        return prev.length > 1 ? prev.filter((t) => t !== value) : prev;
      }
      return [...prev, value].sort();
    });
  };

  const addCustomTime = () => {
    const trimmed = customTimeInput.trim();
    if (!trimmed) {
      setFormError('Enter a time in 24-hour HH:MM format (e.g., 14:30) before tapping Add Time.');
      return;
    }
    try {
      const { hour, minute } = parseTimeOfDay(trimmed);
      const normalized = `${hour.toString().padStart(2, '0')}:${minute.toString().padStart(2, '0')}`;
      if (!timesOfDay.includes(normalized)) {
        setTimesOfDay((prev) => [...prev, normalized].sort());
      }
      setCustomTimeInput('');
      setFormError(null);
    } catch {
      setFormError('Invalid time. Please enter 24-hour HH:MM format (e.g., 07:30 or 20:15).');
    }
  };

  const toggleDay = (dayValue: number) => {
    setDaysOfWeek((prev) => {
      if (prev.includes(dayValue)) {
        return prev.length > 1 ? prev.filter((d) => d !== dayValue) : prev;
      }
      return [...prev, dayValue].sort((a, b) => a - b);
    });
  };

  const handleSave = async () => {
    if (!name.trim() || !dosage.trim()) {
      setFormError('Please enter both Medication Name and Dosage.');
      return;
    }
    setFormError(null);

    const nowIso = new Date().toISOString();
    const existing = editingId ? medications.find((m) => m.id === editingId) : undefined;

    const schedule: ScheduleRule =
      scheduleType === 'interval_hours'
        ? {
            type: 'interval_hours',
            timesOfDay: [],
            intervalHours: Math.max(1, intervalHours),
            anchorTimeIso: existing?.schedule.anchorTimeIso ?? nowIso,
          }
        : scheduleType === 'specific_days'
        ? {
            type: 'specific_days',
            timesOfDay,
            daysOfWeek,
          }
        : {
            type: 'daily',
            timesOfDay,
          };

    const med: Medication = {
      id: existing?.id ?? generateUuidV4(),
      name: name.trim(),
      dosage: dosage.trim(),
      patientLabel: patientLabel.trim() || undefined,
      instructions: instructions.trim() || undefined,
      schedule,
      totalPills: Math.max(0, parseInt(totalPills, 10) || 0),
      pillsPerDose: Math.max(1, parseInt(pillsPerDose, 10) || 1),
      lowStockThreshold: Math.max(0, parseInt(lowStockThreshold, 10) || 0),
      doseWindowMinutes: Math.max(15, parseInt(doseWindowMinutes, 10) || 60),
      isActive: existing?.isActive ?? true,
      createdAt: existing?.createdAt ?? nowIso,
      updatedAt: nowIso,
    };

    try {
      setSaving(true);
      await onSaveMedication(med);
      setModalVisible(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save medication.');
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = (med: Medication) => {
    showConfirm({
      title: 'Delete Medication',
      message: `Remove ${med.name} (${med.dosage}) and cancel its upcoming reminders?`,
      confirmLabel: 'Delete',
      cancelLabel: 'Cancel',
      destructive: true,
      onConfirm: async () => {
        await onDeleteMedication(med.id);
      },
    });
  };

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.topRow}>
          <Text style={styles.title} allowFontScaling>
            Medications ({medications.length})
          </Text>
          <AccessibleButton
            label="Add New"
            icon="add-circle"
            variant="primary"
            compact
            onPress={openNewModal}
          />
        </View>

        {medications.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyText} allowFontScaling>
              Tap "Add New" above to add medications, vitamins, or family care schedules.
            </Text>
          </View>
        ) : (
          medications.map((med) => {
            const isLow = med.totalPills <= med.lowStockThreshold;
            return (
              <View key={med.id} style={styles.medCard}>
                <View style={styles.medHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.medName} allowFontScaling>
                      {med.name}
                    </Text>
                    <Text style={styles.medDosage} allowFontScaling>
                      {med.dosage}
                      {med.patientLabel ? ` • For ${med.patientLabel}` : ''}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => openEditModal(med)}
                    accessibilityRole="button"
                    accessibilityLabel={`Edit ${med.name}`}
                    style={styles.editIconBtn}
                  >
                    <Ionicons name="create-outline" size={26} color={Colors.primary} />
                  </Pressable>
                </View>

                <Text style={styles.scheduleText} allowFontScaling>
                  {formatScheduleSummary(med.schedule)}
                </Text>

                {med.instructions ? (
                  <Text style={styles.instructionsText} allowFontScaling>
                    {med.instructions}
                  </Text>
                ) : null}

                <View style={[styles.inventoryRow, isLow && styles.inventoryLow]}>
                  <Text style={[styles.inventoryText, isLow && styles.inventoryTextLow]} allowFontScaling>
                    Stock: {med.totalPills} pills (Alert at {med.lowStockThreshold})
                  </Text>
                </View>

                <View style={styles.cardActions}>
                  <AccessibleButton
                    label="+30 Refill"
                    icon="medkit"
                    variant="outline"
                    compact
                    style={{ flex: 1 }}
                    onPress={() => {
                      onQuickRefill(med.id, 30).catch(() => undefined);
                    }}
                  />
                  <AccessibleButton
                    label="Delete"
                    icon="trash"
                    variant="danger"
                    compact
                    style={{ flex: 1 }}
                    onPress={() => confirmDelete(med)}
                  />
                </View>
              </View>
            );
          })
        )}
      </ScrollView>

      <Modal visible={modalVisible} animationType="slide" onRequestClose={() => setModalVisible(false)}>
        <ScrollView style={styles.modalContainer} contentContainerStyle={styles.modalContent}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle} allowFontScaling>
              {editingId ? 'Edit Medication' : 'Add Medication'}
            </Text>
            <Pressable
              onPress={() => setModalVisible(false)}
              accessibilityRole="button"
              accessibilityLabel="Close form"
              style={styles.closeBtn}
            >
              <Ionicons name="close" size={30} color={Colors.textPrimary} />
            </Pressable>
          </View>

          <Text style={styles.fieldLabel} allowFontScaling>
            Medication Name *
          </Text>
          <TextInput
            style={styles.input}
            value={name}
            onChangeText={setName}
            placeholder="e.g., Lisinopril or Vitamin D"
            placeholderTextColor={Colors.textMuted}
          />

          <Text style={styles.fieldLabel} allowFontScaling>
            Dosage *
          </Text>
          <TextInput
            style={styles.input}
            value={dosage}
            onChangeText={setDosage}
            placeholder="e.g., 10 mg (1 tablet)"
            placeholderTextColor={Colors.textMuted}
          />

          <Text style={styles.fieldLabel} allowFontScaling>
            Person / Family Member (Optional)
          </Text>
          <TextInput
            style={styles.input}
            value={patientLabel}
            onChangeText={setPatientLabel}
            placeholder="e.g., Self, Mom, Dad"
            placeholderTextColor={Colors.textMuted}
          />

          <Text style={styles.fieldLabel} allowFontScaling>
            Instructions (Optional)
          </Text>
          <TextInput
            style={styles.input}
            value={instructions}
            onChangeText={setInstructions}
            placeholder="e.g., Take with food"
            placeholderTextColor={Colors.textMuted}
          />

          <Text style={styles.fieldLabel} allowFontScaling>
            Schedule Type
          </Text>
          <View style={styles.chipRow}>
            {(
              [
                { id: 'daily', label: 'Daily' },
                { id: 'specific_days', label: 'Specific Days' },
                { id: 'interval_hours', label: 'Every X Hours' },
              ] as const
            ).map((opt) => (
              <Pressable
                key={opt.id}
                onPress={() => setScheduleType(opt.id)}
                accessibilityRole="button"
                style={[styles.chip, scheduleType === opt.id && styles.chipActive]}
              >
                <Text
                  style={[styles.chipText, scheduleType === opt.id && styles.chipTextActive]}
                  allowFontScaling
                >
                  {opt.label}
                </Text>
              </Pressable>
            ))}
          </View>

          {scheduleType === 'specific_days' ? (
            <View style={styles.subSection}>
              <Text style={styles.fieldLabel} allowFontScaling>
                Select Days of Week
              </Text>
              <View style={styles.chipRow}>
                {WEEKDAYS.map((day) => {
                  const selected = daysOfWeek.includes(day.value);
                  return (
                    <Pressable
                      key={day.value}
                      onPress={() => toggleDay(day.value)}
                      accessibilityRole="button"
                      style={[styles.chip, selected && styles.chipActive]}
                    >
                      <Text
                        style={[styles.chipText, selected && styles.chipTextActive]}
                        allowFontScaling
                      >
                        {day.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ) : null}

          {scheduleType === 'interval_hours' ? (
            <View style={styles.subSection}>
              <Text style={styles.fieldLabel} allowFontScaling>
                Repeat Every (Hours)
              </Text>
              <View style={styles.chipRow}>
                {INTERVAL_PRESETS.map((hrs) => {
                  const selected = intervalHours === hrs;
                  return (
                    <Pressable
                      key={hrs}
                      onPress={() => setIntervalHours(hrs)}
                      accessibilityRole="button"
                      style={[styles.chip, selected && styles.chipActive]}
                    >
                      <Text
                        style={[styles.chipText, selected && styles.chipTextActive]}
                        allowFontScaling
                      >
                        Every {hrs}h
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ) : (
            <View style={styles.subSection}>
              <Text style={styles.fieldLabel} allowFontScaling>
                Reminder Times (Selected: {timesOfDay.join(', ')})
              </Text>
              <View style={styles.chipRow}>
                {PRESET_TIMES.map((preset) => {
                  const selected = timesOfDay.includes(preset.value);
                  return (
                    <Pressable
                      key={preset.value}
                      onPress={() => toggleTimePreset(preset.value)}
                      accessibilityRole="button"
                      style={[styles.chip, selected && styles.chipActive]}
                    >
                      <Text
                        style={[styles.chipText, selected && styles.chipTextActive]}
                        allowFontScaling
                      >
                        {preset.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              {timesOfDay.filter((t) => !PRESET_TIMES.some((p) => p.value === t)).length > 0 ? (
                <View style={styles.chipRow}>
                  {timesOfDay
                    .filter((t) => !PRESET_TIMES.some((p) => p.value === t))
                    .map((custom) => (
                      <Pressable
                        key={custom}
                        onPress={() => toggleTimePreset(custom)}
                        accessibilityRole="button"
                        accessibilityLabel={`Remove custom time ${custom}`}
                        style={[styles.chip, styles.chipActive]}
                      >
                        <Text style={[styles.chipText, styles.chipTextActive]} allowFontScaling>
                          {custom} ×
                        </Text>
                      </Pressable>
                    ))}
                </View>
              ) : null}
              <View style={styles.customTimeRow}>
                <TextInput
                  style={[styles.input, { flex: 1, marginBottom: 0 }]}
                  value={customTimeInput}
                  onChangeText={setCustomTimeInput}
                  placeholder="Custom HH:MM (e.g. 14:30)"
                  placeholderTextColor={Colors.textMuted}
                />
                <AccessibleButton label="Add Time" variant="outline" compact onPress={addCustomTime} />
              </View>
            </View>
          )}

          <View style={styles.numGrid}>
            <View style={styles.numCol}>
              <Text style={styles.fieldLabel} allowFontScaling>
                Total Pills
              </Text>
              <TextInput
                style={styles.input}
                value={totalPills}
                onChangeText={setTotalPills}
                keyboardType="numeric"
              />
            </View>
            <View style={styles.numCol}>
              <Text style={styles.fieldLabel} allowFontScaling>
                Low-Stock Alert
              </Text>
              <TextInput
                style={styles.input}
                value={lowStockThreshold}
                onChangeText={setLowStockThreshold}
                keyboardType="numeric"
              />
            </View>
          </View>

          <View style={styles.numGrid}>
            <View style={styles.numCol}>
              <Text style={styles.fieldLabel} allowFontScaling>
                Pills / Dose
              </Text>
              <TextInput
                style={styles.input}
                value={pillsPerDose}
                onChangeText={setPillsPerDose}
                keyboardType="numeric"
              />
            </View>
            <View style={styles.numCol}>
              <Text style={styles.fieldLabel} allowFontScaling>
                Missed Window (min)
              </Text>
              <TextInput
                style={styles.input}
                value={doseWindowMinutes}
                onChangeText={setDoseWindowMinutes}
                keyboardType="numeric"
              />
            </View>
          </View>

          {formError ? (
            <View style={styles.formErrorBox} accessible accessibilityRole="alert">
              <Ionicons name="alert-circle" size={22} color={Colors.danger} />
              <Text style={styles.formErrorText} allowFontScaling>
                {formError}
              </Text>
            </View>
          ) : null}

          <AccessibleButton
            label={saving ? 'Saving...' : 'Save Medication'}
            icon="checkmark-circle"
            variant="taken"
            disabled={saving}
            onPress={() => {
              handleSave().catch(() => undefined);
            }}
            style={{ marginTop: Spacing.md }}
          />
        </ScrollView>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.md, paddingBottom: 40 },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  title: { fontSize: Typography.pageTitle, fontWeight: '800', color: Colors.textPrimary },
  emptyCard: {
    backgroundColor: Colors.surface,
    borderWidth: 2,
    borderColor: Colors.borderStrong,
    borderRadius: Spacing.borderRadius,
    padding: Spacing.lg,
  },
  emptyText: { fontSize: Typography.bodyLarge, color: Colors.textSecondary, lineHeight: 26 },
  medCard: {
    backgroundColor: Colors.surface,
    borderWidth: 2,
    borderColor: Colors.borderStrong,
    borderRadius: Spacing.borderRadius,
    padding: Spacing.md,
    marginBottom: Spacing.md,
  },
  medHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  medName: { fontSize: Typography.cardTitle, fontWeight: '800', color: Colors.textPrimary },
  medDosage: { fontSize: Typography.bodyLarge, fontWeight: '600', color: Colors.textSecondary },
  editIconBtn: {
    minWidth: Spacing.touchTargetMin,
    minHeight: Spacing.touchTargetMin,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scheduleText: {
    fontSize: Typography.body,
    fontWeight: '700',
    color: Colors.primary,
    marginTop: 8,
  },
  instructionsText: { fontSize: Typography.body, color: Colors.textSecondary, marginTop: 4 },
  inventoryRow: {
    marginTop: 10,
    padding: 10,
    borderRadius: 8,
    backgroundColor: Colors.surfaceSubtle,
  },
  inventoryLow: { backgroundColor: Colors.dangerLight },
  inventoryText: { fontSize: Typography.body, fontWeight: '600', color: Colors.textPrimary },
  inventoryTextLow: { color: Colors.danger, fontWeight: '800' },
  cardActions: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.md },
  modalContainer: { flex: 1, backgroundColor: Colors.background },
  modalContent: { padding: Spacing.md, paddingBottom: 60 },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  modalTitle: { fontSize: Typography.pageTitle, fontWeight: '800', color: Colors.textPrimary },
  closeBtn: {
    minWidth: Spacing.touchTargetMin,
    minHeight: Spacing.touchTargetMin,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fieldLabel: {
    fontSize: Typography.body,
    fontWeight: '700',
    color: Colors.textPrimary,
    marginBottom: 6,
    marginTop: 8,
  },
  input: {
    backgroundColor: Colors.surface,
    borderWidth: 2,
    borderColor: Colors.borderStrong,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: Typography.bodyLarge,
    color: Colors.textPrimary,
    marginBottom: 8,
    minHeight: Spacing.touchTargetMin,
  },
  subSection: { marginTop: 6 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 },
  chip: {
    borderWidth: 2,
    borderColor: Colors.borderStrong,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: Colors.surface,
    minHeight: 48,
    justifyContent: 'center',
  },
  chipActive: { backgroundColor: Colors.primary, borderColor: Colors.primaryBorder },
  chipText: { fontSize: Typography.body, fontWeight: '700', color: Colors.textPrimary },
  chipTextActive: { color: Colors.textOnDark },
  customTimeRow: { flexDirection: 'row', gap: 8, alignItems: 'center', marginTop: 4 },
  numGrid: { flexDirection: 'row', gap: Spacing.sm },
  numCol: { flex: 1 },
  formErrorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.dangerLight,
    borderWidth: 2,
    borderColor: Colors.danger,
    borderRadius: 10,
    padding: 12,
    marginTop: 8,
  },
  formErrorText: {
    flex: 1,
    color: Colors.danger,
    fontSize: Typography.body,
    fontWeight: '700',
  },
});
