import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { CloudSyncState } from '../services/supabaseSync';
import { Colors, Spacing, Typography } from '../theme/accessibility';
import { GoogleAuthProfile } from '../types/models';

interface Props {
  googleUser: GoogleAuthProfile | null;
  cloudSync?: CloudSyncState;
}

export const OfflineStatusBanner: React.FC<Props> = ({ googleUser, cloudSync }) => {
  let syncSummary = '';
  if (cloudSync) {
    if (cloudSync.status === 'synced') {
      syncSummary = ' • Cloud Synced';
    } else if (cloudSync.status === 'syncing') {
      syncSummary = ' • Syncing...';
    } else if (cloudSync.status === 'error') {
      syncSummary = ' • Cloud Sync Issue (see Alerts)';
    } else if (cloudSync.status === 'unconfigured') {
      syncSummary = ' • Cloud Sync Not Configured';
    }
  }

  return (
    <View
      style={styles.banner}
      accessible
      accessibilityRole="text"
      accessibilityLabel="Offline ready. Encrypted on-device storage active. Reminders work without internet."
    >
      <View style={styles.row}>
        <Ionicons name="shield-checkmark" size={24} color={Colors.offlineText} />
        <View style={styles.textWrap}>
          <Text style={styles.title} allowFontScaling>
            100% Offline Ready • Encrypted On-Device
          </Text>
          <Text style={styles.subtitle} allowFontScaling>
            Alarms, dose logs & refills work without internet
            {googleUser ? ` • ${googleUser.email}` : ''}
            {syncSummary}
          </Text>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  banner: {
    backgroundColor: Colors.offlineBg,
    borderBottomWidth: 2,
    borderBottomColor: Colors.offlineBorder,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  textWrap: {
    flex: 1,
  },
  title: {
    color: Colors.offlineText,
    fontSize: Typography.caption,
    fontWeight: '700',
  },
  subtitle: {
    color: Colors.textSecondary,
    fontSize: 13,
    marginTop: 2,
  },
});
