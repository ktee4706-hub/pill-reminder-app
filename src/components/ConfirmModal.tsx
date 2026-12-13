import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Modal, StyleSheet, Text, View } from 'react-native';
import { Colors, Spacing, Typography } from '../theme/accessibility';
import { AccessibleButton } from './AccessibleButton';

export interface DialogRequest {
  title: string;
  message: string;
  mode: 'alert' | 'confirm';
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm?: () => void | Promise<void>;
}

interface Props {
  dialog: DialogRequest | null;
  busy?: boolean;
  onClose: () => void;
  onConfirmPress: () => void;
}

export const ConfirmModal: React.FC<Props> = ({
  dialog,
  busy = false,
  onClose,
  onConfirmPress,
}) => {
  if (!dialog) return null;

  const isConfirm = dialog.mode === 'confirm';
  const isDestructive = Boolean(dialog.destructive);

  return (
    <Modal visible animationType="fade" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.card} accessible accessibilityRole="alert">
          <View
            style={[
              styles.iconWrap,
              isDestructive ? styles.iconDanger : styles.iconPrimary,
            ]}
          >
            <Ionicons
              name={isDestructive ? 'trash' : isConfirm ? 'help-circle' : 'information-circle'}
              size={38}
              color={Colors.textOnDark}
            />
          </View>

          <Text style={styles.title} allowFontScaling>
            {dialog.title}
          </Text>
          <Text style={styles.message} allowFontScaling>
            {dialog.message}
          </Text>

          <View style={styles.actions}>
            {isConfirm ? (
              <>
                <AccessibleButton
                  label={dialog.cancelLabel || 'Cancel'}
                  variant="outline"
                  disabled={busy}
                  onPress={onClose}
                  style={styles.btn}
                />
                <AccessibleButton
                  label={busy ? 'Working...' : dialog.confirmLabel || 'Confirm'}
                  icon={isDestructive ? 'trash' : 'checkmark-circle'}
                  variant={isDestructive ? 'danger' : 'primary'}
                  disabled={busy}
                  onPress={onConfirmPress}
                  style={styles.btn}
                />
              </>
            ) : (
              <AccessibleButton
                label={dialog.confirmLabel || 'OK'}
                variant="primary"
                onPress={onClose}
                style={styles.fullBtn}
              />
            )}
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.md,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: Colors.surface,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: Colors.borderStrong,
    padding: Spacing.lg,
    alignItems: 'center',
  },
  iconWrap: {
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.sm,
  },
  iconPrimary: {
    backgroundColor: Colors.primary,
  },
  iconDanger: {
    backgroundColor: Colors.danger,
  },
  title: {
    fontSize: Typography.sectionTitle,
    fontWeight: '800',
    color: Colors.textPrimary,
    textAlign: 'center',
  },
  message: {
    fontSize: Typography.bodyLarge,
    color: Colors.textSecondary,
    textAlign: 'center',
    marginTop: 8,
    marginBottom: Spacing.lg,
    lineHeight: 26,
  },
  actions: {
    width: '100%',
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  btn: {
    flex: 1,
  },
  fullBtn: {
    width: '100%',
  },
});
