import { Ionicons } from '@expo/vector-icons';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import React, { useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { AccessibleButton } from '../components/AccessibleButton';
import { useDialog } from '../context/DialogContext';
import {
  buildDoctorReportSummary,
  formatDoctorReportHtml,
  formatDoctorReportText,
} from '../services/reportService';
import { formatScheduleSummary, formatTime12h } from '../services/scheduler';
import { Colors, Spacing, Typography } from '../theme/accessibility';
import { DoseEvent, DoseStatus, GoogleAuthProfile, Medication } from '../types/models';

interface Props {
  medications: Medication[];
  doses: DoseEvent[];
  googleUser: GoogleAuthProfile | null;
}

type Mode = 'report' | 'history';
type RangeOption = 7 | 14 | 30 | null;

export const HistoryAndReportScreen: React.FC<Props> = ({
  medications,
  doses,
  googleUser,
}) => {
  const { showAlert } = useDialog();
  const [mode, setMode] = useState<Mode>('report');
  const [rangeDays, setRangeDays] = useState<RangeOption>(14);
  const [historyFilter, setHistoryFilter] = useState<'all' | DoseStatus>('all');

  const report = useMemo(
    () =>
      buildDoctorReportSummary(
        medications,
        doses,
        rangeDays,
        new Date(),
        googleUser?.name
      ),
    [medications, doses, rangeDays, googleUser?.name]
  );

  const filteredHistory = useMemo(() => {
    const sorted = [...doses].sort(
      (a, b) => new Date(b.scheduledAt).getTime() - new Date(a.scheduledAt).getTime()
    );
    if (historyFilter === 'all') return sorted;
    return sorted.filter((d) => d.status === historyFilter);
  }, [doses, historyFilter]);

  const handleShareTextSummary = async () => {
    const text = formatDoctorReportText(report);
    try {
      await Share.share({
        title: 'Pill Reminder — Doctor Visit Summary',
        message: text,
      });
    } catch (err) {
      if (
        Platform.OS === 'web' &&
        typeof navigator !== 'undefined' &&
        navigator.clipboard?.writeText
      ) {
        try {
          await navigator.clipboard.writeText(text);
          showAlert(
            'Summary Copied',
            'Your Doctor Visit Summary was copied to the clipboard so you can paste or email it.'
          );
          return;
        } catch {
          // Fall through to error alert
        }
      }
      showAlert(
        'Share Failed',
        err instanceof Error ? err.message : 'Unable to open share sheet.'
      );
    }
  };

  const handleExportPdf = async () => {
    try {
      const html = formatDoctorReportHtml(report);
      if (Platform.OS === 'web') {
        await Print.printAsync({ html });
        return;
      }
      const { uri } = await Print.printToFileAsync({ html });
      const canShare = await Sharing.isAvailableAsync();
      if (canShare) {
        await Sharing.shareAsync(uri, {
          mimeType: 'application/pdf',
          dialogTitle: 'Share Doctor Report PDF',
        });
      } else {
        showAlert('PDF Ready', `Saved printable report to: ${uri}`);
      }
    } catch (err) {
      showAlert(
        'PDF Export Failed',
        err instanceof Error ? err.message : 'Unable to generate PDF report.'
      );
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.segmentWrap}>
        <Pressable
          onPress={() => setMode('report')}
          accessibilityRole="tab"
          accessibilityState={{ selected: mode === 'report' }}
          style={[styles.segmentBtn, mode === 'report' && styles.segmentBtnActive]}
        >
          <Ionicons
            name="document-text"
            size={22}
            color={mode === 'report' ? Colors.textOnDark : Colors.textPrimary}
          />
          <Text
            style={[styles.segmentText, mode === 'report' && styles.segmentTextActive]}
            allowFontScaling
          >
            Doctor Report
          </Text>
        </Pressable>

        <Pressable
          onPress={() => setMode('history')}
          accessibilityRole="tab"
          accessibilityState={{ selected: mode === 'history' }}
          style={[styles.segmentBtn, mode === 'history' && styles.segmentBtnActive]}
        >
          <Ionicons
            name="time"
            size={22}
            color={mode === 'history' ? Colors.textOnDark : Colors.textPrimary}
          />
          <Text
            style={[styles.segmentText, mode === 'history' && styles.segmentTextActive]}
            allowFontScaling
          >
            Dose History
          </Text>
        </Pressable>
      </View>

      {mode === 'report' ? (
        <ScrollView contentContainerStyle={styles.content}>
          <Text style={styles.pageTitle} allowFontScaling>
            Doctor Visit Summary
          </Text>
          <Text style={styles.helperText} allowFontScaling>
            Show this screen directly at your appointment or export a copy below.
          </Text>

          <View style={styles.rangeRow}>
            {(
              [
                { label: '7 Days', value: 7 },
                { label: '14 Days', value: 14 },
                { label: '30 Days', value: 30 },
                { label: 'All Time', value: null },
              ] as const
            ).map((opt) => (
              <Pressable
                key={String(opt.value)}
                onPress={() => setRangeDays(opt.value)}
                accessibilityRole="button"
                style={[styles.rangeChip, rangeDays === opt.value && styles.rangeChipActive]}
              >
                <Text
                  style={[
                    styles.rangeChipText,
                    rangeDays === opt.value && styles.rangeChipTextActive,
                  ]}
                  allowFontScaling
                >
                  {opt.label}
                </Text>
              </Pressable>
            ))}
          </View>

          <View style={styles.adherenceHero}>
            <Text style={styles.heroLabel} allowFontScaling>
              ADHERENCE RATE
            </Text>
            <Text style={styles.heroValue} allowFontScaling>
              {report.adherencePercent}%
            </Text>
            <Text style={styles.heroSub} allowFontScaling>
              {report.takenCount} taken out of{' '}
              {report.takenCount + report.missedCount + report.skippedCount} logged doses
            </Text>
          </View>

          <View style={styles.statsRow}>
            <View style={[styles.statCard, { borderColor: Colors.takenBorder }]}>
              <Text style={[styles.statValue, { color: Colors.taken }]} allowFontScaling>
                {report.takenCount}
              </Text>
              <Text style={styles.statLabel} allowFontScaling>
                Taken
              </Text>
            </View>
            <View style={[styles.statCard, { borderColor: Colors.dangerBorder }]}>
              <Text style={[styles.statValue, { color: Colors.danger }]} allowFontScaling>
                {report.missedCount}
              </Text>
              <Text style={styles.statLabel} allowFontScaling>
                Missed
              </Text>
            </View>
            <View style={[styles.statCard, { borderColor: Colors.skippedBorder }]}>
              <Text style={[styles.statValue, { color: Colors.skipped }]} allowFontScaling>
                {report.skippedCount}
              </Text>
              <Text style={styles.statLabel} allowFontScaling>
                Skipped
              </Text>
            </View>
          </View>

          <View style={styles.exportRow}>
            <AccessibleButton
              label="Share Text Summary"
              icon="share-social"
              variant="primary"
              onPress={handleShareTextSummary}
              style={{ flex: 1 }}
            />
            <AccessibleButton
              label="Export PDF"
              icon="print"
              variant="outline"
              onPress={handleExportPdf}
              style={{ flex: 1 }}
            />
          </View>

          <Text style={styles.sectionTitle} allowFontScaling>
            Current Medications ({report.activeMedications.length})
          </Text>
          {report.activeMedications.length === 0 ? (
            <Text style={styles.emptyMsg} allowFontScaling>
              No active medications recorded.
            </Text>
          ) : (
            report.activeMedications.map((med) => (
              <View key={med.id} style={styles.summaryCard}>
                <Text style={styles.summaryTitle} allowFontScaling>
                  {med.name} — {med.dosage}
                </Text>
                <Text style={styles.summarySub} allowFontScaling>
                  {formatScheduleSummary(med.schedule)}
                </Text>
                <Text style={styles.summaryMeta} allowFontScaling>
                  Remaining: {med.totalPills} pills
                  {med.patientLabel ? ` • For ${med.patientLabel}` : ''}
                </Text>
              </View>
            ))
          )}

          <Text style={styles.sectionTitle} allowFontScaling>
            Recent Dose History
          </Text>
          {report.recentHistory.length === 0 ? (
            <Text style={styles.emptyMsg} allowFontScaling>
              No doses logged during this period.
            </Text>
          ) : (
            report.recentHistory.slice(0, 15).map((item) => (
              <HistoryRow key={item.id} item={item} />
            ))
          )}
        </ScrollView>
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          <Text style={styles.pageTitle} allowFontScaling>
            Complete Dose History
          </Text>

          <View style={styles.rangeRow}>
            {(['all', 'taken', 'missed', 'skipped', 'pending'] as const).map((status) => (
              <Pressable
                key={status}
                onPress={() => setHistoryFilter(status)}
                accessibilityRole="button"
                style={[styles.rangeChip, historyFilter === status && styles.rangeChipActive]}
              >
                <Text
                  style={[
                    styles.rangeChipText,
                    historyFilter === status && styles.rangeChipTextActive,
                  ]}
                  allowFontScaling
                >
                  {status.toUpperCase()}
                </Text>
              </Pressable>
            ))}
          </View>

          {filteredHistory.length === 0 ? (
            <Text style={styles.emptyMsg} allowFontScaling>
              No matching dose entries found.
            </Text>
          ) : (
            filteredHistory.map((item) => <HistoryRow key={item.id} item={item} />)
          )}
        </ScrollView>
      )}
    </View>
  );
};

const HistoryRow: React.FC<{ item: DoseEvent }> = ({ item }) => {
  const dateObj = new Date(item.scheduledAt);
  const dateStr = dateObj.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
  const timeStr = formatTime12h(dateObj);

  const colorMap: Record<DoseStatus, string> = {
    taken: Colors.taken,
    missed: Colors.danger,
    skipped: Colors.skipped,
    snoozed: Colors.snooze,
    pending: Colors.primary,
  };

  return (
    <View style={styles.historyRow}>
      <View style={{ flex: 1 }}>
        <Text style={styles.historyMed} allowFontScaling>
          {item.medicationName} ({item.dosage})
        </Text>
        <Text style={styles.historyWhen} allowFontScaling>
          {dateStr} at {timeStr}
          {item.actedAt ? ` • Logged ${formatTime12h(item.actedAt)}` : ''}
        </Text>
      </View>
      <Text style={[styles.historyStatus, { color: colorMap[item.status] }]} allowFontScaling>
        {item.status.toUpperCase()}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  segmentWrap: {
    flexDirection: 'row',
    padding: Spacing.sm,
    gap: Spacing.sm,
    backgroundColor: Colors.surface,
    borderBottomWidth: 2,
    borderBottomColor: Colors.border,
  },
  segmentBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: Spacing.touchTargetMin,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: Colors.borderStrong,
    backgroundColor: Colors.surfaceSubtle,
  },
  segmentBtnActive: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primaryBorder,
  },
  segmentText: {
    fontSize: Typography.body,
    fontWeight: '800',
    color: Colors.textPrimary,
  },
  segmentTextActive: { color: Colors.textOnDark },
  content: { padding: Spacing.md, paddingBottom: 40 },
  pageTitle: { fontSize: Typography.pageTitle, fontWeight: '800', color: Colors.textPrimary },
  helperText: {
    fontSize: Typography.body,
    color: Colors.textSecondary,
    marginTop: 4,
    marginBottom: Spacing.md,
  },
  rangeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: Spacing.md },
  rangeChip: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    minHeight: 46,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: Colors.borderStrong,
    backgroundColor: Colors.surface,
    justifyContent: 'center',
  },
  rangeChipActive: { backgroundColor: Colors.primary, borderColor: Colors.primaryBorder },
  rangeChipText: { fontSize: 15, fontWeight: '800', color: Colors.textPrimary },
  rangeChipTextActive: { color: Colors.textOnDark },
  adherenceHero: {
    backgroundColor: Colors.primaryLight,
    borderWidth: 2,
    borderColor: Colors.primaryBorder,
    borderRadius: Spacing.borderRadius,
    padding: Spacing.md,
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  heroLabel: { fontSize: 14, fontWeight: '800', color: Colors.primary, letterSpacing: 1 },
  heroValue: { fontSize: 44, fontWeight: '900', color: Colors.textPrimary, marginVertical: 4 },
  heroSub: { fontSize: Typography.body, fontWeight: '600', color: Colors.textSecondary },
  statsRow: { flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.md },
  statCard: {
    flex: 1,
    backgroundColor: Colors.surface,
    borderWidth: 2,
    borderRadius: Spacing.borderRadius,
    padding: Spacing.sm,
    alignItems: 'center',
  },
  statValue: { fontSize: Typography.statValue, fontWeight: '900' },
  statLabel: { fontSize: Typography.caption, fontWeight: '700', color: Colors.textPrimary },
  exportRow: { flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.lg },
  sectionTitle: {
    fontSize: Typography.sectionTitle,
    fontWeight: '800',
    color: Colors.textPrimary,
    marginBottom: Spacing.sm,
    marginTop: Spacing.sm,
  },
  summaryCard: {
    backgroundColor: Colors.surface,
    borderWidth: 2,
    borderColor: Colors.border,
    borderRadius: 12,
    padding: Spacing.md,
    marginBottom: Spacing.sm,
  },
  summaryTitle: { fontSize: Typography.bodyLarge, fontWeight: '800', color: Colors.textPrimary },
  summarySub: { fontSize: Typography.body, fontWeight: '600', color: Colors.primary, marginTop: 2 },
  summaryMeta: { fontSize: Typography.caption, color: Colors.textSecondary, marginTop: 4 },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Colors.surface,
    borderWidth: 2,
    borderColor: Colors.border,
    borderRadius: 12,
    padding: Spacing.md,
    marginBottom: Spacing.sm,
    gap: 8,
  },
  historyMed: { fontSize: Typography.body, fontWeight: '800', color: Colors.textPrimary },
  historyWhen: { fontSize: Typography.caption, color: Colors.textSecondary, marginTop: 2 },
  historyStatus: { fontSize: 15, fontWeight: '900' },
  emptyMsg: { fontSize: Typography.bodyLarge, color: Colors.textSecondary, marginVertical: 12 },
});
