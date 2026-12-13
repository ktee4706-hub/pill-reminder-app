import React, { createContext, useCallback, useContext, useState } from 'react';
import { ConfirmModal, DialogRequest } from '../components/ConfirmModal';

interface DialogContextValue {
  showAlert: (title: string, message: string) => void;
  showConfirm: (options: {
    title: string;
    message: string;
    confirmLabel?: string;
    cancelLabel?: string;
    destructive?: boolean;
    onConfirm: () => void | Promise<void>;
  }) => void;
}

const DialogContext = createContext<DialogContextValue>({
  showAlert: () => undefined,
  showConfirm: () => undefined,
});

export const DialogProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [dialog, setDialog] = useState<DialogRequest | null>(null);
  const [busy, setBusy] = useState(false);

  const showAlert = useCallback((title: string, message: string) => {
    setBusy(false);
    setDialog({ title, message, mode: 'alert' });
  }, []);

  const showConfirm = useCallback(
    (options: {
      title: string;
      message: string;
      confirmLabel?: string;
      cancelLabel?: string;
      destructive?: boolean;
      onConfirm: () => void | Promise<void>;
    }) => {
      setBusy(false);
      setDialog({
        title: options.title,
        message: options.message,
        mode: 'confirm',
        confirmLabel: options.confirmLabel,
        cancelLabel: options.cancelLabel,
        destructive: options.destructive,
        onConfirm: options.onConfirm,
      });
    },
    []
  );

  const handleClose = useCallback(() => {
    if (busy) return;
    setDialog(null);
  }, [busy]);

  const handleConfirmPress = useCallback(async () => {
    if (!dialog?.onConfirm) {
      setDialog(null);
      return;
    }
    try {
      setBusy(true);
      await dialog.onConfirm();
      setDialog(null);
    } finally {
      setBusy(false);
    }
  }, [dialog]);

  return (
    <DialogContext.Provider value={{ showAlert, showConfirm }}>
      {children}
      <ConfirmModal
        dialog={dialog}
        busy={busy}
        onClose={handleClose}
        onConfirmPress={handleConfirmPress}
      />
    </DialogContext.Provider>
  );
};

export function useDialog(): DialogContextValue {
  return useContext(DialogContext);
}
