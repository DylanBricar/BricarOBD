import { useSyncExternalStore, useMemo } from "react";
import i18n from "i18next";
import { invoke } from "@tauri-apps/api/core";
import { devInfo, devError } from "@/lib/devlog";

export type ConnectionStatus = "disconnected" | "connecting" | "connected" | "error" | "demo";

export interface VehicleInfo {
  vin: string;
  make: string;
  model: string;
  year: number;
  protocol: string;
  elmVersion?: string;
}

export interface ConnectionState {
  status: ConnectionStatus;
  port: string;
  baudRate: number;
  vehicle: VehicleInfo | null;
  error: string | null;
  availablePorts: string[];
}

const defaultState: ConnectionState = {
  status: "disconnected",
  port: "",
  baudRate: 38400,
  vehicle: null,
  error: null,
  availablePorts: [],
};

let globalState = { ...defaultState };
const listeners: Set<() => void> = new Set();

function notify() {
  listeners.forEach((l) => l());
}

function subscribe(callback: () => void) {
  listeners.add(callback);
  return () => {
    listeners.delete(callback);
  };
}

function getSnapshot() {
  return globalState;
}

const setPort = (port: string) => {
  globalState = { ...globalState, port };
  notify();
};

const setBaudRate = (baudRate: number) => {
  globalState = { ...globalState, baudRate };
  notify();
};

const setStatus = (status: ConnectionStatus) => {
  globalState = { ...globalState, status };
  notify();
};

const setVehicle = (vehicle: VehicleInfo | null) => {
  globalState = { ...globalState, vehicle };
  notify();
};

const setError = (error: string | null) => {
  globalState = { ...globalState, error };
  notify();
};

const setPorts = (ports: string[]) => {
  globalState = { ...globalState, availablePorts: ports };
  notify();
};

const scanPorts = async () => {
  try {
    const ports = await invoke<Array<{ name: string; description: string }>>("list_serial_ports");
    devInfo("ui", "Ports found: " + ports.length);
    globalState = { ...globalState, availablePorts: ports.map((p) => p.name) };
    notify();
  } catch (e) {
    devError("ui", "Failed to scan ports: " + String(e));
  }
};

interface AndroidWindow {
  AndroidUsb?: { stopBridge(): void };
  AndroidBle?: { stopBridge(): void };
  AndroidWifi?: { bindToWifi(): boolean; unbind(): void };
}

const androidBridges = () => window as unknown as AndroidWindow;

const releaseAndroidBridges = () => {
  const { AndroidUsb, AndroidBle, AndroidWifi } = androidBridges();
  for (const release of [
    () => AndroidUsb?.stopBridge(),
    () => AndroidBle?.stopBridge(),
    () => AndroidWifi?.unbind(),
  ]) {
    try {
      release();
    } catch (e) {
      devError("ui", `Android bridge: ${String(e)}`);
    }
  }
};

let previousSessionEnd: Promise<void> | null = null;

/**
 * A reloaded page starts disconnected while the backend still holds the adapter, and
 * would refuse every new connection. Runs once per page load.
 */
export const endPreviousSession = (): Promise<void> => {
  previousSessionEnd ??= (async () => {
    releaseAndroidBridges();
    try {
      await invoke("disconnect_obd");
    } catch (e) {
      devError("ui", `Previous session: ${String(e)}`);
    }
  })();
  return previousSessionEnd;
};

/** Shared by every kind of adapter: the backend answers with the vehicle or an error. */
const openConnection = async (label: string, command: string, args: Record<string, unknown>) => {
  devInfo("ui", `${label}: connecting`);
  globalState = { ...globalState, status: "connecting", error: null };
  notify();
  await previousSessionEnd;
  try {
    const vehicle = await invoke<VehicleInfo>(command, args);
    devInfo("ui", `${label}: connected to ${vehicle.make} ${vehicle.model}`);
    globalState = { ...globalState, status: "connected", vehicle };
  } catch (e) {
    devError("ui", `${label}: connection error: ${String(e)}`);
    globalState = { ...globalState, status: "error", vehicle: null, error: String(e) };
  }
  notify();
};

const connect = () =>
  openConnection("USB", "connect_obd", { port: globalState.port, baudRate: globalState.baudRate });

const connectWifi = async (host: string, port: number, bridgeToken?: string) => {
  // Android sends traffic over mobile data when the adapter's WiFi has no internet.
  if (host !== "127.0.0.1") androidBridges().AndroidWifi?.bindToWifi();
  await openConnection("WiFi", "connect_wifi", bridgeToken ? { host, port, bridgeToken } : { host, port });
};

const connectBle = (deviceName: string) => openConnection("BLE", "connect_ble", { deviceName });

const disconnect = async () => {
  try {
    await invoke("disconnect_obd");
    devInfo("ui", "Disconnected");
  } catch (e) {
    devError("ui", `Disconnect error: ${String(e)}`);
  }
  releaseAndroidBridges();
  const { port, baudRate, availablePorts } = globalState;
  globalState = { ...defaultState, port, baudRate, availablePorts };
  notify();
};

const updateVehicle = (vehicle: VehicleInfo) => {
  globalState = { ...globalState, vehicle };
  notify();
};

/** Only the backend can start the demo: a refusal must never look like a vehicle. */
const connectDemo = async () => {
  await previousSessionEnd;
  try {
    const vehicle = await invoke<VehicleInfo>("connect_demo");
    devInfo("ui", "Demo mode activated");
    globalState = { ...globalState, status: "demo", vehicle, error: null };
  } catch (e) {
    devError("ui", `Demo mode refused: ${String(e)}`);
    globalState = { ...globalState, status: "error", vehicle: null, error: String(e) };
  }
  notify();
};

/** Notices an unplugged adapter: the backend closes the link, this side only learns it here. */
export async function refreshConnectionStatus() {
  if (globalState.status !== "connected") return;
  try {
    const status = await invoke<ConnectionStatus>("get_connection_status");
    if (status !== "disconnected" || globalState.status !== "connected") return;
  } catch (e) {
    devError("ui", `Connection status: ${String(e)}`);
    return;
  }
  releaseAndroidBridges();
  globalState = { ...globalState, status: "error", vehicle: null, error: i18n.t("connection.lost") };
  notify();
}

const stableActions = {
  setPort,
  setBaudRate,
  setStatus,
  setVehicle,
  setError,
  setPorts,
  scanPorts,
  connect,
  disconnect,
  updateVehicle,
  connectWifi,
  connectBle,
  connectDemo,
};

export function useConnectionStore() {
  const state = useSyncExternalStore(subscribe, getSnapshot);
  return useMemo(() => ({ ...state, ...stableActions }), [state]);
}
