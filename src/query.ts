import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import {
  RECORD_SCHEMA_VERSION,
  type DelegationLinkage,
  type LineageKind,
  type ReceiptStatus,
  type RunRecord,
  type SessionRecord,
  type SessionRunsReadModel,
  type TokenTotals,
  type UsageResolution,
} from "./record.ts";

const DELEGATION_CUSTOM_TYPE = "pi-session-lab.delegation";

interface EntryRecord {
  type: string;
  id: string;
  raw: Record<string, unknown>;
}

interface SessionFile {
  absolutePath: string;
  sessionFile: string;
  sessionId: string;
  parentSession: string | null;
  entries: EntryRecord[];
}

interface ParsedDelegationReceipt {
  producerSessionId: string;
  producerEntryId: string;
  childRunId: string;
  receiptStatus: ReceiptStatus;
}

interface AnalyzedSession {
  session: SessionFile;
  parent: SessionFile | null;
  kind: LineageKind;
  copiedEntryIds: string[];
  delegation: DelegationLinkage | null;
  receipt: ParsedDelegationReceipt | null;
  runId: string;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseJsonlFile(filePath: string): unknown[] {
  const records: unknown[] = [];
  for (const rawLine of readFileSync(filePath, "utf8").split("\n")) {
    const line = rawLine.endsWith("\r") ? rawLine.slice(0, -1) : rawLine;
    if (line.trim() === "") continue;
    records.push(JSON.parse(line));
  }
  return records;
}

function readSessionFile(fixtureDir: string, sessionFile: string): SessionFile {
  const absolutePath = path.resolve(fixtureDir, sessionFile);
  const records = parseJsonlFile(absolutePath);
  const header = records[0];
  if (!isObject(header) || header.type !== "session" || typeof header.id !== "string") {
    throw new Error(`Fixture ${sessionFile} does not start with a Pi session header`);
  }
  const entries: EntryRecord[] = [];
  for (const record of records.slice(1)) {
    if (!isObject(record) || typeof record.type !== "string" || typeof record.id !== "string") {
      throw new Error(`Fixture ${sessionFile} contains an invalid session entry`);
    }
    entries.push({ type: record.type, id: record.id, raw: record });
  }
  const parentSession = typeof header.parentSession === "string" ? header.parentSession : null;
  return { absolutePath, sessionFile, sessionId: header.id, parentSession, entries };
}

function emptyTokens(): TokenTotals {
  return { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0 };
}

function addTokens(target: TokenTotals, usage: TokenTotals): void {
  target.input += usage.input;
  target.output += usage.output;
  target.cacheRead += usage.cacheRead;
  target.cacheWrite += usage.cacheWrite;
  target.totalTokens += usage.totalTokens;
}

function readUsage(value: unknown): TokenTotals | null {
  if (!isObject(value)) return null;
  const { input, output, cacheRead, cacheWrite, totalTokens } = value;
  if (
    typeof input !== "number" ||
    typeof output !== "number" ||
    typeof cacheRead !== "number" ||
    typeof cacheWrite !== "number" ||
    typeof totalTokens !== "number" ||
    [input, output, cacheRead, cacheWrite, totalTokens].some((n) => !Number.isFinite(n) || n < 0)
  ) {
    return null;
  }
  return { input, output, cacheRead, cacheWrite, totalTokens };
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (isObject(value)) {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

function sessionRunId(sessionId: string): string {
  return `${sessionId}#run-1`;
}

function canonicalEntryForCopyMatch(raw: Record<string, unknown>): string {
  const comparable: Record<string, unknown> = { ...raw };
  delete comparable.parentId;
  return canonicalJson(comparable);
}

function findCopiedEntryIds(session: SessionFile, parent: SessionFile | null): string[] {
  if (!parent) return [];
  const parentEntries = new Map(
    parent.entries.map((entry) => [entry.id, canonicalEntryForCopyMatch(entry.raw)]),
  );
  const copied: string[] = [];
  for (const entry of session.entries) {
    if (parentEntries.get(entry.id) === canonicalEntryForCopyMatch(entry.raw)) {
      copied.push(entry.id);
    }
  }
  return copied;
}

function readReceiptStatus(entry: EntryRecord): ReceiptStatus {
  const data = isObject(entry.raw.data) ? entry.raw.data : {};
  const receipt = isObject(data.receipt) ? data.receipt : {};
  return receipt.status === "complete" ? "complete" : "incomplete";
}

function readDelegationReceipt(
  session: SessionFile,
  copiedEntryIds: string[],
): ParsedDelegationReceipt | null {
  const copied = new Set(copiedEntryIds);
  const receiptEntries = session.entries.filter(
    (entry) =>
      !copied.has(entry.id) && entry.type === "custom" && entry.raw.customType === DELEGATION_CUSTOM_TYPE,
  );
  if (receiptEntries.length === 0) return null;

  const receiptEntry = receiptEntries[0];
  const data = isObject(receiptEntry.raw.data) ? receiptEntry.raw.data : {};
  const producer = isObject(data.producer) ? data.producer : {};
  const receipt = isObject(data.receipt) ? data.receipt : {};
  const producerSessionId = typeof producer.sessionId === "string" ? producer.sessionId : "";
  const producerEntryId = typeof producer.entryId === "string" ? producer.entryId : "";
  const receiptRunId =
    typeof receipt.runId === "string" && receipt.runId.length > 0
      ? receipt.runId
      : sessionRunId(session.sessionId);
  const receiptStatus: ReceiptStatus = receiptEntries.every(
    (entry) => readReceiptStatus(entry) === "complete",
  )
    ? "complete"
    : "incomplete";
  return { producerSessionId, producerEntryId, childRunId: receiptRunId, receiptStatus };
}

function verifyDelegationLinkage(
  receipt: ParsedDelegationReceipt | null,
  parent: SessionFile | null,
): DelegationLinkage | null {
  if (!receipt) return null;
  if (receipt.producerSessionId.length === 0 || receipt.producerEntryId.length === 0) return null;
  if (!parent) return null;
  if (parent.sessionId !== receipt.producerSessionId) return null;
  if (!parent.entries.some((entry) => entry.id === receipt.producerEntryId)) return null;
  return {
    producerSessionId: receipt.producerSessionId,
    producerEntryId: receipt.producerEntryId,
    childRunId: receipt.childRunId,
    receiptStatus: receipt.receiptStatus,
  };
}

const PARENT_SESSION_UNAVAILABLE_REASON =
  "parent session is unavailable; copied history cannot be verified";

function computeUsage(
  session: SessionFile,
  copiedEntryIds: string[],
  receipt: ParsedDelegationReceipt | null,
  parentAvailable: boolean,
): UsageResolution {
  if (receipt && receipt.receiptStatus !== "complete") {
    return { status: "unresolved", reason: "delegation receipt is incomplete" };
  }
  if (session.parentSession && !parentAvailable) {
    return { status: "unresolved", reason: PARENT_SESSION_UNAVAILABLE_REASON };
  }
  const copied = new Set(copiedEntryIds);
  const tokens = emptyTokens();
  let modelCalls = 0;
  for (const entry of session.entries) {
    if (copied.has(entry.id)) continue;
    if (entry.type !== "message") continue;
    const message = entry.raw.message;
    if (!isObject(message)) continue;
    if (message.role === "assistant") {
      const usage = readUsage(message.usage);
      if (!usage) {
        return {
          status: "unresolved",
          reason: `assistant entry ${entry.id} has no complete usage`,
        };
      }
      modelCalls += 1;
      addTokens(tokens, usage);
    }
  }
  return { status: "resolved", modelCalls, tokens };
}

function findRollupEntryIds(session: SessionFile, copiedEntryIds: string[]): string[] {
  const copied = new Set(copiedEntryIds);
  const rollups: string[] = [];
  for (const entry of session.entries) {
    if (copied.has(entry.id) || entry.type !== "message") continue;
    const message = entry.raw.message;
    if (isObject(message) && message.role === "toolResult" && readUsage(message.usage)) {
      rollups.push(entry.id);
    }
  }
  return rollups;
}

export function readSessionRuns(fixtureDir: string): SessionRunsReadModel {
  const files = readdirSync(fixtureDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".jsonl"))
    .map((entry) => entry.name)
    .sort();

  const sessions = files.map((sessionFile) => readSessionFile(fixtureDir, sessionFile));
  const sessionsByAbsolutePath = new Map(sessions.map((session) => [session.absolutePath, session]));

  const analyzed: AnalyzedSession[] = sessions.map((session) => {
    const parent = session.parentSession
      ? (sessionsByAbsolutePath.get(path.resolve(fixtureDir, session.parentSession)) ?? null)
      : null;
    const copiedEntryIds = findCopiedEntryIds(session, parent);
    const receipt = readDelegationReceipt(session, copiedEntryIds);
    const delegation = verifyDelegationLinkage(receipt, parent);
    const kind: LineageKind = delegation ? "delegated-child" : session.parentSession ? "fork" : "ordinary";
    const runId = delegation ? delegation.childRunId : sessionRunId(session.sessionId);
    return { session, parent, kind, copiedEntryIds, delegation, receipt, runId };
  });

  const runIdBySessionId = new Map(analyzed.map((item) => [item.session.sessionId, item.runId]));

  const sessionRecords: SessionRecord[] = [];
  const runRecords: RunRecord[] = [];
  for (const item of analyzed) {
    const parentRunId = item.parent ? (runIdBySessionId.get(item.parent.sessionId) ?? null) : null;
    sessionRecords.push({
      schemaVersion: RECORD_SCHEMA_VERSION,
      sessionId: item.session.sessionId,
      sessionFile: item.session.sessionFile,
      lineage: {
        kind: item.kind,
        parentSessionId: item.parent?.sessionId ?? null,
        parentSessionFile: item.parent?.sessionFile ?? item.session.parentSession,
        delegation: item.delegation,
        copiedEntryIds: item.copiedEntryIds,
      },
      runIds: [item.runId],
    });
    runRecords.push({
      schemaVersion: RECORD_SCHEMA_VERSION,
      runId: item.runId,
      sessionId: item.session.sessionId,
      sessionFile: item.session.sessionFile,
      lineage: { kind: item.kind, parentRunId },
      usage: computeUsage(item.session, item.copiedEntryIds, item.receipt, item.parent !== null),
      excludedRollupEntryIds: findRollupEntryIds(item.session, item.copiedEntryIds),
    });
  }
  return { schemaVersion: RECORD_SCHEMA_VERSION, sessions: sessionRecords, runs: runRecords };
}
