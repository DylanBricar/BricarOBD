import { X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";

interface ToastProps {
  message: string;
  type: "success" | "error";
  onDismiss: () => void;
}

export function Toast({ message, type, onDismiss }: ToastProps) {
  const { t } = useTranslation();

  return (
    <div role={type === "error" ? "alert" : "status"} className={cn(
      "fixed bottom-10 right-4 left-4 sm:left-auto max-w-md px-4 py-3 rounded-lg shadow-lg flex items-start gap-3 animate-slide-in z-50",
      type === "success" ? "bg-emerald-700 text-white" : "bg-red-700 text-white"
    )}>
      <p className="text-xs flex-1 leading-relaxed break-words">{message}</p>
      <button onClick={onDismiss} className="-my-1.5 -mr-2 flex-shrink-0 p-2 hover:opacity-70" aria-label={t("common.close")}>
        <X size={14} />
      </button>
    </div>
  );
}
