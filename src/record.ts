export const RECORD_SCHEMA_VERSION = 1 as const;

export type RecordSchemaVersion = typeof RECORD_SCHEMA_VERSION;

export interface TokenTotals {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  totalTokens: number;
}

export interface ResolvedUsage {
  status: "resolved";
  modelCalls: number;
  tokens: TokenTotals;
}

export interface UnresolvedUsage {
  status: "unresolved";
  reason: string;
}

export type UsageResolution = ResolvedUsage | UnresolvedUsage;

export type LineageKind = "ordinary" | "fork" | "delegated-child";

export type ReceiptStatus = "complete" | "incomplete";

export interface DelegationLinkage {
  producerSessionId: string;
  producerEntryId: string;
  childRunId: string;
  receiptStatus: ReceiptStatus;
}

export interface SessionLineage {
  kind: LineageKind;
  parentSessionId: string | null;
  parentSessionFile: string | null;
  delegation: DelegationLinkage | null;
  copiedEntryIds: string[];
}

export interface SessionRecord {
  schemaVersion: RecordSchemaVersion;
  sessionId: string;
  sessionFile: string;
  lineage: SessionLineage;
  runIds: string[];
}

export interface RunLineage {
  kind: LineageKind;
  parentRunId: string | null;
}

export interface RunRecord {
  schemaVersion: RecordSchemaVersion;
  runId: string;
  sessionId: string;
  sessionFile: string;
  lineage: RunLineage;
  usage: UsageResolution;
  excludedRollupEntryIds: string[];
}

export interface SessionRunsReadModel {
  schemaVersion: RecordSchemaVersion;
  sessions: SessionRecord[];
  runs: RunRecord[];
}
