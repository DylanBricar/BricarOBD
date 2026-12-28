import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { useTranslation } from "react-i18next";
import { Wrench, AlertTriangle, Send, RefreshCw, Lock } from "lucide-react";
import AdvancedConsole, { type ConsoleResponse } from "@/components/advanced/AdvancedConsole";
import ConfirmDialog from "@/components/advanced/ConfirmDialog";
import { ECU_ADDRESSES, LOCKED_OPERATIONS } from "@/components/advanced/constants";
import { isCommandBlocked, isEcuAddress } from "@/components/advanced/utils";

const MAX_RESPONSES = 200;

export default function Advanced() {
  const { t, i18n } = useTranslation();
  const [responses, setResponses] = useState<ConsoleResponse[]>([]);
  const [rawCommand, setRawCommand] = useState("");
  const [pendingCommand, setPendingCommand] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [ecuChoice, setEcuChoice] = useState("0x7E0");
  const [customAddress, setCustomAddress] = useState("");
  const isCustom = ecuChoice === "custom";
  const ecuAddress = isCustom ? customAddress.trim() : ecuChoice;
  const hasBadAddress = !isEcuAddress(ecuAddress);
  const isBlocked = isCommandBlocked(rawCommand);
  const canSend = rawCommand.trim() !== "" && !isBlocked && !hasBadAddress && !isSending;

  const send = async (command: string) => {
    setPendingCommand(null);
    setIsSending(true);
    const time = new Date().toLocaleTimeString(i18n.language === "fr" ? "fr-FR" : "en-US");
    const log = (res: string, isError: boolean) =>
      setResponses((previous) => [{ cmd: `${ecuAddress} ${command}`, res, time, isError }, ...previous].slice(0, MAX_RESPONSES));
    try {
      log(await invoke<string>("send_raw_command", { ecuAddress, command }), false);
      setRawCommand("");
    } catch (e) {
      log(String(e), true);
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="flex min-h-full flex-col space-y-4 p-4 animate-slide-in md:h-full md:p-6">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-obd-danger/20 bg-obd-danger/10">
          <Wrench className="text-obd-danger" size={20} aria-hidden="true" />
        </div>
        <div>
          <h2 className="text-lg font-semibold">{t("advanced.title")}</h2>
          <p className="text-xs text-obd-text-muted">{t("advanced.subtitle")}</p>
        </div>
      </div>

      <div className="flex items-start gap-3 rounded-xl border border-obd-warning/20 bg-obd-warning/5 p-4">
        <AlertTriangle className="mt-0.5 flex-shrink-0 text-obd-warning" size={18} aria-hidden="true" />
        <p className="text-xs leading-relaxed text-obd-warning">{t("advanced.warning")}</p>
      </div>

      <div className="flex flex-1 flex-col gap-4 md:min-h-0 md:flex-row md:gap-6">
        <div className="flex-1 space-y-4 md:overflow-y-auto">
          <form
            className="glass-card space-y-3 p-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (canSend) setPendingCommand(rawCommand.trim());
            }}
          >
            <h3 className="text-sm font-semibold text-obd-text">{t("advanced.command")}</h3>
            <div className="space-y-1.5">
              <label htmlFor="ecu-address" className="text-xs text-obd-text-muted">{t("advanced.ecuAddress")}</label>
              <select id="ecu-address" value={ecuChoice} onChange={(e) => setEcuChoice(e.target.value)} className="input-field">
                {ECU_ADDRESSES.map(({ address, labelKey }) => (
                  <option key={address} value={address}>{address} ({t(labelKey)})</option>
                ))}
                <option value="custom">{t("advanced.ecuCustom")}</option>
              </select>
              {isCustom && (
                <input
                  value={customAddress}
                  onChange={(e) => setCustomAddress(e.target.value)}
                  placeholder="0x7E0"
                  aria-label={t("advanced.ecuAddress")}
                  aria-invalid={customAddress !== "" && hasBadAddress}
                  className="input-field font-mono"
                />
              )}
              {isCustom && customAddress !== "" && hasBadAddress && (
                <p className="text-xs text-obd-danger">{t("advanced.invalidAddress")}</p>
              )}
            </div>
            <div className="space-y-1.5">
              <label htmlFor="raw-command" className="text-xs text-obd-text-muted">{t("advanced.commandHint")}</label>
              <input
                id="raw-command"
                type="text"
                value={rawCommand}
                onChange={(e) => setRawCommand(e.target.value)}
                placeholder="22 F1 90"
                autoComplete="off"
                aria-invalid={isBlocked}
                aria-describedby={isBlocked ? "raw-command-blocked" : undefined}
                className="input-field font-mono"
              />
              {isBlocked && (
                <p id="raw-command-blocked" role="alert" className="flex items-start gap-2 text-xs text-obd-danger">
                  <Lock size={14} className="mt-0.5 flex-shrink-0" aria-hidden="true" />
                  {t("advanced.blockedCommand")}
                </p>
              )}
            </div>
            <button
              type="submit"
              disabled={!canSend}
              className="btn-accent-solid flex w-full items-center justify-center gap-1.5 text-xs disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isSending ? <RefreshCw size={12} className="animate-spin" aria-hidden="true" /> : <Send size={12} aria-hidden="true" />}
              {t("advanced.send")}
            </button>
          </form>

          <section className="glass-card space-y-3 p-4">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-obd-text">
              <Lock size={14} className="text-obd-text-muted" aria-hidden="true" />
              {t("advanced.lockedTitle")}
            </h3>
            <p className="text-xs leading-relaxed text-obd-text-secondary">{t("advanced.profileRequired")}</p>
            <ul className="space-y-2">
              {LOCKED_OPERATIONS.map((key) => (
                <li key={key} className="border-t border-obd-border/30 pt-2">
                  <p className="text-sm text-obd-text-secondary">{t(`advanced.op.${key}`)}</p>
                  <p className="text-xs text-obd-text-muted">{t(`advanced.op.${key}Desc`)}</p>
                </li>
              ))}
            </ul>
          </section>
        </div>
        <AdvancedConsole responses={responses} t={t} />
      </div>

      {pendingCommand !== null && (
        <ConfirmDialog
          command={pendingCommand}
          ecuAddress={ecuAddress}
          onCancel={() => setPendingCommand(null)}
          onConfirm={() => void send(pendingCommand)}
          t={t}
        />
      )}
    </div>
  );
}
