import { useState, useEffect, useCallback, memo } from "react";
import { useTranslation } from "react-i18next";
import {
  Plug,
  LayoutDashboard,
  Activity,
  AlertTriangle,
  Cpu,
  MonitorCheck,
  Clock,
  Wrench,
  Globe,
  Terminal,
  Menu,
  X,
  Sun,
  Moon,
  Monitor,
  Lock,
  Loader2,
} from "lucide-react";
import type { LucideProps } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ConnectionStatus } from "@/stores/connection";
import { useThemeStore, type ThemeMode } from "@/stores/theme";

interface SidebarProps {
  activePage: string;
  onNavigate: (page: string) => void;
  connectionStatus: ConnectionStatus;
  canNavigate: boolean;
  discoveryProgress: number;
  hasVin: boolean;
  onToggleDevConsole?: () => void;
  dtcCount?: number;
}

interface NavItem {
  id: string;
  icon: React.ForwardRefExoticComponent<Omit<LucideProps, "ref"> & React.RefAttributes<SVGSVGElement>>;
  labelKey: string;
  danger?: boolean;
}

const navItems: NavItem[] = [
  { id: "connection", icon: Plug, labelKey: "nav.connection" },
  { id: "dashboard", icon: LayoutDashboard, labelKey: "nav.dashboard" },
  { id: "liveData", icon: Activity, labelKey: "nav.liveData" },
  { id: "dtc", icon: AlertTriangle, labelKey: "nav.dtc" },
  { id: "ecuInfo", icon: Cpu, labelKey: "nav.ecuInfo" },
  { id: "monitors", icon: MonitorCheck, labelKey: "nav.monitors" },
  { id: "history", icon: Clock, labelKey: "nav.history" },
];

const advancedItems: NavItem[] = [
  { id: "advanced", icon: Wrench, labelKey: "nav.advanced", danger: true },
];

const NavItemButton = memo(function NavItemButton({
  item,
  isActive,
  isDisabled,
  onClick,
  badge,
}: {
  item: NavItem;
  isActive: boolean;
  isDisabled: boolean;
  onClick: () => void;
  badge?: number;
}) {
  const { t } = useTranslation();
  const Icon = item.icon;

  return (
    <button
      key={item.id}
      onClick={onClick}
      disabled={isDisabled}
      aria-current={isActive ? "page" : undefined}
      className={cn(
        "relative",
        item.danger
          ? isActive
            ? "nav-item-danger-active"
            : "nav-item-danger"
          : isActive
          ? "nav-item-active"
          : "nav-item",
        isDisabled && "opacity-50 cursor-not-allowed hover:bg-transparent"
      )}
    >
      <Icon size={18} strokeWidth={1.8} />
      <span>{t(item.labelKey)}</span>
      {badge !== undefined && badge > 0 && (
        <span className="ml-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-obd-danger px-1 text-xs font-bold text-obd-bg">
          {badge}
        </span>
      )}
    </button>
  );
});

const NavItemsSection = memo(function NavItemsSection({
  items,
  sectionLabelKey,
  activePage,
  isConnected,
  onNavigate,
  dtcCount,
}: {
  items: NavItem[];
  sectionLabelKey: string;
  activePage: string;
  isConnected: boolean;
  onNavigate: (page: string) => void;
  dtcCount?: number;
}) {
  const { t } = useTranslation();

  return (
    <div>
      <p className="px-3 py-1.5 text-xs font-semibold text-obd-text-muted">
        {t(sectionLabelKey)}
      </p>
      {items.map((item) => {
        const isActive = activePage === item.id;
        const isDisabled =
          item.id === "connection" ? false : !isConnected;

        return (
          <NavItemButton
            key={item.id}
            item={item}
            isActive={isActive}
            isDisabled={isDisabled}
            onClick={() => !isDisabled && onNavigate(item.id)}
            badge={item.id === "dtc" ? dtcCount : undefined}
          />
        );
      })}
    </div>
  );
});

