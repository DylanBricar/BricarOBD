export interface PidSample {
  time: number;
  value: number;
}

export interface PidValue {
  pid: number;
  name: string;
  value: number;
  unit: string;
  min: number;
  max: number;
  history: number[];
  timestamp: number;
  samples?: PidSample[];
}

export interface DtcCode {
  code: string;
  description: string;
  status: "active" | "pending" | "permanent";
  source: string;
  repairTips?: string;
  causes?: string[];
  quickCheck?: string;
  difficulty?: number;
  ecuContext?: string;
}

/** Result of the last read: an empty list only means "no code" when it is "done". */
export interface ReadState {
  status: "unread" | "done" | "failed";
  error?: string;
}

export interface DtcHistoryEntry extends DtcCode {
  seenAt: number;
  vin?: string;
}

export interface EcuInfo {
  name: string;
  address: string;
  protocol: string;
  dids: Record<string, string>;
}

export interface MonitorStatus {
  nameKey: string;
  available: boolean;
  complete: boolean;
  descriptionKey?: string;
  specificationKey?: string;
}

export interface Mode06Result {
  tid: number;
  mid: number;
  name: string;
  unit: string;
  testValue: number;
  minLimit: number | null;
  maxLimit: number | null;
  passed: boolean;
}

export interface FreezeFrameData {
  dtcCode: string;
  frameNumber: number;
  pids: PidValue[];
}
