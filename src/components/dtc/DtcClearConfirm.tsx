import { AlertTriangle } from "lucide-react";
import Dialog from "@/components/Dialog";

interface DtcClearConfirmProps {
  t: (key: string) => string;
  onConfirm: () => void;
  onCancel: () => void;
}

export default function DtcClearConfirm({ t, onConfirm, onCancel }: DtcClearConfirmProps) {
  return (
    <Dialog role="alertdialog" labelledBy="dtc-confirm-title" onClose={onCancel}>
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-full bg-obd-danger/20 flex items-center justify-center">
          <AlertTriangle className="text-obd-danger" size={20} aria-hidden="true" />
        </div>
        <h3 id="dtc-confirm-title" className="text-lg font-semibold">{t("dtc.confirmClear")}</h3>
      </div>
      <p className="text-sm text-obd-text-secondary">{t("dtc.confirmClearMsg")}</p>
      <div className="flex gap-3 justify-end">
        <button onClick={onCancel} className="btn-ghost">
          {t("common.cancel")}
        </button>
        <button onClick={onConfirm} className="btn-danger">
          {t("dtc.clearAll")}
        </button>
      </div>
    </Dialog>
  );
}
