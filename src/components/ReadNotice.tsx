import { AlertTriangle } from "lucide-react";
import { useTranslation } from "react-i18next";

/** Says that the last read failed, so that an old or empty list is not taken for a result. */
export default function ReadNotice({ error }: { error?: string }) {
  const { t } = useTranslation();
  return (
    <div role="alert" className="flex items-start gap-3 rounded-lg border border-obd-danger/30 bg-obd-danger/10 p-3">
      <AlertTriangle size={16} className="mt-0.5 flex-shrink-0 text-obd-danger" aria-hidden="true" />
      <div className="text-xs text-obd-danger">
        <p className="font-semibold">{t("common.readFailed")}</p>
        {error && <p className="mt-0.5 break-words">{error}</p>}
      </div>
    </div>
  );
}
