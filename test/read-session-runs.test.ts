import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readSessionRuns, RECORD_SCHEMA_VERSION } from "../src/index.ts";

const FIXTURE_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "fixtures", "lineage");

test("ordinary Pi session: root lineage with its own usage", () => {
  const model = readSessionRuns(FIXTURE_DIR);
  const session = model.sessions.find((entry) => entry.sessionFile === "ordinary-session.jsonl");
  assert.ok(session);
  assert.deepEqual(session, {
    schemaVersion: 1,
    sessionId: "66666666-6666-4666-8666-666666666666",
    sessionFile: "ordinary-session.jsonl",
    lineage: {
      kind: "ordinary",
      parentSessionId: null,
      parentSessionFile: null,
      delegation: null,
      copiedEntryIds: [],
    },
    runIds: ["66666666-6666-4666-8666-666666666666#run-1"],
  });

  const run = model.runs.find((entry) => entry.sessionId === session.sessionId);
  assert.ok(run);
  // Hand-computed from ordinary-session.jsonl:
  // o2: input 50, output 12, cacheRead 3, cacheWrite 0, totalTokens 65
  // o4: input 35, output 8, cacheRead 1, cacheWrite 4, totalTokens 48
  // input 50+35=85, output 12+8=20, cacheRead 3+1=4, cacheWrite 0+4=4,
  // totalTokens 65+48=113, modelCalls 2.
  assert.deepEqual(run, {
    schemaVersion: 1,
    runId: "66666666-6666-4666-8666-666666666666#run-1",
    sessionId: "66666666-6666-4666-8666-666666666666",
    sessionFile: "ordinary-session.jsonl",
    lineage: { kind: "ordinary", parentRunId: null },
    usage: {
      status: "resolved",
      modelCalls: 2,
      tokens: { input: 85, output: 20, cacheRead: 4, cacheWrite: 4, totalTokens: 113 },
    },
    excludedRollupEntryIds: [],
  });
  assert.equal(model.schemaVersion, RECORD_SCHEMA_VERSION);
});
