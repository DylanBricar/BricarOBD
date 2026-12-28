import { AlertTriangle } from "lucide-react";
import Dialog from "@/components/Dialog";

interface ConfirmDialogProps {
  command: string;
  ecuAddress: string;
  onCancel: () => void;
  onConfirm: () => void;
  t: (key: string) => string;
}

export default function ConfirmDialog({ command, ecuAddress, onCancel, onConfirm, t }: ConfirmDialogProps) {
  return (
    <Dialog role="alertdialog" labelledBy="advanced-confirm-title" onClose={onCancel}>
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-1 flex-shrink-0 text-obd-warning" size={20} aria-hidden="true" />
        <div>
          <h3 id="advanced-confirm-title" className="font-semibold text-obd-text">{t("advanced.confirmDialog.title")}</h3>
          <p className="mt-1 text-sm text-obd-text-secondary">{t("advanced.confirmDialog.message")}</p>
          <p className="mt-2 font-mono text-sm text-obd-accent">{command} → {ecuAddress}</p>
        </div>
      </div>
      <div className="flex justify-end gap-3">
        <button onClick={onCancel} className="btn-ghost">{t("advanced.confirmDialog.cancel")}</button>
        <button onClick={onConfirm} className="btn-accent">{t("advanced.send")}</button>
      </div>
    </Dialog>
  );
}