export default function Sidebar({ activePage, onNavigate, connectionStatus, canNavigate, discoveryProgress, hasVin, onToggleDevConsole, dtcCount }: SidebarProps) {
  const { t, i18n } = useTranslation();
  const isReallyConnected = connectionStatus === "connected" || connectionStatus === "demo";
  const isConnected = canNavigate;
  const showVinWarning = isReallyConnected && !canNavigate;
  const [mobileOpen, setMobileOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(window.innerWidth < 768);

  useEffect(() => {
    const handleResize = () => {
      setIsMobile(prev => {
        const next = window.innerWidth < 768;
        return prev === next ? prev : next;
      });
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  useEffect(() => {
    if (!mobileOpen) return;
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    document.addEventListener("keydown", handleEscape);
    return () => document.removeEventListener("keydown", handleEscape);
  }, [mobileOpen]);

  const toggleLanguage = () => {
    i18n.changeLanguage(i18n.language?.startsWith("fr") ? "en" : "fr");
  };

  const { mode: themeMode, setThemeMode } = useThemeStore();

  const cycleTheme = () => {
    const order: ThemeMode[] = ["system", "dark", "light"];
    const next = order[(order.indexOf(themeMode) + 1) % order.length];
    setThemeMode(next);
  };

  const ThemeIcon = themeMode === "system" ? Monitor : themeMode === "dark" ? Moon : Sun;

  const handleNavigate = useCallback((page: string) => {
    onNavigate(page);
    if (isMobile) setMobileOpen(false);
  }, [onNavigate, isMobile]);

  const sidebarContent = (
    <>
      {/* Logo */}
      <div className="px-2 py-3 border-b border-obd-border/30 flex justify-center">
        <svg width="160" height="40" viewBox="0 0 160 40" className="text-obd-text" role="img" aria-label="BricarOBD">
          <text x="8" y="28" fontSize="24" fontWeight="bold">
            <tspan fill="currentColor">Bricar</tspan>
            <tspan className="fill-obd-accent">OBD</tspan>
          </text>
        </svg>
      </div>

      {/* Main Nav */}
      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        <NavItemsSection
          items={navItems}
          sectionLabelKey="nav.principal"
          activePage={activePage}
          isConnected={isConnected}
          onNavigate={handleNavigate}
          dtcCount={dtcCount}
        />

        {showVinWarning && !hasVin && (
          <div className="mx-1 mt-2 flex items-start gap-2 rounded-lg bg-obd-danger/10 border border-obd-danger/30 px-2.5 py-2">
            <Lock className="w-3.5 h-3.5 text-obd-danger mt-0.5 flex-shrink-0" />
            <p className="text-xs text-obd-danger leading-relaxed">{t("nav.tabsLocked")}</p>
          </div>
        )}

        {showVinWarning && hasVin && (
          <div className="mx-1 mt-2 flex flex-col gap-1.5 rounded-lg bg-obd-accent/10 border border-obd-accent/30 px-2.5 py-2">
            <div className="flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 text-obd-accent flex-shrink-0 animate-spin" />
              <p className="text-xs text-obd-accent leading-relaxed">{t("nav.tabsLockedDiscovery")}</p>
            </div>
            <div className="w-full h-1.5 bg-obd-border/30 rounded-full overflow-hidden">
              <div className="h-full bg-obd-accent rounded-full transition-[width] duration-500" style={{ width: `${discoveryProgress}%` }} />
            </div>
          </div>
        )}

        <div className="pt-3">
          <NavItemsSection
            items={advancedItems}
            sectionLabelKey="nav.expert"
            activePage={activePage}
            isConnected={isReallyConnected}
            onNavigate={handleNavigate}
          />
        </div>
      </nav>

      {/* Footer */}
      <div className="px-3 pb-4 space-y-2 border-t border-obd-border/30 pt-3">
        <button
          onClick={onToggleDevConsole}
          className="nav-item w-full justify-center text-xs"
        >
          <Terminal size={14} strokeWidth={1.8} />
          <span className="text-xs">{t("nav.devConsole")}</span>
        </button>
        <button
          onClick={cycleTheme}
          className="nav-item w-full justify-center"
          title={t("nav.theme")}
          aria-label={`${t("nav.theme")} : ${t(`nav.theme.${themeMode}`)}`}
        >
          <ThemeIcon size={16} strokeWidth={1.8} />
          <span className="text-xs">{t(`nav.theme.${themeMode}`)}</span>
        </button>
        <button
          onClick={toggleLanguage}
          title={t("common.language")}
          aria-label={`${t("common.language")} : ${i18n.language?.startsWith("fr") ? "Français" : "English"}`}
          className="nav-item w-full justify-center"
        >
          <Globe size={16} strokeWidth={1.8} />
          <span className="text-xs">{i18n.language?.startsWith("fr") ? "FR" : "EN"}</span>
        </button>
      </div>
    </>
  );

  if (isMobile) {
    return (
      <>
        <button
          onClick={() => setMobileOpen(!mobileOpen)}
          className="fixed top-2 left-3 z-40 p-2.5 rounded-lg border border-obd-border bg-obd-surface hover:bg-obd-border/40 transition-colors md:hidden"
          aria-label={t("nav.toggleMenu")}
          aria-expanded={mobileOpen}
        >
          {mobileOpen ? <X size={20} /> : <Menu size={20} />}
        </button>

        {mobileOpen && (
          <div
            className="fixed inset-0 bg-black/40 z-30 md:hidden"
            onClick={() => setMobileOpen(false)}
          />
        )}

        <aside className={cn(
          "glass-sidebar w-[220px] flex flex-col h-full select-none fixed left-0 top-0 z-30 pt-12 transition-transform duration-300",
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        )} inert={!mobileOpen}>
          {sidebarContent}
        </aside>
      </>
    );
  }

  return (
    <aside className="glass-sidebar w-[220px] flex flex-col h-full select-none">
      {sidebarContent}
    </aside>
  );
}
