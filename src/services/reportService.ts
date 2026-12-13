import { DoctorReportSummary, DoseEvent, Medication } from '../types/models';
import { computeLowStockAlerts } from './doseEngine';
import { formatScheduleSummary } from './scheduler';

export function buildDoctorReportSummary(
  medications: Medication[],
  doseEvents: DoseEvent[],
  rangeDays: number | null,
  now: Date = new Date(),
  patientName?: string
): DoctorReportSummary {
  const cutoffMs =
    rangeDays !== null ? now.getTime() - rangeDays * 24 * 3600_000 : Number.NEGATIVE_INFINITY;

  const filteredEvents = doseEvents.filter((event) => {
    const schedMs = new Date(event.scheduledAt).getTime();
    return schedMs >= cutoffMs && schedMs <= now.getTime();
  });

  let takenCount = 0;
  let missedCount = 0;
  let skippedCount = 0;
  let pendingCount = 0;

  for (const event of filteredEvents) {
    if (event.status === 'taken') takenCount += 1;
    else if (event.status === 'missed') missedCount += 1;
    else if (event.status === 'skipped') skippedCount += 1;
    else pendingCount += 1;
  }

  const resolvedTotal = takenCount + missedCount + skippedCount;
  const adherencePercent =
    resolvedTotal > 0 ? Math.round((takenCount / resolvedTotal) * 100) : 100;

  const activeMedications = medications.filter((m) => m.isActive);
  const lowStockAlerts = computeLowStockAlerts(medications);

  const recentHistory = [...filteredEvents]
    .sort((a, b) => new Date(b.scheduledAt).getTime() - new Date(a.scheduledAt).getTime())
    .slice(0, 50);

  return {
    generatedAt: now.toISOString(),
    rangeDays,
    patientName,
    adherencePercent,
    takenCount,
    missedCount,
    skippedCount,
    pendingCount,
    activeMedications,
    lowStockAlerts,
    recentHistory,
  };
}

export function formatDoctorReportText(report: DoctorReportSummary): string {
  const rangeLabel = report.rangeDays ? `Last ${report.rangeDays} days` : 'All recorded history';
  const generatedDate = new Date(report.generatedAt).toLocaleString();

  const lines: string[] = [
    'PILL REMINDER — DOCTOR VISIT SUMMARY',
    `Generated: ${generatedDate}`,
    `Period: ${rangeLabel}`,
  ];

  if (report.patientName) {
    lines.push(`Patient / Profile: ${report.patientName}`);
  }

  lines.push(
    '',
    'ADHERENCE SUMMARY',
    `Adherence Rate: ${report.adherencePercent}%`,
    `Taken: ${report.takenCount} | Missed: ${report.missedCount} | Skipped: ${report.skippedCount}`,
    '',
    'CURRENT MEDICATIONS'
  );

  if (report.activeMedications.length === 0) {
    lines.push('- No active medications recorded');
  } else {
    for (const med of report.activeMedications) {
      const patientTag = med.patientLabel ? ` [${med.patientLabel}]` : '';
      lines.push(
        `- ${med.name} (${med.dosage})${patientTag}: ${formatScheduleSummary(med.schedule)} — ${med.totalPills} pills left`
      );
    }
  }

  if (report.lowStockAlerts.length > 0) {
    lines.push('', 'LOW-STOCK / REFILL NEEDED');
    for (const alert of report.lowStockAlerts) {
      lines.push(
        `- ${alert.medicationName}: ${alert.remainingPills} pills remaining (threshold: ${alert.lowStockThreshold})`
      );
    }
  }

  lines.push('', 'RECENT DOSE HISTORY (MOST RECENT 20)');
  if (report.recentHistory.length === 0) {
    lines.push('- No doses logged in this period');
  } else {
    for (const item of report.recentHistory.slice(0, 20)) {
      const when = new Date(item.scheduledAt).toLocaleString();
      lines.push(`- ${when} | ${item.medicationName} (${item.dosage}) — ${item.status.toUpperCase()}`);
    }
  }

  return lines.join('\n');
}

export function formatDoctorReportHtml(report: DoctorReportSummary): string {
  const escapeHtml = (value: string) =>
    value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const rangeLabel = report.rangeDays ? `Last ${report.rangeDays} days` : 'All recorded history';

  const medRows = report.activeMedications
    .map(
      (m) => `
      <tr>
        <td><strong>${escapeHtml(m.name)}</strong>${m.patientLabel ? ` (${escapeHtml(m.patientLabel)})` : ''}</td>
        <td>${escapeHtml(m.dosage)}</td>
        <td>${escapeHtml(formatScheduleSummary(m.schedule))}</td>
        <td>${m.totalPills} pills</td>
      </tr>`
    )
    .join('');

  const historyRows = report.recentHistory
    .slice(0, 30)
    .map(
      (h) => `
      <tr>
        <td>${escapeHtml(new Date(h.scheduledAt).toLocaleString())}</td>
        <td>${escapeHtml(h.medicationName)} (${escapeHtml(h.dosage)})</td>
        <td><strong>${escapeHtml(h.status.toUpperCase())}</strong></td>
      </tr>`
    )
    .join('');

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Pill Reminder Doctor Report</title>
  <style>
    body { font-family: -apple-system, Arial, sans-serif; color: #0F172A; padding: 24px; line-height: 1.45; }
    h1 { font-size: 22px; margin-bottom: 4px; }
    .meta { color: #334155; font-size: 14px; margin-bottom: 18px; }
    .stats { display: flex; gap: 12px; margin-bottom: 20px; }
    .stat { border: 1px solid #CBD5E1; border-radius: 8px; padding: 12px 16px; min-width: 110px; }
    .stat-val { font-size: 26px; font-weight: 700; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; margin-bottom: 20px; }
    th, td { border: 1px solid #CBD5E1; padding: 8px 10px; text-align: left; font-size: 14px; }
    th { background: #F1F5F9; }
  </style>
</head>
<body>
  <h1>Pill Reminder — Doctor Visit Report</h1>
  <div class="meta">
    Generated: ${escapeHtml(new Date(report.generatedAt).toLocaleString())} &bull; Period: ${escapeHtml(rangeLabel)}
    ${report.patientName ? `&bull; Profile: ${escapeHtml(report.patientName)}` : ''}
  </div>
  <div class="stats">
    <div class="stat"><div class="stat-val">${report.adherencePercent}%</div><div>Adherence</div></div>
    <div class="stat"><div class="stat-val">${report.takenCount}</div><div>Taken</div></div>
    <div class="stat"><div class="stat-val">${report.missedCount}</div><div>Missed</div></div>
    <div class="stat"><div class="stat-val">${report.skippedCount}</div><div>Skipped</div></div>
  </div>
  <h2>Current Medications</h2>
  <table>
    <thead><tr><th>Medication</th><th>Dosage</th><th>Schedule</th><th>Remaining</th></tr></thead>
    <tbody>${medRows || '<tr><td colspan="4">No active medications</td></tr>'}</tbody>
  </table>
  <h2>Recent Dose History</h2>
  <table>
    <thead><tr><th>Scheduled Time</th><th>Medication</th><th>Status</th></tr></thead>
    <tbody>${historyRows || '<tr><td colspan="3">No doses recorded</td></tr>'}</tbody>
  </table>
</body>
</html>`;
}
