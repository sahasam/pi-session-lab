import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import {
  RECORD_SCHEMA_VERSION,
  type RunRecord,
  type SessionRecord,
  type SessionRunsReadModel,
  type TokenTotals,
  type UsageResolution,
} from "./record.ts";

interface EntryRecord {
  type: string;
  id: string;
  raw: Record<string, unknown>;
}

interface SessionFile {
  sessionFile: string;
  sessionId: string;
  parentSession: string | null;
  entries: EntryRecord[];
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
  const records = parseJsonlFile(path.join(fixtureDir, sessionFile));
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
  return { sessionFile, sessionId: header.id, parentSession, entries };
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

function sessionRunId(sessionId: string): string {
  return `${sessionId}#run-1`;
}

function computeUsage(session: SessionFile): UsageResolution {
  const tokens = emptyTokens();
  let modelCalls = 0;
  for (const entry of session.entries) {
    if (entry.type !== "message") continue;
    const message = entry.raw.message;
    if (!isObject(message) || message.role !== "assistant") continue;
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
  return { status: "resolved", modelCalls, tokens };
}

export function readSessionRuns(fixtureDir: string): SessionRunsReadModel {
  const files = readdirSync(fixtureDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".jsonl"))
    .map((entry) => entry.name)
    .sort();

  const sessions: SessionRecord[] = [];
  const runs: RunRecord[] = [];
  for (const sessionFile of files) {
    const session = readSessionFile(fixtureDir, sessionFile);
    const runId = sessionRunId(session.sessionId);
    sessions.push({
      schemaVersion: RECORD_SCHEMA_VERSION,
      sessionId: session.sessionId,
      sessionFile: session.sessionFile,
      lineage: {
        kind: "ordinary",
        parentSessionId: null,
        parentSessionFile: null,
        delegation: null,
        copiedEntryIds: [],
      },
      runIds: [runId],
    });
    runs.push({
      schemaVersion: RECORD_SCHEMA_VERSION,
      runId,
      sessionId: session.sessionId,
      sessionFile: session.sessionFile,
      lineage: { kind: "ordinary", parentRunId: null },
      usage: computeUsage(session),
      excludedRollupEntryIds: [],
    });
  }
  return { schemaVersion: RECORD_SCHEMA_VERSION, sessions, runs };
}
