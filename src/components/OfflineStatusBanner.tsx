import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Colors, Spacing, Typography } from '../theme/accessibility';
import { GoogleAuthProfile } from '../types/models';

interface Props {
  googleUser: GoogleAuthProfile | null;
}

export const OfflineStatusBanner: React.FC<Props> = ({ googleUser }) => {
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
            {googleUser ? ` • Signed in: ${googleUser.email}` : ''}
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
